"""Offline unit tests for Code Lab Qiskit-subset AST parser, code artifacts, and queue guards."""

from __future__ import annotations

import ast
import json
import sys
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from worker.sandbox import run_in_sandbox

from app.circuits.qiskit_codegen import generate_qiskit_code
from app.circuits.qiskit_subset import (
    check_execution_mode_compatibility,
    parse_qiskit_subset_to_ir,
)
from app.circuits.validator import validate_circuit_payload
from app.core.config import Settings
from app.main import create_app
from app.schemas.artifacts import CodeExperimentPayload, CreateArtifactRequest

REPO_ROOT = Path(__file__).resolve().parents[2]
VALID_FIXTURES_DIR = REPO_ROOT / "shared" / "circuit-ir" / "fixtures" / "valid"
BACKEND_APP_DIR = REPO_ROOT / "backend" / "app"


def test_fastapi_backend_never_imports_qiskit_or_aer() -> None:
    """ADR-003/ADR-008: FastAPI control plane must never import qiskit or qiskit_aer."""
    assert "qiskit" not in sys.modules
    assert "qiskit_aer" not in sys.modules
    for py_file in BACKEND_APP_DIR.rglob("*.py"):
        tree = ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    assert not alias.name.startswith("qiskit"), (
                        f"Forbidden qiskit import in {py_file}: {alias.name}"
                    )
            elif isinstance(node, ast.ImportFrom) and node.module:
                assert not node.module.startswith("qiskit"), (
                    f"Forbidden qiskit import in {py_file}: {node.module}"
                )


def test_production_settings_require_docker_runner_backend() -> None:
    with pytest.raises(ValueError, match="WORKER_RUNNER_BACKEND"):
        Settings(
            _env_file=None,
            app_env="production",
            database_required=True,
            database_url="postgresql+asyncpg://user:pass@host/db?sslmode=require",
            database_url_direct="postgresql+asyncpg://user:pass@host/db?sslmode=require",
            jwt_secret_key="a" * 64,
            cookie_secure=True,
            worker_runner_backend="restricted_subprocess",
        )


def test_docker_sandbox_fails_closed_when_docker_missing() -> None:
    import asyncio

    with patch("worker.sandbox.shutil.which", return_value=None):
        outcome = asyncio.run(
            run_in_sandbox(
                {"job_id": "test", "circuit": {"num_qubits": 1, "num_clbits": 0, "operations": []}},
                backend="docker",
                docker_image="quriosity-worker-runner:latest",
                wall_time_seconds=5.0,
                memory_mb=512,
                max_result_bytes=524_288,
            )
        )
    assert outcome.status == "failed"
    assert outcome.error_code == "WORKER_UNAVAILABLE"
    assert outcome.isolation_level == "docker_unavailable"


def test_curated_code_lab_examples_all_parse_cleanly(client: TestClient) -> None:
    resp = client.get("/api/v1/code-lab/examples")
    assert resp.status_code == 200
    payload = resp.json()["data"]
    assert payload["schema_version"] == "1.0"
    examples = payload["examples"]
    assert len(examples) >= 10
    for item in examples:
        parsed = parse_qiskit_subset_to_ir(item["source"], fallback_name=item["title"])
        assert parsed.valid is True, f"Example {item['id']} failed parse: {parsed.diagnostics}"
        assert parsed.normalized_circuit is not None


def test_ir_to_qiskit_python_to_subset_round_trip_all_valid_fixtures() -> None:
    fixture_paths = sorted(VALID_FIXTURES_DIR.glob("*.json"))
    assert len(fixture_paths) >= 12
    for path in fixture_paths:
        raw = json.loads(path.read_text(encoding="utf-8"))
        val, canonical = validate_circuit_payload(raw)
        assert val.valid and canonical is not None and val.normalized_circuit is not None
        py_source = generate_qiskit_code(canonical)
        outcome = parse_qiskit_subset_to_ir(py_source, fallback_name=canonical.name)
        assert outcome.valid is True, f"{path.name} failed round-trip: {outcome.diagnostics}"
        assert outcome.normalized_circuit is not None
        assert outcome.normalized_circuit["num_qubits"] == canonical.num_qubits
        assert outcome.normalized_circuit["num_clbits"] == canonical.num_clbits
        orig_ops = [
            (op["gate"], op["qubits"], op.get("clbits", []), op.get("params", []))
            for op in val.normalized_circuit["operations"]
        ]
        round_ops = [
            (op["gate"], op["qubits"], op.get("clbits", []), op.get("params", []))
            for op in outcome.normalized_circuit["operations"]
        ]
        assert round_ops == orig_ops, f"Mismatch on fixture {path.name}"


@pytest.mark.parametrize(
    ("label", "source", "expected_code"),
    [
        (
            "eval_blocked",
            "from qiskit import QuantumCircuit\nqc = QuantumCircuit(1, 1)\neval('1+1')\n",
            "SUBSET_UNSUPPORTED_CALL",
        ),
        (
            "exec_blocked",
            "from qiskit import QuantumCircuit\nqc = QuantumCircuit(1, 1)\nexec('pass')\n",
            "SUBSET_UNSUPPORTED_CALL",
        ),
        (
            "import_os_blocked",
            "import os\nfrom qiskit import QuantumCircuit\nqc = QuantumCircuit(1)\n",
            "SUBSET_UNSUPPORTED_IMPORT",
        ),
        (
            "import_aer_blocked",
            "from qiskit import QuantumCircuit\nfrom qiskit_aer import AerSimulator\n"
            "qc = QuantumCircuit(1)\n",
            "SUBSET_UNSUPPORTED_IMPORT",
        ),
        (
            "for_loop_blocked",
            "from qiskit import QuantumCircuit\nqc = QuantumCircuit(2)\n"
            "for i in range(2):\n    qc.h(i)\n",
            "SUBSET_UNSUPPORTED_STATEMENT",
        ),
        (
            "function_def_blocked",
            "from qiskit import QuantumCircuit\ndef build():\n    return QuantumCircuit(1)\n",
            "SUBSET_UNSUPPORTED_STATEMENT",
        ),
        (
            "measure_all_blocked",
            "from qiskit import QuantumCircuit\nqc = QuantumCircuit(1, 1)\nqc.measure_all()\n",
            "SUBSET_UNSUPPORTED_METHOD",
        ),
        (
            "non_literal_wire_blocked",
            "from qiskit import QuantumCircuit\nqc = QuantumCircuit(1, 1)\nqc.h(0 + 1 - 1)\n",
            "SUBSET_NONLITERAL_WIRE",
        ),
        (
            "dynamic_angle_blocked",
            "import math\nfrom qiskit import QuantumCircuit\nqc = QuantumCircuit(1)\n"
            "qc.rx(math.sin(0.5), 0)\n",
            "SUBSET_UNSUPPORTED_EXPRESSION",
        ),
        (
            "keyword_arg_gate_blocked",
            "from qiskit import QuantumCircuit\nqc = QuantumCircuit(1)\nqc.h(qubit=0)\n",
            "SUBSET_UNSUPPORTED_KEYWORD_ARGS",
        ),
        (
            "multiple_circuits_blocked",
            "from qiskit import QuantumCircuit\nqc1 = QuantumCircuit(1)\nqc2 = QuantumCircuit(1)\n",
            "SUBSET_MULTIPLE_CIRCUITS",
        ),
        (
            "syntax_error_reported",
            "from qiskit import QuantumCircuit\nqc = QuantumCircuit(1\n",
            "PYTHON_SYNTAX_ERROR",
        ),
    ],
)
def test_adversarial_and_unsupported_qiskit_subset_rejected_with_line_column(
    client: TestClient,
    label: str,
    source: str,
    expected_code: str,
) -> None:
    resp = client.post("/api/v1/circuits/from-qiskit-subset", json={"source": source})
    assert resp.status_code == 200, label
    data = resp.json()["data"]
    assert data["valid"] is False, label
    assert data["parsed_circuit"] is None
    assert len(data["diagnostics"]) >= 1
    first = data["diagnostics"][0]
    assert first["code"] == expected_code
    assert first["line"] >= 1
    assert first["column"] >= 1
    assert "eval(" not in repr(data["diagnostics"]) or label == "eval_blocked"


def test_qiskit_subset_pi_math_expressions_and_name(client: TestClient) -> None:
    source = (
        "from math import pi\n"
        "from qiskit import QuantumCircuit\n"
        'qc = QuantumCircuit(2, 2, name="Angle Lab")\n'
        "qc.rx(pi / 4, 0)\n"
        "qc.rz(-2 * pi / 3, 1)\n"
        "qc.measure(0, 0)\n"
        "qc.measure(1, 1)\n"
    )
    resp = client.post("/api/v1/circuits/from-qiskit-subset", json={"source": source})
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["valid"] is True
    assert data["circuit_name"] == "Angle Lab"
    assert len(data["parsed_circuit"]["operations"]) == 4


def test_qiskit_subset_enforces_line_count_and_nesting_bounds() -> None:
    too_many_lines = "from qiskit import QuantumCircuit\nqc = QuantumCircuit(1)\n" + "\n" * 605
    outcome = parse_qiskit_subset_to_ir(too_many_lines)
    assert outcome.valid is False
    assert outcome.diagnostics[0].code == "SUBSET_TOO_MANY_LINES"

    deep_expr = "1"
    for _ in range(30):
        deep_expr = f"({deep_expr} + 1)"
    deep_src = f"from qiskit import QuantumCircuit\nqc = QuantumCircuit(1)\nqc.rx({deep_expr}, 0)\n"
    outcome_deep = parse_qiskit_subset_to_ir(deep_src)
    assert outcome_deep.valid is False
    assert outcome_deep.diagnostics[0].code == "SUBSET_AST_COMPLEXITY_EXCEEDED"


def test_execution_mode_compatibility_rules() -> None:
    unitary_circuit = {
        "schema_version": "1.0",
        "name": "No Meas",
        "num_qubits": 2,
        "num_clbits": 0,
        "operations": [{"id": "op-1", "gate": "H", "qubits": [0], "clbits": [], "params": []}],
    }
    err_shot = check_execution_mode_compatibility(unitary_circuit, mode="shot_based", shots=1024)
    assert err_shot is not None
    assert err_shot[0] == "INVALID_MEASUREMENT_MAPPING"

    terminal_meas_circuit = {
        "schema_version": "1.0",
        "name": "Bell",
        "num_qubits": 2,
        "num_clbits": 2,
        "operations": [
            {"id": "op-1", "gate": "H", "qubits": [0], "clbits": [], "params": []},
            {"id": "op-2", "gate": "CX", "qubits": [0, 1], "clbits": [], "params": []},
            {"id": "op-3", "gate": "MEASURE", "qubits": [0], "clbits": [0], "params": []},
            {"id": "op-4", "gate": "MEASURE", "qubits": [1], "clbits": [1], "params": []},
        ],
    }
    err_sv_opt_in = check_execution_mode_compatibility(
        terminal_meas_circuit,
        mode="statevector",
        shots=None,
        pre_measurement_statevector=False,
    )
    assert err_sv_opt_in is not None
    assert err_sv_opt_in[0] == "STATEVECTOR_TERMINAL_MEASUREMENT_OPT_IN_REQUIRED"

    assert (
        check_execution_mode_compatibility(
            terminal_meas_circuit,
            mode="statevector",
            shots=None,
            pre_measurement_statevector=True,
        )
        is None
    )

    mid_meas_circuit = {
        "schema_version": "1.0",
        "name": "Mid Meas",
        "num_qubits": 1,
        "num_clbits": 1,
        "operations": [
            {"id": "op-1", "gate": "H", "qubits": [0], "clbits": [], "params": []},
            {"id": "op-2", "gate": "MEASURE", "qubits": [0], "clbits": [0], "params": []},
            {"id": "op-3", "gate": "X", "qubits": [0], "clbits": [], "params": []},
        ],
    }
    err_mid = check_execution_mode_compatibility(
        mid_meas_circuit,
        mode="statevector",
        shots=None,
        pre_measurement_statevector=True,
    )
    assert err_mid is not None
    assert err_mid[0] == "STATEVECTOR_MID_CIRCUIT_MEASUREMENT_UNSUPPORTED"

    large_circuit = {
        "schema_version": "1.0",
        "name": "Wide",
        "num_qubits": 13,
        "num_clbits": 0,
        "operations": [],
    }
    err_wide = check_execution_mode_compatibility(
        large_circuit,
        mode="statevector",
        shots=None,
        statevector_max_qubits=12,
    )
    assert err_wide is not None
    assert err_wide[0] == "STATEVECTOR_QUBIT_LIMIT_EXCEEDED"


