"""Phase 3 Code Lab & Simulation real-browser E2E orchestrator using TEST_DATABASE_URL."""

from __future__ import annotations

import asyncio
import os
import shutil
import subprocess
import sys
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT / "backend"
WORKER_DIR = ROOT / "worker"
FRONTEND_DIR = ROOT / "frontend"
SCRIPTS_DIR = ROOT / "scripts"

sys.path.insert(0, str(BACKEND_DIR))
sys.path.insert(0, str(SCRIPTS_DIR))
from e2e_process import (  # noqa: E402
    ManagedService,
    ensure_ports_free,
    resolve_vite_command,
    start_owned_service,
    stop_owned_services,
    wait_for_http,
)
from sqlalchemy import delete, select  # noqa: E402

from app.core.config import Settings  # noqa: E402
from app.core.runtime import configure_windows_selector_event_loop  # noqa: E402
from app.db.engine import build_async_engine  # noqa: E402
from app.db.models import (  # noqa: E402
    LessonCompletion,
    SavedArtifact,
    SimulationRun,
    User,
    WorkerHeartbeat,
)
from app.db.session import create_session_factory  # noqa: E402


def resolve_backend_python() -> str:
    win_py = BACKEND_DIR / ".venv" / "Scripts" / "python.exe"
    if os.name == "nt" and win_py.exists():
        return str(win_py)
    posix_py = BACKEND_DIR / ".venv" / "bin" / "python"
    if posix_py.exists():
        return str(posix_py)
    return sys.executable


def resolve_worker_python() -> str:
    win_py = WORKER_DIR / ".venv" / "Scripts" / "python.exe"
    if os.name == "nt" and win_py.exists():
        return str(win_py)
    posix_py = WORKER_DIR / ".venv" / "bin" / "python"
    if posix_py.exists():
        return str(posix_py)
    return sys.executable


def resolve_chrome() -> str | None:
    if os.name == "nt":
        for p in (
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        ):
            if Path(p).exists():
                return p
    return shutil.which("google-chrome") or shutil.which("chromium")


async def cleanup_synthetic_e2e(
    test_direct_url: str, emails: list[str], worker_prefix: str | None = None
) -> tuple[int, int, int]:
    engine = build_async_engine(test_direct_url, pooled=False, connect_timeout_seconds=10.0)
    try:
        sf = create_session_factory(engine)
        async with sf() as session:
            rows = list(
                (
                    await session.execute(
                        select(User.id).where(
                            User.email_normalized.in_([e.lower() for e in emails])
                        )
                    )
                )
                .scalars()
                .all()
            )
            deleted_users = 0
            deleted_artifacts = 0
            deleted_runs = 0
            if rows:
                run_res = await session.execute(
                    delete(SimulationRun).where(SimulationRun.owner_id.in_(rows))
                )
                deleted_runs = int(run_res.rowcount or 0)
                art_res = await session.execute(
                    delete(SavedArtifact).where(SavedArtifact.owner_id.in_(rows))
                )
                deleted_artifacts = int(art_res.rowcount or 0)
                await session.execute(
                    delete(LessonCompletion).where(LessonCompletion.user_id.in_(rows))
                )
                res = await session.execute(delete(User).where(User.id.in_(rows)))
                deleted_users = int(res.rowcount or 0)
            if worker_prefix:
                await session.execute(
                    delete(WorkerHeartbeat).where(
                        WorkerHeartbeat.worker_id.like(f"{worker_prefix}%")
                    )
                )
            await session.commit()
            return deleted_users, deleted_artifacts, deleted_runs
    finally:
        await engine.dispose()


async def reset_worker_heartbeats(test_direct_url: str) -> None:
    engine = build_async_engine(test_direct_url, pooled=False, connect_timeout_seconds=10.0)
    try:
        sf = create_session_factory(engine)
        async with sf() as session:
            await session.execute(delete(WorkerHeartbeat))
            await session.commit()
    finally:
        await engine.dispose()


async def wait_for_worker_heartbeat(
    test_direct_url: str,
    worker_svc: ManagedService,
    timeout_s: float = 25.0,
) -> None:
    import time

    engine = build_async_engine(test_direct_url, pooled=False, connect_timeout_seconds=10.0)
    deadline = time.monotonic() + timeout_s
    try:
        sf = create_session_factory(engine)
        while time.monotonic() < deadline:
            if worker_svc.proc.poll() is not None:
                err = (
                    worker_svc.proc.stderr.read().decode("utf-8", errors="replace")
                    if worker_svc.proc.stderr
                    else ""
                )
                raise RuntimeError(
                    f"simulation-worker exited early ({worker_svc.proc.returncode}):\n{err}"
                )
            async with sf() as session:
                found = (
                    await session.execute(select(WorkerHeartbeat.worker_id).limit(1))
                ).scalar_one_or_none()
                if found is not None:
                    return
            await asyncio.sleep(0.5)
        raise TimeoutError("Timed out waiting for simulation worker heartbeat registration.")
    finally:
        await engine.dispose()


