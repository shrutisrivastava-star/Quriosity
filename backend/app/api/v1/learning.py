"""Learning Academy curriculum and authenticated learner progress API endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Body, Depends, Query, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.errors import get_request_id
from app.db.models import User
from app.db.session import get_db_session
from app.schemas.common import ApiResponse, ResponseMeta
from app.schemas.learning import (
    CourseDetailData,
    CourseListData,
    LessonCompletionData,
    LessonCompletionRequest,
    LessonDetailData,
    UserProgressData,
)
from app.services.learning_service import (
    get_published_course_detail,
    get_published_lesson_detail,
    get_user_progress,
    list_published_courses,
    set_lesson_completion,
)

router = APIRouter(tags=["learning"])


@router.get(
    "/courses",
    response_model=ApiResponse[CourseListData],
    summary="List published Learning Academy courses",
)
async def get_courses(
    request: Request,
    response: Response,
    difficulty: str | None = Query(
        default=None,
        description="Optional filter: beginner, intermediate, or advanced.",
    ),
    q: str | None = Query(
        default=None,
        max_length=120,
        description="Optional search query across course title, description, and topics.",
    ),
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> ApiResponse[CourseListData]:
    """Return active published courses without full lesson bodies."""
    ttl = getattr(request.app.state.settings, "curriculum_cache_ttl_seconds", 0.0)
    data = await list_published_courses(
        session, difficulty=difficulty, query=q, cache_ttl_seconds=ttl
    )
    response.headers["Cache-Control"] = "public, max-age=0, must-revalidate"
    response.headers["ETag"] = f'W/"curriculum-gen-{data.curriculum_generation}"'
    return ApiResponse[CourseListData](
        data=data,
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )


@router.get(
    "/courses/{course_id}",
    response_model=ApiResponse[CourseDetailData],
    summary="Get published course overview and ordered lessons",
)
async def get_course(
    course_id: str,
    request: Request,
    response: Response,
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> ApiResponse[CourseDetailData]:
    """Resolve a published course by stable identifier or slug."""
    ttl = getattr(request.app.state.settings, "curriculum_cache_ttl_seconds", 0.0)
    data = await get_published_course_detail(session, course_id, cache_ttl_seconds=ttl)
    response.headers["Cache-Control"] = "public, max-age=0, must-revalidate"
    response.headers["ETag"] = f'W/"curriculum-gen-{data.curriculum_generation}"'
    return ApiResponse[CourseDetailData](
        data=data,
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )


@router.get(
    "/lessons/{lesson_id}",
    response_model=ApiResponse[LessonDetailData],
    summary="Read a published public lesson",
)
async def get_lesson(
    lesson_id: str,
    request: Request,
    response: Response,
    course: str | None = Query(
        default=None,
        max_length=120,
        description="Optional parent course ID or slug to disambiguate slug lookups.",
    ),
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> ApiResponse[LessonDetailData]:
    """Resolve an active published lesson by stable identifier or slug."""
    ttl = getattr(request.app.state.settings, "curriculum_cache_ttl_seconds", 0.0)
    data = await get_published_lesson_detail(
        session, lesson_id, course_ref=course, cache_ttl_seconds=ttl
    )
    response.headers["Cache-Control"] = "public, max-age=0, must-revalidate"
    response.headers["ETag"] = f'W/"curriculum-gen-{data.curriculum_generation}"'
    return ApiResponse[LessonDetailData](
        data=data,
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )


@router.put(
    "/lessons/{lesson_id}/completion",
    response_model=ApiResponse[LessonCompletionData],
    summary="Mark the authenticated learner's lesson complete (idempotent, canonical lesson ID)",
)
async def put_lesson_completion(
    lesson_id: str,
    request: Request,
    response: Response,
    course: str | None = Query(
        default=None,
        max_length=120,
        description="Optional parent course ID or slug constraint.",
    ),
    body: LessonCompletionRequest | None = Body(default=None),  # noqa: B008
    current_user: User = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> ApiResponse[LessonCompletionData]:
    """Explicitly persist lesson completion for the authenticated learner by canonical ID."""
    response.headers["Cache-Control"] = "no-store"
    completed = body.completed if body is not None else True
    data = await set_lesson_completion(
        session,
        user_id=current_user.id,
        lesson_ref=lesson_id,
        completed=completed,
        course_ref=course,
    )
    return ApiResponse[LessonCompletionData](
        data=data,
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )


@router.get(
    "/me/progress",
    response_model=ApiResponse[UserProgressData],
    summary="Return authenticated learner's lesson and course completion totals",
)
async def get_my_progress(
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> ApiResponse[UserProgressData]:
    """Compute authoritative progress totals strictly from active published curriculum."""
    response.headers["Cache-Control"] = "no-store"
    data = await get_user_progress(session, user_id=current_user.id)
    return ApiResponse[UserProgressData](
        data=data,
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )
