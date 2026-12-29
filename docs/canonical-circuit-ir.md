# Quriosity — Canonical Quantum Circuit IR v1 Specification (`ADR-004`)

**Document:** `docs/canonical-circuit-ir.md`  
**Schema Version:** `1.0`  
**Status:** Accepted (`ADR-004`)  
**Machine-Readable Schema:** [`shared/circuit-ir/circuit-ir.v1.schema.json`](../shared/circuit-ir/circuit-ir.v1.schema.json)  
**Authoritative Gate Registry:** [`shared/circuit-ir/gate-registry.v1.json`](../shared/circuit-ir/gate-registry.v1.json)

---

## 1. Purpose & Architectural Scope

All modules across Quriosity — Circuit Studio, deterministic validation, Qiskit code generation, future Code Lab AST parsing, isolated Qiskit Aer worker translation, state visualization, saved artifacts, and grounded AI explanation/debugging — consume **one versioned, framework-independent JSON Circuit IR**.

Transient UI state (selected operation ID, pointer drag coordinates, hover highlights, open inspector panels, zoom level, and validation highlight overlays) **must never be persisted inside the canonical Circuit IR**.

---

## 2. Canonical JSON Structure (`schema_version: "1.0"`)

```json
{
  "schema_version": "1.0",
  "name": "Bell State",
  "num_qubits": 2,
  "num_clbits": 2,
  "operations": [
    { "id": "op-1", "gate": "H", "qubits": [0], "params": [] },
    { "id": "op-2", "gate": "CX", "qubits": [0, 1], "params": [] },
    { "id": "op-3", "gate": "MEASURE", "qubits": [0], "clbits": [0], "params": [] },
    { "id": "op-4", "gate": "MEASURE", "qubits": [1], "clbits": [1], "params": [] }
  ]
}
```

### Field Contracts

| Field | Type & Rules | Policy |
|---|---|---|
| `schema_version` | `"1.0"` | Exact literal match; unknown or future versions are rejected fail-closed with `CIRCUIT_UNSUPPORTED_SCHEMA_VERSION`. |
| `name` | Non-empty printable string (`1..120` chars trimmed) | No newlines/tabs/control chars. On saved artifacts (`kind = 'circuit'`), `saved_artifacts.name` and `payload.name` share one canonical source of truth synchronized server-side. |
| `num_qubits` | Integer (`1..circuit_max_qubits`) | Zero-based indices `0 .. num_qubits - 1`. At least `1` qubit is required; booleans and floats are rejected. |
| `num_clbits` | Integer (`0..circuit_max_clbits`) | Zero-based indices `0 .. num_clbits - 1`. `num_clbits = 0` is explicitly valid for unmeasured/statevector-oriented circuits. |
| `operations` | Ordered array (`0..circuit_max_operations`) | Empty `operations: []` is structurally valid (emits an informational `CIRCUIT_EMPTY` note, never a blocking error). Semantic execution order equals array order. |
| `operations[i].id` | `[A-Za-z0-9_-]{1,64}` | Must be strictly unique within `operations` (`CIRCUIT_DUPLICATE_OPERATION_ID`). |
| `operations[i].gate` | Canonical uppercase string | Must be one of the 14 supported V1 identifiers (`CNOT` -> `CX` and `TOFFOLI` -> `CCX` are documented import aliases rejected in raw persisted IR with a clear hint). |
| `operations[i].qubits` | Unique integers (`0 <= q < num_qubits`) | Controls precede targets (`CX: [control, target]`, `CCX: [control1, control2, target]`). Duplicate wires in one operation are rejected (`CIRCUIT_DUPLICATE_QUBIT_OPERAND`). |
| `operations[i].clbits` | Optional `[]` for gates; `[c]` for `MEASURE` | Normalized serialization emits `"clbits": [c]` for `MEASURE` and omits empty `"clbits"` on unitary gates (while accepting `"clbits": []` cleanly on input). |
| `operations[i].params` | Finite IEEE-754 floats (`radians`) | `length = 1` for `RX`/`RY`/`RZ` (`|angle| <= 1e6`, `-0.0` normalized to `0.0`); `length = 0` (`[]`) for all non-parametric operations. `NaN`/`Infinity`/`-Infinity` are rejected. |

Unknown fields at top level or inside operations (including V1-excluded classical conditionals such as `condition` or `c_if`) are rejected deterministically via strict schema rules (`additionalProperties: false`).

---

## 3. Authoritative Phase 2 V1 Gate Registry (14 Operations)

| Gate | Name | `qubits` Order | `clbits` | `params` | Qiskit Mapping |
|---|---|---|---|---|---|
| `X` | Pauli-X | `[target]` | `0` | `0` | `qc.x(q)` |
| `Y` | Pauli-Y | `[target]` | `0` | `0` | `qc.y(q)` |
| `Z` | Pauli-Z | `[target]` | `0` | `0` | `qc.z(q)` |
| `H` | Hadamard | `[target]` | `0` | `0` | `qc.h(q)` |
| `S` | S Gate ($\pi/2$ phase) | `[target]` | `0` | `0` | `qc.s(q)` |
| `T` | T Gate ($\pi/4$ phase) | `[target]` | `0` | `0` | `qc.t(q)` |
| `RX` | Rotate-X | `[target]` | `0` | `[theta]` (rad) | `qc.rx(theta, q)` |
| `RY` | Rotate-Y | `[target]` | `0` | `[theta]` (rad) | `qc.ry(theta, q)` |
| `RZ` | Rotate-Z | `[target]` | `0` | `[theta]` (rad) | `qc.rz(theta, q)` |
| `CX` | Controlled-NOT | `[control, target]` | `0` | `0` | `qc.cx(ctrl, tgt)` |
| `CZ` | Controlled-Z | `[control, target]` | `0` | `0` | `qc.cz(ctrl, tgt)` |
| `SWAP` | SWAP | `[qubit_a, qubit_b]` | `0` | `0` | `qc.swap(qa, qb)` |
| `CCX` | Toffoli | `[ctrl_1, ctrl_2, target]` | `0` | `0` | `qc.ccx(c1, c2, tgt)` |
| `MEASURE` | Measurement | `[qubit]` | `[clbit]` | `0` | `qc.measure(q, c)` |

Non-adjacent operands (e.g. `CX` on `[0, 3]` or `[3, 1]` with reversed control/target order) are fully valid.

---

## 4. Ordering, Scheduling & Measurement Semantics

1. **Semantic Order vs. Visual Layout:** `operations[]` array order is the single semantic truth. Visual SVG column coordinates are computed deterministically via ASAP wire-dependency scheduling (`column(op)` = `max` next-free column across all qubits and spanned vertical wire range, plus classical bit dependencies for `MEASURE`), guaranteeing visual columns never reorder dependent operations on any wire.
2. **Unmeasured Circuits:** Circuits with zero `MEASURE` operations (including `num_clbits = 0`) are **valid** (`valid = true`) and emit an informational notice (`CIRCUIT_NO_MEASUREMENTS`).
3. **Repeated & Overwriting Measurements:** Repeated measurements are permitted and serialized in order. When two `MEASURE` operations write to the same classical bit `c[k]`, the validator emits a non-blocking `warning` (`CIRCUIT_CLBIT_OVERWRITE`) noting that later results overwrite earlier bits.
4. **Mid-Circuit Measurement:** A unitary gate acting on a qubit after a `MEASURE` on that qubit is structurally valid and emits a non-blocking `warning` (`CIRCUIT_MID_CIRCUIT_OPERATION`) explaining that pure statevector mode in later phases rejects post-measurement gates (shot-based simulation supports them).

---

## 5. Configurable Limits & Saved Artifact Policy

- **Default Limits (provisional until Phase 3 Aer worker benchmarking):**
  - `circuit_max_qubits = 16`
  - `circuit_max_clbits = 16`
  - `circuit_max_operations = 500`
  - `circuit_max_payload_bytes = 131072` (`128 KiB`)
- **Wire Deletion Rules:** Removing a qubit or classical bit never silently leaves dangling indices. Deletion is blocked when any operation references the target wire unless the user confirms explicit cascade removal (deleting dependent operations and shifting surviving indices > deleted index down by `1` in one atomic undoable edit).
- **Schema Migration & Saved Artifact Compatibility:** `saved_artifacts.schema_version` stores `"1.0"`. Future breaking IR updates must introduce `"2.0"` with explicit pure-function migrators (`migrate_ir_v1_to_v2`) and test fixtures; unrecognized versions reject cleanly without silent data loss.
