"""Phase 1 real-browser E2E orchestrator using isolated TEST_DATABASE_URL + exact cleanup."""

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
from app.db.models import Lesson, LessonCompletion, User  # noqa: E402
from app.db.session import create_session_factory  # noqa: E402


def resolve_backend_python() -> str:
    win_py = BACKEND_DIR / ".venv" / "Scripts" / "python.exe"
    if os.name == "nt" and win_py.exists():
        return str(win_py)
    posix_py = BACKEND_DIR / ".venv" / "bin" / "python"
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


async def seed_unpublished_lesson(test_direct_url: str, lesson_id: str, lesson_slug: str) -> None:
    engine = build_async_engine(test_direct_url, pooled=False, connect_timeout_seconds=10.0)
    try:
        sf = create_session_factory(engine)
        async with sf() as session:
            session.add(
                Lesson(
                    id=lesson_id,
                    course_id="course-qc-fundamentals",
                    section_id="sec-qc-foundations",
                    slug=lesson_slug,
                    title="Unpublished Draft Lesson",
                    summary="Internal unpublished draft lesson that must never leak.",
                    difficulty="beginner",
                    estimated_minutes=5,
                    sort_order=999,
                    is_required=False,
                    is_published=False,
                    is_retired=False,
                    is_public=False,
                    content_ref="synthetic/unpublished.json",
                    content_blocks=[{"type": "paragraph", "text": "Unpublished draft."}],
                    curriculum_version="1.0.0",
                    content_hash="f" * 64,
                )
            )
            await session.commit()
    finally:
        await engine.dispose()


async def cleanup_synthetic_e2e(
    test_direct_url: str, emails: list[str], unpub_lesson_id: str
) -> int:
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
            deleted = 0
            if rows:
                await session.execute(
                    delete(LessonCompletion).where(LessonCompletion.user_id.in_(rows))
                )
                res = await session.execute(delete(User).where(User.id.in_(rows)))
                deleted = int(res.rowcount or 0)
            await session.execute(
                delete(LessonCompletion).where(LessonCompletion.lesson_id == unpub_lesson_id)
            )
            await session.execute(delete(Lesson).where(Lesson.id == unpub_lesson_id))
            await session.commit()
            return deleted
    finally:
        await engine.dispose()


def main() -> int:
    configure_windows_selector_event_loop()
    settings = Settings()
    test_pooled = settings.get_test_database_url() or os.getenv("TEST_DATABASE_URL")
    test_direct = settings.get_test_direct_database_url() or os.getenv("TEST_DATABASE_URL_DIRECT")
    if not test_pooled or not test_direct:
        print(
            "ERROR: TEST_DATABASE_URL and TEST_DATABASE_URL_DIRECT are required for Phase 1 E2E.",
            file=sys.stderr,
        )
        return 2

    run_id = uuid.uuid4().hex[:8]
    user_a = f"p1-e2e-a-{run_id}@example.com"
    user_b = f"p1-e2e-b-{run_id}@example.com"
    created_emails = [user_a, user_b]
    unpub_lesson_id = f"lesson-p1-e2e-unpub-{run_id}"
    unpub_lesson_slug = f"p1-e2e-unpub-{run_id}"

    if os.name == "nt":
        asyncio.run(
            seed_unpublished_lesson(test_direct, unpub_lesson_id, unpub_lesson_slug),
            loop_factory=asyncio.SelectorEventLoop,
        )
    else:
        asyncio.run(seed_unpublished_lesson(test_direct, unpub_lesson_id, unpub_lesson_slug))

    backend_env = os.environ.copy()
    backend_env["APP_ENV"] = "test"
    backend_env["DATABASE_REQUIRED"] = "true"
    backend_env["DATABASE_URL"] = test_pooled
    backend_env["DATABASE_URL_DIRECT"] = test_direct
    backend_env["TEST_DATABASE_URL"] = ""
    backend_env["TEST_DATABASE_URL_DIRECT"] = ""
    backend_env["COOKIE_SECURE"] = "false"
    backend_env["CORS_ORIGINS"] = (
        '["http://127.0.0.1:5173","http://localhost:5173","http://127.0.0.1:4173"]'
    )

    node_env = os.environ.copy()
    node_env["E2E_BASE_URL"] = "http://127.0.0.1:5173"
    node_env["E2E_USER_A_EMAIL"] = user_a
    node_env["E2E_USER_B_EMAIL"] = user_b
    node_env["E2E_UNPUBLISHED_LESSON_SLUG"] = unpub_lesson_slug
    has_preview = (FRONTEND_DIR / "dist" / "index.html").is_file()
    if has_preview:
        node_env["E2E_PREVIEW_URL"] = "http://127.0.0.1:4173"
    chrome = resolve_chrome()
    if chrome:
        node_env["E2E_CHROME_PATH"] = chrome

    py_cmd = resolve_backend_python()
    required_ports = [8000, 5173] + ([4173] if has_preview else [])
    ensure_ports_free(required_ports)
    services: list[ManagedService] = []

    try:
        backend_svc = start_owned_service(
            "backend",
            [
                py_cmd,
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
            env=backend_env,
        )
        services.append(backend_svc)
        wait_for_http("http://127.0.0.1:8000/api/v1/health/live", service=backend_svc)

        frontend_svc = start_owned_service(
            "frontend-dev",
            resolve_vite_command(FRONTEND_DIR, "dev", 5173),
            port=5173,
            cwd=FRONTEND_DIR,
            env=os.environ.copy(),
        )
        services.append(frontend_svc)
        wait_for_http("http://127.0.0.1:5173/", service=frontend_svc)

        if has_preview:
            preview_svc = start_owned_service(
                "frontend-preview",
                resolve_vite_command(FRONTEND_DIR, "preview", 4173),
                port=4173,
                cwd=FRONTEND_DIR,
                env=os.environ.copy(),
            )
            services.append(preview_svc)
            wait_for_http("http://127.0.0.1:4173/", service=preview_svc)

        res = subprocess.run(
            ["node", "e2e/verify-learning-academy.mjs"],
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
                deleted = asyncio.run(
                    cleanup_synthetic_e2e(test_direct, created_emails, unpub_lesson_id),
                    loop_factory=asyncio.SelectorEventLoop,
                )
            else:
                deleted = asyncio.run(
                    cleanup_synthetic_e2e(test_direct, created_emails, unpub_lesson_id)
                )
            print(
                f"CLEANUP: Removed {deleted} synthetic Phase 1 E2E user account(s) "
                f"and unpublished lesson {unpub_lesson_id}."
            )


if __name__ == "__main__":
    raise SystemExit(main())
