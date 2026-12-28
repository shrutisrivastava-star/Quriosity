"""Isolated curriculum lifecycle tests (section retirement, restoration, and idempotency)."""

from __future__ import annotations

import asyncio
import json
import os
import uuid
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import delete, select
from tests.test_database import ALEMBIC_INI_PATH, BACKEND_DIR, _validate_disposable_migration_target

from app.core.config import Settings
from app.core.security import hash_password
from app.db.engine import build_async_engine
from app.db.models import LessonCompletion, Section, User
from app.db.session import create_session_factory
from app.services.curriculum_sync import load_and_validate_curriculum, sync_curriculum_to_db
from app.services.learning_service import (
    get_published_course_detail,
    get_user_progress,
    list_published_courses,
)


def _write_temp_bundle(
    root: Path,
    *,
    version: str,
    sections_spec: list[tuple[str, str, int, list[tuple[str, str, int, bool]]]],
    include_primary_course: bool = True,
) -> Path:
    """Create a deterministic temporary curriculum JSON tree inside `root`."""
    courses_dir = root / "courses"
    manifest_courses: list[str] = []

    if include_primary_course:
        cdir = courses_dir / "lifecycle-course"
        ldir = cdir / "lessons"
        ldir.mkdir(parents=True, exist_ok=True)
        sec_defs = []
        for sec_id, sec_title, sec_order, lessons in sections_spec:
            lesson_rels = []
            for lid, ltitle, lorder, is_req in lessons:
                rel = f"lessons/{lid}.json"
                lesson_rels.append(rel)
                (ldir / f"{lid}.json").write_text(
                    json.dumps(
                        {
                            "id": lid,
                            "course_id": "course-lifecycle-test",
                            "section_id": sec_id,
                            "slug": lid,
                            "title": ltitle,
                            "summary": f"Summary for {ltitle}.",
                            "difficulty": "beginner",
                            "estimated_minutes": 10,
                            "sort_order": lorder,
                            "is_required": is_req,
                            "is_published": True,
                            "is_retired": False,
                            "is_public": True,
                            "learning_objectives": [f"Understand {ltitle}."],
                            "content_blocks": [{"type": "paragraph", "text": f"Body of {ltitle}."}],
                        }
                    ),
                    encoding="utf-8",
                )
            sec_defs.append(
                {
                    "id": sec_id,
                    "slug": sec_id,
                    "title": sec_title,
                    "sort_order": sec_order,
                    "is_published": True,
                    "is_retired": False,
                    "lessons": lesson_rels,
                }
            )
        (cdir / "course.json").write_text(
            json.dumps(
                {
                    "id": "course-lifecycle-test",
                    "slug": "course-lifecycle-test",
                    "title": "Lifecycle Verification Course",
                    "description": "Disposable curriculum lifecycle verification course.",
                    "difficulty": "beginner",
                    "topics": ["lifecycle"],
                    "prerequisites": [],
                    "learning_outcomes": ["Verify section lifecycle invariants."],
                    "estimated_minutes": 30,
                    "sort_order": 0,
                    "is_published": True,
                    "is_retired": False,
                    "sections": sec_defs,
                }
            ),
            encoding="utf-8",
        )
        manifest_courses.append("courses/lifecycle-course/course.json")
    else:
        # Alternate placeholder course when testing complete retirement of primary course.
        cdir = courses_dir / "alt-course"
        ldir = cdir / "lessons"
        ldir.mkdir(parents=True, exist_ok=True)
        (ldir / "lesson-alt-1.json").write_text(
            json.dumps(
                {
                    "id": "lesson-alt-1",
                    "course_id": "course-alt-test",
                    "section_id": "sec-alt-1",
                    "slug": "lesson-alt-1",
                    "title": "Alternate Lesson",
                    "summary": "Alternate active lesson.",
                    "difficulty": "beginner",
                    "estimated_minutes": 5,
                    "sort_order": 0,
                    "is_required": True,
                    "is_published": True,
                    "is_retired": False,
                    "is_public": True,
                    "learning_objectives": ["Alt objective."],
                    "content_blocks": [{"type": "paragraph", "text": "Alternate body."}],
                }
            ),
            encoding="utf-8",
        )
        (cdir / "course.json").write_text(
            json.dumps(
                {
                    "id": "course-alt-test",
                    "slug": "course-alt-test",
                    "title": "Alternate Course",
                    "description": "Alternate course active during primary course retirement test.",
                    "difficulty": "beginner",
                    "topics": ["alt"],
                    "prerequisites": [],
                    "learning_outcomes": ["Alt outcome."],
                    "estimated_minutes": 5,
                    "sort_order": 1,
                    "is_published": True,
                    "is_retired": False,
                    "sections": [
                        {
                            "id": "sec-alt-1",
                            "slug": "sec-alt-1",
                            "title": "Alt Section",
                            "sort_order": 0,
                            "is_published": True,
                            "is_retired": False,
                            "lessons": ["lessons/lesson-alt-1.json"],
                        }
                    ],
                }
            ),
            encoding="utf-8",
        )
        manifest_courses.append("courses/alt-course/course.json")

    (root / "manifest.json").write_text(
        json.dumps(
            {
                "version": version,
                "title": f"Lifecycle Bundle {version}",
                "courses": manifest_courses,
            }
        ),
        encoding="utf-8",
    )
    return root


