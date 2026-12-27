"""Tests for liveness and readiness probes."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.schemas.health import DependencyCheck


def test_liveness_returns_200_and_contract(client: TestClient) -> None:
    response = client.get("/api/v1/health/live")

    assert response.status_code == 200
    body = response.json()
    assert body["data"] == {"status": "alive", "service": "quriosity-api"}
    assert body["error"] is None
    assert isinstance(body["meta"]["request_id"], str)
    assert body["meta"]["request_id"]
    assert isinstance(body["meta"]["timestamp"], str)
    assert response.headers["X-Request-ID"] == body["meta"]["request_id"]


def test_readiness_reports_database_not_configured_in_optional_mode(client: TestClient) -> None:
    response = client.get("/api/v1/health/ready")

    assert response.status_code == 200
    body = response.json()
    assert body["error"] is None
    assert body["data"]["status"] == "ready"
    assert body["data"]["service"] == "quriosity-api"
    assert body["data"]["environment"] == "test"
    db_check = body["data"]["dependencies"]["database"]
    assert db_check["status"] == "not_configured"
    assert db_check["required"] is False


def test_readiness_returns_503_when_required_database_missing() -> None:
    settings = Settings(
        _env_file=None,
        app_env="test",
        database_required=True,
        database_url=None,
    )
    app = create_app(settings=settings)
    with TestClient(app) as test_client:
        response = test_client.get("/api/v1/health/ready")

    assert response.status_code == 503
    body = response.json()
    assert body["data"]["status"] == "not_ready"
    assert body["data"]["dependencies"]["database"]["status"] == "unavailable"
    assert body["data"]["dependencies"]["database"]["required"] is True
    assert body["error"]["code"] == "SERVICE_NOT_READY"


def test_readiness_returns_503_when_required_dependency_check_fails() -> None:
    settings = Settings(_env_file=None, app_env="test", database_required=False)

    def failing_dep() -> DependencyCheck:
        return DependencyCheck(
            status="unavailable",
            required=True,
            detail="Dependency unreachable.",
        )

    app = create_app(settings=settings, readiness_checks={"cache": failing_dep})
    with TestClient(app) as test_client:
        response = test_client.get("/api/v1/health/ready")

    assert response.status_code == 503
    body = response.json()
    assert body["data"]["status"] == "not_ready"
    assert body["data"]["dependencies"]["cache"]["status"] == "unavailable"
    assert body["error"]["code"] == "SERVICE_NOT_READY"


def test_health_responses_do_not_expose_sensitive_configuration(monkeypatch) -> None:
    secret_url = "postgresql://realuser:supersecret@db.internal/quriosity"
    secret_direct = "postgresql://admin:directsecret@db.internal/quriosity"
    settings = Settings(
        _env_file=None,
        app_env="test",
        database_required=True,
        database_url=secret_url,
        database_url_direct=secret_direct,
        database_connect_timeout_seconds=1.0,
        database_health_timeout_seconds=0.1,
    )
    app = create_app(settings=settings)
    with TestClient(app) as test_client:
        live_text = test_client.get("/api/v1/health/live").text
        ready_text = test_client.get("/api/v1/health/ready").text

    for payload in (live_text, ready_text):
        assert "supersecret" not in payload
        assert "directsecret" not in payload
        assert "realuser" not in payload
        assert "db.internal" not in payload
        assert "database_url" not in payload.lower()
