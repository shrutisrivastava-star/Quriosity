import { defaultApiClient, isRecord } from './client';
import type { CanonicalCircuitIR, CircuitSummary } from '../../features/studio/circuitIr';

export type ExecutionMode = 'shot_based' | 'statevector' | 'validation_only';
export type SimulationInputType = 'circuit_ir' | 'qiskit_subset';
export type SimulationRunStatus =
  'queued' | 'running' | 'succeeded' | 'failed' | 'timed_out' | 'cancelled';

export interface SubsetSyntaxDiagnostic {
  code: string;
  severity: 'error' | 'warning';
  message: string;
  line: number;
  column: number;
  end_line?: number | null;
  end_column?: number | null;
  unsupported_construct?: string | null;
  suggested_alternative?: string | null;
}

export interface FromQiskitSubsetData {
  valid: boolean;
  schema_version: '1.0';
  circuit_name: string | null;
  parsed_circuit: CanonicalCircuitIR | null;
  summary: CircuitSummary | null;
  diagnostics: SubsetSyntaxDiagnostic[];
}

export interface ComplexAmplitudeItem {
  index: number;
  basis_state: string;
  real: number;
  imag: number;
  probability: number;
  phase_radians: number;
}

export interface MeasurementMappingEntry {
  operation_id: string;
  qubit: number;
  clbit: number;
  order_index: number;
}

export interface SimulationCapabilities {
  supports_statevector: boolean;
  supports_shots: boolean;
  pre_measurement_statevector: boolean;
  has_measurements: boolean;
  exact_statevector_available: boolean;
}

export interface SimulationTiming {
  queue_wait_ms: number | null;
  translation_ms: number;
  simulation_ms: number;
  total_ms: number;
  started_at: string;
  completed_at: string;
}

export interface SimulationResultErrorItem {
  code: string;
  message: string;
  line?: number | null;
  column?: number | null;
}

export interface NormalizedSimulationResult {
  result_schema_version: '1.0';
  job_id: string;
  status: 'succeeded' | 'failed' | 'timed_out' | 'cancelled';
  input_type: SimulationInputType;
  source_revision: number | null;
  circuit_schema_version: '1.0';
  simulator_name: 'qiskit_aer';
  simulator_version: string | null;
  qiskit_version: string | null;
  execution_mode: ExecutionMode;
  simulator_method: string;
  num_qubits: number;
  num_clbits: number;
  shots: number | null;
  completed_shots: number | null;
  counts: Record<string, number> | null;
  observed_probabilities: Record<string, number> | null;
  amplitudes: ComplexAmplitudeItem[] | null;
  norm_squared: number | null;
  basis_order: string | null;
  classical_bit_order: string | null;
  measurement_mapping: MeasurementMappingEntry[];
  capabilities: SimulationCapabilities;
  warnings: string[];
  timing: SimulationTiming;
  errors: SimulationResultErrorItem[];
}

export interface SimulationRunSummary {
  id: string;
  status: SimulationRunStatus;
  input_type: SimulationInputType;
  execution_mode: ExecutionMode;
  simulator_name: string;
  requested_shots: number | null;
  circuit_fingerprint: string;
  source_artifact_id: string | null;
  source_artifact_revision: number | null;
  attempt_count: number;
  duration_ms: number | null;
  error_code: string | null;
  error_message: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
}

export interface SimulationRunDetail extends SimulationRunSummary {
  result_schema_version: string;
  result: NormalizedSimulationResult | null;
  circuit_snapshot?: CanonicalCircuitIR | null;
  config: Record<string, unknown>;
  retention_expires_at: string;
}

export interface SimulationRunListData {
  items: SimulationRunSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface CodeLabExampleItem {
  id: string;
  title: string;
  recommended_mode: ExecutionMode;
  recommended_shots: number;
  demonstrates: string;
  theoretical_expectation: string;
  sampling_note: string;
  source: string;
}

export interface CodeLabExamplesData {
  schema_version: '1.0';
  examples: CodeLabExampleItem[];
}

export interface CreateSimulationRunInput {
  input_type: SimulationInputType;
  execution_mode: ExecutionMode;
  shots?: number | null;
  seed?: number | null;
  pre_measurement_statevector?: boolean;
  circuit?: CanonicalCircuitIR | null;
  source?: string | null;
  fallback_name?: string | null;
  source_artifact_id?: string | null;
  source_artifact_revision?: number | null;
  idempotency_key?: string;
}

function isFromQiskitSubsetData(value: unknown): value is FromQiskitSubsetData {
  return (
    isRecord(value) &&
    typeof value.valid === 'boolean' &&
    value.schema_version === '1.0' &&
    Array.isArray(value.diagnostics)
  );
}

function isCodeLabExamplesData(value: unknown): value is CodeLabExamplesData {
  return isRecord(value) && value.schema_version === '1.0' && Array.isArray(value.examples);
}

function isSimulationRunSummary(value: unknown): value is SimulationRunSummary {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.status === 'string' &&
    typeof value.input_type === 'string' &&
    typeof value.execution_mode === 'string' &&
    typeof value.circuit_fingerprint === 'string'
  );
}

function isSimulationRunDetail(value: unknown): value is SimulationRunDetail {
  return (
    isSimulationRunSummary(value) && isRecord((value as unknown as Record<string, unknown>).config)
  );
}

function isSimulationRunListData(value: unknown): value is SimulationRunListData {
  return (
    isRecord(value) &&
    Array.isArray(value.items) &&
    value.items.every(isSimulationRunSummary) &&
    typeof value.total === 'number'
  );
}

const SIM_TIMEOUT_MS = 20_000;

export function createSimulationApi(client = defaultApiClient) {
  return {
    async convertQiskitSubset(
      source: string,
      fallbackName?: string,
      signal?: AbortSignal,
    ): Promise<FromQiskitSubsetData> {
      const envelope = await client.request(
        'POST',
        '/circuits/from-qiskit-subset',
        isFromQiskitSubsetData,
        {
          body: { source, fallback_name: fallbackName ?? null },
          signal,
          timeoutMs: SIM_TIMEOUT_MS,
        },
      );
      return envelope.data!;
    },

    async listCodeLabExamples(signal?: AbortSignal): Promise<CodeLabExamplesData> {
      const envelope = await client.get('/code-lab/examples', isCodeLabExamplesData, {
        signal,
        timeoutMs: SIM_TIMEOUT_MS,
      });
      return envelope.data!;
    },

    async createSimulationRun(
      accessToken: string,
      input: CreateSimulationRunInput,
      signal?: AbortSignal,
    ): Promise<SimulationRunDetail> {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${accessToken}`,
      };
      if (input.idempotency_key) {
        headers['Idempotency-Key'] = input.idempotency_key;
      }
      const envelope = await client.request('POST', '/simulation-runs', isSimulationRunDetail, {
        headers,
        body: input,
        signal,
        timeoutMs: SIM_TIMEOUT_MS,
      });
      return envelope.data!;
    },

    async listSimulationRuns(
      accessToken: string,
      params?: { sourceArtifactId?: string; limit?: number; offset?: number },
      signal?: AbortSignal,
    ): Promise<SimulationRunListData> {
      const search = new URLSearchParams();
      if (params?.sourceArtifactId) {
        search.set('source_artifact_id', params.sourceArtifactId);
      }
      if (typeof params?.limit === 'number') {
        search.set('limit', String(params.limit));
      }
      if (typeof params?.offset === 'number') {
        search.set('offset', String(params.offset));
      }
      const suffix = search.toString() ? `?${search.toString()}` : '';
      const envelope = await client.get(`/simulation-runs${suffix}`, isSimulationRunListData, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal,
        timeoutMs: SIM_TIMEOUT_MS,
      });
      return envelope.data!;
    },

    async getSimulationRun(
      accessToken: string,
      runId: string,
      signal?: AbortSignal,
    ): Promise<SimulationRunDetail> {
      const envelope = await client.get(
        `/simulation-runs/${encodeURIComponent(runId)}`,
        isSimulationRunDetail,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal,
          timeoutMs: SIM_TIMEOUT_MS,
        },
      );
      return envelope.data!;
    },

    async cancelSimulationRun(
      accessToken: string,
      runId: string,
      signal?: AbortSignal,
    ): Promise<SimulationRunDetail> {
      const envelope = await client.request(
        'POST',
        `/simulation-runs/${encodeURIComponent(runId)}/cancel`,
        isSimulationRunDetail,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal,
          timeoutMs: SIM_TIMEOUT_MS,
        },
      );
      return envelope.data!;
    },
  };
}

export const defaultSimulationApi = createSimulationApi();
