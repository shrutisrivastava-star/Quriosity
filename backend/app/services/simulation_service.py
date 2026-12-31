"""Simulation job queue, quota, ownership, cancellation, and retention service."""

from __future__ import annotations

import hashlib
import json
from collections import defaultdict, deque
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, cast
from uuid import UUID

from fastapi import status
from sqlalchemy import CursorResult, delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.circuits.qiskit_subset import (
    check_execution_mode_compatibility,
    parse_qiskit_subset_to_ir,
)
from app.circuits.validator import validate_circuit_payload
from app.core.config import Settings
from app.core.errors import AppError
from app.db.models import SavedArtifact, SimulationRun, User, WorkerHeartbeat
from app.schemas.simulation import (
    CodeLabExampleItem,
    CodeLabExamplesData,
    CreateSimulationRunRequest,
    NormalizedSimulationResult,
    SimulationRunDetail,
    SimulationRunListData,
    SimulationRunSummary,
)

REPO_ROOT = Path(__file__).resolve().parents[3]
EXAMPLES_PATH = REPO_ROOT / "shared" / "simulation" / "examples.v1.json"


class UserRateLimiter:
    """In-memory sliding-window per-user rate guard for simulation submissions."""

    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def check_and_record(
        self,
        user_id: UUID,
        *,
        max_requests: int,
        window_seconds: int,
        now_monotonic: float,
    ) -> None:
        key = str(user_id)
        bucket = self._hits[key]
        cutoff = now_monotonic - float(window_seconds)
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= max_requests:
            raise AppError(
                code="SIMULATION_RATE_LIMIT_EXCEEDED",
                message=(
                    f"Too many simulation submissions ({max_requests} allowed per "
                    f"{window_seconds}s). Wait briefly before submitting again."
                ),
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        bucket.append(now_monotonic)

    def reset(self) -> None:
        self._hits.clear()


simulation_rate_limiter = UserRateLimiter()


def load_code_lab_examples() -> CodeLabExamplesData:
    """Load curated Phase 3 Code Lab educational examples from shared JSON."""
    raw = json.loads(EXAMPLES_PATH.read_text(encoding="utf-8"))
    items = [CodeLabExampleItem.model_validate(item) for item in raw.get("examples", [])]
    return CodeLabExamplesData(examples=items)


def compute_circuit_fingerprint(circuit: dict[str, Any]) -> str:
    """Compute canonical SHA-256 fingerprint for stale-result detection across edits."""
    canonical = json.dumps(circuit, sort_keys=True, separators=(",", ":"), allow_nan=False)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _matches_idempotent_submission(
    existing: SimulationRun,
    *,
    input_type: str,
    execution_mode: str,
    shots: int | None,
    seed: int | None,
    pre_measurement_statevector: bool,
    source_artifact_id: UUID | None,
    source_artifact_revision: int | None,
    circuit_fingerprint: str,
    source_text: str | None,
) -> bool:
    """Return True iff the persisted run matches all material inputs of the request."""
    cfg = existing.config or {}
    snap = existing.input_snapshot or {}
    return (
        existing.input_type == input_type
        and existing.simulation_mode == execution_mode
        and existing.requested_shots == shots
        and cfg.get("seed") == seed
        and bool(cfg.get("pre_measurement_statevector", False)) == bool(pre_measurement_statevector)
        and existing.source_artifact_id == source_artifact_id
        and existing.source_artifact_revision == source_artifact_revision
        and existing.circuit_fingerprint == circuit_fingerprint
        and snap.get("source") == source_text
    )


def _parse_run_uuid(raw_id: str) -> UUID:
    try:
        return UUID(raw_id)
    except ValueError as exc:
        raise AppError(
            code="SIMULATION_RUN_NOT_FOUND",
            message="The requested simulation run was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        ) from exc


def _to_summary(row: SimulationRun) -> SimulationRunSummary:
    return SimulationRunSummary(
        id=row.id,
        status=row.status,
        input_type=row.input_type,
        execution_mode=row.simulation_mode,
        simulator_name=row.simulator_name,
        requested_shots=row.requested_shots,
        circuit_fingerprint=row.circuit_fingerprint,
        source_artifact_id=row.source_artifact_id,
        source_artifact_revision=row.source_artifact_revision,
        attempt_count=row.attempt_count,
        duration_ms=row.duration_ms,
        error_code=row.error_code,
        error_message=row.error_message,
        created_at=row.created_at,
        started_at=row.started_at,
        completed_at=row.completed_at,
        cancelled_at=row.cancelled_at,
    )


def _to_detail(row: SimulationRun) -> SimulationRunDetail:
    parsed_result: NormalizedSimulationResult | None = None
    if row.result_payload is not None:
        parsed_result = NormalizedSimulationResult.model_validate(row.result_payload)
    raw_circuit = (row.input_snapshot or {}).get("circuit")
    circuit_snapshot = dict(raw_circuit) if isinstance(raw_circuit, dict) else None
    base = _to_summary(row)
    return SimulationRunDetail(
        **base.model_dump(),
        result_schema_version=row.result_schema_version,
        result=parsed_result,
        circuit_snapshot=circuit_snapshot,
        config=dict(row.config or {}),
        retention_expires_at=row.retention_expires_at,
    )


async def ensure_worker_available(session: AsyncSession, settings: Settings) -> None:
    """Reject submissions cleanly with 503 when no isolated worker coordinator is live."""
    if not settings.simulation_require_active_worker:
        return
    cutoff = datetime.now(UTC) - timedelta(seconds=settings.simulation_worker_heartbeat_ttl_seconds)
    active_count = int(
        (
            await session.execute(
                select(func.count(WorkerHeartbeat.worker_id)).where(
                    WorkerHeartbeat.last_heartbeat_at >= cutoff
                )
            )
        ).scalar_one()
    )
    if active_count < 1:
        raise AppError(
            code="WORKER_UNAVAILABLE",
            message=(
                "The isolated quantum simulation worker is currently unavailable. "
                "Your circuit or code draft remains preserved; retry once the worker is online."
            ),
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )


async def submit_simulation_run(
    session: AsyncSession,
    *,
    owner_id: UUID,
    body: CreateSimulationRunRequest,
    settings: Settings,
    now_monotonic: float,
) -> tuple[SimulationRunDetail, bool]:
    """Validate input, serialize per-user admission via PostgreSQL row lock, and enqueue a run.

    Returns `(detail, created_new)` where `created_new=False` indicates an idempotent replay.
    """
    if body.source_artifact_id is not None:
        owned_art = (
            await session.execute(
                select(SavedArtifact).where(
                    SavedArtifact.id == body.source_artifact_id,
                    SavedArtifact.owner_id == owner_id,
                )
            )
        ).scalar_one_or_none()
        if owned_art is None:
            raise AppError(
                code="ARTIFACT_NOT_FOUND",
                message="The linked saved artifact was not found.",
                status_code=status.HTTP_404_NOT_FOUND,
            )

    # Validate & normalize input snapshot strictly before acquiring admission locks.
    if body.input_type == "circuit_ir":
        validation, canonical = validate_circuit_payload(
            body.circuit,
            max_qubits=settings.circuit_max_qubits,
            max_clbits=settings.circuit_max_clbits,
            max_operations=settings.circuit_max_operations,
            max_payload_bytes=settings.circuit_max_payload_bytes,
        )
        if not validation.valid or canonical is None or validation.normalized_circuit is None:
            first_err = next((d for d in validation.diagnostics if d.severity == "error"), None)
            raise AppError(
                code="CIRCUIT_VALIDATION_FAILED",
                message=(
                    first_err.message
                    if first_err is not None
                    else "Circuit failed deterministic validation before simulation."
                ),
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                details=[d.model_dump() for d in validation.diagnostics],
            )
        normalized_circuit = validation.normalized_circuit
        snapshot: dict[str, Any] = {
            "circuit": normalized_circuit,
            "source": None,
        }
    elif body.input_type == "qiskit_subset":
        if body.source is None or not body.source.strip():
            raise AppError(
                code="SUBSET_EMPTY_SOURCE",
                message="Provide Qiskit subset Python source to simulate.",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )
        parsed = parse_qiskit_subset_to_ir(
            body.source,
            max_qubits=settings.circuit_max_qubits,
            max_clbits=settings.circuit_max_clbits,
            max_operations=settings.circuit_max_operations,
            max_payload_bytes=settings.circuit_max_payload_bytes,
            fallback_name=body.fallback_name or "Code Lab Experiment",
        )
        if not parsed.valid or parsed.normalized_circuit is None:
            first_diag = parsed.diagnostics[0] if parsed.diagnostics else None
            raise AppError(
                code="SUBSET_CONVERSION_FAILED",
                message=(
                    first_diag.message
                    if first_diag is not None
                    else "Code uses constructs outside the documented V1 Qiskit subset."
                ),
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                details=[d.model_dump() for d in parsed.diagnostics],
            )
        normalized_circuit = parsed.normalized_circuit
        snapshot = {
            "circuit": normalized_circuit,
            "source": body.source,
        }
    else:
        raise AppError(
            code="UNSUPPORTED_INPUT_TYPE",
            message=f"Unsupported simulation input type: {body.input_type!r}.",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )

    shots_for_mode = body.shots if body.execution_mode == "shot_based" else None
    compat_issue = check_execution_mode_compatibility(
        normalized_circuit,
        mode=body.execution_mode,
        shots=shots_for_mode,
        statevector_max_qubits=settings.simulation_statevector_max_qubits,
        pre_measurement_statevector=body.pre_measurement_statevector,
    )
    if compat_issue is not None:
        err_code, err_msg = compat_issue
        raise AppError(
            code=err_code,
            message=err_msg,
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )

    circuit_fingerprint = compute_circuit_fingerprint(normalized_circuit)

    # Acquire per-user row lock in PostgreSQL so concurrent submissions for the same user
    # serialize cleanly (without blocking unrelated users) across multiple API processes.
    try:
        locked_user_id = (
            await session.execute(select(User.id).where(User.id == owner_id).with_for_update())
        ).scalar_one_or_none()
        if locked_user_id is None:
            await session.rollback()
            raise AppError(
                code="AUTH_USER_NOT_FOUND",
                message="User account was not found.",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        if body.idempotency_key:
            existing_idem = (
                await session.execute(
                    select(SimulationRun).where(
                        SimulationRun.owner_id == owner_id,
                        SimulationRun.idempotency_key == body.idempotency_key,
                    )
                )
            ).scalar_one_or_none()
            if existing_idem is not None:
                matches = _matches_idempotent_submission(
                    existing_idem,
                    input_type=body.input_type,
                    execution_mode=body.execution_mode,
                    shots=shots_for_mode,
                    seed=body.seed,
                    pre_measurement_statevector=body.pre_measurement_statevector,
                    source_artifact_id=body.source_artifact_id,
                    source_artifact_revision=body.source_artifact_revision,
                    circuit_fingerprint=circuit_fingerprint,
                    source_text=snapshot.get("source"),
                )
                detail = _to_detail(existing_idem) if matches else None
                await session.rollback()
                if detail is None:
                    raise AppError(
                        code="IDEMPOTENCY_KEY_CONFLICT",
                        message=(
                            "The supplied idempotency key has already been used for a "
                            "different simulation payload."
                        ),
                        status_code=status.HTTP_409_CONFLICT,
                    )
                return detail, False

        await ensure_worker_available(session, settings)

        simulation_rate_limiter.check_and_record(
            owner_id,
            max_requests=settings.simulation_rate_limit_max_requests,
            window_seconds=settings.simulation_rate_limit_window_seconds,
            now_monotonic=now_monotonic,
        )

        active_count = int(
            (
                await session.execute(
                    select(func.count(SimulationRun.id)).where(
                        SimulationRun.owner_id == owner_id,
                        SimulationRun.status.in_(["queued", "running"]),
                    )
                )
            ).scalar_one()
        )
        if active_count >= settings.simulation_user_max_active:
            await session.rollback()
            raise AppError(
                code="SIMULATION_QUEUE_QUOTA_EXCEEDED",
                message=(
                    f"Maximum {settings.simulation_user_max_active} concurrent/queued "
                    "simulation jobs per user reached. Wait for an active run to complete "
                    "or cancel one."
                ),
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        now = datetime.now(UTC)
        run = SimulationRun(
            owner_id=owner_id,
            source_artifact_id=body.source_artifact_id,
            source_artifact_revision=body.source_artifact_revision,
            input_type=body.input_type,
            input_snapshot=snapshot,
            circuit_fingerprint=circuit_fingerprint,
            circuit_schema_version="1.0",
            simulation_mode=body.execution_mode,
            simulator_name="qiskit_aer",
            config={
                "shots": shots_for_mode,
                "seed": body.seed,
                "pre_measurement_statevector": body.pre_measurement_statevector,
                "statevector_max_qubits": settings.simulation_statevector_max_qubits,
                "max_result_bytes": settings.simulation_max_result_bytes,
            },
            requested_shots=shots_for_mode,
            status="queued",
            attempt_count=0,
            max_attempts=settings.worker_max_attempts,
            created_at=now,
            retention_expires_at=now + timedelta(days=settings.simulation_retention_days),
            idempotency_key=body.idempotency_key,
        )
        session.add(run)
        try:
            await session.commit()
            await session.rollback()
        except IntegrityError as exc:
            await session.rollback()
            if body.idempotency_key:
                replay = (
                    await session.execute(
                        select(SimulationRun).where(
                            SimulationRun.owner_id == owner_id,
                            SimulationRun.idempotency_key == body.idempotency_key,
                        )
                    )
                ).scalar_one_or_none()
                if replay is not None:
                    matches = _matches_idempotent_submission(
                        replay,
                        input_type=body.input_type,
                        execution_mode=body.execution_mode,
                        shots=shots_for_mode,
                        seed=body.seed,
                        pre_measurement_statevector=body.pre_measurement_statevector,
                        source_artifact_id=body.source_artifact_id,
                        source_artifact_revision=body.source_artifact_revision,
                        circuit_fingerprint=circuit_fingerprint,
                        source_text=snapshot.get("source"),
                    )
                    if not matches:
                        raise AppError(
                            code="IDEMPOTENCY_KEY_CONFLICT",
                            message=(
                                "The supplied idempotency key has already been used for a "
                                "different simulation payload."
                            ),
                            status_code=status.HTTP_409_CONFLICT,
                        ) from exc
                    return _to_detail(replay), False
            raise
        await session.refresh(run)
        return _to_detail(run), True
    except AppError:
        await session.rollback()
        raise
    except Exception:
        await session.rollback()
        raise


async def get_owner_simulation_run(
    session: AsyncSession,
    *,
    owner_id: UUID,
    raw_run_id: str,
) -> SimulationRunDetail:
    """Return one owned simulation run or 404 without revealing non-owned existence."""
    run_id = _parse_run_uuid(raw_run_id)
    row = (
        await session.execute(
            select(SimulationRun).where(
                SimulationRun.id == run_id,
                SimulationRun.owner_id == owner_id,
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise AppError(
            code="SIMULATION_RUN_NOT_FOUND",
            message="The requested simulation run was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    return _to_detail(row)


async def list_owner_simulation_runs(
    session: AsyncSession,
    *,
    owner_id: UUID,
    source_artifact_id: UUID | None = None,
    limit: int = 20,
    offset: int = 0,
) -> SimulationRunListData:
    """List owner-scoped simulation runs newest first."""
    filters = [SimulationRun.owner_id == owner_id]
    if source_artifact_id is not None:
        filters.append(SimulationRun.source_artifact_id == source_artifact_id)

    total = int(
        (await session.execute(select(func.count(SimulationRun.id)).where(*filters))).scalar_one()
    )
    rows = list(
        (
            await session.execute(
                select(SimulationRun)
                .where(*filters)
                .order_by(SimulationRun.created_at.desc(), SimulationRun.id.desc())
                .limit(limit)
                .offset(offset)
            )
        )
        .scalars()
        .all()
    )
    return SimulationRunListData(
        items=[_to_summary(row) for row in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


async def cancel_owner_simulation_run(
    session: AsyncSession,
    *,
    owner_id: UUID,
    raw_run_id: str,
) -> SimulationRunDetail:
    """Cancel a queued run immediately or flag a running job for coordinator termination."""
    run_id = _parse_run_uuid(raw_run_id)
    row = (
        await session.execute(
            select(SimulationRun)
            .where(
                SimulationRun.id == run_id,
                SimulationRun.owner_id == owner_id,
            )
            .with_for_update()
        )
    ).scalar_one_or_none()
    if row is None:
        raise AppError(
            code="SIMULATION_RUN_NOT_FOUND",
            message="The requested simulation run was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    now = datetime.now(UTC)
    if row.status == "queued":
        row.status = "cancelled"
        row.cancellation_requested_at = now
        row.cancelled_at = now
        row.completed_at = now
        row.error_code = "EXECUTION_CANCELLED"
        row.error_message = "Simulation run was cancelled before execution."
        await session.commit()
        await session.refresh(row)
        return _to_detail(row)

    if row.status == "running":
        if row.cancellation_requested_at is None:
            row.cancellation_requested_at = now
            await session.commit()
            await session.refresh(row)
        return _to_detail(row)

    raise AppError(
        code="SIMULATION_ALREADY_TERMINAL",
        message=f"Simulation run is already in terminal state '{row.status}'.",
        status_code=status.HTTP_409_CONFLICT,
    )


async def purge_expired_simulation_runs(session: AsyncSession, *, batch_size: int = 500) -> int:
    """Delete simulation run rows past retention expiration in a bounded batch."""
    now = datetime.now(UTC)
    expired_ids = list(
        (
            await session.execute(
                select(SimulationRun.id)
                .where(
                    SimulationRun.retention_expires_at < now,
                    SimulationRun.status.notin_(["queued", "running"]),
                )
                .limit(batch_size)
            )
        )
        .scalars()
        .all()
    )
    if not expired_ids:
        return 0
    res = cast(
        CursorResult[Any],
        await session.execute(delete(SimulationRun).where(SimulationRun.id.in_(expired_ids))),
    )
    await session.commit()
    return int(res.rowcount or 0)


async def try_mark_run_cancelled_if_requested(
    session: AsyncSession,
    *,
    run_id: UUID,
    worker_id: str,
) -> bool:
    """Atomically finalize cancellation if a running job was flagged for cancel."""
    now = datetime.now(UTC)
    res = cast(
        CursorResult[Any],
        await session.execute(
            update(SimulationRun)
            .where(
                SimulationRun.id == run_id,
                SimulationRun.worker_id == worker_id,
                SimulationRun.status == "running",
                SimulationRun.cancellation_requested_at.is_not(None),
            )
            .values(
                status="cancelled",
                cancelled_at=now,
                completed_at=now,
                error_code="EXECUTION_CANCELLED",
                error_message="Simulation run was cancelled during execution.",
            )
        ),
    )
    await session.commit()
    return bool(res.rowcount and res.rowcount > 0)
