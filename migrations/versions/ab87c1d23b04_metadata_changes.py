"""metadata changes"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "ab87c1d23b04"
down_revision = "ffc5e2224369"


def upgrade():
    op.create_table(
        "metadata_changes",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("entity", sa.String, nullable=False),
        sa.Column("entity_id", sa.String, nullable=False),
        sa.Column("changed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("changes", JSONB, nullable=False),
    )
    op.create_index("ix_changes_entity", "metadata_changes", ["entity", "entity_id", "id"])
    op.execute("""
        CREATE FUNCTION log_metadata_change() RETURNS trigger AS $$
        DECLARE
            before_row jsonb := to_jsonb(OLD);
            after_row jsonb := to_jsonb(NEW);
            diff jsonb;
        BEGIN
            SELECT jsonb_object_agg(key, jsonb_build_object(
                'old', before_row -> key, 'new', value
            )) INTO diff
            FROM jsonb_each(after_row)
            WHERE key NOT IN ('updated_at', 'id', 'channel_id', 'uploads_playlist')
              AND before_row -> key IS DISTINCT FROM value;

            IF diff IS NOT NULL THEN
                INSERT INTO metadata_changes (entity, entity_id, changed_at, changes)
                VALUES (TG_TABLE_NAME, NEW.id, clock_timestamp(), diff);
            END IF;
            RETURN NEW;
        END;
        $$ LANGUAGE plpgsql
    """)
    for table in ("channels", "videos"):
        op.execute(f"""
            CREATE TRIGGER record_changes AFTER UPDATE ON {table}
            FOR EACH ROW EXECUTE FUNCTION log_metadata_change()
        """)


def downgrade():
    for table in ("channels", "videos"):
        op.execute(f"DROP TRIGGER record_changes ON {table}")
    op.execute("DROP FUNCTION log_metadata_change()")
    op.drop_table("metadata_changes")
