from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert

from app import youtube
from app.sync import recent_videos, save_videos, thumbnail, track_videos
from app.auth import Database, current_user
from app.models import Channel, ChannelSnapshot, TrackedChannel, TrackedVideo, User, Video

router = APIRouter(prefix="/channels", tags=["channels"])
CurrentUser = Annotated[User, Depends(current_user)]


class ChannelInput(BaseModel):
    channel: str = Field(min_length=1, max_length=512)


def save_channel(db, item):
    info = item["snippet"]
    fields = dict(
        title=info["title"], handle=info.get("customUrl"),
        description=info.get("description", ""), avatar_url=thumbnail(info),
        country=info.get("country"), published_at=datetime.fromisoformat(info["publishedAt"]),
        uploads_playlist=item["contentDetails"]["relatedPlaylists"]["uploads"],
        updated_at=datetime.now(timezone.utc),
    )
    stmt = insert(Channel).values(id=item["id"], **fields)
    db.execute(stmt.on_conflict_do_update(index_elements=[Channel.id], set_=fields))


def user_channels(user):
    return select(Channel).join(TrackedChannel).where(TrackedChannel.user_id == user.id)


def owned_channel(channel_id: str, user: CurrentUser, db: Database):
    channel = db.scalar(user_channels(user).where(Channel.id == channel_id))
    if channel is None:
        raise HTTPException(404, "Канал не отслеживается")
    return channel


def lock_user(db, user):
    db.execute(select(User.id).where(User.id == user.id).with_for_update())


@router.get("")
def list_channels(user: CurrentUser, db: Database):
    return db.scalars(user_channels(user).order_by(Channel.title, Channel.id)).all()


@router.get("/{channel_id}")
def get_channel(channel: Annotated[Channel, Depends(owned_channel)]):
    return channel


@router.post("", status_code=201)
def add_channel(data: ChannelInput, user: CurrentUser, db: Database):
    try:
        item = youtube.find_channel(data.channel)
    except ValueError:
        raise HTTPException(422, "Укажите ссылку, ID канала или @handle")
    if item is None:
        raise HTTPException(404, "Канал не найден")
    videos = recent_videos(item)
    lock_user(db, user)
    channel_id = item["id"]
    if db.get(TrackedChannel, (user.id, channel_id)):
        raise HTTPException(409, "Канал уже отслеживается")
    save_channel(db, item)
    stats = item.get("statistics", {})
    if "viewCount" in stats:
        db.execute(insert(ChannelSnapshot).values(
            channel_id=channel_id, recorded_at=datetime.now(timezone.utc).replace(second=0, microsecond=0),
            views=int(stats["viewCount"]), subscribers=stats.get("subscriberCount"),
            video_count=int(stats["videoCount"]),
        ).on_conflict_do_nothing())
    save_videos(db, videos)
    track_videos(db, user.id, channel_id, [video["id"] for video in videos])
    db.add(TrackedChannel(user_id=user.id, channel_id=channel_id))
    db.commit()
    return db.get(Channel, channel_id)


@router.delete("/{channel_id}", status_code=204)
def remove_channel(channel_id: str, user: CurrentUser, db: Database):
    lock_user(db, user)
    link = db.get(TrackedChannel, (user.id, channel_id))
    if not link:
        raise HTTPException(404, "Канал не отслеживается")
    db.execute(delete(TrackedVideo).where(
        TrackedVideo.user_id == user.id,
        TrackedVideo.video_id.in_(select(Video.id).where(Video.channel_id == channel_id)),
    ))
    db.delete(link)
    db.commit()
