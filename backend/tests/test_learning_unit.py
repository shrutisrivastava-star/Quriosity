"""Unit tests for curriculum schema validation, LaTeX safety, and learning domain rules."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.schemas.curriculum_content import (
    validate_inline_math_in_text,
    validate_latex_expression,
)
from app.services.curriculum_sync import (
    DEFAULT_CURRICULUM_DIR,
    CurriculumValidationError,
    load_and_validate_curriculum,
)
from app.services.learning_service import (
    _cache_get,
    _cache_set,
    _compute_course_completed,
    invalidate_public_curriculum_cache,
)


def test_real_repository_curriculum_validates_with_exact_counts() -> None:
    bundle = load_and_validate_curriculum(DEFAULT_CURRICULUM_DIR)
    assert bundle.manifest.version == "1.0.0"
    assert bundle.total_courses == 3
    assert bundle.total_sections == 6
    assert bundle.total_lessons == 16

    course_ids = [c.definition.id for c in bundle.courses]
    assert course_ids == [
        "course-qc-fundamentals",
        "course-qc-systems-and-algorithms",
        "course-qc-advanced",
    ]
    lesson_counts = [len(c.lessons) for c in bundle.courses]
    assert lesson_counts == [7, 6, 3]

    # Verify all 3 required interactive demo IDs are wired into published lessons.
    demo_ids = {
        block.demo_id
        for course in bundle.courses
        for lesson in course.lessons
        for block in lesson.definition.content_blocks
        if block.type == "interactive_demo"
    }
    assert demo_ids == {
        "superposition-measurement",
        "single-qubit-gate-explorer",
        "entanglement-correlation",
    }


def test_latex_validator_accepts_quantum_notation_and_rejects_unsafe_or_broken_latex() -> None:
    valid_exprs = [
        r"|\psi\rangle = \alpha|0\rangle + \beta|1\rangle",
        r"\frac{1}{\sqrt{2}}(|00\rangle + |11\rangle)",
        r"\begin{bmatrix} 1 & 0 \\ 0 & -1 \end{bmatrix}",
        r"\left(\frac{1}{2}\right)",
    ]
    for expr in valid_exprs:
        assert validate_latex_expression(expr) == expr

    unsafe_or_invalid = [
        r"\href{javascript:alert(1)}{click}",
        r"\url{https://evil.example}",
        r"\def\foo{bar}",
        r"\htmlClass{x}{y}",
        r"\frac{1}{2",
        r"\begin{bmatrix} 1 & 0 \end{pmatrix}",
        r"\left(\frac{1}{2}",
        "",
    ]
    for bad in unsafe_or_invalid:
        with pytest.raises(ValueError):
            validate_latex_expression(bad)

    with pytest.raises(ValueError, match="Unbalanced inline math"):
        validate_inline_math_in_text(r"Missing close \(|0\rangle")
    with pytest.raises(ValueError, match="script"):
        validate_inline_math_in_text("<script>alert(1)</script>")


def _write_minimal_curriculum(tmp_path: Path) -> Path:
    root = tmp_path / "curriculum"
    cdir = root / "courses" / "c1"
    ldir = cdir / "lessons"
    ldir.mkdir(parents=True)

    (root / "manifest.json").write_text(
        json.dumps(
            {
                "version": "1.0.0",
                "title": "Test Curriculum",
                "courses": ["courses/c1/course.json"],
            }
        ),
        encoding="utf-8",
    )
    (cdir / "course.json").write_text(
        json.dumps(
            {
                "id": "course-one",
                "slug": "course-one",
                "title": "Course One",
                "description": "A valid test course description.",
                "difficulty": "beginner",
                "topics": ["qubits"],
                "prerequisites": [],
                "learning_outcomes": ["Understand qubits."],
                "estimated_minutes": 15,
                "sort_order": 0,
                "is_published": True,
                "sections": [
                    {
                        "id": "sec-one",
                        "slug": "sec-one",
                        "title": "Section One",
                        "sort_order": 0,
                        "lessons": ["lessons/l1.json"],
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    (ldir / "l1.json").write_text(
        json.dumps(
            {
                "id": "lesson-one",
                "course_id": "course-one",
                "section_id": "sec-one",
                "slug": "lesson-one",
                "title": "Lesson One",
                "summary": "A concise valid lesson summary.",
                "difficulty": "beginner",
                "estimated_minutes": 10,
                "sort_order": 0,
                "learning_objectives": ["Learn basics."],
                "content_blocks": [{"type": "paragraph", "text": "State \\(|0\\rangle\\)."}],
            }
        ),
        encoding="utf-8",
    )
    return root


def test_curriculum_validator_rejects_duplicates_invalid_refs_and_traversal(tmp_path: Path) -> None:
    root = _write_minimal_curriculum(tmp_path)
    # Baseline passes.
    assert load_and_validate_curriculum(root).total_lessons == 1

    # Duplicate lesson ID across two lesson refs.
    course_path = root / "courses" / "c1" / "course.json"
    course_data = json.loads(course_path.read_text(encoding="utf-8"))
    course_data["sections"][0]["lessons"].append("lessons/l1.json")
    course_path.write_text(json.dumps(course_data), encoding="utf-8")
    with pytest.raises(CurriculumValidationError, match="Duplicate lesson id"):
        load_and_validate_curriculum(root)

    # Path traversal rejected.
    course_data["sections"][0]["lessons"] = ["../../manifest.json"]
    course_path.write_text(json.dumps(course_data), encoding="utf-8")
    with pytest.raises(CurriculumValidationError, match="Path traversal"):
        load_and_validate_curriculum(root)

    # Wrong section_id reference rejected.
    course_data["sections"][0]["lessons"] = ["lessons/l1.json"]
    course_path.write_text(json.dumps(course_data), encoding="utf-8")
    lesson_path = root / "courses" / "c1" / "lessons" / "l1.json"
    lesson_data = json.loads(lesson_path.read_text(encoding="utf-8"))
    lesson_data["section_id"] = "sec-nonexistent"
    lesson_path.write_text(json.dumps(lesson_data), encoding="utf-8")
    with pytest.raises(CurriculumValidationError, match="section_id"):
        load_and_validate_curriculum(root)

    # Published lesson inside unpublished course rejected.
    lesson_data["section_id"] = "sec-one"
    lesson_path.write_text(json.dumps(lesson_data), encoding="utf-8")
    course_data["is_published"] = False
    course_path.write_text(json.dumps(course_data), encoding="utf-8")
    with pytest.raises(CurriculumValidationError, match="unpublished course"):
        load_and_validate_curriculum(root)

    # Published non-public (is_public=false) lesson rejected in Phase 1.
    course_data["is_published"] = True
    course_path.write_text(json.dumps(course_data), encoding="utf-8")
    lesson_data["is_public"] = False
    lesson_path.write_text(json.dumps(lesson_data), encoding="utf-8")
    with pytest.raises(CurriculumValidationError, match="is_public=false"):
        load_and_validate_curriculum(root)

    # Published lesson inside unpublished section rejected.
    lesson_data["is_public"] = True
    lesson_path.write_text(json.dumps(lesson_data), encoding="utf-8")
    course_data["sections"][0]["is_published"] = False
    course_path.write_text(json.dumps(course_data), encoding="utf-8")
    with pytest.raises(CurriculumValidationError, match="unpublished or retired section"):
        load_and_validate_curriculum(root)


def test_zero_required_lessons_course_is_never_falsely_completed() -> None:
    assert _compute_course_completed(completed_required_count=0, total_required_count=0) is False
    assert _compute_course_completed(completed_required_count=1, total_required_count=3) is False
    assert _compute_course_completed(completed_required_count=3, total_required_count=3) is True


def test_protected_learning_endpoints_require_authentication() -> None:
    app = create_app(settings=Settings(_env_file=None, database_required=False, database_url=None))
    with TestClient(app) as client:
        r_prog = client.get("/api/v1/me/progress")
        assert r_prog.status_code == 401
        assert r_prog.json()["error"]["code"] == "AUTH_TOKEN_MISSING"

        r_comp = client.put("/api/v1/lessons/lesson-qc-understanding-qubits/completion")
        assert r_comp.status_code == 401
        assert r_comp.json()["error"]["code"] == "AUTH_TOKEN_MISSING"


def test_public_curriculum_cache_hit_ttl_isolation_and_invalidation(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    invalidate_public_curriculum_cache()
    now = 100.0
    monkeypatch.setattr("app.services.learning_service.time.monotonic", lambda: now)

    key_a = (1, "courses", 1, "", "")
    key_a_next_gen = (1, "courses", 2, "", "")
    key_b = (2, "courses", 1, "", "")
    assert _cache_get(key_a, ttl_seconds=60.0) is None

    _cache_set(key_a, {"v": "a"}, ttl_seconds=60.0)
    assert _cache_get(key_a, ttl_seconds=60.0) == {"v": "a"}
    # Generation advancement immediately misses even within the same process/engine.
    assert _cache_get(key_a_next_gen, ttl_seconds=60.0) is None
    assert _cache_get(key_b, ttl_seconds=60.0) is None
    # Disabled cache (ttl <= 0) never serves stale entries.
    assert _cache_get(key_a, ttl_seconds=0.0) is None

    # Explicit invalidation removes cached payloads immediately.
    invalidate_public_curriculum_cache()
    assert _cache_get(key_a, ttl_seconds=60.0) is None

    # Expired TTL entries evict cleanly.
    _cache_set(key_a, {"v": "a2"}, ttl_seconds=30.0)
    now = 131.0
    assert _cache_get(key_a, ttl_seconds=30.0) is None
