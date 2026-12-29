"""Deterministic structural and semantic validator for Canonical Circuit IR v1."""

from __future__ import annotations

import json
import math
import re
from typing import Any, TypeGuard

from app.circuits.registry import LoadedGateRegistry, get_gate_registry
from app.circuits.schemas import (
    CanonicalCircuitModel,
    CanonicalOperationModel,
    CircuitDiagnostic,
    CircuitSummary,
    CircuitValidationData,
    DiagnosticSeverity,
)

_OPERATION_ID_RE = re.compile(r"^[A-Za-z0-9_-]+$")
_TOP_LEVEL_KEYS = frozenset({"schema_version", "name", "num_qubits", "num_clbits", "operations"})
_OPERATION_KEYS = frozenset({"id", "gate", "qubits", "clbits", "params"})


def _is_strict_int(value: Any) -> TypeGuard[int]:
    """Return True strictly for integers (explicitly rejecting bools and floats)."""
    return isinstance(value, int) and not isinstance(value, bool)


def _is_strict_number(value: Any) -> bool:
    """Return True strictly for int/float values (explicitly rejecting bools and strings)."""
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _normalize_float(value: float) -> float:
    clean = float(value)
    return 0.0 if clean == 0.0 else clean


def compute_circuit_depth(operations: list[CanonicalOperationModel]) -> int:
    """Compute ASAP wire-dependency circuit depth matching visual column scheduling."""
    if not operations:
        return 0
    qubit_next_col: dict[int, int] = {}
    clbit_next_col: dict[int, int] = {}
    max_col = 0
    for op in operations:
        start_col = 0
        for q in op.qubits:
            start_col = max(start_col, qubit_next_col.get(q, 0))
        if len(op.qubits) > 1:
            lo, hi = min(op.qubits), max(op.qubits)
            for span_q in range(lo, hi + 1):
                start_col = max(start_col, qubit_next_col.get(span_q, 0))
        for c in op.clbits:
            start_col = max(start_col, clbit_next_col.get(c, 0))

        next_col = start_col + 1
        if len(op.qubits) > 1:
            lo, hi = min(op.qubits), max(op.qubits)
            for span_q in range(lo, hi + 1):
                qubit_next_col[span_q] = next_col
        else:
            for q in op.qubits:
                qubit_next_col[q] = next_col
        for c in op.clbits:
            clbit_next_col[c] = next_col
        max_col = max(max_col, next_col)
    return max_col


def serialize_canonical_circuit(circuit: CanonicalCircuitModel) -> dict[str, Any]:
    """Serialize normalized Canonical Circuit IR v1 deterministically without UI state."""
    serialized_ops: list[dict[str, Any]] = []
    for op in circuit.operations:
        item: dict[str, Any] = {
            "id": op.id,
            "gate": op.gate,
            "qubits": list(op.qubits),
        }
        if op.clbits:
            item["clbits"] = list(op.clbits)
        item["params"] = [_normalize_float(p) for p in op.params]
        serialized_ops.append(item)
    return {
        "schema_version": "1.0",
        "name": circuit.name,
        "num_qubits": circuit.num_qubits,
        "num_clbits": circuit.num_clbits,
        "operations": serialized_ops,
    }


def build_circuit_summary(circuit: CanonicalCircuitModel) -> CircuitSummary:
    """Compute exact gate/measurement totals and depth for a valid circuit."""
    breakdown: dict[str, int] = {}
    measurement_count = 0
    gate_count = 0
    for op in circuit.operations:
        breakdown[op.gate] = breakdown.get(op.gate, 0) + 1
        if op.gate == "MEASURE":
            measurement_count += 1
        else:
            gate_count += 1
    return CircuitSummary(
        num_qubits=circuit.num_qubits,
        num_clbits=circuit.num_clbits,
        operation_count=len(circuit.operations),
        gate_count=gate_count,
        measurement_count=measurement_count,
        depth=compute_circuit_depth(circuit.operations),
        gate_breakdown=breakdown,
    )


def _diag(
    *,
    code: str,
    severity: DiagnosticSeverity,
    field_path: str,
    message: str,
    suggested_action: str,
    operation_id: str | None = None,
    operation_index: int | None = None,
) -> CircuitDiagnostic:
    return CircuitDiagnostic(
        code=code,
        severity=severity,
        operation_id=operation_id,
        operation_index=operation_index,
        field_path=field_path,
        message=message,
        suggested_action=suggested_action,
    )


def validate_circuit_payload(
    raw_payload: object,
    *,
    max_qubits: int | None = None,
    max_clbits: int | None = None,
    max_operations: int | None = None,
    max_payload_bytes: int | None = None,
    registry: LoadedGateRegistry | None = None,
) -> tuple[CircuitValidationData, CanonicalCircuitModel | None]:
    """Validate arbitrary circuit JSON against Canonical Circuit IR v1 rules."""
    reg = registry or get_gate_registry()
    lim = reg.limits
    qubit_cap = max_qubits if max_qubits is not None else lim.default_max_qubits
    clbit_cap = max_clbits if max_clbits is not None else lim.default_max_clbits
    op_cap = max_operations if max_operations is not None else lim.default_max_operations
    byte_cap = max_payload_bytes if max_payload_bytes is not None else lim.default_max_payload_bytes

    diagnostics: list[CircuitDiagnostic] = []

    if not isinstance(raw_payload, dict):
        diagnostics.append(
            _diag(
                code="CIRCUIT_INVALID_STRUCTURE",
                severity="error",
                field_path="$",
                message="Circuit payload must be a JSON object.",
                suggested_action="Supply a canonical Circuit IR object with schema_version '1.0'.",
            )
        )
        return (
            CircuitValidationData(
                valid=False,
                schema_version=None,
                normalized_circuit=None,
                summary=None,
                diagnostics=diagnostics,
                error_count=1,
                warning_count=0,
            ),
            None,
        )

    try:
        encoded = json.dumps(raw_payload, ensure_ascii=False, allow_nan=False).encode("utf-8")
        if len(encoded) > byte_cap:
            diagnostics.append(
                _diag(
                    code="CIRCUIT_PAYLOAD_TOO_LARGE",
                    severity="error",
                    field_path="$",
                    message=(
                        f"Circuit payload ({len(encoded)} bytes) exceeds maximum limit "
                        f"of {byte_cap} bytes."
                    ),
                    suggested_action="Reduce the number of operations or shorten circuit labels.",
                )
            )
    except ValueError:
        # allow_nan=False raised because raw_payload has NaN/Infinity; granular op check catches it.
        pass

    unknown_top = sorted(k for k in raw_payload if k not in _TOP_LEVEL_KEYS)
    for key in unknown_top:
        diagnostics.append(
            _diag(
                code="CIRCUIT_UNSUPPORTED_FIELD",
                severity="error",
                field_path=key,
                message=f"Unsupported top-level field '{key}' is not part of Circuit IR v1.0.",
                suggested_action="Remove UI-only or unrecognized fields from the canonical IR.",
            )
        )

    schema_version = raw_payload.get("schema_version")
    if schema_version != reg.schema_version:
        diagnostics.append(
            _diag(
                code="CIRCUIT_UNSUPPORTED_SCHEMA_VERSION",
                severity="error",
                field_path="schema_version",
                message=(
                    f"Unsupported or missing schema_version {schema_version!r}; "
                    f"expected '{reg.schema_version}'."
                ),
                suggested_action=f"Set schema_version to '{reg.schema_version}'.",
            )
        )

    raw_name = raw_payload.get("name")
    clean_name = ""
    if not isinstance(raw_name, str):
        diagnostics.append(
            _diag(
                code="CIRCUIT_INVALID_NAME",
                severity="error",
                field_path="name",
                message="Circuit name must be a non-empty string.",
                suggested_action="Provide a circuit name between 1 and 120 characters.",
            )
        )
    else:
        clean_name = raw_name.strip()
        if not clean_name or len(clean_name) > lim.max_name_length:
            diagnostics.append(
                _diag(
                    code="CIRCUIT_INVALID_NAME",
                    severity="error",
                    field_path="name",
                    message=(
                        f"Circuit name length must be 1..{lim.max_name_length} "
                        "non-whitespace characters."
                    ),
                    suggested_action="Enter a concise single-line circuit title.",
                )
            )
        elif any(ord(ch) < 32 for ch in clean_name):
            diagnostics.append(
                _diag(
                    code="CIRCUIT_INVALID_NAME",
                    severity="error",
                    field_path="name",
                    message="Circuit name cannot contain control or newline characters.",
                    suggested_action="Use single-line printable characters for the circuit name.",
                )
            )

    raw_num_qubits = raw_payload.get("num_qubits")
    valid_qubits = False
    if not _is_strict_int(raw_num_qubits) or raw_num_qubits < 1:
        diagnostics.append(
            _diag(
                code="CIRCUIT_INVALID_WIRE_COUNT",
                severity="error",
                field_path="num_qubits",
                message="num_qubits must be a positive integer (>= 1).",
                suggested_action="Set num_qubits to an integer between 1 and 16.",
            )
        )
    elif raw_num_qubits > qubit_cap:
        diagnostics.append(
            _diag(
                code="CIRCUIT_QUBIT_LIMIT_EXCEEDED",
                severity="error",
                field_path="num_qubits",
                message=f"num_qubits ({raw_num_qubits}) exceeds configured maximum ({qubit_cap}).",
                suggested_action=f"Reduce num_qubits to {qubit_cap} or fewer.",
            )
        )
    else:
        valid_qubits = True

    raw_num_clbits = raw_payload.get("num_clbits")
    valid_clbits = False
    if not _is_strict_int(raw_num_clbits) or raw_num_clbits < 0:
        diagnostics.append(
            _diag(
                code="CIRCUIT_INVALID_WIRE_COUNT",
                severity="error",
                field_path="num_clbits",
                message="num_clbits must be a non-negative integer (>= 0).",
                suggested_action="Set num_clbits to 0 or a positive integer.",
            )
        )
    elif raw_num_clbits > clbit_cap:
        diagnostics.append(
            _diag(
                code="CIRCUIT_CLBIT_LIMIT_EXCEEDED",
                severity="error",
                field_path="num_clbits",
                message=f"num_clbits ({raw_num_clbits}) exceeds configured maximum ({clbit_cap}).",
                suggested_action=f"Reduce num_clbits to {clbit_cap} or fewer.",
            )
        )
    else:
        valid_clbits = True

    raw_ops = raw_payload.get("operations")
    normalized_ops: list[CanonicalOperationModel] = []
    if not isinstance(raw_ops, list):
        diagnostics.append(
            _diag(
                code="CIRCUIT_INVALID_OPERATIONS",
                severity="error",
                field_path="operations",
                message="operations must be an array of operation objects.",
                suggested_action=(
                    "Provide operations as a JSON array (empty [] for an empty circuit)."
                ),
            )
        )
    else:
        if len(raw_ops) > op_cap:
            diagnostics.append(
                _diag(
                    code="CIRCUIT_OPERATION_LIMIT_EXCEEDED",
                    severity="error",
                    field_path="operations",
                    message=(
                        f"Circuit contains {len(raw_ops)} operations, exceeding configured limit "
                        f"of {op_cap}."
                    ),
                    suggested_action=f"Reduce the operation count to {op_cap} or fewer.",
                )
            )

        seen_op_ids: set[str] = set()
        for idx, raw_op in enumerate(raw_ops):
            op_prefix = f"operations[{idx}]"
            if not isinstance(raw_op, dict):
                diagnostics.append(
                    _diag(
                        code="CIRCUIT_INVALID_OPERATION",
                        severity="error",
                        operation_index=idx,
                        field_path=op_prefix,
                        message="Each operation entry must be a JSON object.",
                        suggested_action="Replace malformed operation entry with a valid object.",
                    )
                )
                continue

            raw_op_id = raw_op.get("id")
            op_id_str = raw_op_id if isinstance(raw_op_id, str) else None

            unknown_op_keys = sorted(k for k in raw_op if k not in _OPERATION_KEYS)
            for uk in unknown_op_keys:
                diagnostics.append(
                    _diag(
                        code="CIRCUIT_UNSUPPORTED_FIELD",
                        severity="error",
                        operation_id=op_id_str,
                        operation_index=idx,
                        field_path=f"{op_prefix}.{uk}",
                        message=(
                            f"Unsupported operation field '{uk}'. Classical conditions and "
                            "non-canonical attributes are excluded in V1."
                        ),
                        suggested_action=f"Remove '{uk}' from the operation object.",
                    )
                )

            if (
                not isinstance(raw_op_id, str)
                or not raw_op_id
                or len(raw_op_id) > lim.max_operation_id_length
                or not _OPERATION_ID_RE.match(raw_op_id)
            ):
                diagnostics.append(
                    _diag(
                        code="CIRCUIT_INVALID_OPERATION_ID",
                        severity="error",
                        operation_id=op_id_str,
                        operation_index=idx,
                        field_path=f"{op_prefix}.id",
                        message="Operation id must match ^[A-Za-z0-9_-]{1,64}$.",
                        suggested_action="Assign a non-empty alphanumeric/hyphen/underscore id.",
                    )
                )
            elif raw_op_id in seen_op_ids:
                diagnostics.append(
                    _diag(
                        code="CIRCUIT_DUPLICATE_OPERATION_ID",
                        severity="error",
                        operation_id=raw_op_id,
                        operation_index=idx,
                        field_path=f"{op_prefix}.id",
                        message=f"Duplicate operation id '{raw_op_id}'.",
                        suggested_action="Ensure every operation has a unique id.",
                    )
                )
            else:
                seen_op_ids.add(raw_op_id)

            raw_gate = raw_op.get("gate")
            gate_def = reg.by_id.get(raw_gate) if isinstance(raw_gate, str) else None
            if gate_def is None:
                alias_hint = (
                    f" Use canonical '{reg.aliases[raw_gate]}' instead of '{raw_gate}'."
                    if isinstance(raw_gate, str) and raw_gate in reg.aliases
                    else " Choose a gate from the V1 registry (X..MEASURE)."
                )
                diagnostics.append(
                    _diag(
                        code="CIRCUIT_UNSUPPORTED_GATE",
                        severity="error",
                        operation_id=op_id_str,
                        operation_index=idx,
                        field_path=f"{op_prefix}.gate",
                        message=f"Unsupported or unknown gate {raw_gate!r}.",
                        suggested_action=alias_hint.strip(),
                    )
                )

            # Validate qubits list.
            raw_qubits = raw_op.get("qubits")
            parsed_qubits: list[int] = []
            qubits_struct_ok = True
            if not isinstance(raw_qubits, list):
                qubits_struct_ok = False
                diagnostics.append(
                    _diag(
                        code="CIRCUIT_INVALID_QUBIT_INDEX",
                        severity="error",
                        operation_id=op_id_str,
                        operation_index=idx,
                        field_path=f"{op_prefix}.qubits",
                        message="qubits must be an array of zero-based integer wire indices.",
                        suggested_action="Provide qubit operand indices inside an array.",
                    )
                )
            else:
                seen_q: set[int] = set()
                for q_pos, q_val in enumerate(raw_qubits):
                    if not _is_strict_int(q_val) or q_val < 0:
                        qubits_struct_ok = False
                        diagnostics.append(
                            _diag(
                                code="CIRCUIT_INVALID_QUBIT_INDEX",
                                severity="error",
                                operation_id=op_id_str,
                                operation_index=idx,
                                field_path=f"{op_prefix}.qubits[{q_pos}]",
                                message=f"Qubit index {q_val!r} must be a non-negative integer.",
                                suggested_action="Use a zero-based integer qubit index.",
                            )
                        )
                        continue
                    if valid_qubits and q_val >= int(raw_num_qubits):  # type: ignore[arg-type]
                        qubits_struct_ok = False
                        diagnostics.append(
                            _diag(
                                code="CIRCUIT_QUBIT_OUT_OF_BOUNDS",
                                severity="error",
                                operation_id=op_id_str,
                                operation_index=idx,
                                field_path=f"{op_prefix}.qubits[{q_pos}]",
                                message=(
                                    f"Qubit q[{q_val}] is out of bounds for "
                                    f"num_qubits={raw_num_qubits}."
                                ),
                                suggested_action=(
                                    "Add more qubits or target an existing qubit index."
                                ),
                            )
                        )
                        continue
                    if q_val in seen_q:
                        qubits_struct_ok = False
                        diagnostics.append(
                            _diag(
                                code="CIRCUIT_DUPLICATE_QUBIT_OPERAND",
                                severity="error",
                                operation_id=op_id_str,
                                operation_index=idx,
                                field_path=f"{op_prefix}.qubits[{q_pos}]",
                                message=f"Duplicate qubit operand q[{q_val}] within one operation.",
                                suggested_action="Select distinct control and target qubits.",
                            )
                        )
                        continue
                    seen_q.add(q_val)
                    parsed_qubits.append(q_val)

                if gate_def is not None and len(raw_qubits) != gate_def.num_qubits:
                    diagnostics.append(
                        _diag(
                            code="CIRCUIT_INVALID_QUBIT_ARITY",
                            severity="error",
                            operation_id=op_id_str,
                            operation_index=idx,
                            field_path=f"{op_prefix}.qubits",
                            message=(
                                f"Gate {gate_def.id} requires {gate_def.num_qubits} qubit(s), "
                                f"received {len(raw_qubits)}."
                            ),
                            suggested_action=(
                                f"Provide exactly {gate_def.num_qubits} distinct qubit index(es)."
                            ),
                        )
                    )

            # Validate clbits list (optional/empty for unitary gates, required [c] for MEASURE).
            raw_clbits = raw_op.get("clbits", [])
            parsed_clbits: list[int] = []
            if not isinstance(raw_clbits, list):
                diagnostics.append(
                    _diag(
                        code="CIRCUIT_INVALID_CLBIT_INDEX",
                        severity="error",
                        operation_id=op_id_str,
                        operation_index=idx,
                        field_path=f"{op_prefix}.clbits",
                        message="clbits must be an array of classical bit indices when present.",
                        suggested_action="Provide classical bit indices as an integer array.",
                    )
                )
            else:
                for c_pos, c_val in enumerate(raw_clbits):
                    if not _is_strict_int(c_val) or c_val < 0:
                        diagnostics.append(
                            _diag(
                                code="CIRCUIT_INVALID_CLBIT_INDEX",
                                severity="error",
                                operation_id=op_id_str,
                                operation_index=idx,
                                field_path=f"{op_prefix}.clbits[{c_pos}]",
                                message=(
                                    f"Classical bit index {c_val!r} must be a non-negative integer."
                                ),
                                suggested_action="Use a zero-based integer classical bit index.",
                            )
                        )
                        continue
                    if valid_clbits and c_val >= int(raw_num_clbits):  # type: ignore[arg-type]
                        diagnostics.append(
                            _diag(
                                code="CIRCUIT_CLBIT_OUT_OF_BOUNDS",
                                severity="error",
                                operation_id=op_id_str,
                                operation_index=idx,
                                field_path=f"{op_prefix}.clbits[{c_pos}]",
                                message=(
                                    f"Classical bit c[{c_val}] is out of bounds for "
                                    f"num_clbits={raw_num_clbits}."
                                ),
                                suggested_action=(
                                    "Add a classical bit or map measurement to an existing bit."
                                ),
                            )
                        )
                        continue
                    parsed_clbits.append(c_val)

                if gate_def is not None and len(raw_clbits) != gate_def.num_clbits:
                    diagnostics.append(
                        _diag(
                            code="CIRCUIT_INVALID_CLBIT_ARITY",
                            severity="error",
                            operation_id=op_id_str,
                            operation_index=idx,
                            field_path=f"{op_prefix}.clbits",
                            message=(
                                f"Gate {gate_def.id} requires {gate_def.num_clbits} classical "
                                f"destination bit(s), received {len(raw_clbits)}."
                            ),
                            suggested_action=(
                                "Select a classical bit destination for measurement."
                                if gate_def.num_clbits > 0
                                else "Omit clbits or leave [] for non-measurement gates."
                            ),
                        )
                    )

            # Validate params list.
            raw_params = raw_op.get("params")
            parsed_params: list[float] = []
            if not isinstance(raw_params, list):
                diagnostics.append(
                    _diag(
                        code="CIRCUIT_INVALID_PARAM_VALUE",
                        severity="error",
                        operation_id=op_id_str,
                        operation_index=idx,
                        field_path=f"{op_prefix}.params",
                        message="params must be an array of finite numbers in radians.",
                        suggested_action="Supply numerical radian parameters inside an array.",
                    )
                )
            else:
                for p_pos, p_val in enumerate(raw_params):
                    if not _is_strict_number(p_val):
                        diagnostics.append(
                            _diag(
                                code="CIRCUIT_INVALID_PARAM_VALUE",
                                severity="error",
                                operation_id=op_id_str,
                                operation_index=idx,
                                field_path=f"{op_prefix}.params[{p_pos}]",
                                message=f"Parameter {p_val!r} must be a finite number.",
                                suggested_action="Enter a finite numerical radian value.",
                            )
                        )
                        continue
                    fval = float(p_val)
                    if not math.isfinite(fval):
                        diagnostics.append(
                            _diag(
                                code="CIRCUIT_NON_FINITE_PARAM",
                                severity="error",
                                operation_id=op_id_str,
                                operation_index=idx,
                                field_path=f"{op_prefix}.params[{p_pos}]",
                                message="Rotation angle cannot be NaN or infinite.",
                                suggested_action=(
                                    "Replace with a finite radian angle (e.g. 1.570796)."
                                ),
                            )
                        )
                        continue
                    if abs(fval) > lim.max_abs_angle_radians:
                        diagnostics.append(
                            _diag(
                                code="CIRCUIT_PARAM_OUT_OF_RANGE",
                                severity="error",
                                operation_id=op_id_str,
                                operation_index=idx,
                                field_path=f"{op_prefix}.params[{p_pos}]",
                                message=(
                                    f"Rotation angle {fval} exceeds safe absolute bound "
                                    f"{lim.max_abs_angle_radians}."
                                ),
                                suggested_action="Use an equivalent angle closer to [-2π, 2π].",
                            )
                        )
                        continue
                    parsed_params.append(_normalize_float(fval))

                if gate_def is not None and len(raw_params) != gate_def.num_params:
                    diagnostics.append(
                        _diag(
                            code="CIRCUIT_INVALID_PARAM_COUNT",
                            severity="error",
                            operation_id=op_id_str,
                            operation_index=idx,
                            field_path=f"{op_prefix}.params",
                            message=(
                                f"Gate {gate_def.id} requires {gate_def.num_params} parameter(s), "
                                f"received {len(raw_params)}."
                            ),
                            suggested_action=(
                                "Provide one radian angle parameter."
                                if gate_def.num_params == 1
                                else "Leave params as [] for non-parametric gates."
                            ),
                        )
                    )

            if (
                gate_def is not None
                and op_id_str is not None
                and qubits_struct_ok
                and len(parsed_qubits) == gate_def.num_qubits
                and len(parsed_clbits) == gate_def.num_clbits
                and len(parsed_params) == gate_def.num_params
            ):
                normalized_ops.append(
                    CanonicalOperationModel(
                        id=op_id_str,
                        gate=gate_def.id,
                        qubits=parsed_qubits,
                        clbits=parsed_clbits,
                        params=parsed_params,
                    )
                )

    blocking_errors = [d for d in diagnostics if d.severity == "error"]
    if blocking_errors:
        warning_count = sum(1 for d in diagnostics if d.severity == "warning")
        return (
            CircuitValidationData(
                valid=False,
                schema_version=str(schema_version) if isinstance(schema_version, str) else None,
                normalized_circuit=None,
                summary=None,
                diagnostics=diagnostics,
                error_count=len(blocking_errors),
                warning_count=warning_count,
            ),
            None,
        )

    assert valid_qubits and valid_clbits
    canonical = CanonicalCircuitModel(
        schema_version="1.0",
        name=clean_name,
        num_qubits=int(raw_num_qubits),  # type: ignore[arg-type]
        num_clbits=int(raw_num_clbits),  # type: ignore[arg-type]
        operations=normalized_ops,
    )

    # Non-blocking semantic advisories for valid circuits.
    if not canonical.operations:
        diagnostics.append(
            _diag(
                code="CIRCUIT_EMPTY",
                severity="info",
                field_path="operations",
                message="Circuit contains no operations yet (identity evolution).",
                suggested_action="Place quantum gates or measurements onto the circuit canvas.",
            )
        )
    else:
        measured_qubits: set[int] = set()
        used_clbits: set[int] = set()
        has_measurement = False
        for idx, op in enumerate(canonical.operations):
            if op.gate == "MEASURE":
                has_measurement = True
                target_q = op.qubits[0]
                dest_c = op.clbits[0]
                if dest_c in used_clbits:
                    diagnostics.append(
                        _diag(
                            code="CIRCUIT_CLBIT_OVERWRITE",
                            severity="warning",
                            operation_id=op.id,
                            operation_index=idx,
                            field_path=f"operations[{idx}].clbits[0]",
                            message=(
                                f"Classical bit c[{dest_c}] is targeted by multiple MEASURE "
                                "operations; later measurements overwrite earlier bits."
                            ),
                            suggested_action=(
                                "Use a separate classical bit if you need both outcomes preserved."
                            ),
                        )
                    )
                used_clbits.add(dest_c)
                measured_qubits.add(target_q)
            elif any(q in measured_qubits for q in op.qubits):
                diagnostics.append(
                    _diag(
                        code="CIRCUIT_MID_CIRCUIT_OPERATION",
                        severity="warning",
                        operation_id=op.id,
                        operation_index=idx,
                        field_path=f"operations[{idx}]",
                        message=(
                            f"Gate {op.gate} acts after a measurement on the same qubit "
                            "(mid-circuit operation; requires shot-based execution "
                            "rather than pure statevector)."
                        ),
                        suggested_action=(
                            "Move measurements to the end if a pure statevector run is intended."
                        ),
                    )
                )
        if not has_measurement:
            diagnostics.append(
                _diag(
                    code="CIRCUIT_NO_MEASUREMENTS",
                    severity="info",
                    field_path="operations",
                    message="Circuit has no measurements (valid for statevector analysis).",
                    suggested_action="Add MEASURE operations when preparing shot-based sampling.",
                )
            )

    warning_count = sum(1 for d in diagnostics if d.severity == "warning")
    return (
        CircuitValidationData(
            valid=True,
            schema_version="1.0",
            normalized_circuit=serialize_canonical_circuit(canonical),
            summary=build_circuit_summary(canonical),
            diagnostics=diagnostics,
            error_count=0,
            warning_count=warning_count,
        ),
        canonical,
    )
