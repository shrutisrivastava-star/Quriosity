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
    process_one_job,
    recover_stale_leases,
    register_heartbeat,
    renew_lease_and_check_cancel,
    run_coordinator,
)
from worker.sandbox import SandboxRunOutcome

from app.core.config import Settings
from app.core.errors import AppError
from app.db.engine import build_async_engine
from app.db.models import SavedArtifact, SimulationRun, User, WorkerHeartbeat
from app.db.session import create_session_factory
from app.main import create_app
from app.services.simulation_service import (
    cancel_owner_simulation_run,
    purge_expired_simulation_runs,
)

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

                # Duplicate submission with identical payload & idempotency_key replays 200
                sub_replay = await client.post(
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
                assert sv_done["circuit_snapshot"] is not None
                assert sv_done["circuit_snapshot"]["num_qubits"] == 2
                assert "source" not in sv_done["circuit_snapshot"]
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
                    attempt_count=1,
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


@pytest.mark.db_integration
@pytest.mark.asyncio
async def test_simulation_cancellation_races_leases_and_runner_termination(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Verify running cancel vs completion races, recycled worker attempts, and live kill."""
    pooled_url, direct_url = _get_test_urls()
    run_tag = uuid.uuid4().hex[:10]
    user_email = f"p3-cancel-{run_tag}@example.com"
    password = "QuantumSimPassword2026!"

    test_settings = Settings(
        _env_file=None,
        app_env="test",
        database_required=True,
        database_url=pooled_url,
        database_url_direct=direct_url,
        database_command_timeout_seconds=30.0,
        jwt_secret_key="e" * 64,
        cookie_secure=False,
        worker_runner_backend="restricted_subprocess",
        simulation_worker_heartbeat_ttl_seconds=600.0,
        simulation_user_max_active=20,
        simulation_rate_limit_max_requests=100,
    )
    app = create_app(settings=test_settings)
    direct_engine = build_async_engine(
        direct_url, pooled=False, connect_timeout_seconds=15.0, command_timeout_seconds=30.0
    )
    direct_factory = create_session_factory(direct_engine)
    created_user_ids: list[uuid.UUID] = []
    hb_id = f"cancel-worker-{run_tag}"

    bell = json.loads(BELL_PATH.read_text(encoding="utf-8"))
    headers_origin = {"Origin": "http://localhost:5173", "X-Requested-With": "XMLHttpRequest"}

    try:
        async with direct_factory() as s:
            stale_uids = list(
                (await s.execute(select(User.id).where(User.email.like("p3-cancel-%"))))
                .scalars()
                .all()
            )
            if stale_uids:
                await s.execute(delete(SimulationRun).where(SimulationRun.owner_id.in_(stale_uids)))
                await s.execute(delete(User).where(User.id.in_(stale_uids)))
            await s.commit()

        await register_heartbeat(
            direct_factory, worker_id=hb_id, settings=test_settings, active_jobs=0
        )

        async with app.router.lifespan_context(app):
            transport = ASGITransport(app=app)
            async with AsyncClient(transport=transport, base_url="http://testserver") as client:
                reg = await client.post(
                    "/api/v1/auth/register",
                    json={
                        "email": user_email,
                        "display_name": "Cancel Tester",
                        "password": password,
                    },
                    headers=headers_origin,
                )
                assert reg.status_code == 201
                token = reg.json()["data"]["access_token"]
                uid = uuid.UUID(reg.json()["data"]["user"]["id"])
                created_user_ids.append(uid)
                auth_hdr = {"Authorization": f"Bearer {token}"}

                async def _submit() -> uuid.UUID:
                    r = await client.post(
                        "/api/v1/simulation-runs",
                        json={
                            "input_type": "circuit_ir",
                            "execution_mode": "validation_only",
                            "circuit": bell,
                        },
                        headers=auth_hdr,
                    )
                    assert r.status_code == 202
                    return uuid.UUID(r.json()["data"]["id"])

                # 1. Queued cancellation + repeated cancel -> 409
                q_id = await _submit()
                c1 = await client.post(f"/api/v1/simulation-runs/{q_id}/cancel", headers=auth_hdr)
                assert c1.status_code == 200
                assert c1.json()["data"]["status"] == "cancelled"
                assert c1.json()["data"]["cancelled_at"] is not None
                c2 = await client.post(f"/api/v1/simulation-runs/{q_id}/cancel", headers=auth_hdr)
                assert c2.status_code == 409

                # 2. Cancel committed BEFORE finalize_claimed_run(succeeded) -> reject late success
                r_cancel_first = await _submit()
                claimed = await claim_next_queued_run(
                    direct_factory, worker_id="w-race", lease_seconds=60
                )
                assert claimed is not None and claimed["id"] == r_cancel_first
                req_c = await client.post(
                    f"/api/v1/simulation-runs/{r_cancel_first}/cancel", headers=auth_hdr
                )
                assert req_c.status_code == 200
                # Repeated cancel while still running returns 200 and preserves timestamp
                req_c_repeat = await client.post(
                    f"/api/v1/simulation-runs/{r_cancel_first}/cancel", headers=auth_hdr
                )
                assert req_c_repeat.status_code == 200

                accepted = await finalize_claimed_run(
                    direct_factory,
                    run_id=r_cancel_first,
                    worker_id="w-race",
                    attempt_count=claimed["attempt_count"],
                    outcome=SandboxRunOutcome(
                        status="succeeded",
                        result={"status": "succeeded"},
                        error_code=None,
                        error_message=None,
                        isolation_level="test",
                    ),
                    started_at=claimed["started_at"],
                )
                assert accepted is False
                row_check = (
                    await client.get(f"/api/v1/simulation-runs/{r_cancel_first}", headers=auth_hdr)
                ).json()["data"]
                assert row_check["status"] == "cancelled"
                assert row_check["result"] is None
                assert row_check["cancelled_at"] is not None
                assert row_check["completed_at"] is not None
                # Terminal cancelled run rejects further cancel with 409
                assert (
                    await client.post(
                        f"/api/v1/simulation-runs/{r_cancel_first}/cancel", headers=auth_hdr
                    )
                ).status_code == 409

                # 3. Completion committed BEFORE cancellation -> cancel returns 409
                r_done_first = await _submit()
                claimed_done = await claim_next_queued_run(
                    direct_factory, worker_id="w-done", lease_seconds=60
                )
                assert claimed_done is not None and claimed_done["id"] == r_done_first
                assert (
                    await finalize_claimed_run(
                        direct_factory,
                        run_id=r_done_first,
                        worker_id="w-done",
                        attempt_count=claimed_done["attempt_count"],
                        outcome=SandboxRunOutcome(
                            status="succeeded",
                            result={
                                "status": "succeeded",
                                "result_schema_version": "1.0",
                                "job_id": str(r_done_first),
                                "execution_mode": "validation_only",
                                "simulator_name": "qiskit_aer",
                                "qiskit_version": "2.6.3",
                                "aer_version": "0.18.4",
                                "warnings": [],
                                "errors": [],
                                "timing": {
                                    "queue_wait_ms": 0.0,
                                    "transpile_ms": 0.0,
                                    "simulate_ms": 0.0,
                                    "total_ms": 0.0,
                                },
                                "capabilities": {
                                    "supports_statevector": False,
                                    "supports_shots": False,
                                    "max_shots": 8192,
                                    "max_statevector_qubits": 12,
                                    "pre_measurement_statevector": False,
                                },
                            },
                            error_code=None,
                            error_message=None,
                            isolation_level="test",
                        ),
                        started_at=claimed_done["started_at"],
                    )
                    is True
                )
                late_cancel = await client.post(
                    f"/api/v1/simulation-runs/{r_done_first}/cancel", headers=auth_hdr
                )
                assert late_cancel.status_code == 409

                # 4. Simultaneous cancellation and finalization -> strict atomic winner
                for _ in range(3):
                    sim_id = await _submit()
                    claimed_sim = await claim_next_queued_run(
                        direct_factory, worker_id="w-sim", lease_seconds=60
                    )
                    assert claimed_sim is not None and claimed_sim["id"] == sim_id

                    async def _do_cancel(target_id: uuid.UUID = sim_id) -> str:
                        async with direct_factory() as s_cancel:
                            try:
                                await cancel_owner_simulation_run(
                                    s_cancel, owner_id=uid, raw_run_id=str(target_id)
                                )
                                return "cancel_200"
                            except AppError as exc:
                                assert exc.status_code == 409
                                return "cancel_409"

                    c_res, f_res = await asyncio.gather(
                        _do_cancel(),
                        finalize_claimed_run(
                            direct_factory,
                            run_id=sim_id,
                            worker_id="w-sim",
                            attempt_count=claimed_sim["attempt_count"],
                            outcome=SandboxRunOutcome(
                                status="succeeded",
                                result={"status": "succeeded"},
                                error_code=None,
                                error_message=None,
                                isolation_level="test",
                            ),
                            started_at=claimed_sim["started_at"],
                        ),
                    )
                    async with direct_factory() as s_ver:
                        db_row = (
                            await s_ver.execute(
                                select(SimulationRun).where(SimulationRun.id == sim_id)
                            )
                        ).scalar_one()
                        if c_res == "cancel_200":
                            assert f_res is False
                            assert db_row.status == "cancelled"
                            assert db_row.result_payload is None
                            assert db_row.cancelled_at is not None
                        else:
                            assert c_res == "cancel_409"
                            assert f_res is True
                            assert db_row.status == "succeeded"
                            assert db_row.cancellation_requested_at is None

                # 5. Stale lease expiry + recycled worker_id attempt isolation
                recycled_id = await _submit()
                c_att1 = await claim_next_queued_run(
                    direct_factory, worker_id="w-recycled", lease_seconds=30
                )
                assert (
                    c_att1 is not None
                    and c_att1["id"] == recycled_id
                    and c_att1["attempt_count"] == 1
                )

                # Expire lease before sweep -> renew and finalize BOTH rejected
                async with direct_factory() as s_exp:
                    await s_exp.execute(
                        update(SimulationRun)
                        .where(SimulationRun.id == recycled_id)
                        .values(lease_expires_at=datetime.now(UTC) - timedelta(seconds=10))
                    )
                    await s_exp.commit()
                assert (
                    await renew_lease_and_check_cancel(
                        direct_factory,
                        run_id=recycled_id,
                        worker_id="w-recycled",
                        lease_seconds=30,
                        attempt_count=1,
                    )
                    is True
                )
                assert (
                    await finalize_claimed_run(
                        direct_factory,
                        run_id=recycled_id,
                        worker_id="w-recycled",
                        attempt_count=1,
                        outcome=SandboxRunOutcome(
                            status="succeeded",
                            result={"status": "succeeded"},
                            error_code=None,
                            error_message=None,
                            isolation_level="test",
                        ),
                        started_at=c_att1["started_at"],
                    )
                    is False
                )

                requeued, _ = await recover_stale_leases(direct_factory)
                assert requeued >= 1
                # Same worker_id reclaims as attempt 2
                c_att2 = await claim_next_queued_run(
                    direct_factory, worker_id="w-recycled", lease_seconds=60
                )
                assert (
                    c_att2 is not None
                    and c_att2["id"] == recycled_id
                    and c_att2["attempt_count"] == 2
                )
                # Stale attempt 1 from same worker_id cannot finalize or hijack attempt 2
                assert (
                    await finalize_claimed_run(
                        direct_factory,
                        run_id=recycled_id,
                        worker_id="w-recycled",
                        attempt_count=1,
                        outcome=SandboxRunOutcome(
                            status="succeeded",
                            result={"status": "succeeded"},
                            error_code=None,
                            error_message=None,
                            isolation_level="test",
                        ),
                        started_at=c_att1["started_at"],
                    )
                    is False
                )
                assert (
                    await renew_lease_and_check_cancel(
                        direct_factory,
                        run_id=recycled_id,
                        worker_id="w-recycled",
                        lease_seconds=60,
                        attempt_count=1,
                    )
                    is True
                )
                # Legitimate attempt 2 succeeds
                assert (
                    await finalize_claimed_run(
                        direct_factory,
                        run_id=recycled_id,
                        worker_id="w-recycled",
                        attempt_count=2,
                        outcome=SandboxRunOutcome(
                            status="succeeded",
                            result={
                                "status": "succeeded",
                                "result_schema_version": "1.0",
                                "job_id": str(recycled_id),
                                "execution_mode": "validation_only",
                                "simulator_name": "qiskit_aer",
                                "qiskit_version": "2.6.3",
                                "aer_version": "0.18.4",
                                "warnings": [],
                                "errors": [],
                                "timing": {
                                    "queue_wait_ms": 0.0,
                                    "transpile_ms": 0.0,
                                    "simulate_ms": 0.0,
                                    "total_ms": 0.0,
                                },
                                "capabilities": {
                                    "supports_statevector": False,
                                    "supports_shots": False,
                                    "max_shots": 8192,
                                    "max_statevector_qubits": 12,
                                    "pre_measurement_statevector": False,
                                },
                            },
                            error_code=None,
                            error_message=None,
                            isolation_level="test",
                        ),
                        started_at=c_att2["started_at"],
                    )
                    is True
                )

                # 6. Live runner termination & cleanup when cancelled mid-execution
                slow_runner = tmp_path / "slow_cancel_runner.py"
                slow_runner.write_text("import time\ntime.sleep(30)\n", encoding="utf-8")
                monkeypatch.setattr("worker.sandbox.RUNNER_SCRIPT", slow_runner)
                live_id = await _submit()
                claimed_live = await claim_next_queued_run(
                    direct_factory, worker_id="w-live-cancel", lease_seconds=60
                )
                assert claimed_live is not None and claimed_live["id"] == live_id

                async def _cancel_soon() -> None:
                    await asyncio.sleep(0.4)
                    resp = await client.post(
                        f"/api/v1/simulation-runs/{live_id}/cancel", headers=auth_hdr
                    )
                    assert resp.status_code == 200

                await asyncio.gather(
                    process_one_job(
                        direct_factory,
                        job=claimed_live,
                        worker_id="w-live-cancel",
                        settings=test_settings,
                    ),
                    _cancel_soon(),
                )
                live_row = (
                    await client.get(f"/api/v1/simulation-runs/{live_id}", headers=auth_hdr)
                ).json()["data"]
                assert live_row["status"] == "cancelled"
                assert live_row["cancelled_at"] is not None
                assert live_row["result"] is None
    finally:
        async with direct_factory() as s:
            if created_user_ids:
                await s.execute(
                    delete(SimulationRun).where(SimulationRun.owner_id.in_(created_user_ids))
                )
                await s.execute(delete(User).where(User.id.in_(created_user_ids)))
            await s.execute(delete(WorkerHeartbeat).where(WorkerHeartbeat.worker_id == hb_id))
            await s.commit()
        await direct_engine.dispose()


@pytest.mark.db_integration
@pytest.mark.asyncio
async def test_simulation_atomic_per_user_quota_and_idempotency_concurrency() -> None:
    """Verify atomic PostgreSQL per-user admission limit, cross-user independence, & idempotency."""
    pooled_url, direct_url = _get_test_urls()
    run_tag = uuid.uuid4().hex[:10]
    email_a = f"p3-quota-a-{run_tag}@example.com"
    email_b = f"p3-quota-b-{run_tag}@example.com"
    password = "QuantumSimPassword2026!"

    test_settings = Settings(
        _env_file=None,
        app_env="test",
        database_required=True,
        database_url=pooled_url,
        database_url_direct=direct_url,
        database_command_timeout_seconds=30.0,
        jwt_secret_key="f1" * 32,
        cookie_secure=False,
        worker_runner_backend="restricted_subprocess",
        simulation_worker_heartbeat_ttl_seconds=600.0,
        simulation_user_max_active=5,
        simulation_rate_limit_max_requests=200,
    )
    app_a = create_app(settings=test_settings)
    app_b = create_app(settings=test_settings)
    direct_engine = build_async_engine(
        direct_url, pooled=False, connect_timeout_seconds=15.0, command_timeout_seconds=30.0
    )
    direct_factory = create_session_factory(direct_engine)
    created_user_ids: list[uuid.UUID] = []
    hb_id = f"quota-worker-{run_tag}"

    bell = json.loads(BELL_PATH.read_text(encoding="utf-8"))
    ghz_alt = {
        "schema_version": "1.0",
        "name": "Single X",
        "num_qubits": 1,
        "num_clbits": 1,
        "operations": [
            {"id": "op-1", "gate": "X", "qubits": [0], "clbits": [], "params": []},
            {"id": "op-2", "gate": "MEASURE", "qubits": [0], "clbits": [0], "params": []},
        ],
    }
    headers_origin = {"Origin": "http://localhost:5173", "X-Requested-With": "XMLHttpRequest"}

    try:
        async with direct_factory() as s:
            stale_uids = list(
                (await s.execute(select(User.id).where(User.email.like("p3-quota-%"))))
                .scalars()
                .all()
            )
            if stale_uids:
                await s.execute(delete(SimulationRun).where(SimulationRun.owner_id.in_(stale_uids)))
                await s.execute(delete(User).where(User.id.in_(stale_uids)))
            await s.commit()

        await register_heartbeat(
            direct_factory, worker_id=hb_id, settings=test_settings, active_jobs=0
        )

        async with (
            app_a.router.lifespan_context(app_a),
            app_b.router.lifespan_context(app_b),
            AsyncClient(
                transport=ASGITransport(app=app_a), base_url="http://testserver"
            ) as client_a,
            AsyncClient(
                transport=ASGITransport(app=app_b), base_url="http://testserver"
            ) as client_b,
        ):
            reg_a = await client_a.post(
                "/api/v1/auth/register",
                json={"email": email_a, "display_name": "Quota A", "password": password},
                headers=headers_origin,
            )
            assert reg_a.status_code == 201
            uid_a = uuid.UUID(reg_a.json()["data"]["user"]["id"])
            created_user_ids.append(uid_a)
            auth_a = {"Authorization": f"Bearer {reg_a.json()['data']['access_token']}"}

            reg_b = await client_b.post(
                "/api/v1/auth/register",
                json={"email": email_b, "display_name": "Quota B", "password": password},
                headers=headers_origin,
            )
            assert reg_b.status_code == 201
            uid_b = uuid.UUID(reg_b.json()["data"]["user"]["id"])
            created_user_ids.append(uid_b)
            auth_b = {"Authorization": f"Bearer {reg_b.json()['data']['access_token']}"}

            # 1. Pre-populate 2 active runs for User A, then launch 8 concurrent submissions
            # across two independent FastAPI app/engine instances (multi-process simulation).
            initial_ids: list[str] = []
            for idx in range(2):
                r = await client_a.post(
                    "/api/v1/simulation-runs",
                    json={
                        "input_type": "circuit_ir",
                        "execution_mode": "shot_based",
                        "shots": 1024,
                        "circuit": bell,
                        "idempotency_key": f"seed-{run_tag}-{idx}",
                    },
                    headers=auth_a,
                )
                assert r.status_code == 202
                initial_ids.append(r.json()["data"]["id"])

            async def _submit_a(idx: int) -> int:
                cli = client_a if idx % 2 == 0 else client_b
                resp = await cli.post(
                    "/api/v1/simulation-runs",
                    json={
                        "input_type": "circuit_ir",
                        "execution_mode": "shot_based",
                        "shots": 512 + idx,
                        "circuit": bell,
                    },
                    headers=auth_a,
                )
                return resp.status_code

            async def _submit_b(idx: int) -> int:
                resp = await client_b.post(
                    "/api/v1/simulation-runs",
                    json={
                        "input_type": "circuit_ir",
                        "execution_mode": "shot_based",
                        "shots": 256 + idx,
                        "circuit": bell,
                    },
                    headers=auth_b,
                )
                return resp.status_code

            # Concurrently test 8 submissions for User A alongside 2 for independent User B!
            concurrent_results = await asyncio.gather(
                *[_submit_a(i) for i in range(8)],
                _submit_b(0),
                _submit_b(1),
            )
            a_statuses = sorted(concurrent_results[:8])
            b_statuses = list(concurrent_results[8:])
            assert a_statuses == [202, 202, 202, 429, 429, 429, 429, 429]
            assert b_statuses == [202, 202]

            async with direct_factory() as s_chk:
                active_a = list(
                    (
                        await s_chk.execute(
                            select(SimulationRun.id).where(
                                SimulationRun.owner_id == uid_a,
                                SimulationRun.status.in_(["queued", "running"]),
                            )
                        )
                    )
                    .scalars()
                    .all()
                )
                assert len(active_a) == 5

            # 2. Repeat quota race: cancel 2 runs -> 3 active, burst 6 -> 2 accept, 4 reject
            for cancel_target in initial_ids:
                c_resp = await client_a.post(
                    f"/api/v1/simulation-runs/{cancel_target}/cancel", headers=auth_a
                )
                assert c_resp.status_code == 200
            round2 = await asyncio.gather(*[_submit_a(10 + i) for i in range(6)])
            assert sorted(round2) == [202, 202, 429, 429, 429, 429]

            # 3. Capacity opens after cancellation -> 1 more accepted; at 5/5 again -> 429
            all_a = (await client_a.get("/api/v1/simulation-runs?limit=20", headers=auth_a)).json()[
                "data"
            ]["items"]
            queued_a = [item["id"] for item in all_a if item["status"] == "queued"]
            assert len(queued_a) == 5
            assert (
                await client_a.post(f"/api/v1/simulation-runs/{queued_a[0]}/cancel", headers=auth_a)
            ).status_code == 200

            # Concurrent identical idempotent submissions fill the single free slot cleanly:
            # 8 parallel identical calls create exactly 1 run (1x 202, 7x 200), same ID!
            idem_key = f"concurrent-idem-{run_tag}"

            async def _submit_idem() -> tuple[int, str]:
                r = await client_a.post(
                    "/api/v1/simulation-runs",
                    json={
                        "input_type": "circuit_ir",
                        "execution_mode": "shot_based",
                        "shots": 1024,
                        "seed": 77,
                        "circuit": bell,
                        "idempotency_key": idem_key,
                    },
                    headers=auth_a,
                )
                return r.status_code, r.json()["data"]["id"]

            idem_results = await asyncio.gather(*[_submit_idem() for _ in range(8)])
            assert sorted(status_code for status_code, _ in idem_results) == [
                200,
                200,
                200,
                200,
                200,
                200,
                200,
                202,
            ]
            assert len({run_id for _, run_id in idem_results}) == 1

            # Reusing the same idempotency_key with materially different payload -> 409 conflict
            conflict_resp = await client_a.post(
                "/api/v1/simulation-runs",
                json={
                    "input_type": "circuit_ir",
                    "execution_mode": "shot_based",
                    "shots": 512,
                    "seed": 77,
                    "circuit": bell,
                    "idempotency_key": idem_key,
                },
                headers=auth_a,
            )
            assert conflict_resp.status_code == 409
            assert conflict_resp.json()["error"]["code"] == "IDEMPOTENCY_KEY_CONFLICT"

            conflict_circuit = await client_a.post(
                "/api/v1/simulation-runs",
                json={
                    "input_type": "circuit_ir",
                    "execution_mode": "shot_based",
                    "shots": 1024,
                    "seed": 77,
                    "circuit": ghz_alt,
                    "idempotency_key": idem_key,
                },
                headers=auth_a,
            )
            assert conflict_circuit.status_code == 409
            assert conflict_circuit.json()["error"]["code"] == "IDEMPOTENCY_KEY_CONFLICT"

            # Direct multi-engine test verifying capacity returns after worker completion
            async with direct_factory() as s_chk2:
                assert (
                    len(
                        (
                            await s_chk2.execute(
                                select(SimulationRun.id).where(
                                    SimulationRun.owner_id == uid_a,
                                    SimulationRun.status.in_(["queued", "running"]),
                                )
                            )
                        )
                        .scalars()
                        .all()
                    )
                    == 5
                )
            # Drain queued runs via real coordinator -> active drops to 0 -> new 202
            rc = await run_coordinator(settings=test_settings, once=True)
            assert rc == 0
            after_done = await client_a.post(
                "/api/v1/simulation-runs",
                json={
                    "input_type": "circuit_ir",
                    "execution_mode": "validation_only",
                    "circuit": bell,
                },
                headers=auth_a,
            )
            assert after_done.status_code == 202
    finally:
        async with direct_factory() as s:
            if created_user_ids:
                await s.execute(
                    delete(SimulationRun).where(SimulationRun.owner_id.in_(created_user_ids))
                )
                await s.execute(delete(User).where(User.id.in_(created_user_ids)))
            await s.execute(delete(WorkerHeartbeat).where(WorkerHeartbeat.worker_id == hb_id))
            await s.commit()
        await direct_engine.dispose()
