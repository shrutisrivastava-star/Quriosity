"""Trusted PostgreSQL-backed worker coordinator claiming jobs and launching isolated runners."""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import os
import signal
import subprocess
import sys
import uuid
from datetime import UTC, datetime, timedelta
from functools import lru_cache
from pathlib import Path
from typing import Any

from sqlalchemy import or_, select, text, update
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import Settings  # noqa: E402
from app.core.logging import configure_logging  # noqa: E402
from app.core.runtime import configure_windows_selector_event_loop  # noqa: E402
from app.db.engine import build_async_engine  # noqa: E402
from app.db.models import SimulationRun, WorkerHeartbeat  # noqa: E402
from app.db.session import create_session_factory  # noqa: E402
from worker.sandbox import (  # noqa: E402
    RUNNER_SCRIPT,
    SandboxRunOutcome,
    check_docker_available,
    resolve_worker_python,
    run_in_sandbox,
)

configure_windows_selector_event_loop()
logger = logging.getLogger("quriosity.worker.coordinator")


@lru_cache(maxsize=4)
def _resolve_simulator_versions(runner_backend: str) -> tuple[str, str]:
    """Resolve Qiskit/Aer versions without importing Qiskit inside the coordinator."""
    if runner_backend == "restricted_subprocess":
        try:
            proc = subprocess.run(
                [resolve_worker_python(), "-s", str(RUNNER_SCRIPT), "--versions"],
                cwd=str(ROOT_DIR),
                capture_output=True,
                text=True,
                timeout=10,
                check=False,
            )
            if proc.returncode == 0 and proc.stdout.strip():
                parsed = json.loads(proc.stdout)
                return (
                    str(parsed.get("qiskit_version", "2.6.3")),
                    str(parsed.get("aer_version", "0.18.4")),
                )
        except Exception:
            pass
    try:
        import qiskit  # type: ignore[import-not-found]
        import qiskit_aer  # type: ignore[import-not-found]

        return str(qiskit.__version__), str(qiskit_aer.__version__)
    except ImportError:
        return "2.6.3", "0.18.4"


async def register_heartbeat(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    worker_id: str,
    settings: Settings,
    active_jobs: int,
) -> None:
    """Upsert coordinator liveness heartbeat without holding open transactions."""
    now = datetime.now(UTC)
    qiskit_ver, aer_ver = _resolve_simulator_versions(settings.worker_runner_backend)
    async with session_factory() as session:
        existing = (
            await session.execute(
                select(WorkerHeartbeat).where(WorkerHeartbeat.worker_id == worker_id)
            )
        ).scalar_one_or_none()
        if existing is None:
            session.add(
                WorkerHeartbeat(
                    worker_id=worker_id,
                    runner_backend=settings.worker_runner_backend,
                    qiskit_version=qiskit_ver,
                    aer_version=aer_ver,
                    active_jobs=active_jobs,
                    max_concurrent_jobs=settings.worker_max_concurrent_jobs,
                    started_at=now,
                    last_heartbeat_at=now,
                )
            )
        else:
            existing.active_jobs = active_jobs
            existing.last_heartbeat_at = now
            existing.runner_backend = settings.worker_runner_backend
        await session.commit()


async def recover_stale_leases(
    session_factory: async_sessionmaker[AsyncSession],
) -> tuple[int, int]:
    """Re-queue or fail running jobs whose worker lease expired after a crash."""
    now = datetime.now(UTC)
    requeued = 0
    failed = 0
    async with session_factory() as session:
        stale_rows = list(
            (
                await session.execute(
                    select(SimulationRun)
                    .where(
                        SimulationRun.status == "running",
                        SimulationRun.lease_expires_at.is_not(None),
                        SimulationRun.lease_expires_at < now,
                    )
                    .with_for_update(skip_locked=True)
                )
            )
            .scalars()
            .all()
        )
        for row in stale_rows:
            if row.cancellation_requested_at is not None:
                row.status = "cancelled"
                row.cancelled_at = row.cancelled_at or now
                row.completed_at = now
                row.lease_expires_at = None
                row.result_payload = None
                row.error_code = "EXECUTION_CANCELLED"
                row.error_message = "Simulation run was cancelled after lease expiry."
                failed += 1
            elif row.attempt_count < row.max_attempts:
                row.status = "queued"
                row.worker_id = None
                row.lease_expires_at = None
                row.heartbeat_at = None
                requeued += 1
            else:
                row.status = "failed"
                row.completed_at = now
                row.lease_expires_at = None
                row.error_code = "WORKER_LEASE_EXPIRED"
                row.error_message = "Simulation worker lease expired across maximum retry attempts."
                failed += 1
        await session.commit()
    return requeued, failed


