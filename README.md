# Quriosity

> **Explore. Experiment. Understand.**

Quriosity is an AI-powered interactive quantum computing learning and experimentation platform. It combines structured curriculum, visual circuit design, Python/Qiskit coding, real quantum simulation with Qiskit Aer, rigorous state/measurement visualizations, and grounded AI assistance into one coherent web environment.

---

## 1. Core Learning Loop

Quriosity is structured around an active, continuous learning workflow:

$$\text{Learn} \longrightarrow \text{Build} \longrightarrow \text{Predict} \longrightarrow \text{Execute} \longrightarrow \text{Visualize} \longrightarrow \text{Understand} \longrightarrow \text{Save}$$

1. **Learn:** Study structured lessons with clear mathematical notation and interactive demonstrations.
2. **Build:** Construct quantum circuits graphically or in supported Python/Qiskit code.
3. **Predict:** Formulate a hypothesis of output states and measurement probabilities before running.
4. **Execute:** Run real simulations using Qiskit Aer within bounded execution limits.
5. **Visualize:** Inspect statevectors, Bloch spheres (for supported single-qubit pure states), and measurement probability distributions.
6. **Understand:** Receive context-grounded AI tutoring, circuit explanations, and deterministic validation debugging.
7. **Save:** Persist circuits, code experiments, and lesson completion across sessions.

---

## 2. Architecture Overview

Quriosity follows a **modular monolith** backend architecture with a **separately isolated execution worker**:

- **Frontend:** React + TypeScript with Vite, styled with Tailwind CSS following the editorial, dark, scientific instrument design system inspired by the PELAGIC reference.
- **Backend API:** Python + FastAPI modular monolith providing structured REST APIs (`/api/v1`), domain logic, deterministic circuit validation, and AI orchestration.
- **Data & Auth:** PostgreSQL hosted on Neon with SQLAlchemy 2 (asyncio), Alembic migrations, and FastAPI-managed authentication with secure password hashing and signed JWT sessions. Uses pooled connections for application queries and direct connections for migrations.
- **Quantum Engine:** Qiskit and Qiskit Aer as the sole exposed V1 simulation backend.
- **Execution Isolation:** Student Python code and simulation runs are dispatched to an isolated execution worker running in a sandbox with restricted CPU, memory, time, filesystem, and disabled outbound network access.
- **Canonical Circuit IR:** Framework-independent, versioned JSON schema acting as the single source of truth across visual editor, code generator, AST parser, validator, simulator, and AI context.
- **AI Intelligence:** Gemini API through a server-side provider adapter, strictly grounded in lesson content, canonical circuit IR, deterministic validation findings, and actual execution outputs.

---

## 3. Project Documentation

All specifications and architectural standards are preserved in the `docs/` directory:

| Document | Description |
|---|---|
| [`start.md`](./start.md) | Antigravity Project Start Guide and implementation operating handbook. |
| [`docs/prd-agentic.md`](./docs/prd-agentic.md) | Agentic / Implementation Product Requirements Document (V1 scope, user stories, acceptance criteria). |
| [`docs/srs.md`](./docs/srs.md) | Software Requirements Specification (formal system requirements, non-functional requirements, data dictionary). |
| [`docs/architecture-implementation-plan.md`](./docs/architecture-implementation-plan.md) | System architecture blueprint, module boundaries, worker isolation, and deployment topology. |
| [`docs/design.md`](./docs/design.md) | Frontend design specification, design tokens, color palette, typography, routes, and component architecture. |
| [`docs/phase-tracker.md`](./docs/phase-tracker.md) | Operational progress tracker, phase completion gates, blockers, and test evidence log. |
| [`docs/curriculum-authoring.md`](./docs/curriculum-authoring.md) | Phase 1 curriculum authoring, safe LaTeX, idempotent sync CLI, completion rules, and API guide. |
| [`docs/canonical-circuit-ir.md`](./docs/canonical-circuit-ir.md) | Phase 2 Canonical Circuit IR v1.0 schema specification, 14-gate registry, deterministic validation, Qiskit codegen, and migration rules. |
| [`docs/simulation-worker-architecture.md`](./docs/simulation-worker-architecture.md) | Phase 3 isolated simulation worker architecture, ADR-003/ADR-008 contracts, static Qiskit-subset AST rules, PostgreSQL job queue, and Docker sandbox. |
| [`docs/decisions/architecture-decisions.md`](./docs/decisions/architecture-decisions.md) | Architecture Decision Records (ADRs 001 through 009). |
| [`docs/prd-publication.md`](./docs/prd-publication.md) | High-level stakeholder and publication PRD describing vision, SIH alignment, and future roadmap. |

