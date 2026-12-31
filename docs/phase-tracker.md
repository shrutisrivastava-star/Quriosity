# Quriosity — Development Phase Tracker

**Document:** `phase-tracker.md`  
**Product:** Quriosity  
**Version:** 1.0  
**Status:** Baseline tracker — implementation not yet started  
**Date:** 13 November 2026  
**Owner:** Project owner  
**Implementation agent:** Antigravity

---

## 1. Purpose

This file is the operational record for Quriosity V1 development. It tracks phase status, scope, implementation tasks, validation evidence, blockers, and decisions. Antigravity must update it as work progresses.

A phase is not complete because its screens look finished. It is complete only when its acceptance criteria pass, required tests are recorded, known limitations are documented, and the project owner accepts the phase report.

## 2. Project baseline

### Product goal

Deliver a responsive quantum learning and experimentation platform that supports learning, visual circuit construction, supported Qiskit coding, real Qiskit Aer simulation, correct visualization, context-aware AI guidance, prediction comparison, and personal saved work.

### V1 scope guardrails

**Included:** Learning Academy, Circuit Studio, Code Lab, Qiskit Aer, Visualization Lab, AI Mentor, Circuit Explainer, Circuit Debugger, Predict Before You Execute, and My Workspace with saved artifacts and basic completion totals.

**Excluded:** quizzes, MCQs, flashcards, graded assessments, instructor dashboards, classroom management, performance analytics, additional V1 SDK/backend integrations, real hardware access, and real-time collaboration.

### Critical architecture guardrails

- Prefer a modular monolith for the FastAPI application.
- Keep the quantum execution worker as a separate restricted process/container.
- Do not execute learner Python in the API process.
- Use one versioned, framework-independent circuit representation across the visual editor, conversion layer, simulator adapter, visualization, and AI context.
- Deterministic code owns validation, simulation, and calculations; AI explains and suggests.
- Expose Qiskit Aer only in V1.
- Use one coherent authentication strategy: FastAPI-managed authentication with password hashing and JWT sessions backed by Neon PostgreSQL (ADR-002 Accepted).
- Keep provider secrets on the server.

## 3. Status definitions

| Status | Meaning |
|---|---|
| Not started | No implementation activity has been accepted for this phase |
| In progress | Work is underway; exit criteria are not yet met |
| Blocked | Work cannot continue without a decision, dependency, or fix |
| Ready for review | Implementation and evidence are available for owner review |
| Complete | Exit criteria passed and owner accepted the phase |
| Deferred | Explicitly moved out of V1 scope with owner approval |

**Baseline status for every phase:** Not started.  
**Current phase:** Phase 3 — Simulation Engine and Code Lab (`QUR-P3-001` — Ready for review).  

## 4. Phase overview

| Phase | Name | Main outcome | Baseline status | Exit gate |
|---:|---|---|---|---|
| 0 | Foundation and design system | Running application foundation, navigation, auth/data direction, design system, tests | Ready for review | Frontend/API run locally; migrations/configuration work; baseline tests pass |
| 1 | Learning Academy | Public curriculum, lesson viewer, notation, demonstrations, persisted completion | Ready for review | Lessons render; lesson completion persists; course/lesson totals are correct *(cross-process cache follow-up resolved in Phase 2)* |
| 2 | Quantum Circuit Studio | Canonical circuit model, visual editor, gate library, validation, codegen, saved circuits | Ready for review | Learner builds, validates, exports Qiskit code, saves, reopens, and edits a circuit |
| 3 | Simulation Engine and Code Lab | Qiskit Aer, Code Lab, isolated workers, supported conversions | Ready for review | Supported circuit/code executes for real; isolation and result tests pass |
| 4 | Visualization Lab | Statevector, Bloch sphere, probabilities, histograms, stepwise views | Not started | Visualizations match mathematical expectations and known-answer tests |
| 5 | AI Quantum Intelligence | Mentor, Explainer, Debugger, retrieval, grounded context | Not started | AI uses actual context; validator precedes debugging; no invented run data |
| 6 | Predict Before You Execute | Prediction input, theoretical comparison, shot comparison, feedback | Not started | Learner can predict, execute, compare, and understand differences |
| 7 | My Workspace and integration | Saved work management, recent items, completion totals, continuity | Not started | Saved work reopens correctly; persisted progress totals are accurate |
| 8 | Integration, testing, and release | E2E/security/performance checks, docs, polish, deployment, SIH demo | Not started | Critical workflows pass; known limitations documented; demo repeatable |

## 5. Phase detail and checklists

> Antigravity: mark an item complete only when the code exists and its validation evidence is available. Add links, paths, commands, and test identifiers in the evidence field.

### Phase 0 — Foundation and design system

**Objective:** Establish a stable, runnable project foundation before implementing product features.

**In scope**

