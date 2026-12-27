"""Standard API response envelope schemas."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from pydantic import BaseModel, Field


class ErrorDetail(BaseModel):
    """Machine-readable and user-safe error payload."""

    code: str = Field(..., description="Stable uppercase error code.")
    message: str = Field(..., description="Human-readable error message.")
    details: list[dict[str, Any]] | None = Field(
        default=None,
        description="Optional structured field-level context.",
    )


class ResponseMeta(BaseModel):
    """Metadata returned with every API response."""

    request_id: str = Field(..., description="Correlation identifier for this request.")
    timestamp: str = Field(
        default_factory=lambda: datetime.now(UTC).isoformat(),
        description="ISO 8601 UTC response timestamp.",
    )


class ApiResponse[T](BaseModel):
    """Consistent envelope shared across success and error responses."""

    data: T | None = None
    meta: ResponseMeta
    error: ErrorDetail | None = None
