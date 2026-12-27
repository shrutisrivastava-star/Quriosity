"""Cryptographic utilities for Argon2id password hashing, opaque refresh tokens, and JWTs."""

from __future__ import annotations

import hashlib
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import jwt
from fastapi import status
from jwt import ExpiredSignatureError, InvalidTokenError
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher

from app.core.config import Settings
from app.core.errors import AppError

JWT_ALGORITHM = "HS256"

# Argon2id configuration aligned with OWASP / Phase 0 security architecture.
_PASSWORD_HASHER = PasswordHash(
    (
        Argon2Hasher(
            time_cost=3,
            memory_cost=65536,
            parallelism=4,
        ),
    )
)

# Precomputed valid Argon2id hash used so unknown-email login attempts perform comparable work.
_DUMMY_PASSWORD_HASH = _PASSWORD_HASHER.hash("quriosity-timing-equalization-sentinel")


@dataclass(frozen=True, slots=True)
class AccessTokenPayload:
    """Validated claims extracted from a signed access JWT."""

    user_id: UUID
    session_id: UUID
    jti: str
    expires_at: datetime


def hash_password(password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _PASSWORD_HASHER.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored Argon2id hash."""
    try:
        return bool(_PASSWORD_HASHER.verify(password, password_hash))
    except Exception:
        return False


def verify_dummy_password(password: str) -> None:
    """Burn comparable Argon2id CPU time when a login email does not exist."""
    verify_password(password, _DUMMY_PASSWORD_HASH)


def generate_refresh_token() -> str:
    """Generate a cryptographically random 64-character hex opaque refresh token."""
    return secrets.token_hex(32)


def hash_refresh_token(raw_token: str) -> str:
    """Compute the SHA-256 hex digest persisted in `refresh_tokens.token_hash`."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def create_access_token(
    *,
    user_id: UUID,
    session_id: UUID,
    settings: Settings,
) -> tuple[str, int]:
    """Sign a short-lived HS256 access JWT and return `(token, expires_in_seconds)`."""
    now = datetime.now(UTC)
    if settings.app_env != "production" and settings.dev_access_token_ttl_seconds is not None:
        expires_in = settings.dev_access_token_ttl_seconds
    else:
        expires_in = settings.access_token_expire_minutes * 60
    exp = now + timedelta(seconds=expires_in)
    payload = {
        "sub": str(user_id),
        "sid": str(session_id),
        "iss": settings.jwt_issuer,
        "aud": settings.jwt_audience,
        "type": "access",
        "jti": str(uuid4()),
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    token = jwt.encode(payload, settings.get_jwt_secret_key(), algorithm=JWT_ALGORITHM)
    return token, expires_in


def decode_access_token(token: str, *, settings: Settings) -> AccessTokenPayload:
    """Validate signature, algorithm, issuer, audience, and expiry on an access JWT."""
    try:
        claims = jwt.decode(
            token,
            settings.get_jwt_secret_key(),
            algorithms=[JWT_ALGORITHM],
            issuer=settings.jwt_issuer,
            audience=settings.jwt_audience,
            options={"require": ["sub", "sid", "exp", "iat", "iss", "aud", "jti", "type"]},
        )
    except ExpiredSignatureError as exc:
        raise AppError(
            code="AUTH_TOKEN_EXPIRED",
            message="Access token has expired.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        ) from exc
    except InvalidTokenError as exc:
        raise AppError(
            code="AUTH_TOKEN_INVALID",
            message="Access token is invalid.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        ) from exc

    if claims.get("type") != "access":
        raise AppError(
            code="AUTH_TOKEN_INVALID",
            message="Invalid token type.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    try:
        user_id = UUID(str(claims["sub"]))
        session_id = UUID(str(claims["sid"]))
        jti = str(claims["jti"])
        exp_ts = int(claims["exp"])
    except (ValueError, TypeError, KeyError) as exc:
        raise AppError(
            code="AUTH_TOKEN_INVALID",
            message="Access token claims are malformed.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        ) from exc

    return AccessTokenPayload(
        user_id=user_id,
        session_id=session_id,
        jti=jti,
        expires_at=datetime.fromtimestamp(exp_ts, tz=UTC),
    )
