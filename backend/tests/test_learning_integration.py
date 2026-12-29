"""Non-destructive PostgreSQL integration tests for Learning Academy and progress rules."""

from __future__ import annotations

import asyncio
import os
import uuid

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete, select, text
from sqlalchemy.exc import IntegrityError

from app.core.config import Settings
from app.db.engine import build_async_engine
from app.db.models import Course, Lesson, LessonCompletion, Section, User
from app.db.session import create_session_factory
from app.main import create_app
from app.services.curriculum_sync import (
    DEFAULT_CURRICULUM_DIR,
    load_and_validate_curriculum,
    sync_curriculum_to_db,
)


def _get_test_db_urls() -> tuple[str, str]:
    settings = Settings()
    pooled = settings.get_test_database_url() or os.getenv("TEST_DATABASE_URL")
    direct = settings.get_test_direct_database_url() or os.getenv("TEST_DATABASE_URL_DIRECT")
    if not pooled or not direct:
        pytest.skip("TEST_DATABASE_URL / TEST_DATABASE_URL_DIRECT not configured.")
    return pooled, direct


@pytest.mark.db_integration
@pytest.mark.asyncio
async def test_learning_academy_curriculum_progress_isolation_and_lifecycle() -> None:
    pooled_url, direct_url = _get_test_db_urls()
    run_id = uuid.uuid4().hex[:10]
    user_a_email = f"p1-a-{run_id}@example.com"
    user_b_email = f"p1-b-{run_id}@example.com"
    temp_course_id = f"course-p1-tmp-{run_id}"
    temp_sec_id = f"sec-p1-tmp-{run_id}"
    temp_empty_sec_id = f"sec-p1-empty-{run_id}"
    temp_unpub_sec_id = f"sec-p1-unpub-{run_id}"
    temp_req_id = f"lesson-p1-req-{run_id}"
    temp_opt_id = f"lesson-p1-opt-{run_id}"
    temp_nonpublic_id = f"lesson-p1-nonpub-{run_id}"
    temp_unpub_id = f"lesson-p1-unpub-{run_id}"
    temp_unpub_sec_lesson_id = f"lesson-p1-unpubsec-{run_id}"
    temp_ret_id = f"lesson-p1-ret-{run_id}"
    temp_new_req_id = f"lesson-p1-newreq-{run_id}"
    temp_zero_course_id = f"course-p1-zero-{run_id}"
    temp_zero_sec_id = f"sec-p1-zero-{run_id}"
    temp_zero_opt_id = f"lesson-p1-zeroopt-{run_id}"
    temp_unpub_course_id = f"course-p1-draft-{run_id}"
    temp_unpub_course_sec_id = f"sec-p1-draft-{run_id}"
    temp_unpub_course_lesson_id = f"lesson-p1-draftc-{run_id}"
    dup_slug = f"shared-intro-{run_id}"
    dup_course_1_id = f"course-p1-dup1-{run_id}"
    dup_course_2_id = f"course-p1-dup2-{run_id}"
    dup_sec_1_id = f"sec-p1-dup1-{run_id}"
    dup_sec_2_id = f"sec-p1-dup2-{run_id}"
    dup_lesson_1_id = f"lesson-p1-dup1-{run_id}"
    dup_lesson_2_id = f"lesson-p1-dup2-{run_id}"

    test_settings = Settings(
        _env_file=None,
        app_env="test",
        database_required=True,
        database_url=pooled_url,
        database_url_direct=direct_url,
        jwt_secret_key="a" * 64,
        cookie_secure=False,
        curriculum_cache_ttl_seconds=0.0,
    )
    app = create_app(settings=test_settings)
    direct_engine = build_async_engine(direct_url, pooled=False, connect_timeout_seconds=10.0)
    direct_factory = create_session_factory(direct_engine)
    created_user_ids: list[uuid.UUID] = []

    try:
        # 1. Non-destructive dry-run sync check (never retires unrelated rows).
        bundle = load_and_validate_curriculum(DEFAULT_CURRICULUM_DIR)
        async with direct_factory() as s:
            dry = await sync_curriculum_to_db(s, bundle, dry_run=True)
            await s.rollback()
            assert dry.courses_created == 0
            assert dry.courses_retired == 0
            assert dry.lessons_created == 0
            assert dry.lessons_retired == 0
            assert dry.unchanged_lessons == 16

        # 2. Seed isolated synthetic courses/sections/lessons covering visibility & lifecycle rules.
        async with direct_factory() as s:
            s.add_all(
                [
                    Course(
                        id=temp_course_id,
                        slug=temp_course_id,
                        title="Synthetic P1 Rule Test Course",
                        description="Temporary test course.",
                        difficulty="beginner",
                        topics=["test-synthetic"],
                        prerequisites=[],
                        learning_outcomes=["Test rule verification."],
                        estimated_minutes=10,
                        sort_order=990,
                        is_published=True,
                        is_retired=False,
                        curriculum_version="1.0.0",
                    ),
                    Course(
                        id=temp_zero_course_id,
                        slug=temp_zero_course_id,
                        title="Synthetic Zero Required Course",
                        description="Temporary zero-required course.",
                        difficulty="beginner",
                        topics=["test-synthetic"],
                        prerequisites=[],
                        learning_outcomes=["Test zero required rule."],
                        estimated_minutes=5,
                        sort_order=991,
                        is_published=True,
                        is_retired=False,
                        curriculum_version="1.0.0",
                    ),
                    Course(
                        id=temp_unpub_course_id,
                        slug=temp_unpub_course_id,
                        title="Synthetic Unpublished Course",
                        description="Draft course must stay hidden.",
                        difficulty="beginner",
                        topics=["test-synthetic"],
                        prerequisites=[],
                        learning_outcomes=["Stay hidden."],
                        estimated_minutes=5,
                        sort_order=992,
                        is_published=False,
                        is_retired=False,
                        curriculum_version="1.0.0",
                    ),
                    Course(
                        id=dup_course_1_id,
                        slug=f"{dup_course_1_id}-slug",
                        title="Duplicate Slug Course 1",
                        description="Course 1 for shared slug ambiguity test.",
                        difficulty="beginner",
                        topics=["test-synthetic"],
                        prerequisites=[],
                        learning_outcomes=["Resolve shared slug cleanly."],
                        estimated_minutes=10,
                        sort_order=993,
                        is_published=True,
                        is_retired=False,
                        curriculum_version="1.0.0",
                    ),
                    Course(
                        id=dup_course_2_id,
                        slug=f"{dup_course_2_id}-slug",
                        title="Duplicate Slug Course 2",
                        description="Course 2 for shared slug ambiguity test.",
                        difficulty="intermediate",
                        topics=["test-synthetic"],
                        prerequisites=[],
                        learning_outcomes=["Resolve shared slug cleanly."],
                        estimated_minutes=10,
                        sort_order=994,
                        is_published=True,
                        is_retired=False,
                        curriculum_version="1.0.0",
                    ),
                ]
            )
            await s.flush()
            s.add_all(
                [
                    Section(
                        id=temp_sec_id,
                        course_id=temp_course_id,
                        slug="sec-main",
                        title="Main",
                        sort_order=0,
                        is_published=True,
                    ),
                    Section(
                        id=temp_empty_sec_id,
                        course_id=temp_course_id,
                        slug="sec-empty-published",
                        title="Published Section Without Eligible Lessons",
                        sort_order=1,
                        is_published=True,
                        is_retired=False,
                    ),
                    Section(
                        id=temp_unpub_sec_id,
                        course_id=temp_course_id,
                        slug="sec-unpub",
                        title="Hidden Section",
                        sort_order=2,
                        is_published=False,
                    ),
                    Section(
                        id=temp_zero_sec_id,
                        course_id=temp_zero_course_id,
                        slug="sec-zero",
                        title="Optional Only",
                        sort_order=0,
                        is_published=True,
                    ),
                    Section(
                        id=temp_unpub_course_sec_id,
                        course_id=temp_unpub_course_id,
                        slug="sec-draft",
                        title="Draft Course Section",
                        sort_order=0,
                        is_published=True,
                    ),
                    Section(
                        id=dup_sec_1_id,
                        course_id=dup_course_1_id,
                        slug="sec-dup-1",
                        title="Dup Section 1",
                        sort_order=0,
                        is_published=True,
                    ),
                    Section(
                        id=dup_sec_2_id,
                        course_id=dup_course_2_id,
                        slug="sec-dup-2",
                        title="Dup Section 2",
                        sort_order=0,
                        is_published=True,
                    ),
                ]
            )
            await s.flush()
            s.add_all(
                [
                    # sort_order=0 is non-public (published=True, retired=False, is_public=False)
                    # verifying first_lesson_slug, nav, totals, and direct reads exclude it.
                    Lesson(
                        id=temp_nonpublic_id,
                        course_id=temp_course_id,
                        section_id=temp_sec_id,
                        slug=temp_nonpublic_id,
                        title="Restricted Non-Public Lesson",
                        summary="Must never be exposed publicly.",
                        difficulty="beginner",
                        estimated_minutes=5,
                        sort_order=0,
                        is_required=True,
                        is_published=True,
                        is_retired=False,
                        is_public=False,
                        content_ref="synthetic/nonpub.json",
                        content_blocks=[{"type": "paragraph", "text": "RESTRICTED NONPUBLIC"}],
                        curriculum_version="1.0.0",
                        content_hash="9" * 64,
                    ),
                    Lesson(
                        id=temp_req_id,
                        course_id=temp_course_id,
                        section_id=temp_sec_id,
                        slug=temp_req_id,
                        title="Required Synthetic Lesson",
                        summary="Required test lesson.",
                        difficulty="beginner",
                        estimated_minutes=5,
                        sort_order=1,
                        is_required=True,
                        is_published=True,
                        is_retired=False,
                        is_public=True,
                        content_ref="synthetic/req.json",
                        content_blocks=[{"type": "paragraph", "text": "Required body."}],
                        curriculum_version="1.0.0",
                        content_hash="0" * 64,
                    ),
                    Lesson(
                        id=temp_unpub_id,
                        course_id=temp_course_id,
                        section_id=temp_sec_id,
                        slug=temp_unpub_id,
                        title="Draft Unpublished Lesson",
                        summary="Secret unpublished draft.",
                        difficulty="beginner",
                        estimated_minutes=5,
                        sort_order=2,
                        is_required=True,
                        is_published=False,
                        is_retired=False,
                        is_public=True,
                        content_ref="synthetic/unpub.json",
                        content_blocks=[{"type": "paragraph", "text": "NEVER LEAK"}],
                        curriculum_version="1.0.0",
                        content_hash="2" * 64,
                    ),
                    Lesson(
                        id=temp_opt_id,
                        course_id=temp_course_id,
                        section_id=temp_sec_id,
                        slug=temp_opt_id,
                        title="Optional Synthetic Lesson",
                        summary="Optional test lesson.",
                        difficulty="beginner",
                        estimated_minutes=5,
                        sort_order=3,
                        is_required=False,
                        is_published=True,
                        is_retired=False,
                        is_public=True,
                        content_ref="synthetic/opt.json",
                        content_blocks=[{"type": "paragraph", "text": "Optional body."}],
                        curriculum_version="1.0.0",
                        content_hash="1" * 64,
                    ),
                    Lesson(
                        id=temp_ret_id,
                        course_id=temp_course_id,
                        section_id=temp_sec_id,
                        slug=temp_ret_id,
                        title="Retired Historical Lesson",
                        summary="Retired lesson.",
                        difficulty="beginner",
                        estimated_minutes=5,
                        sort_order=4,
                        is_required=True,
                        is_published=False,
                        is_retired=True,
                        is_public=False,
                        content_ref="synthetic/ret.json",
                        content_blocks=[{"type": "paragraph", "text": "Retired."}],
                        curriculum_version="1.0.0",
                        content_hash="3" * 64,
                    ),
                    Lesson(
                        id=temp_unpub_sec_lesson_id,
                        course_id=temp_course_id,
                        section_id=temp_unpub_sec_id,
                        slug=temp_unpub_sec_lesson_id,
                        title="Lesson in Unpublished Section",
                        summary="Hidden by section.",
                        difficulty="beginner",
                        estimated_minutes=5,
                        sort_order=0,
                        is_required=True,
                        is_published=True,
                        is_retired=False,
                        is_public=True,
                        content_ref="synthetic/unpubsec.json",
                        content_blocks=[{"type": "paragraph", "text": "HIDDEN SECTION"}],
                        curriculum_version="1.0.0",
                        content_hash="8" * 64,
                    ),
                    Lesson(
                        id=temp_zero_opt_id,
                        course_id=temp_zero_course_id,
                        section_id=temp_zero_sec_id,
                        slug=temp_zero_opt_id,
                        title="Only Optional Lesson",
                        summary="Optional only.",
                        difficulty="beginner",
                        estimated_minutes=5,
                        sort_order=0,
                        is_required=False,
                        is_published=True,
                        is_retired=False,
                        is_public=True,
                        content_ref="synthetic/zero.json",
                        content_blocks=[{"type": "paragraph", "text": "Optional."}],
                        curriculum_version="1.0.0",
                        content_hash="4" * 64,
                    ),
                    Lesson(
                        id=temp_unpub_course_lesson_id,
                        course_id=temp_unpub_course_id,
                        section_id=temp_unpub_course_sec_id,
                        slug=temp_unpub_course_lesson_id,
                        title="Lesson in Unpublished Course",
                        summary="Hidden by course.",
                        difficulty="beginner",
                        estimated_minutes=5,
                        sort_order=0,
                        is_required=True,
                        is_published=True,
                        is_retired=False,
                        is_public=True,
                        content_ref="synthetic/draftc.json",
                        content_blocks=[{"type": "paragraph", "text": "HIDDEN COURSE"}],
                        curriculum_version="1.0.0",
                        content_hash="7" * 64,
                    ),
                    Lesson(
                        id=dup_lesson_1_id,
                        course_id=dup_course_1_id,
                        section_id=dup_sec_1_id,
                        slug=dup_slug,
                        title="Shared Intro Course 1",
                        summary="Shared slug lesson belonging to Course 1.",
                        difficulty="beginner",
                        estimated_minutes=5,
                        sort_order=0,
                        is_required=True,
                        is_published=True,
                        is_retired=False,
                        is_public=True,
                        content_ref="synthetic/dup1.json",
                        content_blocks=[{"type": "paragraph", "text": "Course 1 intro."}],
                        curriculum_version="1.0.0",
                        content_hash="a" * 64,
                    ),
                    Lesson(
                        id=dup_lesson_2_id,
                        course_id=dup_course_2_id,
                        section_id=dup_sec_2_id,
                        slug=dup_slug,
                        title="Shared Intro Course 2",
                        summary="Shared slug lesson belonging to Course 2.",
                        difficulty="intermediate",
                        estimated_minutes=5,
                        sort_order=0,
                        is_required=True,
                        is_published=True,
                        is_retired=False,
                        is_public=True,
                        content_ref="synthetic/dup2.json",
                        content_blocks=[{"type": "paragraph", "text": "Course 2 intro."}],
                        curriculum_version="1.0.0",
                        content_hash="b" * 64,
                    ),
                ]
            )
            await s.commit()

        # 3. Exercise real FastAPI endpoints via lifespan.
        async with app.router.lifespan_context(app):
            transport = ASGITransport(app=app)
            async with AsyncClient(transport=transport, base_url="http://localhost:5173") as client:
                # Public catalogue lists active published courses and excludes lesson bodies.
                r_courses = await client.get("/api/v1/courses")
                assert r_courses.status_code == 200
                courses_payload = r_courses.json()["data"]
                slugs = {c["slug"] for c in courses_payload["courses"]}
                assert "quantum-computing-fundamentals" in slugs
                assert "quantum-systems-and-algorithms" in slugs
                assert "advanced-quantum-computing" in slugs
                assert "content_blocks" not in r_courses.text
                # Non-public lesson at sort_order=0 must stay excluded from totals & start slug.
                tmp_cat = next(c for c in courses_payload["courses"] if c["id"] == temp_course_id)
                assert tmp_cat["lesson_count"] == 2
                assert tmp_cat["required_lesson_count"] == 1
                assert tmp_cat["section_count"] == 1
                assert tmp_cat["first_lesson_slug"] == temp_req_id
                assert all(c["id"] != temp_unpub_course_id for c in courses_payload["courses"])

                # Overview excludes non-public, unpublished, retired, and hidden-section lessons.
                r_course = await client.get(f"/api/v1/courses/{temp_course_id}")
                assert r_course.status_code == 200
                assert len(r_course.json()["data"]["sections"]) == tmp_cat["section_count"]
                returned_ids = {
                    ls["id"] for sec in r_course.json()["data"]["sections"] for ls in sec["lessons"]
                }
                assert returned_ids == {temp_req_id, temp_opt_id}
                assert "NEVER LEAK" not in r_course.text
                assert "RESTRICTED NONPUBLIC" not in r_course.text
                assert "HIDDEN SECTION" not in r_course.text

                # Prev/next navigation skips non-public (order=0) and unpublished (order=2).
                r_req_detail = await client.get(
                    f"/api/v1/lessons/{temp_req_id}", params={"course": temp_course_id}
                )
                assert r_req_detail.status_code == 200
                assert r_req_detail.json()["data"]["previous_lesson"] is None
                assert r_req_detail.json()["data"]["next_lesson"]["id"] == temp_opt_id

                # Direct access to non-public, unpublished, retired, or hidden items returns 404.
                assert (await client.get(f"/api/v1/lessons/{temp_nonpublic_id}")).status_code == 404
                assert (await client.get(f"/api/v1/lessons/{temp_unpub_id}")).status_code == 404
                assert (await client.get(f"/api/v1/lessons/{temp_ret_id}")).status_code == 404
                assert (
                    await client.get(f"/api/v1/lessons/{temp_unpub_sec_lesson_id}")
                ).status_code == 404
                assert (
                    await client.get(f"/api/v1/lessons/{temp_unpub_course_lesson_id}")
                ).status_code == 404
                assert (
                    await client.get(f"/api/v1/courses/{temp_unpub_course_id}")
                ).status_code == 404
                assert (await client.get("/api/v1/lessons/does-not-exist-xyz")).status_code == 404

                # Duplicate slug across two courses: qualified lookups resolve exact lessons,
                # unqualified ambiguous slug returns 409, canonical IDs resolve cleanly, and
                # mismatched parent course fails 404.
                r_dup1 = await client.get(
                    f"/api/v1/lessons/{dup_slug}",
                    params={"course": f"{dup_course_1_id}-slug"},
                )
                assert r_dup1.status_code == 200
                assert r_dup1.json()["data"]["id"] == dup_lesson_1_id

                r_dup2 = await client.get(
                    f"/api/v1/lessons/{dup_slug}",
                    params={"course": dup_course_2_id},
                )
                assert r_dup2.status_code == 200
                assert r_dup2.json()["data"]["id"] == dup_lesson_2_id

                r_ambig = await client.get(f"/api/v1/lessons/{dup_slug}")
                assert r_ambig.status_code == 409
                assert r_ambig.json()["error"]["code"] == "LESSON_SLUG_AMBIGUOUS"

                r_by_id = await client.get(f"/api/v1/lessons/{dup_lesson_2_id}")
                assert r_by_id.status_code == 200
                assert r_by_id.json()["data"]["course"]["id"] == dup_course_2_id

                r_mismatch = await client.get(
                    f"/api/v1/lessons/{dup_lesson_1_id}",
                    params={"course": dup_course_2_id},
                )
                assert r_mismatch.status_code == 404

                # Reading a public lesson works without auth.
                r_lesson = await client.get("/api/v1/lessons/superposition")
                assert r_lesson.status_code == 200
                assert r_lesson.json()["data"]["id"] == "lesson-qc-superposition"

                # Register User A and User B.
                headers = {"Origin": "http://localhost:5173", "X-Requested-With": "XMLHttpRequest"}
                reg_a = await client.post(
                    "/api/v1/auth/register",
                    headers=headers,
                    json={
                        "email": user_a_email,
                        "display_name": "Learner Alpha",
                        "password": "StrongPassword!12345",
                    },
                )
                assert reg_a.status_code == 201
                token_a = reg_a.json()["data"]["access_token"]
                uid_a = uuid.UUID(reg_a.json()["data"]["user"]["id"])
                created_user_ids.append(uid_a)

                reg_b = await client.post(
                    "/api/v1/auth/register",
                    headers=headers,
                    json={
                        "email": user_b_email,
                        "display_name": "Learner Beta",
                        "password": "StrongPassword!12345",
                    },
                )
                assert reg_b.status_code == 201
                token_b = reg_b.json()["data"]["access_token"]
                uid_b = uuid.UUID(reg_b.json()["data"]["user"]["id"])
                created_user_ids.append(uid_b)

                auth_a = {"Authorization": f"Bearer {token_a}"}
                auth_b = {"Authorization": f"Bearer {token_b}"}

                # Reading does NOT auto-complete.
                prog_a0 = (await client.get("/api/v1/me/progress", headers=auth_a)).json()["data"]
                assert prog_a0["completed_lessons_count"] == 0

                # Completion attempts against non-public / unpublished / hidden lessons return 404.
                for blocked_id in (
                    temp_nonpublic_id,
                    temp_unpub_id,
                    temp_ret_id,
                    temp_unpub_sec_lesson_id,
                    temp_unpub_course_lesson_id,
                ):
                    r_blk = await client.put(
                        f"/api/v1/lessons/{blocked_id}/completion", headers=auth_a
                    )
                    assert r_blk.status_code == 404

                # Concurrent duplicate completion requests remain strictly idempotent.
                r1, r2, r3 = await asyncio.gather(
                    client.put(f"/api/v1/lessons/{temp_req_id}/completion", headers=auth_a),
                    client.put(f"/api/v1/lessons/{temp_req_id}/completion", headers=auth_a),
                    client.put(f"/api/v1/lessons/{temp_req_id}/completion", headers=auth_a),
                )
                assert [r1.status_code, r2.status_code, r3.status_code] == [200, 200, 200]
                assert r1.json()["data"]["completed_at"] == r2.json()["data"]["completed_at"]
                assert r2.json()["data"]["completed_at"] == r3.json()["data"]["completed_at"]
                # Optional lesson did NOT block course completion!
                assert r1.json()["data"]["course_completed"] is True

                # Cross-user isolation: User B still has 0 completions.
                prog_b = (await client.get("/api/v1/me/progress", headers=auth_b)).json()["data"]
                assert prog_b["completed_lessons_count"] == 0
                assert temp_req_id not in prog_b["completed_lesson_ids"]

                # Zero-required-lessons course is NOT marked complete.
                prog_a = (await client.get("/api/v1/me/progress", headers=auth_a)).json()["data"]
                zero_summary = next(
                    c for c in prog_a["courses"] if c["course_id"] == temp_zero_course_id
                )
                assert zero_summary["total_required_count"] == 0
                assert zero_summary["is_completed"] is False

                # Historical completion on retired lesson stays out of active totals.
                async with direct_factory() as s:
                    s.add(
                        LessonCompletion(
                            user_id=uid_a,
                            lesson_id=temp_ret_id,
                            curriculum_version="1.0.0",
                        )
                    )
                    await s.commit()

                # ON DELETE RESTRICT prevents deleting a lesson with historical completions.
                async with direct_factory() as s:
                    with pytest.raises(IntegrityError):
                        await s.execute(delete(Lesson).where(Lesson.id == temp_ret_id))
                        await s.flush()
                    await s.rollback()

                prog_a_ret = (await client.get("/api/v1/me/progress", headers=auth_a)).json()[
                    "data"
                ]
                assert temp_ret_id not in prog_a_ret["completed_lesson_ids"]
                assert prog_a_ret["historical_completed_count"] == 1

                # Adding a new required published lesson recalculates course completion to False.
                async with direct_factory() as s:
                    s.add(
                        Lesson(
                            id=temp_new_req_id,
                            course_id=temp_course_id,
                            section_id=temp_sec_id,
                            slug=temp_new_req_id,
                            title="Newly Published Required Lesson",
                            summary="New required lesson.",
                            difficulty="beginner",
                            estimated_minutes=5,
                            sort_order=4,
                            is_required=True,
                            is_published=True,
                            is_retired=False,
                            is_public=True,
                            content_ref="synthetic/newreq.json",
                            content_blocks=[{"type": "paragraph", "text": "New."}],
                            curriculum_version="1.0.0",
                            content_hash="5" * 64,
                        )
                    )
                    await s.commit()

                prog_a_new = (await client.get("/api/v1/me/progress", headers=auth_a)).json()[
                    "data"
                ]
                temp_summary = next(
                    c for c in prog_a_new["courses"] if c["course_id"] == temp_course_id
                )
                assert temp_summary["total_required_count"] == 2
                assert temp_summary["completed_required_count"] == 1
                assert temp_summary["is_completed"] is False

                # Title/slug edit preserves completion via stable lesson_id.
                async with direct_factory() as s:
                    target = (
                        await s.execute(select(Lesson).where(Lesson.id == temp_req_id))
                    ).scalar_one()
                    target.title = "Renamed Synthetic Lesson"
                    target.slug = f"{temp_req_id}-renamed"
                    await s.commit()

                prog_a_ren = (await client.get("/api/v1/me/progress", headers=auth_a)).json()[
                    "data"
                ]
                assert temp_req_id in prog_a_ren["completed_lesson_ids"]

                # Slug-based completion fails (404); canonical ID updates intended course only.
                r_slug_comp = await client.put(
                    f"/api/v1/lessons/{dup_slug}/completion", headers=auth_a
                )
                assert r_slug_comp.status_code == 404
                r_id_comp = await client.put(
                    f"/api/v1/lessons/{dup_lesson_2_id}/completion", headers=auth_a
                )
                assert r_id_comp.status_code == 200
                prog_dup = (await client.get("/api/v1/me/progress", headers=auth_a)).json()["data"]
                assert dup_lesson_2_id in prog_dup["completed_lesson_ids"]
                assert dup_lesson_1_id not in prog_dup["completed_lesson_ids"]

                # Confirm only 1 completion row exists for (uid_a, temp_req_id).
                async with direct_factory() as s:
                    cnt = (
                        await s.execute(
                            text(
                                "SELECT COUNT(*) FROM lesson_completions "
                                "WHERE user_id = :uid AND lesson_id = :lid"
                            ),
                            {"uid": uid_a, "lid": temp_req_id},
                        )
                    ).scalar_one()
                    assert cnt == 1

            # 6. Cross-process / separate-session cache invalidation verification with caching ON:
            # Start an API app with curriculum_cache_ttl_seconds=60.0, warm cache, unpublish
            # via an independent session without touching in-process cache, verify immediate 404.
            cached_settings = Settings(
                _env_file=None,
                app_env="test",
                database_required=True,
                database_url=pooled_url,
                database_url_direct=direct_url,
                jwt_secret_key="a" * 64,
                cookie_secure=False,
                curriculum_cache_ttl_seconds=60.0,
            )
            cached_app = create_app(settings=cached_settings)
            async with cached_app.router.lifespan_context(cached_app):
                cached_transport = ASGITransport(app=cached_app)
                async with AsyncClient(
                    transport=cached_transport, base_url="http://testserver"
                ) as cclient:
                    r_warm = await cclient.get(
                        f"/api/v1/lessons/{temp_opt_id}",
                        params={"course": temp_course_id},
                    )
                    assert r_warm.status_code == 200
                    assert r_warm.headers["cache-control"] == "public, max-age=0, must-revalidate"
                    gen_before = r_warm.json()["data"]["curriculum_generation"]
                    assert r_warm.headers["etag"] == f'W/"curriculum-gen-{gen_before}"'

                    # Simulate a separate sync process unpublishing the lesson without calling
                    # in-process invalidate_public_curriculum_cache().
                    async with direct_factory() as s_other:
                        row_opt = (
                            await s_other.execute(select(Lesson).where(Lesson.id == temp_opt_id))
                        ).scalar_one()
                        row_opt.is_published = False
                        await s_other.commit()

                    r_after = await cclient.get(
                        f"/api/v1/lessons/{temp_opt_id}",
                        params={"course": temp_course_id},
                    )
                    assert r_after.status_code == 404
                    r_course_after = await cclient.get(f"/api/v1/courses/{temp_course_id}")
                    assert r_course_after.status_code == 200
                    ov_ids_after = [
                        ls["id"]
                        for sec in r_course_after.json()["data"]["sections"]
                        for ls in sec["lessons"]
                    ]
                    assert temp_opt_id not in ov_ids_after
                    assert r_course_after.json()["data"]["curriculum_generation"] > gen_before

                    # Rolled-back failed update must not break valid cached visibility.
                    async with direct_factory() as s_fail:
                        row_opt_fail = (
                            await s_fail.execute(select(Lesson).where(Lesson.id == temp_opt_id))
                        ).scalar_one()
                        row_opt_fail.is_published = True
                        await s_fail.rollback()
                    assert (
                        await cclient.get(
                            f"/api/v1/lessons/{temp_opt_id}",
                            params={"course": temp_course_id},
                        )
                    ).status_code == 404

                    # Republishing via separate session immediately restores visibility.
                    async with direct_factory() as s_repub:
                        row_opt_pub = (
                            await s_repub.execute(select(Lesson).where(Lesson.id == temp_opt_id))
                        ).scalar_one()
                        row_opt_pub.is_published = True
                        await s_repub.commit()
                    r_restored = await cclient.get(
                        f"/api/v1/lessons/{temp_opt_id}",
                        params={"course": temp_course_id},
                    )
                    assert r_restored.status_code == 200
                    assert r_restored.json()["data"]["curriculum_generation"] > gen_before
    finally:
        # Clean up ONLY synthetic records created by this test run.
        async with direct_factory() as s:
            if created_user_ids:
                await s.execute(
                    delete(LessonCompletion).where(LessonCompletion.user_id.in_(created_user_ids))
                )
                await s.execute(delete(User).where(User.id.in_(created_user_ids)))
            await s.execute(
                delete(Lesson).where(
                    Lesson.id.in_(
                        [
                            temp_req_id,
                            temp_opt_id,
                            temp_nonpublic_id,
                            temp_unpub_id,
                            temp_unpub_sec_lesson_id,
                            temp_ret_id,
                            temp_new_req_id,
                            temp_zero_opt_id,
                            temp_unpub_course_lesson_id,
                            dup_lesson_1_id,
                            dup_lesson_2_id,
                        ]
                    )
                )
            )
            await s.execute(
                delete(Section).where(
                    Section.id.in_(
                        [
                            temp_sec_id,
                            temp_empty_sec_id,
                            temp_unpub_sec_id,
                            temp_zero_sec_id,
                            temp_unpub_course_sec_id,
                            dup_sec_1_id,
                            dup_sec_2_id,
                        ]
                    )
                )
            )
            await s.execute(
                delete(Course).where(
                    Course.id.in_(
                        [
                            temp_course_id,
                            temp_zero_course_id,
                            temp_unpub_course_id,
                            dup_course_1_id,
                            dup_course_2_id,
                        ]
                    )
                )
            )
            await s.commit()
        await direct_engine.dispose()
