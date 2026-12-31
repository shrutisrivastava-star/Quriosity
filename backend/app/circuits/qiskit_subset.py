"""Static AST positive-allowlist parser converting documented V1 Qiskit Python to Circuit IR.

SECURITY BOUNDARY:
- NEVER calls ``eval``, ``exec``, ``compile`` to bytecode, or ``importlib``.
- Uses ``ast.parse`` strictly as an inert syntax tree with hard character, line,
  node-count, and tree-depth bounds.
- Rejects any construct outside the explicit documented educational Qiskit subset
  with exact line/column diagnostics.
"""

from __future__ import annotations

import ast
import math
from dataclasses import dataclass
from typing import Any, Literal

from pydantic import BaseModel

from app.circuits.registry import get_gate_registry
from app.circuits.validator import validate_circuit_payload

MAX_SOURCE_BYTES = 16_384
MAX_SOURCE_LINES = 600
MAX_AST_NODES = 6_000
MAX_AST_DEPTH = 25

ExecutionMode = Literal["shot_based", "statevector", "validation_only"]


class SubsetSyntaxDiagnostic(BaseModel):
    """Structured diagnostic anchored to exact source coordinates."""

    code: str
    severity: Literal["error", "warning"] = "error"
    message: str
    line: int
    column: int
    end_line: int | None = None
    end_column: int | None = None
    unsupported_construct: str | None = None
    suggested_alternative: str | None = None


@dataclass(frozen=True)
class SubsetParseOutcome:
    """Result of static Qiskit-subset parsing + deterministic IR validation."""

    valid: bool
    circuit_name: str | None
    normalized_circuit: dict[str, Any] | None
    diagnostics: list[SubsetSyntaxDiagnostic]


def _make_diag(
    node: ast.AST | None,
    *,
    code: str,
    message: str,
    unsupported_construct: str | None = None,
    suggested_alternative: str | None = None,
    line: int | None = None,
    column: int | None = None,
) -> SubsetSyntaxDiagnostic:
    resolved_line = line if line is not None else getattr(node, "lineno", 1)
    raw_col = column if column is not None else getattr(node, "col_offset", 0) + 1
    end_line = getattr(node, "end_lineno", None)
    raw_end_col = getattr(node, "end_col_offset", None)
    end_col = raw_end_col + 1 if isinstance(raw_end_col, int) else None
    return SubsetSyntaxDiagnostic(
        code=code,
        severity="error",
        message=message,
        line=max(1, int(resolved_line)),
        column=max(1, int(raw_col)),
        end_line=max(1, int(end_line)) if isinstance(end_line, int) else None,
        end_column=end_col,
        unsupported_construct=unsupported_construct,
        suggested_alternative=suggested_alternative,
    )


def _measure_ast_bounds(tree: ast.AST) -> tuple[int, int]:
    """Return `(node_count, max_depth)` without unbounded recursion."""
    count = 0
    max_depth = 0
    stack: list[tuple[ast.AST, int]] = [(tree, 1)]
    while stack:
        current, depth = stack.pop()
        count += 1
        max_depth = max(max_depth, depth)
        for child in ast.iter_child_nodes(current):
            stack.append((child, depth + 1))
    return count, max_depth


def _eval_int_literal(node: ast.AST) -> int | None:
    """Strictly evaluate non-negative/signed integer literal nodes (never booleans)."""
    if isinstance(node, ast.Constant):
        if isinstance(node.value, bool) or not isinstance(node.value, int):
            return None
        return int(node.value)
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
        inner = _eval_int_literal(node.operand)
        if inner is None:
            return None
        return inner if isinstance(node.op, ast.UAdd) else -inner
    return None


