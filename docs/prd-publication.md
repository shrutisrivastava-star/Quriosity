# Quriosity — Product Requirements Document

**Document:** `prd-publication.md`  
**Product:** Quriosity  
**Tagline:** Explore. Experiment. Understand.  
**Version:** 1.0  
**Status:** Draft for stakeholder review  
**Date:** 13 November 2026  
**Audience:** SIH evaluators, project stakeholders, product owner, academic reviewers, implementation team

---

## Document purpose

This document presents Quriosity's product vision, problem context, target users, objectives, major capabilities, expected outcomes, and roadmap in a stakeholder-facing format. It explains what the product is intended to deliver and how the proposed solution responds to the supplied Smart India Hackathon (SIH) problem statement.

The implementation scope for the first release is defined more narrowly in `prd-agentic.md` and `srs.md`. This publication PRD includes the longer-term product direction as well as V1. It must not be interpreted as authorization to implement every roadmap capability in V1.

## 1. Executive summary

Quriosity is an AI-powered interactive quantum computing learning and experimentation platform. It brings structured learning, visual circuit construction, Python-based quantum programming, real quantum-circuit simulation, state visualization, and context-aware AI guidance into one coherent web experience.

The product is designed around an active learning cycle:

**Learn → Build → Predict → Execute → Visualize → Understand → Save**

Learners can begin with foundational quantum concepts, build circuits visually or with supported Qiskit code, predict what a circuit will produce, run it on a simulator, inspect the actual output, and ask an AI mentor to explain the result or help diagnose a problem.

Quriosity's central design principle is that quantum computing must be experienced, not only described. Simulation results, circuit validation, state calculations, and probability calculations must be produced by deterministic quantum software. AI provides explanations and learning support; it is not a substitute for real computation.

V1 prioritizes a reliable individual learner experience. It includes the learning academy, quantum circuit studio, code lab, Qiskit Aer simulation, visualizations, AI tutor/explainer/debugger, prediction workflow, and a focused My Workspace. Instructor tools, graded assessments, multi-backend operation, collaboration, and hardware access remain future roadmap items.

## 2. Problem statement

Quantum computing is an emerging area with potential applications across scientific research, optimization, materials science, chemistry, cryptography, and other technical domains. However, learning quantum computing is difficult for students and new practitioners because its core ideas differ from classical computing and are often introduced through abstract mathematics.

Concepts such as qubits, superposition, measurement, entanglement, quantum gates, and quantum algorithms can be challenging to understand from static text or equations alone. Learners need opportunities to manipulate circuits, observe state changes, execute algorithms, and connect mathematical explanations to concrete outputs.

Practical access is also a barrier. Learners may not have convenient access to quantum hardware, and learning resources are often spread across separate tutorials, notebooks, SDK documentation, simulators, and visualization tools. This fragmented experience makes it harder to move from conceptual understanding to practical experimentation.

The supplied SIH problem statement therefore calls for an integrated learning platform that combines theoretical learning, circuit design, simulation, visualization, and AI-supported guidance.

## 3. Proposed solution

Quriosity will provide a responsive web platform in which learners can move between a structured curriculum and an interactive quantum laboratory without leaving the learning environment.

The solution combines the following capabilities:

1. **Learning Academy:** Organized courses and lessons covering beginner, intermediate, and advanced quantum computing topics, supported by mathematical notation, worked examples, and interactive demonstrations.
2. **Quantum Circuit Studio:** A graphical circuit editor with qubit/classical-bit management, a gate library, validation, and save/load functionality.
3. **Quantum Code Lab:** A Python editor for supported Qiskit workflows, with real execution through an isolated worker and circuit visualization for a documented subset of code.
4. **Quantum Simulation Engine:** Real execution using Qiskit Aer for statevector and shot-based simulation within defined resource limits.
5. **Quantum Visualization Lab:** Visual representations of supported states, amplitudes, measurement distributions, and gate-by-gate transformations.
6. **AI Quantum Mentor:** Context-aware explanations and guidance grounded in course content, circuit data, validation results, and actual simulation outputs.
7. **Circuit Explainer and Debugger:** Dedicated workflows for explaining circuits and diagnosing errors, with deterministic validation preceding AI interpretation.
8. **Predict Before You Execute:** A learning workflow that asks learners to predict circuit behavior and then compares their prediction with theoretical and simulated outcomes.
9. **My Workspace:** A personal area for saved circuits and code experiments, plus simple lesson and course completion totals.

The platform will initially expose Qiskit Aer as its supported simulator backend. The architecture should allow future backend adapters, but V1 will not advertise simulator integrations that have not been implemented and tested.

## 4. Product vision and principles

### 4.1 Vision

Make quantum computing more approachable by giving learners one place to understand concepts, experiment with circuits, observe real simulation behavior, and receive explanations that connect theory to practice.

### 4.2 Product principles

- **Learning through experimentation:** Concepts should connect to interactive examples and observable circuit behavior.
- **Correctness before convenience:** Computation and validation must be deterministic and testable; AI must not fabricate quantum results.
- **One continuous learning journey:** Lessons, circuit building, prediction, simulation, visualization, and explanation should share context.
- **Beginner accessibility with technical depth:** The interface should introduce concepts clearly without hiding important mathematical detail.
- **Honest capability boundaries:** Unsupported gates, code constructs, state representations, simulator features, and backends must be identified clearly.
- **Safe execution:** Learner code must run outside the web API process in a restricted execution environment.
- **Focused V1:** Build a strong individual learning and experimentation workflow before adding instructors, grading, social collaboration, or multiple backends.

## 5. Goals and objectives

### 5.1 Product goals

- Provide a unified web experience for learning and experimenting with quantum computing.
- Reduce the gap between theoretical instruction and hands-on quantum circuit practice.
- Let learners construct and execute supported quantum circuits without requiring access to physical quantum hardware.
- Make quantum states and measurement outcomes easier to inspect and understand.
- Provide AI support that uses the learner's actual lesson, circuit, and execution context.
- Allow learners to preserve their work and resume learning across sessions.

### 5.2 SIH objective alignment

| Supplied SIH objective | Quriosity response | V1 treatment |
|---|---|---|
| Develop a web-based quantum learning platform | Responsive public learning site and authenticated learner experience | Included |
| Provide graphical circuit design | Drag-and-drop Quantum Circuit Studio | Included |
| Provide code-based circuit design | Python/Qiskit Code Lab and supported code-to-circuit conversion | Included with documented subset |
| Execute circuits on simulators | Qiskit Aer simulation for statevector and shot-based modes | Included; one backend in V1 |
| Visualize states and outcomes | Statevector/amplitude, Bloch sphere for supported states, probability and measurement views | Included within supported capabilities |
| AI explanations and guidance | AI Mentor, Circuit Explainer, and Debugger | Included with deterministic grounding |
| AI-generated code and debugging assistance | Supported Qiskit code help and correction suggestions | Included with explicit user approval for edits |
| Personalized learning paths | Future adaptive recommendations based on learning needs | Deferred beyond V1; V1 has structured curriculum and contextual suggestions only |
| Assessments, coding challenges, and progress | Basic lesson completion and course completion totals | Basic completion only in V1; assessments and grading deferred |
| Instructor dashboards | Instructor/classroom functionality | Deferred beyond V1 |
| Multiple SDKs and backends | Extensible adapter design | Qiskit Aer only in V1; other SDKs/backends deferred |

### 5.3 Expected outcomes

By the end of V1, a learner should be able to:

- Access introductory and advanced quantum computing learning material.
- Understand selected concepts through interactive demonstrations.
- Build a supported circuit visually or start from supported Qiskit code.
- Validate, save, reopen, and modify a circuit or code experiment.
- Execute a supported circuit on Qiskit Aer and inspect actual results.
- View appropriate state and measurement visualizations.
- Submit a prediction and compare it with theoretical and finite-shot simulation outcomes.
- Ask for an explanation of a gate, circuit, output, or supported code sample.
- Receive deterministic validation findings and AI-assisted debugging suggestions.
- Resume saved work and see lesson/course completion totals in My Workspace.

