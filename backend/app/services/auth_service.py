"""Transactional authentication service implementing single-use refresh rotation."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from fastapi import status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AppError
from app.core.security import (
    create_access_token,
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    verify_dummy_password,
    verify_password,
)
from app.db.models import AuthSession, RefreshToken, User
from app.schemas.auth import AuthSessionData, UserPublic


class AuthCookieError(AppError):
    """Authentication error requiring the browser refresh cookie to be cleared."""


@dataclass(frozen=True, slots=True)
class AuthIssueResult:
    """Access response payload paired with raw refresh cookie value for response header."""

    payload: AuthSessionData
    refresh_token: str | None


def to_user_public(user: User) -> UserPublic:
    """Map ORM `User` to safe public learner schema (never exposes hashes)."""
    return UserPublic(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        is_active=user.is_active,
        created_at=user.created_at,
    )


async def _issue_new_session(
    session: AsyncSession,
    *,
    user: User,
    settings: Settings,
) -> AuthIssueResult:
    now = datetime.now(UTC)
    session_id = uuid.uuid4()
    token_id = uuid.uuid4()
    raw_refresh = generate_refresh_token()
    expires_at = now + timedelta(days=settings.refresh_token_expire_days)

    auth_session = AuthSession(
        id=session_id,
        user_id=user.id,
        created_at=now,
        last_activity_at=now,
        expires_at=expires_at,
        is_revoked=False,
    )
    refresh_row = RefreshToken(
        id=token_id,
        session_id=session_id,
        user_id=user.id,
        token_hash=hash_refresh_token(raw_refresh),
        issued_at=now,
        expires_at=expires_at,
        is_used=False,
        is_revoked=False,
    )
    session.add(auth_session)
    session.add(refresh_row)
    await session.commit()
    await session.refresh(user)

    access_jwt, expires_in = create_access_token(
        user_id=user.id,
        session_id=session_id,
        settings=settings,
    )
    return AuthIssueResult(
        payload=AuthSessionData(
            access_token=access_jwt,
            expires_in=expires_in,
            user=to_user_public(user),
        ),
        refresh_token=raw_refresh,
    )


async def _revoke_session_family(
    session: AsyncSession,
    *,
    auth_session: AuthSession,
    reason: str,
    now: datetime,
) -> None:
    """Revoke parent session family + all tokens and commit so error responses persist."""
    if not auth_session.is_revoked:
        auth_session.is_revoked = True
        auth_session.revoked_at = now
        auth_session.revocation_reason = reason

    await session.execute(
        update(RefreshToken)
        .where(RefreshToken.session_id == auth_session.id, RefreshToken.is_revoked.is_(False))
        .values(is_revoked=True, revoked_at=now)
    )
    await session.commit()


async def register_learner(
    session: AsyncSession,
    *,
    email: str,
    display_name: str,
    password: str,
    settings: Settings,
) -> AuthIssueResult:
    """Create a new learner account, enforce DB uniqueness, and issue an auth session."""
    clean_email = email.strip()
    normalized_email = clean_email.lower()
    hashed_pw = hash_password(password)

    user = User(
        id=uuid.uuid4(),
        email=clean_email,
        email_normalized=normalized_email,
        display_name=display_name.strip(),
        password_hash=hashed_pw,
        is_active=True,
    )
    session.add(user)
    try:
        await session.flush()
    except IntegrityError as exc:
        await session.rollback()
        raise AppError(
            code="AUTH_EMAIL_EXISTS",
            message="An account with this email already exists.",
            status_code=status.HTTP_409_CONFLICT,
        ) from exc

    return await _issue_new_session(session, user=user, settings=settings)


async def login_learner(
    session: AsyncSession,
    *,
    email: str,
    password: str,
    settings: Settings,
) -> AuthIssueResult:
    """Verify learner credentials cleanly without leaking email existence."""
    normalized_email = email.strip().lower()
    stmt = select(User).where(User.email_normalized == normalized_email)
    user = (await session.execute(stmt)).scalar_one_or_none()

    if user is None:
        verify_dummy_password(password)
        raise AppError(
            code="AUTH_INVALID_CREDENTIALS",
            message="Invalid email or password.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    if not verify_password(password, user.password_hash):
        raise AppError(
            code="AUTH_INVALID_CREDENTIALS",
            message="Invalid email or password.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    if not user.is_active:
        raise AppError(
            code="AUTH_ACCOUNT_INACTIVE",
            message="This account is inactive.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    return await _issue_new_session(session, user=user, settings=settings)


async def _lock_session_and_token(
    session: AsyncSession,
    *,
    raw_refresh_token: str | None,
) -> tuple[AuthSession, RefreshToken, User]:
    """Resolve and lock `(AuthSession, RefreshToken)` in canonical deadlock-free order."""
    if not raw_refresh_token:
        raise AuthCookieError(
            code="AUTH_COOKIE_MISSING",
            message="Refresh session cookie is missing.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    token_digest = hash_refresh_token(raw_refresh_token)
    lookup_stmt = select(RefreshToken.session_id).where(RefreshToken.token_hash == token_digest)
    session_id = (await session.execute(lookup_stmt)).scalar_one_or_none()
    if session_id is None:
        raise AuthCookieError(
            code="AUTH_TOKEN_INVALID",
            message="Refresh session could not be verified.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    # Canonical lock acquisition order: parent AuthSession first, child RefreshToken second.
    session_stmt = select(AuthSession).where(AuthSession.id == session_id).with_for_update()
    auth_session = (await session.execute(session_stmt)).scalar_one_or_none()
    if auth_session is None:
        raise AuthCookieError(
            code="AUTH_TOKEN_INVALID",
            message="Refresh session could not be verified.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    token_stmt = (
        select(RefreshToken).where(RefreshToken.token_hash == token_digest).with_for_update()
    )
    token_row = (await session.execute(token_stmt)).scalar_one_or_none()
    if token_row is None:
        raise AuthCookieError(
            code="AUTH_TOKEN_INVALID",
            message="Refresh session could not be verified.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    now = datetime.now(UTC)
    user = await session.get(User, auth_session.user_id)
    if user is None:
        await _revoke_session_family(
            session, auth_session=auth_session, reason="user_missing", now=now
        )
        raise AuthCookieError(
            code="AUTH_TOKEN_INVALID",
            message="Authenticated account could not be verified.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )
    if not user.is_active:
        await _revoke_session_family(
            session, auth_session=auth_session, reason="account_disabled", now=now
        )
        raise AuthCookieError(
            code="AUTH_ACCOUNT_INACTIVE",
            message="This account is inactive.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    if auth_session.is_revoked:
        await _revoke_session_family(
            session,
            auth_session=auth_session,
            reason=auth_session.revocation_reason or "session_revoked",
            now=now,
        )
        raise AuthCookieError(
            code="AUTH_SESSION_REVOKED",
            message="Authentication session has been revoked. Please sign in again.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    if auth_session.expires_at <= now or token_row.expires_at <= now:
        await _revoke_session_family(session, auth_session=auth_session, reason="expired", now=now)
        raise AuthCookieError(
            code="AUTH_TOKEN_EXPIRED",
            message="Authentication session has expired. Please sign in again.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    if token_row.is_revoked:
        await _revoke_session_family(
            session, auth_session=auth_session, reason="revoked_token_reuse", now=now
        )
        raise AuthCookieError(
            code="AUTH_TOKEN_REVOKED",
            message="Authentication token has been revoked. Please sign in again.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    if token_row.is_used:
        # Replay of an already-rotated single-use token revokes the entire session family.
        await _revoke_session_family(
            session, auth_session=auth_session, reason="replay_detected", now=now
        )
        raise AuthCookieError(
            code="AUTH_TOKEN_REPLAY_DETECTED",
            message="Session security check failed. Please sign in again.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    return auth_session, token_row, user


async def rotate_refresh_session(
    session: AsyncSession,
    *,
    raw_refresh_token: str | None,
    settings: Settings,
) -> AuthIssueResult:
    """Validate and atomically rotate a single-use refresh token."""
    auth_session, token_row, user = await _lock_session_and_token(
        session,
        raw_refresh_token=raw_refresh_token,
    )

    now = datetime.now(UTC)
    new_raw_refresh = generate_refresh_token()
    child_id = uuid.uuid4()
    child_row = RefreshToken(
        id=child_id,
        session_id=auth_session.id,
        user_id=user.id,
        token_hash=hash_refresh_token(new_raw_refresh),
        issued_at=now,
        expires_at=auth_session.expires_at,
        is_used=False,
        is_revoked=False,
    )

    session.add(child_row)
    await session.flush()

    token_row.is_used = True
    token_row.rotated_at = now
    token_row.replaced_by_id = child_id
    auth_session.last_activity_at = now

    await session.commit()

    access_jwt, expires_in = create_access_token(
        user_id=user.id,
        session_id=auth_session.id,
        settings=settings,
    )
    return AuthIssueResult(
        payload=AuthSessionData(
            access_token=access_jwt,
            expires_in=expires_in,
            user=to_user_public(user),
        ),
        refresh_token=new_raw_refresh,
    )


async def sync_session_access_token(
    session: AsyncSession,
    *,
    raw_refresh_token: str | None,
    settings: Settings,
) -> AuthIssueResult:
    """Issue a short-lived access JWT for a valid unrotated browser cookie without rotating."""
    auth_session, _token_row, user = await _lock_session_and_token(
        session,
        raw_refresh_token=raw_refresh_token,
    )

    now = datetime.now(UTC)
    auth_session.last_activity_at = now
    await session.commit()

    access_jwt, expires_in = create_access_token(
        user_id=user.id,
        session_id=auth_session.id,
        settings=settings,
    )
    return AuthIssueResult(
        payload=AuthSessionData(
            access_token=access_jwt,
            expires_in=expires_in,
            user=to_user_public(user),
        ),
        refresh_token=None,
    )


async def logout_session(
    session: AsyncSession,
    *,
    raw_refresh_token: str | None,
) -> None:
    """Idempotently revoke the matching session family in PostgreSQL."""
    if not raw_refresh_token:
        return

    token_digest = hash_refresh_token(raw_refresh_token)
    lookup_stmt = select(RefreshToken.session_id).where(RefreshToken.token_hash == token_digest)
    session_id = (await session.execute(lookup_stmt)).scalar_one_or_none()
    if session_id is None:
        return

    session_stmt = select(AuthSession).where(AuthSession.id == session_id).with_for_update()
    auth_session = (await session.execute(session_stmt)).scalar_one_or_none()
    if auth_session is None:
        return

    await _revoke_session_family(
        session,
        auth_session=auth_session,
        reason="logout",
        now=datetime.now(UTC),
    )
