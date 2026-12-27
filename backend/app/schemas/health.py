"""Health check response schemas."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel


class LivenessData(BaseModel):
    """Payload returned by the liveness probe."""

    status: Literal["alive"] = "alive"
    service: str


class DependencyCheck(BaseModel):
    """Status of a single dependency evaluated by readiness."""

    status: Literal["ok", "unavailable", "not_configured"]
    required: bool
    detail: str | None = None
    latency_ms: float | None = None


class ReadinessData(BaseModel):
    """Payload returned by the readiness probe."""

    status: Literal["ready", "not_ready"]
    service: str
    environment: str
    dependencies: dict[str, DependencyCheck]
