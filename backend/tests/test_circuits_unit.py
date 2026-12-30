"""Unit tests for Canonical Circuit IR v1 registry, deterministic validator, and Qiskit codegen."""

from __future__ import annotations

import ast
import json
import math
from pathlib import Path

from fastapi.testclient import TestClient

from app.circuits.qiskit_codegen import build_safe_python_filename, generate_qiskit_code
from app.circuits.registry import get_gate_registry
from app.circuits.validator import (
    serialize_canonical_circuit,
    validate_circuit_payload,
)
from app.core.config import Settings
from app.main import create_app

REPO_ROOT = Path(__file__).resolve().parents[2]
FIXTURES_DIR = REPO_ROOT / "shared" / "circuit-ir" / "fixtures"


def _extract_qiskit_calls(source: str) -> tuple[ast.Call, list[tuple[str, list[object]]]]:
    """Parse generated Qiskit Python source via AST and extract constructor + qc.<op> calls."""
    tree = ast.parse(source)
    ctor_call: ast.Call | None = None
    op_calls: list[tuple[str, list[object]]] = []

    for node in tree.body:
        if (
            isinstance(node, ast.Assign)
            and len(node.targets) == 1
            and isinstance(node.targets[0], ast.Name)
            and node.targets[0].id == "qc"
            and isinstance(node.value, ast.Call)
        ):
            ctor_call = node.value
        elif (
            isinstance(node, ast.Expr)
            and isinstance(node.value, ast.Call)
            and isinstance(node.value.func, ast.Attribute)
            and isinstance(node.value.func.value, ast.Name)
            and node.value.func.value.id == "qc"
        ):
            args: list[object] = []
            for arg in node.value.args:
                if isinstance(arg, ast.Constant):
                    args.append(arg.value)
                elif isinstance(arg, ast.UnaryOp) and isinstance(arg.op, ast.USub):
                    if isinstance(arg.operand, ast.Constant) and isinstance(
                        arg.operand.value, (int, float)
                    ):
                        args.append(-arg.operand.value)
                    else:
                        args.append(ast.unparse(arg))
                else:
                    args.append(ast.unparse(arg))
            op_calls.append((node.value.func.attr, args))

    assert ctor_call is not None
    return ctor_call, op_calls


def test_shared_gate_registry_matches_required_phase2_operations() -> None:
    registry = get_gate_registry()
    assert registry.schema_version == "1.0"
    assert list(registry.by_id.keys()) == [
        "X",
        "Y",
        "Z",
        "H",
        "S",
        "T",
        "RX",
        "RY",
        "RZ",
        "CX",
        "CZ",
        "SWAP",
        "CCX",
        "MEASURE",
    ]
    assert registry.by_id["CX"].num_qubits == 2
    assert registry.by_id["CX"].control_count == 1
    assert registry.by_id["CX"].target_count == 1
    assert registry.by_id["CCX"].num_qubits == 3
    assert registry.by_id["CCX"].control_count == 2
    assert registry.by_id["MEASURE"].num_clbits == 1
    assert registry.by_id["RX"].param_units == "radians"


def test_shared_valid_and_invalid_circuit_fixtures_match_manifest() -> None:
    manifest = json.loads((FIXTURES_DIR / "manifest.json").read_text(encoding="utf-8"))
    assert len(manifest["valid"]) >= 12
    assert len(manifest["invalid"]) >= 15

    for slug, rel_path in manifest["valid"].items():
        payload = json.loads((FIXTURES_DIR / rel_path).read_text(encoding="utf-8"))
        res, canonical = validate_circuit_payload(payload)
        assert res.valid is True, f"Valid fixture {slug} failed: {res.diagnostics}"
        assert canonical is not None
        assert res.error_count == 0
        # Deterministic idempotent round-trip serialization.
        assert res.normalized_circuit == serialize_canonical_circuit(canonical)
        res_roundtrip, canonical_rt = validate_circuit_payload(res.normalized_circuit)
        assert res_roundtrip.valid is True
        assert canonical_rt == canonical

    for slug, entry in manifest["invalid"].items():
        payload = json.loads((FIXTURES_DIR / entry["path"]).read_text(encoding="utf-8"))
        res, canonical = validate_circuit_payload(payload)
        assert res.valid is False, f"Invalid fixture {slug} unexpectedly passed."
        assert canonical is None
        codes = {d.code for d in res.diagnostics if d.severity == "error"}
        assert entry["expected_code"] in codes, (
            f"{slug}: expected {entry['expected_code']} in {codes}"
        )


def test_validator_rejects_in_memory_non_finite_floats_and_distinguishes_warnings() -> None:
    for bad_val in (math.nan, math.inf, -math.inf):
        res, canonical = validate_circuit_payload(
            {
                "schema_version": "1.0",
                "name": "Bad Float",
                "num_qubits": 1,
                "num_clbits": 0,
                "operations": [{"id": "op-1", "gate": "RX", "qubits": [0], "params": [bad_val]}],
            }
        )
        assert res.valid is False
        assert canonical is None
        assert any(d.code == "CIRCUIT_NON_FINITE_PARAM" for d in res.diagnostics)

    # Unmeasured circuit is valid and emits info note without blocking errors.
    unmeasured_res, unmeasured_canon = validate_circuit_payload(
        {
            "schema_version": "1.0",
            "name": "Statevector Only",
            "num_qubits": 2,
            "num_clbits": 0,
            "operations": [{"id": "op-1", "gate": "H", "qubits": [0], "params": []}],
        }
    )
    assert unmeasured_res.valid is True
    assert unmeasured_canon is not None
    assert unmeasured_res.error_count == 0
    assert unmeasured_res.warning_count == 0
    assert any(
        d.code == "CIRCUIT_NO_MEASUREMENTS" and d.severity == "info"
        for d in unmeasured_res.diagnostics
    )

    # Mid-circuit gate + clbit overwrite emit warnings while staying valid.
    repeated = json.loads(
        (FIXTURES_DIR / "valid" / "repeated-operations.json").read_text(encoding="utf-8")
    )
    rep_res, _ = validate_circuit_payload(repeated)
    assert rep_res.valid is True
    rep_codes = {d.code for d in rep_res.diagnostics if d.severity == "warning"}
    assert "CIRCUIT_CLBIT_OVERWRITE" in rep_codes
    assert "CIRCUIT_MID_CIRCUIT_OPERATION" in rep_codes


def test_deterministic_qiskit_codegen_ast_and_instruction_parity() -> None:
    all_gates_circuit = {
        "schema_version": "1.0",
        "name": 'All Gates "; import os; #',
        "num_qubits": 4,
        "num_clbits": 2,
        "operations": [
            {"id": "g1", "gate": "X", "qubits": [0], "params": []},
            {"id": "g2", "gate": "Y", "qubits": [1], "params": []},
            {"id": "g3", "gate": "Z", "qubits": [2], "params": []},
            {"id": "g4", "gate": "H", "qubits": [0], "params": []},
            {"id": "g5", "gate": "S", "qubits": [1], "params": []},
            {"id": "g6", "gate": "T", "qubits": [2], "params": []},
            {"id": "g7", "gate": "RX", "qubits": [0], "params": [math.pi / 2]},
            {"id": "g8", "gate": "RY", "qubits": [1], "params": [-math.pi / 4]},
            {"id": "g9", "gate": "RZ", "qubits": [2], "params": [0.75]},
            {"id": "g10", "gate": "CX", "qubits": [3, 0], "params": []},
            {"id": "g11", "gate": "CZ", "qubits": [2, 1], "params": []},
            {"id": "g12", "gate": "SWAP", "qubits": [0, 3], "params": []},
            {"id": "g13", "gate": "CCX", "qubits": [3, 1, 2], "params": []},
            {"id": "g14", "gate": "MEASURE", "qubits": [2], "clbits": [1], "params": []},
            {"id": "g15", "gate": "MEASURE", "qubits": [0], "clbits": [0], "params": []},
        ],
    }
    val_res, canonical = validate_circuit_payload(all_gates_circuit)
    assert val_res.valid is True
    assert canonical is not None

    code_1 = generate_qiskit_code(canonical)
    code_2 = generate_qiskit_code(canonical)
    assert code_1 == code_2  # strictly deterministic
    assert "import os" not in code_1.replace('"; import os; #', "")
    assert build_safe_python_filename(canonical.name).endswith(".py")

    ctor, ops = _extract_qiskit_calls(code_1)
    assert [ast.literal_eval(arg) for arg in ctor.args] == [4, 2]
    assert ops == [
        ("x", [0]),
        ("y", [1]),
        ("z", [2]),
        ("h", [0]),
        ("s", [1]),
        ("t", [2]),
        ("rx", ["math.pi / 2", 0]),
        ("ry", ["-math.pi / 4", 1]),
        ("rz", [0.75, 2]),
        ("cx", [3, 0]),
        ("cz", [2, 1]),
        ("swap", [0, 3]),
        ("ccx", [3, 1, 2]),
        ("measure", [2, 1]),
        ("measure", [0, 0]),
    ]

    # Zero classical bits omits classical register size and adds zero unintended measurements.
    zero_c_res, zero_c = validate_circuit_payload(
        json.loads((FIXTURES_DIR / "valid" / "rotation.json").read_text(encoding="utf-8"))
    )
    assert zero_c_res.valid is True and zero_c is not None
    zero_code = generate_qiskit_code(zero_c)
    zero_ctor, zero_ops = _extract_qiskit_calls(zero_code)
    assert [ast.literal_eval(arg) for arg in zero_ctor.args] == [2]
    assert all(method != "measure" for method, _ in zero_ops)