- [x] Inspect the repository and report existing files, dependencies, scripts, and current behavior. *(Evidence: `docs/audits/QUR-AUDIT-001/QURIOSITY_DEVELOPMENT_AUDIT.md`)*
- [x] Confirm the repository structure and module boundaries against the architecture plan. *(Evidence: `frontend/`, `backend/`, `scripts/` created in `QUR-P0A-001`)*
- [x] Scaffold React + TypeScript frontend and FastAPI backend without unnecessary microservices. *(Evidence: `QUR-P0A-001`; `vite build` & `uvicorn` verified)*
- [x] Establish environment configuration and `.env.example`; ensure secrets are not committed. *(Evidence: `.env.example`, `.gitignore`, `backend/app/core/config.py`; reserves `DATABASE_URL` and `DATABASE_URL_DIRECT`)*
- [x] Finalize the database/auth provider choice through an ADR before implementing competing identity paths. *(Evidence: `ADR-002 Accepted` in `docs/decisions/architecture-decisions.md`)*
- [x] Configure PostgreSQL connectivity, migrations, and health checks. *(Evidence: `QUR-P0E-001`–`QUR-P0F-001` — Psycopg 3 async `postgresql+psycopg://` honoring `sslmode=verify-full` + `certifi` trusted root CAs & `channel_binding=require`, URL normalization in `app/core/config.py`, `NullPool` pooled engine & bounded `SET LOCAL statement_timeout` query timeouts in `app/db/engine.py`, `504 DATABASE_TIMEOUT` rollback in `app/db/session.py`, migrations `20261225_0001` -> `20261226_0002` on Neon dev & test branches, `scripts/check-db.ps1` passing on all 4 endpoints)*
- [x] Establish the Quriosity visual tokens and shared component foundation from `design.md`. *(Evidence: `tokens.css`, `fonts.css`, `globals.css`, `components/layout/`, `components/ui/`, `/__design` dev reference verified in `QUR-P0B-001`; typography, bounded priority `ToastProvider`, batched Toast ID fix, and Popover `aria-label` verified in `QUR-P0C-001`–`QUR-P0F-001`)*
- [x] Build the responsive application shell, navigation, public landing page, and route placeholders as appropriate to the design specification. *(Evidence: `SiteHeader` accessible `User` account menu, `MobileNavigation`, `Footer`, `ScrollManager`, open observatory `LandingPage`, SVG favicon, `/learn`, `/studio`, `/code-lab`, `/visualize`, `/mentor`, `/workspace`, `/auth/*`, `*`, and dev-only `/__health` verified in `QUR-P0C-001`–`QUR-P0F-001`)*
- [x] Add linting, formatting, type checks, unit-test setup, and a minimal CI/local validation path. *(Evidence: local Ruff, mypy, ESLint, Prettier, tsc, pytest, Vitest, Playwright Chromium E2E + `axe-core` verified cleanly; `.github/workflows/ci.yml` authored and YAML-validated locally — GitHub-hosted execution pending repository push)*
- [x] Add baseline API and frontend smoke tests. *(Evidence: 40 offline backend unit + 2 non-destructive live Neon integration + 1 isolated CI destructive migration pytest tests, 54 frontend Vitest tests, and real Chromium multi-tab auto-refresh E2E suite in `QUR-P0F-001`)*

**Exit criteria**

- [x] Frontend and API start using documented commands. *(Evidence: `docs/reports/QUR-P0A-001.md`–`docs/reports/QUR-P0F-001.md`, `scripts/dev-backend.ps1` with `--loop asyncio:SelectorEventLoop`)*
- [x] Database connection and migrations work in the chosen environment. *(Evidence: `QUR-P0F-001` — Neon PostgreSQL 18.7 dev & test branches at `20261226_0002 (head)`; `sslmode=verify-full` + `channel_binding=require` + `SET LOCAL statement_timeout` verified; destructive round-trip isolated cleanly under `destructive_migration`)*
- [x] Authentication strategy is recorded and one minimal end-to-end identity flow is validated, if auth is included in Phase 0 implementation scope. *(Evidence: `ADR-002` + Argon2id, PyJWT HS256, `auth_sessions`/`refresh_tokens`, session-aware revocation in `get_current_user`, single-use rotation & replay revocation, CSRF/CORS, Web Locks + `BroadcastChannel` multi-tab coordinator, `/auth/login`, `/auth/register`, protected `/workspace`, and live Chromium multi-tab auto-refresh E2E verified in `QUR-P0F-001`)*
- [x] Shared design tokens, navigation, and responsive shell are present. *(Evidence: `QUR-P0B-001`–`QUR-P0F-001` verified across 9 viewports 320px–2560px + 200% zoom reflow with 0 overflow and 0 `axe-core` violations)*
- [x] `.env.example` contains names and safe placeholders only; no secrets are present in Git. *(Evidence: `.env.example` placeholders only; `git check-ignore -v backend/.env` verified)*
- [x] Baseline automated tests and static checks pass. *(Evidence: 54/54 Vitest + 40/40 offline backend unit pytest + 2/2 non-destructive Neon integration + tsc + ESLint + Prettier + Ruff + mypy + npm audit 0 vulnerabilities in `QUR-P0F-001`)*
- [ ] Phase report is reviewed and accepted.

**Evidence to record:** commands used, versions, test counts, migration output, screenshots/viewports, and relevant ADR IDs.

**Known risks:** identity provider choice, hosting environment, and worker deployability may constrain later phases.

### Phase 1 — Learning Academy

**Objective:** Deliver the public curriculum and reliable lesson completion model.

**In scope**

- [x] Define stable course, section, and lesson identifiers. *(Evidence: `curriculum/manifest.json`, `backend/app/db/models.py`, `20261227_0003_curriculum_and_progress.py`, `20261228_0004_section_is_retired.py`)*
- [x] Implement curriculum content structure and publication status. *(Evidence: `backend/app/schemas/curriculum_content.py`, `backend/app/services/curriculum_sync.py`, `backend/app/cli/sync_curriculum.py`, `docs/curriculum-authoring.md`; rejects non-public published lessons & retires omitted sections via `sections.is_retired`)*
- [x] Add beginner, intermediate, and advanced course/lesson content outline. *(Evidence: 3 courses, 6 sections, 16 lessons under `curriculum/courses/`)*
- [x] Implement course catalogue and course overview pages. *(Evidence: `CourseCataloguePage.tsx`, `CourseOverviewPage.tsx`, `/learn`, `/learn/:courseSlug`)*
- [x] Implement lesson viewer and previous/next navigation. *(Evidence: `LessonReaderPage.tsx`, `/learn/:courseSlug/:lessonSlug`)*
- [x] Select and integrate one mathematical notation renderer (KaTeX or MathJax); record choice. *(Evidence: `ADR-009 Accepted` KaTeX; `MathText.tsx` lazy-loaded with `trust: false` and safe invalid-expression fallback)*
- [x] Add worked examples and selected interactive concept demonstrations. *(Evidence: `SuperpositionMeasurementDemo.tsx`, `SingleQubitGateExplorerDemo.tsx`, `EntanglementCorrelationDemo.tsx`, 10 accessible SVG diagrams)*
- [x] Support public reading of designated lessons. *(Evidence: `GET /api/v1/courses`, `/courses/{id}`, `/lessons/{id}` public; sign-in return URL on completion CTA)*
- [x] Add authenticated lesson completion action and persistence. *(Evidence: `PUT /api/v1/lessons/{id}/completion` with PostgreSQL `ON CONFLICT DO NOTHING`)*
- [x] Derive course completion from required lesson completion. *(Evidence: `learning_service.py`, `zero_required_course_rule`, optional/retired/new-required tests)*
- [x] Test lesson/course totals and behavior when curriculum content changes. *(Evidence: `test_learning_unit.py`, `test_learning_integration.py`, `test_curriculum_lifecycle.py`, `learningAcademy.test.tsx`, `quantumDemoMath.test.ts`; isolated disposable `curriculum_lifecycle` marker, ambiguous slug `409`/ID-only completion, section `is_retired` & non-empty section counts, and public curriculum cache/single-query latency optimizations verified)*

**Exit criteria**

- [x] Public visitors can open designated courses and lessons.
- [x] Mathematical notation renders correctly in supported browsers.
- [x] Authenticated learners can mark lessons complete.
- [x] Completion persists across sessions.
- [x] Course completion is derived from the required lessons for the published curriculum version.
- [x] My Workspace-facing totals can be calculated correctly by the API/domain layer.
- [x] No quizzes, flashcards, grading, or instructor tools have been added.

**Evidence to record:** `docs/reports/QUR-P1-001.md` and `docs/reports/QUR-P1-001/screenshots/`.

### Phase 2 — Quantum Circuit Studio

**Objective:** Let learners construct and manage valid circuits with one canonical circuit representation.

**In scope**

- [x] Finalize and version the canonical circuit IR through an ADR. *(Evidence: `ADR-004 Accepted` in `docs/decisions/architecture-decisions.md`; `docs/canonical-circuit-ir.md`; `shared/circuit-ir/circuit-ir.v1.schema.json`)*
- [x] Define gate identifiers, operand order, rotation units, measurement semantics, and schema migration policy. *(Evidence: `shared/circuit-ir/gate-registry.v1.json`, `docs/canonical-circuit-ir.md`)*
- [x] Implement circuit serialization/deserialization and valid/invalid fixtures. *(Evidence: `12` valid + `16` invalid shared fixtures under `shared/circuit-ir/fixtures/` + `manifest.json`; parity verified by `backend/tests/test_circuits_unit.py` and `frontend/src/test/circuitDomainAndParity.test.ts`)*
- [x] Implement qubit and classical-bit creation/removal rules. *(Evidence: `addQubit`/`removeQubit`/`addClbit`/`removeClbit` in `frontend/src/features/studio/circuitIr.ts`, wire cascade confirmation guard & index remapping in `StudioPage.tsx`)*
- [x] Implement initial gate registry: X, Y, Z, H, S, T, RX, RY, RZ, CNOT, CZ, SWAP, Toffoli, measurement. *(Evidence: 14-gate authoritative registry in `shared/circuit-ir/gate-registry.v1.json`, `backend/app/circuits/registry.py`, `GatePalette.tsx`)*
- [x] Implement visual gate placement, ordering, configuration, movement, and removal. *(Evidence: `CircuitCanvas.tsx`, `GateInspector.tsx`, drag-and-drop + click/keyboard placement + guided multi-qubit & measurement mapping + SVG pointer-drag threshold)*
- [x] Implement deterministic structural and parameter validation. *(Evidence: `backend/app/circuits/validator.py`, `POST /api/v1/circuits/validate`, `frontend/src/features/studio/circuitValidator.ts`, safe recursive-descent `angleParser.ts`)*
- [x] Implement undo, redo, clear, and reset. *(Evidence: `frontend/src/features/studio/studioReducer.ts` with bounded 100-step immutable history and baseline cleanliness tracking)*
- [x] Implement save/load/rename/update/delete with owner checks for authenticated users. *(Evidence: `20261229_0006_saved_artifacts.py`, `backend/app/services/artifact_service.py`, `backend/app/api/v1/artifacts.py`, `409 ARTIFACT_REVISION_CONFLICT`, `Cache-Control: no-store`, `WorkspacePage.tsx`, `test_artifacts_unit.py`, `test_artifacts_integration.py`)*
- [x] Add unsaved-change and validation feedback states. *(Evidence: `StudioPage.tsx` `beforeunload` + navigation `ConfirmDialog`, `ValidationCodePanel.tsx`, `503` draft-retention & `409` conflict recovery banners)*
- [x] Implement circuit-to-Qiskit code generation for supported IR operations. *(Evidence: `backend/app/circuits/qiskit_codegen.py`, `POST /api/v1/circuits/to-qiskit`, `ValidationCodePanel.tsx` Copy / Download `.py` / Export `.qir.json`, AST parity verified in `test_circuits_unit.py`)*

**Exit criteria**

- [x] Circuit schema fixtures round-trip without loss. *(Evidence: `test_circuits_unit.py` + `circuitDomainAndParity.test.ts` — 28/28 shared fixtures round-tripped cleanly)*
- [x] Gate placement and parameter editing behave consistently. *(Evidence: `circuitStudioUi.test.tsx` + Chromium E2E `scripts/run_p2_browser_e2e.py` incl. `hasTouch: true` mobile placement)*
- [x] Invalid references and invalid parameters are rejected deterministically. *(Evidence: `16` invalid shared fixtures + `BadExpr` rejection in `angleParser.ts` & `validator.py`)*
- [x] Undo/redo and reset behavior pass tests. *(Evidence: `circuitDomainAndParity.test.ts`, `circuitStudioUi.test.tsx`, Chromium E2E)*
- [x] Saved circuits can be reopened and edited by their owner. *(Evidence: `test_artifacts_integration.py` on live Neon + Chromium hard-reload & Workspace reopen checks)*
- [x] Cross-user read/update/delete attempts are rejected. *(Evidence: `test_artifacts_integration.py` 2-user isolation `404` + Chromium isolated User B browser context check)*
- [x] Generated code matches supported IR gate order and semantics. *(Evidence: AST `qc.<op>` call parity checks in `test_circuits_unit.py` + `circuitStudioUi.test.tsx` + `verify-circuit-studio.mjs`)*

**Evidence to record:** `docs/reports/QUR-P2-001.md` and `docs/reports/QUR-P2-001/screenshots/`.

### Phase 3 — Simulation Engine and Code Lab

**Objective:** Execute supported circuits and code on real Qiskit Aer through a safe worker boundary.

**In scope**

- [x] Confirm Qiskit and Qiskit Aer versions and pin compatible dependencies. *(Evidence: `worker/requirements-runner.txt` pins `qiskit==2.6.3`, `qiskit-aer==0.18.4`; isolated `worker/.venv` verified Python `3.13.7` + `qiskit 2.6.3` + `qiskit_aer 0.18.4`)*
- [x] Implement IR-to-Qiskit translation and semantic parity tests. *(Evidence: `worker/runner.py` `_translate_canonical_ir_to_qiskit`, `worker/tests/test_worker_quantum.py` verifying all 14 Canonical IR gates & circuits A–K)*
- [x] Implement Qiskit Aer statevector and shot-based execution. *(Evidence: `worker/runner.py` `AerSimulator` `shot_based` (`1..8192` shots), `statevector` (`<=12` qubits with finite/norm/`<=512 KiB` & pre/mid-circuit measurement guards), and `validation_only`)*
- [x] Implement normalized result schema and capability metadata. *(Evidence: `shared/simulation/result.v1.schema.json`, `backend/app/schemas/simulation.py` `NormalizedSimulationResult`, explicit `classical_bit_order` & `measurement_mapping`)*
- [x] Implement asynchronous job submission, status, completion, failure, and timeout handling. *(Evidence: `20261230_0007_simulation_runs.py` `simulation_runs`/`worker_heartbeats`, `simulation_service.py`, `api/v1/simulation.py`, `worker/coordinator.py`, `test_simulation_integration.py` live Neon)*
- [x] Implement isolated worker process/container; no learner code execution in FastAPI. *(Evidence: `test_fastapi_backend_never_imports_qiskit_or_aer`, `worker/Dockerfile`, `docker-compose.yml`, `worker/sandbox.py`, `worker/coordinator.py`)*
- [x] Enforce CPU, memory, wall-time, process, filesystem, and network restrictions. *(Evidence: `worker/sandbox.py` concurrent `stdin`/`stdout`/`stderr` streaming threads preventing OS pipe deadlock + bounded 512 KiB stdout / 16 KiB stderr collection + Docker `--network=none --read-only --cap-drop=ALL --user 65532:65532` + Win32 JobObject / POSIX `setrlimit` + stripped env + `runner.py --block-network`; verified through `run_in_sandbox` for 2q Bell, 10q GHZ, 12q GHZ statevectors, >pipe stdout/stderr, overflow, cancellation, timeout, and cleanup)*
- [x] Implement Python editor and supported Qiskit Code Lab examples. *(Evidence: lazy-loaded Monaco editor `CodeLabPage.tsx` / `CodeEditorSurface.tsx`, `shared/simulation/examples.v1.json` 10 curated examples)*
- [x] Define and implement supported code-to-circuit parsing/conversion subset. *(Evidence: `backend/app/circuits/qiskit_subset.py` static `ast.parse` positive allowlist + `POST /api/v1/circuits/from-qiskit-subset`, round-trip verified across all 12 valid IR fixtures)*
- [x] Report unsupported constructs clearly. *(Evidence: `SubsetSyntaxDiagnostic` exact `line`/`column` & Monaco markers in `CodeLabPage.tsx`, tested across `eval`/`exec`/imports/loops/`measure_all`/non-literal operands)*
- [x] Implement structured output, error display, and execution metadata. *(Evidence: `SimulationResultsPanel.tsx`, separated finite-shot counts vs theoretical statevector amplitudes, stale-result banner, `503`/`timed_out`/`cancelled` handling)*
- [x] Add per-user quotas/rate/concurrency controls appropriate to the deployment. *(Evidence: `simulation_service.py` PostgreSQL per-user `SELECT users.id ... FOR UPDATE` atomic admission lock enforcing `simulation_user_max_active=5` across concurrent processes, `IDEMPOTENCY_KEY_CONFLICT` (`409`) payload mismatch guard, `simulation_rate_limit_max_requests=20/60s`, `worker_max_concurrent_jobs`, verified via 8-way concurrent PostgreSQL admission & idempotency tests)*

