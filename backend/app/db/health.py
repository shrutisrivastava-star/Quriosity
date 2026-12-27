"""Async PostgreSQL readiness probe executing a bounded `SELECT 1`."""

from __future__ import annotations

import asyncio
import logging
import time

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.config import Settings
from app.schemas.health import DependencyCheck

logger = logging.getLogger(__name__)


async def check_database_health(
    settings: Settings,
    engine: AsyncEngine | None,
) -> DependencyCheck:
    """Evaluate database connectivity without leaking DSNs, credentials, or raw errors."""
    runtime_url = settings.get_database_url()
    if not runtime_url:
        if settings.database_required:
            return DependencyCheck(
                status="unavailable",
                required=True,
                detail="Database is required by configuration, but DATABASE_URL is not set.",
            )
        return DependencyCheck(
            status="not_configured",
            required=False,
            detail="Database is not configured; application is running without persistence.",
        )

    if engine is None:
        return DependencyCheck(
            status="unavailable",
            required=settings.database_required,
            detail="Database engine is not initialized.",
        )

    started = time.perf_counter()
    try:
        async with (
            asyncio.timeout(settings.database_health_timeout_seconds),
            engine.connect() as connection,
        ):
            await connection.execute(text("SELECT 1"))
    except TimeoutError:
        logger.warning(
            "Database readiness check timed out after %.2fs",
            settings.database_health_timeout_seconds,
        )
        return DependencyCheck(
            status="unavailable",
            required=settings.database_required,
            detail="Database readiness check timed out.",
        )
    except (SQLAlchemyError, OSError) as exc:
        logger.warning("Database readiness check failed (%s)", type(exc).__name__)
        return DependencyCheck(
            status="unavailable",
            required=settings.database_required,
            detail="Database connectivity check failed.",
        )

    elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
    return DependencyCheck(
        status="ok",
        required=settings.database_required,
        detail="PostgreSQL connection verified via SELECT 1.",
        latency_ms=elapsed_ms,
    )
