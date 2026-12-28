"""Deterministic loader, validator, and idempotent PostgreSQL sync for curriculum content."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Course, CurriculumVersion, Lesson, Section
from app.schemas.curriculum_content import (
    CourseDefinition,
    CurriculumManifest,
    LessonDefinition,
    compute_canonical_hash,
)

REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_CURRICULUM_DIR = REPO_ROOT / "curriculum"


class CurriculumValidationError(ValueError):
    """Raised when version-controlled curriculum files fail validation."""

    def __init__(self, errors: list[str]) -> None:
        self.errors = errors
        joined = "\n".join(f"  - {err}" for err in errors)
        super().__init__(f"Curriculum validation failed with {len(errors)} error(s):\n{joined}")


@dataclass(frozen=True)
class LoadedLesson:
    definition: LessonDefinition
    content_ref: str
    content_hash: str
    serialized_blocks: list[dict[str, Any]]
    serialized_sources: list[dict[str, str]]


@dataclass(frozen=True)
class LoadedCourse:
    definition: CourseDefinition
    lessons: list[LoadedLesson]


@dataclass(frozen=True)
class LoadedCurriculum:
    manifest: CurriculumManifest
    courses: list[LoadedCourse]
    content_hash: str

    @property
    def total_courses(self) -> int:
        return len(self.courses)

    @property
    def total_sections(self) -> int:
        return sum(len(c.definition.sections) for c in self.courses)

    @property
    def total_lessons(self) -> int:
        return sum(len(c.lessons) for c in self.courses)


@dataclass
class SyncResult:
    version: str
    content_hash: str
    dry_run: bool
    courses_created: int = 0
    courses_updated: int = 0
    courses_retired: int = 0
    sections_created: int = 0
    sections_updated: int = 0
    sections_retired: int = 0
    lessons_created: int = 0
    lessons_updated: int = 0
    lessons_retired: int = 0
    unchanged_lessons: int = 0
    warnings: list[str] = field(default_factory=list)


def _resolve_safe_child(base_dir: Path, rel_path: str) -> Path:
    candidate = (base_dir / rel_path).resolve()
    base_resolved = base_dir.resolve()
    if not candidate.is_relative_to(base_resolved):
        raise ValueError(f"Path traversal rejected: {rel_path!r} escapes {base_resolved}")
    return candidate


def _load_json(path: Path) -> Any:
    with path.open("r", encoding="utf-8") as handle:
        return json.load(handle)


def load_and_validate_curriculum(
    curriculum_dir: Path | None = None,
) -> LoadedCurriculum:
    """Load and rigorously validate the entire version-controlled curriculum directory.

    Performs full schema, safe-LaTeX, ID uniqueness, slug uniqueness, reference,
    ordering, and publication-state validation before any database write can occur.
    """
    root = (curriculum_dir or DEFAULT_CURRICULUM_DIR).resolve()
    errors: list[str] = []

    manifest_path = root / "manifest.json"
    if not manifest_path.is_file():
        raise CurriculumValidationError([f"Missing manifest.json at {manifest_path}"])

    try:
        manifest = CurriculumManifest.model_validate(_load_json(manifest_path))
    except Exception as exc:
        raise CurriculumValidationError([f"manifest.json invalid: {exc}"]) from exc

    seen_course_ids: set[str] = set()
    seen_course_slugs: set[str] = set()
    seen_course_orders: set[int] = set()
    seen_section_ids: set[str] = set()
    seen_lesson_ids: set[str] = set()

    loaded_courses: list[LoadedCourse] = []
    bundle_hashes: list[dict[str, Any]] = []

    for course_rel in manifest.courses:
        try:
            course_path = _resolve_safe_child(root, course_rel)
            if not course_path.is_file():
                errors.append(f"Course file missing: {course_rel}")
                continue
            course_def = CourseDefinition.model_validate(_load_json(course_path))
        except Exception as exc:
            errors.append(f"{course_rel}: {exc}")
            continue

        if course_def.id in seen_course_ids:
            errors.append(f"Duplicate course id: {course_def.id!r}")
        seen_course_ids.add(course_def.id)

        if course_def.slug in seen_course_slugs:
            errors.append(f"Duplicate course slug: {course_def.slug!r}")
        seen_course_slugs.add(course_def.slug)

        if course_def.sort_order in seen_course_orders:
            errors.append(f"Duplicate course sort_order: {course_def.sort_order}")
        seen_course_orders.add(course_def.sort_order)

        if course_def.is_published and course_def.is_retired:
            errors.append(f"Course {course_def.id!r} cannot be both published and retired.")

        course_dir = course_path.parent
        seen_section_slugs: set[str] = set()
        seen_section_orders: set[int] = set()
        seen_lesson_slugs: set[str] = set()
        course_lessons: list[LoadedLesson] = []

        for section_def in course_def.sections:
            if section_def.id in seen_section_ids:
                errors.append(f"Duplicate section id: {section_def.id!r}")
            seen_section_ids.add(section_def.id)

            if section_def.slug in seen_section_slugs:
                errors.append(
                    f"Duplicate section slug {section_def.slug!r} in course {course_def.id!r}"
                )
            seen_section_slugs.add(section_def.slug)

            if section_def.sort_order in seen_section_orders:
                errors.append(
                    f"Duplicate section sort_order {section_def.sort_order} "
                    f"in course {course_def.id!r}"
                )
            seen_section_orders.add(section_def.sort_order)

            if section_def.is_published and section_def.is_retired:
                errors.append(f"Section {section_def.id!r} cannot be both published and retired.")

            seen_lesson_orders: set[int] = set()

            for lesson_rel in section_def.lessons:
                try:
                    lesson_path = _resolve_safe_child(course_dir, lesson_rel)
                    if not lesson_path.is_file():
                        errors.append(f"Lesson file missing: {course_rel} -> {lesson_rel}")
                        continue
                    lesson_def = LessonDefinition.model_validate(_load_json(lesson_path))
                except Exception as exc:
                    errors.append(f"{course_rel} -> {lesson_rel}: {exc}")
                    continue

                if lesson_def.id in seen_lesson_ids:
                    errors.append(f"Duplicate lesson id: {lesson_def.id!r}")
                seen_lesson_ids.add(lesson_def.id)

                if lesson_def.course_id != course_def.id:
                    errors.append(
                        f"Lesson {lesson_def.id!r} references course_id={lesson_def.course_id!r}, "
                        f"expected {course_def.id!r}."
                    )
                if lesson_def.section_id != section_def.id:
                    errors.append(
                        f"Lesson {lesson_def.id!r} references "
                        f"section_id={lesson_def.section_id!r}, expected {section_def.id!r}."
                    )
                if lesson_def.slug in seen_lesson_slugs:
                    errors.append(
                        f"Duplicate lesson slug {lesson_def.slug!r} in course {course_def.id!r}"
                    )
                seen_lesson_slugs.add(lesson_def.slug)

                if lesson_def.sort_order in seen_lesson_orders:
                    errors.append(
                        f"Duplicate lesson sort_order {lesson_def.sort_order} "
                        f"in section {section_def.id!r}"
                    )
                seen_lesson_orders.add(lesson_def.sort_order)

                if lesson_def.is_published and lesson_def.is_retired:
                    errors.append(f"Lesson {lesson_def.id!r} cannot be both published and retired.")

                if lesson_def.is_published and not lesson_def.is_public:
                    errors.append(
                        f"Lesson {lesson_def.id!r} is published with is_public=false, which is "
                        "unsupported in Phase 1 (only designated public lessons may be published)."
                    )

                if lesson_def.is_published and not course_def.is_published:
                    errors.append(
                        f"Lesson {lesson_def.id!r} is published inside "
                        f"unpublished course {course_def.id!r}."
                    )

                if lesson_def.is_published and (
                    not section_def.is_published or section_def.is_retired
                ):
                    errors.append(
                        f"Lesson {lesson_def.id!r} is published inside "
                        f"unpublished or retired section {section_def.id!r}."
                    )

                serialized_blocks = [
                    b.model_dump(mode="json", exclude_none=True) for b in lesson_def.content_blocks
                ]
                serialized_sources = [
                    s.model_dump(mode="json", exclude_none=True) for s in lesson_def.sources
                ]
                lesson_hash = compute_canonical_hash(
                    lesson_def.model_dump(mode="json", exclude_none=True)
                )
                content_ref = str(lesson_path.relative_to(root).as_posix())
                course_lessons.append(
                    LoadedLesson(
                        definition=lesson_def,
                        content_ref=content_ref,
                        content_hash=lesson_hash,
                        serialized_blocks=serialized_blocks,
                        serialized_sources=serialized_sources,
                    )
                )
                bundle_hashes.append({"lesson_id": lesson_def.id, "hash": lesson_hash})

        loaded_courses.append(LoadedCourse(definition=course_def, lessons=course_lessons))
        bundle_hashes.append(
            {
                "course_id": course_def.id,
                "meta_hash": compute_canonical_hash(
                    course_def.model_dump(mode="json", exclude_none=True)
                ),
            }
        )

    if errors:
        raise CurriculumValidationError(errors)

    bundle_hash = compute_canonical_hash(
        {
            "version": manifest.version,
            "items": sorted(bundle_hashes, key=lambda x: str(x)),
        }
    )
    return LoadedCurriculum(
        manifest=manifest,
        courses=loaded_courses,
        content_hash=bundle_hash,
    )


async def sync_curriculum_to_db(
    session: AsyncSession,
    bundle: LoadedCurriculum,
    *,
    dry_run: bool = False,
) -> SyncResult:
    """Idempotently synchronize a validated curriculum bundle into PostgreSQL.

    Never deletes existing courses or lessons so historical `lesson_completions`
    rows remain intact; omitted entities are retired (`is_published=False, is_retired=True`).
    All mutations occur inside the caller's transaction so failures roll back atomically.
    """
    result = SyncResult(
        version=bundle.manifest.version,
        content_hash=bundle.content_hash,
        dry_run=dry_run,
    )
    now = datetime.now(UTC)

    # 1. Upsert curriculum version metadata.
    existing_version = await session.get(CurriculumVersion, bundle.manifest.version)
    if existing_version is None:
        if not dry_run:
            session.add(
                CurriculumVersion(
                    version=bundle.manifest.version,
                    title=bundle.manifest.title,
                    description=bundle.manifest.description,
                    content_hash=bundle.content_hash,
                    is_active=True,
                    published_at=now,
                )
            )
    else:
        if not dry_run:
            existing_version.title = bundle.manifest.title
            existing_version.description = bundle.manifest.description
            existing_version.content_hash = bundle.content_hash
            existing_version.is_active = True
            if existing_version.published_at is None:
                existing_version.published_at = now

    if not dry_run:
        await session.flush()
        await session.execute(
            update(CurriculumVersion)
            .where(CurriculumVersion.version != bundle.manifest.version)
            .values(is_active=False)
        )

    # 2. Load existing courses, sections, and lessons for deterministic diffing.
    existing_courses = {c.id: c for c in (await session.execute(select(Course))).scalars().all()}
    existing_sections = {s.id: s for s in (await session.execute(select(Section))).scalars().all()}
    existing_lessons = {
        lesson.id: lesson for lesson in (await session.execute(select(Lesson))).scalars().all()
    }

    active_course_ids: set[str] = set()
    active_section_ids: set[str] = set()
    active_lesson_ids: set[str] = set()

    # 3. Upsert courses, sections, and lessons by stable ID.
    for loaded_course in bundle.courses:
        cdef = loaded_course.definition
        active_course_ids.add(cdef.id)

        existing_course = existing_courses.get(cdef.id)
        if existing_course is None:
            result.courses_created += 1
            if not dry_run:
                stmt = pg_insert(Course).values(
                    id=cdef.id,
                    slug=cdef.slug,
                    title=cdef.title,
                    subtitle=cdef.subtitle,
                    description=cdef.description,
                    difficulty=cdef.difficulty,
                    topics=cdef.topics,
                    prerequisites=cdef.prerequisites,
                    learning_outcomes=cdef.learning_outcomes,
                    estimated_minutes=cdef.estimated_minutes,
                    sort_order=cdef.sort_order,
                    is_published=cdef.is_published,
                    is_retired=cdef.is_retired,
                    curriculum_version=bundle.manifest.version,
                )
                await session.execute(stmt)
        else:
            changed = (
                existing_course.slug != cdef.slug
                or existing_course.title != cdef.title
                or existing_course.subtitle != cdef.subtitle
                or existing_course.description != cdef.description
                or existing_course.difficulty != cdef.difficulty
                or existing_course.topics != cdef.topics
                or existing_course.prerequisites != cdef.prerequisites
                or existing_course.learning_outcomes != cdef.learning_outcomes
                or existing_course.estimated_minutes != cdef.estimated_minutes
                or existing_course.sort_order != cdef.sort_order
                or existing_course.is_published != cdef.is_published
                or existing_course.is_retired != cdef.is_retired
                or existing_course.curriculum_version != bundle.manifest.version
            )
            if changed:
                result.courses_updated += 1
                if not dry_run:
                    existing_course.slug = cdef.slug
                    existing_course.title = cdef.title
                    existing_course.subtitle = cdef.subtitle
                    existing_course.description = cdef.description
                    existing_course.difficulty = cdef.difficulty
                    existing_course.topics = cdef.topics
                    existing_course.prerequisites = cdef.prerequisites
                    existing_course.learning_outcomes = cdef.learning_outcomes
                    existing_course.estimated_minutes = cdef.estimated_minutes
                    existing_course.sort_order = cdef.sort_order
                    existing_course.is_published = cdef.is_published
                    existing_course.is_retired = cdef.is_retired
                    existing_course.curriculum_version = bundle.manifest.version

        if not dry_run:
            await session.flush()

        for sdef in cdef.sections:
            active_section_ids.add(sdef.id)
            existing_section = existing_sections.get(sdef.id)
            if existing_section is None:
                result.sections_created += 1
                if not dry_run:
                    session.add(
                        Section(
                            id=sdef.id,
                            course_id=cdef.id,
                            slug=sdef.slug,
                            title=sdef.title,
                            description=sdef.description,
                            sort_order=sdef.sort_order,
                            is_published=sdef.is_published,
                            is_retired=sdef.is_retired,
                        )
                    )
            else:
                changed = (
                    existing_section.course_id != cdef.id
                    or existing_section.slug != sdef.slug
                    or existing_section.title != sdef.title
                    or existing_section.description != sdef.description
                    or existing_section.sort_order != sdef.sort_order
                    or existing_section.is_published != sdef.is_published
                    or existing_section.is_retired != sdef.is_retired
                )
                if changed:
                    result.sections_updated += 1
                    if not dry_run:
                        existing_section.course_id = cdef.id
                        existing_section.slug = sdef.slug
                        existing_section.title = sdef.title
                        existing_section.description = sdef.description
                        existing_section.sort_order = sdef.sort_order
                        existing_section.is_published = sdef.is_published
                        existing_section.is_retired = sdef.is_retired

        if not dry_run:
            await session.flush()

        for loaded_lesson in loaded_course.lessons:
            ldef = loaded_lesson.definition
            active_lesson_ids.add(ldef.id)
            existing_lesson = existing_lessons.get(ldef.id)

            if existing_lesson is None:
                result.lessons_created += 1
                if not dry_run:
                    session.add(
                        Lesson(
                            id=ldef.id,
                            course_id=ldef.course_id,
                            section_id=ldef.section_id,
                            slug=ldef.slug,
                            title=ldef.title,
                            summary=ldef.summary,
                            difficulty=ldef.difficulty,
                            estimated_minutes=ldef.estimated_minutes,
                            sort_order=ldef.sort_order,
                            is_required=ldef.is_required,
                            is_published=ldef.is_published,
                            is_retired=ldef.is_retired,
                            is_public=ldef.is_public,
                            topics=ldef.topics,
                            prerequisites=ldef.prerequisites,
                            learning_objectives=ldef.learning_objectives,
                            sources=loaded_lesson.serialized_sources,
                            content_ref=loaded_lesson.content_ref,
                            content_blocks=loaded_lesson.serialized_blocks,
                            has_interactive_demo=ldef.has_interactive_demo(),
                            curriculum_version=bundle.manifest.version,
                            content_hash=loaded_lesson.content_hash,
                        )
                    )
            else:
                changed = (
                    existing_lesson.content_hash != loaded_lesson.content_hash
                    or existing_lesson.curriculum_version != bundle.manifest.version
                    or existing_lesson.content_ref != loaded_lesson.content_ref
                    or existing_lesson.course_id != ldef.course_id
                    or existing_lesson.section_id != ldef.section_id
                    or existing_lesson.is_retired != ldef.is_retired
                    or existing_lesson.is_published != ldef.is_published
                    or existing_lesson.is_public != ldef.is_public
                )
                if changed:
                    result.lessons_updated += 1
                    if not dry_run:
                        existing_lesson.course_id = ldef.course_id
                        existing_lesson.section_id = ldef.section_id
                        existing_lesson.slug = ldef.slug
                        existing_lesson.title = ldef.title
                        existing_lesson.summary = ldef.summary
                        existing_lesson.difficulty = ldef.difficulty
                        existing_lesson.estimated_minutes = ldef.estimated_minutes
                        existing_lesson.sort_order = ldef.sort_order
                        existing_lesson.is_required = ldef.is_required
                        existing_lesson.is_published = ldef.is_published
                        existing_lesson.is_retired = ldef.is_retired
                        existing_lesson.is_public = ldef.is_public
                        existing_lesson.topics = ldef.topics
                        existing_lesson.prerequisites = ldef.prerequisites
                        existing_lesson.learning_objectives = ldef.learning_objectives
                        existing_lesson.sources = loaded_lesson.serialized_sources
                        existing_lesson.content_ref = loaded_lesson.content_ref
                        existing_lesson.content_blocks = loaded_lesson.serialized_blocks
                        existing_lesson.has_interactive_demo = ldef.has_interactive_demo()
                        existing_lesson.curriculum_version = bundle.manifest.version
                        existing_lesson.content_hash = loaded_lesson.content_hash
                else:
                    result.unchanged_lessons += 1

    # 4. Retire omitted lessons, sections, and courses WITHOUT deleting rows.
    for lesson_id, existing_lesson in existing_lessons.items():
        if lesson_id not in active_lesson_ids and (
            existing_lesson.is_published or not existing_lesson.is_retired
        ):
            result.lessons_retired += 1
            if not dry_run:
                existing_lesson.is_published = False
                existing_lesson.is_retired = True

    for section_id, existing_section in existing_sections.items():
        if section_id not in active_section_ids and (
            existing_section.is_published or not existing_section.is_retired
        ):
            result.sections_retired += 1
            if not dry_run:
                existing_section.is_published = False
                existing_section.is_retired = True

    for course_id, existing_course in existing_courses.items():
        if course_id not in active_course_ids and (
            existing_course.is_published or not existing_course.is_retired
        ):
            result.courses_retired += 1
            if not dry_run:
                existing_course.is_published = False
                existing_course.is_retired = True

    if not dry_run:
        await session.flush()
        from app.services.learning_service import invalidate_public_curriculum_cache

        invalidate_public_curriculum_cache()

    return result
