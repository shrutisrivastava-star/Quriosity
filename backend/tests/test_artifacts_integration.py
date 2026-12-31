"""Live Neon PostgreSQL integration tests for saved_artifacts CRUD, ownership, and concurrency."""

from __future__ import annotations

import asyncio
import json
import os
import uuid
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete

from app.core.config import Settings
from app.db.engine import build_async_engine
from app.db.models import User
from app.db.session import create_session_factory
from app.main import create_app

REPO_ROOT = Path(__file__).resolve().parents[2]
BELL_PATH = REPO_ROOT / "shared" / "circuit-ir" / "fixtures" / "valid" / "bell-state.json"
GHZ_PATH = REPO_ROOT / "shared" / "circuit-ir" / "fixtures" / "valid" / "ghz-state.json"
BAD_PATH = REPO_ROOT / "shared" / "circuit-ir" / "fixtures" / "invalid" / "duplicate-operands.json"


def _get_test_urls() -> tuple[str, str]:
    settings = Settings()
    pooled = settings.get_test_database_url() or os.getenv("TEST_DATABASE_URL")
    direct = settings.get_test_direct_database_url() or os.getenv("TEST_DATABASE_URL_DIRECT")
    if not pooled or not direct:
        pytest.skip("TEST_DATABASE_URL / TEST_DATABASE_URL_DIRECT not configured.")
    return pooled, direct


