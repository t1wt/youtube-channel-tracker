import logging
import time
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app import quota, youtube
from app.channels import save_channel
from app.db import engine
from app.models import (
    Channel, ChannelSnapshot, TrackedChannel, TrackedVideo, User, Video, VideoSnapshot,
)
from app.sync import save_videos, track_videos

log = logging.getLogger(__name__)


def counter(stats, key):
    return int(stats[key]) if key in stats else None


def collect_channels(db, channels, minute):
    rows = []
    for item in youtube.channels(channels).values():
        stats = item["statistics"]
        rows.append(dict(
            channel_id=item["id"], recorded_at=minute, views=int(stats["viewCount"]),
            subscribers=counter(stats, "subscriberCount"), video_count=int(stats["videoCount"]),
        ))
        save_channel(db, item)
    if rows:
        db.execute(insert(ChannelSnapshot).values(rows).on_conflict_do_nothing())


def discover(db, channel_id, playlist):
    ids = youtube.uploads(playlist)
    known = set(db.scalars(select(Video.id).where(Video.id.in_(ids))))
    new_ids = [key for key in ids if key not in known]
    items = youtube.videos(new_ids)
    new = [items[key] for key in new_ids if key in items
           and items[key]["snippet"]["channelId"] == channel_id]
    if not new:
        return
    users = db.scalars(
        select(User.id).join(TrackedChannel).where(TrackedChannel.channel_id == channel_id)
        .order_by(User.id).with_for_update(of=User)
    ).all()
    save_videos(db, new)
    for user_id in users:
        track_videos(db, user_id, channel_id, [item["id"] for item in new])


def collect_videos(db, minute):
    ids = set(db.scalars(select(TrackedVideo.video_id).distinct()))
    items = youtube.video_stats(ids)
    rows = []
    for key, item in items.items():
        stats = item["statistics"]
        rows.append(dict(
            video_id=key, recorded_at=minute, views=int(stats["viewCount"]),
            likes=counter(stats, "likeCount"), comments=counter(stats, "commentCount"),
        ))
    if rows:
        db.execute(insert(VideoSnapshot).values(rows).on_conflict_do_nothing())
    db.commit()

    refresh = ids - items.keys()
    if minute.minute % 15 == 0:
        refresh.update(ids)
    else:
        refresh.update(db.scalars(select(Video.id).where(
            Video.id.in_(items.keys()), ~Video.available,
        )))
    if minute.minute == 0:
        refresh.update(db.scalars(
            select(Video.id).join(TrackedChannel, Video.channel_id == TrackedChannel.channel_id)
            .where(Video.id.not_in(ids))
            .distinct()
        ))
    if not refresh:
        return
    details = youtube.videos(refresh)
    save_videos(db, list(details.values()), snapshot=False)
    missing = refresh - details.keys()
    if missing:
        db.execute(update(Video).where(Video.id.in_(missing)).values(
            available=False, privacy_status=None, updated_at=minute,
        ))


def run_job(db, job, *args):
    try:
        job(db, *args)
        db.commit()
    except quota.QuotaExceeded:
        db.rollback()
        log.warning("YouTube quota exhausted for %s", job.__name__)
    except Exception:
        db.rollback()
        log.exception("Failed to run %s", job.__name__)


def collect(minute=None):
    if minute is None:
        minute = datetime.now(timezone.utc).replace(second=0, microsecond=0)
    with Session(engine) as db:
        channels = dict(db.execute(
            select(Channel.id, Channel.uploads_playlist).join(TrackedChannel).distinct()
        ).all())
        if not channels:
            return
        if minute.minute % 15 == 0:
            run_job(db, collect_channels, channels, minute)
        for channel_id, playlist in channels.items():
            run_job(db, discover, channel_id, playlist)
        run_job(db, collect_videos, minute)


def wait_for_collection(previous):
    target = previous + timedelta(minutes=5 - previous.minute % 5)
    while True:
        now = datetime.now(timezone.utc)
        delay = (target - now).total_seconds()
        if delay <= 0:
            return now.replace(second=0, microsecond=0)
        time.sleep(delay)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    minute = datetime.now(timezone.utc).replace(second=0, microsecond=0)
    while True:
        try:
            collect(minute)
        except Exception:
            log.exception("Collection failed")
        minute = wait_for_collection(minute)
