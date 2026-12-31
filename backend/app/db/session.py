"""Request-scoped async SQLAlchemy session factory and FastAPI dependency.

Transaction ownership policy:
- Services and route handlers explicitly commit via `await session.commit()` or
  `async with session.begin():` when performing write operations.
- Requests never blanket auto-commit on exit; unhandled exceptions trigger an explicit
  `await session.rollback()` before the session closes.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Any

from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

try:
    from fastapi import Request
except ImportError:  # pragma: no cover - isolated worker venv omits FastAPI
    Request = Any  # type: ignore[misc, assignment]


def _is_query_timeout_error(exc: BaseException) -> bool:
    """Detect PostgreSQL statement_timeout cancellation (SQLSTATE 57014) or TimeoutError."""
    if isinstance(exc, TimeoutError):
        return True
    if isinstance(exc, DBAPIError):
        orig = getattr(exc, "orig", None)
        sqlstate = getattr(orig, "sqlstate", None)
        if sqlstate == "57014" or (orig is not None and type(orig).__name__ == "QueryCanceled"):
            return True
    return False


def create_session_factory(engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    """Create an async session factory bound to the supplied `AsyncEngine`."""
    return async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )


async def get_db_session(request: Request) -> AsyncIterator[AsyncSession]:
    """Yield one independent request-scoped `AsyncSession` with safe rollback & close."""
    from fastapi import status

    from app.core.errors import AppError

    session_factory: async_sessionmaker[AsyncSession] | None = getattr(
        request.app.state,
        "db_session_factory",
        None,
    )
    if session_factory is None:
        raise AppError(
            code="DATABASE_UNAVAILABLE",
            message="Database persistence is not configured or unavailable.",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    async with session_factory() as session:
        try:
            yield session
        except Exception as exc:
            await session.rollback()
            if _is_query_timeout_error(exc):
                raise AppError(
                    code="DATABASE_TIMEOUT",
                    message="Database operation timed out. Please try again.",
                    status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                ) from exc
            raise
