"""Add saved_artifacts table for Phase 2 persistent Quantum Circuit Studio circuits.

Revision ID: 20261229_0006
Revises: 20261229_0005
Create Date: 2026-12-29 10:00:00+00:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "20261229_0006"
down_revision: str | Sequence[str] | None = "20261229_0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create saved_artifacts table with owner FKs, bounds, optimistic revision, and indexes."""
    op.create_table(
        "saved_artifacts",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("owner_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("kind", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("schema_version", sa.String(length=16), server_default="1.0", nullable=False),
        sa.Column("payload", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("revision", sa.Integer(), server_default="1", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["users.id"],
            name="fk_saved_artifacts_owner_id_users",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_saved_artifacts"),
        sa.CheckConstraint("kind IN ('circuit', 'code')", name="saved_artifacts_kind_valid"),
        sa.CheckConstraint("char_length(btrim(name)) > 0", name="saved_artifacts_name_nonempty"),
        sa.CheckConstraint("revision >= 1", name="saved_artifacts_revision_pos"),
    )
    op.create_index("ix_saved_artifacts_owner_id", "saved_artifacts", ["owner_id"], unique=False)
    op.create_index(
        "ix_saved_artifacts_owner_kind_updated",
        "saved_artifacts",
        ["owner_id", "kind", "updated_at"],
        unique=False,
    )
    op.create_index(
        "ix_saved_artifacts_owner_updated",
        "saved_artifacts",
        ["owner_id", "updated_at"],
        unique=False,
    )


def downgrade() -> None:
    """Drop saved_artifacts table and indexes."""
    op.drop_index("ix_saved_artifacts_owner_updated", table_name="saved_artifacts")
    op.drop_index("ix_saved_artifacts_owner_kind_updated", table_name="saved_artifacts")
    op.drop_index("ix_saved_artifacts_owner_id", table_name="saved_artifacts")
    op.drop_table("saved_artifacts")
