# Quriosity — Architecture Decision Records

**Document:** `decisions/architecture-decisions.md`  
**Product:** Quriosity  
**Version:** 1.0  
**Status:** Initial decision register; proposed items require owner approval  
**Date:** 13 November 2026

---

## 1. Purpose

This document records significant architecture and technology decisions for Quriosity. Each Architecture Decision Record (ADR) captures the context, decision or recommendation, alternatives considered, consequences, validation requirements, and status.

An ADR prevents the implementation agent from silently turning a provisional recommendation into a permanent project commitment. A proposed decision is not considered approved until its status is changed and the project owner has accepted it.

## 2. Status definitions

| Status | Meaning |
|---|---|
| Proposed | Recommended direction; owner approval or validation still required |
| Accepted | Approved and adopted as the project baseline |
| Rejected | Considered and explicitly not selected |
| Superseded | Replaced by a later ADR; preserve the historical record |
| Open | No decision yet; options and evaluation criteria are recorded |

## 3. Decision summary

| ADR | Topic | Current status | Current direction |
|---|---|---|---|
| ADR-001 | Application architecture and deployment boundaries | Proposed | Modular monolith plus a separate isolated execution worker |
| ADR-002 | Database platform and authentication strategy | Open | PostgreSQL; evaluate Supabase; choose one identity system |
| ADR-003 | Execution worker and job coordination | Proposed | Separate restricted worker; choose queue based on deployment and operational needs |
| ADR-004 | Canonical circuit representation | Open | Versioned framework-independent IR shared across editor, code conversion, simulator and AI |
| ADR-005 | AI provider and model | Provisional | Gemini through a server-side adapter; validate quality, latency, cost and limits |
| ADR-006 | Frontend stack and state boundaries | Proposed | React + TypeScript + Tailwind; feature-oriented frontend modules |
| ADR-007 | Hosting and secrets management | Open | Dockerized API/worker and secure frontend hosting; provider must support worker restrictions |
| ADR-008 | Execution quotas, timeouts and retention | Open | Set measured limits and explicit retention policy before public code execution |
| ADR-009 | Curriculum content format and math rendering | Open | Stable content IDs, version-controlled lessons, choose one math renderer |

---

## ADR-001 — Modular monolith with isolated execution worker

**Status:** Proposed  
**Date:** 13 November 2026  
**Decision owners:** Project owner and technical reviewer  
**Related documents:** `architecture-implementation-plan.md`, `srs.md`, `prd-agentic.md`

### Context

Quriosity V1 contains several logical domains: identity, learning, saved work, circuit modeling, quantum simulation, code execution, AI orchestration, and conversations. These domains need clear responsibilities, but the first release does not yet have evidence that they need separate network services.

Learner code and quantum simulation jobs also need a stronger isolation boundary than an ordinary API handler. Executing untrusted learner code inside the FastAPI process would expose application credentials, data, and availability to unnecessary risk.

### Decision / recommendation

Use a **modular monolith** for the application backend, with logical modules separated through packages and explicit interfaces. Deploy a **separate restricted worker process/container** for simulation and permitted learner-code jobs.

Initial operational units:

- React/TypeScript frontend;
- one FastAPI application;
- one isolated worker runtime;
- PostgreSQL database;
- external AI provider accessed only by the backend.

Logical modules are not automatically separate deployables. Do not create a microservice for each feature area in V1.

### Alternatives considered

1. **Microservices for every domain:** Clear deployment isolation, but adds service discovery, network contracts, operations, deployment and debugging overhead before scale or team boundaries justify it.
2. **Single process including learner execution:** Simple deployment, but unacceptable security and reliability risk.
3. **Modular monolith plus restricted worker:** Keeps most application behavior simple while separating the highest-risk execution workload.

### Consequences

**Positive:** Simpler development and deployment; clear internal ownership; explicit worker security boundary; fewer distributed failure modes.

**Trade-offs:** The API and logical modules must maintain disciplined internal interfaces. Worker communication, job state, and recovery still need design and tests.

### Validation required

- Confirm selected host can run a worker separately from the public API.
- Demonstrate worker resource limits and blocked outbound network access.
- Demonstrate API remains responsive when a worker job runs or fails.

### Approval

Project owner approval required before treating this as the frozen deployment baseline.

---

## ADR-002 — PostgreSQL platform and authentication strategy

**Status:** Open  
**Date:** 13 November 2026  
**Decision owners:** Project owner  
**Related documents:** `srs.md`, `architecture-implementation-plan.md`

### Context

Quriosity requires persistent users, lesson completion, saved circuits, saved code experiments, execution metadata, and AI conversations. The architecture plan recommends PostgreSQL and identifies Supabase as a possible managed PostgreSQL and authentication platform.

A key constraint is avoiding two competing authentication systems. If Supabase Auth is selected, the application should verify its tokens and map the provider identity to the application user. It should not also create an unrelated custom password/session system without a documented need.

### Options

| Option | Advantages | Trade-offs / checks |
|---|---|---|
| Supabase Postgres + Supabase Auth | Managed database and identity in one provider; integrated tooling | Confirm authorization model, server-side token verification, deployment region, cost/limits, backups, and worker connectivity |
| Managed PostgreSQL + separate managed identity provider | More flexibility in selecting identity and data services | More configuration and integration work; need clear identity mapping |
| Self-managed PostgreSQL + custom authentication | Full control | Higher operational and security burden; password, session, recovery, and abuse handling must be built correctly |

### Current direction

PostgreSQL remains the recommended system of record. Supabase is a candidate, not a finalized choice. Select one identity strategy and one authoritative application user mapping before implementing protected features.

### Decision criteria

- secure token validation from FastAPI;
- row/resource ownership enforcement;
- migration and backup capability;
- cost at expected prototype and demo scale;
- connection management for API and worker;
- environment/secrets management;
- local development and testability;
- account deletion and data export requirements.

### Consequences / unresolved items

Implementation of auth-dependent persistence should not proceed with competing providers or duplicated identity models. Record the chosen auth provider, token verification flow, ownership strategy, database hosting, backup behavior, and local-development setup once selected.

### Approval

Open — project owner decision required.

---

## ADR-003 — Quantum execution worker and job coordination

**Status:** Proposed  
**Date:** 13 November 2026  
**Decision owners:** Project owner and technical reviewer  
**Related documents:** `srs.md`, `architecture-implementation-plan.md`, `phase-tracker.md`

### Context

Simulation and Code Lab execution may be CPU/memory-intensive and may execute learner-supplied code. Long-running work must not block ordinary API requests. Jobs need queued/running/succeeded/failed states, timeouts, structured results, and ownership checks.

### Decision / recommendation

Run execution in a separate worker process/container. The public API should validate and authorize a request, create a job record, enqueue or persist the job, and expose a status/result endpoint. The worker receives a minimal validated payload, executes within strict limits, and returns a normalized result.

The worker must have:

- CPU, memory, wall-clock, process-count, and output limits;
- restricted filesystem access and a disposable working directory;
- blocked unrestricted outbound network access;
- no database service-role or AI-provider secrets unless a specific reviewed need exists;
- narrowly scoped job credentials/identifiers;
- bounded per-user concurrency and job quotas;
- controlled result serialization and cleanup.

### Queue options

| Option | When suitable | Considerations |
|---|---|---|
| Database-backed job table / polling | Small prototype, low throughput, simple deployment | Must handle locking/claiming, retries, duplicate execution, and stale jobs carefully |
| Lightweight broker/queue | More concurrency or worker coordination needs | Adds infrastructure and monitoring; choose only if deployment supports it reliably |
| In-process background task | Not recommended for learner execution | Weak isolation, process lifecycle coupling, and poor control for untrusted code |

### Current direction

Separate worker is a required architectural boundary. The concrete queue technology is open until hosting and workload assumptions are tested. A database-backed queue may be sufficient for an initial small deployment, but it must be implemented with safe claiming and recovery semantics.

### Validation required

- Worker escape/resource/network tests.
- Worker crash and stale-job recovery tests.
- Duplicate-submission/idempotency tests.
- Per-user quota and authorization tests.
- Confirm no learner code reaches API process execution primitives.

### Approval

Worker boundary is a proposed baseline; queue mechanism requires a recorded implementation choice before Phase 3.

---

## ADR-004 — Canonical, versioned circuit intermediate representation

**Status:** Open  
**Date:** 13 November 2026  
**Decision owners:** Project owner and technical reviewer  
**Related documents:** `architecture-implementation-plan.md`, `prd-agentic.md`, `srs.md`

### Context

Learners can enter circuits through the visual editor or supported Qiskit code. The same circuit must be validated, translated to Qiskit Aer, visualized, explained by AI, and saved. Allowing each feature to define its own circuit format would create mismatched behavior and make future SDK support difficult.

### Decision / recommendation

Adopt one **framework-independent, versioned JSON circuit IR** as the internal domain contract. The visual editor, supported code-to-circuit converter, validator, simulator translator, serializer, visualizer, and AI context builder must use this shared representation or explicit adapters to it.

The IR must define, at minimum:

- schema version;
- circuit ID/title metadata where applicable;
- number/identifiers of qubits and classical bits;
- ordered operations;
- stable gate identifiers;
- operands and control/target ordering;
- parameter representation and angle units;
- measurement mapping from qubits to classical bits;
- optional barrier semantics only if the chosen runtime needs them;
- validation errors and unsupported-operation representation outside the valid circuit payload.

### Unresolved contract decisions

- Whether the representation is row/moment-based or a strictly ordered operation list with optional scheduling metadata.
- Stable wire and operation IDs.
- Operand ordering for multi-qubit gates.
- Rotation parameter units and serialization precision.
- Measurement mapping and support for repeated measurements.
- Whether classical control/conditions are excluded explicitly from V1.
- Schema migration policy and compatibility guarantees for saved circuits.

### Alternatives considered

1. Store raw Qiskit objects/code as the primary circuit representation: easy for one backend, but tightly couples editor/storage/AI to a single SDK.
2. Use separate frontend/backend circuit models: quick at first, but conversion drift and testing complexity increase.
3. Use a shared versioned IR with framework adapters: adds initial schema work but supports a consistent domain contract.

### Consequences

The IR must be designed and frozen before substantial Circuit Studio/Simulator integration. Valid and invalid fixture files must be maintained, and schema changes must be versioned with migrations or explicit incompatibility handling.

### Validation required

- Round-trip serialization fixtures.
- IR-to-Qiskit parity tests for every supported gate.
- Operand-order tests for CNOT, CZ, SWAP, and Toffoli.
- Measurement mapping tests.
- Saved artifact schema-version tests.

### Approval

Open — finalize the schema contract before Phase 2 implementation.

---

## ADR-005 — AI provider integration and model selection

**Status:** Provisional  
**Date:** 13 November 2026  
**Decision owners:** Project owner  
**Related documents:** `prd-agentic.md`, `srs.md`, `architecture-implementation-plan.md`

### Context

The AI Mentor, Circuit Explainer, and Debugger require a model capable of explaining quantum concepts, mathematics, supported Qiskit code, validation findings, and real simulator results. Model availability, pricing, rate limits, and quality may change over time.

### Decision / recommendation

Use Gemini as the initial candidate provider through a backend-only provider adapter. Do not make frontend code call the provider directly. Keep model name, generation settings, timeout, retry policy, and token limits configurable. The internal application interface should avoid making the rest of the system dependent on a single provider's response format.

Gemini is not yet a locked production choice. Select a specific model only after evaluation against a representative Quriosity test set.

### Alternatives considered

- Gemini API through a provider adapter.
- Another hosted model provider through the same adapter contract.
- Local/self-hosted model, if infrastructure and quality justify it.

### Evaluation criteria

- correctness of quantum explanations and equations;
- Qiskit code quality for the documented subset;
- ability to use supplied circuit/run/validator context;
- refusal to invent execution outcomes;
- latency under realistic prompts;
- per-request and projected monthly cost;
- rate limits and availability;
- data handling, retention, and terms;
- structured output reliability.

### Grounding requirements

- Supply relevant curated lesson material for learning questions.
- Supply the canonical circuit, deterministic validation findings, and actual run output for circuit/run questions.
- Do not ask the model to independently certify quantum correctness.
- Do not allow AI to invent a measurement histogram, statevector, or completed simulation.
- Show uncertainty when context is missing.
- Require explicit user approval before applying proposed code/circuit corrections.

