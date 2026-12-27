"""Cross-platform Playwright multi-tab E2E orchestrator with exact run-scoped cleanup."""

from __future__ import annotations

import asyncio
import os
import shutil
import subprocess
import sys
import time
import uuid
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT / "backend"
FRONTEND_DIR = ROOT / "frontend"

sys.path.insert(0, str(BACKEND_DIR))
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


def resolve_npm_cmd() -> str:
    if os.name == "nt":
        return shutil.which("npm.cmd") or "npm.cmd"
    return shutil.which("npm") or "npm"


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


def wait_for_http(url: str, timeout_s: float = 40.0) -> None:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        try:
            with urlopen(url, timeout=2.0) as res:
                if res.status < 500:
                    return
        except URLError:
            pass
        time.sleep(0.4)
    raise RuntimeError(f"Timed out waiting for {url}")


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
                await session.execute(
                    select(User).where(User.email_normalized == sentinel_email)
                )
            ).scalar_one_or_none()
            assert preserved is not None, "Exact E2E cleanup touched unrelated records!"

            await session.execute(delete(User).where(User.id == sentinel_id))
            await session.commit()
            return int(result.rowcount or 0)
    finally:
        await engine.dispose()


def kill_tree(proc: subprocess.Popen[bytes] | None) -> None:
    if proc is None or proc.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run(
            ["taskkill", "/PID", str(proc.pid), "/T", "/F"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
    else:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()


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
    npm_cmd = resolve_npm_cmd()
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

    api_proc: subprocess.Popen[bytes] | None = None
    vite_proc: subprocess.Popen[bytes] | None = None
    preview_proc: subprocess.Popen[bytes] | None = None

    try:
        api_proc = subprocess.Popen(uvicorn_cmd, cwd=str(BACKEND_DIR), env=backend_env)
        wait_for_http("http://127.0.0.1:8000/api/v1/health/live", timeout_s=40.0)

        vite_proc = subprocess.Popen(
            [npm_cmd, "run", "dev"],
            cwd=str(FRONTEND_DIR),
            env=os.environ.copy(),
        )
        wait_for_http("http://127.0.0.1:5173/", timeout_s=40.0)

        preview_proc = subprocess.Popen(
            [npm_cmd, "run", "preview"],
            cwd=str(FRONTEND_DIR),
            env=os.environ.copy(),
        )
        wait_for_http("http://127.0.0.1:4173/", timeout_s=40.0)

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
        kill_tree(preview_proc)
        kill_tree(vite_proc)
        kill_tree(api_proc)
        configure_windows_selector_event_loop()
        deleted = asyncio.run(cleanup_exact_run_users(test_db_url, tracked_emails))
        print(f"Cleaned up {deleted} synthetic account(s) for run_id={run_id}.")


if __name__ == "__main__":
    raise SystemExit(main())
