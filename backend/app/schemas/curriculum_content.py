"""Pydantic schemas and deterministic validators for version-controlled curriculum JSON."""

from __future__ import annotations

import hashlib
import json
import re
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

DifficultyLevel = Literal["beginner", "intermediate", "advanced"]

STABLE_ID_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")

SUPPORTED_DIAGRAM_IDS = Literal[
    "classical-vs-quantum-bit",
    "bloch-sphere-axes",
    "superposition-interference",
    "single-qubit-gates-circuit",
    "bell-state-circuit",
    "deutsch-jozsa-circuit",
    "teleportation-protocol",
    "grover-amplification",
    "qft-circuit-overview",
    "vqa-hybrid-loop",
]

SUPPORTED_DEMO_IDS = Literal[
    "superposition-measurement",
    "single-qubit-gate-explorer",
    "entanglement-correlation",
]

# Disallow KaTeX/LaTeX commands that could cause unsafe URLs, HTML injection, or macro expansion.
_UNSAFE_LATEX_PATTERNS = (
    re.compile(r"\\href\b", re.IGNORECASE),
    re.compile(r"\\url\b", re.IGNORECASE),
    re.compile(r"\\htmlId\b", re.IGNORECASE),
    re.compile(r"\\htmlClass\b", re.IGNORECASE),
    re.compile(r"\\htmlStyle\b", re.IGNORECASE),
    re.compile(r"\\htmlData\b", re.IGNORECASE),
    re.compile(r"\\includegraphics\b", re.IGNORECASE),
    re.compile(r"\\def\b", re.IGNORECASE),
    re.compile(r"\\gdef\b", re.IGNORECASE),
    re.compile(r"\\edef\b", re.IGNORECASE),
    re.compile(r"\\let\b", re.IGNORECASE),
    re.compile(r"<script", re.IGNORECASE),
    re.compile(r"javascript:", re.IGNORECASE),
)

_INLINE_MATH_RE = re.compile(r"\\\((.+?)\\\)", re.DOTALL)


def validate_latex_expression(expr: str) -> str:
    """Validate LaTeX syntax structurally (balanced braces, environments, safe commands)."""
    stripped = expr.strip()
    if not stripped:
        raise ValueError("LaTeX expression must not be empty.")

    for pattern in _UNSAFE_LATEX_PATTERNS:
        if pattern.search(stripped):
            raise ValueError(f"Unsafe or disallowed LaTeX command in expression: {stripped!r}")

    # Check balanced unescaped braces and \left / \right pairs.
    depth = 0
    i = 0
    length = len(stripped)
    while i < length:
        ch = stripped[i]
        if ch == "\\":
            i += 2
            continue
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth < 0:
                raise ValueError(f"Unmatched closing brace '}}' in LaTeX: {stripped!r}")
        i += 1
    if depth != 0:
        raise ValueError(f"Unbalanced braces in LaTeX expression: {stripped!r}")

    # Check \begin{env} / \end{env} balance.
    begins = re.findall(r"\\begin\{([a-zA-Z*]+)\}", stripped)
    ends = re.findall(r"\\end\{([a-zA-Z*]+)\}", stripped)
    if sorted(begins) != sorted(ends):
        raise ValueError(f"Unbalanced LaTeX environment(s) begin={begins} end={ends}")

    # Check \left / \right count parity.
    lefts = len(re.findall(r"\\left(?![a-zA-Z])", stripped))
    rights = len(re.findall(r"\\right(?![a-zA-Z])", stripped))
    if lefts != rights:
        raise ValueError(f"Unbalanced \\left ({lefts}) and \\right ({rights}) delimiters.")

    return stripped


def validate_inline_math_in_text(text: str) -> str:
    """Validate any inline \\(...\\) expressions embedded in prose and reject raw script tags."""
    if re.search(r"<\s*script\b|javascript:", text, re.IGNORECASE):
        raise ValueError("Lesson text must not contain script tags or javascript: URLs.")
    opens = text.count(r"\(")
    closes = text.count(r"\)")
    if opens != closes:
        raise ValueError(f"Unbalanced inline math delimiters '\\(' ({opens}) and '\\)' ({closes}).")
    for match in _INLINE_MATH_RE.finditer(text):
        validate_latex_expression(match.group(1))
    return text


class HeadingBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["heading"]
    level: Literal[2, 3]
    text: str = Field(..., min_length=1, max_length=200)

    @field_validator("text")
    @classmethod
    def check_text(cls, v: str) -> str:
        return validate_inline_math_in_text(v.strip())


class ParagraphBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["paragraph"]
    text: str = Field(..., min_length=1, max_length=4000)

    @field_validator("text")
    @classmethod
    def check_text(cls, v: str) -> str:
        return validate_inline_math_in_text(v.strip())


class MathBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["math"]
    latex: str = Field(..., min_length=1, max_length=2000)
    label: str | None = Field(default=None, max_length=120)
    caption: str | None = Field(default=None, max_length=500)

    @field_validator("latex")
    @classmethod
    def check_latex(cls, v: str) -> str:
        return validate_latex_expression(v)

    @field_validator("caption")
    @classmethod
    def check_caption(cls, v: str | None) -> str | None:
        return validate_inline_math_in_text(v.strip()) if v else None


class DefinitionBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["definition"]
    term: str = Field(..., min_length=1, max_length=160)
    text: str = Field(..., min_length=1, max_length=2000)
    latex: str | None = Field(default=None, max_length=1500)

    @field_validator("text")
    @classmethod
    def check_text(cls, v: str) -> str:
        return validate_inline_math_in_text(v.strip())

    @field_validator("latex")
    @classmethod
    def check_latex(cls, v: str | None) -> str | None:
        return validate_latex_expression(v) if v else None


class CalloutBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["callout"]
    tone: Literal["info", "warning", "misconception", "tip"]
    title: str = Field(..., min_length=1, max_length=200)
    text: str = Field(..., min_length=1, max_length=2500)
    latex: str | None = Field(default=None, max_length=1500)

    @field_validator("text")
    @classmethod
    def check_text(cls, v: str) -> str:
        return validate_inline_math_in_text(v.strip())

    @field_validator("latex")
    @classmethod
    def check_latex(cls, v: str | None) -> str | None:
        return validate_latex_expression(v) if v else None


class WorkedExampleStep(BaseModel):
    model_config = ConfigDict(extra="forbid")

    explanation: str = Field(..., min_length=1, max_length=1500)
    latex: str | None = Field(default=None, max_length=1500)

    @field_validator("explanation")
    @classmethod
    def check_explanation(cls, v: str) -> str:
        return validate_inline_math_in_text(v.strip())

    @field_validator("latex")
    @classmethod
    def check_latex(cls, v: str | None) -> str | None:
        return validate_latex_expression(v) if v else None


class WorkedExampleBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["worked_example"]
    title: str = Field(..., min_length=1, max_length=200)
    problem: str = Field(..., min_length=1, max_length=2000)
    steps: list[WorkedExampleStep] = Field(..., min_length=1, max_length=12)
    conclusion: str = Field(..., min_length=1, max_length=1500)

    @field_validator("problem", "conclusion")
    @classmethod
    def check_text(cls, v: str) -> str:
        return validate_inline_math_in_text(v.strip())


class ListBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["list"]
    style: Literal["bullet", "ordered"]
    items: list[str] = Field(..., min_length=1, max_length=20)

    @field_validator("items")
    @classmethod
    def check_items(cls, items: list[str]) -> list[str]:
        return [validate_inline_math_in_text(item.strip()) for item in items]


class DiagramBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["diagram"]
    diagram_id: SUPPORTED_DIAGRAM_IDS
    caption: str = Field(..., min_length=1, max_length=600)
    alt_text: str = Field(..., min_length=1, max_length=600)

    @field_validator("caption")
    @classmethod
    def check_caption(cls, v: str) -> str:
        return validate_inline_math_in_text(v.strip())


class InteractiveDemoBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["interactive_demo"]
    demo_id: SUPPORTED_DEMO_IDS
    title: str = Field(..., min_length=1, max_length=200)
    description: str = Field(..., min_length=1, max_length=1000)

    @field_validator("description")
    @classmethod
    def check_description(cls, v: str) -> str:
        return validate_inline_math_in_text(v.strip())


class SummaryBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["summary"]
    title: str = Field(default="Key Takeaways", min_length=1, max_length=160)
    points: list[str] = Field(..., min_length=1, max_length=12)

    @field_validator("points")
    @classmethod
    def check_points(cls, points: list[str]) -> list[str]:
        return [validate_inline_math_in_text(p.strip()) for p in points]


class FurtherReadingItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(..., min_length=1, max_length=240)
    author: str = Field(..., min_length=1, max_length=200)
    source: str = Field(..., min_length=1, max_length=240)
    url: str | None = Field(default=None, max_length=500)
    note: str | None = Field(default=None, max_length=500)

    @field_validator("url")
    @classmethod
    def check_url(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned.startswith(("https://", "http://")):
            raise ValueError(f"Further reading URL must use http(s): {cleaned!r}")
        return cleaned


class FurtherReadingBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["further_reading"]
    items: list[FurtherReadingItem] = Field(..., min_length=1, max_length=12)


ContentBlock = Annotated[
    HeadingBlock
    | ParagraphBlock
    | MathBlock
    | DefinitionBlock
    | CalloutBlock
    | WorkedExampleBlock
    | ListBlock
    | DiagramBlock
    | InteractiveDemoBlock
    | SummaryBlock
    | FurtherReadingBlock,
    Field(discriminator="type"),
]


class LessonDefinition(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(..., min_length=3, max_length=100)
    course_id: str = Field(..., min_length=3, max_length=100)
    section_id: str = Field(..., min_length=3, max_length=100)
    slug: str = Field(..., min_length=2, max_length=120)
    title: str = Field(..., min_length=3, max_length=200)
    summary: str = Field(..., min_length=10, max_length=1000)
    difficulty: DifficultyLevel
    estimated_minutes: int = Field(..., gt=0, le=240)
    sort_order: int = Field(..., ge=0)
    is_required: bool = True
    is_published: bool = True
    is_retired: bool = False
    is_public: bool = True
    topics: list[str] = Field(default_factory=list, max_length=16)
    prerequisites: list[str] = Field(default_factory=list, max_length=16)
    learning_objectives: list[str] = Field(..., min_length=1, max_length=10)
    sources: list[FurtherReadingItem] = Field(default_factory=list, max_length=12)
    content_blocks: list[ContentBlock] = Field(..., min_length=1)

    @field_validator("id", "course_id", "section_id")
    @classmethod
    def check_stable_id(cls, v: str) -> str:
        if not STABLE_ID_RE.match(v):
            raise ValueError(f"Stable ID must be lowercase kebab-case: {v!r}")
        return v

    @field_validator("slug")
    @classmethod
    def check_slug(cls, v: str) -> str:
        if not SLUG_RE.match(v):
            raise ValueError(f"Slug must be lowercase kebab-case: {v!r}")
        return v

    @field_validator("learning_objectives")
    @classmethod
    def check_objectives(cls, objectives: list[str]) -> list[str]:
        return [validate_inline_math_in_text(obj.strip()) for obj in objectives]

    @field_validator("summary")
    @classmethod
    def check_summary(cls, v: str) -> str:
        return validate_inline_math_in_text(v.strip())

    def has_interactive_demo(self) -> bool:
        return any(block.type == "interactive_demo" for block in self.content_blocks)


class SectionDefinition(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(..., min_length=3, max_length=100)
    slug: str = Field(..., min_length=2, max_length=120)
    title: str = Field(..., min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=600)
    sort_order: int = Field(..., ge=0)
    is_published: bool = True
    is_retired: bool = False
    lessons: list[str] = Field(..., min_length=1)

    @field_validator("id")
    @classmethod
    def check_id(cls, v: str) -> str:
        if not STABLE_ID_RE.match(v):
            raise ValueError(f"Section ID must be lowercase kebab-case: {v!r}")
        return v

    @field_validator("slug")
    @classmethod
    def check_slug(cls, v: str) -> str:
        if not SLUG_RE.match(v):
            raise ValueError(f"Section slug must be lowercase kebab-case: {v!r}")
        return v


class CourseDefinition(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(..., min_length=3, max_length=100)
    slug: str = Field(..., min_length=2, max_length=120)
    title: str = Field(..., min_length=3, max_length=200)
    subtitle: str | None = Field(default=None, max_length=300)
    description: str = Field(..., min_length=10, max_length=1500)
    difficulty: DifficultyLevel
    topics: list[str] = Field(default_factory=list, max_length=20)
    prerequisites: list[str] = Field(default_factory=list, max_length=16)
    learning_outcomes: list[str] = Field(..., min_length=1, max_length=12)
    estimated_minutes: int = Field(..., gt=0, le=2000)
    sort_order: int = Field(..., ge=0)
    is_published: bool = True
    is_retired: bool = False
    sections: list[SectionDefinition] = Field(..., min_length=1)

    @field_validator("id")
    @classmethod
    def check_id(cls, v: str) -> str:
        if not STABLE_ID_RE.match(v):
            raise ValueError(f"Course ID must be lowercase kebab-case: {v!r}")
        return v

    @field_validator("slug")
    @classmethod
    def check_slug(cls, v: str) -> str:
        if not SLUG_RE.match(v):
            raise ValueError(f"Course slug must be lowercase kebab-case: {v!r}")
        return v


class CurriculumManifest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: str = Field(..., min_length=1, max_length=64)
    title: str = Field(..., min_length=3, max_length=200)
    description: str | None = Field(default=None, max_length=1000)
    courses: list[str] = Field(..., min_length=1)


def compute_canonical_hash(payload: object) -> str:
    """Compute a deterministic SHA-256 hex digest for structured curriculum payloads."""
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()
