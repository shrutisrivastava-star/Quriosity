"""Isolated per-job Qiskit Aer quantum execution runner.

SECURITY BOUNDARY:
- Zero database drivers, credentials, JWT secrets, or network clients imported.
- Never executes learner Python via ``eval`` or ``exec``; receives only validated
  Canonical Circuit IR v1 JSON via stdin and builds a fresh trusted ``QuantumCircuit``
  strictly through an explicit gate-method allowlist.
- Optionally locks down outbound ``socket`` creation inside the runner process
  as defense-in-depth alongside container ``--network=none``.
"""

from __future__ import annotations

import argparse
import json
import math
import socket
import sys
import time
from datetime import UTC, datetime
from typing import Any

import qiskit
import qiskit_aer
from qiskit import QuantumCircuit
from qiskit_aer import AerSimulator

MAX_RESULT_BYTES = 524_288
DEFAULT_STATEVECTOR_MAX_QUBITS = 12


def _disable_outbound_network() -> None:
    """Block network socket creation in-process as defense-in-depth."""

    def _blocked_socket(*_args: Any, **_kwargs: Any) -> Any:
        raise PermissionError("Outbound network access is disabled inside the quantum runner.")

    socket.socket = _blocked_socket  # type: ignore[misc]
    socket.create_connection = _blocked_socket  # type: ignore[assignment]


def _translate_canonical_ir_to_qiskit(
    circuit: dict[str, Any],
    *,
    strip_terminal_measurements: bool = False,
) -> tuple[QuantumCircuit, list[dict[str, Any]]]:
    """Build a fresh trusted Qiskit QuantumCircuit strictly from Canonical Circuit IR v1."""
    num_qubits = int(circuit["num_qubits"])
    num_clbits = int(circuit["num_clbits"])
    qc = QuantumCircuit(num_qubits, 0 if strip_terminal_measurements else num_clbits)
    measurement_mapping: list[dict[str, Any]] = []

    single_arg_gates = {
        "X": qc.x,
        "Y": qc.y,
        "Z": qc.z,
        "H": qc.h,
        "S": qc.s,
        "T": qc.t,
    }
    rot_gates = {
        "RX": qc.rx,
        "RY": qc.ry,
        "RZ": qc.rz,
    }
    multi_gates = {
        "CX": qc.cx,
        "CZ": qc.cz,
        "SWAP": qc.swap,
        "CCX": qc.ccx,
    }

    for order_idx, op in enumerate(circuit.get("operations", [])):
        gate = op["gate"]
        qubits = [int(q) for q in op["qubits"]]
        clbits = [int(c) for c in op.get("clbits", [])]
        params = [float(p) for p in op.get("params", [])]

        if gate == "MEASURE":
            measurement_mapping.append(
                {
                    "operation_id": str(op["id"]),
                    "qubit": qubits[0],
                    "clbit": clbits[0],
                    "order_index": order_idx,
                }
            )
            if not strip_terminal_measurements:
                qc.measure(qubits[0], clbits[0])
        elif gate in single_arg_gates:
            single_arg_gates[gate](qubits[0])
        elif gate in rot_gates:
            theta = params[0]
            if not math.isfinite(theta):
                raise ValueError(f"Non-finite rotation angle in operation {op['id']}.")
            rot_gates[gate](theta, qubits[0])
        elif gate in multi_gates:
            multi_gates[gate](*qubits)
        else:
            raise ValueError(f"Unsupported Canonical Circuit IR gate: {gate!r}")

    return qc, measurement_mapping


def _has_mid_circuit_measurement(circuit: dict[str, Any]) -> bool:
    seen_measure = False
    for op in circuit.get("operations", []):
        if op.get("gate") == "MEASURE":
            seen_measure = True
        elif seen_measure:
            return True
    return False