async def claim_next_queued_run(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    worker_id: str,
    lease_seconds: int,
) -> dict[str, Any] | None:
    """Atomically claim one queued simulation job via PostgreSQL SKIP LOCKED."""
    now = datetime.now(UTC)
    lease_until = now + timedelta(seconds=lease_seconds)
    async with session_factory() as session:
        claimed_id = (
            await session.execute(
                text(
                    """
                    UPDATE simulation_runs
                    SET status = 'running',
                        attempt_count = attempt_count + 1,
                        worker_id = :worker_id,
                        lease_expires_at = :lease_until,
                        heartbeat_at = :now,
                        started_at = COALESCE(started_at, :now)
                    WHERE id = (
                        SELECT id
                        FROM simulation_runs
                        WHERE status = 'queued'
                          AND cancellation_requested_at IS NULL
                        ORDER BY created_at ASC, id ASC
                        FOR UPDATE SKIP LOCKED
                        LIMIT 1
                    )
                    RETURNING id
                    """
                ),
                {
                    "worker_id": worker_id,
                    "lease_until": lease_until,
                    "now": now,
                },
            )
        ).scalar_one_or_none()
        await session.commit()
        if claimed_id is None:
            return None

        row = (
            await session.execute(select(SimulationRun).where(SimulationRun.id == claimed_id))
        ).scalar_one()
        return {
            "id": row.id,
            "attempt_count": row.attempt_count,
            "input_type": row.input_type,
            "input_snapshot": dict(row.input_snapshot),
            "simulation_mode": row.simulation_mode,
            "requested_shots": row.requested_shots,
            "config": dict(row.config or {}),
            "source_artifact_revision": row.source_artifact_revision,
            "created_at": row.created_at,
            "started_at": row.started_at or now,
            "cancellation_requested_at": row.cancellation_requested_at,
        }


async def renew_lease_and_check_cancel(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    run_id: uuid.UUID,
    worker_id: str,
    lease_seconds: int,
    attempt_count: int | None = None,
) -> bool:
    """Renew active lease iff worker & attempt own a non-expired running job; return stop signal."""
    now = datetime.now(UTC)
    lease_until = now + timedelta(seconds=lease_seconds)
    stmt = (
        update(SimulationRun)
        .where(
            SimulationRun.id == run_id,
            SimulationRun.worker_id == worker_id,
            SimulationRun.status == "running",
            or_(
                SimulationRun.lease_expires_at.is_(None),
                SimulationRun.lease_expires_at >= now,
            ),
        )
        .values(heartbeat_at=now, lease_expires_at=lease_until)
        .returning(SimulationRun.cancellation_requested_at)
    )
    if attempt_count is not None:
        stmt = stmt.where(SimulationRun.attempt_count == attempt_count)

    async with session_factory() as session:
        row = (await session.execute(stmt)).first()
        await session.commit()
        if row is None:
            logger.warning(
                "Lease renewal rejected for run_id=%s worker_id=%s attempt=%s; stopping sandbox",
                run_id,
                worker_id,
                attempt_count,
            )
            return True
        return row[0] is not None