def test_curriculum_lifecycle_guard_rejects_neon_and_persistent_env(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Curriculum lifecycle tests reuse fail-closed disposable DB target verification."""
    monkeypatch.setenv(
        "TEST_DATABASE_URL_DIRECT",
        "postgresql://user:pass@localhost:5432/quriosity_persistent_test",
    )
    empty_settings = Settings(_env_file=None)
    with pytest.raises(pytest.fail.Exception, match="Neon endpoint"):
        _validate_disposable_migration_target(
            "postgresql://user:pass@ep-test.us-east-2.aws.neon.tech/neondb?sslmode=require",
            empty_settings,
        )
    with pytest.raises(pytest.fail.Exception, match="TEST_DATABASE_URL_DIRECT"):
        _validate_disposable_migration_target(
            "postgresql://other:pass@127.0.0.1/quriosity_persistent_test",
            empty_settings,
        )


@pytest.mark.curriculum_lifecycle
@pytest.mark.asyncio
async def test_curriculum_section_lifecycle_and_progress_preservation(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Full disposable PostgreSQL lifecycle test across section removal, move, and restore."""
    if os.getenv("QURIOSITY_ALLOW_DESTRUCTIVE_MIGRATION_TESTS", "").lower() != "true":
        pytest.skip(
            "Curriculum lifecycle DB test requires "
            "QURIOSITY_ALLOW_DESTRUCTIVE_MIGRATION_TESTS=true."
        )

    raw_disposable = os.getenv("DISPOSABLE_MIGRATION_DATABASE_URL", "").strip()
    if not raw_disposable:
        pytest.skip("DISPOSABLE_MIGRATION_DATABASE_URL not configured.")

    settings = Settings()
    disposable_url = _validate_disposable_migration_target(raw_disposable, settings)

    monkeypatch.setenv("ALEMBIC_USE_DISPOSABLE_DB", "1")
    monkeypatch.setenv("DISPOSABLE_MIGRATION_DATABASE_URL", disposable_url)

    cfg = Config(str(ALEMBIC_INI_PATH))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    await asyncio.to_thread(command.upgrade, cfg, "head")

    engine = build_async_engine(disposable_url, pooled=False, connect_timeout_seconds=10.0)
    factory = create_session_factory(engine)
    learner_id = uuid.uuid4()

    initial_sections = [
        ("sec-lc-1", "Section 1", 0, [("lesson-lc-1", "Lesson 1", 0, True)]),
        ("sec-lc-2", "Section 2", 1, [("lesson-lc-2", "Lesson 2", 0, True)]),
        ("sec-lc-3", "Section 3", 2, [("lesson-lc-3", "Lesson 3", 0, True)]),
    ]
    two_sections = [
        ("sec-lc-1", "Section 1", 0, [("lesson-lc-1", "Lesson 1", 0, True)]),
        ("sec-lc-2", "Section 2", 1, [("lesson-lc-2", "Lesson 2", 0, True)]),
    ]
    moved_sections = [
        (
            "sec-lc-1",
            "Section 1",
            0,
            [
                ("lesson-lc-1", "Lesson 1", 0, True),
                ("lesson-lc-2", "Lesson 2", 1, True),
            ],
        ),
    ]

    try:
        async with factory() as s:
            s.add(
                User(
                    id=learner_id,
                    email=f"lc-{learner_id.hex[:8]}@example.invalid",
                    email_normalized=f"lc-{learner_id.hex[:8]}@example.invalid",
                    display_name="Lifecycle Learner",
                    password_hash=hash_password("LifecycleSecret!123"),
                    is_active=True,
                )
            )
            await s.commit()

        # 1. Sync initial 3-section curriculum & verify catalogue == overview == 3.
        b1 = load_and_validate_curriculum(
            _write_temp_bundle(tmp_path / "b1", version="1.0.0-lc1", sections_spec=initial_sections)
        )
        async with factory() as s:
            res1 = await sync_curriculum_to_db(s, b1, dry_run=False)
            assert res1.sections_created == 3
            s.add(
                LessonCompletion(
                    user_id=learner_id,
                    lesson_id="lesson-lc-3",
                    curriculum_version="1.0.0-lc1",
                )
            )
            await s.commit()

        async with factory() as s:
            cat1 = await list_published_courses(s)
            ov1 = await get_published_course_detail(s, "course-lifecycle-test")
            assert cat1.courses[0].section_count == 3
            assert len(ov1.sections) == 3

        # 2. Remove Section 3 -> re-sync -> verify catalogue == overview == 2 & history preserved.
        b2 = load_and_validate_curriculum(
            _write_temp_bundle(tmp_path / "b2", version="1.0.1-lc2", sections_spec=two_sections)
        )
        async with factory() as s:
            res2 = await sync_curriculum_to_db(s, b2, dry_run=False)
            assert res2.sections_retired == 1
            assert res2.lessons_retired == 1
            await s.commit()

        async with factory() as s:
            cat2 = await list_published_courses(s)
            ov2 = await get_published_course_detail(s, "course-lifecycle-test")
            assert cat2.courses[0].section_count == 2
            assert len(ov2.sections) == 2
            sec3_row = (
                await s.execute(select(Section).where(Section.id == "sec-lc-3"))
            ).scalar_one()
            assert sec3_row.is_retired is True
            assert sec3_row.is_published is False
            prog2 = await get_user_progress(s, user_id=learner_id)
            assert prog2.completed_lessons_count == 0
            assert prog2.historical_completed_count == 1
            comp_rows = list(
                (
                    await s.execute(
                        select(LessonCompletion).where(LessonCompletion.user_id == learner_id)
                    )
                )
                .scalars()
                .all()
            )
            assert len(comp_rows) == 1

        # 3. Repeat identical sync -> strictly idempotent zero mutations.
        async with factory() as s:
            rep = await sync_curriculum_to_db(s, b2, dry_run=False)
            await s.commit()
            assert rep.courses_created == 0
            assert rep.courses_updated == 0
            assert rep.sections_created == 0
            assert rep.sections_updated == 0
            assert rep.sections_retired == 0
            assert rep.lessons_created == 0
            assert rep.lessons_updated == 0
            assert rep.lessons_retired == 0
            assert rep.unchanged_lessons == 2

        # 4. Move lesson-lc-2 into Section 1 and omit Section 2 -> both report 1 section.
        b3 = load_and_validate_curriculum(
            _write_temp_bundle(tmp_path / "b3", version="1.0.2-lc3", sections_spec=moved_sections)
        )
        async with factory() as s:
            await sync_curriculum_to_db(s, b3, dry_run=False)
            await s.commit()
        async with factory() as s:
            cat3 = await list_published_courses(s)
            ov3 = await get_published_course_detail(s, "course-lifecycle-test")
            assert cat3.courses[0].section_count == 1
            assert len(ov3.sections) == 1

        # 5. Retire entire primary course -> excluded cleanly, completions still preserved.
        b_retire = load_and_validate_curriculum(
            _write_temp_bundle(
                tmp_path / "b4",
                version="1.0.3-retire",
                sections_spec=[],
                include_primary_course=False,
            )
        )
        async with factory() as s:
            res_ret = await sync_curriculum_to_db(s, b_retire, dry_run=False)
            assert res_ret.courses_retired == 1
            await s.commit()

        # 6. Restore original 3 sections -> counts return to 3 & historical completion restores!
        b_restore = load_and_validate_curriculum(
            _write_temp_bundle(
                tmp_path / "b5", version="1.0.4-restore", sections_spec=initial_sections
            )
        )
        async with factory() as s:
            await sync_curriculum_to_db(s, b_restore, dry_run=False)
            await s.commit()

        async with factory() as s:
            cat5 = await list_published_courses(s)
            ov5 = await get_published_course_detail(s, "course-lifecycle-test")
            assert cat5.courses[0].section_count == 3
            assert len(ov5.sections) == 3
            prog5 = await get_user_progress(s, user_id=learner_id)
            assert "lesson-lc-3" in prog5.completed_lesson_ids
            assert prog5.historical_completed_count == 0
    finally:
        async with factory() as s:
            await s.execute(delete(LessonCompletion).where(LessonCompletion.user_id == learner_id))
            await s.execute(delete(User).where(User.id == learner_id))
            await s.commit()
        await engine.dispose()
