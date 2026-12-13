from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import AwareDatetime
from sqlalchemy import and_, select

from app.auth import Database
from app.channels import owned_channel
from app.models import Channel, MetadataChange, Video
from app.videos import get_video

router = APIRouter(tags=["history"])


def history_filters(
    before: int | None = Query(None, gt=0),
    limit: int = Query(50, ge=1, le=100),
    field: str | None = Query(None, max_length=64),
    start: AwareDatetime | None = None,
    end: AwareDatetime | None = None,
):
    if start and end and end <= start:
        raise HTTPException(422, "Проверьте границы периода")
    query = select(MetadataChange, Video.title).outerjoin(
        Video, and_(MetadataChange.entity == "videos", Video.id == MetadataChange.entity_id)
    )
    if before:
        query = query.where(MetadataChange.id < before)
    if start:
        query = query.where(MetadataChange.changed_at >= start)
    if end:
        query = query.where(MetadataChange.changed_at < end)
    if field:
        query = query.where(MetadataChange.changes.has_key(field))
    return query.order_by(MetadataChange.id.desc()).limit(limit)


def history(db, query):
    return [
        dict(id=row.id, entity=row.entity, entity_id=row.entity_id,
             changed_at=row.changed_at, changes=row.changes, video_title=title)
        for row, title in db.execute(query)
    ]


@router.get("/channels/{channel_id}/history")
def channel_history(
    channel: Annotated[Channel, Depends(owned_channel)], db: Database,
    query=Depends(history_filters), include_videos: bool = False,
):
    scope = and_(MetadataChange.entity == "channels", MetadataChange.entity_id == channel.id)
    if include_videos:
        scope = scope | (Video.channel_id == channel.id)
    return history(db, query.where(scope))


@router.get("/videos/{video_id}/history")
def video_history(
    video: Annotated[dict, Depends(get_video)], db: Database, query=Depends(history_filters),
):
    return history(db, query.where(
        MetadataChange.entity == "videos", MetadataChange.entity_id == video["id"],
    ))
