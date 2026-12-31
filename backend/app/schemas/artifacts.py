"""Pydantic API schemas for owner-scoped saved quantum circuit artifacts."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.circuits.schemas import CircuitSummary

ArtifactKind = Literal["circuit", "code"]


class CodeExperimentPayload(BaseModel):
    """Validated payload schema stored for `kind='code'` saved experiments."""

    schema_version: Literal["1.0"] = "1.0"
    name: str = Field(min_length=1, max_length=120)
    source: str = Field(max_length=16_384)
    preferred_mode: Literal["shot_based", "statevector", "validation_only"] = "shot_based"
    preferred_shots: int = Field(default=1024, ge=1, le=8192)
    pre_measurement_statevector: bool = False


class CreateArtifactRequest(BaseModel):
    """Create a persistent owner-scoped artifact (`circuit` IR v1 or `code` experiment)."""

    kind: ArtifactKind = "circuit"
    name: str | None = Field(default=None, max_length=120)
    circuit: Any = None
    code_experiment: CodeExperimentPayload | dict[str, Any] | None = None


class UpdateArtifactRequest(BaseModel):
    """Update or rename an owned artifact with optimistic revision locking."""

    expected_revision: int = Field(ge=1)
    name: str | None = Field(default=None, max_length=120)
    circuit: Any = None
    code_experiment: CodeExperimentPayload | dict[str, Any] | None = None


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
