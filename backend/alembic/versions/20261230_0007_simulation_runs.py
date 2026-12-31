"""Add simulation_runs queue and worker_heartbeats tables for Phase 3 execution.

Revision ID: 20261230_0007
Revises: 20261229_0006
Create Date: 2026-12-30 18:30:00+00:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "20261230_0007"
down_revision: str | Sequence[str] | None = "20261229_0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create persistent simulation_runs queue and worker_heartbeats tables."""
    op.create_table(
        "simulation_runs",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("owner_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source_artifact_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("source_artifact_revision", sa.Integer(), nullable=True),
        sa.Column("input_type", sa.String(length=24), nullable=False),
        sa.Column("input_snapshot", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("circuit_fingerprint", sa.String(length=64), nullable=False),
        sa.Column(
            "circuit_schema_version", sa.String(length=16), server_default="1.0", nullable=False
        ),
        sa.Column("simulation_mode", sa.String(length=24), nullable=False),
        sa.Column(
            "simulator_name", sa.String(length=32), server_default="qiskit_aer", nullable=False
        ),
        sa.Column("config", postgresql.JSONB(astext_type=sa.Text()), server_default="{}", nullable=False),
        sa.Column("requested_shots", sa.Integer(), nullable=True),
        sa.Column("status", sa.String(length=24), server_default="queued", nullable=False),
        sa.Column("attempt_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("max_attempts", sa.Integer(), server_default="2", nullable=False),
        sa.Column("worker_id", sa.String(length=128), nullable=True),
        sa.Column("lease_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("heartbeat_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("duration_ms", sa.Float(), nullable=True),
        sa.Column(
            "result_schema_version", sa.String(length=16), server_default="1.0", nullable=False
        ),
        sa.Column("result_payload", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("error_code", sa.String(length=64), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("cancellation_requested_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("retention_expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("idempotency_key", sa.String(length=128), nullable=True),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["users.id"],
            name="fk_simulation_runs_owner_id_users",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["source_artifact_id"],
            ["saved_artifacts.id"],
            name="fk_simulation_runs_source_artifact_id_saved_artifacts",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_simulation_runs"),
        sa.CheckConstraint(
            "status IN ('queued', 'running', 'succeeded', 'failed', 'timed_out', 'cancelled')",
            name="simulation_runs_status_valid",
        ),
        sa.CheckConstraint(
            "input_type IN ('circuit_ir', 'qiskit_subset')",
            name="simulation_runs_input_type_valid",
        ),
        sa.CheckConstraint(
            "simulation_mode IN ('shot_based', 'statevector', 'validation_only')",
            name="simulation_runs_mode_valid",
        ),
        sa.CheckConstraint(
            "requested_shots IS NULL OR (requested_shots >= 1 AND requested_shots <= 8192)",
            name="simulation_runs_shots_range",
        ),
        sa.CheckConstraint("attempt_count >= 0", name="simulation_runs_attempts_nonneg"),
        sa.CheckConstraint("max_attempts >= 1", name="simulation_runs_max_attempts_pos"),
    )
    op.create_index("ix_simulation_runs_owner_id", "simulation_runs", ["owner_id"], unique=False)
    op.create_index(
        "ix_simulation_runs_source_artifact_id",
        "simulation_runs",
        ["source_artifact_id"],
        unique=False,
    )
    op.create_index(
        "ix_simulation_runs_queue_claim", "simulation_runs", ["status", "created_at"], unique=False
    )
    op.create_index(
        "ix_simulation_runs_owner_created",
        "simulation_runs",
        ["owner_id", "created_at"],
        unique=False,
    )
    op.create_index(
        "ix_simulation_runs_lease_sweep",
        "simulation_runs",
        ["status", "lease_expires_at"],
        unique=False,
    )
    op.create_index(
        "ix_simulation_runs_retention", "simulation_runs", ["retention_expires_at"], unique=False
    )
    op.create_index(
        "uq_simulation_runs_owner_idempotency",
        "simulation_runs",
        ["owner_id", "idempotency_key"],
        unique=True,
        postgresql_where=sa.text("idempotency_key IS NOT NULL"),
    )

    op.create_table(
        "worker_heartbeats",
        sa.Column("worker_id", sa.String(length=128), nullable=False),
        sa.Column("runner_backend", sa.String(length=32), nullable=False),
        sa.Column("qiskit_version", sa.String(length=32), nullable=False),
        sa.Column("aer_version", sa.String(length=32), nullable=False),
        sa.Column("active_jobs", sa.Integer(), server_default="0", nullable=False),
        sa.Column("max_concurrent_jobs", sa.Integer(), server_default="2", nullable=False),
        sa.Column(
            "started_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "last_heartbeat_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("worker_id", name="pk_worker_heartbeats"),
    )


def downgrade() -> None:
    """Drop worker_heartbeats and simulation_runs tables cleanly."""
    op.drop_table("worker_heartbeats")
    op.drop_index("uq_simulation_runs_owner_idempotency", table_name="simulation_runs")
    op.drop_index("ix_simulation_runs_retention", table_name="simulation_runs")
    op.drop_index("ix_simulation_runs_lease_sweep", table_name="simulation_runs")
    op.drop_index("ix_simulation_runs_owner_created", table_name="simulation_runs")
    op.drop_index("ix_simulation_runs_queue_claim", table_name="simulation_runs")
    op.drop_index("ix_simulation_runs_source_artifact_id", table_name="simulation_runs")
    op.drop_index("ix_simulation_runs_owner_id", table_name="simulation_runs")
    op.drop_table("simulation_runs")
