"""Origin, Fetch Metadata, CSRF, cookie attributes, and rate-limiting helpers for auth."""

from __future__ import annotations

import threading
import time
from collections import defaultdict, deque

from fastapi import Request, Response, status

from app.core.config import Settings
from app.core.errors import AppError

_PERMITTED_FETCH_MODES = {"cors", "same-origin"}
_PRODUCTION_FETCH_SITES = {"same-origin", "same-site"}
_DEV_FETCH_SITES = {"same-origin", "same-site", "cross-site"}


class InMemoryAuthRateLimiter:
    """Process-local sliding-window rate limiter for authentication endpoints.

    Note: Protects single-process deployments against rapid credential stuffing and
    brute-force attempts; horizontal multi-replica deployments should front this with
    shared edge or store rate limiting in a later infrastructure milestone.
    """

    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str, *, max_attempts: int, window_seconds: int) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            dq = self._buckets[key]
            while dq and dq[0] <= cutoff:
                dq.popleft()
            if len(dq) >= max_attempts:
                raise AppError(
                    code="AUTH_RATE_LIMITED",
                    message="Too many authentication attempts. Please wait a moment and try again.",
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                )
            dq.append(now)

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


def verify_auth_csrf_and_origin(request: Request, settings: Settings) -> None:
    """Enforce mandatory Origin allowlist, Fetch Metadata, and X-Requested-With checks."""
    origin = (request.headers.get("Origin") or "").strip().rstrip("/")
    if not origin:
        raise AppError(
            code="AUTH_ORIGIN_MISSING",
            message="Origin header is required for authentication requests.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    allowed_origins = {o.rstrip("/") for o in settings.cors_origins}
    if origin not in allowed_origins:
        raise AppError(
            code="AUTH_ORIGIN_INVALID",
            message="Request origin is not permitted.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    fetch_mode = (request.headers.get("Sec-Fetch-Mode") or "").strip().lower()
    if fetch_mode and fetch_mode not in _PERMITTED_FETCH_MODES:
        raise AppError(
            code="AUTH_FETCH_MODE_INVALID",
            message="Unsupported browser fetch mode for authentication endpoint.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    fetch_site = (request.headers.get("Sec-Fetch-Site") or "").strip().lower()
    if fetch_site:
        permitted_sites = (
            _PRODUCTION_FETCH_SITES if settings.app_env == "production" else _DEV_FETCH_SITES
        )
        if fetch_site not in permitted_sites:
            raise AppError(
                code="AUTH_FETCH_SITE_CROSS_SITE",
                message="Cross-site request relationship is not allowed.",
                status_code=status.HTTP_403_FORBIDDEN,
            )

    requested_with = (request.headers.get("X-Requested-With") or "").strip()
    if requested_with != "XMLHttpRequest":
        raise AppError(
            code="CSRF_PROTECTION_FAILED",
            message="Missing or invalid CSRF protection header.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )


def set_refresh_cookie(response: Response, *, token: str, settings: Settings) -> None:
    """Attach the host-only HttpOnly refresh cookie using consistent attributes."""
    max_age = settings.refresh_token_expire_days * 86400
    response.set_cookie(
        key=settings.refresh_cookie_name,
        value=token,
        max_age=max_age,
        path=settings.refresh_cookie_path,
        httponly=True,
        secure=settings.effective_cookie_secure,
        samesite=settings.cookie_samesite,
    )


def clear_refresh_cookie(response: Response, *, settings: Settings) -> None:
    """Clear the host-only refresh cookie using matching path and security flags."""
    response.delete_cookie(
        key=settings.refresh_cookie_name,
        path=settings.refresh_cookie_path,
        httponly=True,
        secure=settings.effective_cookie_secure,
        samesite=settings.cookie_samesite,
    )


def client_identifier(request: Request) -> str:
    """Extract a safe client key for process-local authentication rate limiting."""
    forwarded = (request.headers.get("X-Forwarded-For") or "").split(",")[0].strip()
    if forwarded:
        return forwarded
    return request.client.host if request.client else "unknown"
