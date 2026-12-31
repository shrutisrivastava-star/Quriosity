"""Live Neon PostgreSQL integration tests for queue, worker, cancel, and code artifacts."""

from __future__ import annotations

import asyncio
import json
import os
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete, select, update
from worker.coordinator import (
    claim_next_queued_run,
    finalize_claimed_run,
    recover_stale_leases,
    register_heartbeat,
    run_coordinator,
)
from worker.sandbox import SandboxRunOutcome

from app.core.config import Settings
from app.db.engine import build_async_engine
from app.db.models import SavedArtifact, SimulationRun, User, WorkerHeartbeat
from app.db.session import create_session_factory
from app.main import create_app
from app.services.simulation_service import purge_expired_simulation_runs

REPO_ROOT = Path(__file__).resolve().parents[2]
BELL_PATH = REPO_ROOT / "shared" / "circuit-ir" / "fixtures" / "valid" / "bell-state.json"


def _get_test_urls() -> tuple[str, str]:
    settings = Settings()
    pooled = settings.get_test_database_url() or os.getenv("TEST_DATABASE_URL")
    direct = settings.get_test_direct_database_url() or os.getenv("TEST_DATABASE_URL_DIRECT")
    if not pooled or not direct:
        pytest.skip("TEST_DATABASE_URL / TEST_DATABASE_URL_DIRECT not configured.")
    return pooled, direct


