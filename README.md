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
- **Data & Auth:** PostgreSQL relational database with support for Supabase Auth and migrations via Alembic.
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
| [`docs/decisions/architecture-decisions.md`](./docs/decisions/architecture-decisions.md) | Architecture Decision Records (ADRs 001 through 009). |
| [`docs/prd-publication.md`](./docs/prd-publication.md) | High-level stakeholder and publication PRD describing vision, SIH alignment, and future roadmap. |

---

## 4. Phase Plan

Implementation is executed in nine strict sequential phases. Features from later phases or V2 backlogs are strictly barred from earlier phases:

- [ ] **Phase 0 — Foundation and Design System** *(Current Milestone)*: Project structure, application scaffolding, shared design tokens, responsive shell, landing page, environment config, baseline tests.
- [ ] **Phase 1 — Learning Academy**: Curriculum structure, lesson viewer, mathematical notation, interactive demos, lesson completion tracking.
- [ ] **Phase 2 — Quantum Circuit Studio**: Canonical IR v1, graphical circuit canvas, gate registry, parameter editing, deterministic validation, undo/redo, save/load.
- [ ] **Phase 3 — Simulation Engine & Code Lab**: Isolated worker, Qiskit Aer simulation (statevector + shot-based), Python editor, AST-based code-to-circuit parser, run metadata.
- [ ] **Phase 4 — Visualization Lab**: Histograms, statevector amplitude inspections, Bloch sphere, multi-qubit representations, stepwise transitions.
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
