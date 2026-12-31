import { defaultApiClient, isRecord } from './client';
import type {
  CanonicalCircuitIR,
  CircuitCodegenResult,
  CircuitSummary,
  CircuitValidationResult,
} from '../../features/studio/circuitIr';

import type { ExecutionMode } from './simulation';

export interface SavedArtifactSummary {
  id: string;
  kind: 'circuit' | 'code';
  name: string;
  schema_version: string;
  revision: number;
  summary: CircuitSummary | null;
  created_at: string;
  updated_at: string;
}

export interface CodeExperimentPayload {
  schema_version: '1.0';
  name: string;
  source: string;
  preferred_mode: ExecutionMode;
  preferred_shots: number;
  pre_measurement_statevector: boolean;
}

export interface SavedArtifactDetail extends SavedArtifactSummary {
  payload: CanonicalCircuitIR;
}

export interface SavedCodeArtifactDetail extends SavedArtifactSummary {
  kind: 'code';
  payload: CodeExperimentPayload;
}

export interface SavedArtifactListData {
  items: SavedArtifactSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface DeleteArtifactData {
  deleted: boolean;
  id: string;
}

function isCircuitSummary(value: unknown): value is CircuitSummary {
  return (
    isRecord(value) &&
    typeof value.num_qubits === 'number' &&
    typeof value.num_clbits === 'number' &&
    typeof value.operation_count === 'number' &&
    typeof value.gate_count === 'number' &&
    typeof value.measurement_count === 'number' &&
    typeof value.depth === 'number' &&
    isRecord(value.gate_breakdown)
  );
}

function isCircuitValidationResult(value: unknown): value is CircuitValidationResult {
  return (
    isRecord(value) &&
    typeof value.valid === 'boolean' &&
    Array.isArray(value.diagnostics) &&
    typeof value.error_count === 'number' &&
    typeof value.warning_count === 'number'
  );
}

function isCircuitCodegenResult(value: unknown): value is CircuitCodegenResult {
  return (
    isRecord(value) &&
    typeof value.code === 'string' &&
    typeof value.filename === 'string' &&
    typeof value.circuit_name === 'string' &&
    isCircuitSummary(value.summary)
  );
}

function isSavedArtifactSummary(value: unknown): value is SavedArtifactSummary {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    (value.kind === 'circuit' || value.kind === 'code') &&
    typeof value.name === 'string' &&
    typeof value.schema_version === 'string' &&
    typeof value.revision === 'number' &&
    typeof value.created_at === 'string' &&
    typeof value.updated_at === 'string'
  );
}

function isCodeExperimentPayload(value: unknown): value is CodeExperimentPayload {
  return (
    isRecord(value) &&
    value.schema_version === '1.0' &&
    typeof value.name === 'string' &&
    typeof value.source === 'string'
  );
}

function isSavedArtifactDetail(value: unknown): value is SavedArtifactDetail {
  return (
    isSavedArtifactSummary(value) && isRecord((value as unknown as Record<string, unknown>).payload)
  );
}

function isSavedCodeArtifactDetail(value: unknown): value is SavedCodeArtifactDetail {
  return (
    isSavedArtifactSummary(value) &&
    value.kind === 'code' &&
    isCodeExperimentPayload((value as unknown as Record<string, unknown>).payload)
  );
}

function isSavedArtifactListData(value: unknown): value is SavedArtifactListData {
  return (
    isRecord(value) &&
    Array.isArray(value.items) &&
    value.items.every(isSavedArtifactSummary) &&
    typeof value.total === 'number' &&
    typeof value.limit === 'number' &&
    typeof value.offset === 'number'
  );
}

function isDeleteArtifactData(value: unknown): value is DeleteArtifactData {
  return isRecord(value) && typeof value.deleted === 'boolean' && typeof value.id === 'string';
}

const STUDIO_TIMEOUT_MS = 20_000;

export function createStudioApi(client = defaultApiClient) {
  return {
    async validateCircuit(
      circuit: unknown,
      signal?: AbortSignal,
    ): Promise<CircuitValidationResult> {
      const envelope = await client.request(
        'POST',
        '/circuits/validate',
        isCircuitValidationResult,
        {
          body: { circuit },
          signal,
          timeoutMs: STUDIO_TIMEOUT_MS,
        },
      );
      return envelope.data!;
    },

    async toQiskit(circuit: unknown, signal?: AbortSignal): Promise<CircuitCodegenResult> {
      const envelope = await client.request('POST', '/circuits/to-qiskit', isCircuitCodegenResult, {
        body: { circuit },
        signal,
        timeoutMs: STUDIO_TIMEOUT_MS,
      });
      return envelope.data!;
    },

    async listMyCircuits(
      accessToken: string,
      params?: { q?: string; limit?: number; offset?: number; kind?: 'circuit' | 'code' },
      signal?: AbortSignal,
    ): Promise<SavedArtifactListData> {
      const search = new URLSearchParams({ kind: params?.kind ?? 'circuit' });
      if (params?.q && params.q.trim()) {
        search.set('q', params.q.trim());
      }
      if (typeof params?.limit === 'number') {
        search.set('limit', String(params.limit));
      }
      if (typeof params?.offset === 'number') {
        search.set('offset', String(params.offset));
      }
      const envelope = await client.get(
        `/me/artifacts?${search.toString()}`,
        isSavedArtifactListData,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal,
          timeoutMs: STUDIO_TIMEOUT_MS,
        },
      );
      return envelope.data!;
    },

    async listMyCodeExperiments(
      accessToken: string,
      params?: { q?: string; limit?: number; offset?: number },
      signal?: AbortSignal,
    ): Promise<SavedArtifactListData> {
      return this.listMyCircuits(accessToken, { ...params, kind: 'code' }, signal);
    },

    async createCodeArtifact(
      accessToken: string,
      codeExperiment: CodeExperimentPayload,
      signal?: AbortSignal,
    ): Promise<SavedCodeArtifactDetail> {
      const envelope = await client.request('POST', '/me/artifacts', isSavedCodeArtifactDetail, {
        headers: { Authorization: `Bearer ${accessToken}` },
        body: {
          kind: 'code',
          name: codeExperiment.name.trim(),
          code_experiment: codeExperiment,
        },
        signal,
        timeoutMs: STUDIO_TIMEOUT_MS,
      });
      return envelope.data!;
    },

    async getCodeArtifact(
      accessToken: string,
      artifactId: string,
      signal?: AbortSignal,
    ): Promise<SavedCodeArtifactDetail> {
      const envelope = await client.get(
        `/artifacts/${encodeURIComponent(artifactId)}`,
        isSavedCodeArtifactDetail,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal,
          timeoutMs: STUDIO_TIMEOUT_MS,
        },
      );
      return envelope.data!;
    },

    async updateCodeArtifact(
      accessToken: string,
      artifactId: string,
      patch: {
        expected_revision: number;
        name?: string;
        code_experiment?: CodeExperimentPayload;
      },
      signal?: AbortSignal,
    ): Promise<SavedCodeArtifactDetail> {
      const envelope = await client.request(
        'PATCH',
        `/artifacts/${encodeURIComponent(artifactId)}`,
        isSavedCodeArtifactDetail,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          body: patch,
          signal,
          timeoutMs: STUDIO_TIMEOUT_MS,
        },
      );
      return envelope.data!;
    },

    async createCircuitArtifact(
      accessToken: string,
      circuit: CanonicalCircuitIR,
      signal?: AbortSignal,
    ): Promise<SavedArtifactDetail> {
      const envelope = await client.request('POST', '/me/artifacts', isSavedArtifactDetail, {
        headers: { Authorization: `Bearer ${accessToken}` },
        body: { kind: 'circuit', name: circuit.name.trim(), circuit },
        signal,
        timeoutMs: STUDIO_TIMEOUT_MS,
      });
      return envelope.data!;
    },

    async getCircuitArtifact(
      accessToken: string,
      artifactId: string,
      signal?: AbortSignal,
    ): Promise<SavedArtifactDetail> {
      const envelope = await client.get(
        `/artifacts/${encodeURIComponent(artifactId)}`,
        isSavedArtifactDetail,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal,
          timeoutMs: STUDIO_TIMEOUT_MS,
        },
      );
      return envelope.data!;
    },

    async updateCircuitArtifact(
      accessToken: string,
      artifactId: string,
      patch: { expected_revision: number; name?: string; circuit?: CanonicalCircuitIR },
      signal?: AbortSignal,
    ): Promise<SavedArtifactDetail> {
      const envelope = await client.request(
        'PATCH',
        `/artifacts/${encodeURIComponent(artifactId)}`,
        isSavedArtifactDetail,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          body: patch,
          signal,
          timeoutMs: STUDIO_TIMEOUT_MS,
        },
      );
      return envelope.data!;
    },

    async deleteCircuitArtifact(
      accessToken: string,
      artifactId: string,
    ): Promise<DeleteArtifactData> {
      const envelope = await client.request(
        'DELETE',
        `/artifacts/${encodeURIComponent(artifactId)}`,
        isDeleteArtifactData,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          timeoutMs: STUDIO_TIMEOUT_MS,
        },
      );
      return envelope.data!;
    },
  };
}

export const defaultStudioApi = createStudioApi();