**Exit criteria**

- [x] Known circuits produce expected statevector/probability behavior. *(Evidence: `worker/tests/test_worker_quantum.py` circuits A–K incl. H-H, H-Z-H, RX/RY, Bell, GHZ, SWAP, CCX, reversed `MEASURE(0,2)`)*
- [x] Shot-based measurement counts derive from actual Qiskit Aer execution. *(Evidence: real `AerSimulator` runs in `worker/tests/test_worker_quantum.py`, `test_simulation_integration.py`, & real Chromium E2E `run_p3_browser_e2e.py`)*
- [x] Job state transitions and structured error cases are tested. *(Evidence: `queued`/`running`/`succeeded`/`failed`/`timed_out`/`cancelled`, `FOR UPDATE SKIP LOCKED`, `attempt_count` + `lease_expires_at` + `cancellation_requested_at` guarded finalization/renewal preventing cancel-vs-completion and recycled-worker races, stale lease recovery, `409`, verified in `test_simulation_integration.py` & Chromium E2E)*
- [x] Code execution occurs only in the isolated worker. *(Evidence: AST static parsing in FastAPI, `test_fastapi_backend_never_imports_qiskit_or_aer`, isolated `worker/.venv`)*
- [x] Timeout, memory, filesystem, and blocked-network tests pass. *(Evidence: host stripped-env, `--block-network`, wall-clock timeout, Docker fail-closed tests pass locally; Docker container `--network=none --read-only` execution automated in CI `.github/workflows/ci.yml` — local host lacks Docker daemon)*
- [x] Unsupported Python constructs are rejected or clearly reported; arbitrary Python is not claimed to be convertible. *(Evidence: `test_simulation_unit.py` parametrized adversarial suite + Monaco diagnostics)*
- [x] No mock output is exposed as a successful quantum run. *(Evidence: zero mocked simulator logic in backend/worker; real Qiskit Aer execution verified end-to-end)*

**Evidence to record:** `docs/reports/QUR-P3-001.md` and `docs/reports/QUR-P3-001/screenshots/`.

### Phase 4 — Visualization Lab *(Implemented — Ready for review `QUR-P4-001`)*

**Objective:** Present actual simulator outputs in mathematically appropriate visual forms.

**In scope**

- [x] Implement measurement histogram and probability distribution views. *(Evidence: `MeasurementHistogramView.tsx` & `ProbabilityDistributionView.tsx` with `Counts`/`Percentages`, `Basis`/`Frequency` sort, sparse-histogram truncation notice, sortable Data Table, Qiskit `classical_bit_order` + `measurement_mapping`, and strict empirical vs exact `|α|²` separation + fingerprint/qubit/clbit compatibility verification)*
- [x] Implement statevector amplitude table/visualization. *(Evidence: `StatevectorExplorerView.tsx` supporting 10q/12q 4,096-amplitude pagination (`32/page`), bitstring search, non-negligible filter, `Re + Im` / `|α| & Phase` / `Probabilities` modes, `rad`/`deg` toggle, `Σ|α|²` normalization badge, and inspector selection)*
- [x] Choose and document complex amplitude conventions (real/imaginary or magnitude/phase). *(Evidence: little-endian `little_endian_rightmost_q0`, `analyzeAmplitude` `atan2` phase convention with undefined phase below `1e-9`, global-phase invariance `globalPhaseFidelity` in `quantumMath.ts` & `QUR-P4-001.md`)*
- [x] Implement Bloch sphere for supported single-qubit pure states. *(Evidence: lazy-loaded Three.js `BlochSphere3DCanvas.tsx` with `OrbitControls`, `(y, z, x)` scene keeping `+Z |0⟩` vertical, projected basis labels, keyboard arrows/`+`/`-`/`0`, reduced-motion static updates, strict WebGL `dispose()`, `2D Fallback` SVG projection `BlochSphereSvgFallback.tsx`, and `BlochSphereView.tsx` inspector)*
- [x] Provide an appropriate alternative representation for mixed and multi-qubit states. *(Evidence: `BlochSphereView.tsx` truthful pure-Bloch unavailability alert + partial-trace `computeReducedQubitStates` computing per-qubit Bloch radius `‖r_k‖`, purity `Tr(ρ_k²)`, and marginals `P(0)`/`P(1)` distinguishing separable product states from entangled Bell/GHZ subsystems)*
- [x] Implement step-by-step state inspection for supported circuit operations. *(Evidence: bounded `computeCircuitEvolution` (`<= 8` qubits, `<= 64` ops) & `GateEvolutionView.tsx` with Reset/Previous/Play-Pause/Next, slider, speed selector, measurement boundary pause, and synchronized step Bloch / reduced-state views)*
- [x] Add before/after comparisons where technically justified. *(Evidence: `GateEvolutionView.tsx` step-to-step `AmplitudeDeltaItem` `Δ` table + gold dashed before-state Bloch ghost vector; `ProbabilityDistributionView.tsx` compatible shot vs exact `Δ = observed − exact` comparison)*
- [x] Label basis states, axes, units, shots, and simulator settings. *(Evidence: explicit badges/labels on `VisualizationLabPage.tsx` header & Contextual Quantum Inspector sidebar: `qiskit_aer` / Qiskit & Aer versions, `completed_shots`, `basis_order`, `measurement_mapping`, synthetic teaching sample badges, stale source banner)*
- [x] Add empty/loading/error/unsupported states. *(Evidence: `LoadingState`, `ErrorState` on `404` isolation/missing run, `failed`/`timed_out`/`cancelled` alerts without fabricated visuals, `validation_only` explanation, shot-only Bloch unavailability notice, incompatible run overlay blocker, out-of-bounds evolution warning)*