def test_public_validate_and_codegen_endpoints_use_standard_envelope() -> None:
    app = create_app(settings=Settings(_env_file=None, database_required=False, database_url=None))
    bell = json.loads((FIXTURES_DIR / "valid" / "bell-state.json").read_text(encoding="utf-8"))
    bad = json.loads(
        (FIXTURES_DIR / "invalid" / "duplicate-operands.json").read_text(encoding="utf-8")
    )

    with TestClient(app) as client:
        r_ok = client.post("/api/v1/circuits/validate", json={"circuit": bell})
        assert r_ok.status_code == 200
        body_ok = r_ok.json()
        assert body_ok["error"] is None
        assert body_ok["meta"]["request_id"]
        assert body_ok["data"]["valid"] is True
        assert body_ok["data"]["summary"]["depth"] == 3

        r_bad = client.post("/api/v1/circuits/validate", json={"circuit": bad})
        assert r_bad.status_code == 200
        assert r_bad.json()["data"]["valid"] is False
        assert r_bad.json()["data"]["diagnostics"][0]["code"] == "CIRCUIT_DUPLICATE_QUBIT_OPERAND"

        r_code = client.post("/api/v1/circuits/to-qiskit", json={"circuit": bell})
        assert r_code.status_code == 200
        assert "qc.cx(0, 1)" in r_code.json()["data"]["code"]

        r_code_bad = client.post("/api/v1/circuits/to-qiskit", json={"circuit": bad})
        assert r_code_bad.status_code == 422
        assert r_code_bad.json()["error"]["code"] == "CIRCUIT_VALIDATION_FAILED"


def test_qiskit_codegen_preserves_exact_float_precision_and_pi_identities() -> None:
    """Symbolic pi shortcuts apply strictly for exact float64 equality; other floats round-trip."""
    exact_near_boundary = [
        ("exact_pi", math.pi, "math.pi"),
        ("pi_plus_small_delta", 3.141592653590293, None),
        ("pi_plus_1e_14", math.pi + 1e-14, None),
        ("pi_minus_1e_14", math.pi - 1e-14, None),
        ("exact_half_pi", math.pi / 2, "math.pi / 2"),
        ("half_pi_perturbed", math.pi / 2 + 1e-13, None),
        ("neg_decimal", -0.125, None),
        ("tiny_nonzero", 1e-12, None),
        ("tiny_neg", -1e-15, None),
        ("signed_neg_zero", -0.0, None),
    ]

    ops = [
        {
            "id": f"rz_{idx}",
            "gate": "RZ",
            "qubits": [0],
            "params": [val],
        }
        for idx, (_, val, _) in enumerate(exact_near_boundary)
    ]
    payload = {
        "schema_version": "1.0",
        "name": "Rotation Precision Check",
        "num_qubits": 1,
        "num_clbits": 0,
        "operations": ops,
    }
    res, model = validate_circuit_payload(payload)
    assert res.valid is True and model is not None
    serialized_dict = serialize_canonical_circuit(model)
    assert serialized_dict["operations"][-1]["params"][0] == 0.0
    assert not math.copysign(1.0, serialized_dict["operations"][-1]["params"][0]) < 0

    code = generate_qiskit_code(model)
    _, parsed_ops = _extract_qiskit_calls(code)
    assert len(parsed_ops) == len(exact_near_boundary)

    ns = {"math": math}
    for (label, expected_val, expected_expr), (method, args) in zip(
        exact_near_boundary, parsed_ops, strict=True
    ):
        assert method == "rz"
        expr_or_num = args[0]
        if expected_expr is not None:
            assert expr_or_num == expected_expr, label
            evaluated = eval(str(expr_or_num), {"__builtins__": {}}, ns)  # noqa: S307
        else:
            assert not (isinstance(expr_or_num, str) and "math.pi" in expr_or_num), label
            evaluated = (
                float(expr_or_num)
                if isinstance(expr_or_num, (int, float))
                else eval(str(expr_or_num), {"__builtins__": {}}, ns)
            )  # noqa: S307
        target = 0.0 if expected_val == 0.0 else float(expected_val)
        assert evaluated == target, f"{label}: {evaluated!r} != {target!r}"
