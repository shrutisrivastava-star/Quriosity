# Quriosity — Simulation Engine & Isolated Worker Architecture (Phase 3)

**Document:** `docs/simulation-worker-architecture.md`  
**Related ADRs:** `ADR-001`, `ADR-003`, `ADR-004`, `ADR-008`  
**Verified Stack:** Python `3.13` (`3.13.5` / `3.13.7`), `qiskit==2.6.3`, `qiskit-aer==0.18.4`

---

## 1. Execution Flow & Trust Boundaries

```text
Browser (Monaco / Circuit Studio)
  | HTTPS (JWT auth for /simulation-runs, no-store)
  v
FastAPI Modular Monolith (backend/app)
  |-- Validates Canonical IR v1 or AST-parses Qiskit subset (never eval/exec)
  |-- Enforces ownership, active-worker check (503), rate/concurrency/resource quotas
  |-- Persists immutable job snapshot in PostgreSQL simulation_runs (status='queued')
  v
PostgreSQL (Neon)  <-- worker_heartbeats + simulation_runs
  ^
  | Atomic claim (FOR UPDATE SKIP LOCKED) + lease/heartbeat updates
Trusted Worker Coordinator (worker/coordinator.py)
  |-- Never runs learner Python inside coordinator or FastAPI
  |-- Spawns ONE disposable runner per job with minimal IR JSON stdin only
  v
Disposable Restricted Qiskit Aer Runner (worker/runner.py)
  |-- Zero DATABASE_URL, JWT_SECRET_KEY, AI keys, or host filesystem mounts
  |-- Docker in prod/Linux CI (--network=none --read-only --cap-drop=ALL --user 65532)
  |-- Translates Canonical IR -> fresh trusted qiskit.QuantumCircuit -> AerSimulator
  v
Bounded Normalized JSON (result_schema_version='1.0', <= 512 KiB)
```

---

## 2. Persistent Job State Machine

Valid states in `simulation_runs.status`:
- `queued` -> initial state after authenticated `POST /api/v1/simulation-runs` (`202 Accepted`)
- `running` -> atomically claimed by one coordinator (`attempt_count += 1`, `worker_id`, `lease_expires_at`, `heartbeat_at`, `started_at`)
- `succeeded` -> normalized result stored (`<= 524,288` bytes), conditional `WHERE id = :id AND worker_id = :wid AND status = 'running'`
- `failed` -> structured sanitized error (`error_code`, `error_message`), no auto-retry for learner validation/capability errors
- `timed_out` -> wall-clock deadline (`15.0s`) exceeded; coordinator kills runner tree/container and marks `timed_out`
- `cancelled` -> cancelled while `queued` or after `cancellation_requested_at` observed during `running`

### Lease Recovery, Idempotency & Late-Result Rejection
- **Stale lease recovery:** A coordinator sweep checks `status = 'running' AND lease_expires_at < NOW()`. If `attempt_count < max_attempts` (`2`) and `cancellation_requested_at IS NULL`, the job returns to `queued` with cleared `worker_id`/`lease_expires_at`; otherwise it terminates as `failed` (`WORKER_LEASE_EXPIRED`).
- **Late-result rejection:** Terminal updates require `WHERE id = :id AND worker_id = :worker_id AND status = 'running'`. Once a job is marked `cancelled` or `timed_out`, late runner output updates 0 rows and is discarded.
- **Idempotent submission:** Optional `idempotency_key` is enforced by partial unique index `(owner_id, idempotency_key) WHERE idempotency_key IS NOT NULL`; duplicate keys return the existing owned job.
- **Retention:** Every run sets `retention_expires_at = created_at + 30 days`. Expired runs are purged in bounded batches by `python -m worker.cleanup`.

---

## 3. Supported Python Subset & Conversion Safety

Learner source submitted to Code Lab (`POST /api/v1/circuits/from-qiskit-subset` or `input_type="qiskit_subset"`) is **never executed or compiled to bytecode**. It passes through a strict static `ast.parse` positive-allowlist converter:

- **Bounds:** `<= 16,384` characters, `<= 300` lines, `<= 1500` AST nodes, `<= 25` AST depth.
- **Allowed imports:** `import math`, `from math import pi[, tau]`, `from qiskit import QuantumCircuit`.
- **Circuit constructor:** Single assignment `qc = QuantumCircuit(num_qubits[, num_clbits][, name=...])` with integer literals (`1..16` qubits, `0..16` clbits).
- **Allowed gate methods:** `.x(q)`, `.y(q)`, `.z(q)`, `.h(q)`, `.s(q)`, `.t(q)`, `.rx(theta, q)`, `.ry(theta, q)`, `.rz(theta, q)`, `.cx(c, t)`, `.cz(c, t)`, `.swap(q1, q2)`, `.ccx(c1, c2, t)`, `.measure(q, c)`.
- **Angle expressions:** Finite numeric literals (`int`/`float`), unary `+`/`-`, `pi`, `math.pi`, `tau`, `math.tau`, and binary `+`, `-`, `*`, `/` expressions.
- **Explicit rejections:** All loops (`for`, `while`), conditionals (`if`), helper functions (`def`, `lambda`), classes, attribute reads outside `qc.<gate>` and `math.pi`/`math.tau`, arbitrary function calls (`eval`, `exec`, `open`, `__import__`), dynamic imports, `measure_all()`, `barrier()`, `c_if()`, and partial/ambiguous statements. Diagnostics always include exact `code`, `message`, `line`, `column`, `end_line`, `end_column`, `unsupported_construct`, and `suggested_alternative`.

---

## 4. Quantum Execution Modes & Bit Ordering

| Mode | Circuit Requirement | Output & Capability Guarantees |
|---|---|---|
| `validation_only` | Valid Canonical IR v1 | Structural/backend diagnostics only; `counts=null`, `amplitudes=null`. |
| `shot_based` | `num_clbits >= 1` and >= 1 explicit `MEASURE` | Executes `qiskit_aer.AerSimulator.run(qc, shots=shots)`. Returns integer `counts`, `completed_shots`, and `observed_probabilities[k] = count / completed_shots`. Never auto-inserts measurements. |
| `statevector` | `num_qubits <= 12`; no mid-circuit measurements | Executes `AerSimulator(method="statevector")` with `save_statevector()`. Rejects mid-circuit measurements (`STATEVECTOR_MID_CIRCUIT_MEASUREMENT_UNSUPPORTED`). Terminal-only measurements require explicit `pre_measurement_statevector=True` and set `capabilities.pre_measurement_statevector=True` with an explicit notice preserving the original circuit. |

### Bit-Ordering Convention
- **Qiskit classical bitstrings (`counts`, `observed_probabilities`):** Returned in Qiskit big-endian classical bit order `c_{n-1}...c_1 c_0`, where `c[0]` is the **right-most** character and `c[n-1]` is the **left-most** character. Example: `qc.measure(0, 1)` on $|1\rangle_{q_0}|0\rangle_{q_1}$ produces `"10"` because `c[1] = 1` (left) and `c[0] = 0` (right).
- **Statevector amplitudes (`basis_order = "qiskit_little_endian_qubits"`):** Basis string `q_{n-1}...q_1 q_0` indexes $q_0$ as the right-most (least-significant) bit, matching standard Qiskit `Statevector` indexing.

---

## 5. Worker Isolation Modes & Host Requirements

- **Production (`WORKER_RUNNER_BACKEND=docker`, mandatory when `APP_ENV=production`):**
  - Invokes disposable `docker run --rm -i --network=none --read-only --cap-drop=ALL --security-opt=no-new-privileges:true --user 65532:65532 --pids-limit 16 --memory 512m --memory-swap 512m --cpus 1.0 --tmpfs /tmp:rw,noexec,nosuid,size=16m quriosity-worker-runner:latest`.
  - Refuses execution cleanly (`503 WORKER_UNAVAILABLE`) if Docker is unavailable; never silently downgrades to host subprocesses.
- **Local Development / Test (`WORKER_RUNNER_BACKEND=restricted_subprocess`, prohibited in `production`):**
  - Intended for Windows/local hosts without Docker. Executes a fresh disposable interpreter inside `worker/.venv` (`qiskit==2.6.3`, `qiskit-aer==0.18.4`) with stripped environment variables (no DB URLs, JWT secrets, or user home paths), isolated per-job temp directory deleted on completion, in-process socket blocking guard, POSIX `resource.setrlimit` / Windows `CreateJobObjectW` memory + active-process limits, and hard wall-clock process-tree termination.
  - Because a local subprocess without OS containers cannot provide Linux kernel namespaces or network-stack isolation, local runs explicitly record `isolation_level = "restricted_subprocess"` rather than claiming full container isolation.
