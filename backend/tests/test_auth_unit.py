"""Unit tests for Argon2id, PyJWT, CSRF/Origin, cookies, rate limiting, and authorization."""

from __future__ import annotations

import secrets
import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import jwt
import pytest
from fastapi import APIRouter, Depends, status
from fastapi.testclient import TestClient

from app.api.deps import assert_resource_owner, get_current_user
from app.core.config import Settings
from app.core.errors import AppError
from app.core.security import (
    JWT_ALGORITHM,
    create_access_token,
    decode_access_token,
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    verify_dummy_password,
    verify_password,
)
from app.db.models import AuthSession, RefreshToken, User
from app.db.session import get_db_session
from app.main import create_app
from app.services.auth_service import rotate_refresh_session

DEV_ORIGIN = "http://localhost:5173"
AUTH_HEADERS = {
    "Origin": DEV_ORIGIN,
    "X-Requested-With": "XMLHttpRequest",
}


def _auth_settings(**overrides: object) -> Settings:
    return Settings(
        _env_file=None,
        app_env=overrides.get("app_env", "test"),  # type: ignore[arg-type]
        cors_origins=overrides.get("cors_origins", [DEV_ORIGIN]),  # type: ignore[arg-type]
        jwt_secret_key=overrides.get("jwt_secret_key", secrets.token_hex(32)),  # type: ignore[arg-type]
        cookie_secure=overrides.get("cookie_secure", False),  # type: ignore[arg-type]
        auth_rate_limit_max_attempts=overrides.get("auth_rate_limit_max_attempts", 5),  # type: ignore[arg-type]
        auth_rate_limit_window_seconds=overrides.get("auth_rate_limit_window_seconds", 60),  # type: ignore[arg-type]
    )


def test_argon2id_hashing_and_opaque_refresh_digest() -> None:
    hashed = hash_password("QuantumPass99!")
    assert hashed.startswith("$argon2id$")
    assert verify_password("QuantumPass99!", hashed) is True
    assert verify_password("WrongPassword1!", hashed) is False
    assert verify_password("QuantumPass99!", "not-a-valid-hash") is False
    verify_dummy_password("AnyPassword123")

    raw_a = generate_refresh_token()
    raw_b = generate_refresh_token()
    assert len(raw_a) == 64
    assert raw_a != raw_b
    digest = hash_refresh_token(raw_a)
    assert len(digest) == 64
    assert digest != raw_a


def test_access_jwt_validation_checks_issuer_audience_expiry_and_type() -> None:
    settings = _auth_settings()
    uid = uuid.uuid4()
    sid = uuid.uuid4()

    token, expires_in = create_access_token(user_id=uid, session_id=sid, settings=settings)
    assert expires_in == 900

    claims = decode_access_token(token, settings=settings)
    assert claims.user_id == uid
    assert claims.session_id == sid

    # Wrong secret rejected
    other = _auth_settings()
    with pytest.raises(AppError, match="invalid"):
        decode_access_token(token, settings=other)

    # Expired token rejected
    expired = jwt.encode(
        {
            "sub": str(uid),
            "sid": str(sid),
            "iss": settings.jwt_issuer,
            "aud": settings.jwt_audience,
            "type": "access",
            "jti": str(uuid.uuid4()),
            "iat": int((datetime.now(UTC) - timedelta(minutes=20)).timestamp()),
            "exp": int((datetime.now(UTC) - timedelta(minutes=5)).timestamp()),
        },
        settings.get_jwt_secret_key(),
        algorithm=JWT_ALGORITHM,
    )
    with pytest.raises(AppError) as exc_exp:
        decode_access_token(expired, settings=settings)
    assert exc_exp.value.code == "AUTH_TOKEN_EXPIRED"

    # Wrong issuer rejected
    wrong_iss = jwt.encode(
        {
            "sub": str(uid),
            "sid": str(sid),
            "iss": "other-issuer",
            "aud": settings.jwt_audience,
            "type": "access",
            "jti": str(uuid.uuid4()),
            "iat": int(datetime.now(UTC).timestamp()),
            "exp": int((datetime.now(UTC) + timedelta(minutes=10)).timestamp()),
        },
        settings.get_jwt_secret_key(),
        algorithm=JWT_ALGORITHM,
    )
    with pytest.raises(AppError) as exc_iss:
        decode_access_token(wrong_iss, settings=settings)
    assert exc_iss.value.code == "AUTH_TOKEN_INVALID"


@pytest.mark.parametrize(
    "endpoint,body",
    [
        (
            "/api/v1/auth/register",
            {
                "email": "learner@example.com",
                "display_name": "Ada",
                "password": "Password123",
            },
        ),
        (
            "/api/v1/auth/login",
            {"email": "learner@example.com", "password": "Password123"},
        ),
        ("/api/v1/auth/refresh", None),
        ("/api/v1/auth/session-token", None),
        ("/api/v1/auth/logout", None),
    ],
)
def test_origin_fetch_metadata_and_csrf_enforced_across_all_auth_endpoints(
    endpoint: str, body: dict[str, str] | None
) -> None:
    prod_settings = _auth_settings(
        app_env="production",
        cors_origins=["https://app.quriosity.com"],
        cookie_secure=True,
    )
    app = create_app(settings=prod_settings)
    fake_session = MagicMock()
    app.dependency_overrides[get_db_session] = lambda: fake_session

    with TestClient(app) as client:
        # 1. Missing Origin -> 403
        res_no_origin = client.post(
            endpoint,
            json=body,
            headers={"X-Requested-With": "XMLHttpRequest"},
        )
        assert res_no_origin.status_code == 403
        assert res_no_origin.json()["error"]["code"] == "AUTH_ORIGIN_MISSING"

        # 2. Untrusted Origin -> 403
        res_bad_origin = client.post(
            endpoint,
            json=body,
            headers={"Origin": "https://evil.example", "X-Requested-With": "XMLHttpRequest"},
        )
        assert res_bad_origin.status_code == 403
        assert res_bad_origin.json()["error"]["code"] == "AUTH_ORIGIN_INVALID"

        # 3. Navigation Sec-Fetch-Mode -> 403
        res_nav = client.post(
            endpoint,
            json=body,
            headers={
                "Origin": "https://app.quriosity.com",
                "Sec-Fetch-Mode": "navigate",
                "X-Requested-With": "XMLHttpRequest",
            },
        )
        assert res_nav.status_code == 403
        assert res_nav.json()["error"]["code"] == "AUTH_FETCH_MODE_INVALID"

        # 4. Cross-site Sec-Fetch-Site in production -> 403
        res_cross = client.post(
            endpoint,
            json=body,
            headers={
                "Origin": "https://app.quriosity.com",
                "Sec-Fetch-Mode": "cors",
                "Sec-Fetch-Site": "cross-site",
                "X-Requested-With": "XMLHttpRequest",
            },
        )
        assert res_cross.status_code == 403
        assert res_cross.json()["error"]["code"] == "AUTH_FETCH_SITE_CROSS_SITE"

        # 5. Missing X-Requested-With -> 400
        res_no_csrf = client.post(
            endpoint,
            json=body,
            headers={
                "Origin": "https://app.quriosity.com",
                "Sec-Fetch-Mode": "cors",
                "Sec-Fetch-Site": "same-site",
            },
        )
        assert res_no_csrf.status_code == 400
        assert res_no_csrf.json()["error"]["code"] == "CSRF_PROTECTION_FAILED"


def test_registration_and_login_validation_and_rate_limiting() -> None:
    settings = _auth_settings(auth_rate_limit_max_attempts=2, auth_rate_limit_window_seconds=60)
    app = create_app(settings=settings)
    fake_session = MagicMock()
    app.dependency_overrides[get_db_session] = lambda: fake_session

    with TestClient(app) as client:
        # Invalid email & weak password -> 422
        bad_reg = client.post(
            "/api/v1/auth/register",
            json={"email": "not-an-email", "display_name": "A", "password": "weak"},
            headers=AUTH_HEADERS,
        )
        assert bad_reg.status_code == 422
        assert bad_reg.json()["error"]["code"] == "VALIDATION_ERROR"

        # Rate limiter triggers 429 on 3rd attempt when DB lookup returns empty
        execute_result = MagicMock()
        execute_result.scalar_one_or_none.return_value = None
        fake_session.execute = AsyncMock(return_value=execute_result)

        for _ in range(2):
            r = client.post(
                "/api/v1/auth/login",
                json={"email": "unknown@example.com", "password": "Password123"},
                headers=AUTH_HEADERS,
            )
            assert r.status_code == 401
            assert r.json()["error"]["code"] == "AUTH_INVALID_CREDENTIALS"

        r3 = client.post(
            "/api/v1/auth/login",
            json={"email": "unknown@example.com", "password": "Password123"},
            headers=AUTH_HEADERS,
        )
        assert r3.status_code == 429
        assert r3.json()["error"]["code"] == "AUTH_RATE_LIMITED"


