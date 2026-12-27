# Quriosity — Software Requirements Specification (SRS)

**Document ID:** QUR-SRS-001  
**Document name:** Software Requirements Specification  
**Product:** Quriosity  
**Tagline:** Explore. Experiment. Understand.  
**Version:** 1.0 — V1 System Requirements  
**Status:** Draft for review  
**Date:** 10 November 2026  
**Audience:** Project owner, developers, Antigravity, technical reviewers  
**Applies to:** Quriosity V1 web application  

---

## Document Control

| Field | Value |
|---|---|
| Document ID | QUR-SRS-001 |
| Document name | Software Requirements Specification |
| Product | Quriosity |
| Version | 1.0 |
| Status | Draft for review |
| Audience | Project owner, developers, Antigravity, technical reviewers |
| Applies to | Quriosity V1 web application |

---

## 1. Introduction

### 1.1 Purpose
This Software Requirements Specification (SRS) defines what the Quriosity V1 system must do and the quality constraints under which it must operate. It is intended to guide system design, implementation, integration, and verification.

### 1.2 Scope
Quriosity is an AI-powered quantum computing learning and experimentation web platform. V1 includes public structured learning, visual circuit design, supported Python/Qiskit programming, Qiskit Aer simulation, quantum visualizations, AI tutoring/explanation/debugging, prediction-before-execution, saved user work, and basic lesson/course completion tracking.

V1 does not include quizzes, flashcards, graded assessments, instructor tools, performance analytics, collaboration, or real quantum hardware execution.

### 1.3 Intended audience
- Project owner and SIH evaluators reviewing the system requirements.
- Frontend and backend developers implementing the application.
- Quantum-engine developers implementing circuit conversion, validation, and simulation.
- AI integration developers implementing grounded tutoring and assistance.
- Antigravity or other coding agents implementing approved phases.
- Testers validating requirements and acceptance criteria.

### 1.4 Definitions and abbreviations

| Term | Definition |
|---|---|
| Qubit | Quantum information unit represented by a two-level quantum system. |
| Circuit | Ordered sequence of quantum operations applied to one or more qubits. |
| Gate | A supported quantum operation such as H, X, CNOT, or RX. |
| Measurement | Operation mapping quantum state information to classical outcomes. |
| Qiskit | Quantum computing software framework used by V1. |
| Qiskit Aer | Simulator backend used for V1 circuit execution. |
| Statevector | Complex amplitude vector describing a pure quantum state. |
| Shots | Number of repeated circuit executions used to estimate measurement frequencies. |
| IR / Circuit IR | Canonical framework-independent internal circuit representation. |
| RAG | Retrieval-augmented generation; supplying relevant curated material to an AI model. |
| My Workspace | Authenticated user's area for saved work and simple learning completion status. |

---

## 2. Overall Description

### 2.1 Product perspective
Quriosity is a web application composed of a browser-based frontend, backend application/API, persistence layer, quantum execution subsystem, and AI integration subsystem. The initial deployment should favour a modular monolith for application logic, with quantum code execution isolated behind a worker/process boundary. Logical modules do not imply independently deployed microservices.

### 2.2 Product functions
- Deliver public learning courses and lessons with mathematical notation and selected interactive demonstrations.
- Allow authenticated learners to create, edit, validate, and save quantum circuits using a visual editor.
- Allow learners to write supported Python/Qiskit programs, execute them safely, and save experiments.
- Run real circuits on Qiskit Aer using statevector and shot-based simulation modes.
- Visualize actual state and measurement outputs with representations appropriate to the data.
- Provide AI tutoring, circuit explanations, debugging guidance, and prediction feedback grounded in actual context.
- Persist personal circuits, code experiments, AI conversations, and lesson completion state.
- Show completed lesson and course counts in My Workspace.

### 2.3 User classes

| User class | Access and capabilities |
|---|---|
| Public visitor | Browse public landing page, introductory lessons, and designated demonstrations; cannot persist personal work. |
| Registered learner | All public capabilities plus personal workspace, saved circuits/code, conversation history, and persistent completion status. |
| Instructor | Not a V1 user role. No instructor dashboard or classroom administration. |

### 2.4 Operating environment
- Modern desktop browsers (current stable Chrome, Edge, Firefox, and Safari where feasible).
- Responsive web layouts for tablet and mobile browser sizes.
- Backend environment capable of running Python, FastAPI, PostgreSQL connectivity, Qiskit, and Qiskit Aer.
- Separate isolated execution environment for untrusted learner code.
- External AI provider API accessed through server-side credentials.

### 2.5 Design and implementation constraints
- Preferred frontend: React + TypeScript and Tailwind CSS.
- Preferred backend: Python + FastAPI.
- Database: PostgreSQL hosted on Neon (ADR-002 Accepted); SQLAlchemy 2 (asyncio), Alembic migrations, and FastAPI-managed password hashing and JWT sessions. Pooled connection for web queries, direct connection for migrations.
- Quantum framework/simulator: Qiskit and Qiskit Aer.
- AI provider preference: Gemini API, subject to validation of availability, cost, latency, and data handling.
- One canonical versioned circuit IR must be shared across visual editing, conversion, validation, simulation, explanation, and debugging.
- Student Python code must never execute inside the main API process.

### 2.6 Assumptions and dependencies
- A supported Qiskit and Qiskit Aer version can be installed and pinned for reproducible execution.
- The selected AI provider is available to the deployment environment and its usage limits are acceptable.
- Course and lesson content is curated and reviewed before publication.
- V1 simulator execution is limited by configured qubit, memory, runtime, and shot limits.
- Public visitors may browse content; authentication is required for persistent personal resources.

---

## 3. System Context and High-Level Components

| Component | Responsibility |
|---|---|
| Web frontend | Navigation, lesson UI, circuit editor, code editor, visualizations, AI interactions, My Workspace. |
| Application API | Authentication integration, authorization, course/progress APIs, saved-work APIs, execution coordination, AI orchestration. |
| Learning module | Course/section/lesson content and completion rules. |
| Circuit module | Canonical circuit IR, serialization, structural validation, gate/parameter validation. |
| Quantum execution worker | Isolated execution of supported Qiskit code and Qiskit Aer simulation jobs. |
| Visualization module | Transforms actual execution outputs into data structures suitable for charts and state views. |
| AI module | Context assembly, retrieval, provider calls, response handling, and conversation persistence. |
| Persistence layer | Users/identity mapping, curriculum, completion, saved artifacts, run metadata, conversations. |

*The architecture document will define deployment topology, module boundaries, API contracts, and data schemas. This SRS defines required behaviour rather than locking implementation details.*

---

## 4. Functional Requirements

### 4.1 Public application and navigation
- **SYS-FR-001:** The system shall provide a public landing page describing Quriosity and its principal capabilities.
- **SYS-FR-002:** The system shall provide navigation to Learn, Circuit Studio, Code Lab, AI Mentor, and My Workspace.
- **SYS-FR-003:** The system shall allow public visitors to access designated public learning content without registration.
- **SYS-FR-004:** The system shall display a sign-in requirement when a public visitor attempts to save personal work or progress.
- **SYS-FR-005:** The system shall provide responsive layouts for supported browser viewport sizes.

### 4.2 Authentication and authorization
- **SYS-FR-010:** The system shall support learner registration, login, logout, and session management.
- **SYS-FR-011:** The system shall associate each saved artifact, completion record, and private conversation with an authenticated user.
- **SYS-FR-012:** The system shall enforce authorization on the server for every operation on user-owned data.
- **SYS-FR-013:** The system shall prevent one learner from reading, modifying, or deleting another learner's private resources.
- **SYS-FR-014:** The system shall keep public course and lesson content readable without authentication.

### 4.3 Learning Academy and completion
- **SYS-FR-020:** The system shall organize curriculum content into courses, sections/chapters, and lessons.
- **SYS-FR-021:** The system shall render lesson text, diagrams/media where provided, and mathematical notation.
- **SYS-FR-022:** The system shall support beginner, intermediate, and advanced curriculum categories.
- **SYS-FR-023:** The system shall provide selected interactive concept demonstrations.
- **SYS-FR-024:** The system shall allow an authenticated learner to mark a lesson complete.
- **SYS-FR-025:** The system shall persist completion status by learner and stable lesson identifier.
- **SYS-FR-026:** The system shall derive course completion from the set of lessons marked as required for that course.
- **SYS-FR-027:** The system shall show completed lesson count and total lesson count in My Workspace.
- **SYS-FR-028:** The system shall show completed course count and total course count in My Workspace.
- **SYS-FR-029:** The system shall calculate counts from the active published curriculum and the learner's persisted completion records.

### 4.4 Circuit Studio
- **SYS-FR-030:** The system shall allow users to create circuits with configurable numbers of qubits and classical bits within configured limits.
- **SYS-FR-031:** The system shall provide V1 gates X, Y, Z, H, S, T, RX, RY, RZ, CNOT, CZ, SWAP, Toffoli, and measurement.
- **SYS-FR-032:** The system shall allow supported gates to be added, positioned, configured, and removed.
- **SYS-FR-033:** The system shall validate target qubits, gate parameters, operation compatibility, and measurement structure.
- **SYS-FR-034:** The system shall support undo, redo, clear, and reset.
- **SYS-FR-035:** The system shall serialize circuits into a versioned canonical circuit IR.
- **SYS-FR-036:** The system shall support authenticated saving, renaming, reopening, updating, and deleting of circuits.
- **SYS-FR-037:** The system shall generate Qiskit/Python code for supported circuit IR operations.
- **SYS-FR-038:** The system shall preserve circuit semantics when saving and reloading.

### 4.5 Code Lab
- **SYS-FR-040:** The system shall provide a Python editor with syntax highlighting.
- **SYS-FR-041:** The system shall support a documented subset of Qiskit APIs for V1.
- **SYS-FR-042:** The system shall submit learner code to an isolated execution worker.
- **SYS-FR-043:** The system shall display stdout/stderr or equivalent structured output, errors, status, and run metadata.
- **SYS-FR-044:** The system shall provide runnable sample programs.
- **SYS-FR-045:** The system shall allow authenticated users to save, rename, reopen, update, and delete code experiments.
- **SYS-FR-046:** The system shall convert supported Qiskit code into canonical circuit IR for visualization.
- **SYS-FR-047:** The system shall clearly identify unsupported code patterns and shall not claim arbitrary Python can be converted.

### 4.6 Quantum simulation
- **SYS-FR-050:** The system shall execute V1 circuits using Qiskit Aer.
- **SYS-FR-051:** The system shall support statevector simulation for supported circuits within configured limits.
- **SYS-FR-052:** The system shall support shot-based simulation and return measurement counts and derived probabilities.
- **SYS-FR-053:** The system shall validate shot count and resource configuration against server-side limits.
- **SYS-FR-054:** The system shall return execution status, duration, simulator identity, relevant configuration, and structured errors.
- **SYS-FR-055:** The system shall distinguish simulator output from theoretical calculations and AI-generated explanations.
- **SYS-FR-056:** The system shall not return fabricated or hardcoded values as if they were simulation results.

### 4.7 Visualization
- **SYS-FR-060:** The system shall visualize actual measurement counts and probabilities.
- **SYS-FR-061:** The system shall present statevector amplitudes in a readable complex-value representation.
- **SYS-FR-062:** The system shall provide Bloch sphere visualization for supported single-qubit pure states.
- **SYS-FR-063:** The system shall not represent arbitrary multi-qubit or mixed states as a single Bloch-sphere point.
- **SYS-FR-064:** The system shall provide stepwise state inspection for supported circuit operations where computationally feasible.
- **SYS-FR-065:** The system shall label axes, basis states, probability values, and relevant simulator settings clearly.

### 4.8 AI Mentor and conversation history
- **SYS-FR-070:** The system shall provide a conversational AI tutor for quantum computing.
- **SYS-FR-071:** The system shall supply relevant lesson context for lesson-related questions.
- **SYS-FR-072:** The system shall supply canonical circuit data and actual run context for circuit-related questions.
- **SYS-FR-073:** The system shall allow follow-up questions within a conversation.
- **SYS-FR-074:** The system shall persist authenticated users' conversations and support reopening them.
- **SYS-FR-075:** The system shall communicate uncertainty when relevant context is incomplete or insufficient.

### 4.9 Circuit Explainer and Debugger
- **SYS-FR-080:** The system shall explain selected gates, gate sequences, and complete supported circuits.
- **SYS-FR-081:** The system shall ground circuit explanations in the actual canonical circuit data.
- **SYS-FR-082:** The system shall explain actual simulation output when available and distinguish it from theoretical expectation.
- **SYS-FR-083:** The system shall run deterministic circuit validation before AI debugging diagnosis.
- **SYS-FR-084:** The system shall detect supported structural, parameter, reference, and unsupported-operation errors.
- **SYS-FR-085:** The system shall use actual execution errors as context when diagnosing failed runs.
- **SYS-FR-086:** The system shall present proposed corrections for review before modifying user work.
- **SYS-FR-087:** The system shall require explicit user approval before applying a suggested correction.

### 4.10 Prediction workflow
- **SYS-FR-090:** The system shall provide a prediction step before execution for supported learning circuits.
- **SYS-FR-091:** The system shall accept supported predictions of measurement probabilities and output states.
- **SYS-FR-092:** The system shall compare submitted predictions with theoretical outcomes.
- **SYS-FR-093:** The system shall compare predictions with actual shot-based outcomes where available.
- **SYS-FR-094:** The system shall account for finite-shot statistical variation when presenting comparison feedback.
- **SYS-FR-095:** The system shall provide explanatory feedback about meaningful prediction differences.

### 4.11 My Workspace and saved work
- **SYS-FR-110:** The system shall provide an authenticated My Workspace area.
- **SYS-FR-111:** The system shall list a learner's saved circuits and support open, rename, update, and delete operations.
- **SYS-FR-112:** The system shall list a learner's saved code experiments and support open, rename, update, and delete operations.
- **SYS-FR-113:** The system should display recently opened saved artifacts.
- **SYS-FR-114:** The system shall show completed/total lessons and completed/total courses.
- **SYS-FR-115:** The system shall persist progress and saved work across authenticated sessions.
- **SYS-FR-116:** The system shall not include quizzes, flashcards, grading, instructor tools, or performance analytics in V1.

---

## 5. External Interface Requirements

### 5.1 User interface
- The UI shall provide consistent navigation and visual hierarchy across modules.
- Quantum gates and circuit wires shall be distinguishable and labelled.
- Simulation controls shall expose relevant options such as shot count without overwhelming beginners.
- Long-running jobs shall show queued/running/completed/failed states where applicable.
- Error messages shall explain the issue and a useful next action without exposing stack traces or secrets.
- My Workspace shall focus on saved artifacts and simple completion indicators, not analytics charts.

### 5.2 Software interfaces

| Interface | Requirement |
|---|---|
| Identity provider | Use the selected authentication provider through server-validated sessions/tokens. Final provider selection is recorded in architecture decisions. |
| PostgreSQL | Persist users/identity mapping, curriculum metadata, completion, saved artifacts, run metadata, and conversations. |
| Gemini API or selected LLM | Call server-side only; credentials must never be exposed to browser clients. |
| Qiskit / Aer | Execute supported circuit operations and return structured outputs and errors. |
| Execution worker | Receive validated job payloads, enforce limits, and return a structured job result. |
| Frontend/API | Use documented, versioned request/response contracts and consistent error formats. |

### 5.3 Communication interfaces
- Browser-to-API communication shall use HTTPS in deployed environments.
- External AI requests shall originate from the backend, not directly from browser code using a secret key.
- Worker communication shall use a controlled internal mechanism with authenticated job submission.
- Request and response payloads shall be validated against defined schemas.

---

## 6. Data Requirements

### 6.1 Core logical entities

| Entity | Purpose / key data |
|---|---|
| User identity | User ID, auth-provider subject, profile basics, created timestamp. |
| Course | Stable course ID, title, level, description, publication status. |
| Section | Stable section ID, course ID, title, order. |
| Lesson | Stable lesson ID, section/course ID, title, content reference, order, required flag, publication status. |
| Lesson completion | User ID, lesson ID, completion state, completed timestamp. |
| Circuit artifact | Artifact ID, owner ID, title, canonical IR, IR version, created/updated timestamps. |
| Code experiment | Artifact ID, owner ID, title, code, language/runtime metadata, timestamps. |
| Execution run | Run ID, owner ID, artifact reference where applicable, backend, mode, shots/config, status, duration, result reference, error summary, timestamp. |
| AI conversation | Conversation ID, owner ID, title/metadata, created/updated timestamps. |
| AI message | Message ID, conversation ID, role, content, relevant context references, timestamp. |

### 6.2 Data integrity
- Stable IDs shall be used for courses, sections, and lessons; display titles must not be used as relational identifiers.
- Completion records shall reference valid user and lesson IDs.
- Course completion shall be derived from the required lessons for the currently published course version.
- Saved artifacts shall retain a schema version to support future migrations.
- Deletion behaviour for artifacts and linked run history shall be explicitly defined in the architecture/data design.
- Database constraints and transactions shall protect ownership and referential integrity.

### 6.3 Data retention and privacy
- Private user artifacts and conversations shall be accessible only to their owner and authorized system processes.
- Secrets, authentication tokens, and provider API keys shall not be stored in plaintext application logs.
- Execution logs shall avoid retaining full source code unless required for a user-visible saved experiment or debugging purpose.
- Retention periods and account deletion behaviour must be specified before production release.

---

## 7. Non-Functional Requirements

| ID | Requirement | Description |
|---|---|---|
| NFR-001 | Security | Enforce authentication and server-side authorization for all private resources. |
| NFR-002 | Isolation | Execute learner Python outside the API process with CPU, memory, time, filesystem, and process limits. |
| NFR-003 | Network controls | Block unrestricted outbound network access from student-code execution. |
| NFR-004 | Correctness | Use real simulator output; validate known circuits and mathematical conventions. |
| NFR-005 | Reliability | Handle API, AI provider, database, and worker failures without corrupting saved resources. |
| NFR-006 | Performance | Keep ordinary navigation responsive; run longer jobs asynchronously or through a status-based workflow. |
| NFR-007 | Scalability | Use bounded concurrency and resource limits for simulation and code execution. |
| NFR-008 | Maintainability | Use modular code, typed contracts, clear error models, and automated tests. |
| NFR-009 | Extensibility | Allow future simulator adapters and curriculum expansion without implementing them in V1. |
| NFR-010 | Usability | Provide clear feedback, beginner-friendly explanations, and accessible controls. |
| NFR-011 | Compatibility | Support current mainstream browsers and responsive layouts. |
| NFR-012 | Observability | Record operational metrics and safe logs without exposing secrets or unnecessary personal data. |
| NFR-013 | Configuration | Load environment-specific configuration and secrets outside source control. |
| NFR-014 | Testability | Provide unit, integration, security, and end-to-end tests for critical workflows. |

---

## 8. Security Requirements

- All protected endpoints shall validate authenticated identity.
- All user-owned reads and mutations shall verify ownership in backend logic or database policy.
- Student code execution shall use an isolated worker/container with resource quotas and a restricted filesystem.
- Student execution shall not inherit API credentials, environment secrets, database credentials, or cloud metadata access.
- Network egress from the execution sandbox shall be disabled by default.
- Execution input shall be validated and bounded before dispatch.
- AI provider keys and database credentials shall be server-side secrets.
- Errors shown to users shall not disclose internal stack traces, environment variables, or infrastructure details.
- Rate limits shall protect authentication, AI usage, and expensive simulation/execution endpoints.
- Production traffic shall use TLS/HTTPS.

---

## 9. Quantum Correctness and Supported Limits

- The V1 simulator backend is Qiskit Aer only.
- The initial gate set is X, Y, Z, H, S, T, RX, RY, RZ, CNOT, CZ, SWAP, Toffoli, and measurement.
- Exact support for gate inverses, controlled rotations, barriers, reset, custom gates, and noise models is not assumed unless explicitly specified in the architecture and tested.
- Statevector simulation is subject to qubit and memory limits; shot-based execution is subject to shot and runtime limits.
- Bloch sphere display is valid only for supported single-qubit pure-state representations; other states require a suitable representation.
- Shot-based counts are statistical samples and may differ from theoretical probabilities.
- QFT and Shor are educational/guided demonstrations in V1 unless a specific small executable implementation is separately approved.
- Code-to-circuit conversion supports only a documented subset of Qiskit patterns; arbitrary Python introspection is not required.

---

## 10. Error Handling Requirements

| Failure class | Required behaviour |
|---|---|
| Invalid circuit | Return field/operation-level validation findings; do not dispatch invalid jobs. |
| Unsupported code | Identify unsupported constructs and explain the supported subset; do not silently omit operations. |
| Worker timeout/resource limit | Terminate the job safely and return a clear status and reason. |
| Simulator failure | Return structured error information without presenting partial/fabricated results as complete. |
| AI provider unavailable | Show a recoverable message; preserve the user's circuit/code and allow retry. |
| Database/network failure | Avoid false success messages; preserve client edits where possible and communicate save status. |
| Unauthorized resource access | Reject the request without revealing another user's private data. |

---

## 11. Verification and Acceptance

| Test area | Minimum verification evidence |
|---|---|
| Authentication | Register/login/logout and protected endpoint tests. |
| Authorization | Cross-user read/update/delete attempts are rejected. |
| Learning progress | Lesson completion persists; course completion and counts match required lesson rules. |
| Circuit Studio | Known gate placements serialize/deserialize without semantic changes; validation catches invalid references/parameters. |
| Code Lab | Supported example code runs in isolated worker; unsupported code is reported; timeout and resource controls tested. |
| Simulation | Known-answer tests for single-qubit gates, Bell state, and measurement distributions. |
| Visualization | Rendered values are derived from simulator output and match expected state/probability data. |
| AI | Context payload includes lesson/circuit/run facts; model cannot claim absent run results. |
| Prediction | Theoretical comparison is correct and finite-shot variation is handled. |
| My Workspace | User can save, reopen, rename, and delete own work; completion counts persist. |
| Release | Critical end-to-end workflows pass on a clean deployment-like environment. |

---

## 12. Requirements Traceability to Product Objectives

| Product objective | Related requirement groups |
|---|---|
| Structured quantum education | SYS-FR-020 to SYS-FR-029 |
| Visual circuit design | SYS-FR-030 to SYS-FR-038 |
| Python quantum programming | SYS-FR-040 to SYS-FR-047 |
| Real-time simulator execution | SYS-FR-050 to SYS-FR-056 |
| Quantum visualization | SYS-FR-060 to SYS-FR-065 |
| AI tutoring and explanations | SYS-FR-070 to SYS-FR-082 |
| AI debugging | SYS-FR-083 to SYS-FR-087 |
| Prediction and feedback | SYS-FR-090 to SYS-FR-095 |
| Saved user work and basic progress | SYS-FR-110 to SYS-FR-116 |

---

## 13. V1 Exclusions

- Quizzes, MCQs, flashcards, assessments, graded challenges, and automated grading.
- Instructor accounts, dashboards, assignments, and classroom administration.
- Performance analytics, topic mastery scores, leaderboards, and advanced learning analytics.
- Collaborative editing, shared workspaces, and social features.
- PennyLane, Cirq, qBraid, multi-backend comparisons, and physical quantum hardware.
- Advanced adaptive learning paths and advanced automated circuit optimization.
- Native mobile applications.

---

## 14. Open Decisions for Architecture and Design

- Database platform and authentication strategy resolved: PostgreSQL on Neon + FastAPI JWT auth (ADR-002 Accepted 27 Nov 2026). Avoid competing identity systems.
- Canonical circuit IR schema, validation rules, and versioning.
- Exact supported Qiskit code-to-IR subset.
- Worker orchestration and sandbox/container technology.
- Quotas for qubits, shots, execution time, memory, and concurrent jobs.
- Gemini model selection and fallback behaviour based on current provider availability.
- Data retention, export, and account deletion policies.
- Exact curriculum inventory and required-lesson rules for each course.

---

## 15. Change Management

Any change to these requirements must be reviewed for scope, architecture, security, data, and testing impact. The project owner must approve material changes. The implementation agent must not infer approval from silence or convenience.

This SRS is a draft until reviewed and approved by the project owner.
