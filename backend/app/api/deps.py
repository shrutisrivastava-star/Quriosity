"""Reusable server-side authentication and authorization dependencies."""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

from fastapi import Depends, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AppError
from app.core.security import AccessTokenPayload, decode_access_token
from app.db.models import AuthSession, User
from app.db.session import get_db_session

_BEARER_SCHEME = HTTPBearer(auto_error=False)


def get_settings(request: Request) -> Settings:
    """Resolve active `Settings` from application state."""
    return request.app.state.settings  # type: ignore[no-any-return]


async def get_current_token_payload(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(_BEARER_SCHEME),  # noqa: B008
) -> AccessTokenPayload:
    """Require and verify a signed Bearer access token from Authorization header."""
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise AppError(
            code="AUTH_TOKEN_MISSING",
            message="Authentication credentials are required.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )
    settings = get_settings(request)
    return decode_access_token(credentials.credentials, settings=settings)


async def get_current_user(
    payload: AccessTokenPayload = Depends(get_current_token_payload),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> User:
    """Load learner and server-side session in one query and reject revoked/expired sessions."""
    stmt = (
        select(User, AuthSession)
        .join(AuthSession, AuthSession.user_id == User.id)
        .where(
            User.id == payload.user_id,
            AuthSession.id == payload.session_id,
        )
    )
    row = (await session.execute(stmt)).first()
    if row is None:
        raise AppError(
            code="AUTH_SESSION_INVALID",
            message="Authentication session could not be verified.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    user, auth_session = row
    if auth_session.is_revoked:
        raise AppError(
            code="AUTH_SESSION_REVOKED",
            message="Authentication session has been revoked. Please sign in again.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    now = datetime.now(UTC)
    if auth_session.expires_at <= now:
        raise AppError(
            code="AUTH_TOKEN_EXPIRED",
            message="Authentication session has expired. Please sign in again.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    if not user.is_active:
        raise AppError(
            code="AUTH_ACCOUNT_INACTIVE",
            message="This account is inactive.",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    return user


def assert_resource_owner(*, owner_id: UUID, current_user: User) -> None:
    """Server-side ownership guard for user-owned resources (Phase 1+ workspaces/circuits)."""
    if owner_id != current_user.id:
        raise AppError(
            code="AUTH_FORBIDDEN",
            message="You do not have permission to access this resource.",
            status_code=status.HTTP_403_FORBIDDEN,
        )
