"""Isolated Qiskit Aer runner mathematical correctness, sandbox, and performance tests.

Executed directly under ``worker/.venv`` (Qiskit 2.6.3 + Qiskit Aer 0.18.4)
independently of FastAPI or database dependencies.
"""

from __future__ import annotations

import asyncio
import math
import os
import subprocess
import time
from pathlib import Path
from typing import Any

import pytest
from worker.runner import execute_runner_payload
from worker.sandbox import resolve_worker_python, run_in_sandbox

REPO_ROOT = Path(__file__).resolve().parents[2]


def _circuit(
    name: str,
    num_qubits: int,
    num_clbits: int,
    ops: list[tuple[str, list[int], list[int], list[float]]],
) -> dict[str, Any]:
    return {
        "schema_version": "1.0",
        "name": name,
        "num_qubits": num_qubits,
        "num_clbits": num_clbits,
        "operations": [
            {
                "id": f"op-{idx + 1}",
                "gate": gate,
                "qubits": qubits,
                "clbits": clbits,
                "params": params,
            }
            for idx, (gate, qubits, clbits, params) in enumerate(ops)
        ],
    }


def _amp_map(result: dict[str, Any]) -> dict[str, complex]:
    return {
        item["basis_state"]: complex(item["real"], item["imag"]) for item in result["amplitudes"]
    }


