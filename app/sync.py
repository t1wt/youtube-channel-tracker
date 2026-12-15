import os
import re
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app import youtube
from app.models import TrackedVideo, Video, VideoSnapshot


TRACKING_LIMIT = int(os.getenv("TRACKING_LIMIT", "100"))


def thumbnail(snippet):
    images = snippet.get("thumbnails", {})
    for size in ("high", "medium", "default"):
        if size in images:
            return images[size]["url"]
    return None


def duration_seconds(value):
    match = re.fullmatch(r"P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?", value)
    if not match:
        return None
    days, hours, minutes, seconds = map(int, match.groups("0"))
    return days * 86400 + hours * 3600 + minutes * 60 + seconds


def video_kind(item, seconds):
    info = item["snippet"]
    if "liveStreamingDetails" in item or info.get("liveBroadcastContent") in ("live", "upcoming"):
        return "live"
    player = item.get("player", {})
    width = int(player.get("embedWidth") or 0)
    height = int(player.get("embedHeight") or 0)
    limit = 180 if info["publishedAt"][:10] >= "2024-10-15" else 60
    if seconds and seconds <= limit and 0 < width <= height:
        return "short"
    return "video"


def save_videos(db, items, *, snapshot=True):
    if not items:
        return
    now = datetime.now(timezone.utc)
    rows = []
    for item in items:
        info = item["snippet"]
        seconds = duration_seconds(item["contentDetails"].get("duration", ""))
        rows.append(dict(
            id=item["id"], channel_id=info["channelId"], title=info["title"],
            description=info.get("description", ""), thumbnail_url=thumbnail(info),
            tags=info.get("tags"), category_id=info.get("categoryId"),
            duration_seconds=seconds, kind=video_kind(item, seconds),
            privacy_status=item["status"].get("privacyStatus"), available=True,
            published_at=datetime.fromisoformat(info["publishedAt"]), updated_at=now,
        ))
    stmt = insert(Video).values(rows)
    fields = {key: stmt.excluded[key] for key in rows[0] if key != "id"}
    db.execute(stmt.on_conflict_do_update(index_elements=[Video.id], set_=fields))

    if not snapshot:
        return
    snapshots = []
    for item in items:
        stats = item.get("statistics", {})
        if "viewCount" in stats:
            snapshots.append(dict(
                video_id=item["id"], recorded_at=now.replace(second=0, microsecond=0),
                views=int(stats["viewCount"]), likes=stats.get("likeCount"),
                comments=stats.get("commentCount"),
            ))
    if snapshots:
        db.execute(insert(VideoSnapshot).values(snapshots).on_conflict_do_nothing())


def recent_videos(channel):
    playlist = channel["contentDetails"]["relatedPlaylists"]["uploads"]
    ids = youtube.uploads(playlist, pages=max(1, (TRACKING_LIMIT + 49) // 50))
    videos = youtube.videos(ids)
    return [videos[key] for key in ids if key in videos
            and videos[key]["snippet"]["channelId"] == channel["id"]]


def track_videos(db, user_id, channel_id, ids):
    tracked = set(db.scalars(
        select(TrackedVideo.video_id).join(Video).where(
            TrackedVideo.user_id == user_id, Video.channel_id == channel_id,
        )
    ))
    for video_id in ids:
        if TRACKING_LIMIT and len(tracked) >= TRACKING_LIMIT:
            break
        if video_id not in tracked:
            db.add(TrackedVideo(user_id=user_id, video_id=video_id))
            tracked.add(video_id)
