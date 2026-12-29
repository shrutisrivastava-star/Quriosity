"""Domain services for Learning Academy curriculum reads and persistent learner progress."""

from __future__ import annotations

import threading
import time
from collections import OrderedDict
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from fastapi import status
from sqlalchemy import and_, delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.db.models import (
    Course,
    CurriculumSyncState,
    CurriculumVersion,
    Lesson,
    LessonCompletion,
    Section,
)
from app.schemas.learning import (
    CourseBreadcrumbRef,
    CourseDetailData,
    CourseListData,
    CourseProgressSummary,
    CourseSummary,
    DifficultyLevel,
    LessonCompletionData,
    LessonDetailData,
    LessonNavRef,
    LessonSummary,
    SectionBreadcrumbRef,
    SectionDetail,
    UserProgressData,
)


def _eligible_course_filters() -> tuple[Any, ...]:
    """Courses visible in the public Learning Academy."""
    return (Course.is_published.is_(True), Course.is_retired.is_(False))


def _eligible_section_filters() -> tuple[Any, ...]:
    """Sections visible in the public Learning Academy."""
    return (Section.is_published.is_(True), Section.is_retired.is_(False))


def _eligible_lesson_filters() -> tuple[Any, ...]:
    """Lessons visible in the public Learning Academy (published, active, public)."""
    return (
        Lesson.is_published.is_(True),
        Lesson.is_retired.is_(False),
        Lesson.is_public.is_(True),
    )


def _as_difficulty(value: str) -> DifficultyLevel:
    if value in ("beginner", "intermediate", "advanced"):
        return value  # type: ignore[return-value]
    return "beginner"


_MAX_CACHE_ENTRIES = 256
_CACHE_LOCK = threading.Lock()
_PUBLIC_CURRICULUM_CACHE: OrderedDict[tuple[object, ...], tuple[float, Any]] = OrderedDict()


def invalidate_public_curriculum_cache() -> None:
    """Clear all cached public curriculum responses (called on sync mutations/tests)."""
    with _CACHE_LOCK:
        _PUBLIC_CURRICULUM_CACHE.clear()


def _session_cache_scope(session: AsyncSession) -> int:
    try:
        return id(session.get_bind())
    except Exception:
        return 0


async def _get_curriculum_generation(session: AsyncSession) -> int:
    """Read committed database curriculum generation so caches never serve stale visibility."""
    value = (
        await session.execute(
            select(CurriculumSyncState.generation).where(CurriculumSyncState.id == 1)
        )
    ).scalar_one_or_none()
    return int(value) if value is not None else 0


def _cache_get(key: tuple[object, ...], ttl_seconds: float) -> Any | None:
    if ttl_seconds <= 0:
        return None
    now = time.monotonic()
    with _CACHE_LOCK:
        entry = _PUBLIC_CURRICULUM_CACHE.get(key)
        if entry is None:
            return None
        expires_at, payload = entry
        if expires_at <= now:
            _PUBLIC_CURRICULUM_CACHE.pop(key, None)
            return None
        _PUBLIC_CURRICULUM_CACHE.move_to_end(key)
        return payload


def _cache_set(key: tuple[object, ...], payload: Any, ttl_seconds: float) -> None:
    if ttl_seconds <= 0:
        return
    expires_at = time.monotonic() + ttl_seconds
    with _CACHE_LOCK:
        _PUBLIC_CURRICULUM_CACHE[key] = (expires_at, payload)
        _PUBLIC_CURRICULUM_CACHE.move_to_end(key)
        while len(_PUBLIC_CURRICULUM_CACHE) > _MAX_CACHE_ENTRIES:
            _PUBLIC_CURRICULUM_CACHE.popitem(last=False)


async def _resolve_eligible_course(
    session: AsyncSession,
    course_ref: str,
) -> Course | None:
    """Resolve an active published course preferring canonical ID over slug."""
    by_id = (
        await session.execute(select(Course).where(Course.id == course_ref))
    ).scalar_one_or_none()
    if by_id is not None:
        if by_id.is_published and not by_id.is_retired:
            return by_id
        return None
    return (
        await session.execute(
            select(Course).where(Course.slug == course_ref, *_eligible_course_filters())
        )
    ).scalar_one_or_none()


def _compute_course_completed(
    *,
    completed_required_count: int,
    total_required_count: int,
) -> bool:
    """Explicit completion rule: zero active required lessons does NOT count as completed."""
    return total_required_count > 0 and completed_required_count == total_required_count


