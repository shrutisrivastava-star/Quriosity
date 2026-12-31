"""Authenticated simulation job lifecycle and curated Code Lab example endpoints."""

from __future__ import annotations

import time
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.errors import get_request_id
from app.db.models import User
from app.db.session import get_db_session
from app.schemas.common import ApiResponse, ResponseMeta
from app.schemas.simulation import (
    CodeLabExamplesData,
    CreateSimulationRunRequest,
    SimulationRunDetail,
    SimulationRunListData,
)
from app.services.simulation_service import (
    cancel_owner_simulation_run,
    get_owner_simulation_run,
    list_owner_simulation_runs,
    load_code_lab_examples,
    submit_simulation_run,
)

router = APIRouter(tags=["simulation"])


@router.get(
    "/code-lab/examples",
    response_model=ApiResponse[CodeLabExamplesData],
    summary="List curated educational Code Lab Qiskit-subset examples",
)
async def get_code_lab_examples(request: Request) -> ApiResponse[CodeLabExamplesData]:
    """Return curated Code Lab starter programs grounded in canonical IR and Aer."""
    return ApiResponse[CodeLabExamplesData](
        data=load_code_lab_examples(),
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )


@router.post(
    "/simulation-runs",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=ApiResponse[SimulationRunDetail],
    summary="Submit an asynchronous Qiskit Aer simulation run",
)
async def post_simulation_run(
    body: CreateSimulationRunRequest,
    request: Request,
    response: Response,
    idempotency_key_header: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
    current_user: User = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> ApiResponse[SimulationRunDetail]:
    """Validate input snapshot, enforce quotas/worker health, and enqueue a simulation run."""
    response.headers["Cache-Control"] = "no-store"
    resolved_key = body.idempotency_key or (
        idempotency_key_header.strip() if idempotency_key_header else None
    )
    normalized_body = (
        body.model_copy(update={"idempotency_key": resolved_key[:128]}) if resolved_key else body
    )
    detail, created = await submit_simulation_run(
        session,
        owner_id=current_user.id,
        body=normalized_body,
        settings=request.app.state.settings,
        now_monotonic=time.monotonic(),
    )
    if not created:
        response.status_code = status.HTTP_200_OK
    return ApiResponse[SimulationRunDetail](
        data=detail,
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )


@router.get(
    "/simulation-runs",
    response_model=ApiResponse[SimulationRunListData],
    summary="List owner-scoped simulation execution history",
)
async def get_my_simulation_runs(
    request: Request,
    response: Response,
    source_artifact_id: Annotated[UUID | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
    current_user: User = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> ApiResponse[SimulationRunListData]:
    """List persisted simulation runs belonging strictly to the authenticated learner."""
    response.headers["Cache-Control"] = "no-store"
    data = await list_owner_simulation_runs(
        session,
        owner_id=current_user.id,
        source_artifact_id=source_artifact_id,
        limit=limit,
        offset=offset,
    )
    return ApiResponse[SimulationRunListData](
        data=data,
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )


@router.get(
    "/simulation-runs/{run_id}",
    response_model=ApiResponse[SimulationRunDetail],
    summary="Fetch status and bounded normalized output of one owned simulation run",
)
async def get_simulation_run(
    run_id: str,
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> ApiResponse[SimulationRunDetail]:
    """Poll run status or fetch normalized result for the authenticated run owner."""
    response.headers["Cache-Control"] = "no-store"
    data = await get_owner_simulation_run(
        session,
        owner_id=current_user.id,
        raw_run_id=run_id,
    )
    return ApiResponse[SimulationRunDetail](
        data=data,
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )


@router.post(
    "/simulation-runs/{run_id}/cancel",
    response_model=ApiResponse[SimulationRunDetail],
    summary="Cancel a queued or running owned simulation job",
)
async def cancel_simulation_run(
    run_id: str,
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> ApiResponse[SimulationRunDetail]:
    """Cancel a queued job immediately or flag an in-flight job for hard termination."""
    response.headers["Cache-Control"] = "no-store"
    data = await cancel_owner_simulation_run(
        session,
        owner_id=current_user.id,
        raw_run_id=run_id,
    )
    return ApiResponse[SimulationRunDetail](
        data=data,
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )
