from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import AwareDatetime
from sqlalchemy import func, select

from app.auth import Database
from app.channels import CurrentUser, owned_channel
from app.models import Channel, ChannelSnapshot, TrackedVideo, Video, VideoSnapshot
from app.videos import get_video

router = APIRouter(tags=["statistics"])
periods = {
    "48h": timedelta(hours=48),
    "7d": timedelta(days=7), "28d": timedelta(days=28), "30d": timedelta(days=30),
    "90d": timedelta(days=90), "365d": timedelta(days=365),
}
steps = {"1h": timedelta(hours=1), "1d": timedelta(days=1)}


def time_range(
    period: Literal["48h", "7d", "28d", "30d", "90d", "365d", "all"] = "48h",
    interval: Literal["1h", "1d"] | None = None,
    start: AwareDatetime | None = None, end: AwareDatetime | None = None,
):
    if (start is None) != (end is None):
        raise HTTPException(422, "Укажите обе границы периода")
    if end is None:
        now = datetime.now(timezone.utc)
        end = now.replace(second=0, microsecond=0) + timedelta(minutes=1)
        if period == "48h":
            current_hour = now.replace(minute=0, second=0, microsecond=0)
            start = current_hour - timedelta(hours=47)
        elif period != "all":
            start = end - periods[period]
    else:
        start = start.astimezone(timezone.utc)
        end = end.astimezone(timezone.utc)
        if start >= end:
            raise HTTPException(422, "Начало периода должно быть раньше конца")
    if interval is None:
        interval = "1h" if start and end - start <= periods["48h"] else "1d"
    return start, end, interval


Window = Annotated[tuple, Depends(time_range)]


def series(db, model, key, window):
    start, end, interval = window
    step = steps[interval]
    if model is ChannelSnapshot:
        condition = model.channel_id == key
        fields = ("views", "subscribers", "video_count")
    else:
        condition = model.video_id == key
        fields = ("views", "likes", "comments")
    stamp = model.recorded_at
    if start is None:
        start = db.scalar(select(func.min(stamp)).where(condition, stamp < end))
    result = {"start": start, "end": end, "interval": interval, "points": []}
    result["totals"] = dict.fromkeys(fields)
    if start is None:
        return result
    if end - start > step * 10000:
        raise HTTPException(422, "Выберите более крупный интервал")
    bucket = func.date_bin(step, stamp, start).label("bucket")
    first = (
        select(model).where(condition, stamp >= start - step, stamp < end)
        .order_by(stamp).limit(1)
    )
    query = (
        select(bucket, model).where(condition, stamp >= start - step, stamp < end)
        .distinct(bucket).order_by(bucket, stamp.desc())
    )
    baseline = db.scalar(first)
    previous = None
    previous_at = None
    for at, row in db.execute(query):
        if previous_at is not None and at - previous_at != step:
            previous = None
        if at >= start:
            partial = previous_at is None and baseline is not None and baseline.recorded_at < row.recorded_at
            if partial:
                previous = baseline
            values = {name: getattr(row, name) for name in fields}
            changes = {}
            for name, value in values.items():
                old = getattr(previous, name, None)
                changes[name] = value - old if value is not None and old is not None else None
                initial = getattr(baseline, name, None)
                if baseline and baseline.recorded_at < row.recorded_at:
                    result["totals"][name] = value - initial if value is not None and initial is not None else None
            result["points"].append({
                "time": at, "recorded_at": row.recorded_at, "values": values, "changes": changes,
                "partial": partial,
            })
        else:
            baseline = row
        previous = row
        previous_at = at
    return result


@router.get("/channels/{channel_id}/statistics")
def channel_stats(
    channel: Annotated[Channel, Depends(owned_channel)], db: Database, window: Window,
    include_publications: bool = False,
):
    result = series(db, ChannelSnapshot, channel.id, window)
    if include_publications:
        videos = select(
            Video.id, Video.channel_id, Video.title, Video.thumbnail_url, Video.published_at,
            Video.duration_seconds, Video.kind,
        ).where(Video.channel_id == channel.id, Video.published_at < result["end"])
        if result["start"] is not None:
            videos = videos.where(Video.published_at >= result["start"])
        result["publications"] = db.execute(
            videos.order_by(Video.published_at, Video.id)
        ).mappings().all()
    return result


@router.get("/videos/{video_id}/statistics")
def video_stats(video: Annotated[dict, Depends(get_video)], db: Database, window: Window):
    return series(db, VideoSnapshot, video["id"], window)


def view_deltas(user, channel_id=None):
    start, end, interval = time_range("48h")
    step = steps[interval]
    stamp = VideoSnapshot.recorded_at
    by_video = {"partition_by": VideoSnapshot.video_id, "order_by": stamp}
    samples = (
        select(
            Video.channel_id, Video.id.label("video_id"), stamp.label("at"),
            func.lag(stamp).over(**by_video).label("previous"),
            (VideoSnapshot.views - func.lag(VideoSnapshot.views).over(**by_video)).label("delta"),
        )
        .join(Video, Video.id == VideoSnapshot.video_id)
        .join(TrackedVideo, TrackedVideo.video_id == Video.id)
        .where(
            TrackedVideo.user_id == user.id,
            stamp >= start - step, stamp < end,
        ).subquery()
    )
    bucket = func.date_bin(step, samples.c.at, start)
    query = select(
        samples.c.channel_id, samples.c.video_id, bucket.label("hour"), samples.c.at, samples.c.delta,
        (samples.c.at - samples.c.previous <= step).label("adjacent"),
    ).where(samples.c.at >= start, samples.c.previous.is_not(None))
    if channel_id:
        query = query.where(samples.c.channel_id == channel_id)
    return start, end, query.subquery()


def activity(db, user, channel_id=None):
    start, end, rows = view_deltas(user, channel_id)
    hourly = (
        select(
            rows.c.hour, rows.c.channel_id, func.max(rows.c.at).filter(rows.c.adjacent),
            func.sum(rows.c.delta).filter(rows.c.adjacent), func.sum(rows.c.delta),
        )
        .group_by(rows.c.hour, rows.c.channel_id).order_by(rows.c.hour)
    )
    hours = {}
    totals = {}
    for hour, key, last, delta, gain in db.execute(hourly):
        totals[key] = totals.get(key, 0) + int(gain)
        if delta is None:
            continue
        point = hours.setdefault(hour, {
            "time": hour, "recorded_at": last, "changes": {"views": 0}, "values": {},
        })
        point["changes"]["views"] += int(delta)
        point["recorded_at"] = max(point["recorded_at"], last)
    return {
        "start": start, "end": end, "interval": "1h", "points": list(hours.values()),
        "totals": {"views": sum(totals.values()) if totals else None}, "channels": totals,
    }


@router.get("/dashboard/activity")
def dashboard_activity(user: CurrentUser, db: Database):
    return activity(db, user)


@router.get("/channels/{channel_id}/tracked-views")
def tracked_views(channel: Annotated[Channel, Depends(owned_channel)], user: CurrentUser, db: Database):
    return activity(db, user, channel.id)


@router.get("/channels/{channel_id}/popular")
def popular(channel: Annotated[Channel, Depends(owned_channel)], user: CurrentUser, db: Database):
    _, _, rows = view_deltas(user, channel.id)
    gain = func.sum(rows.c.delta)
    top = (
        select(rows.c.video_id, gain.label("gain"))
        .group_by(rows.c.video_id).having(gain > 0)
        .order_by(gain.desc(), rows.c.video_id).limit(5).subquery()
    )
    return db.execute(
        select(Video.id, Video.title, Video.thumbnail_url, Video.channel_id, Video.duration_seconds, top.c.gain)
        .join(top, Video.id == top.c.video_id).order_by(top.c.gain.desc(), Video.id)
    ).mappings().all()
