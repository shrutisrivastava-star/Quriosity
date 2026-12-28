"""Phase 0D/0E database engine, session lifecycle, health probe, and Alembic tests."""

from __future__ import annotations

import asyncio
import configparser
import os
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import certifi
import pytest
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, OperationalError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession
from sqlalchemy.pool import NullPool

from app.core.config import Settings, resolve_migration_url
from app.db.engine import (
    build_async_engine,
    get_engine_statement_timeout_ms,
    prepare_database_engine_config,
)
from app.db.health import check_database_health
from app.db.session import create_session_factory, get_db_session
from app.main import create_app

BACKEND_DIR = Path(__file__).resolve().parents[1]
ALEMBIC_INI_PATH = BACKEND_DIR / "alembic.ini"

POOLED_URL = (
    "postgresql://appuser:p%40ss%2Fword@ep-test-pooler.us-east-2.aws.neon.tech/"
    "neondb?sslmode=require&channel_binding=require"
)
DIRECT_URL = (
    "postgresql://migrator:p%40ss%2Fword@ep-test.us-east-2.aws.neon.tech/"
    "neondb?sslmode=require&channel_binding=require"
)


# ---------------------------------------------------------------------------
# Engine configuration & lifecycle tests
# ---------------------------------------------------------------------------


def test_engine_config_separates_pooled_runtime_and_direct_migration() -> None:
    pooled = prepare_database_engine_config(POOLED_URL, pooled=True)
    assert pooled.url.drivername == "postgresql+psycopg"
    assert pooled.engine_kwargs["poolclass"] is NullPool
    assert pooled.connect_args["prepare_threshold"] is None
    assert pooled.url.query.get("sslmode") == "verify-full"
    assert pooled.url.query.get("sslrootcert") == certifi.where()
    assert pooled.url.query.get("channel_binding") == "require"
    assert pooled.tls_enabled is True
    assert pooled.sslmode == "verify-full"
    assert pooled.sslrootcert == certifi.where()
    assert pooled.channel_binding == "require"
    assert pooled.statement_timeout_ms == 5000
    assert pooled.url.password == "p@ss/word"

    direct = prepare_database_engine_config(DIRECT_URL, pooled=False, command_timeout_seconds=12.5)
    assert direct.url.drivername == "postgresql+psycopg"
    assert direct.engine_kwargs["poolclass"] is NullPool
    assert "prepare_threshold" not in direct.connect_args
    assert direct.url.query.get("sslmode") == "verify-full"
    assert direct.url.query.get("sslrootcert") == certifi.where()
    assert direct.url.query.get("channel_binding") == "require"
    assert direct.tls_enabled is True
    assert direct.statement_timeout_ms == 12500

    local_dev = prepare_database_engine_config(
        "postgresql://postgres:postgres@localhost:5432/quriosity_dev", pooled=True
    )
    assert local_dev.tls_enabled is False
    assert "sslmode" not in local_dev.url.query

    with pytest.raises(ValueError, match="timeouts must be positive"):
        prepare_database_engine_config(POOLED_URL, command_timeout_seconds=0)


def test_engine_rejects_disabling_tls_or_channel_binding_on_neon_endpoints() -> None:
    insecure_neon = (
        "postgresql://user:pass@ep-abc-pooler.us-east-2.aws.neon.tech/neondb?sslmode=disable"
    )
    with pytest.raises(ValueError, match="TLS cannot be disabled"):
        prepare_database_engine_config(insecure_neon, pooled=True)

    no_cb_neon = (
        "postgresql://user:pass@ep-abc-pooler.us-east-2.aws.neon.tech/neondb"
        "?sslmode=require&channel_binding=disable"
    )
    with pytest.raises(ValueError, match="Channel binding cannot be explicitly disabled"):
        prepare_database_engine_config(no_cb_neon, pooled=True)


