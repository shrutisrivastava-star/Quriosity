"""Shared fixtures for backend tests."""

from __future__ import annotations

import sys
from collections.abc import Iterator
from pathlib import Path

_REPO_ROOT = str(Path(__file__).resolve().parents[2])
if _REPO_ROOT not in sys.path:
    sys.path.insert(0, _REPO_ROOT)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import Settings  # noqa: E402
from app.core.runtime import configure_windows_selector_event_loop  # noqa: E402
from app.main import create_app  # noqa: E402

configure_windows_selector_event_loop()


PRESERVED_DB_MARKERS = ("db_integration", "destructive_migration", "curriculum_lifecycle")


def should_preserve_db_env(request: pytest.FixtureRequest) -> bool:
    """Return True when the test must keep host/env persistent DB URLs visible to safeguards."""
    return any(
        request.node.get_closest_marker(marker) is not None for marker in PRESERVED_DB_MARKERS
    )


@pytest.fixture(autouse=True)
def isolate_unit_env(request: pytest.FixtureRequest, monkeypatch: pytest.MonkeyPatch) -> None:
    """Keep ordinary unit tests isolated from host/shell database environment variables.

    Database integration and destructive migration tests keep all configured
    persistent database variables intact so safety guards can inspect and reject
    collisions against persistent application or testing databases.
    """
    if should_preserve_db_env(request):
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