async def list_published_courses(
    session: AsyncSession,
    *,
    difficulty: str | None = None,
    query: str | None = None,
    cache_ttl_seconds: float = 0.0,
) -> CourseListData:
    """List active published courses via one single SQL query (zero N+1 / minimal WAN RTT)."""
    norm_diff = difficulty.strip().lower() if difficulty else None
    norm_q = query.strip().lower() if query else None

    generation = await _get_curriculum_generation(session) if cache_ttl_seconds > 0 else 1
    cache_key = (
        _session_cache_scope(session),
        "courses",
        generation,
        norm_diff or "",
        norm_q or "",
    )
    cached = _cache_get(cache_key, cache_ttl_seconds)
    if cached is not None:
        return cached  # type: ignore[no-any-return]

    active_ver_sq = (
        select(CurriculumVersion.version)
        .where(CurriculumVersion.is_active.is_(True))
        .limit(1)
        .scalar_subquery()
    )
    stmt = (
        select(
            active_ver_sq.label("active_version"),
            Course,
            Section.id.label("section_id"),
            Section.sort_order.label("section_sort_order"),
            Lesson.id.label("lesson_id"),
            Lesson.slug.label("lesson_slug"),
            Lesson.sort_order.label("lesson_sort_order"),
            Lesson.is_required.label("lesson_is_required"),
            Lesson.has_interactive_demo.label("lesson_has_demo"),
        )
        .select_from(Course)
        .outerjoin(
            Section,
            and_(Section.course_id == Course.id, *_eligible_section_filters()),
        )
        .outerjoin(
            Lesson,
            and_(
                Lesson.section_id == Section.id,
                Lesson.course_id == Course.id,
                *_eligible_lesson_filters(),
            ),
        )
        .where(*_eligible_course_filters())
        .order_by(
            Course.sort_order.asc(),
            Course.id.asc(),
            Section.sort_order.asc(),
            Lesson.sort_order.asc(),
            Lesson.id.asc(),
        )
    )
    rows = list((await session.execute(stmt)).all())
    if not rows:
        empty = CourseListData(
            courses=[],
            curriculum_version=None,
            curriculum_generation=generation,
            total_courses=0,
            total_lessons=0,
            total_required_lessons=0,
        )
        _cache_set(cache_key, empty, cache_ttl_seconds)
        return empty

    active_version: str | None = rows[0].active_version
    courses_map: dict[str, Course] = {}
    lessons_by_course: dict[str, list[tuple[str, str, str, int, int, bool, bool]]] = {}

    for row in rows:
        course = row.Course
        if course.id not in courses_map:
            courses_map[course.id] = course
            lessons_by_course[course.id] = []
        if row.section_id is not None and row.lesson_id is not None:
            lessons_by_course[course.id].append(
                (
                    row.lesson_id,
                    row.section_id,
                    row.lesson_slug,
                    row.section_sort_order,
                    row.lesson_sort_order,
                    bool(row.lesson_is_required),
                    bool(row.lesson_has_demo),
                )
            )

    total_lessons_all = 0
    total_required_all = 0
    summaries: list[CourseSummary] = []

    for course in courses_map.values():
        ordered_lessons = sorted(
            lessons_by_course[course.id],
            key=lambda item: (item[3], item[4], item[0]),
        )
        lesson_count = len(ordered_lessons)
        required_count = sum(1 for item in ordered_lessons if item[5])
        demo_count = sum(1 for item in ordered_lessons if item[6])
        active_nonempty_section_count = len({item[1] for item in ordered_lessons})
        total_lessons_all += lesson_count
        total_required_all += required_count

        if norm_diff and course.difficulty != norm_diff:
            continue
        if norm_q:
            haystack = " ".join(
                [
                    course.title,
                    course.subtitle or "",
                    course.description,
                    course.difficulty,
                    " ".join(course.topics),
                ]
            ).lower()
            if norm_q not in haystack:
                continue

        summaries.append(
            CourseSummary(
                id=course.id,
                slug=course.slug,
                title=course.title,
                subtitle=course.subtitle,
                description=course.description,
                difficulty=_as_difficulty(course.difficulty),
                topics=list(course.topics),
                prerequisites=list(course.prerequisites),
                estimated_minutes=course.estimated_minutes,
                sort_order=course.sort_order,
                section_count=active_nonempty_section_count,
                lesson_count=lesson_count,
                required_lesson_count=required_count,
                interactive_demo_count=demo_count,
                first_lesson_slug=ordered_lessons[0][2] if ordered_lessons else None,
                curriculum_version=course.curriculum_version,
            )
        )

    result = CourseListData(
        courses=summaries,
        curriculum_version=active_version,
        curriculum_generation=generation,
        total_courses=len(courses_map),
        total_lessons=total_lessons_all,
        total_required_lessons=total_required_all,
    )
    _cache_set(cache_key, result, cache_ttl_seconds)
    return result


