"""API request and response schemas for the Learning Academy and learner progress."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

DifficultyLevel = Literal["beginner", "intermediate", "advanced"]


class LessonNavRef(BaseModel):
    """Lightweight reference to a neighboring published lesson."""

    id: str
    slug: str
    title: str
    section_title: str


class CourseSummary(BaseModel):
    """Published course summary returned by `GET /api/v1/courses` (excludes lesson bodies)."""

    id: str
    slug: str
    title: str
    subtitle: str | None = None
    description: str
    difficulty: DifficultyLevel
    topics: list[str]
    prerequisites: list[str]
    estimated_minutes: int
    sort_order: int
    section_count: int
    lesson_count: int
    required_lesson_count: int
    interactive_demo_count: int
    first_lesson_slug: str | None = None
    curriculum_version: str


class CourseListData(BaseModel):
    """Response payload for `GET /api/v1/courses`."""

    courses: list[CourseSummary]
    curriculum_version: str | None = None
    curriculum_generation: int = 1
    total_courses: int
    total_lessons: int
    total_required_lessons: int


class LessonSummary(BaseModel):
    """Lightweight lesson metadata inside a course overview."""

    id: str
    slug: str
    title: str
    summary: str
    difficulty: DifficultyLevel
    estimated_minutes: int
    sort_order: int
    is_required: bool
    is_public: bool
    has_interactive_demo: bool
    topics: list[str]


class SectionDetail(BaseModel):
    """Ordered published section with its active published lessons."""

    id: str
    slug: str
    title: str
    description: str | None = None
    sort_order: int
    lessons: list[LessonSummary]


class CourseDetailData(BaseModel):
    """Full course overview returned by `GET /api/v1/courses/{course_id}`."""

    id: str
    slug: str
    title: str
    subtitle: str | None = None
    description: str
    difficulty: DifficultyLevel
    topics: list[str]
    prerequisites: list[str]
    learning_outcomes: list[str]
    estimated_minutes: int
    sort_order: int
    curriculum_version: str
    curriculum_generation: int = 1
    lesson_count: int
    required_lesson_count: int
    sections: list[SectionDetail]


class CourseBreadcrumbRef(BaseModel):
    """Minimal parent course reference embedded inside a lesson detail payload."""

    id: str
    slug: str
    title: str
    difficulty: DifficultyLevel


class SectionBreadcrumbRef(BaseModel):
    """Minimal parent section reference embedded inside a lesson detail payload."""

    id: str
    slug: str
    title: str


class LessonDetailData(BaseModel):
    """Complete published lesson returned by `GET /api/v1/lessons/{lesson_id}`."""

    id: str
    slug: str
    title: str
    summary: str
    difficulty: DifficultyLevel
    estimated_minutes: int
    sort_order: int
    is_required: bool
    is_public: bool
    has_interactive_demo: bool
    topics: list[str]
    prerequisites: list[str]
    learning_objectives: list[str]
    sources: list[dict[str, str]]
    content_blocks: list[dict[str, Any]]
    curriculum_version: str
    curriculum_generation: int = 1
    course: CourseBreadcrumbRef
    section: SectionBreadcrumbRef
    previous_lesson: LessonNavRef | None = None
    next_lesson: LessonNavRef | None = None


class LessonCompletionRequest(BaseModel):
    """Optional request body for `PUT /api/v1/lessons/{lesson_id}/completion`."""

    completed: bool = Field(
        default=True,
        description="Whether the lesson should be marked complete (idempotent when true).",
    )


class LessonCompletionData(BaseModel):
    """Response payload for `PUT /api/v1/lessons/{lesson_id}/completion`."""

    lesson_id: str
    lesson_slug: str
    course_id: str
    completed: bool
    completed_at: datetime | None = None
    curriculum_version: str
    course_completed: bool
    course_completed_required_count: int
    course_total_required_count: int


class CourseProgressSummary(BaseModel):
    """Derived completion summary for one active published course."""

    course_id: str
    slug: str
    title: str
    difficulty: DifficultyLevel
    completed_lessons_count: int
    total_lessons_count: int
    completed_required_count: int
    total_required_count: int
    is_completed: bool
    next_lesson_id: str | None = None
    next_lesson_slug: str | None = None
    next_lesson_title: str | None = None


class UserProgressData(BaseModel):
    """Authenticated learner progress totals and per-course derived state."""

    completed_lessons_count: int
    total_lessons_count: int
    completed_required_lessons_count: int
    total_required_lessons_count: int
    completed_courses_count: int
    total_courses_count: int
    historical_completed_count: int
    zero_required_course_rule: str = (
        "A course with zero active published required lessons is not marked complete."
    )
    completed_lesson_ids: list[str]
    courses: list[CourseProgressSummary]