These outcomes describe product capabilities, not claims that the platform has already been implemented or evaluated.

## 6. Target users and access model

### 6.1 Primary users

**Students and self-directed learners** who are studying computer science, physics, mathematics, engineering, or related subjects and want an approachable route into quantum computing.

### 6.2 Secondary users

**Researchers and technical professionals** who want a lightweight environment for exploring supported circuits and learning-oriented examples. Research-specific workflows are not a V1 focus.

**Instructors and academic mentors** may review the public learning material, but instructor accounts, course management, classroom monitoring, and instructor dashboards are not included in V1.

### 6.3 Access model

| Visitor type | V1 access |
|---|---|
| Public visitor | Landing page, public course catalogue, public lessons, and designated introductory demonstrations |
| Registered learner | Public content plus persistent lesson completion, saved circuits/code experiments, My Workspace, and persistent AI conversation history |
| Instructor | No dedicated instructor role or instructor console in V1 |

Authentication is required when a visitor attempts to save personal work or persist account-specific activity. The final identity provider is an architecture decision and must be recorded before implementation is locked.

## 7. Product scope

### 7.1 V1 scope

#### A. Platform foundation

- Public landing page and responsive application shell.
- Learner registration, login, logout, and session handling.
- Public access to designated learning content.
- Authenticated persistence for learner-owned work and completion state.
- Server-side resource ownership checks.

#### B. Quantum Learning Academy

- Course, section/chapter, and lesson hierarchy.
- Beginner, intermediate, and advanced content.
- Lesson viewer with mathematical notation rendering.
- Worked examples and selected interactive concept demonstrations.
- Explicit lesson completion state for authenticated learners.
- Course completion derived from completion of all required lessons.
- Public learning access; sign-in required to persist progress.

#### C. Quantum Circuit Studio

- Qubit and classical-bit creation.
- Drag-and-drop gate placement and configuration.
- Supported initial gates: Pauli X, Y, Z; H; S and T; RX, RY, RZ; CNOT, CZ, SWAP; Toffoli; measurement.
- Structural and parameter validation.
- Undo, redo, clear, reset, save, load, rename, edit, and delete.
- Versioned, framework-independent circuit representation.
- Circuit-to-Python/Qiskit generation for supported operations.

#### D. Quantum Code Lab

- Python editor with syntax highlighting.
- Supported Qiskit subset and runnable examples.
- Isolated code execution with resource restrictions.
- Structured output and execution errors.
- Save, reopen, update, rename, and delete code experiments.
- Code-to-circuit conversion only for documented supported constructs.

#### E. Quantum Simulation Engine

- Qiskit Aer as the only exposed V1 simulator.
- Statevector simulation within resource limits.
- Shot-based simulation with measurement counts and probabilities.
- Configurable shots within server-defined safe bounds.
- Asynchronous job status, metadata, and structured errors.
- No fabricated or mocked simulation output in production workflows.

#### F. Quantum Visualization Lab

- Measurement histograms and probability distributions.
- Statevector amplitude inspection.
- Complex amplitude display using supported real/imaginary or magnitude/phase representations.
- Bloch sphere for supported single-qubit pure states.
- Appropriate representation for mixed or multi-qubit states that cannot be represented as a single Bloch-sphere point.
- Stepwise state inspection for supported circuit types.

#### G. AI Quantum Intelligence

- Context-aware AI Mentor.
- Lesson-aware concept and mathematical explanations.
- Circuit and execution-aware explanations.
- Dedicated Quantum Circuit Explainer.
- Dedicated Circuit Debugger with deterministic validator findings.
- Supported Qiskit code generation, explanation, and assistance.
- Correction preview and explicit learner approval before changing work.
- Persistent conversation history for authenticated users.
- Curated learning references or retrieval grounding for technical answers.

#### H. Predict Before You Execute

