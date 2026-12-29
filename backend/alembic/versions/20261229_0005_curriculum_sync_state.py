"""Add database-backed curriculum_sync_state generation counter & statement triggers.

Revision ID: 20261229_0005
Revises: 20261228_0004
Create Date: 2026-12-29 09:00:00+00:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "20261229_0005"
down_revision: str | Sequence[str] | None = "20261228_0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create singleton curriculum_sync_state and triggers bumping generation on commit."""
    op.create_table(
        "curriculum_sync_state",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("generation", sa.BigInteger(), server_default="1", nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_curriculum_sync_state"),
        sa.CheckConstraint("id = 1", name="curriculum_sync_state_singleton"),
    )
    op.execute(
        "INSERT INTO curriculum_sync_state (id, generation) VALUES (1, 1) "
        "ON CONFLICT (id) DO NOTHING;"
    )
    op.execute(
        """
        CREATE OR REPLACE FUNCTION bump_curriculum_sync_generation()
        RETURNS TRIGGER AS $$
        BEGIN
            INSERT INTO curriculum_sync_state (id, generation, updated_at)
            VALUES (1, 1, now())
            ON CONFLICT (id) DO UPDATE
            SET generation = curriculum_sync_state.generation + 1,
                updated_at = now();
            RETURN NULL;
        END;
        $$ LANGUAGE plpgsql;
        """
    )
    for table_name in ("curriculum_versions", "courses", "sections", "lessons"):
        op.execute(
            f"""
            CREATE TRIGGER trg_{table_name}_bump_sync_generation
            AFTER INSERT OR UPDATE OR DELETE ON {table_name}
            FOR EACH STATEMENT
            EXECUTE FUNCTION bump_curriculum_sync_generation();
            """
        )


def downgrade() -> None:
    """Drop curriculum generation triggers, function, and singleton state table."""
    for table_name in ("lessons", "sections", "courses", "curriculum_versions"):
        op.execute(f"DROP TRIGGER IF EXISTS trg_{table_name}_bump_sync_generation ON {table_name};")
    op.execute("DROP FUNCTION IF EXISTS bump_curriculum_sync_generation();")
    op.drop_table("curriculum_sync_state")
