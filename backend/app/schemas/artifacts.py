"""Pydantic API schemas for owner-scoped saved quantum circuit artifacts."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.circuits.schemas import CircuitSummary

ArtifactKind = Literal["circuit", "code"]


class CreateArtifactRequest(BaseModel):
    """Create a persistent owner-scoped artifact (circuit IR v1 in Phase 2)."""

    kind: ArtifactKind = "circuit"
    name: str | None = Field(default=None, max_length=120)
    circuit: Any = None


class UpdateArtifactRequest(BaseModel):
    """Update or rename an owned artifact with optimistic revision locking."""

    expected_revision: int = Field(ge=1)
    name: str | None = Field(default=None, max_length=120)
    circuit: Any = None


class SavedArtifactSummary(BaseModel):
    """Workspace listing metadata for one owned artifact (omits full payload)."""

    id: UUID
    kind: ArtifactKind
    name: str
    schema_version: str
    revision: int
    summary: CircuitSummary | None = None
    created_at: datetime
    updated_at: datetime


class SavedArtifactDetail(SavedArtifactSummary):
    """Complete saved artifact including canonical persisted IR payload."""

    payload: dict[str, Any]


class SavedArtifactListData(BaseModel):
    """Paginated response for `GET /api/v1/me/artifacts`."""

    items: list[SavedArtifactSummary]
    total: int
    limit: int
    offset: int


class DeleteArtifactData(BaseModel):
    """Confirmation payload for `DELETE /api/v1/artifacts/{id}`."""

    deleted: bool = True
    id: UUID
