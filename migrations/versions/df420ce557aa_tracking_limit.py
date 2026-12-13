"""Remove tracking slots."""

import sqlalchemy as sa
from alembic import op

revision = "df420ce557aa"
down_revision = "ffbc350ab713"


def upgrade():
    op.drop_column("tracked_videos", "slot")


def downgrade():
    op.add_column("tracked_videos", sa.Column("slot", sa.Integer()))
    op.execute("""
        WITH numbered AS (
            SELECT user_id, video_id, row_number() OVER (PARTITION BY user_id ORDER BY video_id) AS slot
            FROM tracked_videos
        )
        UPDATE tracked_videos AS t SET slot = n.slot FROM numbered AS n
        WHERE t.user_id = n.user_id AND t.video_id = n.video_id
    """)
    op.alter_column("tracked_videos", "slot", nullable=False)
    op.create_check_constraint("video_slot_range", "tracked_videos", "slot BETWEEN 1 AND 50")
    op.create_unique_constraint(None, "tracked_videos", ["user_id", "slot"])
