from datetime import timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import func, select, true

from app import sync
from app.auth import Database
from app.channels import CurrentUser, user_channels
from app.models import Channel, ChannelSnapshot, TrackedChannel, TrackedVideo, Video, VideoSnapshot
from app.stats import Window, series, time_range

router = APIRouter(tags=["analytics"])


@router.get("/dashboard")
def dashboard(user: CurrentUser, db: Database):
    latest = (
        select(ChannelSnapshot.recorded_at, ChannelSnapshot.views,
               ChannelSnapshot.subscribers, ChannelSnapshot.video_count)
        .where(ChannelSnapshot.channel_id == Channel.id)
        .order_by(ChannelSnapshot.recorded_at.desc()).limit(1).lateral()
    )
    counts = (
        select(Video.channel_id, func.count().label("tracked"))
        .join(TrackedVideo).where(TrackedVideo.user_id == user.id)
        .group_by(Video.channel_id).subquery()
    )
    query = (
        select(Channel.id, Channel.title, Channel.avatar_url, latest,
               func.coalesce(counts.c.tracked, 0).label("tracked_videos"))
        .select_from(Channel).join(TrackedChannel)
        .outerjoin(latest, true()).outerjoin(counts, counts.c.channel_id == Channel.id)
        .where(TrackedChannel.user_id == user.id).order_by(Channel.title, Channel.id)
    )
    channels = [dict(row) for row in db.execute(query).mappings()]
    return {
        "channels": channels,
        "tracking_limit": sync.TRACKING_LIMIT,
        "tracked_channels": len(channels),
        "tracked_videos": sum(row["tracked_videos"] for row in channels),
    }


@router.get("/analytics/compare")
def compare(
    user: CurrentUser, db: Database, window: Window,
    channel_ids: Annotated[list[str], Query(min_length=2, max_length=10)],
):
    if len(set(channel_ids)) != len(channel_ids):
        raise HTTPException(422, "Выберите разные каналы")
    channels = db.scalars(user_channels(user).where(Channel.id.in_(channel_ids)))
    titles = {channel.id: channel.title for channel in channels}
    if len(titles) != len(channel_ids):
        raise HTTPException(404, "Канал не отслеживается")
    if window[0] is None:
        first = db.scalar(select(func.min(ChannelSnapshot.recorded_at)).where(
            ChannelSnapshot.channel_id.in_(channel_ids)
        ))
        window = first, window[1], window[2]
    return [
        {"id": key, "title": titles[key], **series(db, ChannelSnapshot, key, window)}
        for key in channel_ids
    ]


@router.get("/analytics/compare/videos")
def compare_videos(
    user: CurrentUser, db: Database, window: Window,
    video_ids: Annotated[list[str], Query(min_length=2, max_length=10)],
    age_days: int | None = Query(None, ge=1, le=365),
):
    if len(set(video_ids)) != len(video_ids):
        raise HTTPException(422, "Выберите разные видео")
    query = (
        select(Video.id, Video.title, Video.published_at)
        .join(TrackedChannel, TrackedChannel.channel_id == Video.channel_id)
        .where(TrackedChannel.user_id == user.id, Video.id.in_(video_ids))
    )
    videos = {v.id: v for v in db.execute(query)}
    if len(videos) != len(video_ids):
        raise HTTPException(404, "Видео не найдено")
    if age_days is None and window[0] is None:
        first = db.scalar(select(func.min(VideoSnapshot.recorded_at)).where(
            VideoSnapshot.video_id.in_(video_ids)
        ))
        window = first, window[1], window[2]
    result = []
    for key in video_ids:
        video = videos[key]
        bounds = window
        if age_days is not None:
            start = video.published_at
            bounds = start, start + timedelta(days=age_days), "1d"
        result.append({
            "id": key, "title": video.title, **series(db, VideoSnapshot, key, bounds),
        })
    return result


@router.get("/dashboard/rankings")
def rankings(user: CurrentUser, db: Database, period: Literal["7d", "28d", "90d"] = "7d"):
    start, end, _ = time_range(period)
    prior = start - (end - start)
    stamp = ChannelSnapshot.recorded_at

    def snapshot(at, until, first=False):
        return (
            select(stamp.label("at"), ChannelSnapshot.views, ChannelSnapshot.subscribers)
            .where(ChannelSnapshot.channel_id == Channel.id, stamp >= at, stamp < until)
            .order_by(stamp.asc() if first else stamp.desc()).limit(1).lateral()
        )

    tolerance = timedelta(hours=1)
    first = snapshot(start, end, first=True)
    last = snapshot(start, end)
    baseline = snapshot(start - tolerance, start)
    previous = snapshot(prior - tolerance, prior)
    videos = (
        select(Video.channel_id,
               func.count().filter(Video.kind == "video").label("videos"),
               func.count().filter(Video.kind == "short").label("shorts"),
               func.count().filter(Video.kind == "live").label("streams"))
        .where(Video.published_at >= start, Video.published_at < end)
        .group_by(Video.channel_id).subquery()
    )
    query = (
        select(Channel.id, first.c.at, last.c.at, first.c.views, first.c.subscribers,
               last.c.views, last.c.subscribers, baseline.c.views, baseline.c.subscribers,
               previous.c.views, videos.c.videos, videos.c.shorts, videos.c.streams)
        .select_from(Channel).join(TrackedChannel).where(TrackedChannel.user_id == user.id)
        .outerjoin(first, true()).outerjoin(last, true()).outerjoin(baseline, true())
        .outerjoin(previous, true()).outerjoin(videos, videos.c.channel_id == Channel.id)
    )
    result = {}
    for (key, a, b, views, subs, latest, subscribers, base, base_subs, old,
         regular, shorts, streams) in db.execute(query):
        if base is not None:
            views, subs = base, base_subs
        elif a == b:
            views = subs = None
        result[key] = {
            "views": latest - views if views is not None and latest is not None else None,
            "previous": base - old if old is not None and base is not None and b and end - b <= tolerance else None,
            "subscribers": subscribers - subs if subscribers is not None and subs is not None else None,
            "initial_subscribers": subs,
            "videos": regular or 0, "shorts": shorts or 0, "streams": streams or 0,
        }
    return result