def _eval_angle_ast(
    node: ast.AST,
    *,
    has_math_module: bool,
    imported_math_consts: set[str],
    depth: int = 0,
) -> float | None:
    """Safely evaluate finite numeric and `math.pi`/`pi` arithmetic expressions."""
    if depth > 16:
        return None
    if isinstance(node, ast.Constant):
        if isinstance(node.value, bool) or not isinstance(node.value, (int, float)):
            return None
        val = float(node.value)
        return val if math.isfinite(val) else None
    if isinstance(node, ast.Name):
        if node.id == "pi" and "pi" in imported_math_consts:
            return math.pi
        if node.id == "tau" and "tau" in imported_math_consts:
            return math.tau
        return None
    if isinstance(node, ast.Attribute) and isinstance(node.value, ast.Name):
        if has_math_module and node.value.id == "math":
            if node.attr == "pi":
                return math.pi
            if node.attr == "tau":
                return math.tau
        return None
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
        inner = _eval_angle_ast(
            node.operand,
            has_math_module=has_math_module,
            imported_math_consts=imported_math_consts,
            depth=depth + 1,
        )
        if inner is None:
            return None
        out = inner if isinstance(node.op, ast.UAdd) else -inner
        return out if math.isfinite(out) else None
    if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Add, ast.Sub, ast.Mult, ast.Div)):
        left = _eval_angle_ast(
            node.left,
            has_math_module=has_math_module,
            imported_math_consts=imported_math_consts,
            depth=depth + 1,
        )
        right = _eval_angle_ast(
            node.right,
            has_math_module=has_math_module,
            imported_math_consts=imported_math_consts,
            depth=depth + 1,
        )
        if left is None or right is None:
            return None
        if isinstance(node.op, ast.Add):
            out = left + right
        elif isinstance(node.op, ast.Sub):
            out = left - right
        elif isinstance(node.op, ast.Mult):
            out = left * right
        else:
            if right == 0.0:
                return None
            out = left / right
        return out if math.isfinite(out) else None
    return None


