import re
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app import youtube
from app.models import TrackedVideo, Video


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


def save_videos(db, items):
    if not items:
        return
    now = datetime.now(timezone.utc)
    rows = []
    for item in items:
        info = item["snippet"]
        rows.append(dict(
            id=item["id"], channel_id=info["channelId"], title=info["title"],
            description=info.get("description", ""), thumbnail_url=thumbnail(info),
            tags=info.get("tags"), category_id=info.get("categoryId"),
            duration_seconds=duration_seconds(item["contentDetails"].get("duration", "")),
            privacy_status=item["status"].get("privacyStatus"), available=True,
            published_at=datetime.fromisoformat(info["publishedAt"]), updated_at=now,
        ))
    stmt = insert(Video).values(rows)
    fields = {key: stmt.excluded[key] for key in rows[0] if key != "id"}
    db.execute(stmt.on_conflict_do_update(index_elements=[Video.id], set_=fields))


def recent_videos(channel):
    ids = youtube.uploads(channel["contentDetails"]["relatedPlaylists"]["uploads"])
    videos = youtube.videos(ids)
    return [videos[key] for key in ids if key in videos
            and videos[key]["snippet"]["channelId"] == channel["id"]]


def track_videos(db, user_id, ids):
    links = db.scalars(select(TrackedVideo).where(TrackedVideo.user_id == user_id)).all()
    tracked = {link.video_id for link in links}
    occupied = {link.slot for link in links}
    free = (slot for slot in range(1, 51) if slot not in occupied)
    pending = (key for key in dict.fromkeys(ids) if key not in tracked)
    for slot, video_id in zip(free, pending):
        db.add(TrackedVideo(user_id=user_id, video_id=video_id, slot=slot))
