from typing import Annotated

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import func, select, true

from app import sync
from app.auth import Database
from app.channels import CurrentUser, user_channels
from app.models import Channel, ChannelSnapshot, TrackedChannel, TrackedVideo, Video
from app.stats import Window, series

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