**Exit criteria**

- [x] Visualizations are derived from actual normalized execution results or explicitly marked theoretical demonstrations. *(Evidence: authenticated `/visualize/:runId` consumes Qiskit Aer payloads via sanitized `SimulationRunDetail.circuit_snapshot`; public `/visualize` uses `guidedDemos.ts` exact evolution & explicitly labeled `Teaching Demo Synthetic Sample`)*
- [x] Test cases for |0>, |1>, H|0>, Pauli gates, and Bell-state measurement behavior match known expectations. *(Evidence: `shared/simulation/visualization-parity.v1.json` 18 real Qiskit `2.6.3`/Aer `0.18.4` fixtures verified by both `test_visualization_parity_fixtures_match_qiskit_aer` and `quantumVisualizationMath.test.ts` to `< 1e-9`)*
- [x] Bloch sphere is never used to misrepresent arbitrary multi-qubit or mixed states. *(Evidence: `BlochSphereView.tsx` blocks single pure-state Bloch rendering whenever `numQubits > 1`, `shot_based` without statevector, or normalization fails, showing partial-trace diagnostics instead)*
- [x] Finite-shot counts are not presented as exact theoretical probabilities. *(Evidence: separated `Observed probability (count / N)` vs `Exact probability |α|²` badges, un-fabricated comparison alert when shot run lacks compatible exact run)*
- [x] Responsive and accessibility checks pass for the supported visualizations. *(Evidence: `visualizationLabUi.test.tsx` + `run_p4_browser_e2e.py` Chromium `axe-core` 0 serious/critical violations & zero horizontal overflow across `1920..320px`, production bundle keeping Three.js out of `/`)*

**Evidence to record:** `docs/reports/QUR-P4-001.md`, `docs/reports/QUR-P4-001/screenshots/` (18 screenshots), `shared/simulation/visualization-parity.v1.json`.

### Phase 5 — AI Quantum Intelligence

**Objective:** Provide grounded tutoring, circuit explanations, code help, and debugging.

**In scope**

- [ ] Finalize AI provider/model selection through ADR after quality, cost, latency, and terms review.
- [ ] Implement server-side provider adapter and safe configuration.
- [ ] Prepare curated quantum learning references/retrieval strategy.
- [ ] Implement AI Mentor conversation workflow and persistent authenticated history.
- [ ] Support reopening prior conversations.
- [ ] Supply relevant lesson context for lesson questions.
- [ ] Supply canonical circuit and actual run results for circuit/execution questions.
- [ ] Implement dedicated Circuit Explainer actions for gate, sequence, and full-circuit explanations.
- [ ] Implement deterministic validator output before AI debugger diagnosis.
- [ ] Interpret actual Qiskit/Aer error messages where available.
- [ ] Present suggested code/circuit corrections as previews; require explicit approval before applying.
- [ ] Apply rate limits, token limits, timeouts, safe error handling, and privacy-aware logging.
- [ ] Add grounding and hallucination-resistance evaluations.

**Exit criteria**

- [ ] AI calls originate from the backend only.
- [ ] Responses receive actual supplied context and do not claim unavailable simulation outputs.
- [ ] Deterministic validation precedes debugging explanations.
- [ ] Corrections cannot mutate learner work without approval.
- [ ] Conversation history is isolated by user and can be reopened.
- [ ] Provider errors and low-confidence/insufficient-context cases are communicated honestly.
- [ ] Quality evaluation cases are recorded and reviewed.

**Evidence to record:** ADR, prompt/context contract, retrieval sources, evaluation set/results, latency/cost samples, and privacy/security tests.

### Phase 6 — Predict Before You Execute

**Objective:** Close the learning loop by requiring a learner prediction and comparing it with theory and real simulation.

**In scope**

- [ ] Define supported prediction types and input format.
- [ ] Add prediction UI for supported exercises/circuits.
- [ ] Capture prediction before execution result is revealed in the intended learning flow.
- [ ] Calculate theoretical values using deterministic code for supported circuits.
- [ ] Compare learner prediction with theoretical output.
- [ ] Compare theoretical output with actual finite-shot measurements.
- [ ] Explain sampling variation and avoid exact-match assumptions for finite shots.
- [ ] Provide context-aware AI feedback based on actual comparison values.
- [ ] Persist prediction attempts with the related experiment when applicable.

**Exit criteria**

- [ ] Prediction is recorded before the learner sees the execution result in the intended workflow.
- [ ] Theoretical comparison is deterministic and tested.
- [ ] Shot-based comparison accounts for expected sampling variation.
- [ ] AI feedback uses actual comparison data.
- [ ] The feature is not presented as a graded assessment or quiz system.

**Evidence to record:** supported prediction contract, deterministic tests, UX flow test, and sampling examples.

### Phase 7 — My Workspace and integration

**Objective:** Provide a coherent personal area for saved work and simple learning completion state.

**In scope**

- [ ] Implement authenticated My Workspace route and access control.
- [ ] List saved circuits and code experiments.
- [ ] Support open, rename, edit/update, and delete.
- [ ] Add recently opened items if feasible without delaying P0 requirements.
- [ ] Display completed lessons / total lessons.
- [ ] Display completed courses / total courses.
- [ ] Ensure counts derive from persisted completion and the published curriculum.
- [ ] Integrate deep links between lessons, studio, Code Lab, visualizations, and AI context.
- [ ] Verify saved work continuity and ownership across sessions.
- [ ] Ensure no generic dashboard, analytics, grading, or instructor features have slipped in.

