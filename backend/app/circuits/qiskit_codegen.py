"""Deterministic Qiskit Python source code generator from Canonical Circuit IR v1."""

from __future__ import annotations

import json
import math
import re

from app.circuits.registry import LoadedGateRegistry, get_gate_registry
from app.circuits.schemas import CanonicalCircuitModel

_KNOWN_PI_FRACTIONS: tuple[tuple[float, str], ...] = (
    (math.pi, "math.pi"),
    (-math.pi, "-math.pi"),
    (2 * math.pi, "2 * math.pi"),
    (-2 * math.pi, "-2 * math.pi"),
    (math.pi / 2, "math.pi / 2"),
    (-math.pi / 2, "-math.pi / 2"),
    (math.pi / 4, "math.pi / 4"),
    (-math.pi / 4, "-math.pi / 4"),
    (math.pi / 3, "math.pi / 3"),
    (-math.pi / 3, "-math.pi / 3"),
    (3 * math.pi / 4, "3 * math.pi / 4"),
    (-3 * math.pi / 4, "-3 * math.pi / 4"),
)


def _format_angle_expr(theta: float) -> tuple[str, bool]:
    """Return `(python_expr, uses_math)` preserving bit-accurate float64 equivalence."""
    for exact_val, label in _KNOWN_PI_FRACTIONS:
        if math.isclose(theta, exact_val, rel_tol=0.0, abs_tol=1e-12):
            return label, True
    clean = 0.0 if theta == 0.0 else float(theta)
    return repr(clean), False


def build_safe_python_filename(circuit_name: str) -> str:
    """Create a deterministic filesystem-safe `.py` filename from a circuit title."""
    slug = re.sub(r"[^a-z0-9]+", "_", circuit_name.strip().lower()).strip("_")
    return f"{slug or 'quriosity_circuit'}.py"


def generate_qiskit_code(
    circuit: CanonicalCircuitModel,
    *,
    registry: LoadedGateRegistry | None = None,
) -> str:
    """Deterministically translate a validated Canonical Circuit IR v1 to Qiskit Python code."""
    reg = registry or get_gate_registry()

    safe_comment_name = re.sub(r"[\r\n\t]+", " ", circuit.name).strip()
    # json.dumps produces a safely escaped single-line Python string literal without code injection.
    safe_literal_name = json.dumps(safe_comment_name, ensure_ascii=False)

    uses_math = False
    op_lines: list[str] = []

    for op in circuit.operations:
        gate_def = reg.by_id.get(op.gate)
        if gate_def is None:
            raise ValueError(f"Unsupported gate identifier: {op.gate!r}")

        if op.gate == "MEASURE":
            op_lines.append(f"qc.measure({op.qubits[0]}, {op.clbits[0]})")
        elif gate_def.num_params == 1:
            angle_expr, needs_math = _format_angle_expr(op.params[0])
            uses_math = uses_math or needs_math
            op_lines.append(f"qc.{gate_def.qiskit_method}({angle_expr}, {op.qubits[0]})")
        else:
            args = ", ".join(str(q) for q in op.qubits)
            op_lines.append(f"qc.{gate_def.qiskit_method}({args})")

    lines: list[str] = [
        f"# Generated deterministically by Quriosity Circuit Studio (IR v{circuit.schema_version})",
        f"# Circuit: {safe_comment_name}",
    ]
    if uses_math:
        lines.append("import math")
    lines.append("from qiskit import QuantumCircuit")
    lines.append("")

    if circuit.num_clbits > 0:
        lines.append(
            f"qc = QuantumCircuit({circuit.num_qubits}, {circuit.num_clbits}, "
            f"name={safe_literal_name})"
        )
    else:
        lines.append(f"qc = QuantumCircuit({circuit.num_qubits}, name={safe_literal_name})")

    if op_lines:
        lines.append("")
        lines.extend(op_lines)
    else:
        lines.append("# Empty circuit (identity evolution across all qubits)")

    lines.append("")
    return "\n".join(lines)
