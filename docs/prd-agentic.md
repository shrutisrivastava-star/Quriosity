# Quriosity — Product Requirements Document (Agentic / Implementation)

**Document:** `prd-agentic.md` — Agentic / Implementation PRD  
**Product:** Quriosity  
**Tagline:** Explore. Experiment. Understand.  
**Version:** 1.0  
**Status:** Draft for review; implementation must follow the approved version.  
**Audience:** Antigravity coding agent, project owner, technical reviewers  
**Release:** Version 1 (V1)  
**Date:** 10 November 2026  

---

## Document Control

| Field | Value |
|---|---|
| Document | `prd-agentic.md` — Agentic / Implementation PRD |
| Product | Quriosity |
| Version | 1.0 |
| Status | Draft for review; implementation must follow the approved version. |
| Audience | Antigravity coding agent, project owner, technical reviewers |
| Release | Version 1 (V1) |

---

## 1. Purpose and Authority

This is the implementation-facing source of truth for Quriosity V1 product behaviour. Antigravity must use it with the approved SRS, architecture/implementation plan, design specification, and `start.md`.

The publication PRD describes the broader product vision and roadmap. This document narrows that vision to the features that must actually be built in V1. If documents conflict, stop and report the conflict; do not silently choose an interpretation. The project owner approves scope and architecture changes.

---

## 2. Product Goal

Build a responsive web platform that lets learners study quantum computing, construct circuits visually or through supported Python/Qiskit code, execute real simulations, inspect accurate visualizations, predict outcomes, and receive AI guidance grounded in actual lesson, circuit, and execution context.

**Core loop:** Learn → Build → Predict → Execute → Visualize → Understand → Save

---

## 3. Users, Access and Roles

### 3.1 Public visitor
- Can access the public landing page, introductory curriculum, and designated public demonstrations without registering.
- Can explore learning content but cannot persist personal work or personal progress across sessions.
- When attempting to save or use another account-persistent feature, is prompted to sign in.

### 3.2 Registered learner
- Can access public learning and authenticated features.
- Can save, reopen, edit, rename, and delete personal circuits and code experiments.
- Can view My Workspace, recently opened work, and lesson/course completion status.
- Can access persistent AI conversation history associated with their account.

### 3.3 Instructor role
Instructor roles, classroom administration, assignment management, and instructor dashboards are explicitly excluded from V1.

---

## 4. V1 Scope and Priorities

| Priority | Meaning | Implementation rule |
|---|---|---|
| P0 — Must | Required for valid V1 | Do not defer without explicit owner approval. |
| P1 — Should | Important quality/usability requirement | Implement in the relevant phase where feasible. |
| P2 — Could | Optional enhancement | Only after P0/P1 validation. |

---

## 5. Functional Requirements

### 5.1 Public site and application shell
- **FR-001 (P0):** Provide a public landing page explaining Quriosity and its primary capabilities.
- **FR-002 (P0):** Provide navigation to Learn, Circuit Studio, Code Lab, AI Mentor, and My Workspace (authentication required for personal workspace).
- **FR-003 (P0):** Support responsive desktop, tablet, and mobile-sized layouts; essential workflows must remain usable.
- **FR-004 (P1):** Provide clear loading, empty, success, and error states.

### 5.2 Authentication and account persistence
- **FR-010 (P0):** Support learner registration, login, logout, and session persistence.
- **FR-011 (P0):** Associate saved circuits, code experiments, completion state, and AI conversation history with the authenticated user.
- **FR-012 (P0):** Enforce server-side ownership checks on read, update, and delete operations.
- **FR-013 (P0):** Keep public learning content accessible without authentication.
- **FR-014 (P1):** Provide basic account management without expanding into a social profile.

### 5.3 Quantum Learning Academy
- **FR-020 (P0):** Organize content into courses, sections/chapters, and lessons.
- **FR-021 (P0):** Provide lesson navigation, readable content, and mathematical notation rendering.
- **FR-022 (P0):** Include beginner, intermediate, and advanced topics defined in the publication PRD.
- **FR-023 (P0):** Include interactive demonstrations for selected concepts.
- **FR-024 (P0):** Allow authenticated learners to explicitly mark a lesson complete.
- **FR-025 (P0):** Persist lesson completion per user across sessions.
- **FR-026 (P0):** Mark a course complete when all lessons designated as required for that course are complete.
- **FR-027 (P0):** Show completed lessons / total lessons and completed courses / total courses in My Workspace.
- **FR-028 (P1):** Provide basic topic navigation or search.

### 5.4 Quantum Circuit Studio
- **FR-030 (P0):** Provide a visual circuit editor with qubit and classical-bit creation.
- **FR-031 (P0):** Initial gates: Pauli X, Y, Z; H; S, T; RX, RY, RZ; CNOT, CZ, SWAP; Toffoli; measurement.
- **FR-032 (P0):** Allow supported gates to be placed, configured, moved, and removed.
- **FR-033 (P0):** Validate circuit structure and gate parameters before execution.
- **FR-034 (P0):** Support undo, redo, clear, and reset.
- **FR-035 (P0):** Serialize circuits using the canonical, framework-independent circuit representation defined in the architecture document.
- **FR-036 (P0):** Authenticated users can save, rename, reopen, update, and delete circuits.
- **FR-037 (P0):** Generate Python/Qiskit code from supported circuit operations.
- **FR-038 (P1):** Show a circuit summary: qubit count, classical-bit count, gates, and measurements.

### 5.5 Quantum Code Lab
- **FR-040 (P0):** Provide a Python editor with syntax highlighting.
- **FR-041 (P0):** Support Qiskit programming for the documented V1 subset.
- **FR-042 (P0):** Execute code through an isolated worker, never inside the FastAPI request process.
- **FR-043 (P0):** Display output, structured errors, and relevant run metadata.
- **FR-044 (P0):** Provide runnable example programs.
- **FR-045 (P0):** Authenticated users can save, rename, reopen, update, and delete code experiments.
- **FR-046 (P0):** Convert supported Qiskit code into the canonical circuit representation and visualize it.
- **FR-047 (P0):** Clearly report unsupported constructs; do not imply arbitrary Python can be converted to a circuit.

### 5.6 Quantum Simulation Engine
- **FR-050 (P0):** Use Qiskit Aer as the only exposed V1 simulator backend.
- **FR-051 (P0):** Support statevector simulation within configured resource limits.
- **FR-052 (P0):** Support shot-based simulation and return measurement counts/probabilities.
- **FR-053 (P0):** Allow shot configuration within server-defined safe limits.
- **FR-054 (P0):** Return execution status, duration, backend identity, configuration, and structured errors.
- **FR-055 (P0):** Associate runs with their originating saved circuit/code experiment when applicable.
- **FR-056 (P0):** Never fabricate or substitute mock results for quantum execution.

### 5.7 Quantum Visualization Lab
- **FR-060 (P0):** Visualize measurement counts and probability distributions from actual simulator output.
- **FR-061 (P0):** Display statevector amplitudes, including real/imaginary components or magnitude/phase.
- **FR-062 (P0):** Provide a Bloch sphere for supported single-qubit pure states.
- **FR-063 (P0):** Use an appropriate representation for states that cannot be accurately represented as one Bloch-sphere point.
- **FR-064 (P0):** Support stepwise state inspection for supported circuit types.
- **FR-065 (P1):** Provide before/after comparisons and guided entanglement demonstrations.

### 5.8 AI Quantum Mentor
- **FR-070 (P0):** Provide a conversational AI tutor for quantum computing.
- **FR-071 (P0):** Supply relevant lesson context for lesson-related questions.
- **FR-072 (P0):** Supply canonical circuit and actual execution context for circuit/run questions.
- **FR-073 (P0):** Explain concepts at an appropriate level and support follow-up questions.
- **FR-074 (P0):** Persist authenticated users' conversation history and allow reopening prior conversations.
- **FR-075 (P1):** Recommend relevant supplementary explanations or lessons.

### 5.9 AI Circuit Explainer
- **FR-080 (P0):** Explain an individual gate, gate sequence, or complete circuit through a dedicated action.
- **FR-081 (P0):** Explain circuit purpose and state transformations using actual circuit data.
- **FR-082 (P0):** Connect explanations to relevant mathematical concepts.
- **FR-083 (P0):** Explain actual simulator results when available; distinguish theoretical probabilities from finite-shot measurements.

### 5.10 Predict Before You Execute
- **FR-090 (P0):** Provide a prediction step before execution for supported exercises/circuits.
- **FR-091 (P0):** Allow predictions of supported output states and measurement probabilities.
- **FR-092 (P0):** Compare predictions with theoretical results and actual shot-based outcomes.
- **FR-093 (P0):** Account for sampling variation; finite-shot counts need not exactly equal theoretical probabilities.
- **FR-094 (P0):** Explain differences between the learner's prediction and the result.
- **FR-095 (P1):** Retain prediction attempts as part of saved experiment history.

### 5.11 AI Quantum Circuit Debugger
- **FR-100 (P0):** Run deterministic structural and parameter validation before AI diagnosis.
- **FR-101 (P0):** Detect invalid qubit references, invalid parameters, unsupported operations, and relevant measurement/circuit errors.
- **FR-102 (P0):** Interpret actual Qiskit/Aer execution errors where available.
- **FR-103 (P0):** Use circuit data, validator findings, and execution context to explain problems.
- **FR-104 (P0):** Preview suggested corrections before applying them.
- **FR-105 (P0):** Require explicit user approval before changing the learner's circuit or code.

### 5.12 My Workspace — saved work and basic progress
- **FR-110 (P0):** Provide a personal My Workspace area for authenticated users.
- **FR-111 (P0):** List saved circuits and allow open, rename, edit, and delete.
- **FR-112 (P0):** List saved code experiments and allow open, rename, edit, and delete.
- **FR-113 (P1):** Show recently opened circuits and experiments.
- **FR-114 (P0):** Show completed lessons / total lessons and completed courses / total courses.
- **FR-115 (P0):** Derive counts from persisted completion records and the published curriculum structure.
- **FR-116 (P0):** Keep My Workspace focused on saved work and simple completion status; no assessment or performance analytics.

---

## 6. Explicit V1 Exclusions

The following are binding implementation boundaries:
- Quizzes, MCQs, flashcards, tests, graded question banks, and automated assessment.
- Coding challenges with grading or scoring.
- Student performance analytics, topic mastery scores, leaderboards, and detailed progress analytics.
- Instructor roles, instructor dashboards, class management, and assignment management.
- Real-time collaboration, shared team workspaces, and social features.
- PennyLane, Cirq, qBraid, multi-backend comparison, and real quantum hardware execution.
- Advanced AI-generated adaptive learning paths and advanced automated circuit optimization.
- Native mobile applications.

Do not add excluded features because a template or generated starter project makes them convenient.

---

## 7. Core Data and Behaviour Rules

- Use one canonical, versioned circuit representation as the source of truth for visual editing, supported code conversion, validation, simulation requests, explanation, and debugging.
- Do not maintain separate incompatible circuit models for the visual editor and simulator.
- Store saved artifacts with owner, title, timestamps, schema/version metadata, and content.
- Store lesson completion per user and lesson ID. Derive course completion from the required lesson set.
- Distinguish a saved circuit/code artifact from individual simulation runs and their outputs.
- Protect all user-owned resources with server-side authorization, not merely frontend visibility.
- AI output is advisory; deterministic validation and simulator results are authoritative for structure and execution.

---

## 8. Non-Functional Requirements

| ID | Requirement |
|---|---|
| NFR-001 | Security: authenticate protected actions and enforce per-user authorization. |
| NFR-002 | Execution isolation: student code runs outside the API process with CPU, memory, time, and filesystem limits. |
| NFR-003 | Network isolation: student code has no unrestricted outbound network access. |
| NFR-004 | Reliability: return clear structured errors; failures must not corrupt saved work. |
| NFR-005 | Performance: normal navigation/lesson reading should be responsive; long jobs expose status rather than blocking requests. |
| NFR-006 | Correctness: simulation and visualizations use actual outputs and documented mathematical conventions. |
| NFR-007 | Maintainability: modular boundaries and typed interfaces; avoid unnecessary microservices. |
| NFR-008 | Extensibility: allow future simulator adapters without exposing unsupported backends in V1. |
| NFR-009 | Observability: useful logs without leaking secrets or private user code unnecessarily. |
| NFR-010 | Responsive UX: essential workflows usable across supported screen sizes. |
| NFR-011 | Configuration: secrets supplied through environment configuration and never committed. |
| NFR-012 | Testing: automated tests for domain logic, APIs, execution safety, and critical workflows. |

---

## 9. AI Behaviour and Grounding Rules

- AI must not invent circuit structure, simulator output, gate support, or mathematical results.
- Provide structured context: relevant lesson excerpts, canonical circuit data, deterministic validation findings, and actual execution results as applicable.
- Use curated and reviewed quantum learning material as the preferred technical knowledge source.
- When evidence is insufficient, state uncertainty or ask a focused clarification.
- AI-generated code is untrusted input and passes through the same validation and isolated execution pipeline as user code.
- Do not build multiple autonomous agents by default. Use deterministic services and a focused AI orchestration layer unless measured requirements justify more complexity.

---

## 10. Technical Constraints and Architecture Guidance

- Frontend preference: React + TypeScript; Tailwind CSS.
- Backend preference: Python + FastAPI; PostgreSQL database hosted on Neon (ADR-002 Accepted).
- FastAPI-managed authentication using secure password hashing and JWT sessions. Use pooled connections for application queries and direct connections for migrations. Do not introduce Neon Auth or another competing identity system without approval.
- Quantum stack: Qiskit and Qiskit Aer.
- AI provider preference: Gemini API, subject to validation of model availability, cost, latency, and limits.
- Default to a modular monolith. Quantum execution runs behind a separate worker/process boundary for isolation; logical modules do not automatically mean separate microservices.
- Use a framework-independent canonical circuit schema with explicit supported-operation limits.
- Use Docker for reproducible development and deployment where appropriate.

---

## 11. Phase Plan and Exit Criteria

| Phase | Scope | Exit criteria |
|---|---|---|
| **0 — Foundation** | Repository, app shell, design system, auth/database setup, environment, baseline tests. | App runs locally; auth/persistence foundations validated; no secrets committed. |
| **1 — Learning** | Curriculum, lesson viewer, math rendering, public access, completion. | Public lessons render; completion persists; course/lesson counts are correct. |
| **2 — Circuit Studio** | Canonical schema, editor, gates, validation, undo/redo, save/load. | Learner builds, validates, saves, reopens, and edits a circuit. |
| **3 — Simulation + Code** | Aer, code editor, isolated workers, supported conversion, run history. | Supported circuits/code execute for real; output/errors returned safely. |
| **4 — Visualization** | Statevector, Bloch sphere, probabilities, histograms, stepwise views. | Visualizations match known test circuits and actual results. |
| **5 — AI** | Mentor, Explainer, Debugger, retrieval and context grounding. | AI uses actual lesson/circuit/run context; deterministic validation precedes diagnosis. |
| **6 — Prediction** | Prediction UI, theoretical comparison, sampled-result feedback. | Learner can predict, execute, compare, and receive useful feedback. |
| **7 — Workspace** | Saved work views, recent items, completion summary and integration. | Users reopen saved work and see accurate persisted completion counts. |
| **8 — Release** | End-to-end tests, security/performance checks, polish, docs, demo readiness. | Critical flows pass; limitations documented; SIH demo repeatable. |

---

## 12. Testing and Acceptance Strategy

A phase is not complete merely because the UI appears to work. Tests must be written alongside implementation.
- Unit tests for circuit schema, gate validation, course completion rules, progress calculations, and domain logic.
- API integration tests for authentication, authorization, resource CRUD, lesson completion, and execution submission.
- Known-answer quantum tests for representative gates, Bell-state preparation, measurement probabilities, and supported algorithms.
- Execution isolation tests for timeouts, memory/resource limits, filesystem boundaries, and blocked network access.
- AI grounding tests verifying that the model receives actual context and does not claim nonexistent simulator results.
- End-to-end tests for public lessons, login, lesson completion, circuit save/reopen, execution, result inspection, and AI explanation/debugging.
- Regression tests before merging or declaring a phase complete.

---

## 13. Antigravity Operating Instructions

- **Read before coding:** Read `start.md` and relevant approved documents before implementation.
- **Inspect first:** Inspect the existing repository and report its state before changing files.
- **Phase discipline:** Implement only the active phase and its acceptance criteria.
- **Preserve behaviour:** Do not break working features without an approved reason.
- **No fake core functionality:** Do not mock quantum simulation, state calculations, saved work, or completion state in production paths.
- **Security first:** Never execute arbitrary user Python inside the API process.
- **Scope control:** Do not implement V2 or explicitly excluded capabilities.
- **Test with the feature:** Add/update tests for meaningful changes.
- **Report completion:** Report changed files, features, tests/results, limitations, and decisions needing owner approval.
- **Update documentation:** Update `phase-tracker.md` and relevant architecture/decision documents.
- **Stop on ambiguity:** Explain conflicts or material deviations and propose options before proceeding.

---

## 14. Definition of Done

- Agreed behaviour is implemented and integrated.
- Acceptance criteria are demonstrably satisfied.
- Automated tests cover critical logic and failure cases.
- Authorization and data ownership are enforced.
- Loading, empty, success, and error states are handled.
- No mocked result is presented as real quantum execution.
- Documentation and phase tracking are updated.
- Known limitations and unsupported cases are stated clearly.

---

## 15. Open Decisions for SRS and Architecture

These decisions are intentionally not silently locked by this PRD. The architecture phase must evaluate and record them:
- Database and authentication strategy resolved: PostgreSQL on Neon + FastAPI JWT auth (ADR-002 Accepted 27 Nov 2026). Avoid competing identity systems.
- Define canonical circuit schema and versioning/migration strategy.
- Define supported Qiskit-to-canonical-IR subset and unsupported-code behaviour.
- Choose execution worker mechanism and sandbox/container isolation model.
- Validate Gemini model availability, latency, cost, and data-handling requirements.
- Define persistence policy for simulator outputs, run history, and AI conversations.
- Define stable course/lesson IDs and required lessons for course completion.

---

## 16. Change Control

Any proposed change to V1 scope, user-visible behaviour, data model, security boundaries, or architecture must be documented with rationale, alternatives, impact, and owner approval. Antigravity must not expand scope based only on assumptions or convenience.

This document remains a draft until reviewed and approved by the project owner.