def test_quantum_reference_circuits_a_through_k_exact_and_shots() -> None:
    # A. Single-qubit identity |0>
    res_a = execute_runner_payload(
        {
            "job_id": "test-a",
            "execution_mode": "shot_based",
            "shots": 256,
            "seed": 42,
            "circuit": _circuit("A", 1, 1, [("MEASURE", [0], [0], [])]),
        }
    )
    assert res_a["status"] == "succeeded"
    assert res_a["counts"] == {"0": 256}

    # B. Single-qubit X -> |1>
    res_b = execute_runner_payload(
        {
            "job_id": "test-b",
            "execution_mode": "shot_based",
            "shots": 256,
            "seed": 42,
            "circuit": _circuit("B", 1, 1, [("X", [0], [], []), ("MEASURE", [0], [0], [])]),
        }
    )
    assert res_b["counts"] == {"1": 256}

    # C. Hadamard superposition (statevector + finite-shot)
    res_c_sv = execute_runner_payload(
        {
            "job_id": "test-c-sv",
            "execution_mode": "statevector",
            "circuit": _circuit("C-sv", 1, 0, [("H", [0], [], [])]),
        }
    )
    assert math.isclose(res_c_sv["norm_squared"], 1.0, abs_tol=1e-9)
    amps_c = _amp_map(res_c_sv)
    assert math.isclose(abs(amps_c["0"]) ** 2, 0.5, abs_tol=1e-9)
    assert math.isclose(abs(amps_c["1"]) ** 2, 0.5, abs_tol=1e-9)

    res_c_shots = execute_runner_payload(
        {
            "job_id": "test-c-shots",
            "execution_mode": "shot_based",
            "shots": 2048,
            "seed": 1234,
            "circuit": _circuit("C-sh", 1, 1, [("H", [0], [], []), ("MEASURE", [0], [0], [])]),
        }
    )
    assert abs(res_c_shots["observed_probabilities"]["0"] - 0.5) < 0.05
    assert abs(res_c_shots["observed_probabilities"]["1"] - 0.5) < 0.05

    # D. Bell state (|00> + |11>) / sqrt(2)
    bell_ops_sv = [("H", [0], [], []), ("CX", [0, 1], [], [])]
    res_d_sv = execute_runner_payload(
        {
            "job_id": "test-d-sv",
            "execution_mode": "statevector",
            "circuit": _circuit("D-sv", 2, 0, bell_ops_sv),
        }
    )
    amps_d = _amp_map(res_d_sv)
    assert math.isclose(abs(amps_d["00"]) ** 2, 0.5, abs_tol=1e-9)
    assert math.isclose(abs(amps_d["11"]) ** 2, 0.5, abs_tol=1e-9)
    assert math.isclose(abs(amps_d["01"]) ** 2, 0.0, abs_tol=1e-9)
    assert math.isclose(abs(amps_d["10"]) ** 2, 0.0, abs_tol=1e-9)

    res_d_sh = execute_runner_payload(
        {
            "job_id": "test-d-sh",
            "execution_mode": "shot_based",
            "shots": 2048,
            "seed": 7,
            "circuit": _circuit(
                "D-sh",
                2,
                2,
                [*bell_ops_sv, ("MEASURE", [0], [0], []), ("MEASURE", [1], [1], [])],
            ),
        }
    )
    assert set(res_d_sh["counts"].keys()) <= {"00", "11"}
    assert sum(res_d_sh["counts"].values()) == 2048

    # E. 3-qubit GHZ (|000> + |111>) / sqrt(2)
    ghz_ops_sv = [("H", [0], [], []), ("CX", [0, 1], [], []), ("CX", [1, 2], [], [])]
    res_e_sv = execute_runner_payload(
        {
            "job_id": "test-e-sv",
            "execution_mode": "statevector",
            "circuit": _circuit("E-sv", 3, 0, ghz_ops_sv),
        }
    )
    amps_e = _amp_map(res_e_sv)
    assert math.isclose(abs(amps_e["000"]) ** 2, 0.5, abs_tol=1e-9)
    assert math.isclose(abs(amps_e["111"]) ** 2, 0.5, abs_tol=1e-9)
    assert math.isclose(sum(abs(v) ** 2 for v in amps_e.values()), 1.0, abs_tol=1e-9)

    res_e_sh = execute_runner_payload(
        {
            "job_id": "test-e-sh",
            "execution_mode": "shot_based",
            "shots": 2048,
            "seed": 11,
            "circuit": _circuit(
                "E-sh",
                3,
                3,
                [
                    *ghz_ops_sv,
                    ("MEASURE", [0], [0], []),
                    ("MEASURE", [1], [1], []),
                    ("MEASURE", [2], [2], []),
                ],
            ),
        }
    )
    assert set(res_e_sh["counts"].keys()) <= {"000", "111"}
    assert sum(res_e_sh["counts"].values()) == 2048

    # F. Phase interference H -> H = I -> |0>
    res_f = execute_runner_payload(
        {
            "job_id": "test-f",
            "execution_mode": "statevector",
            "circuit": _circuit("F", 1, 0, [("H", [0], [], []), ("H", [0], [], [])]),
        }
    )
    assert math.isclose(abs(_amp_map(res_f)["0"]) ** 2, 1.0, abs_tol=1e-9)

    # G. Phase flip interference H -> Z -> H = X -> |1>
    res_g = execute_runner_payload(
        {
            "job_id": "test-g",
            "execution_mode": "statevector",
            "circuit": _circuit(
                "G", 1, 0, [("H", [0], [], []), ("Z", [0], [], []), ("H", [0], [], [])]
            ),
        }
    )
    assert math.isclose(abs(_amp_map(res_g)["1"]) ** 2, 1.0, abs_tol=1e-9)

    # H. RX(pi/2) & RY(pi/2) exact complex amplitudes
    res_rx = execute_runner_payload(
        {
            "job_id": "test-h-rx",
            "execution_mode": "statevector",
            "circuit": _circuit("H-rx", 1, 0, [("RX", [0], [], [math.pi / 2])]),
        }
    )
    amps_rx = _amp_map(res_rx)
    inv_sqrt2 = 1.0 / math.sqrt(2.0)
    assert abs(amps_rx["0"] - complex(inv_sqrt2, 0.0)) < 1e-9
    assert abs(amps_rx["1"] - complex(0.0, -inv_sqrt2)) < 1e-9

    res_ry = execute_runner_payload(
        {
            "job_id": "test-h-ry",
            "execution_mode": "statevector",
            "circuit": _circuit("H-ry", 1, 0, [("RY", [0], [], [math.pi / 2])]),
        }
    )
    amps_ry = _amp_map(res_ry)
    assert abs(amps_ry["0"] - complex(inv_sqrt2, 0.0)) < 1e-9
    assert abs(amps_ry["1"] - complex(inv_sqrt2, 0.0)) < 1e-9

    # I. SWAP correctness: X(0) -> SWAP(0,1) -> q0=0, q1=1 -> bitstring "10" (c1 c0)
    res_i = execute_runner_payload(
        {
            "job_id": "test-i",
            "execution_mode": "shot_based",
            "shots": 128,
            "seed": 1,
            "circuit": _circuit(
                "I",
                2,
                2,
                [
                    ("X", [0], [], []),
                    ("SWAP", [0, 1], [], []),
                    ("MEASURE", [0], [0], []),
                    ("MEASURE", [1], [1], []),
                ],
            ),
        }
    )
    assert res_i["counts"] == {"10": 128}

    # J. Toffoli CCX control logic: X(0), X(1), CCX(0,1,2) -> "111"; X(0), CCX(0,1,2) -> "001"
    res_j_on = execute_runner_payload(
        {
            "job_id": "test-j-on",
            "execution_mode": "shot_based",
            "shots": 64,
            "seed": 1,
            "circuit": _circuit(
                "J-on",
                3,
                3,
                [
                    ("X", [0], [], []),
                    ("X", [1], [], []),
                    ("CCX", [0, 1, 2], [], []),
                    ("MEASURE", [0], [0], []),
                    ("MEASURE", [1], [1], []),
                    ("MEASURE", [2], [2], []),
                ],
            ),
        }
    )
    assert res_j_on["counts"] == {"111": 64}

    res_j_off = execute_runner_payload(
        {
            "job_id": "test-j-off",
            "execution_mode": "shot_based",
            "shots": 64,
            "seed": 1,
            "circuit": _circuit(
                "J-off",
                3,
                3,
                [
                    ("X", [0], [], []),
                    ("CCX", [0, 1, 2], [], []),
                    ("MEASURE", [0], [0], []),
                    ("MEASURE", [1], [1], []),
                    ("MEASURE", [2], [2], []),
                ],
            ),
        }
    )
    assert res_j_off["counts"] == {"001": 64}

    # K. Reversed classical measurement ordering: X(0), MEASURE(0, 2) on 3-bit register -> "100"
    res_k = execute_runner_payload(
        {
            "job_id": "test-k",
            "execution_mode": "shot_based",
            "shots": 64,
            "seed": 1,
            "circuit": _circuit("K", 3, 3, [("X", [0], [], []), ("MEASURE", [0], [2], [])]),
        }
    )
    assert res_k["counts"] == {"100": 64}
    assert res_k["classical_bit_order"].startswith("c_2...c_0")
    assert res_k["measurement_mapping"] == [
        {"operation_id": "op-2", "qubit": 0, "clbit": 2, "order_index": 1}
    ]