### Validation required

Prepare a fixed evaluation set covering beginner explanations, mathematical derivations, gate behavior, Bell states, measurement sampling, supported Qiskit code, invalid circuits, and provider error conditions. Record quality, latency, cost, and failure observations.

### Approval

Provisional — confirm provider/model after evaluation and owner review.

---

## ADR-006 — Frontend framework, feature structure, and state boundaries

**Status:** Proposed  
**Date:** 13 November 2026  
**Decision owners:** Project owner and technical reviewer  
**Related documents:** `design.md`, `architecture-implementation-plan.md`, `start.md`

### Context

Quriosity has several interactive frontend areas: curriculum navigation, circuit editing, Python code editing, simulation jobs, rich visualizations, AI conversations, and My Workspace. The interface must preserve the PELAGIC-inspired cinematic editorial design language while remaining practical for dense technical tools.

### Decision / recommendation

Use React + TypeScript with Tailwind CSS, organized by feature modules and a shared design-system layer. Separate domain state from visual components. Keep the canonical circuit type and API contracts in a shared typed contract/domain package where feasible.

Recommended feature areas:

- `learning`;
- `circuit-studio`;
- `code-lab`;
- `visualization`;
- `ai-mentor`;
- `workspace`;
- shared `app`, `auth`, `api`, `ui`, and `domain` modules.

Use local component state for transient UI state, a small application-level state solution for cross-route/session state when needed, and a query/cache layer for server state. Do not introduce multiple overlapping state libraries without evidence.

### Alternatives considered

- React + TypeScript: broad ecosystem and type-safe component model.
- Vue/Svelte: viable alternatives but would create a different implementation baseline than the current project recommendation.
- A full state-management framework for all state: likely unnecessary for V1; adds complexity for transient editor UI.

### Consequences

The frontend architecture should match `design.md`; it should not copy the visual reference as a generic page template. The visual editor and Code Lab may need specialized components, but navigation, typography, tokens, buttons, dialogs, status feedback, and accessible interaction patterns should be shared.

### Validation required

- Confirm bundle performance with the selected editor/visualization packages.
- Check route-level code splitting for heavy modules such as Monaco and 3D rendering.
- Verify desktop/tablet/mobile design behavior and keyboard access.

### Approval

Proposed — confirm during Phase 0 before scaffolding is treated as final.

---

## ADR-007 — Hosting topology and secret management

**Status:** Open  
**Date:** 13 November 2026  
**Decision owners:** Project owner  
**Related documents:** `architecture-implementation-plan.md`, `srs.md`

### Context

The frontend, API, database, AI provider, and execution worker have different security and scaling needs. The selected hosting platform must support a private worker environment with enforceable outbound network controls and resource limits.

### Decision / recommendation

Prefer a deployment topology with:

- frontend served over HTTPS;
- FastAPI API deployment with private database connectivity;
- execution worker isolated from public inbound traffic;
- managed PostgreSQL or Supabase database with backups;
- provider secrets stored in server-side environment/secret manager;
- internal, authenticated API-to-worker job coordination.

The exact hosting provider is not selected.

### Required provider capabilities

- worker containers/processes with CPU and memory limits;
- outbound network denial or strict egress policy for untrusted jobs;
- private service-to-service communication;
- persistent PostgreSQL connectivity;
- secret management and environment separation;
- logs/metrics without leaking user code or secrets;
- adequate availability and cost for demo workloads.

### Alternatives considered

- One platform for frontend/API/database/worker if all required isolation controls are available.
- Separate frontend and backend hosting with managed PostgreSQL.
- Self-managed cloud VM/container hosting; more control but more operational work.

### Consequences

Do not select a host based only on convenient frontend deployment. Worker isolation is a hard requirement. If a provider cannot restrict learner code network access and resources, it is not acceptable for Code Lab execution.

### Approval

Open — select after deployment capability and cost review.

---

## ADR-008 — Execution quotas, timeouts, and data retention

**Status:** Open  
**Date:** 13 November 2026  
**Decision owners:** Project owner and technical reviewer  
**Related documents:** `srs.md`, `architecture-implementation-plan.md`, `phase-tracker.md`

