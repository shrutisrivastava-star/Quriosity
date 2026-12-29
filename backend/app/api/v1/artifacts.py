"""Authenticated owner-scoped CRUD endpoints for saved quantum circuit artifacts."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.errors import get_request_id
from app.db.models import User
from app.db.session import get_db_session
from app.schemas.artifacts import (
    ArtifactKind,
    CreateArtifactRequest,
    DeleteArtifactData,
    SavedArtifactDetail,
    SavedArtifactListData,
    UpdateArtifactRequest,
)
from app.schemas.common import ApiResponse, ResponseMeta
from app.services.artifact_service import (
    create_owner_artifact,
    delete_owner_artifact,
    get_owner_artifact,
    list_owner_artifacts,
    update_owner_artifact,
)

router = APIRouter(tags=["artifacts"])


@router.get(
    "/me/artifacts",
    response_model=ApiResponse[SavedArtifactListData],
    summary="List authenticated user's saved artifacts",
)
async def get_my_artifacts(
    request: Request,
    response: Response,
    kind: Annotated[ArtifactKind | None, Query()] = None,
    q: Annotated[str | None, Query(max_length=120)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
    current_user: User = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> ApiResponse[SavedArtifactListData]:
    """Return owner-scoped paginated saved artifacts with strict no-store caching."""
    response.headers["Cache-Control"] = "no-store"
    data = await list_owner_artifacts(
        session,
        owner_id=current_user.id,
        kind=kind,
        query=q,
        limit=limit,
        offset=offset,
    )
    return ApiResponse[SavedArtifactListData](
        data=data,
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )


@router.post(
    "/me/artifacts",
    status_code=status.HTTP_201_CREATED,
    response_model=ApiResponse[SavedArtifactDetail],
    summary="Save a new authenticated circuit artifact",
)
async def post_my_artifact(
    body: CreateArtifactRequest,
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> ApiResponse[SavedArtifactDetail]:
    """Validate and create a persistent owned circuit artifact."""
    response.headers["Cache-Control"] = "no-store"
    data = await create_owner_artifact(
        session,
        owner_id=current_user.id,
        body=body,
        settings=request.app.state.settings,
    )
    return ApiResponse[SavedArtifactDetail](
        data=data,
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )


@router.get(
    "/artifacts/{artifact_id}",
    response_model=ApiResponse[SavedArtifactDetail],
    summary="Fetch one owned saved artifact by ID",
)
async def get_artifact(
    artifact_id: str,
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> ApiResponse[SavedArtifactDetail]:
    """Load an owned artifact without revealing non-owned artifact existence."""
    response.headers["Cache-Control"] = "no-store"
    data = await get_owner_artifact(
        session,
        owner_id=current_user.id,
        raw_artifact_id=artifact_id,
    )
    return ApiResponse[SavedArtifactDetail](
        data=data,
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )


@router.patch(
    "/artifacts/{artifact_id}",
    response_model=ApiResponse[SavedArtifactDetail],
    summary="Update or rename an owned artifact with optimistic revision locking",
)
async def patch_artifact(
    artifact_id: str,
    body: UpdateArtifactRequest,
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> ApiResponse[SavedArtifactDetail]:
    """Atomically update an owned artifact if expected_revision matches current DB revision."""
    response.headers["Cache-Control"] = "no-store"
    data = await update_owner_artifact(
        session,
        owner_id=current_user.id,
        raw_artifact_id=artifact_id,
        body=body,
        settings=request.app.state.settings,
    )
    return ApiResponse[SavedArtifactDetail](
        data=data,
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )


@router.delete(
    "/artifacts/{artifact_id}",
    response_model=ApiResponse[DeleteArtifactData],
    summary="Delete an owned saved artifact",
)
async def delete_artifact(
    artifact_id: str,
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> ApiResponse[DeleteArtifactData]:
    """Delete an owned saved artifact cleanly."""
    response.headers["Cache-Control"] = "no-store"
    data = await delete_owner_artifact(
        session,
        owner_id=current_user.id,
        raw_artifact_id=artifact_id,
    )
    return ApiResponse[DeleteArtifactData](
        data=data,
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )
