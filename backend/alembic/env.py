"""Async Alembic migration environment using direct Neon/PostgreSQL URLs exclusively."""

from __future__ import annotations

import asyncio
import os
import sys
from logging.config import fileConfig

from alembic import context
from sqlalchemy.engine import Connection

import app.db.models  # noqa: F401
from app.core.config import Settings, normalize_database_url
from app.core.config import resolve_migration_url as resolve_config_migration_url
from app.db.base import Base
from app.db.engine import build_async_engine

config = getattr(context, "config", None)

if config is not None and config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def resolve_migration_url(settings: Settings | None = None) -> str | None:
    """Resolve the direct unpooled database URL for Alembic; never falls back to pooled."""
    x_args = (
        context.get_x_argument(as_dictionary=True) if hasattr(context, "get_x_argument") else {}
    )
    use_disposable = str(x_args.get("use_disposable_db", "")).lower() in {
        "1",
        "true",
        "yes",
    } or os.getenv("ALEMBIC_USE_DISPOSABLE_DB", "").lower() in {"1", "true", "yes"}
    if use_disposable:
        disposable = os.getenv("DISPOSABLE_MIGRATION_DATABASE_URL", "").strip()
        if not disposable:
            raise RuntimeError(
                "ALEMBIC_USE_DISPOSABLE_DB requested without DISPOSABLE_MIGRATION_DATABASE_URL."
            )
        return normalize_database_url(disposable, field_label="DISPOSABLE_MIGRATION_DATABASE_URL")

    use_test_db = str(x_args.get("use_test_db", "")).lower() in {"1", "true", "yes"} or os.getenv(
        "ALEMBIC_USE_TEST_DB", ""
    ).lower() in {"1", "true", "yes"}
    return resolve_config_migration_url(settings, use_test_db=use_test_db)


def run_migrations_offline() -> None:
    """Generate migration SQL without opening any live database connection."""
    direct_url = resolve_migration_url()
    dialect_url = direct_url or "postgresql+psycopg://localhost/quriosity"

    context.configure(
        url=dialect_url,
        target_metadata=target_metadata,
        literal_binds=True,
        compare_type=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection) -> None:
    """Execute migration scripts synchronously within an async connection callback."""
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        compare_type=True,
    )

    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    """Connect using the direct unpooled URL and execute online migrations."""
    settings = Settings()
    direct_url = resolve_migration_url(settings)
    if not direct_url:
        raise RuntimeError(
            "Direct migration database URL is not set. "
            "Configure DATABASE_URL_DIRECT (or TEST_DATABASE_URL_DIRECT when targeting test DB); "
            "Alembic never falls back to the pooled runtime DATABASE_URL."
        )

    connectable = build_async_engine(
        direct_url,
        pooled=False,
        connect_timeout_seconds=settings.database_connect_timeout_seconds,
        command_timeout_seconds=settings.database_migration_command_timeout_seconds,
    )

    try:
        async with connectable.connect() as connection:
            await connection.run_sync(do_run_migrations)
    finally:
        await connectable.dispose()


def run_migrations_online() -> None:
    """Entry point for online Alembic migrations using SelectorEventLoop on Windows."""
    if sys.platform == "win32":
        asyncio.run(run_async_migrations(), loop_factory=asyncio.SelectorEventLoop)
    else:
        asyncio.run(run_async_migrations())


if __name__ == "__main__" or hasattr(context, "is_offline_mode"):
    try:
        is_offline = context.is_offline_mode()
    except Exception:
        is_offline = None

    if is_offline is True:
        run_migrations_offline()
    elif is_offline is False:
        run_migrations_online()