def execute_runner_payload(payload: dict[str, Any]) -> dict[str, Any]:
    """Execute one validated simulation request against Qiskit Aer and normalize output."""
    started_at = datetime.now(UTC)
    total_t0 = time.perf_counter()

    job_id = str(payload["job_id"])
    input_type = str(payload.get("input_type", "circuit_ir"))
    source_revision = payload.get("source_revision")
    execution_mode = str(payload["execution_mode"])
    shots = payload.get("shots")
    seed = payload.get("seed")
    pre_meas_opt_in = bool(payload.get("pre_measurement_statevector", False))
    statevector_max_qubits = int(
        payload.get("statevector_max_qubits", DEFAULT_STATEVECTOR_MAX_QUBITS)
    )
    max_result_bytes = int(payload.get("max_result_bytes", MAX_RESULT_BYTES))
    circuit: dict[str, Any] = payload["circuit"]

    num_qubits = int(circuit["num_qubits"])
    num_clbits = int(circuit["num_clbits"])
    operations = circuit.get("operations", [])
    has_measurements = any(op.get("gate") == "MEASURE" for op in operations)
    mid_circuit_meas = _has_mid_circuit_measurement(circuit)

    warnings: list[str] = []
    errors: list[dict[str, Any]] = []

    def _finish_error(code: str, message: str, method: str) -> dict[str, Any]:
        completed_at = datetime.now(UTC)
        total_ms = round((time.perf_counter() - total_t0) * 1000.0, 3)
        return {
            "result_schema_version": "1.0",
            "job_id": job_id,
            "status": "failed",
            "input_type": input_type,
            "source_revision": source_revision,
            "circuit_schema_version": "1.0",
            "simulator_name": "qiskit_aer",
            "simulator_version": qiskit_aer.__version__,
            "qiskit_version": qiskit.__version__,
            "execution_mode": execution_mode,
            "simulator_method": method,
            "num_qubits": num_qubits,
            "num_clbits": num_clbits,
            "shots": shots if execution_mode == "shot_based" else None,
            "completed_shots": None,
            "counts": None,
            "observed_probabilities": None,
            "amplitudes": None,
            "norm_squared": None,
            "basis_order": None,
            "classical_bit_order": None,
            "measurement_mapping": [
                {
                    "operation_id": str(op["id"]),
                    "qubit": int(op["qubits"][0]),
                    "clbit": int(op["clbits"][0]),
                    "order_index": idx,
                }
                for idx, op in enumerate(operations)
                if op.get("gate") == "MEASURE"
            ],
            "capabilities": {
                "supports_statevector": (num_qubits <= statevector_max_qubits)
                and (not mid_circuit_meas),
                "supports_shots": has_measurements and num_clbits >= 1,
                "pre_measurement_statevector": False,
                "has_measurements": has_measurements,
                "exact_statevector_available": (num_qubits <= statevector_max_qubits)
                and (not has_measurements),
            },
            "warnings": warnings,
            "timing": {
                "queue_wait_ms": payload.get("queue_wait_ms"),
                "translation_ms": 0.0,
                "simulation_ms": 0.0,
                "total_ms": total_ms,
                "started_at": started_at.isoformat(),
                "completed_at": completed_at.isoformat(),
            },
            "errors": [{"code": code, "message": message}],
        }

    if execution_mode == "validation_only":
        trans_t0 = time.perf_counter()
        _qc, measurement_mapping = _translate_canonical_ir_to_qiskit(circuit)
        translation_ms = round((time.perf_counter() - trans_t0) * 1000.0, 3)
        completed_at = datetime.now(UTC)
        total_ms = round((time.perf_counter() - total_t0) * 1000.0, 3)
        return {
            "result_schema_version": "1.0",
            "job_id": job_id,
            "status": "succeeded",
            "input_type": input_type,
            "source_revision": source_revision,
            "circuit_schema_version": "1.0",
            "simulator_name": "qiskit_aer",
            "simulator_version": qiskit_aer.__version__,
            "qiskit_version": qiskit.__version__,
            "execution_mode": "validation_only",
            "simulator_method": "validation_only",
            "num_qubits": num_qubits,
            "num_clbits": num_clbits,
            "shots": None,
            "completed_shots": None,
            "counts": None,
            "observed_probabilities": None,
            "amplitudes": None,
            "norm_squared": None,
            "basis_order": None,
            "classical_bit_order": None,
            "measurement_mapping": measurement_mapping,
            "capabilities": {
                "supports_statevector": (num_qubits <= statevector_max_qubits)
                and (not mid_circuit_meas),
                "supports_shots": has_measurements and num_clbits >= 1,
                "pre_measurement_statevector": False,
                "has_measurements": has_measurements,
                "exact_statevector_available": (num_qubits <= statevector_max_qubits)
                and (not has_measurements),
            },
            "warnings": warnings,
            "timing": {
                "queue_wait_ms": payload.get("queue_wait_ms"),
                "translation_ms": translation_ms,
                "simulation_ms": 0.0,
                "total_ms": total_ms,
                "started_at": started_at.isoformat(),
                "completed_at": completed_at.isoformat(),
            },
            "errors": errors,
        }

    if execution_mode == "shot_based":
        if not isinstance(shots, int) or shots < 1 or shots > 8192:
            return _finish_error(
                "INVALID_SHOT_CONFIGURATION",
                "Shot-based simulation requires an integer shot count between 1 and 8192.",
                "automatic",
            )
        if num_clbits < 1 or not has_measurements:
            return _finish_error(
                "INVALID_MEASUREMENT_MAPPING",
                "Shot-based simulation requires explicit MEASURE operations mapping "
                "qubits to classical bits.",
                "automatic",
            )

        trans_t0 = time.perf_counter()
        qc, measurement_mapping = _translate_canonical_ir_to_qiskit(circuit)
        translation_ms = round((time.perf_counter() - trans_t0) * 1000.0, 3)

        sim_t0 = time.perf_counter()
        backend = AerSimulator()
        run_kwargs: dict[str, Any] = {"shots": shots}
        if seed is not None:
            run_kwargs["seed_simulator"] = int(seed)
        raw_result = backend.run(qc, **run_kwargs).result()
        raw_counts = raw_result.get_counts(qc)
        simulation_ms = round((time.perf_counter() - sim_t0) * 1000.0, 3)

        counts = {
            str(bitstring): int(count)
            for bitstring, count in sorted(raw_counts.items(), key=lambda kv: str(kv[0]))
        }
        completed_shots = sum(counts.values())
        if completed_shots <= 0:
            return _finish_error(
                "SIMULATOR_EMPTY_COUNTS",
                "Simulator returned zero completed measurement shots.",
                "automatic",
            )
        observed_probabilities = {
            bitstring: count / completed_shots for bitstring, count in counts.items()
        }
        completed_at = datetime.now(UTC)
        total_ms = round((time.perf_counter() - total_t0) * 1000.0, 3)
        res_payload = {
            "result_schema_version": "1.0",
            "job_id": job_id,
            "status": "succeeded",
            "input_type": input_type,
            "source_revision": source_revision,
            "circuit_schema_version": "1.0",
            "simulator_name": "qiskit_aer",
            "simulator_version": qiskit_aer.__version__,
            "qiskit_version": qiskit.__version__,
            "execution_mode": "shot_based",
            "simulator_method": str(getattr(backend.options, "method", "automatic")),
            "num_qubits": num_qubits,
            "num_clbits": num_clbits,
            "shots": shots,
            "completed_shots": completed_shots,
            "counts": counts,
            "observed_probabilities": observed_probabilities,
            "amplitudes": None,
            "norm_squared": None,
            "basis_order": None,
            "classical_bit_order": (
                f"c_{num_clbits - 1}...c_0 (Qiskit big-endian classical register; c0 is rightmost)"
                if num_clbits > 1
                else "c_0 (single classical bit)"
            ),
            "measurement_mapping": measurement_mapping,
            "capabilities": {
                "supports_statevector": (num_qubits <= statevector_max_qubits)
                and (not mid_circuit_meas),
                "supports_shots": True,
                "pre_measurement_statevector": False,
                "has_measurements": True,
                "exact_statevector_available": (num_qubits <= statevector_max_qubits)
                and (not has_measurements),
            },
            "warnings": warnings,
            "timing": {
                "queue_wait_ms": payload.get("queue_wait_ms"),
                "translation_ms": translation_ms,
                "simulation_ms": simulation_ms,
                "total_ms": total_ms,
                "started_at": started_at.isoformat(),
                "completed_at": completed_at.isoformat(),
            },
            "errors": [],
        }
    elif execution_mode == "statevector":
        if num_qubits > statevector_max_qubits:
            return _finish_error(
                "STATEVECTOR_QUBIT_LIMIT_EXCEEDED",
                (
                    f"Statevector simulation supports up to {statevector_max_qubits} qubits; "
                    f"this circuit uses {num_qubits}."
                ),
                "statevector",
            )
        if mid_circuit_meas:
            return _finish_error(
                "STATEVECTOR_MID_CIRCUIT_MEASUREMENT_UNSUPPORTED",
                "Mid-circuit measurements followed by gates are not compatible with "
                "pure statevector mode.",
                "statevector",
            )
        if has_measurements and not pre_meas_opt_in:
            return _finish_error(
                "STATEVECTOR_TERMINAL_MEASUREMENT_OPT_IN_REQUIRED",
                "Circuit contains terminal measurements; enable "
                "pre_measurement_statevector=true or run shot_based.",
                "statevector",
            )

        trans_t0 = time.perf_counter()
        qc, measurement_mapping = _translate_canonical_ir_to_qiskit(
            circuit, strip_terminal_measurements=has_measurements
        )
        qc.save_statevector()
        translation_ms = round((time.perf_counter() - trans_t0) * 1000.0, 3)

        if has_measurements:
            warnings.append(
                "Pre-measurement inspection: statevector captured immediately before terminal "
                "measurements; original circuit measurements were preserved without mutation."
            )

        sim_t0 = time.perf_counter()
        backend = AerSimulator(method="statevector")
        raw_result = backend.run(qc).result()
        sv = raw_result.get_statevector(qc)
        simulation_ms = round((time.perf_counter() - sim_t0) * 1000.0, 3)

        amplitudes: list[dict[str, Any]] = []
        norm_sq = 0.0
        for idx, amp in enumerate(sv.data):
            real = float(amp.real)
            imag = float(amp.imag)
            if not (math.isfinite(real) and math.isfinite(imag)):
                return _finish_error(
                    "NON_FINITE_AMPLITUDE",
                    "Simulator returned non-finite statevector amplitudes.",
                    "statevector",
                )
            prob = real * real + imag * imag
            phase = math.atan2(imag, real)
            norm_sq += prob
            basis = format(idx, f"0{num_qubits}b")
            amplitudes.append(
                {
                    "index": idx,
                    "basis_state": basis,
                    "real": real,
                    "imag": imag,
                    "probability": prob,
                    "phase_radians": phase,
                }
            )

        if not math.isfinite(norm_sq) or abs(norm_sq - 1.0) > 1e-6:
            return _finish_error(
                "INVALID_STATEVECTOR_NORM",
                f"Statevector norm^2 failed validation ({norm_sq}).",
                "statevector",
            )

        completed_at = datetime.now(UTC)
        total_ms = round((time.perf_counter() - total_t0) * 1000.0, 3)
        res_payload = {
            "result_schema_version": "1.0",
            "job_id": job_id,
            "status": "succeeded",
            "input_type": input_type,
            "source_revision": source_revision,
            "circuit_schema_version": "1.0",
            "simulator_name": "qiskit_aer",
            "simulator_version": qiskit_aer.__version__,
            "qiskit_version": qiskit.__version__,
            "execution_mode": "statevector",
            "simulator_method": "statevector",
            "num_qubits": num_qubits,
            "num_clbits": num_clbits,
            "shots": None,
            "completed_shots": None,
            "counts": None,
            "observed_probabilities": None,
            "amplitudes": amplitudes,
            "norm_squared": norm_sq,
            "basis_order": (
                f"q_{num_qubits - 1}...q_0 (Qiskit little-endian qubit basis; q0 is rightmost)"
                if num_qubits > 1
                else "q_0 (single qubit basis)"
            ),
            "classical_bit_order": None,
            "measurement_mapping": measurement_mapping,
            "capabilities": {
                "supports_statevector": True,
                "supports_shots": has_measurements and num_clbits >= 1,
                "pre_measurement_statevector": has_measurements,
                "has_measurements": has_measurements,
                "exact_statevector_available": not has_measurements,
            },
            "warnings": warnings,
            "timing": {
                "queue_wait_ms": payload.get("queue_wait_ms"),
                "translation_ms": translation_ms,
                "simulation_ms": simulation_ms,
                "total_ms": total_ms,
                "started_at": started_at.isoformat(),
                "completed_at": completed_at.isoformat(),
            },
            "errors": [],
        }
    else:
        return _finish_error(
            "UNSUPPORTED_EXECUTION_MODE",
            f"Unsupported execution mode: {execution_mode!r}.",
            "unknown",
        )

    encoded_size = len(json.dumps(res_payload, allow_nan=False).encode("utf-8"))
    if encoded_size > max_result_bytes:
        return _finish_error(
            "RESULT_SIZE_LIMIT_EXCEEDED",
            (
                f"Serialized result ({encoded_size} bytes) exceeds maximum allowed limit "
                f"({max_result_bytes} bytes)."
            ),
            str(res_payload["simulator_method"]),
        )
    return res_payload


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Quriosity isolated Qiskit Aer job runner")
    parser.add_argument(
        "--block-network",
        action="store_true",
        help="Disable outbound socket creation in-process.",
    )
    parser.add_argument(
        "--versions",
        action="store_true",
        help="Print installed Qiskit and Qiskit Aer versions as JSON and exit.",
    )
    args = parser.parse_args(argv)
    if args.versions:
        sys.stdout.write(
            json.dumps(
                {
                    "qiskit_version": qiskit.__version__,
                    "aer_version": qiskit_aer.__version__,
                }
            )
        )
        return 0
    if args.block_network:
        _disable_outbound_network()

    raw_text = sys.stdin.read()
    try:
        payload = json.loads(raw_text)
        result = execute_runner_payload(payload)
        sys.stdout.write(json.dumps(result, allow_nan=False))
        return 0 if result.get("status") == "succeeded" else 1
    except Exception as exc:
        # Never return raw host paths or stack traces across the runner boundary.
        fallback = {
            "status": "failed",
            "errors": [
                {
                    "code": "RUNNER_EXECUTION_ERROR",
                    "message": f"Simulation failed cleanly: {type(exc).__name__}",
                }
            ],
        }
        sys.stdout.write(json.dumps(fallback))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
