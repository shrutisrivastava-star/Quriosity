"""Tests for settings, Neon URL normalization, role validation, and API error handling."""

from __future__ import annotations

import secrets
from pathlib import Path

import pytest
from fastapi import APIRouter, Query
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy.engine import make_url

from app.core.config import CANONICAL_ENV_FILE, Settings, redact_database_url
from app.core.errors import AppError
from app.main import create_app


def test_local_settings_work_without_database_credentials(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_REQUIRED", raising=False)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("DATABASE_URL_DIRECT", raising=False)
    monkeypatch.delenv("TEST_DATABASE_URL", raising=False)
    monkeypatch.delenv("TEST_DATABASE_URL_DIRECT", raising=False)

    settings = Settings(_env_file=None)

    assert settings.app_env == "development"
    assert settings.database_required is False
    assert settings.database_url is None
    assert settings.database_url_direct is None
    assert settings.get_database_url() is None
    assert settings.get_direct_database_url() is None


def test_settings_isolation_under_explicit_database_required_modes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("DATABASE_REQUIRED", "true")
    req_settings = Settings(_env_file=None)
    assert req_settings.database_required is True
    assert req_settings.get_database_url() is None

    monkeypatch.setenv("DATABASE_REQUIRED", "false")
    opt_settings = Settings(_env_file=None)
    assert opt_settings.database_required is False


def test_canonical_env_file_loading_and_env_precedence(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert CANONICAL_ENV_FILE.name == ".env"
    assert CANONICAL_ENV_FILE.parent.name == "backend"

    env_file = tmp_path / ".env"
    env_file.write_text(
        "DATABASE_URL=postgresql://fileuser:filepass@ep-file-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require\n"
        "DATABASE_REQUIRED=false\n",
        encoding="utf-8",
    )

    monkeypatch.chdir(tmp_path.parent)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("DATABASE_REQUIRED", "true")

    loaded = Settings(_env_file=env_file)
    assert loaded.database_required is True
    assert loaded.get_database_url() is not None
    assert loaded.get_database_url().startswith("postgresql+psycopg://fileuser:")  # type: ignore[union-attr]

    monkeypatch.setenv(
        "DATABASE_URL",
        "postgresql://envuser:envpass@ep-env-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require",
    )
    overridden = Settings(_env_file=env_file)
    assert "envuser" in (overridden.get_database_url() or "")


def test_neon_url_normalization_preserves_encoded_credentials_and_query_params() -> None:
    secret_pw = "s3cr3t%40p%2Fass%3A99%25ok"
    raw_pooler = (
        f"postgresql://appuser:{secret_pw}@ep-alpha-pooler.us-east-2.aws.neon.tech/"
        "neondb?sslmode=require&channel_binding=require&application_name=quriosity"
    )
    raw_direct = (
        f"postgresql+psycopg://appuser:{secret_pw}@ep-alpha.us-east-2.aws.neon.tech/"
        "neondb?sslmode=require&channel_binding=require"
    )

    settings = Settings(_env_file=None, database_url=raw_pooler, database_url_direct=raw_direct)
    norm_pooler = settings.get_database_url() or ""
    norm_direct = settings.get_direct_database_url() or ""

    assert norm_pooler.startswith("postgresql+psycopg://")
    assert norm_direct.startswith("postgresql+psycopg://")
    parsed_pooler = make_url(norm_pooler)
    assert parsed_pooler.password == "s3cr3t@p/ass:99%ok"
    assert parsed_pooler.query.get("sslmode") == "require"
    assert parsed_pooler.query.get("channel_binding") == "require"
    assert parsed_pooler.query.get("application_name") == "quriosity"
    assert "s3cr3t" not in repr(settings)
    assert "s3cr3t" not in redact_database_url(norm_pooler)


def test_neon_role_validation_and_branch_isolation() -> None:
    pooled = "postgresql://u:p@ep-dev-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require"
    direct = "postgresql://u:p@ep-dev.us-east-2.aws.neon.tech/neondb?sslmode=require"

    # Reject direct endpoint as runtime DATABASE_URL
    with pytest.raises(ValidationError, match="-pooler"):
        Settings(_env_file=None, database_url=direct)

    # Reject pooler endpoint as migration DATABASE_URL_DIRECT
    with pytest.raises(ValidationError, match="direct endpoint"):
        Settings(_env_file=None, database_url=pooled, database_url_direct=pooled)

    # Reject mismatched compute branch or DB name
    other_direct = "postgresql://u:p@ep-other.us-east-2.aws.neon.tech/neondb?sslmode=require"
    with pytest.raises(ValidationError, match="same Neon compute branch"):
        Settings(_env_file=None, database_url=pooled, database_url_direct=other_direct)

    # Reject dev and test pointing to the same Neon branch/db
    with pytest.raises(ValidationError, match="isolated branches"):
        Settings(
            _env_file=None,
            database_url=pooled,
            database_url_direct=direct,
            test_database_url=pooled,
            test_database_url_direct=direct,
        )

    # Local non-Neon URLs remain supported without -pooler
    local = Settings(
        _env_file=None,
        database_url="postgresql://postgres:localpw@localhost:5432/quriosity",
        database_url_direct="postgresql://postgres:localpw@localhost:5432/quriosity",
    )
    assert local.get_database_url() is not None


def test_database_url_validation_rejects_bad_inputs_safely() -> None:
    secret_pw = "SuperHiddenPass99!"
    empty_settings = Settings(_env_file=None, database_url="   ", database_url_direct="")
    assert empty_settings.get_database_url() is None
    assert empty_settings.get_direct_database_url() is None

    for bad_field, bad_url in [
        ("database_url", "sqlite+aiosqlite:///./local.db"),
        ("database_url", f"https://user:{secret_pw}@host/db"),
        ("database_url", f"postgresql://user:{secret_pw}@localhost/"),
        (
            "database_url",
            "postgresql://user:password@ep-example-pooler.region.aws.neon.tech/neondb?sslmode=require",
        ),
        (
            "database_url_direct",
            "postgresql://user:password@ep-example.region.aws.neon.tech/neondb?sslmode=require",
        ),
    ]:
        with pytest.raises(ValidationError) as exc_info:
            Settings(_env_file=None, **{bad_field: bad_url})
        err_text = str(exc_info.value)
        assert secret_pw not in err_text
        assert "ep-example" not in err_text


def test_production_safeguards_reject_insecure_cookie_wildcard_cors_and_bad_jwt_secret() -> None:
    valid_key = secrets.token_hex(32)

    prod_ok = Settings(
        _env_file=None,
        app_env="production",
        cors_origins=["https://app.quriosity.com"],
        jwt_secret_key=valid_key,
        cookie_secure=True,
    )
    assert prod_ok.effective_cookie_secure is True
    assert prod_ok.get_jwt_secret_key() == valid_key

    with pytest.raises(ValidationError, match="COOKIE_SECURE"):
        Settings(
            _env_file=None,
            app_env="production",
            jwt_secret_key=valid_key,
            cookie_secure=False,
        )

    for bad_secret in ("", "short-key", "z" * 64, "0" * 64, "change-me"):
        with pytest.raises(ValidationError):
            Settings(
                _env_file=None,
                app_env="production",
                jwt_secret_key=bad_secret,
                cookie_secure=True,
            )

    with pytest.raises(ValidationError, match="Wildcard"):
        Settings(_env_file=None, cors_origins=["*"])

    with pytest.raises(ValidationError, match="DEV_ACCESS_TOKEN_TTL_SECONDS is forbidden"):
        Settings(
            _env_file=None,
            app_env="production",
            jwt_secret_key=secrets.token_hex(32),
            cookie_secure=True,
            dev_access_token_ttl_seconds=5,
        )

    dev_ttl = Settings(_env_file=None, app_env="test", dev_access_token_ttl_seconds=6)
    assert dev_ttl.dev_access_token_ttl_seconds == 6


def test_cors_origins_parses_comma_separated_and_json() -> None:
    csv_settings = Settings(
        _env_file=None,
        cors_origins="http://localhost:5173, http://127.0.0.1:5173",
    )
    json_settings = Settings(
        _env_file=None,
        cors_origins='["http://localhost:5173"]',
    )

    assert csv_settings.cors_origins == ["http://localhost:5173", "http://127.0.0.1:5173"]
    assert json_settings.cors_origins == ["http://localhost:5173"]


def test_missing_api_route_returns_standard_error_envelope(client: TestClient) -> None:
    response = client.get("/api/v1/does-not-exist")

    assert response.status_code == 404
    body = response.json()
    assert body["data"] is None
    assert isinstance(body["meta"]["request_id"], str)
    assert body["error"]["code"] == "ROUTE_NOT_FOUND"
    assert "does-not-exist" in body["error"]["message"]


def test_validation_error_preserves_422_and_standard_envelope() -> None:
    app = create_app(settings=Settings(_env_file=None, app_env="test"))
    probe = APIRouter()

    @probe.get("/api/v1/_test/validate")
    async def validate_endpoint(count: int = Query(..., ge=1)) -> dict[str, int]:
        return {"count": count}

    app.include_router(probe)

    with TestClient(app) as test_client:
        response = test_client.get("/api/v1/_test/validate?count=abc")

    assert response.status_code == 422
    body = response.json()
    assert body["data"] is None
    assert body["error"]["code"] == "VALIDATION_ERROR"
    assert isinstance(body["error"]["details"], list)
    assert body["error"]["details"][0]["field"] == "query.count"


def test_app_error_and_unhandled_error_hide_internal_tracebacks() -> None:
    app = create_app(settings=Settings(_env_file=None, app_env="test"))
    probe = APIRouter()

    @probe.get("/api/v1/_test/app-error")
    async def raise_app_error() -> None:
        raise AppError(code="TEST_CONFLICT", message="Conflict detected.", status_code=409)

    @probe.get("/api/v1/_test/boom")
    async def raise_boom() -> None:
        raise RuntimeError("sensitive internal stack detail")

    app.include_router(probe)

    with TestClient(app, raise_server_exceptions=False) as test_client:
        app_err = test_client.get("/api/v1/_test/app-error")
        boom = test_client.get("/api/v1/_test/boom")

    assert app_err.status_code == 409
    assert app_err.json()["error"]["code"] == "TEST_CONFLICT"

    assert boom.status_code == 500
    boom_body = boom.json()
    assert boom_body["data"] is None
    assert boom_body["error"]["code"] == "INTERNAL_SERVER_ERROR"
    assert "sensitive internal" not in boom.text
    assert "Traceback" not in boom.text


def test_request_id_header_is_propagated(client: TestClient) -> None:
    response = client.get("/api/v1/health/live", headers={"X-Request-ID": "req-phase0a-001"})

    assert response.status_code == 200
    assert response.headers["X-Request-ID"] == "req-phase0a-001"
    assert response.json()["meta"]["request_id"] == "req-phase0a-001"