def parse_qiskit_subset_to_ir(
    source: str,
    *,
    max_qubits: int = 16,
    max_clbits: int = 16,
    max_operations: int = 500,
    max_payload_bytes: int = 131_072,
    fallback_name: str = "Code Lab Experiment",
) -> SubsetParseOutcome:
    """Convert documented V1 Qiskit Python code into Canonical Circuit IR v1 without execution."""
    if not isinstance(source, str) or not source.strip():
        return SubsetParseOutcome(
            valid=False,
            circuit_name=None,
            normalized_circuit=None,
            diagnostics=[
                _make_diag(
                    None,
                    code="SUBSET_EMPTY_SOURCE",
                    message="Enter supported Qiskit circuit code before converting or running.",
                    suggested_alternative=(
                        "Start with `from qiskit import QuantumCircuit` and "
                        "`qc = QuantumCircuit(2, 2)`."
                    ),
                    line=1,
                    column=1,
                )
            ],
        )

    encoded = source.encode("utf-8")
    if len(encoded) > MAX_SOURCE_BYTES:
        return SubsetParseOutcome(
            valid=False,
            circuit_name=None,
            normalized_circuit=None,
            diagnostics=[
                _make_diag(
                    None,
                    code="SUBSET_SOURCE_TOO_LARGE",
                    message=(
                        f"Source exceeds maximum length of {MAX_SOURCE_BYTES} UTF-8 bytes "
                        f"({len(encoded)} bytes provided)."
                    ),
                    suggested_alternative="Shorten the circuit program within 16 KiB.",
                    line=1,
                    column=1,
                )
            ],
        )

    line_count = source.count("\n") + 1
    if line_count > MAX_SOURCE_LINES:
        return SubsetParseOutcome(
            valid=False,
            circuit_name=None,
            normalized_circuit=None,
            diagnostics=[
                _make_diag(
                    None,
                    code="SUBSET_TOO_MANY_LINES",
                    message=(
                        f"Source exceeds maximum line count ({line_count} > {MAX_SOURCE_LINES})."
                    ),
                    suggested_alternative=f"Keep circuits under {MAX_SOURCE_LINES} lines.",
                    line=MAX_SOURCE_LINES,
                    column=1,
                )
            ],
        )

    try:
        tree = ast.parse(source, mode="exec")
    except SyntaxError as exc:
        return SubsetParseOutcome(
            valid=False,
            circuit_name=None,
            normalized_circuit=None,
            diagnostics=[
                _make_diag(
                    None,
                    code="PYTHON_SYNTAX_ERROR",
                    message=f"Python syntax error: {exc.msg}.",
                    unsupported_construct="invalid Python syntax",
                    suggested_alternative="Fix the syntax error at the highlighted location.",
                    line=exc.lineno or 1,
                    column=exc.offset or 1,
                )
            ],
        )

    node_count, max_depth = _measure_ast_bounds(tree)
    if node_count > MAX_AST_NODES or max_depth > MAX_AST_DEPTH:
        return SubsetParseOutcome(
            valid=False,
            circuit_name=None,
            normalized_circuit=None,
            diagnostics=[
                _make_diag(
                    tree,
                    code="SUBSET_AST_COMPLEXITY_EXCEEDED",
                    message=(
                        f"Source AST complexity ({node_count} nodes, depth {max_depth}) "
                        f"exceeds limits ({MAX_AST_NODES} nodes, depth {MAX_AST_DEPTH})."
                    ),
                    suggested_alternative="Simplify nested expressions and gate count.",
                    line=1,
                    column=1,
                )
            ],
        )

    registry = get_gate_registry()
    by_qiskit_method = {g.qiskit_method: g for g in registry.gates}
    has_qiskit_qc = False
    has_math_module = False
    imported_math_consts: set[str] = set()
    circuit_var_name: str | None = None
    num_qubits: int | None = None
    num_clbits: int = 0
    circuit_name: str = fallback_name
    operations: list[dict[str, Any]] = []
    diagnostics: list[SubsetSyntaxDiagnostic] = []

    for idx, stmt in enumerate(tree.body):
        # Allow optional module docstring at index 0.
        if (
            idx == 0
            and isinstance(stmt, ast.Expr)
            and isinstance(stmt.value, ast.Constant)
            and isinstance(stmt.value.value, str)
        ):
            continue

        if isinstance(stmt, ast.Import):
            for alias in stmt.names:
                if alias.name == "math" and (alias.asname is None or alias.asname == "math"):
                    has_math_module = True
                else:
                    diagnostics.append(
                        _make_diag(
                            stmt,
                            code="SUBSET_UNSUPPORTED_IMPORT",
                            message=(
                                f"Import '{alias.name}' is not allowed in the V1 Code Lab subset."
                            ),
                            unsupported_construct=f"import {alias.name}",
                            suggested_alternative=(
                                "Only `import math` and `from qiskit import QuantumCircuit` "
                                "are supported."
                            ),
                        )
                    )
            continue

        if isinstance(stmt, ast.ImportFrom):
            mod = stmt.module or ""
            if stmt.level != 0:
                diagnostics.append(
                    _make_diag(
                        stmt,
                        code="SUBSET_UNSUPPORTED_IMPORT",
                        message="Relative imports are not allowed in Code Lab.",
                        unsupported_construct="relative import",
                        suggested_alternative=(
                            "Use `from qiskit import QuantumCircuit` or `import math`."
                        ),
                    )
                )
                continue
            if mod == "qiskit":
                for alias in stmt.names:
                    if alias.name == "QuantumCircuit" and (
                        alias.asname is None or alias.asname == "QuantumCircuit"
                    ):
                        has_qiskit_qc = True
                    else:
                        diagnostics.append(
                            _make_diag(
                                stmt,
                                code="SUBSET_UNSUPPORTED_IMPORT",
                                message=(f"Unsupported symbol 'from qiskit import {alias.name}'."),
                                unsupported_construct=f"from qiskit import {alias.name}",
                                suggested_alternative=(
                                    "Only `from qiskit import QuantumCircuit` is supported."
                                ),
                            )
                        )
            elif mod == "math":
                for alias in stmt.names:
                    if alias.name in {"pi", "tau"} and (
                        alias.asname is None or alias.asname == alias.name
                    ):
                        imported_math_consts.add(alias.name)
                    else:
                        diagnostics.append(
                            _make_diag(
                                stmt,
                                code="SUBSET_UNSUPPORTED_IMPORT",
                                message=f"Unsupported symbol 'from math import {alias.name}'.",
                                unsupported_construct=f"from math import {alias.name}",
                                suggested_alternative="Use `import math` or `from math import pi`.",
                            )
                        )
            else:
                diagnostics.append(
                    _make_diag(
                        stmt,
                        code="SUBSET_UNSUPPORTED_IMPORT",
                        message=f"Module '{mod}' cannot be imported in Code Lab.",
                        unsupported_construct=f"from {mod} import ...",
                        suggested_alternative=(
                            "Only `from qiskit import QuantumCircuit` and `import math` "
                            "are supported."
                        ),
                    )
                )
            continue

        if isinstance(stmt, ast.Assign):
            if (
                len(stmt.targets) != 1
                or not isinstance(stmt.targets[0], ast.Name)
                or not isinstance(stmt.value, ast.Call)
            ):
                diagnostics.append(
                    _make_diag(
                        stmt,
                        code="SUBSET_UNSUPPORTED_ASSIGNMENT",
                        message=(
                            "Only a single `qc = QuantumCircuit(...)` assignment is supported."
                        ),
                        unsupported_construct="arbitrary variable assignment",
                        suggested_alternative=(
                            "Assign `qc = QuantumCircuit(num_qubits, num_clbits)` once."
                        ),
                    )
                )
                continue

            call = stmt.value
            if not (isinstance(call.func, ast.Name) and call.func.id == "QuantumCircuit"):
                diagnostics.append(
                    _make_diag(
                        stmt,
                        code="SUBSET_UNSUPPORTED_CALL",
                        message="Variables may only be assigned from `QuantumCircuit(...)`.",
                        unsupported_construct="arbitrary constructor assignment",
                        suggested_alternative="Use `qc = QuantumCircuit(num_qubits, num_clbits)`.",
                    )
                )
                continue

            if not has_qiskit_qc:
                diagnostics.append(
                    _make_diag(
                        stmt,
                        code="SUBSET_MISSING_IMPORT",
                        message=(
                            "`QuantumCircuit` must be imported via "
                            "`from qiskit import QuantumCircuit`."
                        ),
                        suggested_alternative=(
                            "Add `from qiskit import QuantumCircuit` before constructing "
                            "the circuit."
                        ),
                    )
                )
                continue

            if circuit_var_name is not None:
                diagnostics.append(
                    _make_diag(
                        stmt,
                        code="SUBSET_MULTIPLE_CIRCUITS",
                        message=(
                            "Only one `QuantumCircuit` instance per program is supported "
                            "in V1 Code Lab."
                        ),
                        unsupported_construct="multiple QuantumCircuit constructions",
                        suggested_alternative="Build one circuit per Code Lab experiment.",
                    )
                )
                continue

            if len(call.args) not in (1, 2):
                diagnostics.append(
                    _make_diag(
                        call,
                        code="SUBSET_INVALID_CONSTRUCTOR",
                        message=(
                            "`QuantumCircuit(...)` requires 1 or 2 integer positional "
                            "arguments `(num_qubits[, num_clbits])`."
                        ),
                        suggested_alternative="Example: `qc = QuantumCircuit(2, 2)`.",
                    )
                )
                continue

            parsed_q = _eval_int_literal(call.args[0])
            parsed_c = _eval_int_literal(call.args[1]) if len(call.args) == 2 else 0
            if parsed_q is None or (len(call.args) == 2 and parsed_c is None):
                diagnostics.append(
                    _make_diag(
                        call,
                        code="SUBSET_NONLITERAL_REGISTER",
                        message=(
                            "Qubit and classical bit counts in `QuantumCircuit(...)` "
                            "must be integer literals."
                        ),
                        suggested_alternative=(
                            "Pass literal integers such as `QuantumCircuit(2, 2)`."
                        ),
                    )
                )
                continue

            bad_kw = False
            for kw in call.keywords:
                if kw.arg == "name":
                    if isinstance(kw.value, ast.Constant) and isinstance(kw.value.value, str):
                        trimmed_name = kw.value.value.strip()
                        if trimmed_name:
                            circuit_name = trimmed_name[:120]
                    else:
                        diagnostics.append(
                            _make_diag(
                                kw.value,
                                code="SUBSET_INVALID_CONSTRUCTOR_NAME",
                                message=(
                                    "`QuantumCircuit(..., name=...)` must use a string literal."
                                ),
                                suggested_alternative='Use `name="My Circuit"`.',
                            )
                        )
                        bad_kw = True
                else:
                    diagnostics.append(
                        _make_diag(
                            kw,
                            code="SUBSET_UNSUPPORTED_CONSTRUCTOR_ARG",
                            message=(
                                "Unsupported `QuantumCircuit` keyword argument "
                                f"'{kw.arg or '**kwargs'}'."
                            ),
                            unsupported_construct=f"QuantumCircuit(..., {kw.arg}=...)",
                            suggested_alternative=(
                                'Only optional `name="..."` keyword argument is supported.'
                            ),
                        )
                    )
                    bad_kw = True
            if bad_kw:
                continue

            circuit_var_name = stmt.targets[0].id
            num_qubits = parsed_q
            num_clbits = parsed_c if parsed_c is not None else 0
            continue

        if isinstance(stmt, ast.Expr) and isinstance(stmt.value, ast.Call):
            call = stmt.value
            if not (
                isinstance(call.func, ast.Attribute)
                and isinstance(call.func.value, ast.Name)
                and circuit_var_name is not None
                and call.func.value.id == circuit_var_name
            ):
                fn_label = ast.unparse(call.func) if hasattr(ast, "unparse") else "call"
                diagnostics.append(
                    _make_diag(
                        stmt,
                        code="SUBSET_UNSUPPORTED_CALL",
                        message=(
                            f"Unsupported call `{fn_label}(...)`. Only direct gate methods on the "
                            "constructed `QuantumCircuit` instance are supported."
                        ),
                        unsupported_construct=fn_label,
                        suggested_alternative=(
                            f"Call supported methods like `{circuit_var_name or 'qc'}.h(0)` or "
                            f"`{circuit_var_name or 'qc'}.cx(0, 1)`."
                        ),
                    )
                )
                continue

            if call.keywords:
                diagnostics.append(
                    _make_diag(
                        call,
                        code="SUBSET_UNSUPPORTED_KEYWORD_ARGS",
                        message=(
                            "Gate method calls do not support keyword arguments in the V1 subset."
                        ),
                        unsupported_construct="keyword argument on gate call",
                        suggested_alternative=(
                            "Use positional arguments (e.g. `qc.rx(math.pi / 4, 0)`)."
                        ),
                    )
                )
                continue

            method = call.func.attr
            gate_def = by_qiskit_method.get(method)
            if gate_def is None:
                alt = (
                    "Use explicit `qc.measure(q, c)` calls."
                    if method == "measure_all"
                    else f"Supported methods: {', '.join(sorted(by_qiskit_method))}."
                )
                diagnostics.append(
                    _make_diag(
                        call,
                        code="SUBSET_UNSUPPORTED_METHOD",
                        message=(
                            f"Method `{circuit_var_name}.{method}(...)` is not part of "
                            "the supported V1 Qiskit subset."
                        ),
                        unsupported_construct=f"{circuit_var_name}.{method}(...)",
                        suggested_alternative=alt,
                    )
                )
                continue

            expected_arg_count = gate_def.num_params + gate_def.num_qubits + gate_def.num_clbits
            if len(call.args) != expected_arg_count:
                diagnostics.append(
                    _make_diag(
                        call,
                        code="SUBSET_INVALID_ARITY",
                        message=(
                            f"`{circuit_var_name}.{method}(...)` expects {expected_arg_count} "
                            f"argument(s), got {len(call.args)}."
                        ),
                        suggested_alternative=(
                            f"Pass {expected_arg_count} argument(s) to `{method}`."
                        ),
                    )
                )
                continue

            params: list[float] = []
            qubits: list[int] = []
            clbits: list[int] = []
            bad_arg = False

            arg_idx = 0
            for _ in range(gate_def.num_params):
                theta = _eval_angle_ast(
                    call.args[arg_idx],
                    has_math_module=has_math_module,
                    imported_math_consts=imported_math_consts,
                )
                if theta is None:
                    diagnostics.append(
                        _make_diag(
                            call.args[arg_idx],
                            code="SUBSET_UNSUPPORTED_EXPRESSION",
                            message=(
                                "Rotation angle must be a finite numeric or "
                                "`math.pi`/`pi` arithmetic expression."
                            ),
                            unsupported_construct="dynamic parameter expression",
                            suggested_alternative=(
                                "Example: `math.pi / 4`, `-0.5`, or `1.5707963267948966`."
                            ),
                        )
                    )
                    bad_arg = True
                    break
                params.append(theta)
                arg_idx += 1
            if bad_arg:
                continue

            for _ in range(gate_def.num_qubits):
                q_idx = _eval_int_literal(call.args[arg_idx])
                if q_idx is None:
                    diagnostics.append(
                        _make_diag(
                            call.args[arg_idx],
                            code="SUBSET_NONLITERAL_WIRE",
                            message="Qubit operand must be an integer literal.",
                            unsupported_construct="non-literal qubit index",
                            suggested_alternative="Use literal integers such as `0` or `1`.",
                        )
                    )
                    bad_arg = True
                    break
                qubits.append(q_idx)
                arg_idx += 1
            if bad_arg:
                continue

            for _ in range(gate_def.num_clbits):
                c_idx = _eval_int_literal(call.args[arg_idx])
                if c_idx is None:
                    diagnostics.append(
                        _make_diag(
                            call.args[arg_idx],
                            code="SUBSET_NONLITERAL_WIRE",
                            message="Classical bit operand must be an integer literal.",
                            unsupported_construct="non-literal classical bit index",
                            suggested_alternative="Use literal integers such as `0` or `1`.",
                        )
                    )
                    bad_arg = True
                    break
                clbits.append(c_idx)
                arg_idx += 1
            if bad_arg:
                continue

            operations.append(
                {
                    "id": f"op-{len(operations) + 1}",
                    "gate": gate_def.id,
                    "qubits": qubits,
                    "clbits": clbits,
                    "params": params,
                }
            )
            continue

        # Any other top-level Python statement is explicitly unsupported.
        stmt_kind = type(stmt).__name__
        diagnostics.append(
            _make_diag(
                stmt,
                code="SUBSET_UNSUPPORTED_STATEMENT",
                message=(
                    f"Statement `{stmt_kind}` is outside the V1 Code Lab subset; arbitrary Python "
                    "control flow, loops, functions, and runtime constructs are not executed."
                ),
                unsupported_construct=stmt_kind,
                suggested_alternative=(
                    "Write sequential imports, one `QuantumCircuit(...)`, "
                    "and direct gate/measure calls."
                ),
            )
        )

    if circuit_var_name is None and not diagnostics:
        diagnostics.append(
            _make_diag(
                None,
                code="SUBSET_MISSING_CIRCUIT",
                message="No `QuantumCircuit(...)` construction was found.",
                suggested_alternative=(
                    "Add `from qiskit import QuantumCircuit` and `qc = QuantumCircuit(2, 2)`."
                ),
                line=1,
                column=1,
            )
        )

    if diagnostics or num_qubits is None:
        return SubsetParseOutcome(
            valid=False,
            circuit_name=None,
            normalized_circuit=None,
            diagnostics=diagnostics,
        )

    raw_ir: dict[str, Any] = {
        "schema_version": "1.0",
        "name": circuit_name,
        "num_qubits": num_qubits,
        "num_clbits": num_clbits,
        "operations": operations,
    }
    validation, canonical = validate_circuit_payload(
        raw_ir,
        max_qubits=max_qubits,
        max_clbits=max_clbits,
        max_operations=max_operations,
        max_payload_bytes=max_payload_bytes,
    )
    if not validation.valid or canonical is None or validation.normalized_circuit is None:
        mapped = [
            SubsetSyntaxDiagnostic(
                code=d.code,
                severity="error" if d.severity == "error" else "warning",
                message=d.message,
                line=1,
                column=1,
                suggested_alternative=d.suggested_action,
            )
            for d in validation.diagnostics
            if d.severity == "error"
        ]
        return SubsetParseOutcome(
            valid=False,
            circuit_name=None,
            normalized_circuit=None,
            diagnostics=mapped,
        )

    return SubsetParseOutcome(
        valid=True,
        circuit_name=canonical.name,
        normalized_circuit=validation.normalized_circuit,
        diagnostics=[],
    )