def test_engine_is_built_lazily_per_app_lifespan_and_disposed_on_shutdown(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    created_engines: list[MagicMock] = []

    def fake_build_engine(url: str, **kwargs: object) -> MagicMock:
        mock_engine = MagicMock(spec=AsyncEngine)
        mock_engine.dispose = AsyncMock()
        mock_engine.url = url
        mock_engine.kwargs = kwargs
        created_engines.append(mock_engine)
        return mock_engine

    monkeypatch.setattr("app.main.build_async_engine", fake_build_engine)
    app_a = create_app(settings=Settings(_env_file=None, database_url=POOLED_URL))
    app_b = create_app(settings=Settings(_env_file=None, database_url=POOLED_URL))

    assert created_engines == []

    with TestClient(app_a):
        assert len(created_engines) == 1
        assert app_a.state.db_engine is created_engines[0]
        assert app_a.state.db_session_factory is not None

    created_engines[0].dispose.assert_awaited_once()
    assert app_a.state.db_engine is None

    with TestClient(app_b):
        assert len(created_engines) == 2
        assert app_b.state.db_engine is created_engines[1]
        assert app_b.state.db_engine is not created_engines[0]

    created_engines[1].dispose.assert_awaited_once()


def test_build_async_engine_constructs_real_sqlalchemy_engine_without_connecting() -> None:
    engine = build_async_engine(POOLED_URL, pooled=True, command_timeout_seconds=4.2)
    assert isinstance(engine, AsyncEngine)
    assert isinstance(engine.sync_engine.pool, NullPool)
    assert get_engine_statement_timeout_ms(engine) == 4200


def test_get_db_session_rolls_back_and_maps_query_timeout_safely() -> None:
    app = FastAPI()

    class QueryCanceled(Exception):
        sqlstate = "57014"

    timed_out_session = MagicMock(spec=AsyncSession)
    timed_out_session.rollback = AsyncMock()
    timed_out_session.close = AsyncMock()

    class TimeoutCtx:
        async def __aenter__(self) -> MagicMock:
            return timed_out_session

        async def __aexit__(self, *_args: object) -> None:
            await timed_out_session.close()

    app.state.db_session_factory = MagicMock(side_effect=lambda: TimeoutCtx())

    @app.get("/slow-query")
    async def slow(_session: AsyncSession = Depends(get_db_session)) -> dict[str, bool]:  # noqa: B008
        raise DBAPIError(
            "SELECT pg_sleep(10)", {}, QueryCanceled("canceling statement due to statement timeout")
        )

    from app.core.errors import register_exception_handlers

    register_exception_handlers(app)

    with TestClient(app) as client:
        res = client.get("/slow-query")

    assert res.status_code == 504
    assert res.json()["error"]["code"] == "DATABASE_TIMEOUT"
    assert "pg_sleep" not in res.text
    timed_out_session.rollback.assert_awaited_once()
    timed_out_session.close.assert_awaited_once()


# ---------------------------------------------------------------------------
# Request-scoped session lifecycle tests
# ---------------------------------------------------------------------------


def test_get_db_session_returns_503_when_database_not_configured() -> None:
    app = FastAPI()
    app.state.db_session_factory = None

    @app.get("/session-probe")
    async def probe(_session: AsyncSession = Depends(get_db_session)) -> dict[str, bool]:  # noqa: B008
        return {"ok": True}

    from app.core.errors import register_exception_handlers

    register_exception_handlers(app)

    with TestClient(app) as client:
        res = client.get("/session-probe")

    assert res.status_code == 503
    assert res.json()["error"]["code"] == "DATABASE_UNAVAILABLE"


@pytest.mark.asyncio
async def test_session_dependency_commits_rolls_back_and_keeps_concurrent_sessions_isolated() -> (
    None
):
    sessions_created: list[MagicMock] = []

    class FakeSessionContext:
        def __init__(self) -> None:
            self.session = MagicMock(spec=AsyncSession)
            self.session.commit = AsyncMock()
            self.session.rollback = AsyncMock()
            self.session.close = AsyncMock()
            sessions_created.append(self.session)

        async def __aenter__(self) -> MagicMock:
            return self.session

        async def __aexit__(self, *_args: object) -> None:
            await self.session.close()

    fake_factory = MagicMock(side_effect=lambda: FakeSessionContext())
    fake_request = MagicMock()
    fake_request.app.state.db_session_factory = fake_factory

    gen = get_db_session(fake_request)
    sess_ok = await gen.__anext__()
    await sess_ok.commit()
    with pytest.raises(StopAsyncIteration):
        await gen.__anext__()
    sess_ok.commit.assert_awaited_once()
    sess_ok.rollback.assert_not_awaited()
    sess_ok.close.assert_awaited_once()

    gen_err = get_db_session(fake_request)
    sess_err = await gen_err.__anext__()
    with pytest.raises(RuntimeError, match="boom"):
        await gen_err.athrow(RuntimeError("boom"))
    sess_err.rollback.assert_awaited_once()
    sess_err.close.assert_awaited_once()

    async def grab_id() -> int:
        g = get_db_session(fake_request)
        s = await g.__anext__()
        with pytest.raises(StopAsyncIteration):
            await g.__anext__()
        return id(s)

    id1, id2 = await asyncio.gather(grab_id(), grab_id())
    assert id1 != id2
    assert len(sessions_created) == 4


def test_create_session_factory_binds_to_async_engine() -> None:
    engine = build_async_engine(POOLED_URL, pooled=True)
    factory = create_session_factory(engine)
    assert factory.kw["expire_on_commit"] is False
    assert factory.kw["autoflush"] is False


# ---------------------------------------------------------------------------
# Health & readiness tests
# ---------------------------------------------------------------------------


def _mock_engine_with_outcome(*, error: Exception | None = None, delay: float = 0.0) -> MagicMock:
    mock_conn = MagicMock()

    async def execute(_stmt: object) -> None:
        if delay:
            await asyncio.sleep(delay)
        if error is not None:
            raise error

    mock_conn.execute = execute

    class ConnCtx:
        async def __aenter__(self) -> MagicMock:
            return mock_conn

        async def __aexit__(self, *_args: object) -> None:
            return None

    engine = MagicMock(spec=AsyncEngine)
    engine.connect = MagicMock(return_value=ConnCtx())
    engine.dispose = AsyncMock()
    return engine


@pytest.mark.asyncio
async def test_database_health_probe_states_and_redaction() -> None:
    s_opt = Settings(_env_file=None, database_required=False, database_url=None)
    res_a = await check_database_health(s_opt, None)
    assert res_a.status == "not_configured"
    assert res_a.required is False

    s_ok = Settings(_env_file=None, database_required=True, database_url=POOLED_URL)
    res_b = await check_database_health(s_ok, _mock_engine_with_outcome())
    assert res_b.status == "ok"
    assert res_b.required is True
    assert res_b.latency_ms is not None and res_b.latency_ms >= 0

    driver_err = OperationalError("SELECT 1", {}, Exception(f"failed connecting to {POOLED_URL}"))
    res_c = await check_database_health(s_ok, _mock_engine_with_outcome(error=driver_err))
    assert res_c.status == "unavailable"
    assert res_c.required is True
    assert "p@ss" not in (res_c.detail or "")
    assert "ep-test-pooler" not in (res_c.detail or "")

    s_fast = Settings(
        _env_file=None,
        database_required=True,
        database_url=POOLED_URL,
        database_health_timeout_seconds=0.02,
    )
    res_d = await check_database_health(s_fast, _mock_engine_with_outcome(delay=0.25))
    assert res_d.status == "unavailable"
    assert res_d.detail == "Database readiness check timed out."


def test_readiness_distinguishes_optional_degraded_vs_required_503_and_live_stays_200(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    failing_engine = _mock_engine_with_outcome(
        error=OperationalError("SELECT 1", {}, Exception("refused"))
    )
    monkeypatch.setattr("app.main.build_async_engine", lambda *_a, **_kw: failing_engine)

    app_opt = create_app(
        settings=Settings(_env_file=None, database_required=False, database_url=POOLED_URL)
    )
    with TestClient(app_opt) as c_opt:
        assert c_opt.get("/api/v1/health/live").status_code == 200
        r_opt = c_opt.get("/api/v1/health/ready")
        assert r_opt.status_code == 200
        assert r_opt.json()["data"]["status"] == "ready"
        assert r_opt.json()["data"]["dependencies"]["database"]["status"] == "unavailable"
        assert r_opt.json()["data"]["dependencies"]["database"]["required"] is False

    app_req = create_app(
        settings=Settings(_env_file=None, database_required=True, database_url=POOLED_URL)
    )
    with TestClient(app_req) as c_req:
        assert c_req.get("/api/v1/health/live").status_code == 200
        r_req = c_req.get("/api/v1/health/ready", headers={"X-Request-ID": "req-503-check"})
        assert r_req.status_code == 503
        assert r_req.headers["X-Request-ID"] == "req-503-check"
        body = r_req.json()
        assert body["data"]["status"] == "not_ready"
        assert body["error"]["code"] == "SERVICE_NOT_READY"
        assert "ep-test-pooler" not in r_req.text


# ---------------------------------------------------------------------------
# Alembic offline & structural verification tests
# ---------------------------------------------------------------------------


def _get_expected_alembic_head() -> str:
    """Derive the single current Alembic revision head from repository migration metadata."""
    cfg = Config(str(ALEMBIC_INI_PATH))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    script = ScriptDirectory.from_config(cfg)
    heads = script.get_heads()
    assert len(heads) == 1, f"Expected exactly one Alembic head, found: {heads}"
    return heads[0]


def test_alembic_configuration_has_no_secrets_and_single_head(
    capsys: pytest.CaptureFixture[str],
) -> None:
    parser = configparser.ConfigParser()
    parser.read(ALEMBIC_INI_PATH, encoding="utf-8")
    assert parser.get("alembic", "sqlalchemy.url", fallback="") == ""

    expected_head = _get_expected_alembic_head()

    offline_cfg = Config(str(ALEMBIC_INI_PATH))
    offline_cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    command.upgrade(offline_cfg, "head", sql=True)
    rendered_sql = capsys.readouterr().out
    assert "CREATE TABLE alembic_version" in rendered_sql
    # Intentional historical migration assertions
    assert "20261225_0001" in rendered_sql
    assert "20261226_0002" in rendered_sql
    assert expected_head in rendered_sql
    assert "CREATE TABLE users" in rendered_sql
    assert "CREATE TABLE auth_sessions" in rendered_sql
    assert "CREATE TABLE refresh_tokens" in rendered_sql


def test_alembic_online_requires_direct_url_and_never_falls_back_to_pooled() -> None:
    settings_pooled_only = Settings(
        _env_file=None, database_url=POOLED_URL, database_url_direct=None
    )
    assert resolve_migration_url(settings_pooled_only, use_test_db=False) is None

    settings_direct = Settings(
        _env_file=None, database_url=POOLED_URL, database_url_direct=DIRECT_URL
    )
    resolved_direct = resolve_migration_url(settings_direct, use_test_db=False)
    assert resolved_direct == settings_direct.get_direct_database_url()
    assert resolved_direct is not None
    assert resolved_direct.startswith("postgresql+psycopg://")
    assert "-pooler" not in resolved_direct

    settings_test = Settings(
        _env_file=None,
        test_database_url=POOLED_URL,
        test_database_url_direct=None,
    )
    assert resolve_migration_url(settings_test, use_test_db=True) is None


# ---------------------------------------------------------------------------
# Live PostgreSQL & migration verification tests (isolated safeguards)
# ---------------------------------------------------------------------------


_PERSISTENT_DB_ENV_KEYS = (
    "DATABASE_URL",
    "DATABASE_URL_DIRECT",
    "TEST_DATABASE_URL",
    "TEST_DATABASE_URL_DIRECT",
)

_LOOPBACK_HOSTS = {"localhost", "127.0.0.1", "::1"}


def _canonical_db_target(raw_url: str) -> tuple[str, int, str]:
    """Normalize equivalent PostgreSQL connection targets (host aliases, default port, scheme)."""
    from sqlalchemy.engine import make_url

    parsed = make_url(raw_url)
    host = (parsed.host or "").lower().rstrip(".")
    canonical_host = "__loopback__" if host in _LOOPBACK_HOSTS else host
    port = parsed.port or 5432
    database = (parsed.database or "").strip().lstrip("/")
    return (canonical_host, port, database)


def _validate_disposable_migration_target(
    raw_url: str,
    settings: Settings,
    *,
    env: dict[str, str] | None = None,
) -> str:
    """Fail closed unless `raw_url` is independently proven to be a disposable non-Neon target."""
    from sqlalchemy.engine import make_url

    from app.core.config import extract_neon_identity, normalize_database_url

    normalized = normalize_database_url(raw_url, field_label="DISPOSABLE_MIGRATION_DATABASE_URL")
    parsed = make_url(normalized)
    host = (parsed.host or "").lower().rstrip(".")

    is_neon, _, _, _ = extract_neon_identity(normalized)
    if is_neon or host.endswith(".neon.tech"):
        pytest.fail(
            "Refusing destructive migration test against Neon endpoint; "
            "use an isolated local or CI ephemeral PostgreSQL container."
        )

    allowed_ephemeral_hosts = _LOOPBACK_HOSTS | {"postgres", "db"}
    if host not in allowed_ephemeral_hosts:
        pytest.fail(
            f"Refusing destructive migration test against unverified host {host!r}; "
            "only isolated local/CI PostgreSQL hosts are permitted."
        )

    target_identity = _canonical_db_target(normalized)
    source_env = env if env is not None else os.environ

    persistent_candidates: list[tuple[str, str | None]] = [
        ("settings.DATABASE_URL", settings.get_database_url()),
        ("settings.DATABASE_URL_DIRECT", settings.get_direct_database_url()),
        ("settings.TEST_DATABASE_URL", settings.get_test_database_url()),
        ("settings.TEST_DATABASE_URL_DIRECT", settings.get_test_direct_database_url()),
    ]
    for env_key in _PERSISTENT_DB_ENV_KEYS:
        raw_env_val = source_env.get(env_key, "").strip()
        if raw_env_val:
            persistent_candidates.append((f"env.{env_key}", raw_env_val))

    for source_label, candidate in persistent_candidates:
        if not candidate:
            continue
        if _canonical_db_target(candidate) == target_identity:
            pytest.fail(
                "DISPOSABLE_MIGRATION_DATABASE_URL must not match any persistent app/test URL "
                f"(collided with {source_label})."
            )
    return normalized


def test_destructive_migration_guard_rejects_neon_and_persistent_urls(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    s = Settings(_env_file=None, database_url=POOLED_URL, database_url_direct=DIRECT_URL)
    with pytest.raises(pytest.fail.Exception, match="Neon endpoint"):
        _validate_disposable_migration_target(DIRECT_URL, s)

    local_app_url = "postgresql://postgres:postgres@localhost:5432/quriosity_dev"
    s_local = Settings(_env_file=None, database_url=local_app_url)
    with pytest.raises(pytest.fail.Exception, match="must not match"):
        _validate_disposable_migration_target(local_app_url, s_local)

    # Equivalent loopback aliases, explicit vs default port, and scheme variations must collide.
    for equiv_url in (
        "postgresql://other:pass@127.0.0.1/quriosity_dev",
        "postgresql+psycopg://other:pass@127.0.0.1:5432/quriosity_dev",
        "postgresql+asyncpg://other:pass@[::1]:5432/quriosity_dev",
        "postgres://other:pass@LOCALHOST./quriosity_dev",
    ):
        with pytest.raises(pytest.fail.Exception, match="must not match"):
            _validate_disposable_migration_target(equiv_url, s_local)

    # Environment-provided persistent URLs must remain visible even when absent from Settings.
    empty_settings = Settings(_env_file=None)
    env_url = "postgresql://app:pass@127.0.0.1:5432/quriosity_persist_env"
    monkeypatch.setenv("TEST_DATABASE_URL_DIRECT", env_url)
    with pytest.raises(pytest.fail.Exception, match="env.TEST_DATABASE_URL_DIRECT"):
        _validate_disposable_migration_target(
            "postgresql://mig:pass@localhost/quriosity_persist_env",
            empty_settings,
        )

    # Distinct database name on isolated local host passes.
    safe_url = "postgresql://ci:ci@localhost:5432/quriosity_mig_disposable_unit"
    assert _validate_disposable_migration_target(safe_url, empty_settings).startswith(
        "postgresql+psycopg://"
    )


def test_isolate_unit_env_preserves_persistent_vars_for_destructive_migration_marker() -> None:
    from tests.conftest import should_preserve_db_env

    def make_request(markers: set[str]) -> MagicMock:
        req = MagicMock(spec=pytest.FixtureRequest)
        req.node.get_closest_marker = lambda name: object() if name in markers else None
        return req

    assert should_preserve_db_env(make_request({"destructive_migration"})) is True
    assert should_preserve_db_env(make_request({"curriculum_lifecycle"})) is True
    assert should_preserve_db_env(make_request({"db_integration"})) is True
    assert should_preserve_db_env(make_request(set())) is False


@pytest.mark.db_integration
@pytest.mark.asyncio
async def test_live_test_database_pooled_direct_and_schema_non_destructive() -> None:
    """Verify live Neon endpoints, query timeout, and existing schema WITHOUT dropping tables."""
    settings = Settings()
    test_pooled = settings.get_test_database_url() or os.getenv("TEST_DATABASE_URL")
    test_direct = settings.get_test_direct_database_url() or os.getenv("TEST_DATABASE_URL_DIRECT")
    if not test_pooled or not test_direct:
        pytest.skip("TEST_DATABASE_URL / TEST_DATABASE_URL_DIRECT not configured.")

    pooled_engine = build_async_engine(
        test_pooled, pooled=True, connect_timeout_seconds=10.0, command_timeout_seconds=5.0
    )
    direct_engine = build_async_engine(
        test_direct, pooled=False, connect_timeout_seconds=10.0, command_timeout_seconds=10.0
    )
    timeout_engine = build_async_engine(
        test_pooled, pooled=True, connect_timeout_seconds=10.0, command_timeout_seconds=0.15
    )
    try:
        async with pooled_engine.connect() as conn:
            assert (await conn.execute(text("SELECT 1"))).scalar_one() == 1
        async with direct_engine.connect() as conn:
            assert (await conn.execute(text("SELECT 1"))).scalar_one() == 1

        factory = create_session_factory(pooled_engine)

        async def run_select(val: int) -> int:
            async with factory() as s:
                res = (await s.execute(text("SELECT :v"), {"v": val})).scalar_one()
                await s.rollback()
                return int(res)

        r1, r2 = await asyncio.gather(run_select(7), run_select(11))
        assert (r1, r2) == (7, 11)

        # Verify bounded transaction statement timeout cancels slow SQL and recovers cleanly.
        tfactory = create_session_factory(timeout_engine)
        async with tfactory() as slow_session:
            with pytest.raises(DBAPIError):
                await slow_session.execute(text("SELECT pg_sleep(1.5)"))
            await slow_session.rollback()
        async with tfactory() as recovered_session:
            assert (await recovered_session.execute(text("SELECT 42"))).scalar_one() == 42

        # Non-destructive schema, revision, constraint & index inspection.
        async with direct_engine.connect() as conn:
            rev = (await conn.execute(text("SELECT version_num FROM alembic_version"))).scalar_one()
            assert rev == _get_expected_alembic_head()
            tables = set(
                (
                    await conn.execute(
                        text(
                            "SELECT tablename FROM pg_tables "
                            "WHERE schemaname = 'public' "
                            "AND tablename IN ('users', 'auth_sessions', 'refresh_tokens')"
                        )
                    )
                )
                .scalars()
                .all()
            )
            assert tables == {"users", "auth_sessions", "refresh_tokens"}
            indexes = set(
                (
                    await conn.execute(
                        text(
                            "SELECT indexname FROM pg_indexes "
                            "WHERE schemaname = 'public' "
                            "AND tablename IN ('users', 'auth_sessions', 'refresh_tokens')"
                        )
                    )
                )
                .scalars()
                .all()
            )
            assert "uq_users_email_normalized" in indexes
            assert "uq_refresh_tokens_token_hash" in indexes
    finally:
        await pooled_engine.dispose()
        await direct_engine.dispose()
        await timeout_engine.dispose()


@pytest.mark.destructive_migration
@pytest.mark.asyncio
async def test_disposable_ephemeral_migration_roundtrip(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Run upgrade -> repeat -> downgrade base -> upgrade head on disposable DB ONLY."""
    if os.getenv("QURIOSITY_ALLOW_DESTRUCTIVE_MIGRATION_TESTS", "").lower() != "true":
        pytest.skip(
            "Destructive round-trip requires QURIOSITY_ALLOW_DESTRUCTIVE_MIGRATION_TESTS=true."
        )

    raw_disposable = os.getenv("DISPOSABLE_MIGRATION_DATABASE_URL", "").strip()
    if not raw_disposable:
        pytest.skip("DISPOSABLE_MIGRATION_DATABASE_URL not configured.")

    settings = Settings()
    disposable_url = _validate_disposable_migration_target(raw_disposable, settings)

    monkeypatch.setenv("ALEMBIC_USE_DISPOSABLE_DB", "1")
    monkeypatch.setenv("DISPOSABLE_MIGRATION_DATABASE_URL", disposable_url)

    cfg = Config(str(ALEMBIC_INI_PATH))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))

    def _run_roundtrip() -> None:
        command.upgrade(cfg, "head")
        command.upgrade(cfg, "head")
        command.downgrade(cfg, "base")
        command.upgrade(cfg, "head")

    await asyncio.to_thread(_run_roundtrip)

    verify_engine = build_async_engine(disposable_url, pooled=False, connect_timeout_seconds=10.0)
    try:
        async with verify_engine.connect() as conn:
            rev = (await conn.execute(text("SELECT version_num FROM alembic_version"))).scalar_one()
            assert rev == _get_expected_alembic_head()
            tables = set(
                (
                    await conn.execute(
                        text(
                            "SELECT tablename FROM pg_tables "
                            "WHERE schemaname = 'public' "
                            "AND tablename IN ('users', 'auth_sessions', 'refresh_tokens')"
                        )
                    )
                )
                .scalars()
                .all()
            )
            assert tables == {"users", "auth_sessions", "refresh_tokens"}
            constraints = set(
                (
                    await conn.execute(
                        text(
                            "SELECT conname FROM pg_constraint "
                            "WHERE conname IN ("
                            "'uq_users_email_normalized', "
                            "'uq_refresh_tokens_token_hash', "
                            "'fk_refresh_tokens_replaced_by_id_refresh_tokens'"
                            ")"
                        )
                    )
                )
                .scalars()
                .all()
            )
            assert "fk_refresh_tokens_replaced_by_id_refresh_tokens" in constraints
    finally:
        await verify_engine.dispose()