@pytest.mark.db_integration
@pytest.mark.asyncio
async def test_saved_artifacts_crud_isolation_optimistic_lock_and_revoked_session() -> None:
    pooled_url, direct_url = _get_test_urls()
    run_id = uuid.uuid4().hex[:10]
    user_a_email = f"p2-art-a-{run_id}@example.com"
    user_b_email = f"p2-art-b-{run_id}@example.com"
    password = "QuantumStudioPassword2026!"

    test_settings = Settings(
        _env_file=None,
        app_env="test",
        database_required=True,
        database_url=pooled_url,
        database_url_direct=direct_url,
        jwt_secret_key="c" * 64,
        cookie_secure=False,
    )
    app = create_app(settings=test_settings)
    direct_engine = build_async_engine(direct_url, pooled=False, connect_timeout_seconds=10.0)
    direct_factory = create_session_factory(direct_engine)
    created_user_ids: list[uuid.UUID] = []

    bell = json.loads(BELL_PATH.read_text(encoding="utf-8"))
    ghz = json.loads(GHZ_PATH.read_text(encoding="utf-8"))
    bad = json.loads(BAD_PATH.read_text(encoding="utf-8"))

    headers_origin = {
        "Origin": "http://localhost:5173",
        "X-Requested-With": "XMLHttpRequest",
    }

    try:
        async with app.router.lifespan_context(app):
            transport = ASGITransport(app=app)
            async with AsyncClient(transport=transport, base_url="http://testserver") as client:
                reg_a = await client.post(
                    "/api/v1/auth/register",
                    json={
                        "email": user_a_email,
                        "display_name": "Studio User A",
                        "password": password,
                    },
                    headers=headers_origin,
                )
                assert reg_a.status_code == 201
                token_a = reg_a.json()["data"]["access_token"]
                uid_a = uuid.UUID(reg_a.json()["data"]["user"]["id"])
                created_user_ids.append(uid_a)
                auth_a = {"Authorization": f"Bearer {token_a}"}

                reg_b = await client.post(
                    "/api/v1/auth/register",
                    json={
                        "email": user_b_email,
                        "display_name": "Studio User B",
                        "password": password,
                    },
                    headers=headers_origin,
                )
                assert reg_b.status_code == 201
                token_b = reg_b.json()["data"]["access_token"]
                uid_b = uuid.UUID(reg_b.json()["data"]["user"]["id"])
                created_user_ids.append(uid_b)
                auth_b = {"Authorization": f"Bearer {token_b}"}

                # 1. Invalid IR & non-circuit kind rejected before DB write.
                r_bad = await client.post(
                    "/api/v1/me/artifacts",
                    json={"kind": "circuit", "circuit": bad},
                    headers=auth_a,
                )
                assert r_bad.status_code == 422
                assert r_bad.json()["error"]["code"] == "CIRCUIT_VALIDATION_FAILED"

                r_kind = await client.post(
                    "/api/v1/me/artifacts",
                    json={"kind": "code", "name": "Missing Code Payload", "circuit": bell},
                    headers=auth_a,
                )
                assert r_kind.status_code == 422
                assert r_kind.json()["error"]["code"] == "CODE_EXPERIMENT_INVALID"

                # 2. User A saves two circuits -> revision=1, no-store cache control.
                r_c1 = await client.post(
                    "/api/v1/me/artifacts",
                    json={"kind": "circuit", "name": "Bell Lab Draft", "circuit": bell},
                    headers=auth_a,
                )
                assert r_c1.status_code == 201
                assert r_c1.headers["cache-control"] == "no-store"
                art1 = r_c1.json()["data"]
                art1_id = art1["id"]
                assert art1["name"] == "Bell Lab Draft"
                assert art1["payload"]["name"] == "Bell Lab Draft"
                assert art1["revision"] == 1
                assert art1["summary"]["gate_count"] == 2
                assert art1["summary"]["measurement_count"] == 2

                r_c2 = await client.post(
                    "/api/v1/me/artifacts",
                    json={"kind": "circuit", "circuit": ghz},
                    headers=auth_a,
                )
                assert r_c2.status_code == 201
                art2_id = r_c2.json()["data"]["id"]

                # 3. Listing, filtering, and pagination.
                r_list = await client.get(
                    "/api/v1/me/artifacts",
                    params={"kind": "circuit", "limit": 1, "offset": 0},
                    headers=auth_a,
                )
                assert r_list.status_code == 200
                assert r_list.headers["cache-control"] == "no-store"
                assert r_list.json()["data"]["total"] == 2
                assert len(r_list.json()["data"]["items"]) == 1

                r_search = await client.get(
                    "/api/v1/me/artifacts",
                    params={"q": "GHZ"},
                    headers=auth_a,
                )
                assert r_search.status_code == 200
                assert [it["id"] for it in r_search.json()["data"]["items"]] == [art2_id]

                # 4. Reopen preserves semantic IR, and malformed ID returns uniform 404.
                r_get = await client.get(f"/api/v1/artifacts/{art1_id}", headers=auth_a)
                assert r_get.status_code == 200
                assert r_get.json()["data"]["payload"]["operations"] == bell["operations"]

                r_bad_id = await client.get("/api/v1/artifacts/not-a-uuid", headers=auth_a)
                assert r_bad_id.status_code == 404
                assert r_bad_id.json()["error"]["code"] == "ARTIFACT_NOT_FOUND"

                # 5. Rename synchronizes artifact.name & payload.name atomically (rev 1 -> 2).
                r_rename = await client.patch(
                    f"/api/v1/artifacts/{art1_id}",
                    json={"expected_revision": 1, "name": "Bell State Final"},
                    headers=auth_a,
                )
                assert r_rename.status_code == 200
                assert r_rename.json()["data"]["revision"] == 2
                assert r_rename.json()["data"]["name"] == "Bell State Final"
                assert r_rename.json()["data"]["payload"]["name"] == "Bell State Final"

                # 6. Stale revision update fails cleanly with 409 conflict.
                r_stale = await client.patch(
                    f"/api/v1/artifacts/{art1_id}",
                    json={"expected_revision": 1, "name": "Stale Overwrite"},
                    headers=auth_a,
                )
                assert r_stale.status_code == 409
                assert r_stale.json()["error"]["code"] == "ARTIFACT_REVISION_CONFLICT"
                assert r_stale.json()["error"]["details"][0]["current_revision"] == 2

                # 7. Concurrent PATCH racing on expected_revision=2 -> 1 wins (rev 3), 1 gets 409.
                upd_circuit_a = dict(bell)
                upd_circuit_a["name"] = "Concurrent Edit One"
                upd_circuit_b = dict(bell)
                upd_circuit_b["name"] = "Concurrent Edit Two"
                race_1, race_2 = await asyncio.gather(
                    client.patch(
                        f"/api/v1/artifacts/{art1_id}",
                        json={"expected_revision": 2, "circuit": upd_circuit_a},
                        headers=auth_a,
                    ),
                    client.patch(
                        f"/api/v1/artifacts/{art1_id}",
                        json={"expected_revision": 2, "circuit": upd_circuit_b},
                        headers=auth_a,
                    ),
                )
                statuses = sorted([race_1.status_code, race_2.status_code])
                assert statuses == [200, 409]

                # 8. Two-user isolation: User B gets empty list and 404 without name/existence leak.
                r_list_b = await client.get("/api/v1/me/artifacts", headers=auth_b)
                assert r_list_b.status_code == 200
                assert r_list_b.json()["data"]["total"] == 0

                for method, body in (
                    ("GET", None),
                    ("PATCH", {"expected_revision": 1, "name": "Hijacked"}),
                    ("DELETE", None),
                ):
                    r_cross = await client.request(
                        method, f"/api/v1/artifacts/{art1_id}", json=body, headers=auth_b
                    )
                    assert r_cross.status_code == 404
                    assert "Bell" not in r_cross.text
                    assert "Concurrent" not in r_cross.text

                # 9. Delete and confirm removal.
                r_del = await client.delete(f"/api/v1/artifacts/{art1_id}", headers=auth_a)
                assert r_del.status_code == 200
                assert r_del.json()["data"]["deleted"] is True
                assert (
                    await client.get(f"/api/v1/artifacts/{art1_id}", headers=auth_a)
                ).status_code == 404

                # 10. Session revocation via logout immediately invalidates artifact access.
                # Extract User A's refresh cookie from registration by re-logging in User A.
                r_login = await client.post(
                    "/api/v1/auth/login",
                    json={"email": user_a_email, "password": password},
                    headers=headers_origin,
                )
                assert r_login.status_code == 200
                tok_a2 = r_login.json()["data"]["access_token"]
                r_logout = await client.post(
                    "/api/v1/auth/logout",
                    headers=headers_origin,
                )
                assert r_logout.status_code == 200
                r_revoked = await client.get(
                    "/api/v1/me/artifacts",
                    headers={"Authorization": f"Bearer {tok_a2}"},
                )
                assert r_revoked.status_code == 401
    finally:
        async with direct_factory() as s:
            if created_user_ids:
                await s.execute(delete(User).where(User.id.in_(created_user_ids)))
                await s.commit()
        await direct_engine.dispose()
