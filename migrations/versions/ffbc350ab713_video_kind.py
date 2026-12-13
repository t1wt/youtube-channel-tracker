"""video kind"""

from alembic import op
import sqlalchemy as sa

revision = "ffbc350ab713"
down_revision = "ab87c1d23b04"


def upgrade():
    op.add_column("videos", sa.Column("kind", sa.String(), server_default="video", nullable=False))


def downgrade():
    op.drop_column("videos", "kind")