def test_simulation_endpoints_require_authentication() -> None:
    app = create_app(settings=Settings(_env_file=None, database_required=False, database_url=None))
    sample_id = str(uuid4())
    with TestClient(app) as client:
        for method, path, body in (
            ("GET", "/api/v1/simulation-runs", None),
            (
                "POST",
                "/api/v1/simulation-runs",
                {"input_type": "circuit_ir", "execution_mode": "validation_only", "circuit": {}},
            ),
            ("GET", f"/api/v1/simulation-runs/{sample_id}", None),
            ("POST", f"/api/v1/simulation-runs/{sample_id}/cancel", None),
        ):
            resp = client.request(method, path, json=body)
            assert resp.status_code == 401
            assert resp.json()["error"]["code"] == "AUTH_TOKEN_MISSING"


def test_saved_code_experiment_schema_requires_payload_and_validates_shots() -> None:
    from pydantic import ValidationError

    from app.services.artifact_service import _validate_code_experiment_for_storage

    valid_req = CreateArtifactRequest(
        kind="code",
        code_experiment=CodeExperimentPayload(
            schema_version="1.0",
            name="Bell Experiment",
            source="from qiskit import QuantumCircuit\nqc = QuantumCircuit(2, 2)\n",
            preferred_mode="shot_based",
            preferred_shots=1024,
            pre_measurement_statevector=False,
        ),
    )
    assert valid_req.kind == "code"
    assert valid_req.code_experiment is not None

    with pytest.raises(ValidationError):
        CodeExperimentPayload(
            name="Too many shots",
            source="qc = QuantumCircuit(1)",
            preferred_shots=99999,
        )

    from app.core.errors import AppError

    with pytest.raises(AppError) as err_info:
        _validate_code_experiment_for_storage(
            None,
            override_name=None,
            settings=Settings(_env_file=None, database_required=False, database_url=None),
        )
    assert err_info.value.code == "CODE_EXPERIMENT_INVALID"


