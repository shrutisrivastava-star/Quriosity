"""Authoritative V1 gate registry loaded directly from `shared/circuit-ir/gate-registry.v1.json`."""

from __future__ import annotations

import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Literal

GateCategory = Literal[
    "single_qubit",
    "phase",
    "rotation",
    "controlled",
    "multi_qubit",
    "measurement",
]


@dataclass(frozen=True, slots=True)
class GateDefinition:
    """Single canonical gate entry shared across backend validation and code generation."""

    id: str
    symbol: str
    name: str
    category: GateCategory
    description: str
    num_qubits: int
    control_count: int
    target_count: int
    num_clbits: int
    num_params: int
    param_names: tuple[str, ...]
    param_units: str | None
    qiskit_method: str
    render_kind: str
    palette_group: str
    accent: str


@dataclass(frozen=True, slots=True)
class CircuitLimitsConfig:
    """Default IR v1 schema limits loaded from the shared registry manifest."""

    default_max_qubits: int
    default_max_clbits: int
    default_max_operations: int
    default_max_payload_bytes: int
    max_name_length: int
    max_operation_id_length: int
    max_abs_angle_radians: float


@dataclass(frozen=True, slots=True)
class LoadedGateRegistry:
    """Immutable loaded gate registry and limits bundle."""

    schema_version: str
    aliases: dict[str, str]
    limits: CircuitLimitsConfig
    gates: tuple[GateDefinition, ...]
    by_id: dict[str, GateDefinition]


_REGISTRY_PATH = (
    Path(__file__).resolve().parents[3] / "shared" / "circuit-ir" / "gate-registry.v1.json"
)


@lru_cache(maxsize=1)
def get_gate_registry() -> LoadedGateRegistry:
    """Load and cache the shared V1 gate registry JSON."""
    raw = json.loads(_REGISTRY_PATH.read_text(encoding="utf-8"))
    limits_raw = raw["limits"]
    limits = CircuitLimitsConfig(
        default_max_qubits=int(limits_raw["default_max_qubits"]),
        default_max_clbits=int(limits_raw["default_max_clbits"]),
        default_max_operations=int(limits_raw["default_max_operations"]),
        default_max_payload_bytes=int(limits_raw["default_max_payload_bytes"]),
        max_name_length=int(limits_raw["max_name_length"]),
        max_operation_id_length=int(limits_raw["max_operation_id_length"]),
        max_abs_angle_radians=float(limits_raw["max_abs_angle_radians"]),
    )
    gates = tuple(
        GateDefinition(
            id=g["id"],
            symbol=g["symbol"],
            name=g["name"],
            category=g["category"],
            description=g["description"],
            num_qubits=int(g["num_qubits"]),
            control_count=int(g["control_count"]),
            target_count=int(g["target_count"]),
            num_clbits=int(g["num_clbits"]),
            num_params=int(g["num_params"]),
            param_names=tuple(g["param_names"]),
            param_units=g["param_units"],
            qiskit_method=g["qiskit_method"],
            render_kind=g["render_kind"],
            palette_group=g["palette_group"],
            accent=g["accent"],
        )
        for g in raw["gates"]
    )
    return LoadedGateRegistry(
        schema_version=str(raw["schema_version"]),
        aliases={str(k): str(v) for k, v in raw.get("aliases", {}).items()},
        limits=limits,
        gates=gates,
        by_id={g.id: g for g in gates},
    )
