"""Pydantic schemas for Code Lab AST conversion, simulation runs, and normalized results."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.circuits.qiskit_subset import SubsetSyntaxDiagnostic
from app.circuits.schemas import CircuitSummary

ExecutionMode = Literal["shot_based", "statevector", "validation_only"]
SimulationInputType = Literal["circuit_ir", "qiskit_subset"]
SimulationRunStatus = Literal[
    "queued",
    "running",
    "succeeded",
    "failed",
    "timed_out",
    "cancelled",
]


class FromQiskitSubsetRequest(BaseModel):
    """Static AST parsing & deterministic IR validation request."""

    source: str = Field(min_length=1, max_length=16_384)
    fallback_name: str | None = Field(default=None, max_length=120)


class FromQiskitSubsetData(BaseModel):
    """Result of static Qiskit-subset conversion into Canonical Circuit IR v1."""

    valid: bool
    schema_version: Literal["1.0"] = "1.0"
    circuit_name: str | None = None
    parsed_circuit: dict[str, Any] | None = None
    summary: CircuitSummary | None = None
    diagnostics: list[SubsetSyntaxDiagnostic] = Field(default_factory=list)


class ComplexAmplitudeItem(BaseModel):
    """One computational basis amplitude in normalized statevector output."""

    index: int = Field(ge=0)
    basis_state: str
    real: float
    imag: float
    probability: float = Field(ge=0.0, le=1.0)
    phase_radians: float


class MeasurementMappingEntry(BaseModel):
    """Explicit mapping of one measurement instruction in circuit order."""

    operation_id: str
    qubit: int = Field(ge=0)
    clbit: int = Field(ge=0)
    order_index: int = Field(ge=0)


class SimulationCapabilities(BaseModel):
    """Honest capability flags describing what the returned result represents."""

    supports_statevector: bool
    supports_shots: bool
    pre_measurement_statevector: bool
    has_measurements: bool
    exact_statevector_available: bool


class SimulationTiming(BaseModel):
    """Server/worker timing measurements for a single execution run."""

    queue_wait_ms: float | None = None
    translation_ms: float = Field(ge=0.0)
    simulation_ms: float = Field(ge=0.0)
    total_ms: float = Field(ge=0.0)
    started_at: str
    completed_at: str


class SimulationResultErrorItem(BaseModel):
    """Sanitized execution diagnostic inside normalized result payload."""

    code: str
    message: str
    line: int | None = None
    column: int | None = None


class NormalizedSimulationResult(BaseModel):
    """Machine-readable normalized execution result schema v1.0."""

    result_schema_version: Literal["1.0"] = "1.0"
    job_id: str
    status: Literal["succeeded", "failed", "timed_out", "cancelled"]
    input_type: SimulationInputType
    source_revision: int | None = None
    circuit_schema_version: Literal["1.0"] = "1.0"
    simulator_name: Literal["qiskit_aer"] = "qiskit_aer"
    simulator_version: str | None = None
    qiskit_version: str | None = None
    execution_mode: ExecutionMode
    simulator_method: str
    num_qubits: int = Field(ge=1)
    num_clbits: int = Field(ge=0)
    shots: int | None = None
    completed_shots: int | None = None
    counts: dict[str, int] | None = None
    observed_probabilities: dict[str, float] | None = None
    amplitudes: list[ComplexAmplitudeItem] | None = None
    norm_squared: float | None = None
    basis_order: str | None = None
    classical_bit_order: str | None = None
    measurement_mapping: list[MeasurementMappingEntry] = Field(default_factory=list)
    capabilities: SimulationCapabilities
    warnings: list[str] = Field(default_factory=list)
    timing: SimulationTiming
    errors: list[SimulationResultErrorItem] = Field(default_factory=list)


class CreateSimulationRunRequest(BaseModel):
    """Submit a circuit IR or supported Qiskit subset program for isolated Aer execution."""

    input_type: SimulationInputType
    execution_mode: ExecutionMode = "shot_based"
    shots: int | None = Field(default=1024, ge=1, le=8192)
    seed: int | None = Field(default=None, ge=0, le=2_147_483_647)
    pre_measurement_statevector: bool = False
    circuit: Any = None
    source: str | None = Field(default=None, max_length=16_384)
    fallback_name: str | None = Field(default=None, max_length=120)
    source_artifact_id: UUID | None = None
    source_artifact_revision: int | None = Field(default=None, ge=1)
    idempotency_key: str | None = Field(default=None, min_length=1, max_length=128)


class SimulationRunSummary(BaseModel):
    """Compact run history item for owner workspace/editor views."""

    id: UUID
    status: SimulationRunStatus
    input_type: SimulationInputType
    execution_mode: ExecutionMode
    simulator_name: str
    requested_shots: int | None = None
    circuit_fingerprint: str
    source_artifact_id: UUID | None = None
    source_artifact_revision: int | None = None
    attempt_count: int
    duration_ms: float | None = None
    error_code: str | None = None
    error_message: str | None = None
    created_at: datetime
    started_at: datetime | None = None
    completed_at: datetime | None = None
    cancelled_at: datetime | None = None


class SimulationRunDetail(SimulationRunSummary):
    """Complete simulation run record including bounded normalized result and canonical circuit."""

    result_schema_version: str
    result: NormalizedSimulationResult | None = None
    circuit_snapshot: dict[str, Any] | None = None
    config: dict[str, Any] = Field(default_factory=dict)
    retention_expires_at: datetime


class SimulationRunListData(BaseModel):
    """Paginated owner-scoped simulation run history."""

    items: list[SimulationRunSummary]
    total: int
    limit: int
    offset: int


class CodeLabExampleItem(BaseModel):
    """Curated educational Code Lab program loaded from shared examples."""

    id: str
    title: str
    recommended_mode: ExecutionMode
    recommended_shots: int
    demonstrates: str
    theoretical_expectation: str
    sampling_note: str
    source: str


class CodeLabExamplesData(BaseModel):
    """Response envelope payload for curated Code Lab examples."""

    schema_version: Literal["1.0"] = "1.0"
    examples: list[CodeLabExampleItem]
