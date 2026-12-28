"""CLI for validating and idempotently syncing Learning Academy curriculum content.

Usage (from backend/):
    python -m app.cli.sync_curriculum --validate-only
    python -m app.cli.sync_curriculum --dry-run
    python -m app.cli.sync_curriculum
    python -m app.cli.sync_curriculum --use-test-db
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from pathlib import Path

from app.core.config import Settings, resolve_migration_url
from app.core.runtime import configure_windows_selector_event_loop
from app.db.engine import build_async_engine
from app.db.session import create_session_factory
from app.services.curriculum_sync import (
    DEFAULT_CURRICULUM_DIR,
    CurriculumValidationError,
    load_and_validate_curriculum,
    sync_curriculum_to_db,
)


async def _run_sync(
    *,
    curriculum_dir: Path,
    validate_only: bool,
    dry_run: bool,
    use_test_db: bool,
) -> int:
    try:
        bundle = load_and_validate_curriculum(curriculum_dir)
    except CurriculumValidationError as exc:
        print(str(exc), file=sys.stderr)
        return 1

    print(
        f"Validated curriculum v{bundle.manifest.version}: "
        f"{bundle.total_courses} courses, {bundle.total_sections} sections, "
        f"{bundle.total_lessons} lessons (hash={bundle.content_hash[:12]})."
    )
    if validate_only:
        return 0

    settings = Settings()
    db_url = resolve_migration_url(settings, use_test_db=use_test_db)
    if not db_url:
        env_var = "TEST_DATABASE_URL_DIRECT" if use_test_db else "DATABASE_URL_DIRECT"
        print(f"ERROR: {env_var} is not configured.", file=sys.stderr)
        return 2

    engine = build_async_engine(
        db_url,
        pooled=False,
        connect_timeout_seconds=settings.database_connect_timeout_seconds,
        command_timeout_seconds=settings.database_migration_command_timeout_seconds,
    )
    try:
        factory = create_session_factory(engine)
        async with factory() as session:
            result = await sync_curriculum_to_db(session, bundle, dry_run=dry_run)
            if dry_run:
                await session.rollback()
            else:
                await session.commit()
    finally:
        await engine.dispose()

    mode = "DRY RUN" if result.dry_run else "APPLIED"
    print(
        f"[{mode}] v{result.version} (hash={result.content_hash[:12]}): "
        f"courses +{result.courses_created}/~{result.courses_updated}/r{result.courses_retired}, "
        f"sections +{result.sections_created}/~{result.sections_updated}/"
        f"r{result.sections_retired}, "
        f"lessons +{result.lessons_created}/~{result.lessons_updated}/"
        f"={result.unchanged_lessons}/r{result.lessons_retired}."
    )
    return 0


def main(argv: list[str] | None = None) -> int:
    configure_windows_selector_event_loop()
    parser = argparse.ArgumentParser(
        description="Validate and idempotently sync Quriosity Learning Academy curriculum."
    )
    parser.add_argument(
        "--curriculum-dir",
        type=Path,
        default=DEFAULT_CURRICULUM_DIR,
        help="Path to the curriculum directory containing manifest.json.",
    )
    parser.add_argument(
        "--validate-only",
        action="store_true",
        help="Validate JSON schemas, LaTeX expressions, IDs, and references without DB access.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Compute sync diff against PostgreSQL and roll back without persisting changes.",
    )
    parser.add_argument(
        "--use-test-db",
        action="store_true",
        help="Target TEST_DATABASE_URL_DIRECT instead of DATABASE_URL_DIRECT.",
    )
    args = parser.parse_args(argv)

    coro = _run_sync(
        curriculum_dir=args.curriculum_dir,
        validate_only=args.validate_only,
        dry_run=args.dry_run,
        use_test_db=args.use_test_db,
    )
    if sys.platform == "win32":
        return asyncio.run(coro, loop_factory=asyncio.SelectorEventLoop)
    return asyncio.run(coro)


if __name__ == "__main__":
    raise SystemExit(main())
