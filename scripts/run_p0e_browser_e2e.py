"""Cross-platform Playwright multi-tab E2E orchestrator with exact run-scoped cleanup."""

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
from app.db.models import User  # noqa: E402
from app.db.session import create_session_factory  # noqa: E402


def resolve_backend_python() -> str:
    if os.name == "nt":
        win_py = BACKEND_DIR / ".venv" / "Scripts" / "python.exe"
        if win_py.exists():
            return str(win_py)
    else:
        posix_py = BACKEND_DIR / ".venv" / "bin" / "python"
        if posix_py.exists():
            return str(posix_py)
    return sys.executable


def resolve_chrome_executable() -> str | None:
    explicit = os.getenv("E2E_CHROME_PATH", "").strip()
    if explicit and Path(explicit).exists():
        return explicit

    if os.name == "nt":
        candidates = [
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        ]
        for candidate in candidates:
            if Path(candidate).exists():
                return candidate
        return None

    for binary in ("google-chrome", "chromium", "chromium-browser"):
        found = shutil.which(binary)
        if found:
            return found
    return None


async def cleanup_exact_run_users(test_pooled_url: str, exact_emails: list[str]) -> int:
    """Delete strictly the synthetic accounts created by this E2E run."""
    if not exact_emails:
        return 0
    normalized_targets = [email.strip().lower() for email in exact_emails]
    engine = build_async_engine(test_pooled_url, pooled=True, connect_timeout_seconds=10.0)
    try:
        sf = create_session_factory(engine)
        async with sf() as session:
            sentinel_id = uuid.uuid4()
            sentinel_email = f"p0f-sentinel-{sentinel_id.hex[:10]}@example.com"
            session.add(
                User(
                    id=sentinel_id,
                    email=sentinel_email,
                    email_normalized=sentinel_email,
                    display_name="E2E Cleanup Sentinel",
                    password_hash="sentinel",
                    is_active=True,
                )
            )
            await session.commit()

            result = await session.execute(
                delete(User).where(User.email_normalized.in_(normalized_targets))
            )
            await session.commit()

            # Verify unrelated rows remain untouched before cleaning up the run's own sentinel.
            preserved = (
                await session.execute(select(User).where(User.email_normalized == sentinel_email))
            ).scalar_one_or_none()
            assert preserved is not None, "Exact E2E cleanup touched unrelated records!"

            await session.execute(delete(User).where(User.id == sentinel_id))
            await session.commit()
            return int(result.rowcount or 0)
    finally:
        await engine.dispose()


def main() -> int:
    settings = Settings()
    test_db_url = os.getenv("TEST_DATABASE_URL", "").strip() or settings.get_test_database_url()
    test_direct_url = (
        os.getenv("TEST_DATABASE_URL_DIRECT", "").strip() or settings.get_test_direct_database_url()
    )
    if not test_db_url or not test_direct_url:
        raise RuntimeError(
            "TEST_DATABASE_URL and TEST_DATABASE_URL_DIRECT must be configured for E2E."
        )

    run_id = uuid.uuid4().hex[:12]
    tracked_emails = [f"p0f-e2e-{run_id}@example.com"]

    backend_env = os.environ.copy()
    backend_env["APP_ENV"] = "test"
    backend_env["DATABASE_URL"] = test_db_url
    backend_env["DATABASE_URL_DIRECT"] = test_direct_url
    backend_env["TEST_DATABASE_URL"] = ""
    backend_env["TEST_DATABASE_URL_DIRECT"] = ""
    backend_env["DATABASE_REQUIRED"] = "true"
    backend_env["COOKIE_SECURE"] = "false"
    backend_env["DEV_ACCESS_TOKEN_TTL_SECONDS"] = "12"

    py_exe = resolve_backend_python()
    chrome_path = resolve_chrome_executable()

    uvicorn_cmd = [
        py_exe,
        "-m",
        "uvicorn",
        "app.main:app",
        "--host",
        "127.0.0.1",
        "--port",
        "8000",
    ]
    if os.name == "nt":
        uvicorn_cmd.extend(["--loop", "asyncio:SelectorEventLoop"])

    ensure_ports_free([8000, 5173, 4173])
    services: list[ManagedService] = []

    try:
        api_svc = start_owned_service(
            "backend",
            uvicorn_cmd,
            port=8000,
            cwd=BACKEND_DIR,
            env=backend_env,
        )
        services.append(api_svc)
        wait_for_http("http://127.0.0.1:8000/api/v1/health/live", service=api_svc, timeout_s=40.0)

        vite_svc = start_owned_service(
            "frontend-dev",
            resolve_vite_command(FRONTEND_DIR, "dev", 5173),
            port=5173,
            cwd=FRONTEND_DIR,
            env=os.environ.copy(),
        )
        services.append(vite_svc)
        wait_for_http("http://127.0.0.1:5173/", service=vite_svc, timeout_s=40.0)

        preview_svc = start_owned_service(
            "frontend-preview",
            resolve_vite_command(FRONTEND_DIR, "preview", 4173),
            port=4173,
            cwd=FRONTEND_DIR,
            env=os.environ.copy(),
        )
        services.append(preview_svc)
        wait_for_http("http://127.0.0.1:4173/", service=preview_svc, timeout_s=40.0)

        e2e_env = os.environ.copy()
        e2e_env["E2E_RUN_ID"] = run_id
        e2e_env["E2E_BASE_URL"] = "http://127.0.0.1:5173"
        e2e_env["E2E_PREVIEW_URL"] = "http://127.0.0.1:4173"
        e2e_env["E2E_SCREENSHOT_DIR"] = str(
            ROOT / "docs" / "reports" / "QUR-P0F-001" / "screenshots"
        )
        if chrome_path:
            e2e_env["E2E_CHROME_PATH"] = chrome_path

        result = subprocess.run(
            ["node", "e2e/verify-auth-multitab.mjs"],
            cwd=str(FRONTEND_DIR),
            env=e2e_env,
            check=False,
        )
        return result.returncode
    finally:
        try:
            stop_owned_services(services)
        finally:
            configure_windows_selector_event_loop()
            deleted = asyncio.run(cleanup_exact_run_users(test_db_url, tracked_emails))
            print(f"Cleaned up {deleted} synthetic account(s) for run_id={run_id}.")


if __name__ == "__main__":
    raise SystemExit(main())
