from datetime import date, datetime
from typing import Annotated

from sqlalchemy import BigInteger, CheckConstraint, DateTime, ForeignKey, Index, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


Timestamp = Annotated[datetime, mapped_column(DateTime(timezone=True))]
Counter = Annotated[int, mapped_column(BigInteger)]


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    login: Mapped[str] = mapped_column(String(64), unique=True)
    password_hash: Mapped[str]


class LoginSession(Base):
    __tablename__ = "sessions"

    token_hash: Mapped[str] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    expires_at: Mapped[Timestamp]


class Channel(Base):
    __tablename__ = "channels"

    id: Mapped[str] = mapped_column(primary_key=True)
    title: Mapped[str]
    handle: Mapped[str | None]
    uploads_playlist: Mapped[str]
    description: Mapped[str]
    avatar_url: Mapped[str | None]
    country: Mapped[str | None]
    published_at: Mapped[Timestamp]
    updated_at: Mapped[Timestamp]


class Video(Base):
    __tablename__ = "videos"
    __table_args__ = (Index("ix_videos_channel_published", "channel_id", "published_at"),)

    id: Mapped[str] = mapped_column(primary_key=True)
    channel_id: Mapped[str] = mapped_column(ForeignKey("channels.id"))
    title: Mapped[str]
    description: Mapped[str]
    thumbnail_url: Mapped[str | None]
    tags: Mapped[list[str] | None] = mapped_column(JSONB)
    category_id: Mapped[str | None]
    kind: Mapped[str] = mapped_column(server_default="video")
    duration_seconds: Mapped[int | None]
    privacy_status: Mapped[str | None]
    available: Mapped[bool]
    published_at: Mapped[Timestamp]
    updated_at: Mapped[Timestamp]


class TrackedChannel(Base):
    __tablename__ = "tracked_channels"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    channel_id: Mapped[str] = mapped_column(ForeignKey("channels.id"), primary_key=True)


class TrackedVideo(Base):
    __tablename__ = "tracked_videos"
    __table_args__ = (
        CheckConstraint("slot BETWEEN 1 AND 50", name="video_slot_range"),
        UniqueConstraint("user_id", "slot"),
    )

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    video_id: Mapped[str] = mapped_column(ForeignKey("videos.id"), primary_key=True)
    slot: Mapped[int]


class ChannelSnapshot(Base):
    __tablename__ = "channel_snapshots"

    channel_id: Mapped[str] = mapped_column(ForeignKey("channels.id"), primary_key=True)
    recorded_at: Mapped[Timestamp] = mapped_column(primary_key=True)
    views: Mapped[Counter]
    subscribers: Mapped[Counter | None]
    video_count: Mapped[int]


class VideoSnapshot(Base):
    __tablename__ = "video_snapshots"

    video_id: Mapped[str] = mapped_column(ForeignKey("videos.id"), primary_key=True)
    recorded_at: Mapped[Timestamp] = mapped_column(primary_key=True)
    views: Mapped[Counter]
    likes: Mapped[Counter | None]
    comments: Mapped[Counter | None]


class QuotaUsage(Base):
    __tablename__ = "quota_usage"

    day: Mapped[date] = mapped_column(primary_key=True)
    bucket: Mapped[str] = mapped_column(primary_key=True)
    used: Mapped[int]


class MetadataChange(Base):
    __tablename__ = "metadata_changes"
    __table_args__ = (
        Index("ix_changes_entity", "entity", "entity_id", "id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    entity: Mapped[str]
    entity_id: Mapped[str]
    changed_at: Mapped[Timestamp]
    changes: Mapped[dict] = mapped_column(JSONB)