def has_mid_circuit_measurement(circuit: dict[str, Any]) -> bool:
    """Return True when any operation follows a MEASURE instruction in circuit order."""
    seen_measure = False
    for op in circuit.get("operations", []):
        gate = op.get("gate")
        if gate == "MEASURE":
            seen_measure = True
        elif seen_measure:
            return True
    return False


def has_any_measurement(circuit: dict[str, Any]) -> bool:
    """Return True when the circuit includes at least one MEASURE operation."""
    return any(op.get("gate") == "MEASURE" for op in circuit.get("operations", []))


def check_execution_mode_compatibility(
    circuit: dict[str, Any],
    *,
    mode: ExecutionMode,
    shots: int | None,
    statevector_max_qubits: int = 12,
    pre_measurement_statevector: bool = False,
) -> tuple[str, str] | None:
    """Validate execution-mode preconditions deterministically before queuing/running."""
    num_qubits = int(circuit.get("num_qubits", 0))
    num_clbits = int(circuit.get("num_clbits", 0))
    any_meas = has_any_measurement(circuit)

    if mode == "validation_only":
        return None

    if mode == "shot_based":
        if shots is None or shots < 1 or shots > 8192:
            return (
                "INVALID_SHOT_CONFIGURATION",
                "Shot-based simulation requires `shots` between 1 and 8192.",
            )
        if num_clbits < 1 or not any_meas:
            return (
                "INVALID_MEASUREMENT_MAPPING",
                (
                    "Shot-based simulation requires at least one classical bit and explicit "
                    "measurement (`MEASURE`) operation. Quriosity does not silently insert "
                    "measurements."
                ),
            )
        return None

    if mode == "statevector":
        if num_qubits > statevector_max_qubits:
            return (
                "STATEVECTOR_QUBIT_LIMIT_EXCEEDED",
                (
                    f"Statevector simulation supports up to {statevector_max_qubits} qubits "
                    f"({2**statevector_max_qubits} amplitudes within 512 KiB); "
                    f"this circuit has {num_qubits} qubits. Use shot-based mode instead."
                ),
            )
        if has_mid_circuit_measurement(circuit):
            return (
                "STATEVECTOR_MID_CIRCUIT_MEASUREMENT_UNSUPPORTED",
                (
                    "Pure statevector simulation cannot execute mid-circuit measurements followed "
                    "by unitary gates because measurements collapse the state non-unitarily. "
                    "Use shot-based mode or inspect a pure pre-measurement circuit."
                ),
            )
        if any_meas and not pre_measurement_statevector:
            return (
                "STATEVECTOR_TERMINAL_MEASUREMENT_OPT_IN_REQUIRED",
                (
                    "This circuit ends with measurements. Enable explicit pre-measurement "
                    "statevector inspection to view the pure quantum state before terminal "
                    "measurements, or switch to shot-based mode."
                ),
            )
        return None

    return ("UNSUPPORTED_EXECUTION_MODE", f"Unsupported execution mode: {mode!r}.")