def test_protected_routes_and_server_side_ownership_boundary() -> None:
    settings = _auth_settings()
    app = create_app(settings=settings)
    owner_id = uuid.uuid4()
    other_id = uuid.uuid4()
    now = datetime.now(UTC)

    active_user = User(
        id=owner_id,
        email="owner@example.com",
        email_normalized="owner@example.com",
        display_name="Owner",
        password_hash="hidden",
        is_active=True,
        created_at=now,
        updated_at=now,
    )
    inactive_user = User(
        id=other_id,
        email="inactive@example.com",
        email_normalized="inactive@example.com",
        display_name="Inactive",
        password_hash="hidden",
        is_active=False,
        created_at=now,
        updated_at=now,
    )

    active_sid = uuid.uuid4()
    revoked_sid = uuid.uuid4()
    expired_sid = uuid.uuid4()
    inactive_sid = uuid.uuid4()
    unrelated_sid = uuid.uuid4()

    sessions_by_key: dict[tuple[uuid.UUID, uuid.UUID], tuple[User, AuthSession]] = {
        (owner_id, active_sid): (
            active_user,
            AuthSession(
                id=active_sid,
                user_id=owner_id,
                created_at=now,
                expires_at=now + timedelta(days=7),
                last_activity_at=now,
                is_revoked=False,
            ),
        ),
        (owner_id, unrelated_sid): (
            active_user,
            AuthSession(
                id=unrelated_sid,
                user_id=owner_id,
                created_at=now,
                expires_at=now + timedelta(days=7),
                last_activity_at=now,
                is_revoked=False,
            ),
        ),
        (owner_id, revoked_sid): (
            active_user,
            AuthSession(
                id=revoked_sid,
                user_id=owner_id,
                created_at=now,
                expires_at=now + timedelta(days=7),
                last_activity_at=now,
                is_revoked=True,
                revocation_reason="logout",
                revoked_at=now,
            ),
        ),
        (owner_id, expired_sid): (
            active_user,
            AuthSession(
                id=expired_sid,
                user_id=owner_id,
                created_at=now - timedelta(days=8),
                expires_at=now - timedelta(minutes=5),
                last_activity_at=now - timedelta(hours=1),
                is_revoked=False,
            ),
        ),
        (other_id, inactive_sid): (
            inactive_user,
            AuthSession(
                id=inactive_sid,
                user_id=other_id,
                created_at=now,
                expires_at=now + timedelta(days=7),
                last_activity_at=now,
                is_revoked=False,
            ),
        ),
    }

    async def fake_execute(stmt: object) -> MagicMock:
        # Extract bound UUID parameters from compiled statement cleanly for deterministic unit mock.
        params = list(stmt.compile().params.values())  # type: ignore[attr-defined]
        uid_param, sid_param = params[0], params[1]
        result = MagicMock()
        result.first.return_value = sessions_by_key.get((uid_param, sid_param))
        return result

    fake_session = MagicMock()
    fake_session.execute = AsyncMock(side_effect=fake_execute)
    app.dependency_overrides[get_db_session] = lambda: fake_session

    probe = APIRouter()

    @probe.get("/api/v1/_test/resources/{resource_owner_id}")
    async def read_owned_resource(
        resource_owner_id: uuid.UUID,
        current_user: User = Depends(get_current_user),  # noqa: B008
    ) -> dict[str, str]:
        assert_resource_owner(owner_id=resource_owner_id, current_user=current_user)
        return {"owner": str(current_user.id)}

    app.include_router(probe)

    owner_jwt, _ = create_access_token(user_id=owner_id, session_id=active_sid, settings=settings)
    unrelated_jwt, _ = create_access_token(
        user_id=owner_id, session_id=unrelated_sid, settings=settings
    )
    revoked_jwt, _ = create_access_token(
        user_id=owner_id, session_id=revoked_sid, settings=settings
    )
    expired_jwt, _ = create_access_token(
        user_id=owner_id, session_id=expired_sid, settings=settings
    )
    missing_sid_jwt, _ = create_access_token(
        user_id=owner_id, session_id=uuid.uuid4(), settings=settings
    )
    inactive_jwt, _ = create_access_token(
        user_id=other_id, session_id=inactive_sid, settings=settings
    )

    with TestClient(app) as client:
        # Unauthenticated /me -> 401
        no_auth = client.get("/api/v1/auth/me")
        assert no_auth.status_code == 401
        assert no_auth.json()["error"]["code"] == "AUTH_TOKEN_MISSING"

        # Authenticated /me returns public profile only (zero password_hash)
        me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {owner_jwt}"})
        assert me.status_code == 200
        assert me.json()["data"]["email"] == "owner@example.com"
        assert "password_hash" not in me.text

        # Revoked session (e.g. post-logout) -> 401 AUTH_SESSION_REVOKED
        rev = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {revoked_jwt}"})
        assert rev.status_code == 401
        assert rev.json()["error"]["code"] == "AUTH_SESSION_REVOKED"

        # Expired server session -> 401 AUTH_TOKEN_EXPIRED
        exp = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {expired_jwt}"})
        assert exp.status_code == 401
        assert exp.json()["error"]["code"] == "AUTH_TOKEN_EXPIRED"

        # Missing / mismatched session ID -> 401 AUTH_SESSION_INVALID
        bad_sid = client.get(
            "/api/v1/auth/me", headers={"Authorization": f"Bearer {missing_sid_jwt}"}
        )
        assert bad_sid.status_code == 401
        assert bad_sid.json()["error"]["code"] == "AUTH_SESSION_INVALID"

        # Unrelated valid active session remains unaffected
        unrel = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {unrelated_jwt}"})
        assert unrel.status_code == 200

        # Inactive user -> 403 AUTH_ACCOUNT_INACTIVE
        inact = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {inactive_jwt}"})
        assert inact.status_code == 403
        assert inact.json()["error"]["code"] == "AUTH_ACCOUNT_INACTIVE"

        # Server-side ownership check allows owner and rejects non-owner regardless of URL ID
        own_res = client.get(
            f"/api/v1/_test/resources/{owner_id}",
            headers={"Authorization": f"Bearer {owner_jwt}"},
        )
        assert own_res.status_code == status.HTTP_200_OK

        forbidden_res = client.get(
            f"/api/v1/_test/resources/{other_id}",
            headers={"Authorization": f"Bearer {owner_jwt}"},
        )
        assert forbidden_res.status_code == status.HTTP_403_FORBIDDEN
        assert forbidden_res.json()["error"]["code"] == "AUTH_FORBIDDEN"

    # Database outage on protected route returns 503 DATABASE_UNAVAILABLE
    no_db_app = create_app(
        settings=Settings(
            _env_file=None, database_required=True, jwt_secret_key=settings.get_jwt_secret_key()
        )
    )
    with TestClient(no_db_app) as c_no_db:
        outage = c_no_db.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {owner_jwt}"})
        assert outage.status_code == 503
        assert outage.json()["error"]["code"] == "DATABASE_UNAVAILABLE"