### Context

Public or authenticated access to quantum simulation and learner-code execution can create resource exhaustion and storage/privacy risks. Limits should be based on expected workloads and measured deployment capacity, not arbitrary assumptions.

### Decision / recommendation

Define server-side limits before public Code Lab execution is enabled. At minimum, define:

- maximum qubit count by simulation mode;
- maximum shots;
- worker CPU/memory/wall time/process limits;
- per-user concurrency and rate limits;
- maximum source and output size;
- maximum queue wait or stale-job expiry;
- result/run-history retention;
- AI conversation retention;
- saved artifact deletion behavior;
- account deletion and data export expectations.

### Decision method

1. Benchmark representative supported circuits and code samples.
2. Measure peak memory, CPU time, queue delay, and result size.
3. Set conservative limits with safety margin.
4. Test rejection and timeout behavior.
5. Record limits in server configuration and user-facing error guidance.

### Consequences

The application must not let the browser override server resource limits. Quota and retention behavior must be transparent and tested. The exact numerical limits remain open until deployment and benchmarks exist.

### Approval

Open — finalize before public code-execution release.

---

## ADR-009 — Curriculum content format and mathematical notation

**Status:** Open  
**Date:** 13 November 2026  
**Decision owners:** Project owner and curriculum reviewer  
**Related documents:** `design.md`, `prd-publication.md`, `srs.md`

### Context

The Learning Academy needs stable course/section/lesson identifiers, mathematical notation, reviewed educational content, and a way to update lesson material without breaking user completion records.

### Decision / recommendation

Maintain curriculum content in a version-controlled, structured format with stable IDs independent of display titles. Course completion should be derived from lessons explicitly marked as required for the published curriculum version. Choose one math renderer (KaTeX or MathJax) and standardize authoring conventions.

For an initial implementation, structured Markdown/MDX or typed content records are candidates. The final format should support safe content rendering, code examples, equations, diagrams, and interactive-demo references without executing arbitrary content.

### Alternatives considered

- Database-authored rich text: flexible but requires a robust authoring workflow and sanitization.
- Markdown/MDX in source control: reviewable and easy to version, but content deployment follows application/content release.
- JSON/typed lesson records: explicit and structured, but verbose for rich learning content.

### Validation required

- Stable IDs survive display-title edits.
- Math rendering handles representative equations and notation.
- Content rendering is safe and supports code/diagram/demo blocks.
- Curriculum version changes do not silently corrupt completion totals.

### Approval

Open — choose during Phase 1 design, before large-scale content entry.

---

## 4. How to add or change an ADR

For any material architecture change, add a new ADR or update an existing record with an explicit status and change history. Do not overwrite the reasoning for an earlier decision.

Use this template:

```markdown
## ADR-NNN — Short title

**Status:** Proposed | Accepted | Rejected | Superseded | Open  
**Date:** YYYY-MM-DD  
**Decision owners:**  
**Related documents:**

### Context
What problem or constraint requires this decision?

### Decision / recommendation
What is selected or recommended? State whether it is approved or provisional.

### Alternatives considered
What realistic options were evaluated?

### Consequences
What becomes easier, harder, constrained, or risky?

### Validation required
What evidence or tests are needed?

### Approval
Who approved it and when? If still open, state what is needed.
```

## 5. Decision governance rules

1. `Accepted` decisions are the current architecture baseline until superseded.
2. `Proposed` and `Provisional` decisions must not be represented as approved.
3. `Open` decisions must be resolved before the affected implementation depends on them.
4. If an implementation constraint requires deviation from an accepted decision, report it before making the change.
5. Update `architecture-implementation-plan.md`, `srs.md`, `prd-agentic.md`, `design.md`, or `start.md` when an accepted decision changes requirements, interfaces, security boundaries, or user-visible behavior.
6. Update `phase-tracker.md` with the impacted phase and validation evidence.
7. Prefer the simplest architecture that meets correctness, security, and product requirements.

---

**Approval status:** Initial register; proposed and open decisions require review.  
**Implementation rule:** Antigravity must not silently convert an open or proposed record into an accepted decision.