async def finalize_claimed_run(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    run_id: uuid.UUID,
    worker_id: str,
    outcome: SandboxRunOutcome,
    started_at: datetime,
    attempt_count: int | None = None,
) -> bool:
    """Atomically finalize owned running job; reject stale, wrong-attempt, and cancelled runs."""
    completed_at = datetime.now(UTC)
    duration_ms = round(max(0.0, (completed_at - started_at).total_seconds() * 1000.0), 3)

    async with session_factory() as session:
        row = (
            await session.execute(
                select(SimulationRun).where(SimulationRun.id == run_id).with_for_update()
            )
        ).scalar_one_or_none()
        if row is None:
            return False
        if row.status != "running" or row.worker_id != worker_id:
            logger.warning(
                "Rejected stale/unowned result for run_id=%s worker_id=%s (status=%s owner=%s)",
                run_id,
                worker_id,
                row.status,
                row.worker_id,
            )
            return False
        if attempt_count is not None and row.attempt_count != attempt_count:
            logger.warning(
                "Rejected recycled-worker stale attempt run_id=%s worker=%s att=%s cur=%s",
                run_id,
                worker_id,
                attempt_count,
                row.attempt_count,
            )
            return False
        if row.lease_expires_at is not None and row.lease_expires_at < completed_at:
            logger.warning(
                "Rejected expired-lease result for run_id=%s worker_id=%s attempt=%s",
                run_id,
                worker_id,
                row.attempt_count,
            )
            return False

        if row.cancellation_requested_at is not None:
            row.status = "cancelled"
            row.cancelled_at = row.cancelled_at or completed_at
            row.completed_at = completed_at
            row.duration_ms = duration_ms
            row.result_payload = None
            row.error_code = "EXECUTION_CANCELLED"
            row.error_message = (
                outcome.error_message
                if outcome.status == "cancelled" and outcome.error_message
                else "Simulation run was cancelled before completion."
            )
            row.lease_expires_at = None
            await session.commit()
            if outcome.status != "cancelled":
                logger.warning(
                    "Rejected late %s result after cancellation request for run_id=%s worker_id=%s",
                    outcome.status,
                    run_id,
                    worker_id,
                )
                return False
            return True

        row.status = outcome.status
        row.completed_at = completed_at
        row.duration_ms = duration_ms
        row.result_payload = None if outcome.status == "cancelled" else outcome.result
        row.error_code = outcome.error_code
        row.error_message = outcome.error_message
        row.lease_expires_at = None
        if outcome.status == "cancelled":
            row.cancelled_at = row.cancelled_at or completed_at
        await session.commit()
        return True


async def process_one_job(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    job: dict[str, Any],
    worker_id: str,
    settings: Settings,
) -> None:
    """Watch cancellation/lease in parallel while running one isolated sandbox execution."""
    run_id: uuid.UUID = job["id"]
    attempt_count: int | None = job.get("attempt_count")
    if job.get("cancellation_requested_at") is not None:
        await finalize_claimed_run(
            session_factory,
            run_id=run_id,
            worker_id=worker_id,
            outcome=SandboxRunOutcome(
                status="cancelled",
                result=None,
                error_code="EXECUTION_CANCELLED",
                error_message="Simulation run was cancelled before execution.",
                isolation_level="skipped_cancelled",
            ),
            started_at=job["started_at"],
            attempt_count=attempt_count,
        )
        return

    queue_wait_ms = round(
        max(0.0, (job["started_at"] - job["created_at"]).total_seconds() * 1000.0),
        3,
    )
    runner_payload = {
        "job_id": str(run_id),
        "input_type": job["input_type"],
        "source_revision": job.get("source_artifact_revision"),
        "execution_mode": job["simulation_mode"],
        "shots": job.get("requested_shots"),
        "seed": job["config"].get("seed"),
        "pre_measurement_statevector": bool(
            job["config"].get("pre_measurement_statevector", False)
        ),
        "statevector_max_qubits": int(
            job["config"].get("statevector_max_qubits", settings.simulation_statevector_max_qubits)
        ),
        "max_result_bytes": int(
            job["config"].get("max_result_bytes", settings.simulation_max_result_bytes)
        ),
        "queue_wait_ms": queue_wait_ms,
        "circuit": job["input_snapshot"]["circuit"],
    }

    cancel_event = asyncio.Event()
    stop_watcher = asyncio.Event()

    async def _watch_loop() -> None:
        while not stop_watcher.is_set():
            try:
                should_cancel = await renew_lease_and_check_cancel(
                    session_factory,
                    run_id=run_id,
                    worker_id=worker_id,
                    lease_seconds=settings.worker_lease_seconds,
                    attempt_count=attempt_count,
                )
                if should_cancel:
                    cancel_event.set()
                    return
            except Exception:
                logger.exception("Error renewing lease for run_id=%s", run_id)
            with contextlib.suppress(TimeoutError):
                await asyncio.wait_for(stop_watcher.wait(), timeout=1.5)

    watcher = asyncio.create_task(_watch_loop())
    try:
        outcome = await run_in_sandbox(
            runner_payload,
            backend=settings.worker_runner_backend,
            docker_image=settings.worker_docker_image,
            wall_time_seconds=settings.simulation_max_wall_time_seconds,
            memory_mb=settings.worker_memory_mb,
            max_result_bytes=settings.simulation_max_result_bytes,
            cancel_event=cancel_event,
        )
    finally:
        stop_watcher.set()
        await watcher

    await finalize_claimed_run(
        session_factory,
        run_id=run_id,
        worker_id=worker_id,
        outcome=outcome,
        started_at=job["started_at"],
        attempt_count=attempt_count,
    )


async def run_coordinator(
    *,
    settings: Settings | None = None,
    stop_event: asyncio.Event | None = None,
    once: bool = False,
) -> int:
    """Run the worker coordinator polling loop until stopped or `once=True` finishes."""
    cfg = settings or Settings()
    configure_logging(cfg.log_level)

    if cfg.worker_runner_backend == "docker" and not check_docker_available():
        logger.error(
            "WORKER_RUNNER_BACKEND='docker' configured, but Docker daemon is unavailable. "
            "Refusing unsafe downgrade."
        )
        return 2

    db_url = cfg.get_database_url()
    if not db_url:
        logger.error("DATABASE_URL is required for worker coordinator.")
        return 2

    worker_id = f"qur-worker-{os.getpid()}-{uuid.uuid4().hex[:8]}"
    engine: AsyncEngine = build_async_engine(
        db_url,
        pooled=True,
        connect_timeout_seconds=cfg.database_connect_timeout_seconds,
        command_timeout_seconds=cfg.database_command_timeout_seconds,
    )
    session_factory = create_session_factory(engine)
    shutdown = stop_event or asyncio.Event()
    in_flight: set[asyncio.Task[None]] = set()
    last_heartbeat_at = 0.0
    last_sweep_at = 0.0

    qiskit_ver, aer_ver = _resolve_simulator_versions(cfg.worker_runner_backend)
    logger.info(
        "Started worker coordinator id=%s backend=%s qiskit=%s aer=%s max_concurrent=%s",
        worker_id,
        cfg.worker_runner_backend,
        qiskit_ver,
        aer_ver,
        cfg.worker_max_concurrent_jobs,
    )

    try:
        while not shutdown.is_set():
            now_m = asyncio.get_running_loop().time()
            in_flight = {t for t in in_flight if not t.done()}

            if now_m - last_heartbeat_at >= cfg.worker_heartbeat_interval_seconds:
                await register_heartbeat(
                    session_factory,
                    worker_id=worker_id,
                    settings=cfg,
                    active_jobs=len(in_flight),
                )
                last_heartbeat_at = now_m

            if now_m - last_sweep_at >= 10.0:
                requeued, failed = await recover_stale_leases(session_factory)
                if requeued or failed:
                    logger.info("Stale lease sweep: requeued=%s failed=%s", requeued, failed)
                last_sweep_at = now_m

            while len(in_flight) < cfg.worker_max_concurrent_jobs and not shutdown.is_set():
                job = await claim_next_queued_run(
                    session_factory,
                    worker_id=worker_id,
                    lease_seconds=cfg.worker_lease_seconds,
                )
                if job is None:
                    break
                task = asyncio.create_task(
                    process_one_job(
                        session_factory,
                        job=job,
                        worker_id=worker_id,
                        settings=cfg,
                    )
                )
                in_flight.add(task)

            if once:
                if in_flight:
                    await asyncio.gather(*in_flight)
                break

            await asyncio.sleep(cfg.worker_poll_interval_seconds)

        if in_flight:
            await asyncio.gather(*in_flight, return_exceptions=True)
    finally:
        await engine.dispose()
    return 0


def main(argv: list[str] | None = None) -> int:
    once = "--once" in (argv or sys.argv[1:])
    stop_event = asyncio.Event()

    def _on_signal(_signum: int, _frame: Any) -> None:
        stop_event.set()

    with contextlib.suppress(ValueError, OSError):
        signal.signal(signal.SIGINT, _on_signal)
        signal.signal(signal.SIGTERM, _on_signal)

    if os.name == "nt":
        return asyncio.run(
            run_coordinator(stop_event=stop_event, once=once),
            loop_factory=asyncio.SelectorEventLoop,
        )
    return asyncio.run(run_coordinator(stop_event=stop_event, once=once))


if __name__ == "__main__":
    raise SystemExit(main())