@pytest.mark.asyncio
async def test_replay_detection_commits_revocation_before_raising_auth_error() -> None:
    settings = _auth_settings()
    uid = uuid.uuid4()
    sid = uuid.uuid4()
    now = datetime.now(UTC)

    auth_session = AuthSession(
        id=sid,
        user_id=uid,
        created_at=now - timedelta(hours=1),
        last_activity_at=now - timedelta(minutes=10),
        expires_at=now + timedelta(days=5),
        is_revoked=False,
    )
    used_token = RefreshToken(
        id=uuid.uuid4(),
        session_id=sid,
        user_id=uid,
        token_hash=hash_refresh_token("replayed-token"),
        issued_at=now - timedelta(hours=1),
        expires_at=now + timedelta(days=5),
        is_used=True,
        is_revoked=False,
    )
    user = User(
        id=uid,
        email="a@example.com",
        email_normalized="a@example.com",
        display_name="Ada",
        password_hash="x",
        is_active=True,
        created_at=now,
        updated_at=now,
    )

    r_sid = SimpleNamespace(scalar_one_or_none=lambda: sid)
    r_sess = SimpleNamespace(scalar_one_or_none=lambda: auth_session)
    r_tok = SimpleNamespace(scalar_one_or_none=lambda: used_token)
    r_upd = SimpleNamespace()

    mock_db = MagicMock()
    mock_db.execute = AsyncMock(side_effect=[r_sid, r_sess, r_tok, r_upd])
    mock_db.get = AsyncMock(return_value=user)
    mock_db.commit = AsyncMock()

    with pytest.raises(AppError) as exc_info:
        await rotate_refresh_session(mock_db, raw_refresh_token="replayed-token", settings=settings)

    assert exc_info.value.code == "AUTH_TOKEN_REPLAY_DETECTED"
    assert auth_session.is_revoked is True
    assert auth_session.revocation_reason == "replay_detected"
    mock_db.commit.assert_awaited_once()
