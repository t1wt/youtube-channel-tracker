from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, true

from app import sync, youtube
from app.auth import Database
from app.channels import CurrentUser, lock_user, owned_channel
from app.models import Channel, TrackedChannel, TrackedVideo, Video, VideoSnapshot
from app.sync import save_videos, track_videos

router = APIRouter(tags=["videos"])


def visible_videos(user):
    tracked = select(TrackedVideo).where(
        TrackedVideo.user_id == user.id, TrackedVideo.video_id == Video.id
    ).exists()
    latest = (
        select(VideoSnapshot.views, VideoSnapshot.likes, VideoSnapshot.comments)
        .where(VideoSnapshot.video_id == Video.id)
        .order_by(VideoSnapshot.recorded_at.desc()).limit(1).lateral()
    )
    return select(Video, tracked.label("tracked"), latest).select_from(Video).outerjoin(latest, true()).join(
        TrackedChannel, Video.channel_id == TrackedChannel.channel_id
    ).where(TrackedChannel.user_id == user.id)


def serialize(video, tracked, views, likes, comments):
    return {**{column.name: getattr(video, column.name) for column in Video.__table__.columns},
            "tracked": tracked, "views": views, "likes": likes, "comments": comments}


def filters(
    search: str = "", tracked: bool | None = None,
    kind: Literal["video", "short", "live"] | None = None,
    sort: Literal["published_at", "title", "views", "likes", "comments"] = "published_at",
    order: Literal["asc", "desc"] = "desc",
    offset: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=100),
):
    return dict(kind=kind, search=search, tracked=tracked, sort=sort, order=order, offset=offset, limit=limit)


@router.get("/videos")
def all_videos(user: CurrentUser, db: Database, params: Annotated[dict, Depends(filters)]):
    return list_videos(user, db, **params)


@router.get("/channels/{channel_id}/videos")
def channel_videos(
    user: CurrentUser, db: Database, params: Annotated[dict, Depends(filters)],
    channel: Annotated[Channel, Depends(owned_channel)],
):
    return list_videos(user, db, channel=channel, **params)


def list_videos(user, db, kind, search, tracked, sort, order, offset, limit, channel=None):
    stmt = visible_videos(user)
    if kind:
        stmt = stmt.where(Video.kind == kind)
    if channel:
        stmt = stmt.where(Video.channel_id == channel.id)
    if tracked is not None:
        stmt = stmt.where(stmt.selected_columns.tracked == tracked)
    if search:
        stmt = stmt.where(Video.title.icontains(search, autoescape=True))
    column = stmt.selected_columns[sort]
    stmt = stmt.order_by((column.desc() if order == "desc" else column).nulls_last(), Video.id)
    return [serialize(*row) for row in db.execute(stmt.offset(offset).limit(limit))]


@router.get("/videos/{video_id}")
def get_video(video_id: str, user: CurrentUser, db: Database):
    row = db.execute(visible_videos(user).where(Video.id == video_id)).first()
    if not row:
        raise HTTPException(404, "Видео не найдено")
    return serialize(*row)


@router.put("/videos/{video_id}/tracking", status_code=204)
def track(video_id: str, user: CurrentUser, db: Database, channel_id: str | None = None):
    video = db.get(Video, video_id)
    item = None
    if not video:
        item = youtube.videos([video_id]).get(video_id)
        if not item:
            raise HTTPException(404, "Видео не найдено")
    owner = video.channel_id if video else item["snippet"]["channelId"]
    if channel_id and channel_id != owner:
        raise HTTPException(422, "Видео принадлежит другому каналу")
    channel_id = owner
    lock_user(db, user)
    if not db.get(TrackedChannel, (user.id, channel_id)):
        raise HTTPException(404, "Канал не отслеживается")
    if item:
        save_videos(db, [item])
    track_videos(db, user.id, channel_id, [video_id])
    db.flush()
    if not db.get(TrackedVideo, (user.id, video_id)):
        raise HTTPException(409, f"На этом канале уже отслеживается {sync.TRACKING_LIMIT} видео")
    db.commit()


@router.delete("/videos/{video_id}/tracking", status_code=204)
def untrack(video_id: str, user: CurrentUser, db: Database):
    lock_user(db, user)
    link = db.get(TrackedVideo, (user.id, video_id))
    if link:
        db.delete(link)
        db.commit()