@pytest.mark.db_integration
@pytest.mark.asyncio
async def test_simulation_queue_worker_cancellation_lease_and_code_artifacts() -> None:
    pooled_url, direct_url = _get_test_urls()
    run_tag = uuid.uuid4().hex[:10]
    user_a_email = f"p3-sim-a-{run_tag}@example.com"
    user_b_email = f"p3-sim-b-{run_tag}@example.com"
    password = "QuantumSimPassword2026!"

    test_settings = Settings(
        _env_file=None,
        app_env="test",
        database_required=True,
        database_url=pooled_url,
        database_url_direct=direct_url,
        jwt_secret_key="d" * 64,
        cookie_secure=False,
        worker_runner_backend="restricted_subprocess",
        simulation_worker_heartbeat_ttl_seconds=120.0,
        worker_max_concurrent_jobs=4,
    )
    app = create_app(settings=test_settings)
    direct_engine = build_async_engine(direct_url, pooled=False, connect_timeout_seconds=10.0)
    direct_factory = create_session_factory(direct_engine)
    created_user_ids: list[uuid.UUID] = []
    created_worker_ids: list[str] = []
    created_run_ids: list[uuid.UUID] = []

    bell = json.loads(BELL_PATH.read_text(encoding="utf-8"))
    headers_origin = {
        "Origin": "http://localhost:5173",
        "X-Requested-With": "XMLHttpRequest",
    }

    try:
        async with direct_factory() as s:
            stale_uids = list(
                (await s.execute(select(User.id).where(User.email.like("p3-sim-%"))))
                .scalars()
                .all()
            )
            if stale_uids:
                await s.execute(delete(SimulationRun).where(SimulationRun.owner_id.in_(stale_uids)))
                await s.execute(delete(SavedArtifact).where(SavedArtifact.owner_id.in_(stale_uids)))
                await s.execute(delete(User).where(User.id.in_(stale_uids)))
            await s.execute(delete(WorkerHeartbeat))
            await s.commit()

        async with app.router.lifespan_context(app):
            transport = ASGITransport(app=app)
            async with AsyncClient(transport=transport, base_url="http://testserver") as client:
                reg_a = await client.post(
                    "/api/v1/auth/register",
                    json={
                        "email": user_a_email,
                        "display_name": "Sim User A",
                        "password": password,
                    },
                    headers=headers_origin,
                )
                assert reg_a.status_code == 201
                token_a = reg_a.json()["data"]["access_token"]
                uid_a = uuid.UUID(reg_a.json()["data"]["user"]["id"])
                created_user_ids.append(uid_a)
                auth_a = {"Authorization": f"Bearer {token_a}"}

                reg_b = await client.post(
                    "/api/v1/auth/register",
                    json={
                        "email": user_b_email,
                        "display_name": "Sim User B",
                        "password": password,
                    },
                    headers=headers_origin,
                )
                assert reg_b.status_code == 201
                token_b = reg_b.json()["data"]["access_token"]
                uid_b = uuid.UUID(reg_b.json()["data"]["user"]["id"])
                created_user_ids.append(uid_b)
                auth_b = {"Authorization": f"Bearer {token_b}"}

                # 1. Create and update a `code` experiment artifact + verify user B 404 isolation
                code_source = (
                    "from qiskit import QuantumCircuit\n"
                    'qc = QuantumCircuit(2, 2, name="Bell Code")\n'
                    "qc.h(0)\n"
                    "qc.cx(0, 1)\n"
                    "qc.measure(0, 0)\n"
                    "qc.measure(1, 1)\n"
                )
                create_code = await client.post(
                    "/api/v1/me/artifacts",
                    json={
                        "kind": "code",
                        "code_experiment": {
                            "schema_version": "1.0",
                            "name": "Bell Code Exp",
                            "source": code_source,
                            "preferred_mode": "shot_based",
                            "preferred_shots": 1024,
                            "pre_measurement_statevector": False,
                        },
                    },
                    headers=auth_a,
                )
                assert create_code.status_code == 201
                code_art = create_code.json()["data"]
                code_art_id = code_art["id"]
                assert code_art["kind"] == "code"
                assert code_art["revision"] == 1
                assert code_art["payload"]["name"] == "Bell Code Exp"

                # Stale revision -> 409 conflict
                stale_patch = await client.patch(
                    f"/api/v1/artifacts/{code_art_id}",
                    json={"expected_revision": 99, "name": "Stale"},
                    headers=auth_a,
                )
                assert stale_patch.status_code == 409

                # User B cannot read User A's code artifact -> 404
                forbidden_art = await client.get(
                    f"/api/v1/artifacts/{code_art_id}",
                    headers=auth_b,
                )
                assert forbidden_art.status_code == 404

                # 2. Verify missing worker heartbeat returns 503, then register live worker
                no_worker = await client.post(
                    "/api/v1/simulation-runs",
                    json={
                        "input_type": "circuit_ir",
                        "execution_mode": "shot_based",
                        "shots": 1024,
                        "seed": 42,
                        "circuit": bell,
                    },
                    headers=auth_a,
                )
                assert no_worker.status_code == 503
                assert no_worker.json()["error"]["code"] == "WORKER_UNAVAILABLE"

                hb_id = f"test-worker-{run_tag}"
                created_worker_ids.append(hb_id)
                await register_heartbeat(
                    direct_factory,
                    worker_id=hb_id,
                    settings=test_settings,
                    active_jobs=0,
                )

                # Submit two simulation runs (Bell shot_based with idempotency + statevector)
                sub_shot = await client.post(
                    "/api/v1/simulation-runs",
                    json={
                        "input_type": "circuit_ir",
                        "execution_mode": "shot_based",
                        "shots": 1024,
                        "seed": 42,
                        "circuit": bell,
                        "source_artifact_id": code_art_id,
                        "source_artifact_revision": 1,
                        "idempotency_key": f"idem-{run_tag}",
                    },
                    headers=auth_a,
                )
                assert sub_shot.status_code == 202
                shot_run_id = sub_shot.json()["data"]["id"]
                created_run_ids.append(uuid.UUID(shot_run_id))

                # Duplicate submission with same idempotency_key replays 200 with same ID
                sub_replay = await client.post(
                    "/api/v1/simulation-runs",
                    json={
                        "input_type": "circuit_ir",
                        "execution_mode": "shot_based",
                        "shots": 1024,
                        "seed": 42,
                        "circuit": bell,
                        "idempotency_key": f"idem-{run_tag}",
                    },
                    headers=auth_a,
                )
                assert sub_replay.status_code == 200
                assert sub_replay.json()["data"]["id"] == shot_run_id

                # Statevector from qiskit_subset (without measurements -> no opt-in needed)
                sv_source = (
                    "from qiskit import QuantumCircuit\n"
                    'qc = QuantumCircuit(2, 0, name="Bell SV")\n'
                    "qc.h(0)\n"
                    "qc.cx(0, 1)\n"
                )
                sub_sv = await client.post(
                    "/api/v1/simulation-runs",
                    json={
                        "input_type": "qiskit_subset",
                        "execution_mode": "statevector",
                        "source": sv_source,
                    },
                    headers=auth_a,
                )
                assert sub_sv.status_code == 202
                sv_run_id = sub_sv.json()["data"]["id"]
                created_run_ids.append(uuid.UUID(sv_run_id))

                # User B cannot view or cancel User A's simulation run -> 404
                other_get = await client.get(
                    f"/api/v1/simulation-runs/{shot_run_id}",
                    headers=auth_b,
                )
                assert other_get.status_code == 404
                other_cancel = await client.post(
                    f"/api/v1/simulation-runs/{shot_run_id}/cancel",
                    headers=auth_b,
                )
                assert other_cancel.status_code == 404

                # 3. Execute real worker coordinator once -> drains both jobs via Qiskit Aer!
                rc = await run_coordinator(settings=test_settings, once=True)
                assert rc == 0

                shot_done = (
                    await client.get(f"/api/v1/simulation-runs/{shot_run_id}", headers=auth_a)
                ).json()["data"]
                assert shot_done["status"] == "succeeded"
                assert shot_done["result"]["completed_shots"] == 1024
                assert set(shot_done["result"]["counts"].keys()) <= {"00", "11"}
                assert sum(shot_done["result"]["counts"].values()) == 1024

                sv_done = (
                    await client.get(f"/api/v1/simulation-runs/{sv_run_id}", headers=auth_a)
                ).json()["data"]
                assert sv_done["status"] == "succeeded"
                assert abs(sv_done["result"]["norm_squared"] - 1.0) < 1e-9
                amps = {a["basis_state"]: a["probability"] for a in sv_done["result"]["amplitudes"]}
                assert abs(amps["00"] - 0.5) < 1e-6
                assert abs(amps["11"] - 0.5) < 1e-6

                # 4. Cancellation of queued job + 409 on terminal job
                terminal_cancel = await client.post(
                    f"/api/v1/simulation-runs/{shot_run_id}/cancel",
                    headers=auth_a,
                )
                assert terminal_cancel.status_code == 409

                sub_cancel_target = await client.post(
                    "/api/v1/simulation-runs",
                    json={
                        "input_type": "circuit_ir",
                        "execution_mode": "validation_only",
                        "circuit": bell,
                    },
                    headers=auth_a,
                )
                assert sub_cancel_target.status_code == 202
                cancel_id = sub_cancel_target.json()["data"]["id"]
                created_run_ids.append(uuid.UUID(cancel_id))
                cancel_ok = await client.post(
                    f"/api/v1/simulation-runs/{cancel_id}/cancel",
                    headers=auth_a,
                )
                assert cancel_ok.status_code == 200
                assert cancel_ok.json()["data"]["status"] == "cancelled"

                # 5. Concurrent SKIP LOCKED claim test (1 queued job, 2 concurrent claimers)
                sub_lock = await client.post(
                    "/api/v1/simulation-runs",
                    json={
                        "input_type": "circuit_ir",
                        "execution_mode": "validation_only",
                        "circuit": bell,
                    },
                    headers=auth_a,
                )
                assert sub_lock.status_code == 202
                lock_id = uuid.UUID(sub_lock.json()["data"]["id"])
                created_run_ids.append(lock_id)

                claim1, claim2 = await asyncio.gather(
                    claim_next_queued_run(direct_factory, worker_id="w-1", lease_seconds=30),
                    claim_next_queued_run(direct_factory, worker_id="w-2", lease_seconds=30),
                )
                winners = [c for c in (claim1, claim2) if c is not None]
                # Only one worker may win that specific job row (any prior test rows were drained)
                matching = [w for w in winners if w["id"] == lock_id]
                assert len(matching) == 1
                winner_worker = "w-1" if claim1 and claim1["id"] == lock_id else "w-2"

                # 6. Stale lease recovery & conditional late-result rejection
                async with direct_factory() as s:
                    await s.execute(
                        update(SimulationRun)
                        .where(SimulationRun.id == lock_id)
                        .values(lease_expires_at=datetime.now(UTC) - timedelta(seconds=5))
                    )
                    await s.commit()
                requeued, _ = await recover_stale_leases(direct_factory)
                assert requeued >= 1

                # Old worker finishes late and must be REJECTED (row is now queued, worker_id=None)
                accepted_late = await finalize_claimed_run(
                    direct_factory,
                    run_id=lock_id,
                    worker_id=winner_worker,
                    outcome=SandboxRunOutcome(
                        status="succeeded",
                        result={"status": "succeeded"},
                        error_code=None,
                        error_message=None,
                        isolation_level="test",
                    ),
                    started_at=datetime.now(UTC),
                )
                assert accepted_late is False

                # 7. Retention cleanup removes expired terminal rows while keeping active rows
                async with direct_factory() as s:
                    await s.execute(
                        update(SimulationRun)
                        .where(SimulationRun.id == uuid.UUID(cancel_id))
                        .values(retention_expires_at=datetime.now(UTC) - timedelta(days=1))
                    )
                    await s.commit()
                    purged = await purge_expired_simulation_runs(s, batch_size=50)
                    assert purged >= 1
                    gone = (
                        await s.execute(
                            select(SimulationRun).where(SimulationRun.id == uuid.UUID(cancel_id))
                        )
                    ).scalar_one_or_none()
                    assert gone is None
                    still_here = (
                        await s.execute(
                            select(SimulationRun).where(SimulationRun.id == uuid.UUID(shot_run_id))
                        )
                    ).scalar_one_or_none()
                    assert still_here is not None
    finally:
        async with direct_factory() as s:
            if created_user_ids:
                await s.execute(
                    delete(SimulationRun).where(SimulationRun.owner_id.in_(created_user_ids))
                )
                await s.execute(
                    delete(SavedArtifact).where(SavedArtifact.owner_id.in_(created_user_ids))
                )
                await s.execute(delete(User).where(User.id.in_(created_user_ids)))
            if created_worker_ids:
                await s.execute(
                    delete(WorkerHeartbeat).where(WorkerHeartbeat.worker_id.in_(created_worker_ids))
                )
            await s.commit()
        await direct_engine.dispose()