---

## 4. Phase Plan

Implementation is executed in nine strict sequential phases. Features from later phases or V2 backlogs are strictly barred from earlier phases:

- [x] **Phase 0 — Foundation and Design System** *(Ready for owner review — `QUR-P0A-001` through `QUR-P0F-001`)*: Project structure, React 19/Vite/Tailwind v4 design system, landing page, FastAPI modular monolith, Psycopg 3 + SQLAlchemy async Neon PostgreSQL (`sslmode=verify-full`, `channel_binding=require`), Alembic migrations (`20261226_0002`), Argon2id + PyJWT session-aware authentication, Web Locks + `BroadcastChannel` multi-tab sync, CI workflow, and automated unit/integration/E2E suites.
- [x] **Phase 1 — Learning Academy** *(Ready for owner review — `QUR-P1-001`; cross-process DB generation cache invalidation follow-up resolved in Phase 2)*: Version-controlled curriculum (`3` courses, `6` sections, `16` lessons), Alembic migrations `20261227_0003` -> `20261229_0005` (`curriculum_sync_state` + DB triggers + `Cache-Control: public, max-age=0, must-revalidate`), idempotent sync CLI, `/api/v1/courses`, `/api/v1/lessons` (ID-first & ambiguous-slug `409` protection), `/api/v1/lessons/{id}/completion`, `/api/v1/me/progress`, lazy-loaded KaTeX rendering (`ADR-009`), 3 interactive demos, responsive Learning Academy UI, and Workspace progress totals.
- [x] **Phase 2 — Quantum Circuit Studio** *(Ready for owner review — `QUR-P2-001`)*: `ADR-004 Accepted` Canonical Circuit IR v1.0 (`shared/circuit-ir/` schema + 14-gate registry + 28 valid/invalid fixtures), deterministic backend validator (`/api/v1/circuits/validate`) and Qiskit Python generator (`/api/v1/circuits/to-qiskit`), PostgreSQL `saved_artifacts` (`20261229_0006`) owner-scoped CRUD (`/api/v1/me/artifacts`, `/api/v1/artifacts/{id}`) with optimistic locking (`409 ARTIFACT_REVISION_CONFLICT`), `Cache-Control: no-store`, interactive SVG Circuit Studio (`/studio`, `/studio/circuits/:circuitId`), safe non-`eval` symbolic radian parser, 100-step undo/redo, guest draft preservation across sign-in, starter examples, and live My Workspace CRUD integration.
- [x] **Phase 3 — Simulation Engine & Code Lab** *(Ready for owner review — `QUR-P3-001`)*: `ADR-003 Accepted` & `ADR-008 Accepted`, isolated `worker/` environment (`qiskit==2.6.3`, `qiskit-aer==0.18.4`), PostgreSQL persistent queue (`20261230_0007`: `simulation_runs` + `worker_heartbeats`), `FOR UPDATE SKIP LOCKED` coordinator + disposable sandbox (`docker` / local `restricted_subprocess` with stripped env + network guard + timeout termination), static AST-only Qiskit-subset converter (`/api/v1/circuits/from-qiskit-subset`), 10 curated examples (`/api/v1/code-lab/examples`), simulation lifecycle endpoints (`/api/v1/simulation-runs`, `/cancel`), saved `code` artifacts (`kind='code'`), lazy-loaded Monaco Code Lab (`/code-lab`, `/code-lab/experiments/:experimentId`), Studio simulation integration & bidirectional Studio ↔ Code Lab handoff, Workspace Saved Code & Recent Simulation Runs, plus hosted GitHub Actions browser process-tree cleanup fix (`scripts/e2e_process.py`).
- [x] **Phase 4 — Visualization Lab** *(Ready for owner review — `QUR-P4-001`)*: Public Guided Demonstrations (`/visualize?demo=...`, `11` verified circuits) and owner-isolated simulation visualizations (`/visualize/:runId`) featuring interactive 3D Three.js Bloch Sphere (lazy-loaded `BlochSphere3DCanvas`, right-handed `(y, z, x)` scene with `+Z |0⟩` vertical, projected basis labels, keyboard spherical/zoom controls, `2D Fallback` accessible SVG projection), truthful multi-qubit Bloch unavailability notices with partial-trace `Reduced Single-Qubit Subsystem Diagnostics` (`ρ_k = Tr_{≠k}(|ψ⟩⟨ψ|)` purity & Bloch radius), shot-based Measurement Histogram (`Counts`/`Percentages`, `Basis`/`Frequency` sort, sparse overflow alert, sortable Data Table, Qiskit bit-order & measurement mapping), exact `|α|²` vs observed shot `ProbabilityDistributionView` with fingerprint/qubit/clbit compatibility checks, paginated (`32/page`) `Statevector & Complex Amplitude Explorer` (safe for 10q/12q statevectors, search, negligible filter, `Re + Im` / `|α| & Phase` `rad`/`deg`, normalization validation), bounded Gate-by-Gate Evolution with timeline seek/playback and before/after probability & amplitude deltas, Studio/Code Lab `Visualize Results` integration with stale-snapshot detection & StrictMode-safe return preservation, Workspace run deep-links, Lesson Reader deep-links, `18` real Qiskit `2.6.3`/Aer `0.18.4` parity fixtures (`< 1e-9`), and `18` Chromium E2E screenshots.
- [ ] **Phase 5 — AI Quantum Intelligence**: Context-grounded AI Mentor, dedicated Circuit Explainer, deterministic-first Circuit Debugger, correction preview.
- [ ] **Phase 6 — Predict Before You Execute**: Prediction capture, deterministic theoretical comparison, finite-shot sampling feedback.
- [ ] **Phase 7 — My Workspace & Integration**: Personal saved circuits and code experiments, lesson/course completion summaries, cross-module continuity.
- [ ] **Phase 8 — Integration, Testing & Release**: End-to-end integration tests, security audit, performance benchmarking, SIH demo script.

---

## 5. Development Principles & Guardrails

1. **Deterministic Authority:** AI is an explanatory layer. It never simulates quantum circuits, verifies circuit correctness independently, or fabricates outcomes.
2. **Execution Security:** Never run arbitrary learner Python code inside the FastAPI process. All untrusted executions must run in isolated sandboxes.
3. **Scope Discipline:** No quizzes, MCQs, flashcards, graded assessments, instructor dashboards, performance analytics, leaderboards, or multi-backend UI in V1.
4. **Honest Quantum Behavior:** Real simulations using Qiskit Aer. Clear distinction between theoretical statevectors and finite-shot measurement statistics.

---

## 6. Local Development (Windows)

Quriosity runs locally with **no Neon credentials, PostgreSQL, Docker, Qiskit, or AI API keys** when `DATABASE_REQUIRED=false`. When you configure Neon PostgreSQL credentials in `backend/.env`, the API executes live `SELECT 1` readiness checks and Alembic migrations.

### Prerequisites

- Python `3.13` (`py -3.13 --version`)
- Node.js `v24.x` and npm `11.x` (`node --version`, `npm --version`)

### One-Time Setup

```powershell
# Backend virtual environment (Python 3.13)
py -3.13 -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
# Reproducible locked install (runtime + dev):
# backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.lock

# Frontend dependencies (reproducible from lockfile)
cd frontend
npm ci
cd ..

# Isolated Quantum Simulation Worker virtual environment (Python 3.13)
py -3.13 -m venv worker\.venv
worker\.venv\Scripts\python.exe -m pip install -r worker\requirements.txt pytest
```

### Database Configuration (`backend/.env`)

Create `backend\.env` only when connecting a Neon or PostgreSQL database (never commit `backend\.env` or `.env`):

```ini
DATABASE_REQUIRED=false
# Pooled runtime URL (PgBouncer pooler endpoint, used by FastAPI; normalized to postgresql+psycopg://)
DATABASE_URL=postgresql://<user>:<url-encoded-password>@<ep-name>-pooler.<region>.aws.neon.tech/<db>?sslmode=require&channel_binding=require
# Direct unpooled URL (used ONLY by Alembic migrations)
DATABASE_URL_DIRECT=postgresql://<user>:<url-encoded-password>@<ep-name>.<region>.aws.neon.tech/<db>?sslmode=require&channel_binding=require
```

- **Optional mode (`DATABASE_REQUIRED=false`):** API starts and `/api/v1/health/ready` returns HTTP 200 with `database.status = "not_configured"` (if unset) or `"unavailable"` (if configured & unreachable).
- **Required mode (`DATABASE_REQUIRED=true`):** `/api/v1/health/ready` verifies `SELECT 1` and returns HTTP 503 `SERVICE_NOT_READY` if `DATABASE_URL` is missing or unreachable.
- **Direct migration URL separation:** Alembic reads `DATABASE_URL_DIRECT` (or `TEST_DATABASE_URL_DIRECT` with `-x use_test_db=true`) and never falls back to `DATABASE_URL`.
- **Secrets:** Never commit `.env` or `backend/.env`, never paste credentials into logs or frontend `VITE_*` variables, and URL-encode special password characters (`@` -> `%40`, `/` -> `%2F`).

