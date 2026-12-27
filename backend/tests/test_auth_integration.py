"""Real PostgreSQL Neon authentication, concurrency, and cookie integration tests."""

from __future__ import annotations

import asyncio
import os
import secrets
import uuid
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import delete, select, update

from app.core.config import Settings
from app.core.security import create_access_token, hash_refresh_token
from app.db.engine import build_async_engine
from app.db.models import AuthSession, RefreshToken, User
from app.db.session import create_session_factory
from app.main import create_app

DEV_ORIGIN = "http://localhost:5173"
CSRF_HEADERS = {
    "Origin": DEV_ORIGIN,
    "X-Requested-With": "XMLHttpRequest",
}


def _get_test_pooled_url() -> str:
    settings = Settings()
    url = settings.get_test_database_url() or os.getenv("TEST_DATABASE_URL")
    if not url:
        pytest.skip("TEST_DATABASE_URL not configured.")
    return url


@pytest.mark.db_integration
@pytest.mark.asyncio
async def test_real_neon_auth_lifecycle_replay_and_concurrency() -> None:
    test_url = _get_test_pooled_url()
    test_settings = Settings(
        _env_file=None,
        app_env="test",
        cors_origins=[DEV_ORIGIN],
        database_required=True,
        database_url=test_url,
        jwt_secret_key=secrets.token_hex(32),
        cookie_secure=False,
    )
    app = create_app(settings=test_settings)

    run_suffix = uuid.uuid4().hex[:10]
    email_primary = f"Qubit.Learner+{run_suffix}@example.com"
    email_concurrent = f"Concurrent.{run_suffix}@example.com"
    email_sentinel = f"Sentinel.{run_suffix}@example.com"
    password = "QuantumPassword2026!"

    # Insert unrelated sentinel record to prove cleanup never deletes unrelated rows.
    sentinel_engine = build_async_engine(test_url, pooled=True, connect_timeout_seconds=10.0)
    try:
        sentinel_sf = create_session_factory(sentinel_engine)
        async with sentinel_sf() as ss:
            ss.add(
                User(
                    id=uuid.uuid4(),
                    email=email_sentinel,
                    email_normalized=email_sentinel.lower(),
                    display_name="Sentinel Preservation",
                    password_hash="sentinel-not-for-login",
                    is_active=True,
                )
            )
            await ss.commit()
    finally:
        await sentinel_engine.dispose()

    try:
        # Trigger ASGI lifespan so engine and session factory initialize/dispose cleanly.
        async with app.router.lifespan_context(app):
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(
                transport=transport, base_url="http://testserver"
            ) as client:
                # 1. Register -> 201, Argon2id in DB, Set-Cookie HttpOnly & SameSite=lax, no Domain=
                reg_res = await client.post(
                    "/api/v1/auth/register",
                    json={
                        "email": email_primary,
                        "display_name": "Ada Lovelace",
                        "password": password,
                    },
                    headers=CSRF_HEADERS,
                )
                assert reg_res.status_code == 201
                reg_body = reg_res.json()["data"]
                access_1 = reg_body["access_token"]
                assert reg_body["user"]["email"] == email_primary
                assert "password_hash" not in reg_res.text

                set_cookie = reg_res.headers.get("set-cookie", "")
                assert "quriosity_refresh_token=" in set_cookie
                assert "HttpOnly" in set_cookie
                assert "Path=/api/v1/auth" in set_cookie
                assert "SameSite=lax" in set_cookie.lower().replace("samesite=lax", "SameSite=lax")
                assert "Domain=" not in set_cookie

                cookie_1 = reg_res.cookies.get("quriosity_refresh_token")
                assert cookie_1 and len(cookie_1) == 64

                # Verify /auth/me succeeds with access JWT
                me_res = await client.get(
                    "/api/v1/auth/me",
                    headers={"Authorization": f"Bearer {access_1}"},
                )
                assert me_res.status_code == 200
                assert me_res.json()["data"]["display_name"] == "Ada Lovelace"

                # 2. Session-token acquires access JWT without rotating refresh token
                sync_res = await client.post("/api/v1/auth/session-token", headers=CSRF_HEADERS)
                assert sync_res.status_code == 200
                assert "set-cookie" not in sync_res.headers
                access_sync = sync_res.json()["data"]["access_token"]
                assert access_sync

                # 3. Single-use refresh rotation issues cookie_2 and marks cookie_1 used
                ref_res = await client.post("/api/v1/auth/refresh", headers=CSRF_HEADERS)
                assert ref_res.status_code == 200
                cookie_2 = ref_res.cookies.get("quriosity_refresh_token")
                assert cookie_2 and cookie_2 != cookie_1

                # 4. Replay attack with stale cookie_1 revokes entire family (even cookie_2!)
                replay_client = httpx.AsyncClient(
                    transport=transport,
                    base_url="http://testserver",
                    cookies={"quriosity_refresh_token": cookie_1},
                )
                async with replay_client:
                    replay_res = await replay_client.post(
                        "/api/v1/auth/refresh", headers=CSRF_HEADERS
                    )
                    assert replay_res.status_code == 401
                    assert replay_res.json()["error"]["code"] == "AUTH_TOKEN_REPLAY_DETECTED"
                    assert "Max-Age=0" in replay_res.headers.get("set-cookie", "")

                # Even newer valid cookie_2 AND previously issued access_1 are revoked immediately!
                post_replay = await client.post("/api/v1/auth/refresh", headers=CSRF_HEADERS)
                assert post_replay.status_code == 401
                assert post_replay.json()["error"]["code"] == "AUTH_SESSION_REVOKED"

                me_after_replay = await client.get(
                    "/api/v1/auth/me",
                    headers={"Authorization": f"Bearer {access_1}"},
                )
                assert me_after_replay.status_code == 401
                assert me_after_replay.json()["error"]["code"] == "AUTH_SESSION_REVOKED"

                # 5. Re-login cleanly, check generic invalid login errors
                bad_pw = await client.post(
                    "/api/v1/auth/login",
                    json={"email": email_primary.lower(), "password": "WrongPassword99"},
                    headers=CSRF_HEADERS,
                )
                bad_email = await client.post(
                    "/api/v1/auth/login",
                    json={
                        "email": f"missing-{run_suffix}@example.com",
                        "password": "WrongPassword99",
                    },
                    headers=CSRF_HEADERS,
                )
                assert bad_pw.status_code == 401
                assert bad_email.status_code == 401
                assert bad_pw.json()["error"]["code"] == bad_email.json()["error"]["code"]

                login_res = await client.post(
                    "/api/v1/auth/login",
                    json={"email": email_primary.lower(), "password": password},
                    headers=CSRF_HEADERS,
                )
                assert login_res.status_code == 200
                cookie_3 = login_res.cookies.get("quriosity_refresh_token")
                assert cookie_3

                # 6. Concurrent double-refresh race: 1 wins, 1 hits replay & revokes family
                async def fire_refresh(cookie_val: str) -> httpx.Response:
                    async with httpx.AsyncClient(
                        transport=transport,
                        base_url="http://testserver",
                        cookies={"quriosity_refresh_token": cookie_val},
                    ) as race_c:
                        return await race_c.post("/api/v1/auth/refresh", headers=CSRF_HEADERS)

                race_a, race_b = await asyncio.gather(
                    fire_refresh(cookie_3), fire_refresh(cookie_3)
                )
                statuses = sorted([race_a.status_code, race_b.status_code])
                assert statuses == [200, 401]
                loser = race_a if race_a.status_code == 401 else race_b
                assert loser.json()["error"]["code"] in {
                    "AUTH_TOKEN_REPLAY_DETECTED",
                    "AUTH_SESSION_REVOKED",
                }
                winner = race_a if race_a.status_code == 200 else race_b
                winner_cookie = winner.cookies.get("quriosity_refresh_token")
                assert winner_cookie
                # Family revocation committed after loser replay -> winner's token is also unusable!
                async with httpx.AsyncClient(
                    transport=transport,
                    base_url="http://testserver",
                    cookies={"quriosity_refresh_token": winner_cookie},
                ) as after_c:
                    after_res = await after_c.post("/api/v1/auth/refresh", headers=CSRF_HEADERS)
                    assert after_res.status_code == 401

                # 7. Concurrent refresh vs logout race -> session guaranteed revoked afterward
                login_res_2 = await client.post(
                    "/api/v1/auth/login",
                    json={"email": email_primary, "password": password},
                    headers=CSRF_HEADERS,
                )
                assert login_res_2.status_code == 200
                cookie_4 = login_res_2.cookies.get("quriosity_refresh_token")
                assert cookie_4

                async def fire_logout(cookie_val: str) -> httpx.Response:
                    async with httpx.AsyncClient(
                        transport=transport,
                        base_url="http://testserver",
                        cookies={"quriosity_refresh_token": cookie_val},
                    ) as lo_c:
                        return await lo_c.post("/api/v1/auth/logout", headers=CSRF_HEADERS)

                r_race, lo_race = await asyncio.gather(
                    fire_refresh(cookie_4), fire_logout(cookie_4)
                )
                assert lo_race.status_code == 200
                if r_race.status_code == 200:
                    new_c = r_race.cookies.get("quriosity_refresh_token")
                    if new_c:
                        async with httpx.AsyncClient(
                            transport=transport,
                            base_url="http://testserver",
                            cookies={"quriosity_refresh_token": new_c},
                        ) as check_c:
                            chk = await check_c.post("/api/v1/auth/refresh", headers=CSRF_HEADERS)
                            assert chk.status_code == 401

                # Repeated logout is cleanly idempotent and clears cookie
                lo_again = await client.post("/api/v1/auth/logout", headers=CSRF_HEADERS)
                assert lo_again.status_code == 200
                assert "Max-Age=0" in lo_again.headers.get("set-cookie", "")

                # Previously issued JWT from logged-out session is rejected immediately on /me.
                access_2 = login_res_2.json()["data"]["access_token"]
                me_after_logout = await client.get(
                    "/api/v1/auth/me",
                    headers={"Authorization": f"Bearer {access_2}"},
                )
                assert me_after_logout.status_code == 401
                assert me_after_logout.json()["error"]["code"] == "AUTH_SESSION_REVOKED"

                # 8. Concurrent registration on identical normalized email -> one 201, one 409
                async def fire_reg(addr: str) -> httpx.Response:
                    async with httpx.AsyncClient(
                        transport=transport,
                        base_url="http://testserver",
                    ) as reg_c:
                        return await reg_c.post(
                            "/api/v1/auth/register",
                            json={
                                "email": addr,
                                "display_name": "Concurrent",
                                "password": password,
                            },
                            headers=CSRF_HEADERS,
                        )

                cr1, cr2 = await asyncio.gather(
                    fire_reg(email_concurrent),
                    fire_reg(email_concurrent.lower()),
                )
                assert sorted([cr1.status_code, cr2.status_code]) == [201, 409]
                conflict_res = cr1 if cr1.status_code == 409 else cr2
                assert conflict_res.json()["error"]["code"] == "AUTH_EMAIL_EXISTS"

                # 9. Expired session rejection check directly via DB timestamp update
                login_res_3 = await client.post(
                    "/api/v1/auth/login",
                    json={"email": email_primary, "password": password},
                    headers=CSRF_HEADERS,
                )
                cookie_exp = login_res_3.cookies.get("quriosity_refresh_token")
                assert cookie_exp

                verify_engine = build_async_engine(test_url, pooled=True)
                try:
                    sf = create_session_factory(verify_engine)
                    async with sf() as s:
                        tok = (
                            await s.execute(
                                select(RefreshToken).where(
                                    RefreshToken.token_hash == hash_refresh_token(cookie_exp)
                                )
                            )
                        ).scalar_one()
                        assert tok.token_hash != cookie_exp
                        await s.execute(
                            update(AuthSession)
                            .where(AuthSession.id == tok.session_id)
                            .values(expires_at=datetime.now(UTC) - timedelta(minutes=1))
                        )
                        await s.commit()

                    exp_res = await client.post("/api/v1/auth/refresh", headers=CSRF_HEADERS)
                    assert exp_res.status_code == 401
                    assert exp_res.json()["error"]["code"] == "AUTH_TOKEN_EXPIRED"
                finally:
                    await verify_engine.dispose()

                # Verify valid JWT helper works cleanly with real secret
                dummy_jwt, _ = create_access_token(
                    user_id=uuid.uuid4(), session_id=uuid.uuid4(), settings=test_settings
                )
                assert dummy_jwt
    finally:
        cleanup_engine = build_async_engine(test_url, pooled=True, connect_timeout_seconds=10.0)
        try:
            cleanup_sf = create_session_factory(cleanup_engine)
            async with cleanup_sf() as cs:
                await cs.execute(
                    delete(User).where(
                        User.email_normalized.in_([email_primary.lower(), email_concurrent.lower()])
                    )
                )
                await cs.commit()

                # Confirm unrelated sentinel record survived primary test cleanup untouched!
                sentinel_row = (
                    await cs.execute(
                        select(User).where(User.email_normalized == email_sentinel.lower())
                    )
                ).scalar_one_or_none()
                assert sentinel_row is not None

                # Remove our own sentinel cleanly afterward.
                await cs.execute(
                    delete(User).where(User.email_normalized == email_sentinel.lower())
                )
                await cs.commit()
        finally:
            await cleanup_engine.dispose()
