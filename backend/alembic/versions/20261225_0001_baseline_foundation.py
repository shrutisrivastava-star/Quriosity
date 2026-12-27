"""Initial empty Phase 0D baseline revision.

Establishes a versioned Alembic starting point cleanly before domain tables
are introduced in Phase 0E (users/auth) and Phase 1+ (curriculum, circuits, runs, AI).

Revision ID: 20261225_0001
Revises:
Create Date: 2026-12-25 00:00:00+00:00
"""

from __future__ import annotations

from collections.abc import Sequence

# revision identifiers, used by Alembic.
revision: str = "20261225_0001"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Phase 0D persistence baseline: no speculative domain tables created yet."""


def downgrade() -> None:
    """Revert empty Phase 0D persistence baseline."""