async def get_published_course_detail(
    session: AsyncSession,
    course_ref: str,
    *,
    cache_ttl_seconds: float = 0.0,
) -> CourseDetailData:
    """Return an active published course with ordered sections and lesson summaries."""
    generation = await _get_curriculum_generation(session) if cache_ttl_seconds > 0 else 1
    cache_key = (_session_cache_scope(session), "course", generation, course_ref)
    cached = _cache_get(cache_key, cache_ttl_seconds)
    if cached is not None:
        return cached  # type: ignore[no-any-return]

    course = await _resolve_eligible_course(session, course_ref)
    if course is None:
        raise AppError(
            code="COURSE_NOT_FOUND",
            message="The requested course was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    joined_rows = list(
        (
            await session.execute(
                select(
                    Section,
                    Lesson.id.label("lesson_id"),
                    Lesson.slug.label("lesson_slug"),
                    Lesson.title.label("lesson_title"),
                    Lesson.summary.label("lesson_summary"),
                    Lesson.difficulty.label("lesson_difficulty"),
                    Lesson.estimated_minutes.label("lesson_minutes"),
                    Lesson.sort_order.label("lesson_sort_order"),
                    Lesson.is_required.label("lesson_is_required"),
                    Lesson.is_public.label("lesson_is_public"),
                    Lesson.has_interactive_demo.label("lesson_has_demo"),
                    Lesson.topics.label("lesson_topics"),
                )
                .select_from(Section)
                .outerjoin(
                    Lesson,
                    and_(
                        Lesson.section_id == Section.id,
                        Lesson.course_id == course.id,
                        *_eligible_lesson_filters(),
                    ),
                )
                .where(Section.course_id == course.id, *_eligible_section_filters())
                .order_by(
                    Section.sort_order.asc(),
                    Section.id.asc(),
                    Lesson.sort_order.asc(),
                    Lesson.id.asc(),
                )
            )
        ).all()
    )

    sections_map: dict[str, Section] = {}
    lessons_by_section: dict[str, list[LessonSummary]] = {}
    lesson_count = 0
    required_count = 0
    for row in joined_rows:
        sec = row.Section
        if sec.id not in sections_map:
            sections_map[sec.id] = sec
            lessons_by_section[sec.id] = []
        if row.lesson_id is not None:
            lessons_by_section[sec.id].append(
                LessonSummary(
                    id=row.lesson_id,
                    slug=row.lesson_slug,
                    title=row.lesson_title,
                    summary=row.lesson_summary,
                    difficulty=_as_difficulty(row.lesson_difficulty),
                    estimated_minutes=row.lesson_minutes,
                    sort_order=row.lesson_sort_order,
                    is_required=row.lesson_is_required,
                    is_public=row.lesson_is_public,
                    has_interactive_demo=row.lesson_has_demo,
                    topics=list(row.lesson_topics),
                )
            )
            lesson_count += 1
            if row.lesson_is_required:
                required_count += 1

    detail = CourseDetailData(
        id=course.id,
        slug=course.slug,
        title=course.title,
        subtitle=course.subtitle,
        description=course.description,
        difficulty=_as_difficulty(course.difficulty),
        topics=list(course.topics),
        prerequisites=list(course.prerequisites),
        learning_outcomes=list(course.learning_outcomes),
        estimated_minutes=course.estimated_minutes,
        sort_order=course.sort_order,
        curriculum_version=course.curriculum_version,
        curriculum_generation=generation,
        lesson_count=lesson_count,
        required_lesson_count=required_count,
        sections=[
            SectionDetail(
                id=s.id,
                slug=s.slug,
                title=s.title,
                description=s.description,
                sort_order=s.sort_order,
                lessons=lessons_by_section[s.id],
            )
            for s in sections_map.values()
            if lessons_by_section[s.id]
        ],
    )
    _cache_set(cache_key, detail, cache_ttl_seconds)
    return detail