def main() -> int:
    configure_windows_selector_event_loop()
    settings = Settings()
    test_pooled = settings.get_test_database_url() or os.getenv("TEST_DATABASE_URL")
    test_direct = settings.get_test_direct_database_url() or os.getenv("TEST_DATABASE_URL_DIRECT")
    if not test_pooled or not test_direct:
        print(
            "ERROR: TEST_DATABASE_URL and TEST_DATABASE_URL_DIRECT are required for Phase 3 E2E.",
            file=sys.stderr,
        )
        return 2

    run_id = uuid.uuid4().hex[:8]
    user_a = f"p3-e2e-a-{run_id}@example.com"
    user_b = f"p3-e2e-b-{run_id}@example.com"
    created_emails = [user_a, user_b]

    shared_env = os.environ.copy()
    shared_env["APP_ENV"] = "test"
    shared_env["DATABASE_REQUIRED"] = "true"
    shared_env["DATABASE_URL"] = test_pooled
    shared_env["DATABASE_URL_DIRECT"] = test_direct
    shared_env["TEST_DATABASE_URL"] = ""
    shared_env["TEST_DATABASE_URL_DIRECT"] = ""
    shared_env["COOKIE_SECURE"] = "false"
    shared_env["CORS_ORIGINS"] = (
        '["http://127.0.0.1:5173","http://localhost:5173","http://127.0.0.1:4173"]'
    )
    shared_env["WORKER_RUNNER_BACKEND"] = os.environ.get(
        "WORKER_RUNNER_BACKEND", "restricted_subprocess"
    )
    shared_env["PYTHONPATH"] = f"{ROOT}{os.pathsep}{BACKEND_DIR}"

    node_env = os.environ.copy()
    node_env["E2E_BASE_URL"] = "http://127.0.0.1:5173"
    node_env["E2E_USER_A_EMAIL"] = user_a
    node_env["E2E_USER_B_EMAIL"] = user_b
    has_preview = (FRONTEND_DIR / "dist" / "index.html").is_file()
    if has_preview:
        node_env["E2E_PREVIEW_URL"] = "http://127.0.0.1:4173"
    chrome = resolve_chrome()
    if chrome:
        node_env["E2E_CHROME_PATH"] = chrome

    backend_py = resolve_backend_python()
    worker_py = resolve_worker_python()
    required_ports = [8000, 5173] + ([4173] if has_preview else [])
    ensure_ports_free(required_ports)
    services: list[ManagedService] = []

    try:
        if os.name == "nt":
            asyncio.run(
                reset_worker_heartbeats(test_direct),
                loop_factory=asyncio.SelectorEventLoop,
            )
        else:
            asyncio.run(reset_worker_heartbeats(test_direct))

        backend_svc = start_owned_service(
            "backend",
            [
                backend_py,
                "-m",
                "uvicorn",
                "app.main:app",
                "--host",
                "127.0.0.1",
                "--port",
                "8000",
                "--loop",
                "asyncio:SelectorEventLoop" if os.name == "nt" else "auto",
            ],
            port=8000,
            cwd=BACKEND_DIR,
            env=shared_env,
        )
        services.append(backend_svc)
        wait_for_http(
            "http://127.0.0.1:8000/api/v1/health/live",
            service=backend_svc,
            timeout_s=25.0,
        )

        # Start isolated simulation worker coordinator process on TEST_DATABASE_URL.
        worker_svc = start_owned_service(
            "simulation-worker",
            [worker_py, "-m", "worker.coordinator"],
            port=None,
            cwd=BACKEND_DIR,
            env=shared_env,
        )
        services.append(worker_svc)
        if os.name == "nt":
            asyncio.run(
                wait_for_worker_heartbeat(test_direct, worker_svc, timeout_s=25.0),
                loop_factory=asyncio.SelectorEventLoop,
            )
        else:
            asyncio.run(wait_for_worker_heartbeat(test_direct, worker_svc, timeout_s=25.0))

        frontend_svc = start_owned_service(
            "frontend-dev",
            resolve_vite_command(FRONTEND_DIR, "dev", 5173),
            port=5173,
            cwd=FRONTEND_DIR,
            env=os.environ.copy(),
        )
        services.append(frontend_svc)
        wait_for_http("http://127.0.0.1:5173/", service=frontend_svc, timeout_s=25.0)

        if has_preview:
            preview_svc = start_owned_service(
                "frontend-preview",
                resolve_vite_command(FRONTEND_DIR, "preview", 4173),
                port=4173,
                cwd=FRONTEND_DIR,
                env=os.environ.copy(),
            )
            services.append(preview_svc)
            wait_for_http("http://127.0.0.1:4173/", service=preview_svc, timeout_s=25.0)

        res = subprocess.run(
            ["node", "e2e/verify-code-lab-simulation.mjs"],
            cwd=str(FRONTEND_DIR),
            env=node_env,
            check=False,
        )
        return res.returncode
    finally:
        try:
            stop_owned_services(services)
        finally:
            if os.name == "nt":
                u_cnt, a_cnt, r_cnt = asyncio.run(
                    cleanup_synthetic_e2e(test_direct, created_emails, "qur-worker-"),
                    loop_factory=asyncio.SelectorEventLoop,
                )
            else:
                u_cnt, a_cnt, r_cnt = asyncio.run(
                    cleanup_synthetic_e2e(test_direct, created_emails, "qur-worker-")
                )
            print(
                f"CLEANUP: Removed {u_cnt} synthetic Phase 3 E2E user account(s), "
                f"{a_cnt} saved artifact(s), and {r_cnt} simulation run(s)."
            )


if __name__ == "__main__":
    raise SystemExit(main())
