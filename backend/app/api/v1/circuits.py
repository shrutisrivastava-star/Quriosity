"""Public deterministic Circuit IR v1 validation and Qiskit code-generation endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Request, status

from app.circuits.qiskit_codegen import build_safe_python_filename, generate_qiskit_code
from app.circuits.qiskit_subset import parse_qiskit_subset_to_ir
from app.circuits.schemas import (
    CircuitCodegenData,
    CircuitValidationData,
    CircuitValidationRequest,
)
from app.circuits.validator import validate_circuit_payload
from app.core.errors import AppError, get_request_id
from app.schemas.common import ApiResponse, ResponseMeta
from app.schemas.simulation import FromQiskitSubsetData, FromQiskitSubsetRequest

router = APIRouter(prefix="/circuits", tags=["circuits"])


@router.post(
    "/validate",
    response_model=ApiResponse[CircuitValidationData],
    summary="Validate a Canonical Circuit IR v1 payload deterministically",
)
async def validate_circuit(
    body: CircuitValidationRequest,
    request: Request,
) -> ApiResponse[CircuitValidationData]:
    """Validate circuit schema, bounds, gate arity, parameters, and measurement destinations."""
    settings = request.app.state.settings
    result, _ = validate_circuit_payload(
        body.circuit,
        max_qubits=settings.circuit_max_qubits,
        max_clbits=settings.circuit_max_clbits,
        max_operations=settings.circuit_max_operations,
        max_payload_bytes=settings.circuit_max_payload_bytes,
    )
    return ApiResponse[CircuitValidationData](
        data=result,
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )


@router.post(
    "/to-qiskit",
    response_model=ApiResponse[CircuitCodegenData],
    summary="Deterministically translate a valid Canonical Circuit IR v1 payload to Qiskit Python",
)
async def circuit_to_qiskit(
    body: CircuitValidationRequest,
    request: Request,
) -> ApiResponse[CircuitCodegenData]:
    """Validate Canonical Circuit IR v1 and emit deterministic Qiskit Python code."""
    settings = request.app.state.settings
    validation, canonical = validate_circuit_payload(
        body.circuit,
        max_qubits=settings.circuit_max_qubits,
        max_clbits=settings.circuit_max_clbits,
        max_operations=settings.circuit_max_operations,
        max_payload_bytes=settings.circuit_max_payload_bytes,
    )
    if not validation.valid or canonical is None or validation.summary is None:
        first_err = next((d for d in validation.diagnostics if d.severity == "error"), None)
        raise AppError(
            code="CIRCUIT_VALIDATION_FAILED",
            message=(
                first_err.message
                if first_err is not None
                else "Circuit failed deterministic validation."
            ),
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            details=[d.model_dump() for d in validation.diagnostics],
        )

    code = generate_qiskit_code(canonical)
    return ApiResponse[CircuitCodegenData](
        data=CircuitCodegenData(
            circuit_name=canonical.name,
            code=code,
            filename=build_safe_python_filename(canonical.name),
            summary=validation.summary,
            diagnostics=validation.diagnostics,
        ),
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )


@router.post(
    "/from-qiskit-subset",
    response_model=ApiResponse[FromQiskitSubsetData],
    summary="Statically parse supported V1 Qiskit Python into Canonical Circuit IR",
)
async def circuit_from_qiskit_subset(
    body: FromQiskitSubsetRequest,
    request: Request,
) -> ApiResponse[FromQiskitSubsetData]:
    """Convert documented V1 Qiskit subset code to Canonical Circuit IR without execution."""
    settings = request.app.state.settings
    parsed = parse_qiskit_subset_to_ir(
        body.source,
        max_qubits=settings.circuit_max_qubits,
        max_clbits=settings.circuit_max_clbits,
        max_operations=settings.circuit_max_operations,
        max_payload_bytes=settings.circuit_max_payload_bytes,
        fallback_name=body.fallback_name or "Code Lab Experiment",
    )
    summary = None
    if parsed.valid and parsed.normalized_circuit is not None:
        val_data, _ = validate_circuit_payload(
            parsed.normalized_circuit,
            max_qubits=settings.circuit_max_qubits,
            max_clbits=settings.circuit_max_clbits,
            max_operations=settings.circuit_max_operations,
            max_payload_bytes=settings.circuit_max_payload_bytes,
        )
        summary = val_data.summary

    return ApiResponse[FromQiskitSubsetData](
        data=FromQiskitSubsetData(
            valid=parsed.valid,
            circuit_name=parsed.circuit_name,
            parsed_circuit=parsed.normalized_circuit,
            summary=summary,
            diagnostics=parsed.diagnostics,
        ),
        meta=ResponseMeta(request_id=get_request_id(request)),
        error=None,
    )