### Start Both Applications

```powershell
# Terminal 1 — FastAPI backend (http://127.0.0.1:8000)
.\scripts\dev-backend.ps1

# Terminal 2 — Vite frontend (http://127.0.0.1:5173)
.\scripts\dev-frontend.ps1

# Terminal 3 — Isolated Qiskit Aer Simulation Worker (optional unless running simulations)
.\scripts\dev-worker.ps1
# Or via Windows Command Prompt:
# scripts\dev-worker.cmd
```

Vite proxies `/api` requests to `http://127.0.0.1:8000`.

### Local URLs

- Frontend: `http://127.0.0.1:5173/`
- Learning Academy: `http://127.0.0.1:5173/learn`
- Quantum Circuit Studio: `http://127.0.0.1:5173/studio`
- Python & Qiskit Code Lab: `http://127.0.0.1:5173/code-lab`
- Dev backend health UI: `http://127.0.0.1:5173/__health` (dev-only; 404 in production builds)
- Dev design system reference: `http://127.0.0.1:5173/__design` (dev-only; 404 in production builds)
- Backend liveness: `http://127.0.0.1:8000/api/v1/health/live`
- Backend readiness: `http://127.0.0.1:8000/api/v1/health/ready`
- FastAPI OpenAPI docs: `http://127.0.0.1:8000/docs`

### Database & Alembic Commands

```powershell
# Check config & live connectivity (add -RequireConfigured to enforce non-empty URL)
.\scripts\check-db.ps1

# Alembic inspection & migrations (from scripts/)
.\scripts\db-migrate.ps1 -Command heads
.\scripts\db-migrate.ps1 -Command history
.\scripts\db-migrate.ps1 -Command offline
.\scripts\db-migrate.ps1 -Command upgrade
# Target isolated TEST_DATABASE_URL_DIRECT:
.\scripts\db-migrate.ps1 -Command upgrade -TestDb

# Validate & idempotently sync Learning Academy curriculum (from backend/)
.\.venv\Scripts\python.exe -m app.cli.sync_curriculum --validate-only
.\.venv\Scripts\python.exe -m app.cli.sync_curriculum --dry-run
.\.venv\Scripts\python.exe -m app.cli.sync_curriculum
# Target isolated TEST_DATABASE_URL_DIRECT:
.\.venv\Scripts\python.exe -m app.cli.sync_curriculum --use-test-db
```

### Verification Commands

```powershell
# Backend
cd backend
.\.venv\Scripts\pytest.exe -v
.\.venv\Scripts\ruff.exe check app tests alembic
.\.venv\Scripts\ruff.exe format --check app tests alembic
.\.venv\Scripts\mypy.exe
cd ..

# Worker quantum correctness & sandbox tests
cd worker
.\.venv\Scripts\python.exe -m pytest -v tests
cd ..

# Purge expired simulation runs (optional maintenance CLI)
cd backend
..\worker\.venv\Scripts\python.exe -m worker.cleanup
cd ..

# Frontend
cd frontend
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
cd ..
```

### Troubleshooting Database Connections

- **Connection scheme normalization:** Standard Neon URLs (`postgresql://` / `postgres://`) as well as `postgresql+psycopg://` or `postgresql+asyncpg://` are normalized automatically to `postgresql+psycopg://`.
- **Special characters in password:** Percent-encode characters such as `@`, `/`, `#`, or `:` before placing them in the URL.
- **Neon TLS & channel binding:** `?sslmode=require` is automatically upgraded to `sslmode=verify-full` using trusted CAs (`certifi`), alongside `channel_binding=require` (`SCRAM-SHA-256-PLUS`).
- **Alembic refuses pooled URL:** Set `DATABASE_URL_DIRECT` to the unpooled endpoint (`ep-...region.neon.tech`, without `-pooler`).
- **Pytest isolation:** Default `pytest` runs strictly offline unit tests (`not db_integration and not destructive_migration and not curriculum_lifecycle`); pass `-m db_integration` for non-destructive live test-branch checks, or `-m destructive_migration` / `-m curriculum_lifecycle` ONLY on verified local/CI ephemeral `DISPOSABLE_TEST_DATABASE_URL` PostgreSQL targets.
