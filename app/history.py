from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select

from app.auth import Database
from app.channels import owned_channel
from app.models import Channel, MetadataChange
from app.videos import get_video

router = APIRouter(tags=["history"])


def history(db, entity, key, before, limit):
    query = select(MetadataChange).where(
        MetadataChange.entity == entity, MetadataChange.entity_id == key,
    )
    if before is not None:
        query = query.where(MetadataChange.id < before)
    return db.scalars(query.order_by(MetadataChange.id.desc()).limit(limit)).all()


@router.get("/channels/{channel_id}/history")
def channel_history(
    channel: Annotated[Channel, Depends(owned_channel)], db: Database,
    before: int | None = Query(None, gt=0), limit: int = Query(50, ge=1, le=100),
):
    return history(db, "channels", channel.id, before, limit)


@router.get("/videos/{video_id}/history")
def video_history(
    video: Annotated[dict, Depends(get_video)], db: Database,
    before: int | None = Query(None, gt=0), limit: int = Query(50, ge=1, le=100),
):
    return history(db, "videos", video["id"], before, limit)
