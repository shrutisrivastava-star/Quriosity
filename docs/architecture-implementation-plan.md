# Quriosity — Architecture & Implementation Plan

**Project:** Quriosity — Explore. Experiment. Understand.  
**Document:** `architecture-implementation-plan.md`  
**Version:** 1.0  
**Status:** Draft for review; open decisions are identified.  
**Date:** 13 November 2026  
**Audience:** Project team, developers, Antigravity coding agent, reviewers.  
**Related documents:** Publication PRD, Agentic PRD, SRS, `design.md`, `start.md`, `phase-tracker.md`, ADRs.  
**Scope baseline:** Agreed V1 scope; assessment and instructor capabilities excluded.  

**Precedence:** PRDs and SRS define required behavior. This plan recommends implementation. Resolve conflicts in documentation rather than silently changing scope.

---

## 1. Executive architecture recommendation

Build Quriosity V1 as a **modular monolith**: one React/TypeScript web application, one Python/FastAPI application, PostgreSQL, and a separately running isolated execution worker. AI orchestration and quantum functionality remain internal modules. Do not split every module into separately deployed microservices for V1.

- **Frontend:** React + TypeScript, Tailwind CSS; feature areas for Learning Academy, Circuit Studio, Code Lab, Visualization Lab, AI Mentor, and My Workspace.
- **Backend:** FastAPI modular monolith owning authorization, business rules, persistence coordination, AI orchestration, and job management.
- **Data:** PostgreSQL hosted on Neon as system of record (ADR-002 Accepted). SQLAlchemy 2 (asyncio) with `asyncpg`, Alembic for migrations, and FastAPI-managed authentication with password hashing and signed JWT sessions. Pooled connection for web traffic; direct connection for migrations.
- **Quantum runtime:** Qiskit + Qiskit Aer. A worker executes simulations and any permitted learner code outside the API process.
- **AI:** Gemini through a server-side provider adapter, grounded in lessons, circuit IR, validator findings, and real simulation outputs.
- **Canonical circuit IR:** Framework-independent, versioned JSON shared by editor, code conversion, validation, simulator translation, visualization, and AI.

The worker is a separate execution boundary, not a reason to create a fleet of microservices. Start with a simple database-backed or lightweight queue and add infrastructure only when measured load requires it.

---

## 2. Architecture principles

| Principle | Implementation consequence |
|---|---|
| Correctness before AI | Validation, simulation, probabilities, and state calculations are deterministic. AI explains; it does not fabricate results. |
| One circuit model | All circuit entry points normalize into the same versioned IR. |
| Safe execution | Never execute learner Python in FastAPI. Use isolated workers with resource and network restrictions. |
| Modular monolith | Clear internal modules; avoid distributed-service overhead until justified. |
| Capability honesty | Expose only data supported by the simulator and execution mode. |
| Scope discipline | No quizzes, graded assessments, flashcards, instructor dashboard, or analytics dashboard in V1. |
| Traceability | Map capabilities to requirements and phase acceptance criteria. |
| Secure by default | Server-side secrets, ownership checks, bounded jobs, safe errors. |

---

## 3. System context and deployment topology

### 3.1 Logical architecture

```text
Learner browser
 |
 v
React + TypeScript web application
 | HTTPS / JSON API
 v
FastAPI application (modular monolith)
 |-- Identity / authorization
 |-- Learning and completion
 |-- Workspace / artifacts
 |-- Circuit IR and validation
 |-- Simulation job orchestration
 |-- AI orchestration / retrieval
 |
 +---- PostgreSQL
 +---- Job queue / job table
 |
 v
 Isolated worker
 |-- Qiskit Aer simulation
 |-- Restricted Python execution (if enabled)
 |-- Result normalization
 |
 v
 Result storage / status

FastAPI -- server-side adapter --> Gemini API
FastAPI -- curated retrieval --> approved content
```

The browser must never receive database service-role credentials, Gemini keys, worker credentials, or unrestricted execution access.

### 3.2 Deployment units

| Unit | Responsibility | V1 deployment |
|---|---|---|
| Web frontend | UI, client state, circuit editing, rendering | Static hosting/CDN or web container over HTTPS. |
| API | Auth, APIs, validation, persistence, AI, jobs | One FastAPI deployment; scale if needed. |
| Worker | Qiskit simulation and restricted code jobs | Separate process/container; no public inbound route. |
| PostgreSQL | User data, curriculum metadata, artifacts, conversations, job metadata | Managed PostgreSQL; backups enabled. |
| AI provider | Model inference | External service called only by backend. |
| Content store | Lessons and approved references | Version-controlled content initially. |

Logical modules are not automatically independent deployables. Initial operational boundaries are frontend, API, worker, and database.

---

## 4. Backend module architecture

| Module | Owns | Must not own |
|---|---|---|
| Identity | Token verification, identity mapping, authorization | Course/circuit business logic. |
| Learning | Courses, sections, lessons, public access, completion | Assessment or instructor management. |
| Workspace | Saved circuits/code experiments and CRUD | Quantum execution internals. |
| Circuit domain | IR, schema version, gate registry, validation | LLM-based correctness decisions. |
| Quantum engine | IR-to-Qiskit translation, simulator config, result normalization | User authorization or UI state. |
| Execution | Job lifecycle, queueing, status, quotas, result access | Direct execution inside API handlers. |
| AI orchestration | Context, retrieval, model adapter, output validation | Authoritative simulation. |
| Conversation | Threads, messages, context references, history | Unbounded retention of secrets. |

Keep boundaries visible through Python packages and service interfaces. Avoid circular imports and uncontrolled cross-module database access.

---

## 5. Frontend architecture

### 5.1 Routes

| Area | Route | Access |
|---|---|---|
| Landing | `/` | Public |
| Course catalogue | `/learn` | Public |
| Course detail | `/learn/:courseSlug` | Public |
| Lesson viewer | `/learn/:courseSlug/:lessonSlug` | Public; login to persist completion |
| Circuit Studio | `/studio` | Demo may be public; login to save |
| Code Lab | `/code-lab` | Login before execution |
| Visualization | `/visualize/:runId` | Owner-authorized results |
| AI Mentor | `/mentor` | Login for persistent history |
| My Workspace | `/workspace` | Login required |

*My Workspace is not a generic dashboard. It lists saved circuits and code experiments, supports reopen/edit/rename/delete, and shows the agreed lesson/course completion totals.*

### 5.2 Frontend guidance
- Use feature-oriented folders: `learning`, `circuit-studio`, `code-lab`, `visualization`, `ai-mentor`, `workspace`.
- Keep shared UI, API client, auth state, route guards, design tokens, and error handling in shared modules.
- Use compatible TypeScript types for circuit IR and API contracts.
- Keep transient editor state local until save/run; show unsaved-change state.
- Use asynchronous status updates for simulation jobs.
- Choose KaTeX or MathJax and standardize lesson authoring.
- Lazy-load Monaco Editor and heavy visualization dependencies.
- Use Plotly for charts and Three.js only where 3D interaction adds learning value.

---

## 6. Data architecture

### 6.1 Core entities

| Entity | Illustrative fields | Rule |
|---|---|---|
| `app_user` | `id`, `auth_subject`, `display_name`, `created_at` | Maps verified auth identity to app user. |
| `course` | `id`, `slug`, `title`, `level`, `published`, `sort_order` | Contains ordered sections. |
| `section` | `id`, `course_id`, `title`, `sort_order` | Belongs to one course. |
| `lesson` | `id`, `section_id`, `slug`, `title`, `content_ref`, `required`, `published` | Completion tracked per user. |
| `lesson_completion` | `user_id`, `lesson_id`, `completed_at` | Unique pair (`user_id`, `lesson_id`). |
| `saved_artifact` | `id`, `owner_id`, `kind`, `name`, `payload`, `schema_version`, `timestamps` | Circuit or code experiment. |
| `simulation_run` | `id`, `owner_id`, `source_artifact_id`, `status`, `backend`, `mode`, `config`, `result_ref` | Job metadata and result reference. |
| `conversation` | `id`, `owner_id`, `title`, `timestamps` | One user owns a thread. |
| `message` | `id`, `conversation_id`, `role`, `content`, `context_ref` | Ordered messages; reference large payloads. |
| `prediction` | `id`, `owner_id`, `run_id`, `prediction_payload`, `submitted_at` | Experiment record, not graded assessment. |

### 6.2 Relationships

```text
app_user 1---N lesson_completion N---1 lesson
course 1---N section 1---N lesson
app_user 1---N saved_artifact
app_user 1---N simulation_run
saved_artifact 0---N simulation_run
app_user 1---N conversation 1---N message
simulation_run 0---N prediction
```

### 6.3 Completion rules
- A lesson is complete when the authenticated learner explicitly marks it complete or the agreed completion interaction occurs.
- A course is complete only when every lesson marked `required=true` in that published course has a completion record.
- Completed and total lesson counts must use the same published/required inclusion rule.
- Course completion is derived from lesson records; avoid duplicated counters that can drift.
- Public visitors may read lessons, but persistent completion belongs to authenticated users.

Use JSONB for bounded structured payloads. Set payload limits. Externalize large arrays/logs only when a concrete size or retention need exists.

---

## 7. Canonical quantum circuit representation

**Critical decision:** The visual editor, generated Python, supported Python-to-circuit conversion, validator, Qiskit translator, visualizer, and AI tools must share one versioned circuit representation.

### 7.1 Proposed V1 IR

```json
{
  "schema_version": "1.0",
  "name": "Bell State",
  "num_qubits": 2,
  "num_clbits": 2,
  "operations": [
    {"id": "op1", "gate": "H", "qubits": [0], "params": []},
    {"id": "op2", "gate": "CX", "qubits": [0, 1], "params": []},
    {"id": "op3", "gate": "MEASURE", "qubits": [0], "clbits": [0]},
    {"id": "op4", "gate": "MEASURE", "qubits": [1], "clbits": [1]}
  ]
}
```

*Proposal only: finalize gate identifiers, parameter units, operand order, measurement semantics, optional barriers, metadata, and migration behavior before Phase 2. Publish valid and invalid fixtures.*

### 7.2 Initial gate registry

| Family | Gates | Notes |
|---|---|---|
| Pauli | X, Y, Z | Single-qubit operations. |
| Hadamard/phase | H, S, T | S† and T† only if required. |
| Rotations | RX, RY, RZ | One angle parameter; radians canonical. |
| Two-qubit | CX/CNOT, CZ, SWAP | Consistent operand ordering. |
| Multi-qubit | CCX / Toffoli | Validate control/target ordering. |
| Measurement | MEASURE | Explicit qubit-to-classical mapping. |

### 7.3 Validation layers
- **Schema:** fields, types, schema version, allowed identifiers, parameter formats.
- **Structural:** indices, operand counts, references, measurement mapping.
- **Semantic:** gate parameter requirements and reliable algorithm-specific rules.
- **Backend:** representability by Qiskit/Aer version and requested mode.
- **Execution:** capture simulator exceptions and normalize actionable errors.

The deterministic validator decides structural validity. AI explains findings; it does not independently certify correctness.

---

## 8. Code Lab and conversion boundaries

### 8.1 Circuit-to-code
Generate Python/Qiskit deterministically from canonical IR. Emit readable, version-compatible code and state measurement setup and execution assumptions.

### 8.2 Code-to-circuit
V1 supports a documented subset of Qiskit circuit construction operations. It is not a general Python-to-circuit converter.
- Parse with Python AST; do not execute source to discover the circuit.
- Allow approved imports, circuit constructors, supported gate methods, measurements, and literal parameters.
- Reject dynamic imports, reflection, arbitrary calls, file/network operations, and unsupported expressions.
- Return unsupported-syntax diagnostics with source locations.
- Maintain accepted/rejected fixtures, including adversarial cases.
- If conversion is unsupported, preserve source and explain the limitation.

Static code-to-IR parsing and runtime Python execution are separate capabilities with separate security controls.

---

## 9. Quantum simulation and execution

### 9.1 V1 capability
Expose Qiskit Aer as the only production simulator in V1. Keep an internal backend adapter interface for future extension, without multi-backend UI.

| Mode | Purpose | Result |
|---|---|---|
| Statevector | Inspect pure-state evolution where supported | Statevector/amplitudes when compatible with circuit and method. |
| Shot-based | Repeated measurement | Counts, probabilities, shots, metadata. |
| Validation-only | Check circuit/backend compatibility | Findings only; no fabricated result. |

Statevector access is not compatible with every measured circuit or simulator method. Return capability metadata and explicit unsupported-mode responses.

### 9.2 Asynchronous job lifecycle

```text
Browser -> API: POST /simulation-runs
API: authenticate, authorize, validate IR, enforce quota
API -> DB/queue: create job (queued)
Worker: claim job -> build Qiskit circuit -> execute Aer
Worker -> DB/storage: persist normalized result
Browser -> API: GET /simulation-runs/{id}
API -> Browser: queued | running | succeeded | failed + result
```

### 9.3 Result normalization
- Return run ID, backend/version, simulator method, mode, shots, duration, timestamps, and capability flags.
- For shot-based runs, return counts and probabilities calculated as `counts / shots`.
- For statevector runs, serialize complex amplitudes in a documented format.
- For unsupported state inspection, return an explicit capability message.
- Separate user-facing errors from internal stack traces.
- Make retries idempotent where practical to avoid duplicate jobs.

### 9.4 Prediction comparison
Compare predictions with theoretical probabilities and observed shot-based results. Counts are samples and vary. Show shot count and explain sampling variation; do not mark a plausible sample wrong merely because it is not exactly 50/50.

### 9.5 Initial algorithms
- Fundamental gates and single-/two-qubit state demonstrations.
- Bell-state preparation and entanglement.
- Deutsch–Jozsa examples.
- Quantum teleportation demonstrations.
- Small Grover circuits.
- QFT and Shor are lesson-led/illustrative initially; advanced interactive implementations are outside V1.

---

## 10. Worker isolation and execution security

Learner Python is untrusted. Running it in FastAPI, a shared long-lived interpreter, or a container with broad host access is unacceptable.
- Run jobs in disposable or strongly isolated environments; do not share writable process state across users.
- Use non-root permissions, read-only base filesystem, and small temporary storage.
- Disable outbound network by default, including cloud metadata endpoints.
- Do not mount application secrets, Docker socket, source-control credentials, or unrelated user files.
- Apply CPU, memory, process, disk, output-size, and wall-clock limits.
- Use per-user rate, concurrency, and queue limits; support cancellation where feasible.
- Pin dependencies; do not allow learner package installation.
- Truncate captured stdout/stderr and clean temporary files.
- Give workers only minimum job payload and scoped identifiers.

Exact limits are deployment decisions. Measure target hosting resources and largest V1 circuits; make limits configurable and test boundaries.

### Threat tests
- Infinite loops, excessive allocations, process abuse, oversized output, slow circuits.
- Attempts to read environment variables, files, credentials, or other users' artifacts.
- Network and metadata endpoint access; package installation.
- Malformed/deep JSON, excessive qubit counts, oversized source files.
- Cross-user result access, guessed IDs, replayed requests, repeated submissions.

---

## 11. AI architecture and grounding

### 11.1 Provider adapter
Call Gemini only from backend through a provider adapter. Configure model, token limits, temperature, timeout, and retry policy. Validate current availability, price, rate limits, latency, and quality before production selection.

### 11.2 Context supplied to AI

| Use case | Grounding context |
|---|---|
| Concept tutor | Current lesson, learner question, approved reference chunks, selected level. |
| Circuit explainer | Canonical IR, deterministic gate descriptions, result payload if available, simulator metadata. |
| Debugger | IR, validator findings, backend/execution error, code excerpt and source location. |
| Code assistant | Request, supported Qiskit subset, SDK version, lesson context, validated circuit. |
| Prediction feedback | Theoretical answer, prediction, actual counts/probabilities, shots, comparison policy. |

### 11.3 Retrieval and output controls
- Use curated, versioned quantum material for definitions, gate behavior, equations, and algorithm explanations.
- Keep source identifiers/metadata with retrieved chunks.
- Prefer course content and approved references over unsupported model recall.
- If retrieval has no support, state uncertainty or ask a focused question.
- Validate structured AI outputs before rendering.
- Show proposed circuit fixes as a preview/diff and require approval.
- Never claim a simulation ran without a real execution ID and result.
- Use bounded retries, token limits, and graceful provider-outage messages.

*Do not build a multi-agent system for V1. One orchestration layer with focused tutoring, explanation, debugging, and code-assistance workflows is simpler and easier to evaluate.*

---

## 12. API design

Use versioned JSON APIs under `/api/v1`. Finalize request/response schemas alongside implementation and document them in OpenAPI.

| Area | Method and path | Purpose |
|---|---|---|
| Courses | `GET /courses` | List published courses. |
| Courses | `GET /courses/{course_id}` | Course detail and ordered lessons. |
| Lessons | `GET /lessons/{lesson_id}` | Read public lesson. |
| Completion | `PUT /lessons/{lesson_id}/completion` | Mark current user's lesson complete; idempotent. |
| Progress | `GET /me/progress` | Lesson/course totals and completion IDs. |
| Workspace | `GET /me/artifacts` | List own saved work. |
| Workspace | `POST /me/artifacts` | Create circuit or code experiment. |
| Workspace | `GET/PATCH/DELETE /artifacts/{id}` | Read, update/rename, delete owned artifact. |
| Circuit | `POST /circuits/validate` | Validate canonical IR. |
| Circuit | `POST /circuits/to-qiskit` | Generate Python from supported IR. |
| Circuit | `POST /circuits/from-qiskit-subset` | Parse supported code subset. |
| Simulation | `POST /simulation-runs` | Create asynchronous job. |
| Simulation | `GET /simulation-runs/{id}` | Get status and authorized result. |
| Simulation | `POST /simulation-runs/{id}/cancel` | Cancel if cancellable. |
| AI | `POST /conversations` | Create conversation. |
| AI | `GET /conversations` | List own history. |
| AI | `GET /conversations/{id}/messages` | Retrieve owned thread. |
| AI | `POST /conversations/{id}/messages` | Send message with optional context. |
| Prediction | `POST /simulation-runs/{id}/predictions` | Save learner prediction. |

### 12.1 Response conventions

**Success:**
```json
{
  "data": { ... },
  "meta": { "request_id": "..." },
  "error": null
}
```

**Error:**
```json
{
  "data": null,
  "meta": { "request_id": "..." },
  "error": {
    "code": "CIRCUIT_INVALID",
    "message": "Invalid qubit reference.",
    "details": [{ "path": "operations[2]", "reason": "out_of_range" }]
  }
}
```

Use appropriate HTTP status codes and stable machine-readable errors. Never trust a `user_id` in the request body as proof of ownership; derive identity from verified credentials.

---

## 13. Identity, authorization, and privacy

- Public visitors browse published lessons and approved demos.
- Authentication is required for private workspace data, persistent completion, saved experiments, and persistent AI history.
- Every private artifact, conversation, message, run, and prediction is owner-scoped.
- Authentication is managed natively in FastAPI using secure password hashing (Argon2 or bcrypt) and signed JWT sessions (ADR-002 Accepted).
- Do not introduce Neon Auth or another competing custom identity system without approval. Keep the application fully portable to standard PostgreSQL providers.
- Define retention/deletion behavior for conversations, code, logs, and temporary files.
- Keep API keys server-side; never commit `.env` or expose secrets in frontend bundles.

---

## 14. Reliability, performance, and observability

### Reliability
- Version migrations and provide repeatable local setup.
- Add API, database, and worker health/readiness checks.
- Recover jobs after worker crashes; avoid permanently running states.
- Retry transient provider failures only within bounded policies.
- Back up PostgreSQL and test restoration before public release.

### Performance
- Keep simulation off synchronous API request paths.
- Lazy-load editor and 3D dependencies; paginate artifact and conversation lists.
- Cache public curriculum content where safe.
- Measure AI latency separately from queue wait and simulation runtime.
- Set circuit-size and job quotas based on measured resource use.

### Observability
- Structured logs with request ID, safe user identifier, job ID, module, status, duration.
- Never log API keys, auth tokens, or unnecessary raw private content.
- Track API latency/errors, queue depth, job duration/failures, AI latency/errors, database health.
- Audit sensitive actions without storing unnecessary payloads.

---

## 15. Technology choices and open decisions

| Area | Recommendation | Status |
|---|---|---|
| Frontend | React + TypeScript + Tailwind | Accepted (ADR-006) |
| Backend | Python + FastAPI modular monolith | Accepted (ADR-001) |
| Database | PostgreSQL (Neon) | Accepted (ADR-002) |
| Managed platform | Neon (PostgreSQL with PgBouncer pooling) | Accepted (ADR-002) |
| Authentication | FastAPI-managed password hashing & JWT sessions | Accepted (ADR-002) |
| Quantum SDK | Qiskit | Recommended |
| Simulator | Qiskit Aer | Recommended |
| AI | Gemini through provider adapter | Provisional; validate model/cost/limits |
| Editor | Monaco | Recommended; validate performance |
| Charts/3D | Plotly / Three.js | Recommended where justified |
| Math | KaTeX | Accepted (ADR-009) |
| Queue | DB-backed or lightweight queue | Open |
| Deployment | Dockerized API/worker; static/web frontend | Recommended; host open |

### ADRs to record
- ADR-001: Application architecture and deployment boundaries (modular monolith + isolated worker) — Accepted.
- ADR-002: PostgreSQL on Neon, SQLAlchemy 2 async, Alembic migrations, and FastAPI JWT auth — Accepted.
- ADR-003: Worker queue and isolation implementation (no ordinary subprocess execution) — Proposed.
- ADR-004: Circuit IR v1 schema and migration policy (minimal contract in Phase 0; finalize in Phase 2) — Open.
- ADR-005: Gemini model, evaluation, limits, fallback — Provisional.
- ADR-006: Frontend stack and state boundaries (React + TS + Tailwind, PELAGIC design) — Accepted.
- ADR-007: Hosting topology and secrets management — Open.
- ADR-008: Execution quotas, timeouts, retention (provisional 16 qubits, 8192 shots until benchmarked) — Open.
- ADR-009: Curriculum content format and math rendering (KaTeX) — Accepted.

---

## 16. Development sequence and phase gates

| Phase | Primary outcome | Exit gate |
|---|---|---|
| **0 Foundation** | Repo, app skeleton, auth/data, navigation, design system, env, tests | Frontend/API run; migrations work; baseline tests pass. |
| **1 Academy** | Public curriculum, lesson viewer, math, demos, completion | Browse lessons and persist completion when signed in. |
| **2 Circuit Studio** | IR, gate editor, validation, undo/redo, save/load | Build, validate, save, reopen circuit. |
| **3 Simulation + Code Lab** | Aer worker, editor, safe execution, code conversion | Supported circuit runs on Aer; isolation tests pass. |
| **4 Visualization** | State/probability/count views, Bloch sphere, stepwise views | Visuals derive from real results and capabilities. |
| **5 AI Intelligence** | Tutor, explainer, code assistant, debugger | AI grounded in lesson/IR/validator/result context. |
| **6 Predict** | Prediction UI, theory/simulation comparison, feedback | Prediction workflow handles sampling correctly. |
| **7 Workspace** | Saved work, history, completion summary | Users manage own work and see accurate totals. |
| **8 Release** | Security, integration, performance, polish, docs, deployment, SIH demo | Critical tests pass; limitations/demo documented. |

### Required phase completion report
- Scope completed and intentionally deferred.
- Files/modules changed and architecture decisions.
- Acceptance criteria with evidence.
- Unit, integration, security tests and results.
- Known bugs, limitations, risks.
- Updated phase tracker and documentation.
- Explicit recommendation: proceed, fix, or stop.

---

## 17. Testing and validation strategy

| Test layer | Coverage |
|---|---|
| Unit | IR schema/validator, gate mapping, completion derivation, service rules, result normalization, AI output validation. |
| Contract | Frontend/backend circuit schema, API schemas, worker job/result contracts. |
| Integration | Migrations, auth ownership, artifact CRUD, job lifecycle, Aer execution, conversation persistence. |
| Quantum correctness | Reference circuits \|0⟩, X\|0⟩, H\|0⟩, Bell state, measurement distributions, supported algorithms. |
| Security | Cross-user access, malformed payloads, worker escape, network isolation, resource exhaustion, secret exposure. |
| End-to-end | Browse → complete → build → predict → execute → visualize → ask AI → save/reopen. |
| Performance | API response, queue wait, simulation runtime, frontend bundle, visualization responsiveness, AI latency. |

*For shot-based tests, use statistically appropriate tolerances and seeded runs where supported. Do not assert exact random counts unless randomness is controlled.*

---

## 18. V1 exclusions and future extensibility

**Explicitly excluded from V1:** quizzes, MCQs, flashcards, graded coding challenges, assessment scoring, instructor dashboards/classroom management, detailed performance analytics/topic mastery, PennyLane/Cirq/qBraid production integrations, multi-backend comparison, real quantum hardware, collaborative editing, researcher workspace, adaptive learning paths, and advanced automated optimization.

Preserve extension points only where useful. Do not create unused abstraction layers that delay V1. Qiskit Aer is the only exposed production simulator in V1.

---

## 19. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Unsafe learner code | Infrastructure/data compromise | Isolated workers, no network, resource limits, adversarial tests; disable arbitrary execution if isolation is not ready. |
| Circuit model drift | Features disagree | One versioned IR and shared fixtures. |
| AI hallucination | Incorrect learning | Curated retrieval, deterministic results, structured context, uncertainty behavior, evaluation. |
| Overbroad conversion | Arbitrary Python cannot map safely | AST allowlist and documented subset. |
| Simulator mismatch | Misleading results | Capability flags, mode validation, clear explanations. |
| Scope expansion | Core loop delayed | Enforce V1 exclusions and phase gates. |
| Premature microservices | Operational overhead | Modular monolith plus isolated worker. |
| Provider/hosting limits | Cost or availability | Measure early, configure limits, adapter and fallback. |

---

## 20. Implementation rules for Antigravity

- Read PRDs, SRS, this plan, design specification, and current phase tracker before coding.
- Inspect existing repository and preserve working behavior; do not replace code without evidence.
- Implement only the active approved phase; do not silently add V2 features.
- Follow module boundaries and canonical circuit IR.
- Never fake simulation results, AI execution claims, or persisted progress.
- Never execute untrusted learner code inside FastAPI.
- Write tests with implementation and run them before reporting completion.
- Do not silently substitute architecture; explain reason, alternatives, impact, and request approval for material changes.
- Keep secrets out of source control/frontend bundles; use safe placeholders in `.env.example`.
- Update API contracts, schema docs, ADRs, and phase tracker when architecture changes.
- Report blockers honestly; do not claim completion without acceptance evidence.

---

## 21. Open questions before implementation

- Select hosting provider and verify isolated worker containers, outbound network controls, and secrets support.
- Choose queue mechanism based on deployment and worker requirements (Phase 3).
- Validate Gemini availability, cost, rate limits, latency, and quantum-domain quality (Phase 5).
- Finalize full IR gate identifiers, operand order, rotation units, measurement semantics, and versioning (Phase 2).
- Set measured resource limits, retention periods, and rate limits before public code execution (benchmark provisional 16-qubit / 8192-shot limits).
- Decide whether Code Lab execution launches publicly or remains gated until sandbox review passes.

---

## 22. Definition of architecture readiness

Architecture is ready when the team has:
1. approved modular-monolith plus isolated-worker topology;
2. recorded auth/database and hosting decisions;
3. frozen initial circuit IR contract;
4. defined worker threat model and deployment controls;
5. agreed first-phase API contracts; and
6. mapped V1 requirements to phase acceptance tests.

*This is a living technical baseline. Material changes must be recorded in an ADR and reflected in the SRS/Agentic PRD when they alter requirements or user-visible behavior.*
