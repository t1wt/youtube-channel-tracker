import os
from datetime import datetime
from zoneinfo import ZoneInfo

from sqlalchemy import create_engine, select, update
from sqlalchemy.dialects.postgresql import insert

from app.models import QuotaUsage

limits = {
    "general": int(os.getenv("YOUTUBE_DAILY_LIMIT", "10000")),
    "video_stats": int(os.getenv("YOUTUBE_STATS_LIMIT", "10000")),
}
quota_db = create_engine(os.environ["DATABASE_URL"], pool_size=2, pool_pre_ping=True)


class QuotaExceeded(Exception):
    pass


def today():
    return datetime.now(ZoneInfo("America/Los_Angeles")).date()


def reserve(bucket):
    limit = limits[bucket]
    if limit <= 0:
        raise QuotaExceeded
    stmt = insert(QuotaUsage).values(day=today(), bucket=bucket, used=1)
    stmt = stmt.on_conflict_do_update(
        index_elements=[QuotaUsage.day, QuotaUsage.bucket],
        set_={"used": QuotaUsage.used + 1},
        where=QuotaUsage.used < limit,
    )
    with quota_db.begin() as conn:
        if conn.scalar(stmt.returning(QuotaUsage.used)) is None:
            raise QuotaExceeded


def exhausted(bucket):
    with quota_db.begin() as conn:
        conn.execute(update(QuotaUsage).where(
            QuotaUsage.day == today(), QuotaUsage.bucket == bucket,
        ).values(used=limits[bucket]))


def usage(db):
    day = today()
    rows = db.execute(select(QuotaUsage.bucket, QuotaUsage.used).where(QuotaUsage.day == day))
    used = dict(rows.all())
    return {
        "day": day,
        "buckets": {
            name: {"limit": limit, "used": used.get(name, 0),
                   "remaining": max(0, limit - used.get(name, 0))}
            for name, limit in limits.items()
        },
    }
