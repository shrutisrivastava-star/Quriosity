"""Add is_retired lifecycle column to sections for non-destructive curriculum sync.

Revision ID: 20261228_0004
Revises: 20261227_0003
Create Date: 2026-12-28 11:00:00+00:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "20261228_0004"
down_revision: str | Sequence[str] | None = "20261227_0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add Section.is_retired so omitted sections retire cleanly without deleting rows."""
    op.add_column(
        "sections",
        sa.Column("is_retired", sa.Boolean(), server_default="false", nullable=False),
    )


def downgrade() -> None:
    """Drop Section.is_retired."""
    op.drop_column("sections", "is_retired")
