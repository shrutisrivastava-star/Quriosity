"""Async SQLAlchemy engine construction tailored for Neon PostgreSQL + Psycopg 3."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any
from weakref import WeakKeyDictionary

import certifi
from sqlalchemy import event
from sqlalchemy.engine import URL, Connection, Engine, make_url
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import normalize_database_url

_DISALLOWED_SSL_MODES = {"disable", "allow", "prefer"}
_DISALLOWED_CHANNEL_BINDINGS = {"disable"}
_LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
_ENGINE_STATEMENT_TIMEOUTS_MS: WeakKeyDictionary[Engine, int] = WeakKeyDictionary()


def get_engine_statement_timeout_ms(engine: AsyncEngine) -> int | None:
    """Return configured transaction statement timeout in milliseconds for an AsyncEngine."""
    return _ENGINE_STATEMENT_TIMEOUTS_MS.get(engine.sync_engine)


@dataclass(frozen=True, slots=True)
class PreparedEngineConfig:
    """Normalized engine arguments ready for `create_async_engine`."""

    url: URL
    engine_kwargs: dict[str, Any]
    connect_args: dict[str, Any]
    pooled: bool
    tls_enabled: bool
    sslmode: str | None
    sslrootcert: str | None
    channel_binding: str | None
    statement_timeout_ms: int


def _is_neon_host(host: str | None) -> bool:
    return bool(host and host.lower().endswith(".neon.tech"))


def prepare_database_engine_config(
    raw_url: str,
    *,
    pooled: bool = True,
    connect_timeout_seconds: float = 5.0,
    command_timeout_seconds: float = 5.0,
    echo: bool = False,
) -> PreparedEngineConfig:
    """Build dialect-safe SQLAlchemy + Psycopg 3 async config without connecting.

    - Normalizes `postgresql://` and `postgresql+psycopg://` via structured URL parsing.
    - Enforces `sslmode=verify-full` + trusted CA (`certifi`) and preserves
      `channel_binding=require` (`SCRAM-SHA-256-PLUS`) natively via libpq on Neon / remote hosts.
    - Rejects disabling TLS or channel binding on Neon endpoints (`*.neon.tech`).
    - Uses `NullPool` and disables server-side prepared statements (`prepare_threshold=None`)
      on pooled runtime endpoints (`pooled=True`) for PgBouncer transaction-mode safety.
    - Enforces positive statement execution timeouts cleanly via transaction-scoped
      `SET LOCAL statement_timeout`.
    """
    if connect_timeout_seconds <= 0 or command_timeout_seconds <= 0:
        raise ValueError("Database connection and command timeouts must be positive.")

    normalized_str = normalize_database_url(raw_url, field_label="DATABASE_URL")
    parsed = make_url(normalized_str)

    query: dict[str, str] = {}
    for key, value in parsed.query.items():
        if isinstance(value, tuple):
            if value:
                query[key] = value[-1]
        else:
            query[key] = value

    # Accept legacy asyncpg-style `?ssl=...` by mapping to libpq `sslmode`.
    if "ssl" in query and "sslmode" not in query:
        ssl_legacy = query.pop("ssl").strip().lower()
        if ssl_legacy in {"true", "1", "on", "require", "verify-full"}:
            query["sslmode"] = "verify-full"
        elif ssl_legacy in {"verify-ca", "disable"}:
            query["sslmode"] = ssl_legacy
    else:
        query.pop("ssl", None)

    query.pop("prepared_statement_cache_size", None)

    is_neon = _is_neon_host(parsed.host)
    is_local = (parsed.host or "").lower() in _LOCAL_HOSTS
    sslmode = query.get("sslmode", "").strip().lower() or None
    channel_binding = query.get("channel_binding", "").strip().lower() or None

    if sslmode in _DISALLOWED_SSL_MODES:
        if is_neon:
            raise ValueError("TLS cannot be disabled or downgraded for Neon PostgreSQL.")
        tls_enabled = False
    elif sslmode is None:
        if is_neon or not is_local:
            query["sslmode"] = "verify-full"
            sslmode = "verify-full"
            tls_enabled = True
        else:
            tls_enabled = False
    elif sslmode == "require" and (is_neon or not is_local):
        # Upgrade bare `sslmode=require` from standard Neon strings to `verify-full`
        # so server certificates AND hostnames are cryptographically verified.
        query["sslmode"] = "verify-full"
        sslmode = "verify-full"
        tls_enabled = True
    else:
        tls_enabled = True

    sslrootcert: str | None = query.get("sslrootcert", "").strip() or None
    if tls_enabled and sslrootcert is None:
        sslrootcert = certifi.where()
        query["sslrootcert"] = sslrootcert

    if channel_binding in _DISALLOWED_CHANNEL_BINDINGS and is_neon:
        raise ValueError("Channel binding cannot be explicitly disabled on Neon endpoints.")

    statement_timeout_ms = max(1, int(round(command_timeout_seconds * 1000)))
    connect_args: dict[str, Any] = {
        "connect_timeout": max(1, int(round(connect_timeout_seconds))),
    }

    if pooled:
        # PgBouncer transaction mode requires disabling psycopg server-side prepared statements.
        connect_args["prepare_threshold"] = None

    normalized_url = parsed.set(query=query)
    engine_kwargs: dict[str, Any] = {
        "poolclass": NullPool,
        "connect_args": connect_args,
        "echo": echo,
    }

    return PreparedEngineConfig(
        url=normalized_url,
        engine_kwargs=engine_kwargs,
        connect_args=connect_args,
        pooled=pooled,
        tls_enabled=tls_enabled,
        sslmode=sslmode,
        sslrootcert=sslrootcert,
        channel_binding=channel_binding,
        statement_timeout_ms=statement_timeout_ms,
    )


def build_async_engine(
    raw_url: str,
    *,
    pooled: bool = True,
    connect_timeout_seconds: float = 5.0,
    command_timeout_seconds: float = 5.0,
    echo: bool = False,
) -> AsyncEngine:
    """Create a configured SQLAlchemy `AsyncEngine` with bounded statement timeouts."""
    prepared = prepare_database_engine_config(
        raw_url,
        pooled=pooled,
        connect_timeout_seconds=connect_timeout_seconds,
        command_timeout_seconds=command_timeout_seconds,
        echo=echo,
    )
    engine = create_async_engine(prepared.url, **prepared.engine_kwargs)
    statement_timeout_ms = prepared.statement_timeout_ms
    _ENGINE_STATEMENT_TIMEOUTS_MS[engine.sync_engine] = statement_timeout_ms

    @event.listens_for(engine.sync_engine, "begin")
    def _apply_transaction_statement_timeout(conn: Connection) -> None:
        # PgBouncer transaction-mode compatible: `SET LOCAL` applies strictly inside
        # the current transaction block and resets automatically on COMMIT/ROLLBACK.
        conn.exec_driver_sql(f"SET LOCAL statement_timeout = {statement_timeout_ms}")

    return engine