def test_restricted_subprocess_strips_secrets_and_enforces_timeout(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import asyncio
    import time

    from worker.sandbox import resolve_worker_python

    py_exe = resolve_worker_python()
    assert Path(py_exe).exists()

    # Probe script checks that parent DB/JWT secrets are absent in restricted runner env.
    env_probe = tmp_path / "env_probe.py"
    env_probe.write_text(
        "import json, os, sys\n"
        "leaked = [k for k in ('DATABASE_URL', 'JWT_SECRET_KEY') if k in os.environ]\n"
        "status = 'failed' if leaked else 'succeeded'\n"
        "sys.stdout.write(json.dumps({'status': status, 'leaked': leaked}))\n",
        encoding="utf-8",
    )
    monkeypatch.setenv("DATABASE_URL", "postgresql://secret:pw@neon.example/db")
    monkeypatch.setenv("JWT_SECRET_KEY", "secret-jwt-key-value")
    monkeypatch.setattr("worker.sandbox.RUNNER_SCRIPT", env_probe)
    outcome = asyncio.run(
        run_in_sandbox(
            {"job_id": "probe", "circuit": {"num_qubits": 1, "num_clbits": 0, "operations": []}},
            backend="restricted_subprocess",
            docker_image="quriosity-worker-runner:latest",
            wall_time_seconds=5.0,
            memory_mb=256,
            max_result_bytes=524_288,
        )
    )
    assert outcome.status == "succeeded"
    assert outcome.result is not None
    assert outcome.result["leaked"] == []

    # Timeout probe verifies process-tree termination on stalled runner.
    slow_probe = tmp_path / "slow_probe.py"
    slow_probe.write_text("import time\ntime.sleep(10)\n", encoding="utf-8")
    monkeypatch.setattr("worker.sandbox.RUNNER_SCRIPT", slow_probe)
    t0 = time.perf_counter()
    timeout_out = asyncio.run(
        run_in_sandbox(
            {"job_id": "slow", "circuit": {"num_qubits": 1, "num_clbits": 0, "operations": []}},
            backend="restricted_subprocess",
            docker_image="quriosity-worker-runner:latest",
            wall_time_seconds=0.35,
            memory_mb=256,
            max_result_bytes=524_288,
        )
    )
    assert timeout_out.status == "timed_out"
    assert timeout_out.error_code == "EXECUTION_TIMEOUT"
    assert (time.perf_counter() - t0) < 4.0


def test_simulation_run_detail_exposes_canonical_circuit_snapshot_without_raw_source() -> None:
    """Phase 4 contract: _to_detail exposes immutable canonical IR only, omitting raw Python."""
    from datetime import UTC, datetime

    from app.db.models import SimulationRun
    from app.services.simulation_service import _to_detail

    now = datetime.now(UTC)
    sample_circuit = {
        "schema_version": "1.0",
        "name": "Hadamard Test",
        "num_qubits": 1,
        "num_clbits": 0,
        "operations": [{"id": "op-1", "gate": "H", "qubits": [0], "params": []}],
    }
    row = SimulationRun(
        id=uuid4(),
        owner_id=uuid4(),
        input_type="qiskit_subset",
        input_snapshot={
            "circuit": sample_circuit,
            "source": "from qiskit import QuantumCircuit\nqc = QuantumCircuit(1)\nqc.h(0)\n",
        },
        circuit_fingerprint="abc123",
        circuit_schema_version="1.0",
        result_schema_version="1.0",
        simulation_mode="statevector",
        simulator_name="qiskit_aer",
        config={},
        requested_shots=None,
        status="queued",
        attempt_count=0,
        max_attempts=2,
        created_at=now,
        retention_expires_at=now,
    )
    detail = _to_detail(row)
    assert detail.circuit_snapshot == sample_circuit
    assert "source" not in detail.model_dump()
    assert detail.circuit_snapshot is not None and "source" not in detail.circuit_snapshot

    legacy_row = SimulationRun(
        id=uuid4(),
        owner_id=uuid4(),
        input_type="circuit_ir",
        input_snapshot={},
        circuit_fingerprint="legacy",
        circuit_schema_version="1.0",
        result_schema_version="1.0",
        simulation_mode="validation_only",
        simulator_name="qiskit_aer",
        config={},
        requested_shots=None,
        status="queued",
        attempt_count=0,
        max_attempts=2,
        created_at=now,
        retention_expires_at=now,
    )
    assert _to_detail(legacy_row).circuit_snapshot is None
