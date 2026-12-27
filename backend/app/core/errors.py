"""Application errors and global FastAPI exception handlers."""

from __future__ import annotations

import logging
from typing import Any
from uuid import uuid4

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.schemas.common import ApiResponse, ErrorDetail, ResponseMeta

logger = logging.getLogger(__name__)


class AppError(Exception):
    """Typed domain/application error mapped to the standard API envelope."""

    def __init__(
        self,
        *,
        code: str,
        message: str,
        status_code: int = status.HTTP_400_BAD_REQUEST,
        details: list[dict[str, Any]] | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.details = details


def get_request_id(request: Request) -> str:
    """Return the request correlation ID assigned by middleware."""
    request_id = getattr(request.state, "request_id", None)
    if isinstance(request_id, str) and request_id:
        return request_id
    generated = str(uuid4())
    request.state.request_id = generated
    return generated


def build_error_response(
    request: Request,
    *,
    code: str,
    message: str,
    status_code: int,
    details: list[dict[str, Any]] | None = None,
) -> JSONResponse:
    """Serialize a safe, consistent JSON error response."""
    envelope = ApiResponse[None](
        data=None,
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=ErrorDetail(code=code, message=message, details=details),
    )
    response = JSONResponse(
        status_code=status_code,
        content=envelope.model_dump(mode="json"),
    )
    response.headers["X-Request-ID"] = envelope.meta.request_id
    return response


def register_exception_handlers(app: FastAPI) -> None:
    """Register unified exception handlers on the FastAPI app."""

    @app.exception_handler(AppError)
    async def handle_app_error(request: Request, exc: AppError) -> JSONResponse:
        return build_error_response(
            request,
            code=exc.code,
            message=exc.message,
            status_code=exc.status_code,
            details=exc.details,
        )

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_exception(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        code_map = {
            status.HTTP_400_BAD_REQUEST: "BAD_REQUEST",
            status.HTTP_401_UNAUTHORIZED: "UNAUTHORIZED",
            status.HTTP_403_FORBIDDEN: "FORBIDDEN",
            status.HTTP_404_NOT_FOUND: "ROUTE_NOT_FOUND",
            status.HTTP_405_METHOD_NOT_ALLOWED: "METHOD_NOT_ALLOWED",
        }
        code = code_map.get(exc.status_code, f"HTTP_{exc.status_code}")
        message = str(exc.detail) if isinstance(exc.detail, str) else "Request failed."
        if exc.status_code == status.HTTP_404_NOT_FOUND and message == "Not Found":
            message = f"The requested endpoint '{request.url.path}' was not found."
        return build_error_response(
            request,
            code=code,
            message=message,
            status_code=exc.status_code,
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        request: Request,
        exc: RequestValidationError,
    ) -> JSONResponse:
        safe_details: list[dict[str, Any]] = []
        for err in exc.errors():
            location = ".".join(str(part) for part in err.get("loc", ()))
            safe_details.append(
                {
                    "field": location,
                    "reason": str(err.get("type", "invalid")),
                    "message": str(err.get("msg", "Invalid value.")),
                }
            )
        return build_error_response(
            request,
            code="VALIDATION_ERROR",
            message="Request validation failed.",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            details=safe_details,
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled server error for request_id=%s", get_request_id(request))
        return build_error_response(
            request,
            code="INTERNAL_SERVER_ERROR",
            message="An unexpected internal server error occurred.",
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )
