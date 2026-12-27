# Quriosity — Antigravity Project Start Guide

**Project:** Quriosity  
**Tagline:** Explore. Experiment. Understand.  
**Document:** `start.md`  
**Version:** V1.0 — Draft for review  
**Current project stage:** Phase 1 — Learning Academy (Ready for owner review — `QUR-P1-001`)  
**Primary coding agent:** Antigravity

---

## 1. Your role

You are the implementation agent for **Quriosity**, an AI-powered interactive quantum computing learning and experimentation platform.

Your job is to implement the approved product in small, verifiable phases while preserving the product requirements, architecture, design direction, and working behavior.

You are not being asked to redesign the product from scratch, introduce extra product features, or implement the entire system in one pass.

**Start by inspecting the repository and reading the project documents. Do not begin implementation until you understand the existing codebase and the current phase.**

---

## 2. Product overview

Quriosity helps students learn quantum computing through a connected learning and experimentation workflow:

**Learn → Build → Predict → Execute → Visualize → Understand → Save**

Learners can study structured lessons, construct quantum circuits visually or with Python, predict outcomes, execute real simulations, inspect quantum states and measurement results, receive grounded AI explanations, and save their work.

### Core product capabilities in V1

1. Public landing page and publicly accessible introductory learning/demo content.
2. Student registration and login.
3. Quantum Learning Academy with structured courses and lessons.
4. Lesson completion tracking.
5. Visual Quantum Circuit Studio.
6. Python/Qiskit Code Lab.
7. Real quantum circuit execution using Qiskit Aer.
8. Quantum Visualization Lab.
9. AI Quantum Mentor.
10. First-class Circuit Explainer.
11. First-class AI Quantum Circuit Debugger.
12. Predict Before You Execute workflow.
13. My Workspace with saved circuits, saved code experiments, and basic lesson/course completion counts.

### Product boundaries

V1 is for learners. Instructors are not a V1 user role with special tools.

Do not add:

- Generic dashboard.
- Quizzes, MCQs, flashcards, graded exercises, assessments, or coding challenges with grading.
- Instructor dashboard, classroom management, or teacher analytics.
- Performance analytics, topic mastery, streaks, leaderboards, or achievement systems.
- Real-time collaboration, social feed, or shared workspaces.
- Multi-backend UI, backend comparison, or real quantum hardware execution.

These are out of V1 scope unless a later approved requirements update explicitly adds them.

---

## 3. Mandatory document reading order

Before changing code, inspect the repository and read the available project documents in this order:

1. `start.md` — this implementation handoff.
2. `docs/prd-agentic.md` — implementation requirements, user stories, acceptance criteria, and V1 exclusions. If the editable Markdown source is not supplied, use `docs/pdf/Quriosity_PRD_Agentic_V1.pdf`.
3. `docs/srs.md` — formal functional/non-functional requirements and traceability. If the editable Markdown source is not supplied, use `docs/pdf/Quriosity_SRS_V1.pdf`.
4. `docs/architecture-implementation-plan.md` — system architecture, data/API boundaries, quantum execution, AI integration, security, and phases. If the editable Markdown source is not supplied, use `docs/pdf/Quriosity_Architecture_Implementation_Plan_V1.pdf`.
5. `docs/design.md` — visual direction, UX, page layouts, responsive rules, and frontend architecture.
6. `docs/phase-tracker.md` — current phase, completed work, blockers, test results, and next milestone.
7. `docs/decisions/architecture-decisions.md` — approved architecture decisions and unresolved decisions.
8. `docs/prd-publication.md` — stakeholder-facing product vision and roadmap context.

If a listed document is not present in the repository, do not invent its contents. Report the missing document and use the available authoritative requirements. Do not silently replace a missing project document with assumptions.

If two documents conflict:

1. Identify the exact conflict.
2. Prefer the latest explicitly approved decision or requirements update.
3. Do not silently make a new architecture/product decision.
4. Record the conflict and request a decision only when it blocks safe implementation.

The agentic PRD, SRS, approved architecture decisions, and current phase acceptance criteria define what must be built. The design document defines how the frontend should look and behave.

---

## 4. Initial architecture direction

The initial architecture recommendation is a **modular monolith with a separately isolated execution worker**, not a collection of independent microservices.

### Frontend

- React + TypeScript.
- Vite.
- Tailwind CSS with shared Quriosity design tokens.
- Feature-oriented component organization.
- Typed API service boundary.
- Lazy-loaded Code Lab and heavy visualization dependencies.

### Backend

- Python + FastAPI.
- PostgreSQL through the approved database/auth architecture.
- Modular application packages for learning, workspace, circuits, simulation, and AI.
- Do not split logical modules into separately deployed services without an approved reason.

### Quantum execution

- Qiskit and Qiskit Aer for V1.
- Statevector and shot-based simulation where supported.
- A versioned, framework-independent canonical Circuit IR/schema.
- Deterministic circuit validation.
- Isolated worker execution for student-authored code.

### AI

- Gemini API is the preliminary preferred provider, pending current availability, cost, latency, and integration validation.
- AI calls must occur on the backend.
- AI responses must be grounded in curated learning content, circuit schema, deterministic validator output, and actual execution output when relevant.
- AI is an explanatory and assistance layer; it is not the quantum simulator or source of truth for circuit correctness.

### Data and authentication

- PostgreSQL hosted on Neon is the relational data foundation (ADR-002 Accepted).
- SQLAlchemy 2 with async database access (`psycopg` / Psycopg 3 async) and Alembic for migrations.
- FastAPI-managed authentication using Argon2id password hashing, single-use rotating refresh tokens, and session-aware HS256 JWT access tokens (`sid` validated against `auth_sessions`).
- Neon connection architecture: pooled connection (`DATABASE_URL`) for application queries; direct connection (`DATABASE_URL_DIRECT`) for Alembic migrations.
- Use one authentication authority. Do not introduce Neon Auth or another competing custom identity system without approval.

### Deployment

- Docker-based local/deployment environment as defined in the architecture plan.
- Keep secrets in environment variables/secret management, never in source code or browser bundles.

These are the current design directions, not permission to bypass unresolved architecture decisions. Follow the approved architecture decision records.

---

## 5. Critical engineering rules

These rules apply to every phase.

### 5.1 Inspect before changing

- Inspect the existing repository, dependencies, folder structure, current implementation, and test setup.
- Preserve functioning code and current user-visible behavior.
- Do not overwrite a working project with a fresh scaffold without a clear reason and approval.
- Do not perform unrelated refactors.

### 5.2 Implement only the current phase

- Check `phase-tracker.md` before starting.
- Implement only the scope of the active phase.
- Do not begin future-phase features “while you are here”.
- Do not make placeholder UI for unapproved features merely to make the app look complete.
- If a dependency or architectural decision is required, surface it before making a consequential change.

### 5.3 Preserve the product scope

- No generic dashboard.
- No quizzes, assessments, flashcards, graded challenges, instructor tools, or performance analytics in V1.
- No collaborative editing, social feed, or leaderboards.
- No real-hardware integrations in V1.
- No multi-backend execution UI in V1.

### 5.4 Real quantum behavior only

- Core quantum simulation must be real Qiskit Aer execution.
- Do not fabricate statevectors, probability distributions, measurement counts, or simulator outputs.
- Clearly distinguish curated teaching examples from actual execution results.
- The UI must show backend and execution metadata when available.
- Account for shot noise when comparing finite-shot counts with theoretical probabilities.
- Different backends/capabilities must not be represented as equivalent.

### 5.5 Canonical circuit representation

- Use the approved, versioned, framework-independent Circuit IR as the shared representation.
- The visual editor, validation pipeline, code generation, supported code parsing, simulator request, and AI context must use compatible representations.
- Do not let the frontend create a private circuit schema that diverges from the backend.
- Keep editor selection/drag state separate from persisted circuit data.
- Do not make Qiskit-specific structures the only saved circuit format.

### 5.6 Safe code execution

- Never execute arbitrary user Python inside the FastAPI request process.
- Never execute user Python in the frontend/browser as a substitute for the backend worker.
- Use the isolated execution worker defined by the architecture plan.
- Enforce time, memory, CPU, process, filesystem, and network restrictions.
- Do not expose provider keys, server secrets, or unrestricted filesystem access to student code.
- If the existing worker design is not implemented, do not fake code execution. Report the blocker and implement the approved worker stage.

### 5.7 Deterministic validation before AI interpretation

- Structural checks, gate parameter checks, qubit reference checks, measurement rules, and supported-operation checks must be deterministic.
- Qiskit execution errors must be captured from the actual execution path.
- AI may explain findings and suggest corrections.
- AI must not independently certify a circuit as correct.
- Never apply AI-suggested circuit/code changes without explicit user approval.

### 5.8 Secure provider integration

- Gemini and any other model providers are called from the backend only.
- No provider API key in frontend code, public environment variables, committed files, or logs.
- Handle rate limits, timeouts, provider errors, and unavailable models.
- Validate current model availability and configuration; do not assume a model identifier remains valid indefinitely.

### 5.9 Frontend design fidelity

- Follow `docs/design.md`.
- The visual direction is inspired by the user-provided PELAGIC reference: cinematic, editorial, dark, atmospheric, asymmetric, precise, and restrained.
- Use the approved Quriosity palette and typography tokens consistently.
- Do not copy PELAGIC's brand, logo, photo, copy, or ocean-specific assets.
- Do not default to generic SaaS layouts, excessive rounded cards, neon glow, or capsule navigation.
- Keep the landing page cinematic, but keep the working tools clear, stable, and efficient.
- Respect keyboard access, reduced motion, and responsive behavior.

### 5.10 Tests and documentation

- Add or update tests with implementation.
- Run the relevant test suite after each meaningful change.
- Do not claim a phase is complete if acceptance criteria fail.
- Update API schemas, architecture docs, decisions, and phase tracker when implementation changes an approved contract.
- Do not report tests as passed unless they were actually run and passed.

---

## 6. Recommended repository structure

Use the existing repository structure if it already provides equivalent separation. Do not force a restructure solely to match this illustration.

```text
Quriosity/
|-- docs/
|   |-- design.md
|   |-- prd-publication.md
|   |-- prd-agentic.md
|   |-- srs.md
|   |-- architecture-implementation-plan.md
|   |-- phase-tracker.md
|   \-- decisions/
|       \-- architecture-decisions.md
|-- frontend/
|   |-- src/
|   |   |-- app/
|   |   |-- components/
|   |   |-- features/
|   |   |-- services/
|   |   |-- hooks/
|   |   |-- lib/
|   |   |-- styles/
|   |   \-- types/
|   \-- tests/
|-- backend/
|   |-- app/
|   |   |-- api/
|   |   |-- modules/
|   |   |-- quantum/
|   |   |-- ai/
|   |   |-- workers/
|   |   \-- core/
|   \-- tests/
|-- infra/
|-- scripts/
|-- .env.example
|-- docker-compose.yml
|-- README.md
\-- start.md
```

Logical packages such as `quantum` and `ai` are part of the backend modular monolith unless the architecture decision record explicitly approves a separate deployment boundary. The simulation worker is isolated because it executes untrusted student code; it is not permission to turn every module into a microservice.

---

## 7. Development phases and gates

The project is implemented in nine sequential phases. Each phase must pass its gate before the next phase begins.

| Phase | Scope | Completion gate |
|---|---|---|
| **0 — Foundation and design system** | Repository structure, frontend/backend setup, environment config, approved DB/auth foundation, shared design system, navigation, public landing page, initial tests | App starts reliably; foundation and design tokens are stable; baseline tests pass |
| **1 — Learning Academy** | Curriculum structure, catalogue, course pages, lesson viewer, equations, demonstrations, lesson completion | Learner can browse and complete a lesson; state persists for authenticated user |
| **2 — Quantum Circuit Studio** | Circuit canvas, gate palette, qubit/classical bit handling, canonical schema, validation, undo/redo, save/load | Learner can construct, validate, save, and reopen a circuit |
| **3 — Simulation Engine and Code Lab** | Qiskit Aer, statevector/shot execution, worker isolation, Python editor, circuit-to-code, supported code-to-circuit | Supported code/circuit can run through the real isolated simulator path and return actual results |
| **4 — Visualization Lab** | Bloch sphere, statevector, amplitudes, probabilities, histograms, entanglement, step-by-step transitions | Actual simulation output can be explored in truthful visualizations |
| **5 — AI Quantum Intelligence** | Mentor, lesson/circuit-aware tutoring, Circuit Explainer, Code Assistant, Circuit Debugger, correction preview | AI responds using relevant lesson/circuit/validator/actual result context and handles uncertainty/errors |
| **6 — Predict Before You Execute** | Prediction interface, submission, theoretical/sampled comparison, feedback, lightweight experiment history | Full predict → execute → compare → understand workflow works |
| **7 — My Workspace and integration** | Saved circuits/code lists, reopen/edit/rename/delete, lesson/course completion counts, persistent history integration | Learner can reopen saved work and sees accurate basic completion state |
| **8 — Integration, testing, and release** | End-to-end workflow tests, security/performance review, responsive polish, documentation, deployment, SIH demo | V1 is stable, secure, demonstrable, and meets acceptance criteria |

### Phase gate requirements

At the end of each phase, report:

1. Scope implemented.
2. Files/modules changed.
3. APIs/data models added or changed.
4. Acceptance criteria passed/failed.
5. Tests run and exact results.
6. Known limitations and deferred issues.
7. Security/performance considerations.
8. Documentation updated.
9. Recommended next phase.

Do not move to the next phase until the current gate is accepted.

---

## 8. Current phase: Phase 0 — Foundation and design system

The current handoff begins at Phase 0 unless the repository inspection or `phase-tracker.md` proves that a later phase is already partially or fully complete.

### Phase 0 goals

- Inspect and document the repository's current state.
- Establish the agreed frontend/backend structure without unnecessary rewrites.
- Configure the application and local development environment.
- Establish the shared Quriosity design tokens and typography.
- Create the common navigation and page shell.
- Build the public landing page in the approved visual direction.
- Establish the approved database/auth integration boundary.
- Add baseline health checks and test setup.

### Phase 0 implementation rules

- Do not build the entire Academy, Studio, Code Lab, Visualization Lab, or AI Mentor in Phase 0.
- Do not build a generic dashboard as a temporary home page.
- Do not create placeholder routes for excluded V1/V2 features.
- Do not add heavy visualization/editor dependencies before their phases.
- Do not put secrets in source control.
- Do not decide authentication, data ownership, or deployment topology without checking the ADR/architecture documents.

### Phase 0 acceptance criteria

- [ ] Repository has been inspected and current state recorded.
- [ ] Frontend and backend start using documented commands.
- [ ] Environment variables are documented in `.env.example` with safe placeholders only.
- [ ] One approved auth/data boundary is used; no duplicate auth systems.
- [ ] Shared color, typography, spacing, border, and motion tokens exist.
- [ ] Global shell and responsive navigation work.
- [ ] Public landing page reflects the design document and PELAGIC-inspired visual direction.
- [ ] Reduced-motion behavior is present.
- [ ] No dashboard, assessments, instructor UI, or out-of-scope features were added.
- [ ] Baseline lint/type/test/build commands pass.
- [ ] `phase-tracker.md` is updated with evidence.

---

## 9. Working protocol for every task

Before implementation:

1. State the task objective and the active phase.
2. Inspect the relevant code and existing tests.
3. Identify the smallest safe implementation plan.
4. Identify APIs, data contracts, or architecture decisions affected.
5. Confirm that the task does not violate V1 scope.

During implementation:

1. Make minimal, focused changes.
2. Preserve working behavior.
3. Follow existing project conventions unless they conflict with approved documents.
4. Add tests for behavior being changed.
5. Keep secrets and untrusted execution boundaries safe.
6. Do not introduce new packages without explaining the need and impact.

After implementation:

1. Run relevant unit/integration tests.
2. Run type checking, linting, and build checks where configured.
3. Inspect the UI at relevant responsive sizes for frontend work.
4. Report exact results; distinguish passed checks from checks not run.
5. Update documentation and phase tracker.
6. List known limitations and risks.

Do not rewrite the whole codebase to solve a localized issue. Do not silently change APIs or persistence formats.

---

## 10. Validation standards

### Frontend

- TypeScript checks must pass.
- Lint/build checks must pass.
- Responsive behavior must be checked at 320×640, 393×852, 768×1024, 900×700, 1440×900, and 1920×1080 for relevant pages.
- Keyboard navigation and visible focus must work.
- Reduced-motion preference must be respected.
- No critical console errors or unhandled promise rejections.
- Visual QA must follow `docs/design.md`, not a generic template.

### Backend

- Unit and integration tests must pass.
- Request/response validation must be typed and consistent.
- Authorization must be enforced server-side, not only through hidden frontend routes.
- Errors must not leak internal secrets or stack traces to clients.
- Database migrations must be reproducible.

### Quantum correctness

- Verify gates and circuits against deterministic known examples.
- Compare statevector outputs to expected theoretical states for supported cases.
- Validate shot-based distributions statistically/tolerantly rather than requiring exact sample counts.
- Test measurement and classical-bit mapping.
- Test invalid qubit references and unsupported gates.
- Label backend capability limitations honestly.

### Execution security

- Test time/resource limits.
- Test attempts to access filesystem/network/process resources outside allowed boundaries.
- Confirm user code cannot read provider keys or application secrets.
- Confirm worker failure does not crash the API server.
- Confirm jobs have explicit lifecycle/status handling.

### AI quality

- Test explanations against known circuits and curated curriculum.
- Confirm AI receives actual circuit/result context where claimed.
- Test unsupported/ambiguous input and model failure handling.
- Test debugger suggestions against deterministic validator findings.
- Confirm generated corrections are previewed and require approval.
- Do not treat fluent language as evidence of technical correctness.

---

## 11. Security and privacy requirements

- Never commit `.env` files, API keys, credentials, or tokens.
- Keep model-provider secrets on the backend.
- Enforce ownership checks for saved circuits, code experiments, progress, and conversations.
- Validate every client-provided identifier and payload on the server.
- Protect user code execution with isolation and strict resource limits.
- Avoid storing more personal data than required for V1.
- Avoid logging full user code, conversations, or sensitive payloads unless there is an approved operational need and privacy handling.
- Do not expose other users' saved data through predictable IDs or unscoped queries.
- Apply rate limits/timeouts to expensive AI and simulation operations as appropriate.

---

## 12. V2 backlog — do not implement in V1

The following are explicitly deferred:

- Quizzes, flashcards, MCQs, assessments, and graded coding challenges.
- Instructor dashboard and classroom management.
- Performance analytics and topic mastery.
- PennyLane, Cirq, qBraid, or other additional frameworks/backends.
- Multi-backend comparison.
- Advanced AI circuit optimization.
- Adaptive learning paths and personalized challenge generation.
- Real-time collaborative circuit editing and shared workspaces.
- Researcher workspace.
- Real quantum hardware integrations.
- Advanced algorithm playground beyond the approved V1 demonstration scope.

Keep architecture extensible where inexpensive, but do not build V2 functionality or expose V2 controls in the V1 UI.

---

## 13. Required output format for Antigravity

For each implementation task, provide a short engineering report with these headings:

### Objective
What this task was intended to achieve and which phase it belongs to.

### Repository findings
Relevant existing code and constraints discovered before editing.

### Changes made
Files/modules changed and the reason for each material change.

### Validation
Commands run and exact test/type/build results. Explicitly list anything not run.

### Acceptance criteria
Each criterion marked passed, failed, or blocked, with evidence.

### Risks and limitations
Known issues, security implications, technical debt, and unsupported cases.

### Documentation updates
Files updated, including phase tracker and ADR where applicable.

### Next step
One recommended next task within the approved phase. Do not begin it without the appropriate instruction/approval.

---

## 14. Final instruction

Build Quriosity carefully and incrementally. Keep the product focused on helping learners understand real quantum computing through real circuits, real simulation, meaningful visualization, and grounded AI assistance.

**Do not trade correctness for visual polish, and do not trade usability for visual spectacle.** The interface should feel like a thoughtfully designed quantum observatory; the underlying learning and simulation behavior must be technically honest, secure, and testable.