async def get_published_lesson_detail(
    session: AsyncSession,
    lesson_ref: str,
    *,
    course_ref: str | None = None,
    cache_ttl_seconds: float = 0.0,
) -> LessonDetailData:
    """Return one active published public lesson plus neighboring published prev/next links.

    Resolution avoids ID-vs-slug and cross-course ambiguity:
    1. Canonical globally unique `Lesson.id` is checked first. If present in DB but
       ineligible or belonging to a different parent `course_ref`, fail 404 (no slug fallback).
    2. Otherwise resolve by `Lesson.slug` among eligible lessons. When `course_ref` is
       omitted and multiple published courses share the slug, fail 409 `LESSON_SLUG_AMBIGUOUS`.
    """
    generation = await _get_curriculum_generation(session) if cache_ttl_seconds > 0 else 1
    cache_key = (_session_cache_scope(session), "lesson", generation, lesson_ref, course_ref or "")
    cached = _cache_get(cache_key, cache_ttl_seconds)
    if cached is not None:
        return cached  # type: ignore[no-any-return]
    target_course: Course | None = None
    if course_ref:
        target_course = await _resolve_eligible_course(session, course_ref)
        if target_course is None:
            raise AppError(
                code="LESSON_NOT_FOUND",
                message="The requested lesson was not found.",
                status_code=status.HTTP_404_NOT_FOUND,
            )

    id_row = (
        await session.execute(
            select(Lesson, Course, Section)
            .join(Course, Course.id == Lesson.course_id)
            .join(Section, Section.id == Lesson.section_id)
            .where(Lesson.id == lesson_ref)
        )
    ).first()

    if id_row is not None:
        lesson, course, section = id_row
        is_eligible = (
            lesson.is_published
            and not lesson.is_retired
            and lesson.is_public
            and course.is_published
            and not course.is_retired
            and section.is_published
            and not section.is_retired
        )
        if not is_eligible or (target_course is not None and course.id != target_course.id):
            raise AppError(
                code="LESSON_NOT_FOUND",
                message="The requested lesson was not found.",
                status_code=status.HTTP_404_NOT_FOUND,
            )
    else:
        slug_stmt = (
            select(Lesson, Course, Section)
            .join(Course, Course.id == Lesson.course_id)
            .join(Section, Section.id == Lesson.section_id)
            .where(
                Lesson.slug == lesson_ref,
                *_eligible_lesson_filters(),
                *_eligible_course_filters(),
                *_eligible_section_filters(),
            )
        )
        if target_course is not None:
            slug_stmt = slug_stmt.where(Lesson.course_id == target_course.id)

        rows = list((await session.execute(slug_stmt)).all())
        if not rows:
            raise AppError(
                code="LESSON_NOT_FOUND",
                message="The requested lesson was not found.",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if len(rows) > 1:
            raise AppError(
                code="LESSON_SLUG_AMBIGUOUS",
                message=(
                    "Multiple published lessons share this slug; specify a parent course "
                    "or request the canonical lesson ID."
                ),
                status_code=status.HTTP_409_CONFLICT,
            )
        lesson, course, section = rows[0]

    # Query ordered published sibling lessons in this course for safe prev/next navigation.
    nav_stmt = (
        select(
            Lesson.id,
            Lesson.slug,
            Lesson.title,
            Section.title.label("section_title"),
            Section.sort_order.label("section_order"),
            Lesson.sort_order.label("lesson_order"),
        )
        .join(Section, Section.id == Lesson.section_id)
        .where(
            Lesson.course_id == course.id,
            *_eligible_lesson_filters(),
            *_eligible_section_filters(),
        )
        .order_by(Section.sort_order.asc(), Lesson.sort_order.asc(), Lesson.id.asc())
    )
    nav_rows = list((await session.execute(nav_stmt)).all())

    idx = next((i for i, nr in enumerate(nav_rows) if nr.id == lesson.id), -1)
    prev_ref: LessonNavRef | None = None
    next_ref: LessonNavRef | None = None
    if idx > 0:
        p = nav_rows[idx - 1]
        prev_ref = LessonNavRef(id=p.id, slug=p.slug, title=p.title, section_title=p.section_title)
    if idx >= 0 and idx + 1 < len(nav_rows):
        n = nav_rows[idx + 1]
        next_ref = LessonNavRef(id=n.id, slug=n.slug, title=n.title, section_title=n.section_title)

    detail = LessonDetailData(
        id=lesson.id,
        slug=lesson.slug,
        title=lesson.title,
        summary=lesson.summary,
        difficulty=_as_difficulty(lesson.difficulty),
        estimated_minutes=lesson.estimated_minutes,
        sort_order=lesson.sort_order,
        is_required=lesson.is_required,
        is_public=lesson.is_public,
        has_interactive_demo=lesson.has_interactive_demo,
        topics=list(lesson.topics),
        prerequisites=list(lesson.prerequisites),
        learning_objectives=list(lesson.learning_objectives),
        sources=list(lesson.sources),
        content_blocks=list(lesson.content_blocks),
        curriculum_version=lesson.curriculum_version,
        curriculum_generation=generation,
        course=CourseBreadcrumbRef(
            id=course.id,
            slug=course.slug,
            title=course.title,
            difficulty=_as_difficulty(course.difficulty),
        ),
        section=SectionBreadcrumbRef(
            id=section.id,
            slug=section.slug,
            title=section.title,
        ),
        previous_lesson=prev_ref,
        next_lesson=next_ref,
    )
    _cache_set(cache_key, detail, cache_ttl_seconds)
    return detail


async def set_lesson_completion(
    session: AsyncSession,
    *,
    user_id: UUID,
    lesson_ref: str,
    completed: bool = True,
    course_ref: str | None = None,
) -> LessonCompletionData:
    """Idempotently mark/unmark an active published lesson complete using canonical Lesson.id."""
    stmt = (
        select(Lesson, Course)
        .join(Course, Course.id == Lesson.course_id)
        .join(Section, Section.id == Lesson.section_id)
        .where(
            Lesson.id == lesson_ref,
            *_eligible_lesson_filters(),
            *_eligible_course_filters(),
            *_eligible_section_filters(),
        )
    )
    if course_ref is not None:
        target_course = await _resolve_eligible_course(session, course_ref)
        if target_course is None:
            raise AppError(
                code="LESSON_NOT_FOUND",
                message="The requested lesson was not found or is not published.",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        stmt = stmt.where(Lesson.course_id == target_course.id)

    row = (await session.execute(stmt)).first()
    if row is None:
        raise AppError(
            code="LESSON_NOT_FOUND",
            message="The requested lesson was not found or is not published.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    lesson, course = row
    completed_at: datetime | None = None

    if completed:
        insert_stmt = (
            pg_insert(LessonCompletion)
            .values(
                user_id=user_id,
                lesson_id=lesson.id,
                curriculum_version=lesson.curriculum_version,
                completed_at=datetime.now(UTC),
                updated_at=datetime.now(UTC),
            )
            .on_conflict_do_nothing(index_elements=["user_id", "lesson_id"])
        )
        await session.execute(insert_stmt)
        existing_row = (
            await session.execute(
                select(LessonCompletion.completed_at).where(
                    LessonCompletion.user_id == user_id,
                    LessonCompletion.lesson_id == lesson.id,
                )
            )
        ).scalar_one()
        completed_at = existing_row
    else:
        await session.execute(
            delete(LessonCompletion).where(
                LessonCompletion.user_id == user_id,
                LessonCompletion.lesson_id == lesson.id,
            )
        )

    # Recompute derived course completion strictly from active published public required lessons.
    req_rows = list(
        (
            await session.execute(
                select(Lesson.id)
                .join(Section, Section.id == Lesson.section_id)
                .where(
                    Lesson.course_id == course.id,
                    *_eligible_lesson_filters(),
                    Lesson.is_required.is_(True),
                    *_eligible_section_filters(),
                )
            )
        )
        .scalars()
        .all()
    )
    req_ids = set(req_rows)
    completed_req_count = 0
    if req_ids:
        completed_req_rows = list(
            (
                await session.execute(
                    select(LessonCompletion.lesson_id).where(
                        LessonCompletion.user_id == user_id,
                        LessonCompletion.lesson_id.in_(req_ids),
                    )
                )
            )
            .scalars()
            .all()
        )
        completed_req_count = len(completed_req_rows)

    await session.commit()

    return LessonCompletionData(
        lesson_id=lesson.id,
        lesson_slug=lesson.slug,
        course_id=course.id,
        completed=completed,
        completed_at=completed_at,
        curriculum_version=lesson.curriculum_version,
        course_completed=_compute_course_completed(
            completed_required_count=completed_req_count,
            total_required_count=len(req_ids),
        ),
        course_completed_required_count=completed_req_count,
        course_total_required_count=len(req_ids),
    )


async def get_user_progress(
    session: AsyncSession,
    *,
    user_id: UUID,
) -> UserProgressData:
    """Compute authoritative learner progress totals using 2 total DB round-trips."""
    all_completed_ids = set(
        (
            await session.execute(
                select(LessonCompletion.lesson_id).where(LessonCompletion.user_id == user_id)
            )
        )
        .scalars()
        .all()
    )

    curriculum_rows = list(
        (
            await session.execute(
                select(
                    Course,
                    Lesson.id.label("lesson_id"),
                    Lesson.slug.label("lesson_slug"),
                    Lesson.title.label("lesson_title"),
                    Lesson.is_required.label("lesson_is_required"),
                )
                .select_from(Course)
                .outerjoin(
                    Section,
                    and_(Section.course_id == Course.id, *_eligible_section_filters()),
                )
                .outerjoin(
                    Lesson,
                    and_(
                        Lesson.section_id == Section.id,
                        Lesson.course_id == Course.id,
                        *_eligible_lesson_filters(),
                    ),
                )
                .where(*_eligible_course_filters())
                .order_by(
                    Course.sort_order.asc(),
                    Course.id.asc(),
                    Section.sort_order.asc(),
                    Lesson.sort_order.asc(),
                    Lesson.id.asc(),
                )
            )
        ).all()
    )

    if not curriculum_rows:
        return UserProgressData(
            completed_lessons_count=0,
            total_lessons_count=0,
            completed_required_lessons_count=0,
            total_required_lessons_count=0,
            completed_courses_count=0,
            total_courses_count=0,
            historical_completed_count=len(all_completed_ids),
            completed_lesson_ids=[],
            courses=[],
        )

    courses: list[Course] = []
    lessons_by_course: dict[str, list[tuple[str, str, str, bool]]] = {}
    active_lesson_id_set: set[str] = set()
    for row in curriculum_rows:
        course = row.Course
        if course.id not in lessons_by_course:
            courses.append(course)
            lessons_by_course[course.id] = []
        if row.lesson_id is not None:
            active_lesson_id_set.add(row.lesson_id)
            lessons_by_course[course.id].append(
                (row.lesson_id, row.lesson_slug, row.lesson_title, bool(row.lesson_is_required))
            )

    active_completed_ids = sorted(all_completed_ids & active_lesson_id_set)
    historical_completed_count = len(all_completed_ids - active_lesson_id_set)

    course_summaries: list[CourseProgressSummary] = []
    total_lessons_all = 0
    completed_lessons_all = 0
    total_req_all = 0
    completed_req_all = 0
    completed_courses_all = 0

    for course in courses:
        c_rows = lessons_by_course[course.id]
        c_total = len(c_rows)
        c_completed = 0
        c_req_total = 0
        c_req_completed = 0
        next_lesson_id: str | None = None
        next_lesson_slug: str | None = None
        next_lesson_title: str | None = None

        for lid, lslug, ltitle, is_req in c_rows:
            is_done = lid in all_completed_ids
            if is_done:
                c_completed += 1
            elif next_lesson_id is None:
                next_lesson_id = lid
                next_lesson_slug = lslug
                next_lesson_title = ltitle

            if is_req:
                c_req_total += 1
                if is_done:
                    c_req_completed += 1

        is_course_done = _compute_course_completed(
            completed_required_count=c_req_completed,
            total_required_count=c_req_total,
        )
        total_lessons_all += c_total
        completed_lessons_all += c_completed
        total_req_all += c_req_total
        completed_req_all += c_req_completed
        if is_course_done:
            completed_courses_all += 1

        course_summaries.append(
            CourseProgressSummary(
                course_id=course.id,
                slug=course.slug,
                title=course.title,
                difficulty=_as_difficulty(course.difficulty),
                completed_lessons_count=c_completed,
                total_lessons_count=c_total,
                completed_required_count=c_req_completed,
                total_required_count=c_req_total,
                is_completed=is_course_done,
                next_lesson_id=next_lesson_id,
                next_lesson_slug=next_lesson_slug,
                next_lesson_title=next_lesson_title,
            )
        )

    return UserProgressData(
        completed_lessons_count=completed_lessons_all,
        total_lessons_count=total_lessons_all,
        completed_required_lessons_count=completed_req_all,
        total_required_lessons_count=total_req_all,
        completed_courses_count=completed_courses_all,
        total_courses_count=len(courses),
        historical_completed_count=historical_completed_count,
        completed_lesson_ids=active_completed_ids,
        courses=course_summaries,
    )
