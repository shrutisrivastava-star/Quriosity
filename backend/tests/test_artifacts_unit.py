"""Offline unit tests for saved_artifacts authorization boundaries and request validation."""

from __future__ import annotations

from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


def test_saved_artifact_endpoints_require_authentication() -> None:
    app = create_app(settings=Settings(_env_file=None, database_required=False, database_url=None))
    sample_id = str(uuid4())
    with TestClient(app) as client:
        for method, path, body in (
            ("GET", "/api/v1/me/artifacts", None),
            ("POST", "/api/v1/me/artifacts", {"kind": "circuit", "circuit": {}}),
            ("GET", f"/api/v1/artifacts/{sample_id}", None),
            ("PATCH", f"/api/v1/artifacts/{sample_id}", {"expected_revision": 1, "name": "New"}),
            ("DELETE", f"/api/v1/artifacts/{sample_id}", None),
        ):
            resp = client.request(method, path, json=body)
            assert resp.status_code == 401
            assert resp.json()["error"]["code"] == "AUTH_TOKEN_MISSING"