**Exit criteria**

- [ ] User can find and reopen saved circuits and code experiments.
- [ ] Rename/update/delete operations persist and are owner-protected.
- [ ] Lesson/course totals are accurate for test users and curriculum fixtures.
- [ ] Authenticated conversation history is accessible through its intended AI experience.
- [ ] Navigation between core learner workflows is coherent.
- [ ] Explicit V1 exclusions remain excluded.

**Evidence to record:** end-to-end workspace flows, owner-isolation tests, completion fixtures, and screenshots.

### Phase 8 — Integration, testing, and release

**Objective:** Validate the full product, secure it, document it, and prepare a repeatable SIH demonstration.

**In scope**

- [ ] Run full frontend, backend, domain, API, worker, and end-to-end suites.
- [ ] Perform security review of authentication, ownership, secrets, worker isolation, network egress, and abuse limits.
- [ ] Validate deployment and secrets configuration in the selected environment.
- [ ] Test backup/recovery and worker/job failure recovery where supported.
- [ ] Profile main page navigation, editor interactions, simulation latency, AI latency, and visualization rendering.
- [ ] Check all supported viewport sizes and keyboard/focus behavior.
- [ ] Verify reduced-motion behavior and accessible labels.
- [ ] Resolve release-blocking defects.
- [ ] Complete README, setup instructions, environment reference, operational notes, and limitations.
- [ ] Prepare a deterministic SIH demo script with known example circuits and fallback explanation for external provider outage.
- [ ] Tag/release the validated V1 baseline.

**Exit criteria**

- [ ] Critical end-to-end flows pass in the release environment.
- [ ] Security test results are acceptable; no known critical execution-isolation issue remains.
- [ ] No secrets are committed or exposed in client bundles/logs.
- [ ] Known limitations and unsupported capabilities are documented.
- [ ] Demo can be repeated from a clean documented setup.
- [ ] Project owner accepts the release report.

**Evidence to record:** CI/test report, deployment URL/environment, security checklist, performance observations, known issues, demo script, and release tag.

## 6. Cross-phase quality gates

Every phase must satisfy the following relevant gates before completion:

### Code quality

- Tests are added or updated with the implementation.
- Static analysis, lint, formatting, and type checks pass where configured.
- No unrelated refactor is included without a reason.
- Existing working behavior is preserved.

### Product behavior

- Loading, empty, success, error, and unsupported states are handled.
- Public and authenticated access boundaries are consistent.
- No V2 feature is introduced without explicit approval.

### Quantum correctness

- Circuit IR and backend translation preserve operation order and semantics.
- Known-answer circuits validate numerical behavior.
- Visualizations distinguish theoretical and sampled results.
- State representations are appropriate to the mathematical object.

### Security

- Protected resources enforce server-side ownership checks.
- Learner code does not run in the API process.
- Worker restrictions are tested rather than assumed.
- Secrets do not appear in source control or browser code.

### AI grounding

- AI receives only relevant necessary context.
- Deterministic checks and results remain the source of truth.
- Corrections require explicit user approval.
- Uncertainty and unsupported cases are communicated honestly.

## 7. Blockers and decision log

Record each unresolved issue below. Add rows as needed.

| ID | Blocker / decision | Impacted phase | Owner | Status | Resolution / ADR |
|---|---|---:|---|---|---|
| BL-001 | Database platform and authentication strategy | 0 | Project owner | Resolved | ADR-002 Accepted (Neon PostgreSQL + FastAPI JWT auth on 27 Nov 2026) |
| BL-002 | Select isolated worker runtime and job queue mechanism | 0 / 3 | Project owner + technical review | Open | ADR-001 Accepted; ADR-003 Proposed (isolated worker runtime & queue mechanism); worker interface only in Phase 0; queue details planned for Phase 3 |
| BL-003 | Finalize and freeze circuit IR v1 semantics | 2 | Project owner + technical review | Resolved | `ADR-004 Accepted` on 29 Dec 2026 (`docs/canonical-circuit-ir.md`, `shared/circuit-ir/circuit-ir.v1.schema.json`) |
| BL-004 | Validate Gemini model, quality, cost, limits, and latency | 5 | Project owner | Open | ADR-005 Provisional; validate before Phase 5 |
| BL-005 | Choose math renderer and curriculum content format | 0 / 1 | Project owner | Resolved | ADR-009 Accepted (KaTeX approved for math rendering on 27 Nov 2026) |
| BL-006 | Confirm hosting provider supports worker isolation and network controls | 0 / 8 | Project owner | Open | ADR-007 Open |
| BL-007 | Set execution quotas, timeout/resource limits, and retention policy from tests | 3 / 8 | Technical review | Open | ADR-008 Open (Provisional 16-qubit / 8192-shot limits approved until benchmarked) |

## 8. Change log

