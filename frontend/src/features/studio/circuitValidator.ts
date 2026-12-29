import {
  CIRCUIT_LIMITS,
  CIRCUIT_SCHEMA_VERSION,
  GATE_ALIASES,
  GATE_BY_ID,
  computeCircuitSummary,
  normalizeCircuit,
  type CanonicalCircuitIR,
  type CircuitDiagnostic,
  type CircuitOperation,
  type CircuitValidationResult,
  type GateDefinition,
  type GateId,
} from './circuitIr';

const OPERATION_ID_RE = /^[A-Za-z0-9_-]+$/;
const TOP_LEVEL_KEYS = new Set([
  'schema_version',
  'name',
  'num_qubits',
  'num_clbits',
  'operations',
]);
const OPERATION_KEYS = new Set(['id', 'gate', 'qubits', 'clbits', 'params']);

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function isStrictInt(val: unknown): val is number {
  return typeof val === 'number' && Number.isInteger(val);
}

function isStrictFiniteNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val);
}

function hasControlChars(str: string): boolean {
  for (let i = 0; i < str.length; i += 1) {
    if (str.charCodeAt(i) < 32) {
      return true;
    }
  }
  return false;
}

export function validateCircuitLocally(rawPayload: unknown): CircuitValidationResult {
  const diagnostics: CircuitDiagnostic[] = [];

  if (!isRecord(rawPayload)) {
    diagnostics.push({
      code: 'CIRCUIT_INVALID_STRUCTURE',
      severity: 'error',
      operation_id: null,
      operation_index: null,
      field_path: '$',
      message: 'Circuit payload must be a JSON object.',
      suggested_action: "Supply a canonical Circuit IR object with schema_version '1.0'.",
    });
    return {
      valid: false,
      schema_version: null,
      normalized_circuit: null,
      summary: null,
      diagnostics,
      error_count: 1,
      warning_count: 0,
    };
  }

  try {
    const serializedBytes = new TextEncoder().encode(JSON.stringify(rawPayload)).length;
    if (serializedBytes > CIRCUIT_LIMITS.default_max_payload_bytes) {
      diagnostics.push({
        code: 'CIRCUIT_PAYLOAD_TOO_LARGE',
        severity: 'error',
        operation_id: null,
        operation_index: null,
        field_path: '$',
        message: `Circuit payload (${serializedBytes} bytes) exceeds maximum limit of ${CIRCUIT_LIMITS.default_max_payload_bytes} bytes.`,
        suggested_action: 'Reduce the number of operations or shorten circuit labels.',
      });
    }
  } catch {
    // Non-serializable payload handled below.
  }

  for (const key of Object.keys(rawPayload).sort()) {
    if (!TOP_LEVEL_KEYS.has(key)) {
      diagnostics.push({
        code: 'CIRCUIT_UNSUPPORTED_FIELD',
        severity: 'error',
        operation_id: null,
        operation_index: null,
        field_path: key,
        message: `Unsupported top-level field '${key}' is not part of Circuit IR v1.0.`,
        suggested_action: 'Remove UI-only or unrecognized fields from the canonical IR.',
      });
    }
  }

  const schemaVersion = rawPayload.schema_version;
  if (schemaVersion !== CIRCUIT_SCHEMA_VERSION) {
    diagnostics.push({
      code: 'CIRCUIT_UNSUPPORTED_SCHEMA_VERSION',
      severity: 'error',
      operation_id: null,
      operation_index: null,
      field_path: 'schema_version',
      message: `Unsupported or missing schema_version ${JSON.stringify(schemaVersion)}; expected '${CIRCUIT_SCHEMA_VERSION}'.`,
      suggested_action: `Set schema_version to '${CIRCUIT_SCHEMA_VERSION}'.`,
    });
  }

  const rawName = rawPayload.name;
  let cleanName = '';
  if (typeof rawName !== 'string') {
    diagnostics.push({
      code: 'CIRCUIT_INVALID_NAME',
      severity: 'error',
      operation_id: null,
      operation_index: null,
      field_path: 'name',
      message: 'Circuit name must be a non-empty string.',
      suggested_action: 'Provide a circuit name between 1 and 120 characters.',
    });
  } else {
    cleanName = rawName.trim();
    if (!cleanName || cleanName.length > CIRCUIT_LIMITS.max_name_length) {
      diagnostics.push({
        code: 'CIRCUIT_INVALID_NAME',
        severity: 'error',
        operation_id: null,
        operation_index: null,
        field_path: 'name',
        message: `Circuit name length must be 1..${CIRCUIT_LIMITS.max_name_length} non-whitespace characters.`,
        suggested_action: 'Enter a concise single-line circuit title.',
      });
    } else if (hasControlChars(cleanName)) {
      diagnostics.push({
        code: 'CIRCUIT_INVALID_NAME',
        severity: 'error',
        operation_id: null,
        operation_index: null,
        field_path: 'name',
        message: 'Circuit name cannot contain control or newline characters.',
        suggested_action: 'Use single-line printable characters for the circuit name.',
      });
    }
  }

  const rawNumQubits = rawPayload.num_qubits;
  let validQubits = false;
  if (!isStrictInt(rawNumQubits) || rawNumQubits < 1) {
    diagnostics.push({
      code: 'CIRCUIT_INVALID_WIRE_COUNT',
      severity: 'error',
      operation_id: null,
      operation_index: null,
      field_path: 'num_qubits',
      message: 'num_qubits must be a positive integer (>= 1).',
      suggested_action: 'Set num_qubits to an integer between 1 and 16.',
    });
  } else if (rawNumQubits > CIRCUIT_LIMITS.default_max_qubits) {
    diagnostics.push({
      code: 'CIRCUIT_QUBIT_LIMIT_EXCEEDED',
      severity: 'error',
      operation_id: null,
      operation_index: null,
      field_path: 'num_qubits',
      message: `num_qubits (${rawNumQubits}) exceeds configured maximum (${CIRCUIT_LIMITS.default_max_qubits}).`,
      suggested_action: `Reduce num_qubits to ${CIRCUIT_LIMITS.default_max_qubits} or fewer.`,
    });
  } else {
    validQubits = true;
  }

  const rawNumClbits = rawPayload.num_clbits;
  let validClbits = false;
  if (!isStrictInt(rawNumClbits) || rawNumClbits < 0) {
    diagnostics.push({
      code: 'CIRCUIT_INVALID_WIRE_COUNT',
      severity: 'error',
      operation_id: null,
      operation_index: null,
      field_path: 'num_clbits',
      message: 'num_clbits must be a non-negative integer (>= 0).',
      suggested_action: 'Set num_clbits to 0 or a positive integer.',
    });
  } else if (rawNumClbits > CIRCUIT_LIMITS.default_max_clbits) {
    diagnostics.push({
      code: 'CIRCUIT_CLBIT_LIMIT_EXCEEDED',
      severity: 'error',
      operation_id: null,
      operation_index: null,
      field_path: 'num_clbits',
      message: `num_clbits (${rawNumClbits}) exceeds configured maximum (${CIRCUIT_LIMITS.default_max_clbits}).`,
      suggested_action: `Reduce num_clbits to ${CIRCUIT_LIMITS.default_max_clbits} or fewer.`,
    });
  } else {
    validClbits = true;
  }

  const rawOps = rawPayload.operations;
  const normalizedOps: CircuitOperation[] = [];
  if (!Array.isArray(rawOps)) {
    diagnostics.push({
      code: 'CIRCUIT_INVALID_OPERATIONS',
      severity: 'error',
      operation_id: null,
      operation_index: null,
      field_path: 'operations',
      message: 'operations must be an array of operation objects.',
      suggested_action: 'Provide operations as a JSON array (empty [] for an empty circuit).',
    });
  } else {
    if (rawOps.length > CIRCUIT_LIMITS.default_max_operations) {
      diagnostics.push({
        code: 'CIRCUIT_OPERATION_LIMIT_EXCEEDED',
        severity: 'error',
        operation_id: null,
        operation_index: null,
        field_path: 'operations',
        message: `Circuit contains ${rawOps.length} operations, exceeding configured limit of ${CIRCUIT_LIMITS.default_max_operations}.`,
        suggested_action: `Reduce the operation count to ${CIRCUIT_LIMITS.default_max_operations} or fewer.`,
      });
    }

    const seenIds = new Set<string>();
    rawOps.forEach((rawOp, idx) => {
      const opPrefix = `operations[${idx}]`;
      if (!isRecord(rawOp)) {
        diagnostics.push({
          code: 'CIRCUIT_INVALID_OPERATION',
          severity: 'error',
          operation_id: null,
          operation_index: idx,
          field_path: opPrefix,
          message: 'Each operation entry must be a JSON object.',
          suggested_action: 'Replace malformed operation entry with a valid object.',
        });
        return;
      }

      const opIdStr = typeof rawOp.id === 'string' ? rawOp.id : null;

      for (const key of Object.keys(rawOp).sort()) {
        if (!OPERATION_KEYS.has(key)) {
          diagnostics.push({
            code: 'CIRCUIT_UNSUPPORTED_FIELD',
            severity: 'error',
            operation_id: opIdStr,
            operation_index: idx,
            field_path: `${opPrefix}.${key}`,
            message: `Unsupported operation field '${key}'. Classical conditions and non-canonical attributes are excluded in V1.`,
            suggested_action: `Remove '${key}' from the operation object.`,
          });
        }
      }

      if (
        typeof rawOp.id !== 'string' ||
        !rawOp.id ||
        rawOp.id.length > CIRCUIT_LIMITS.max_operation_id_length ||
        !OPERATION_ID_RE.test(rawOp.id)
      ) {
        diagnostics.push({
          code: 'CIRCUIT_INVALID_OPERATION_ID',
          severity: 'error',
          operation_id: opIdStr,
          operation_index: idx,
          field_path: `${opPrefix}.id`,
          message: 'Operation id must match ^[A-Za-z0-9_-]{1,64}$.',
          suggested_action: 'Assign a non-empty alphanumeric/hyphen/underscore id.',
        });
      } else if (seenIds.has(rawOp.id)) {
        diagnostics.push({
          code: 'CIRCUIT_DUPLICATE_OPERATION_ID',
          severity: 'error',
          operation_id: rawOp.id,
          operation_index: idx,
          field_path: `${opPrefix}.id`,
          message: `Duplicate operation id '${rawOp.id}'.`,
          suggested_action: 'Ensure every operation has a unique id.',
        });
      } else {
        seenIds.add(rawOp.id);
      }

      const rawGate = rawOp.gate;
      const gateDef: GateDefinition | undefined =
        typeof rawGate === 'string' ? GATE_BY_ID[rawGate as GateId] : undefined;
      if (!gateDef) {
        const aliasTarget = typeof rawGate === 'string' ? GATE_ALIASES[rawGate] : undefined;
        diagnostics.push({
          code: 'CIRCUIT_UNSUPPORTED_GATE',
          severity: 'error',
          operation_id: opIdStr,
          operation_index: idx,
          field_path: `${opPrefix}.gate`,
          message: `Unsupported or unknown gate ${JSON.stringify(rawGate)}.`,
          suggested_action: aliasTarget
            ? `Use canonical '${aliasTarget}' instead of '${rawGate}'.`
            : 'Choose a gate from the V1 registry (X..MEASURE).',
        });
      }

      // Qubits
      const rawQubits = rawOp.qubits;
      const parsedQubits: number[] = [];
      let qubitsOk = true;
      if (!Array.isArray(rawQubits)) {
        qubitsOk = false;
        diagnostics.push({
          code: 'CIRCUIT_INVALID_QUBIT_INDEX',
          severity: 'error',
          operation_id: opIdStr,
          operation_index: idx,
          field_path: `${opPrefix}.qubits`,
          message: 'qubits must be an array of zero-based integer wire indices.',
          suggested_action: 'Provide qubit operand indices inside an array.',
        });
      } else {
        const seenQ = new Set<number>();
        rawQubits.forEach((qVal, qPos) => {
          if (!isStrictInt(qVal) || qVal < 0) {
            qubitsOk = false;
            diagnostics.push({
              code: 'CIRCUIT_INVALID_QUBIT_INDEX',
              severity: 'error',
              operation_id: opIdStr,
              operation_index: idx,
              field_path: `${opPrefix}.qubits[${qPos}]`,
              message: `Qubit index ${JSON.stringify(qVal)} must be a non-negative integer.`,
              suggested_action: 'Use a zero-based integer qubit index.',
            });
            return;
          }
          if (validQubits && qVal >= (rawNumQubits as number)) {
            qubitsOk = false;
            diagnostics.push({
              code: 'CIRCUIT_QUBIT_OUT_OF_BOUNDS',
              severity: 'error',
              operation_id: opIdStr,
              operation_index: idx,
              field_path: `${opPrefix}.qubits[${qPos}]`,
              message: `Qubit q[${qVal}] is out of bounds for num_qubits=${rawNumQubits}.`,
              suggested_action: 'Add more qubits or target an existing qubit index.',
            });
            return;
          }
          if (seenQ.has(qVal)) {
            qubitsOk = false;
            diagnostics.push({
              code: 'CIRCUIT_DUPLICATE_QUBIT_OPERAND',
              severity: 'error',
              operation_id: opIdStr,
              operation_index: idx,
              field_path: `${opPrefix}.qubits[${qPos}]`,
              message: `Duplicate qubit operand q[${qVal}] within one operation.`,
              suggested_action: 'Select distinct control and target qubits.',
            });
            return;
          }
          seenQ.add(qVal);
          parsedQubits.push(qVal);
        });
        if (gateDef && rawQubits.length !== gateDef.num_qubits) {
          diagnostics.push({
            code: 'CIRCUIT_INVALID_QUBIT_ARITY',
            severity: 'error',
            operation_id: opIdStr,
            operation_index: idx,
            field_path: `${opPrefix}.qubits`,
            message: `Gate ${gateDef.id} requires ${gateDef.num_qubits} qubit(s), received ${rawQubits.length}.`,
            suggested_action: `Provide exactly ${gateDef.num_qubits} distinct qubit index(es).`,
          });
        }
      }

      // Clbits
      const rawClbits = rawOp.clbits === undefined ? [] : rawOp.clbits;
      const parsedClbits: number[] = [];
      if (!Array.isArray(rawClbits)) {
        diagnostics.push({
          code: 'CIRCUIT_INVALID_CLBIT_INDEX',
          severity: 'error',
          operation_id: opIdStr,
          operation_index: idx,
          field_path: `${opPrefix}.clbits`,
          message: 'clbits must be an array of classical bit indices when present.',
          suggested_action: 'Provide classical bit indices as an integer array.',
        });
      } else {
        rawClbits.forEach((cVal, cPos) => {
          if (!isStrictInt(cVal) || cVal < 0) {
            diagnostics.push({
              code: 'CIRCUIT_INVALID_CLBIT_INDEX',
              severity: 'error',
              operation_id: opIdStr,
              operation_index: idx,
              field_path: `${opPrefix}.clbits[${cPos}]`,
              message: `Classical bit index ${JSON.stringify(cVal)} must be a non-negative integer.`,
              suggested_action: 'Use a zero-based integer classical bit index.',
            });
            return;
          }
          if (validClbits && cVal >= (rawNumClbits as number)) {
            diagnostics.push({
              code: 'CIRCUIT_CLBIT_OUT_OF_BOUNDS',
              severity: 'error',
              operation_id: opIdStr,
              operation_index: idx,
              field_path: `${opPrefix}.clbits[${cPos}]`,
              message: `Classical bit c[${cVal}] is out of bounds for num_clbits=${rawNumClbits}.`,
              suggested_action: 'Add a classical bit or map measurement to an existing bit.',
            });
            return;
          }
          parsedClbits.push(cVal);
        });
        if (gateDef && rawClbits.length !== gateDef.num_clbits) {
          diagnostics.push({
            code: 'CIRCUIT_INVALID_CLBIT_ARITY',
            severity: 'error',
            operation_id: opIdStr,
            operation_index: idx,
            field_path: `${opPrefix}.clbits`,
            message: `Gate ${gateDef.id} requires ${gateDef.num_clbits} classical destination bit(s), received ${rawClbits.length}.`,
            suggested_action:
              gateDef.num_clbits > 0
                ? 'Select a classical bit destination for measurement.'
                : 'Omit clbits or leave [] for non-measurement gates.',
          });
        }
      }

      // Params
      const rawParams = rawOp.params;
      const parsedParams: number[] = [];
      if (!Array.isArray(rawParams)) {
        diagnostics.push({
          code: 'CIRCUIT_INVALID_PARAM_VALUE',
          severity: 'error',
          operation_id: opIdStr,
          operation_index: idx,
          field_path: `${opPrefix}.params`,
          message: 'params must be an array of finite numbers in radians.',
          suggested_action: 'Supply numerical radian parameters inside an array.',
        });
      } else {
        rawParams.forEach((pVal, pPos) => {
          if (typeof pVal !== 'number') {
            diagnostics.push({
              code: 'CIRCUIT_INVALID_PARAM_VALUE',
              severity: 'error',
              operation_id: opIdStr,
              operation_index: idx,
              field_path: `${opPrefix}.params[${pPos}]`,
              message: `Parameter ${JSON.stringify(pVal)} must be a finite number.`,
              suggested_action: 'Enter a finite numerical radian value.',
            });
            return;
          }
          if (!isStrictFiniteNumber(pVal)) {
            diagnostics.push({
              code: 'CIRCUIT_NON_FINITE_PARAM',
              severity: 'error',
              operation_id: opIdStr,
              operation_index: idx,
              field_path: `${opPrefix}.params[${pPos}]`,
              message: 'Rotation angle cannot be NaN or infinite.',
              suggested_action: 'Replace with a finite radian angle (e.g. 1.570796).',
            });
            return;
          }
          if (Math.abs(pVal) > CIRCUIT_LIMITS.max_abs_angle_radians) {
            diagnostics.push({
              code: 'CIRCUIT_PARAM_OUT_OF_RANGE',
              severity: 'error',
              operation_id: opIdStr,
              operation_index: idx,
              field_path: `${opPrefix}.params[${pPos}]`,
              message: `Rotation angle ${pVal} exceeds safe absolute bound ${CIRCUIT_LIMITS.max_abs_angle_radians}.`,
              suggested_action: 'Use an equivalent angle closer to [-2π, 2π].',
            });
            return;
          }
          parsedParams.push(pVal === 0 ? 0 : pVal);
        });
        if (gateDef && rawParams.length !== gateDef.num_params) {
          diagnostics.push({
            code: 'CIRCUIT_INVALID_PARAM_COUNT',
            severity: 'error',
            operation_id: opIdStr,
            operation_index: idx,
            field_path: `${opPrefix}.params`,
            message: `Gate ${gateDef.id} requires ${gateDef.num_params} parameter(s), received ${rawParams.length}.`,
            suggested_action:
              gateDef.num_params === 1
                ? 'Provide one radian angle parameter.'
                : 'Leave params as [] for non-parametric gates.',
          });
        }
      }

      if (
        gateDef &&
        opIdStr !== null &&
        qubitsOk &&
        parsedQubits.length === gateDef.num_qubits &&
        parsedClbits.length === gateDef.num_clbits &&
        parsedParams.length === gateDef.num_params
      ) {
        normalizedOps.push({
          id: opIdStr,
          gate: gateDef.id,
          qubits: parsedQubits,
          ...(parsedClbits.length > 0 ? { clbits: parsedClbits } : {}),
          params: parsedParams,
        });
      }
    });
  }

  const errors = diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0 || !validQubits || !validClbits) {
    return {
      valid: false,
      schema_version: typeof schemaVersion === 'string' ? schemaVersion : null,
      normalized_circuit: null,
      summary: null,
      diagnostics,
      error_count: errors.length,
      warning_count: diagnostics.filter((d) => d.severity === 'warning').length,
    };
  }

  const canonical = normalizeCircuit({
    schema_version: '1.0',
    name: cleanName,
    num_qubits: rawNumQubits as number,
    num_clbits: rawNumClbits as number,
    operations: normalizedOps,
  } as CanonicalCircuitIR);

  if (canonical.operations.length === 0) {
    diagnostics.push({
      code: 'CIRCUIT_EMPTY',
      severity: 'info',
      operation_id: null,
      operation_index: null,
      field_path: 'operations',
      message: 'Circuit contains no operations yet (identity evolution).',
      suggested_action: 'Place quantum gates or measurements onto the circuit canvas.',
    });
  } else {
    const measuredQubits = new Set<number>();
    const usedClbits = new Set<number>();
    let hasMeasurement = false;
    canonical.operations.forEach((op, idx) => {
      if (op.gate === 'MEASURE') {
        hasMeasurement = true;
        const targetQ = op.qubits[0];
        const destC = op.clbits?.[0] ?? 0;
        if (usedClbits.has(destC)) {
          diagnostics.push({
            code: 'CIRCUIT_CLBIT_OVERWRITE',
            severity: 'warning',
            operation_id: op.id,
            operation_index: idx,
            field_path: `operations[${idx}].clbits[0]`,
            message: `Classical bit c[${destC}] is targeted by multiple MEASURE operations; later measurements overwrite earlier bits.`,
            suggested_action: 'Use a separate classical bit if you need both outcomes preserved.',
          });
        }
        usedClbits.add(destC);
        measuredQubits.add(targetQ);
      } else if (op.qubits.some((q) => measuredQubits.has(q))) {
        diagnostics.push({
          code: 'CIRCUIT_MID_CIRCUIT_OPERATION',
          severity: 'warning',
          operation_id: op.id,
          operation_index: idx,
          field_path: `operations[${idx}]`,
          message: `Gate ${op.gate} acts after a measurement on the same qubit (mid-circuit operation; requires shot-based execution rather than pure statevector).`,
          suggested_action: 'Move measurements to the end if a pure statevector run is intended.',
        });
      }
    });
    if (!hasMeasurement) {
      diagnostics.push({
        code: 'CIRCUIT_NO_MEASUREMENTS',
        severity: 'info',
        operation_id: null,
        operation_index: null,
        field_path: 'operations',
        message: 'Circuit has no measurements (valid for statevector analysis).',
        suggested_action: 'Add MEASURE operations when preparing shot-based sampling.',
      });
    }
  }

  return {
    valid: true,
    schema_version: '1.0',
    normalized_circuit: canonical,
    summary: computeCircuitSummary(canonical),
    diagnostics,
    error_count: 0,
    warning_count: diagnostics.filter((d) => d.severity === 'warning').length,
  };
}
