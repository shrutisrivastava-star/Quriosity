"""Shared fixtures for backend tests."""

from __future__ import annotations

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.runtime import configure_windows_selector_event_loop
from app.main import create_app

configure_windows_selector_event_loop()


@pytest.fixture(autouse=True)
def isolate_unit_env(request: pytest.FixtureRequest, monkeypatch: pytest.MonkeyPatch) -> None:
    """Keep ordinary unit tests isolated from host/shell database environment variables."""
    if request.node.get_closest_marker("db_integration") is not None:
        return
    for key in (
        "APP_ENV",
        "DATABASE_REQUIRED",
        "DATABASE_URL",
        "DATABASE_URL_DIRECT",
        "TEST_DATABASE_URL",
        "TEST_DATABASE_URL_DIRECT",
        "JWT_SECRET_KEY",
        "COOKIE_SECURE",
    ):
        monkeypatch.delenv(key, raising=False)


@pytest.fixture
def test_settings() -> Settings:
    return Settings(
        _env_file=None,
        app_env="test",
        service_name="quriosity-api",
        database_required=False,
        database_url=None,
        database_url_direct=None,
    )


@pytest.fixture
def client(test_settings: Settings) -> Iterator[TestClient]:
    app = create_app(settings=test_settings)
    with TestClient(app) as test_client:
        yield test_client