def test_all_supported_gates_and_measurement_mode_policies() -> None:
    all_gates_circuit = _circuit(
        "All Gates",
        3,
        3,
        [
            ("X", [0], [], []),
            ("Y", [0], [], []),
            ("Z", [0], [], []),
            ("H", [0], [], []),
            ("S", [0], [], []),
            ("T", [0], [], []),
            ("RX", [1], [], [0.3]),
            ("RY", [1], [], [0.4]),
            ("RZ", [1], [], [0.5]),
            ("CX", [0, 1], [], []),
            ("CZ", [1, 2], [], []),
            ("SWAP", [0, 2], [], []),
            ("CCX", [0, 1, 2], [], []),
            ("MEASURE", [0], [0], []),
            ("MEASURE", [1], [1], []),
            ("MEASURE", [2], [2], []),
        ],
    )
    shot_res = execute_runner_payload(
        {
            "job_id": "all-gates-shot",
            "execution_mode": "shot_based",
            "shots": 128,
            "seed": 5,
            "circuit": all_gates_circuit,
        }
    )
    assert shot_res["status"] == "succeeded"
    assert shot_res["completed_shots"] == 128

    sv_rejected = execute_runner_payload(
        {
            "job_id": "all-gates-sv-reject",
            "execution_mode": "statevector",
            "pre_measurement_statevector": False,
            "circuit": all_gates_circuit,
        }
    )
    assert sv_rejected["status"] == "failed"
    assert sv_rejected["errors"][0]["code"] == "STATEVECTOR_TERMINAL_MEASUREMENT_OPT_IN_REQUIRED"

    sv_opt_in = execute_runner_payload(
        {
            "job_id": "all-gates-sv-optin",
            "execution_mode": "statevector",
            "pre_measurement_statevector": True,
            "circuit": all_gates_circuit,
        }
    )
    assert sv_opt_in["status"] == "succeeded"
    assert sv_opt_in["capabilities"]["pre_measurement_statevector"] is True
    assert any("Pre-measurement inspection" in w for w in sv_opt_in["warnings"])

    mid_meas = _circuit(
        "Mid Meas",
        1,
        1,
        [("H", [0], [], []), ("MEASURE", [0], [0], []), ("X", [0], [], [])],
    )
    mid_res = execute_runner_payload(
        {
            "job_id": "mid-meas",
            "execution_mode": "statevector",
            "pre_measurement_statevector": True,
            "circuit": mid_meas,
        }
    )
    assert mid_res["status"] == "failed"
    assert mid_res["errors"][0]["code"] == "STATEVECTOR_MID_CIRCUIT_MEASUREMENT_UNSUPPORTED"