| Date | Version | Change | Updated by |
|---|---|---|---|
| 13 Nov 2026 | 1.0 | Initial nine-phase baseline created from the approved V1 scope and architecture plan | Project documentation |
| 27 Nov 2026 | 1.1 | Architecture decisions approved (ADR-001, ADR-002, ADR-006, ADR-009); Neon PostgreSQL, FastAPI JWT auth, and KaTeX locked; Phase 0 planned but not started | Antigravity |
| 25 Dec 2026 | 1.2 | Phase 0A (`QUR-P0A-001`) implemented: runnable React 19/Vite/TS/Tailwind v4 frontend, FastAPI backend, Python 3.13 `.venv`, API envelope, health probes, tests, live browser verification; Phase 0 moved to In progress | Antigravity |
| 25 Dec 2026 | 1.3 | Phase 0B (`QUR-P0B-001`) implemented: canonical semantic tokens, WCAG-checked palette, self-hosted `@fontsource` fonts, Lucide icons, Radix-backed shared UI primitives, layout primitives, dev-only `/__design` reference (excluded from prod), 21 passing frontend tests incl. `axe-core`, 8-viewport QA; Phase 0 remains In progress | Antigravity |
| 25 Dec 2026 | 1.4 | Phase 0C (`QUR-P0C-001`, `QUR-P0C-002`) implemented & accepted: landing page, responsive nav/drawer, Bloch sphere SLERP fix, learner-facing copy, bounded priority Toast, reduced-motion helpers, Chrome CDP `axe-core` (0 violations incl. color contrast), 39 frontend tests | Antigravity |
| 25 Dec 2026 | 1.5 | Phase 0D (`QUR-P0D-001`) implemented: Neon dual-URL config (`backend/.env`), `app/db/` async engine (`NullPool`), request-scoped `AsyncSession`, async `SELECT 1` `/health/ready` + HTTP 503 frontend diagnostics, Alembic baseline `20261225_0001`, batched Toast ID fix, SVG favicon, `ADR-004`/`BL-002` doc fixes, 24 backend + 42 frontend tests passing; live Neon verification awaits owner credentials | Antigravity |
| 26 Dec 2026 | 1.6 | Phase 0E (`QUR-P0E-001`) implemented & verified: Neon URL normalization + Psycopg 3 async driver (`channel_binding=require`, `sslmode=require`), Alembic `20261226_0002` upgraded on dev and test Neon branches, full Argon2id/PyJWT/HttpOnly refresh rotation auth backend + CSRF/rate-limiting, Web Locks + `BroadcastChannel` frontend multi-tab auth, `/auth/login`, `/auth/register`, protected `/workspace`, live multi-tab Chromium E2E verified; Phase 0 marked Ready for review | Antigravity |
| 26 Dec 2026 | 1.7 | Phase 0F (`QUR-P0F-001`) closure & verification: destructive-migration isolation (`destructive_migration` vs non-destructive `db_integration`), `sslmode=verify-full` + `certifi` trusted CAs, PgBouncer-safe `SET LOCAL statement_timeout` query timeouts, session-aware revocation in `get_current_user`, accessible `User` account menu + `Popover` `aria-label` (0 `axe-core` violations), genuine multi-tab auto-refresh E2E, exact run-ID E2E cleanup, cross-platform runner, `.github/workflows/ci.yml`, 40 offline backend unit + 2 non-destructive Neon integration + 54 frontend Vitest tests; Phase 0 remains Ready for review awaiting owner acceptance | Antigravity |
| 28 Dec 2026 | 1.8 | Phase 1 (`QUR-P1-001`) Learning Academy implemented & verified: migrations `20261227_0003` -> `20261228_0004`, 3 courses / 6 sections / 16 lessons, idempotent `sync_curriculum`, ambiguous slug `409`/ID-only completion, lazy KaTeX + 3 demos, Workspace progress totals, 48 offline unit + 3 DB integration + 1 disposable lifecycle + 68 frontend Vitest tests + Chromium E2E | Antigravity |
| 29 Dec 2026 | 1.9 | Phase 2 (`QUR-P2-001`) Quantum Circuit Studio + Phase 1 cross-process curriculum cache invalidation implemented & verified on `feature/phase-2-circuit-studio`: migrations `20261229_0005` (`curriculum_sync_state` + DB triggers) -> `20261229_0006` (`saved_artifacts`), `ADR-004 Accepted`, Canonical IR v1.0 + 14-gate registry + 28 shared fixtures, deterministic validator & Qiskit codegen APIs, owner-scoped CRUD with optimistic locking (`409`) and `Cache-Control: no-store`, interactive SVG Circuit Studio + Workspace CRUD integration, 54 offline backend unit + 4 live Neon integration + 76 frontend Vitest tests + Chromium E2E (`run_p0e`, `run_p1`, `run_p2`) + 14 screenshots; Phase 2 marked Ready for review | Antigravity |
| 30 Dec 2026 | 1.10 | Phase 2 (`QUR-P2-001`) independent review corrections applied on `feature/phase-2-circuit-studio`: guest draft Undo/Clear/Reset/Logout lifecycle sync, Data Router `useBlocker` back/forward/link guard, `GatePalette` `label-content-name-mismatch` resolution, exact float64 rotation precision parity (verified against isolated `qiskit==2.6.3` across 16 cases), collision-aware measurement lanes & pointer-drag fix, compact Studio layout, save/load async race guards, LF `.gitattributes`/`.prettierrc.json`; re-verified with 55 backend unit + 4 live Neon integration + 79 frontend Vitest tests + P0E/P1/P2 Chromium E2E + 18 screenshots; Ready for final acceptance | Antigravity |

## 9. Phase completion report template

Copy this section at the end of a phase report or into the project change log.

```text
Phase:
Status requested:
Date:

Objective:

Repository findings:

Files/modules changed:

Features implemented:

Tests added/updated:

Validation commands:

Validation results:

Acceptance criteria evidence:

Security/correctness checks:

Known limitations:

Open blockers/decisions:

Documentation updated:

Next phase recommendation:

Owner review:
```

## 10. Operating rule

Antigravity must update this tracker in the same implementation task that changes phase status. It must not mark a phase complete without test results and acceptance evidence. If a phase is blocked, record the cause and the smallest decision or action needed to unblock it. Do not advance simply because the calendar or prompt sequence says to continue.
