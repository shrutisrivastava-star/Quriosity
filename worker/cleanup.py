"""CLI to purge expired simulation_runs past retention expiration in bounded batches."""

from __future__ import annotations

import asyncio
import os
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import Settings  # noqa: E402
from app.core.runtime import configure_windows_selector_event_loop  # noqa: E402
from app.db.engine import build_async_engine  # noqa: E402
from app.db.session import create_session_factory  # noqa: E402
from app.services.simulation_service import purge_expired_simulation_runs  # noqa: E402

configure_windows_selector_event_loop()


async def _run(use_test_db: bool, batch_size: int) -> int:
    settings = Settings()
    db_url = settings.get_test_database_url() if use_test_db else settings.get_database_url()
    if not db_url:
        print("Database URL is not configured.", file=sys.stderr)
        return 2
    engine = build_async_engine(db_url, pooled=True)
    try:
        sf = create_session_factory(engine)
        async with sf() as session:
            deleted = await purge_expired_simulation_runs(session, batch_size=batch_size)
            print(f"Purged {deleted} expired simulation run(s).")
            return 0
    finally:
        await engine.dispose()


def main() -> int:
    use_test_db = "--use-test-db" in sys.argv[1:]
    if os.name == "nt":
        return asyncio.run(_run(use_test_db, 500), loop_factory=asyncio.SelectorEventLoop)
    return asyncio.run(_run(use_test_db, 500))


if __name__ == "__main__":
    raise SystemExit(main())
