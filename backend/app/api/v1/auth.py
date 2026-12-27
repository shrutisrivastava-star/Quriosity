"""Authentication API endpoints (`/api/v1/auth/*`)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_settings
from app.core.config import Settings
from app.core.csrf import (
    InMemoryAuthRateLimiter,
    clear_refresh_cookie,
    client_identifier,
    set_refresh_cookie,
    verify_auth_csrf_and_origin,
)
from app.core.errors import build_error_response, get_request_id
from app.db.models import User
from app.db.session import get_db_session
from app.schemas.auth import AuthSessionData, LoginRequest, LogoutData, RegisterRequest, UserPublic
from app.schemas.common import ApiResponse, ResponseMeta
from app.services.auth_service import (
    AuthCookieError,
    AuthIssueResult,
    login_learner,
    logout_session,
    register_learner,
    rotate_refresh_session,
    sync_session_access_token,
    to_user_public,
)

router = APIRouter(prefix="/auth", tags=["auth"])


def _get_rate_limiter(request: Request) -> InMemoryAuthRateLimiter:
    limiter: InMemoryAuthRateLimiter | None = getattr(request.app.state, "auth_rate_limiter", None)
    if limiter is None:
        limiter = InMemoryAuthRateLimiter()
        request.app.state.auth_rate_limiter = limiter
    return limiter


def _build_auth_json_response(
    request: Request,
    result: AuthIssueResult,
    *,
    settings: Settings,
    status_code: int = status.HTTP_200_OK,
) -> JSONResponse:
    envelope = ApiResponse[AuthSessionData](
        data=result.payload,
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )
    response = JSONResponse(
        status_code=status_code,
        content=envelope.model_dump(mode="json"),
    )
    response.headers["X-Request-ID"] = envelope.meta.request_id
    response.headers["Cache-Control"] = "no-store"
    if result.refresh_token is not None:
        set_refresh_cookie(response, token=result.refresh_token, settings=settings)
    return response


@router.post(
    "/register",
    response_model=ApiResponse[AuthSessionData],
    status_code=status.HTTP_201_CREATED,
    summary="Register a new learner account",
)
async def register(
    body: RegisterRequest,
    request: Request,
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
    settings: Settings = Depends(get_settings),  # noqa: B008
) -> JSONResponse:
    """Create a learner account, issue an access JWT, and set the HttpOnly refresh cookie."""
    verify_auth_csrf_and_origin(request, settings)
    _get_rate_limiter(request).check(
        f"register:{client_identifier(request)}",
        max_attempts=settings.auth_rate_limit_max_attempts,
        window_seconds=settings.auth_rate_limit_window_seconds,
    )
    result = await register_learner(
        session,
        email=str(body.email),
        display_name=body.display_name,
        password=body.password,
        settings=settings,
    )
    return _build_auth_json_response(
        request,
        result,
        settings=settings,
        status_code=status.HTTP_201_CREATED,
    )


@router.post(
    "/login",
    response_model=ApiResponse[AuthSessionData],
    summary="Sign in with email and password",
)
async def login(
    body: LoginRequest,
    request: Request,
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
    settings: Settings = Depends(get_settings),  # noqa: B008
) -> JSONResponse:
    """Verify learner credentials and establish an authenticated session."""
    verify_auth_csrf_and_origin(request, settings)
    normalized = str(body.email).strip().lower()
    _get_rate_limiter(request).check(
        f"login:{client_identifier(request)}:{normalized}",
        max_attempts=settings.auth_rate_limit_max_attempts,
        window_seconds=settings.auth_rate_limit_window_seconds,
    )
    result = await login_learner(
        session,
        email=normalized,
        password=body.password,
        settings=settings,
    )
    return _build_auth_json_response(request, result, settings=settings)


@router.post(
    "/refresh",
    response_model=ApiResponse[AuthSessionData],
    summary="Rotate refresh credential and issue a new access token",
)
async def refresh(
    request: Request,
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
    settings: Settings = Depends(get_settings),  # noqa: B008
) -> JSONResponse:
    """Atomically rotate single-use refresh token and return a fresh access JWT."""
    verify_auth_csrf_and_origin(request, settings)
    raw_cookie = request.cookies.get(settings.refresh_cookie_name)
    try:
        result = await rotate_refresh_session(
            session,
            raw_refresh_token=raw_cookie,
            settings=settings,
        )
    except AuthCookieError as exc:
        resp = build_error_response(
            request,
            code=exc.code,
            message=exc.message,
            status_code=exc.status_code,
        )
        clear_refresh_cookie(resp, settings=settings)
        return resp
    return _build_auth_json_response(request, result, settings=settings)


@router.post(
    "/session-token",
    response_model=ApiResponse[AuthSessionData],
    summary="Acquire an access token from an active browser refresh cookie without rotating",
)
async def session_token(
    request: Request,
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
    settings: Settings = Depends(get_settings),  # noqa: B008
) -> JSONResponse:
    """Bootstrap or synchronize multi-tab access token from a valid unrevoked session cookie."""
    verify_auth_csrf_and_origin(request, settings)
    raw_cookie = request.cookies.get(settings.refresh_cookie_name)
    try:
        result = await sync_session_access_token(
            session,
            raw_refresh_token=raw_cookie,
            settings=settings,
        )
    except AuthCookieError as exc:
        resp = build_error_response(
            request,
            code=exc.code,
            message=exc.message,
            status_code=exc.status_code,
        )
        clear_refresh_cookie(resp, settings=settings)
        return resp
    return _build_auth_json_response(request, result, settings=settings)


@router.post(
    "/logout",
    response_model=ApiResponse[LogoutData],
    summary="Sign out and revoke the session token family",
)
async def logout(
    request: Request,
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
    settings: Settings = Depends(get_settings),  # noqa: B008
) -> JSONResponse:
    """Revoke all tokens in the session family and clear the HttpOnly refresh cookie."""
    verify_auth_csrf_and_origin(request, settings)
    raw_cookie = request.cookies.get(settings.refresh_cookie_name)
    await logout_session(session, raw_refresh_token=raw_cookie)

    envelope = ApiResponse[LogoutData](
        data=LogoutData(revoked=True),
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )
    response = JSONResponse(
        status_code=status.HTTP_200_OK,
        content=envelope.model_dump(mode="json"),
    )
    response.headers["X-Request-ID"] = envelope.meta.request_id
    response.headers["Cache-Control"] = "no-store"
    clear_refresh_cookie(response, settings=settings)
    return response


@router.get(
    "/me",
    response_model=ApiResponse[UserPublic],
    summary="Return the currently authenticated learner",
)
async def get_me(
    request: Request,
    current_user: User = Depends(get_current_user),  # noqa: B008
) -> ApiResponse[UserPublic]:
    """Validate Bearer JWT + active account status and return public learner profile."""
    return ApiResponse[UserPublic](
        data=to_user_public(current_user),
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )
