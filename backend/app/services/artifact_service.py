"""Owner-scoped persistence and optimistic-locking services for saved circuit artifacts."""

from __future__ import annotations

from copy import deepcopy
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from fastapi import status
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.circuits.qiskit_subset import MAX_SOURCE_BYTES, parse_qiskit_subset_to_ir
from app.circuits.schemas import CircuitSummary
from app.circuits.validator import build_circuit_summary, validate_circuit_payload
from app.core.config import Settings
from app.core.errors import AppError
from app.db.models import SavedArtifact
from app.schemas.artifacts import (
    ArtifactKind,
    CodeExperimentPayload,
    CreateArtifactRequest,
    DeleteArtifactData,
    SavedArtifactDetail,
    SavedArtifactListData,
    SavedArtifactSummary,
    UpdateArtifactRequest,
)


def _parse_artifact_uuid(raw_id: str) -> UUID:
    """Fail closed with 404 on malformed IDs so existence/format probes stay uniform."""
    try:
        return UUID(raw_id)
    except ValueError as exc:
        raise AppError(
            code="ARTIFACT_NOT_FOUND",
            message="The requested saved artifact was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        ) from exc


def _validate_circuit_for_storage(
    raw_circuit: object,
    *,
    override_name: str | None,
    settings: Settings,
) -> tuple[dict[str, Any], CircuitSummary]:
    if not isinstance(raw_circuit, dict):
        raise AppError(
            code="CIRCUIT_VALIDATION_FAILED",
            message="Circuit payload must be a valid Canonical Circuit IR object.",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )

    candidate = deepcopy(raw_circuit)
    if override_name is not None:
        candidate["name"] = override_name

    validation, canonical = validate_circuit_payload(
        candidate,
        max_qubits=settings.circuit_max_qubits,
        max_clbits=settings.circuit_max_clbits,
        max_operations=settings.circuit_max_operations,
        max_payload_bytes=settings.circuit_max_payload_bytes,
    )
    if (
        not validation.valid
        or canonical is None
        or validation.normalized_circuit is None
        or validation.summary is None
    ):
        first_err = next((d for d in validation.diagnostics if d.severity == "error"), None)
        raise AppError(
            code="CIRCUIT_VALIDATION_FAILED",
            message=(
                first_err.message
                if first_err is not None
                else "Circuit failed server validation before saving."
            ),
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            details=[d.model_dump() for d in validation.diagnostics],
        )

    return validation.normalized_circuit, validation.summary


def _validate_code_experiment_for_storage(
    raw_code: object,
    *,
    override_name: str | None,
    settings: Settings,
) -> tuple[dict[str, Any], CircuitSummary | None]:
    if not isinstance(raw_code, dict):
        raise AppError(
            code="CODE_EXPERIMENT_INVALID",
            message="Code experiment payload must be a valid JSON object.",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )

    candidate = deepcopy(raw_code)
    if override_name is not None:
        trimmed = override_name.strip()
        if not trimmed:
            raise AppError(
                code="ARTIFACT_NAME_REQUIRED",
                message="Code experiment name cannot be empty.",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )
        candidate["name"] = trimmed

    try:
        parsed = CodeExperimentPayload.model_validate(candidate)
    except ValidationError as exc:
        raise AppError(
            code="CODE_EXPERIMENT_INVALID",
            message="Code experiment fields failed validation.",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            details=[
                {"field": ".".join(str(p) for p in e.get("loc", ())), "message": str(e.get("msg"))}
                for e in exc.errors()
            ],
        ) from exc

    if len(parsed.source.encode("utf-8")) > MAX_SOURCE_BYTES:
        raise AppError(
            code="SUBSET_SOURCE_TOO_LARGE",
            message=f"Code source exceeds {MAX_SOURCE_BYTES} UTF-8 bytes.",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )

    normalized_dict = parsed.model_dump(mode="json")
    subset_outcome = parse_qiskit_subset_to_ir(
        parsed.source,
        max_qubits=settings.circuit_max_qubits,
        max_clbits=settings.circuit_max_clbits,
        max_operations=settings.circuit_max_operations,
        max_payload_bytes=settings.circuit_max_payload_bytes,
        fallback_name=parsed.name,
    )
    summary: CircuitSummary | None = None
    if subset_outcome.valid and subset_outcome.normalized_circuit is not None:
        summary = _derive_summary_from_stored(subset_outcome.normalized_circuit)
    return normalized_dict, summary


def _derive_summary_from_stored(
    payload: dict[str, Any], *, kind: ArtifactKind = "circuit"
) -> CircuitSummary | None:
    if kind == "code":
        src = payload.get("source")
        name = str(payload.get("name") or "Code Experiment")
        if not isinstance(src, str) or not src.strip():
            return None
        parsed = parse_qiskit_subset_to_ir(src, fallback_name=name)
        if not parsed.valid or parsed.normalized_circuit is None:
            return None
        _, canonical = validate_circuit_payload(parsed.normalized_circuit)
        return build_circuit_summary(canonical) if canonical is not None else None
    _, canonical = validate_circuit_payload(payload)
    if canonical is None:
        return None
    return build_circuit_summary(canonical)


def _to_summary(row: SavedArtifact) -> SavedArtifactSummary:
    kind: ArtifactKind = "circuit" if row.kind == "circuit" else "code"
    return SavedArtifactSummary(
        id=row.id,
        kind=kind,
        name=row.name,
        schema_version=row.schema_version,
        revision=row.revision,
        summary=_derive_summary_from_stored(row.payload, kind=kind),
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _to_detail(row: SavedArtifact, summary: CircuitSummary | None = None) -> SavedArtifactDetail:
    kind: ArtifactKind = "circuit" if row.kind == "circuit" else "code"
    resolved_summary = (
        summary if summary is not None else _derive_summary_from_stored(row.payload, kind=kind)
    )
    return SavedArtifactDetail(
        id=row.id,
        kind=kind,
        name=row.name,
        schema_version=row.schema_version,
        revision=row.revision,
        summary=resolved_summary,
        payload=dict(row.payload),
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


async def list_owner_artifacts(
    session: AsyncSession,
    *,
    owner_id: UUID,
    kind: ArtifactKind | None = None,
    query: str | None = None,
    limit: int = 20,
    offset: int = 0,
) -> SavedArtifactListData:
    """List saved artifacts owned exclusively by `owner_id`, ordered newest first."""
    filters = [SavedArtifact.owner_id == owner_id]
    if kind is not None:
        filters.append(SavedArtifact.kind == kind)
    if query is not None and query.strip():
        escaped = query.strip().lower()
        filters.append(func.lower(SavedArtifact.name).contains(escaped, autoescape=True))

    total = int(
        (await session.execute(select(func.count(SavedArtifact.id)).where(*filters))).scalar_one()
    )
    rows = list(
        (
            await session.execute(
                select(SavedArtifact)
                .where(*filters)
                .order_by(SavedArtifact.updated_at.desc(), SavedArtifact.id.desc())
                .limit(limit)
                .offset(offset)
            )
        )
        .scalars()
        .all()
    )
    return SavedArtifactListData(
        items=[_to_summary(row) for row in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


async def create_owner_artifact(
    session: AsyncSession,
    *,
    owner_id: UUID,
    body: CreateArtifactRequest,
    settings: Settings,
) -> SavedArtifactDetail:
    """Validate and persist a new owned artifact (`circuit` IR v1 or `code` experiment)."""
    now = datetime.now(UTC)
    if body.kind == "code":
        raw_code = body.code_experiment if body.code_experiment is not None else body.circuit
        if isinstance(raw_code, CodeExperimentPayload):
            raw_code = raw_code.model_dump(mode="json")
        normalized_payload, summary = _validate_code_experiment_for_storage(
            raw_code,
            override_name=body.name,
            settings=settings,
        )
        row = SavedArtifact(
            owner_id=owner_id,
            kind="code",
            name=str(normalized_payload["name"]),
            schema_version=str(normalized_payload["schema_version"]),
            payload=normalized_payload,
            revision=1,
            created_at=now,
            updated_at=now,
        )
    elif body.kind == "circuit":
        normalized_payload, summary = _validate_circuit_for_storage(
            body.circuit,
            override_name=body.name,
            settings=settings,
        )
        row = SavedArtifact(
            owner_id=owner_id,
            kind="circuit",
            name=str(normalized_payload["name"]),
            schema_version=str(normalized_payload["schema_version"]),
            payload=normalized_payload,
            revision=1,
            created_at=now,
            updated_at=now,
        )
    else:
        raise AppError(
            code="UNSUPPORTED_ARTIFACT_KIND",
            message="Supported artifact kinds are 'circuit' and 'code'.",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )

    session.add(row)
    await session.commit()
    await session.refresh(row)
    return _to_detail(row, summary)


async def get_owner_artifact(
    session: AsyncSession,
    *,
    owner_id: UUID,
    raw_artifact_id: str,
) -> SavedArtifactDetail:
    """Fetch a single saved artifact scoped strictly to `owner_id` (404 otherwise)."""
    artifact_id = _parse_artifact_uuid(raw_artifact_id)
    row = (
        await session.execute(
            select(SavedArtifact).where(
                SavedArtifact.id == artifact_id,
                SavedArtifact.owner_id == owner_id,
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise AppError(
            code="ARTIFACT_NOT_FOUND",
            message="The requested saved artifact was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    return _to_detail(row)


async def update_owner_artifact(
    session: AsyncSession,
    *,
    owner_id: UUID,
    raw_artifact_id: str,
    body: UpdateArtifactRequest,
    settings: Settings,
) -> SavedArtifactDetail:
    """Update or rename an owned artifact atomically with optimistic revision checking."""
    if body.name is None and body.circuit is None and body.code_experiment is None:
        raise AppError(
            code="ARTIFACT_EMPTY_UPDATE",
            message="Provide a new artifact name, updated payload, or both.",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )

    artifact_id = _parse_artifact_uuid(raw_artifact_id)
    row = (
        await session.execute(
            select(SavedArtifact)
            .where(
                SavedArtifact.id == artifact_id,
                SavedArtifact.owner_id == owner_id,
            )
            .with_for_update()
        )
    ).scalar_one_or_none()
    if row is None:
        raise AppError(
            code="ARTIFACT_NOT_FOUND",
            message="The requested saved artifact was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    if row.revision != body.expected_revision:
        raise AppError(
            code="ARTIFACT_REVISION_CONFLICT",
            message=(
                f"This circuit was modified in another session (current revision {row.revision}, "
                f"your draft is based on revision {body.expected_revision})."
            ),
            status_code=status.HTTP_409_CONFLICT,
            details=[
                {"current_revision": row.revision, "expected_revision": body.expected_revision}
            ],
        )

    if row.kind == "code":
        raw_code: object
        if body.code_experiment is not None:
            raw_code = (
                body.code_experiment.model_dump(mode="json")
                if isinstance(body.code_experiment, CodeExperimentPayload)
                else body.code_experiment
            )
        elif body.circuit is not None and isinstance(body.circuit, dict):
            raw_code = body.circuit
        else:
            raw_code = row.payload
        normalized_payload, summary = _validate_code_experiment_for_storage(
            raw_code,
            override_name=body.name,
            settings=settings,
        )
    elif row.kind == "circuit":
        source_circuit = body.circuit if body.circuit is not None else row.payload
        normalized_payload, summary = _validate_circuit_for_storage(
            source_circuit,
            override_name=body.name,
            settings=settings,
        )
    else:
        raise AppError(
            code="UNSUPPORTED_ARTIFACT_KIND",
            message="Unsupported artifact kind.",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )

    row.name = str(normalized_payload["name"])
    row.schema_version = str(normalized_payload["schema_version"])
    row.payload = normalized_payload
    row.revision = row.revision + 1
    row.updated_at = datetime.now(UTC)

    await session.commit()
    await session.refresh(row)
    return _to_detail(row, summary)


async def delete_owner_artifact(
    session: AsyncSession,
    *,
    owner_id: UUID,
    raw_artifact_id: str,
) -> DeleteArtifactData:
    """Delete an owned artifact atomically (404 when missing or owned by another user)."""
    artifact_id = _parse_artifact_uuid(raw_artifact_id)
    row = (
        await session.execute(
            select(SavedArtifact)
            .where(
                SavedArtifact.id == artifact_id,
                SavedArtifact.owner_id == owner_id,
            )
            .with_for_update()
        )
    ).scalar_one_or_none()
    if row is None:
        raise AppError(
            code="ARTIFACT_NOT_FOUND",
            message="The requested saved artifact was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    await session.delete(row)
    await session.commit()
    return DeleteArtifactData(deleted=True, id=artifact_id)
