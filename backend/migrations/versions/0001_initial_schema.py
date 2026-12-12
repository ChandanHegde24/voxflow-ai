"""Create users and transcriptions tables.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0001_initial_schema"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create the normalized account and transcription tables."""
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=False),
        sa.Column("password_hash", sa.String(length=256), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.PrimaryKeyConstraint("id", name="pk_users"),
        sa.UniqueConstraint("email", name="uq_users_email"),
    )
    op.create_table(
        "transcriptions",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("user_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=True),
        sa.Column("original_text", sa.Text(), nullable=False),
        sa.Column("edited_text", sa.Text(), nullable=True),
        sa.Column("language", sa.String(length=16), nullable=True),
        sa.Column("duration", sa.Numeric(precision=12, scale=3), nullable=True),
        sa.Column("status", sa.String(length=16), server_default="completed", nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "status IN ('recording', 'processing', 'completed', 'failed', 'interrupted')",
            name="ck_transcriptions_status",
        ),
        sa.CheckConstraint(
            "duration IS NULL OR duration >= 0", name="ck_transcriptions_duration_nonnegative"
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], ondelete="CASCADE", name="fk_transcriptions_user_id_users"
        ),
        sa.PrimaryKeyConstraint("id", name="pk_transcriptions"),
    )
    op.create_index(
        "ix_transcriptions_user_created",
        "transcriptions",
        ["user_id", "created_at"],
    )
    op.create_index(
        "ix_transcriptions_user_status",
        "transcriptions",
        ["user_id", "status"],
    )


def downgrade() -> None:
    """Drop dependent records before accounts."""
    op.drop_index("ix_transcriptions_user_status", table_name="transcriptions")
    op.drop_index("ix_transcriptions_user_created", table_name="transcriptions")
    op.drop_table("transcriptions")
    op.drop_table("users")
