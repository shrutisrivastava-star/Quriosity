# Quriosity — Curriculum Authoring, Sync & API Guide

**Document:** `docs/curriculum-authoring.md`  
**Phase:** Phase 1 — Learning Academy (`QUR-P1-001`)  
**Math Renderer:** KaTeX (`ADR-009 Accepted`)  
**Content Source of Truth:** Version-controlled JSON under `curriculum/`

---

## 1. Directory Layout

```text
curriculum/
├── manifest.json
└── courses/
    ├── qc-fundamentals/
    │   ├── course.json
    │   └── lessons/01-classical-and-quantum-computing.json ... 07-the-bloch-sphere.json
    ├── qc-systems-and-algorithms/
    │   ├── course.json
    │   └── lessons/01-entanglement.json ... 06-grovers-search.json
    └── qc-advanced/
        ├── course.json
        └── lessons/01-quantum-fourier-transform.json ... 03-variational-quantum-algorithms.json
```

## 2. Stable Identifiers & Progress Preservation

- Every course, section, and lesson carries an immutable lowercase kebab-case `id` (e.g., `course-qc-fundamentals`, `sec-qc-foundations`, `lesson-qc-superposition`).
- Display `title` and URL `slug` values may be updated without breaking existing `lesson_completions` records, because completions reference `lessons.id` via foreign key with `ON DELETE RESTRICT`.
- Curriculum sync **never deletes** courses or lessons from PostgreSQL. Entities omitted from a new curriculum manifest are retired (`is_published = false`, `is_retired = true`), preserving historical completion records while keeping retired content inaccessible through public routes and excluded from active published totals.

## 3. Typed Content Blocks (No Raw HTML or Dynamic JS)

Each lesson's `content_blocks` array is validated against `backend/app/schemas/curriculum_content.py`:

| Block `type` | Key fields | Rendering |
|---|---|---|
| `heading` | `level` (`2 \| 3`), `text` | Semantic `<h2>`/`<h3>` with optional inline `\(...\)` math |
| `paragraph` | `text` | Plain React text nodes + safe KaTeX inline spans |
| `math` | `latex`, `label?`, `caption?` | Display KaTeX block inside horizontal scroll container |
| `definition` | `term`, `text`, `latex?` | Highlighted definition box with sea-green accent border |
| `callout` | `tone` (`info\|warning\|misconception\|tip`), `title`, `text`, `latex?` | Tone-coded callout with icon + label (never color alone) |
| `worked_example` | `title`, `problem`, `steps[]`, `conclusion` | Ordered multi-step worked derivation |
| `list` | `style` (`bullet\|ordered`), `items[]` | Styled semantic `<ul>`/`<ol>` |
| `diagram` | `diagram_id`, `caption`, `alt_text` | Allowlisted accessible React SVG diagram |
| `interactive_demo` | `demo_id`, `title`, `description` | Self-contained normalized educational demonstration |
| `summary` | `title`, `points[]` | Key Takeaways summary panel |
| `further_reading` | `items[]` | Citation list with `rel="noopener noreferrer"` on `http(s)` URLs |

### Safe Mathematical Notation Rules

- Inline math uses `\(...\)` delimiters; display math uses the `math` block type.
- Unsafe commands (`\href`, `\url`, `\htmlId`, `\htmlClass`, `\htmlStyle`, `\htmlData`, `\includegraphics`, `\def`, `\gdef`, `\edef`, `\let`, `<script`, `javascript:`) are rejected at validation time.
- Frontend KaTeX renders with `trust: false` and wraps invalid expressions in an accessible inline fallback rather than crashing the lesson page.
- `katex/dist/katex.min.css` is imported exclusively inside the lazy-loaded Learning Academy route chunk.

## 4. Completion & Course Status Rules

1. Public visitors can read every active published lesson without signing in.
2. Reading a lesson **never** marks it complete automatically.
3. Authenticated learners explicitly submit `PUT /api/v1/lessons/{lesson_id}/completion` (idempotent via PostgreSQL `INSERT ... ON CONFLICT (user_id, lesson_id) DO NOTHING`, preserving the original `completed_at` timestamp).
4. **Course completion:** Derived strictly on the server from **active published required lessons** (`is_published = true AND is_retired = false AND is_required = true`).
   - Optional lessons (`is_required = false`) do **not** block course completion.
   - **Zero-required-lessons rule:** A course with zero active published required lessons is explicitly **not** marked complete (`is_completed = false`).
   - Adding a new required published lesson automatically recalculates course completion to `false` until completed.
   - Retiring a lesson preserves historical `lesson_completions` rows (exposed via `historical_completed_count`) without inflating active published totals.

## 5. Validation & Synchronization CLI

Curriculum synchronization **never** runs automatically on application startup. Execute it explicitly from `backend/`:

```powershell
# 1. Offline validation (schema, safe LaTeX, duplicate IDs/slugs, refs, ordering, path traversal)
.\.venv\Scripts\python.exe -m app.cli.sync_curriculum --validate-only

# 2. Preview diff against PostgreSQL without persisting changes
.\.venv\Scripts\python.exe -m app.cli.sync_curriculum --dry-run

# 3. Apply idempotent sync to DATABASE_URL_DIRECT (dev)
.\.venv\Scripts\python.exe -m app.cli.sync_curriculum

# 4. Apply idempotent sync to TEST_DATABASE_URL_DIRECT (isolated test branch)
.\.venv\Scripts\python.exe -m app.cli.sync_curriculum --use-test-db
```

Re-running sync against unchanged files produces `+0/~0/=16/r0` (zero duplicates, zero writes).

## 6. API Contracts (`/api/v1`)

All endpoints return the standard `ApiResponse[T]` envelope (`{ data, meta: { request_id, timestamp }, error }`):

| Method & Path | Auth | Behavior |
|---|---|---|
| `GET /api/v1/courses` | Public | Lists active published courses (supports `?difficulty=` and `?q=`; excludes lesson bodies) |
| `GET /api/v1/courses/{course_id}` | Public | Course overview with ordered sections & lesson summaries (resolves stable ID or slug; 404 if unpublished/retired) |
| `GET /api/v1/lessons/{lesson_id}` | Public | Full published lesson + `previous_lesson`/`next_lesson` links (optional `?course=` disambiguator; 404 if unpublished/retired) |
| `PUT /api/v1/lessons/{lesson_id}/completion` | Bearer JWT | Idempotently marks (`completed: true`, default) or unmarks (`completed: false`) the session user's lesson; returns derived course completion |
| `GET /api/v1/me/progress` | Bearer JWT | Returns active published lesson/course totals, `historical_completed_count`, `completed_lesson_ids`, and per-course summaries |

## 7. Interactive Demonstrations (Illustrative Only)

All three Phase 1 demonstrations execute purely deterministic client-side educational mathematics and are explicitly labeled as illustrative demonstrations (not Qiskit Aer simulator runs):

1. `superposition-measurement` — Polar state angles $(\theta, \phi)$, exact Z-basis & X-basis Born-rule probabilities, and an optional illustrative 200-shot sampler.
2. `single-qubit-gate-explorer` — Sequential unitary application of `H`, `X`, `Y`, `Z`, `S`, `T` demonstrating `H → Z → H = X` (relative phase altering basis-changed measurement).
3. `entanglement-correlation` — Four Bell states ($|\Phi^\pm\rangle, |\Psi^\pm\rangle$) vs separable $|++\rangle$ comparing joint probabilities $P(a, b)$ and local marginals $P(a), P(b)$ across `Z⊗Z` and `X⊗X` bases with explicit no-signaling explanation.