def test_statevector_output_size_guard_and_validation_only() -> None:
    val_res = execute_runner_payload(
        {
            "job_id": "val-only",
            "execution_mode": "validation_only",
            "circuit": _circuit("Val", 4, 0, [("H", [0], [], [])]),
        }
    )
    assert val_res["status"] == "succeeded"
    assert val_res["counts"] is None
    assert val_res["amplitudes"] is None

    too_big = execute_runner_payload(
        {
            "job_id": "too-big-sv",
            "execution_mode": "statevector",
            "statevector_max_qubits": 12,
            "max_result_bytes": 1024,
            "circuit": _circuit(
                "TenQ",
                10,
                0,
                [("H", [i], [], []) for i in range(10)],
            ),
        }
    )
    assert too_big["status"] == "failed"
    assert too_big["errors"][0]["code"] == "RESULT_SIZE_LIMIT_EXCEEDED"


def test_qubit_scaling_shot_and_statevector_benchmarks() -> None:
    """Measure real Aer performance for 1..16q shots and 1..12q statevector."""
    for q in (1, 2, 3, 5, 10, 16):
        ops = [("H", [0], [], [])]
        for idx in range(q - 1):
            ops.append(("CX", [idx, idx + 1], [], []))
        ops.append(("MEASURE", [0], [0], []))
        res = execute_runner_payload(
            {
                "job_id": f"bench-shot-{q}q",
                "execution_mode": "shot_based",
                "shots": 1024,
                "seed": 42,
                "circuit": _circuit(f"Bench-{q}q", q, 1, ops),
            }
        )
        assert res["status"] == "succeeded"
        assert res["timing"]["total_ms"] < 10_000

    for q in (1, 2, 3, 5, 10, 12):
        ops = [("H", [0], [], [])]
        for idx in range(q - 1):
            ops.append(("CX", [idx, idx + 1], [], []))
        res = execute_runner_payload(
            {
                "job_id": f"bench-sv-{q}q",
                "execution_mode": "statevector",
                "circuit": _circuit(f"BenchSV-{q}q", q, 0, ops),
            }
        )
        assert res["status"] == "succeeded"
        assert len(res["amplitudes"]) == 2**q
        assert res["timing"]["total_ms"] < 10_000


def test_runner_network_block_flag_and_sandbox_env_isolation(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    py_exe = resolve_worker_python()
    assert Path(py_exe).exists()

    probe_code = "import socket, worker.runner as r; r._disable_outbound_network(); socket.socket()"
    probe = subprocess.run(
        [py_exe, "-c", probe_code],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert probe.returncode != 0
    assert "Outbound network access is disabled" in probe.stderr

    monkeypatch.setenv("DATABASE_URL", "postgresql://secret:pw@neon.example/db")
    monkeypatch.setenv("JWT_SECRET_KEY", "super-secret-jwt-token")
    outcome = asyncio.run(
        run_in_sandbox(
            {
                "job_id": "sandbox-bell",
                "execution_mode": "shot_based",
                "shots": 128,
                "seed": 99,
                "circuit": _circuit(
                    "Sandbox Bell",
                    2,
                    2,
                    [
                        ("H", [0], [], []),
                        ("CX", [0, 1], [], []),
                        ("MEASURE", [0], [0], []),
                        ("MEASURE", [1], [1], []),
                    ],
                ),
            },
            backend="restricted_subprocess",
            docker_image="quriosity-worker-runner:latest",
            wall_time_seconds=10.0,
            memory_mb=512,
            max_result_bytes=524_288,
        )
    )
    assert outcome.status == "succeeded", outcome.error_message
    assert outcome.result is not None
    assert set(outcome.result["counts"].keys()) <= {"00", "11"}
    assert sum(outcome.result["counts"].values()) == 128


def test_sandbox_enforces_wall_time_timeout(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    slow_runner = tmp_path / "slow_runner.py"
    slow_runner.write_text("import time\ntime.sleep(10)\n", encoding="utf-8")
    monkeypatch.setattr("worker.sandbox.RUNNER_SCRIPT", slow_runner)
    t0 = time.perf_counter()
    outcome = asyncio.run(
        run_in_sandbox(
            {
                "job_id": "slow",
                "circuit": {"num_qubits": 1, "num_clbits": 0, "operations": []},
            },
            backend="restricted_subprocess",
            docker_image="quriosity-worker-runner:latest",
            wall_time_seconds=0.35,
            memory_mb=256,
            max_result_bytes=524_288,
        )
    )
    elapsed = time.perf_counter() - t0
    assert outcome.status == "timed_out"
    assert outcome.error_code == "EXECUTION_TIMEOUT"
    assert elapsed < 4.0
    assert os.path.exists(slow_runner)