- Prediction interface before execution for supported exercises/circuits.
- Learner prediction of supported output states and measurement probabilities.
- Comparison with theoretical results and actual shot-based simulator output.
- Clear explanation of finite-shot sampling variation.
- AI feedback grounded in the actual comparison.
- Prediction attempts may be retained with saved experiment history; this is not a graded assessment system.

#### I. My Workspace

- Personal lists of saved circuits and code experiments.
- Open, rename, edit/update, and delete saved items.
- Recently opened items where feasible.
- Completed lessons / total lessons.
- Completed courses / total courses.
- Course completion derived from the published curriculum's required lessons.

My Workspace is not a dashboard. It will not contain performance analytics, topic mastery charts, leaderboards, grades, quizzes, or instructor controls.

### 7.2 Explicit V1 exclusions

The following capabilities are intentionally excluded from V1:

- Quizzes, MCQs, flashcards, graded assessments, and assessment scoring.
- Graded coding challenges or challenge leaderboards.
- Instructor dashboards, classroom management, student monitoring, and assignment management.
- Performance analytics and topic-mastery dashboards.
- Adaptive AI learning paths and automated mastery-based curriculum changes.
- PennyLane, Cirq, qBraid, and other additional SDK/backend integrations.
- Multi-backend comparison and real quantum hardware execution.
- Real-time collaborative editing, shared workspaces, and social feeds.
- Researcher-specific project management features.
- Advanced circuit optimization beyond explainable, bounded suggestions that can be validated.

### 7.3 Future roadmap (post-V1)

Potential future capabilities, subject to validation and prioritization:

1. Quizzes, flashcards, graded exercises, coding challenges, and assessment tools.
2. Instructor dashboards, classroom cohorts, assignments, and learning management workflows.
3. Learning analytics and topic-level mastery insights.
4. Additional SDKs and simulators such as PennyLane and Cirq, subject to compatibility testing.
5. Multi-backend comparison and advanced simulator configuration.
6. Adaptive learning paths and AI-generated practice activities.
7. Collaborative circuit sessions and shared workspaces.
8. Researcher workspace and experiment organization.
9. Real quantum hardware access through verified providers, quotas, and compatible execution pathways.
10. More advanced algorithm playgrounds and circuit optimization tools.

This roadmap is indicative; it is not a commitment to a date or delivery order.

## 8. Initial curriculum outline

The curriculum will cover all three levels in V1. The extent of interactive execution will be smaller than the breadth of lesson coverage, so that algorithm demonstrations remain correct and testable.

| Level | Topics |
|---|---|
| Beginner | Classical vs quantum computing; qubits; Dirac notation; superposition; measurement; quantum gates; Bloch sphere |
| Intermediate | Entanglement; tensor products; circuits; Deutsch-Jozsa; quantum teleportation; Grover's algorithm |
| Advanced | Quantum Fourier Transform (QFT); Shor's algorithm; variational quantum algorithms |

### 8.1 Interactive demonstration priority

Initial interactive execution examples will focus on fundamental gates, Bell states, Deutsch-Jozsa, teleportation, and small Grover circuits.

QFT and Shor will initially be taught through guided or illustrative demonstrations. Full interactive implementations may be added later after correctness, resource needs, and learner value are evaluated.

## 9. Core learner journey

1. **Discover:** The learner arrives at the public Quriosity landing page and understands the platform's purpose.
2. **Learn:** The learner opens a course and studies a lesson with worked examples and mathematical notation.
3. **Explore:** The learner interacts with a concept demonstration or opens Circuit Studio.
4. **Build:** The learner constructs a circuit visually or writes supported Qiskit code.
5. **Validate:** Deterministic validation reports structural or parameter problems.
6. **Predict:** The learner records an expected state or probability distribution for a supported exercise.
7. **Execute:** The platform runs the circuit on Qiskit Aer through the isolated execution path.
8. **Visualize:** The learner inspects state and measurement output using visualizations suitable for the result type.
9. **Understand:** The learner asks the AI Mentor, Explainer, or Debugger to interpret grounded context.
10. **Save and resume:** The authenticated learner stores the circuit or code experiment and returns to it later through My Workspace.

## 10. Expected deliverables

| # | Deliverable | Expected result | V1 scope |
|---:|---|---|---|
| 1 | Quriosity responsive web platform | Public learning entry point and authenticated learner experience | Included |
| 2 | Learning Academy | Structured beginner-to-advanced lessons with notation and demonstrations | Included |
| 3 | Curriculum content package | Course, section, lesson structure and stable content identifiers | Included |
| 4 | Quantum Circuit Studio | Visual editor, supported gate library, validation, and saved circuits | Included |
| 5 | Quantum Code Lab | Python/Qiskit editor, supported examples, isolated execution, and saved experiments | Included |
| 6 | Quantum simulation engine | Qiskit Aer statevector and shot-based execution | Included |
| 7 | Quantum Visualization Lab | Supported state, probability, histogram, and stepwise views | Included |
| 8 | AI Quantum Mentor | Context-aware tutoring and conversation history | Included |
| 9 | Circuit Explainer and Debugger | Circuit explanation, deterministic validation, and approval-based corrections | Included |
| 10 | Predict Before You Execute | Learner prediction and theoretical/simulated comparison | Included |
| 11 | My Workspace | Saved work management and lesson/course completion totals | Included |
| 12 | Technical documentation and test suite | Setup, architecture, requirements, decisions, phase evidence, and automated tests | Included |
| 13 | Instructor and assessment suite | Instructor console, quizzes, grading, and learner analytics | Future roadmap |
| 14 | Additional SDK and hardware integrations | Additional providers and hardware access | Future roadmap |

## 11. Quality and success criteria

V1 is successful when its critical learning loop can be demonstrated end to end and the underlying computation is trustworthy.

### 11.1 Functional success criteria

- Public users can browse the published curriculum and designated demonstrations.
- An authenticated learner can complete a lesson and see persisted completion in My Workspace.
- A learner can create, validate, save, reopen, and modify a supported circuit.
- A learner can run a supported circuit on Qiskit Aer and inspect actual simulator output.
- Supported Code Lab programs execute in the isolated worker and return structured output/errors.
- Visualizations agree with known-answer test circuits and actual execution data.
- Prediction comparisons distinguish theoretical probabilities from finite-shot observed counts.
- AI explanations receive the relevant lesson/circuit/validator/run context and do not invent execution output.
- A suggested circuit/code fix is previewed and requires explicit learner approval.
- Saved work is private to its owner and cannot be read or modified by another account.

### 11.2 Quality requirements

- Critical domain rules have automated tests.
- The supported quantum gate set and code conversion subset are documented.
- Execution workers enforce bounded resources and network restrictions.
- API and worker failures return actionable errors without corrupting saved data.
- The interface is responsive and has accessible keyboard/focus states.
- V1 limitations and unsupported capabilities are documented in the product and demo.

No numeric availability, latency, user adoption, or learning-gain claim is asserted in this PRD. Such targets require baseline testing and an agreed evaluation method.

## 12. Technical direction (provisional)

The proposed implementation direction is:

| Area | Direction | Status |
|---|---|---|
| Frontend | React + TypeScript + Tailwind CSS | Accepted (ADR-006) |
| Backend | Python + FastAPI modular monolith | Accepted (ADR-001) |
| Database | PostgreSQL hosted on Neon | Accepted (ADR-002) |
| Managed database/auth | Neon PostgreSQL with pooled/direct connections; FastAPI-managed JWT auth | Accepted (ADR-002) |
| Quantum SDK | Qiskit | Recommended |
| Simulator | Qiskit Aer | V1 target |
| Circuit interchange | Versioned framework-independent circuit IR | Required design decision before editor/simulator integration (ADR-004) |
| AI | Gemini through a server-side provider adapter | Provisional; validate model quality, cost, latency, and limits (ADR-005) |
| Code editor | Monaco Editor | Recommended; verify bundle and performance impact |
| Visualization | Plotly and/or Three.js where justified | Choose per visualization; avoid unnecessary 3D |
| Math rendering | KaTeX | Accepted (ADR-009) |
| Execution | Separate isolated worker process/container | Required security boundary (ADR-001, ADR-003) |
| Deployment | Dockerized API/worker and secure web hosting | Host/provider open (ADR-007) |

The recommended deployment shape is a modular monolith plus an isolated execution worker, not a fleet of microservices. Logical application modules should have clear responsibilities even when deployed together.

## 13. Constraints, assumptions, and dependencies

### 13.1 Constraints

- V1 exposes Qiskit Aer only.
- Only documented Qiskit constructs are converted to the canonical circuit representation.
- Arbitrary learner Python must never run inside the FastAPI process.
- AI keys and database service credentials remain server-side.
- Simulation and visualization must disclose capability limitations.
- Authenticated user data must be protected by server-side ownership checks.
- V1 excludes grading and instructor management.

### 13.2 Assumptions to validate

- Suitable deployment infrastructure can run a restricted worker with resource and network controls.
- The selected database/auth provider supports the required ownership and persistence model.
- Gemini or another approved AI provider meets cost, latency, reliability, and quantum-domain quality needs.
- The initial circuit IR can represent the selected V1 gate set and measurement semantics without framework-specific leakage.
- Curated lesson material can be maintained as version-controlled content with stable identifiers.

### 13.3 External dependencies

- Qiskit and Qiskit Aer versions compatible with the implementation environment.
- AI provider account, API access, quota, and secret management.
- Database/authentication provider and deployment environment.
- Isolated worker runtime and queue/job coordination mechanism.
- Curated and reviewed learning content.

## 14. Risks and mitigations

| Risk | Potential impact | Mitigation |
|---|---|---|
| Incorrect quantum state representation | Learner misunderstanding and loss of trust | Known-answer tests; restrict Bloch sphere to appropriate states; document conventions |
| Unsafe learner code execution | Infrastructure or data compromise | Isolated worker, restricted filesystem, blocked network, quotas, timeouts, and security tests |
| AI hallucination about a circuit or run | Incorrect technical instruction | Provide canonical circuit/actual result context; validator-first debugging; clearly expose uncertainty |
| Scope expansion | Delayed or incomplete V1 | Enforce V1 exclusions and phase-by-phase gates |
| Code-to-circuit overclaim | Failed or misleading conversion | Support documented subset; reject unsupported Python explicitly |
| Backend capability mismatch | Misleading UI or invalid result view | Normalize results with capability metadata; hide unsupported views |
| External provider outage or quota | Interrupted AI or simulation workflows | Graceful failures, bounded retries, clear user feedback, and provider abstraction where useful |
| Inaccurate course completion totals | Lost confidence in progress | Stable lesson IDs, required-lesson flags, and tested completion derivation |

## 15. Governance and change control

The publication PRD communicates the product's intended direction. `prd-agentic.md` and `srs.md` define what V1 must implement. `architecture-implementation-plan.md` and the architecture decision log define how the system is expected to be built.

Any change that affects V1 scope, user-visible behavior, security boundaries, data ownership, supported quantum operations, or architectural deployment boundaries must be documented with:

- the problem or reason for the change;
- alternatives considered;
- impact on requirements, tests, data, and users;
- risks and migration considerations;
- explicit project-owner approval where the change affects approved scope or architecture.

If documents conflict, the implementation agent must stop and report the conflict rather than silently inventing a resolution.

## 16. Related documentation

- `prd-agentic.md` — implementation-facing V1 requirements.
- `srs.md` — formal functional and non-functional system requirements.
- `architecture-implementation-plan.md` — technical architecture, APIs, data, execution, and phase plan.
- `design.md` — visual design system, page layouts, and frontend architecture.
- `start.md` — Antigravity project entry point and operating rules.
- `phase-tracker.md` — phase status and acceptance evidence.
- `decisions/architecture-decisions.md` — architecture decision records.

---

**Approval status:** Draft for stakeholder review.  
**V1 scope authority:** `prd-agentic.md` and `srs.md`, subject to project-owner approval.
