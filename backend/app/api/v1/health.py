"""Liveness and readiness endpoints."""

from __future__ import annotations

import inspect
from collections.abc import Awaitable, Callable

from fastapi import APIRouter, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.config import Settings
from app.core.errors import get_request_id
from app.db.health import check_database_health
from app.schemas.common import ApiResponse, ErrorDetail, ResponseMeta
from app.schemas.health import DependencyCheck, LivenessData, ReadinessData

ReadinessCheck = Callable[[], DependencyCheck | Awaitable[DependencyCheck]]

router = APIRouter(prefix="/health", tags=["health"])


async def _resolve_check(checker: ReadinessCheck) -> DependencyCheck:
    result = checker()
    if inspect.isawaitable(result):
        return await result
    return result


@router.get(
    "/live",
    response_model=ApiResponse[LivenessData],
    summary="Process liveness probe",
)
async def get_liveness(request: Request) -> ApiResponse[LivenessData]:
    """Return HTTP 200 whenever the FastAPI process is alive; never queries the database."""
    settings: Settings = request.app.state.settings
    return ApiResponse[LivenessData](
        data=LivenessData(status="alive", service=settings.service_name),
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )


@router.get(
    "/ready",
    response_model=ApiResponse[ReadinessData],
    summary="Dependency readiness probe",
)
async def get_readiness(request: Request) -> JSONResponse:
    """Evaluate readiness against dependencies required by current configuration."""
    settings: Settings = request.app.state.settings
    custom_checks: dict[str, ReadinessCheck] = request.app.state.readiness_checks
    engine: AsyncEngine | None = getattr(request.app.state, "db_engine", None)

    dependencies: dict[str, DependencyCheck] = {}
    if "database" in custom_checks:
        dependencies["database"] = await _resolve_check(custom_checks["database"])
    else:
        dependencies["database"] = await check_database_health(settings, engine)

    for name, checker in custom_checks.items():
        if name != "database":
            dependencies[name] = await _resolve_check(checker)

    not_ready = any(dep.required and dep.status != "ok" for dep in dependencies.values())

    payload = ReadinessData(
        status="not_ready" if not_ready else "ready",
        service=settings.service_name,
        environment=settings.app_env,
        dependencies=dependencies,
    )

    error = (
        ErrorDetail(
            code="SERVICE_NOT_READY",
            message="One or more required dependencies are unavailable.",
        )
        if not_ready
        else None
    )

    envelope = ApiResponse[ReadinessData](
        data=payload,
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=error,
    )
    response = JSONResponse(
        status_code=(status.HTTP_503_SERVICE_UNAVAILABLE if not_ready else status.HTTP_200_OK),
        content=envelope.model_dump(mode="json"),
    )
    response.headers["X-Request-ID"] = envelope.meta.request_id
    return response
