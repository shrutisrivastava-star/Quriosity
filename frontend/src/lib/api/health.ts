import { ApiClientError, defaultApiClient, isRecord } from './client';
import type { ApiEnvelope } from './client';

export interface LivenessData {
  status: 'alive';
  service: string;
}

export interface DependencyCheck {
  status: 'ok' | 'unavailable' | 'not_configured';
  required: boolean;
  detail?: string | null;
  latency_ms?: number | null;
}

export interface ReadinessData {
  status: 'ready' | 'not_ready';
  service: string;
  environment: string;
  dependencies: Record<string, DependencyCheck>;
}

const DEPENDENCY_STATUSES = new Set(['ok', 'unavailable', 'not_configured']);

function isLivenessData(value: unknown): value is LivenessData {
  return (
    isRecord(value) &&
    value.status === 'alive' &&
    typeof value.service === 'string' &&
    value.service.length > 0
  );
}

function isDependencyCheck(value: unknown): value is DependencyCheck {
  return (
    isRecord(value) &&
    typeof value.status === 'string' &&
    DEPENDENCY_STATUSES.has(value.status) &&
    typeof value.required === 'boolean' &&
    (value.detail === undefined || value.detail === null || typeof value.detail === 'string') &&
    (value.latency_ms === undefined ||
      value.latency_ms === null ||
      (typeof value.latency_ms === 'number' && Number.isFinite(value.latency_ms)))
  );
}

function isReadinessData(value: unknown): value is ReadinessData {
  if (
    !isRecord(value) ||
    (value.status !== 'ready' && value.status !== 'not_ready') ||
    typeof value.service !== 'string' ||
    value.service.length === 0 ||
    typeof value.environment !== 'string' ||
    !isRecord(value.dependencies)
  ) {
    return false;
  }

  return Object.values(value.dependencies).every(isDependencyCheck);
}

export async function fetchLiveness(signal?: AbortSignal): Promise<ApiEnvelope<LivenessData>> {
  return defaultApiClient.get('/health/live', isLivenessData, { signal });
}

export async function fetchReadiness(signal?: AbortSignal): Promise<ApiEnvelope<ReadinessData>> {
  try {
    return await defaultApiClient.get('/health/ready', isReadinessData, {
      signal,
      timeoutMs: 12_000,
    });
  } catch (error) {
    // Readiness returns HTTP 503 with a structured ReadinessData envelope when required deps fail.
    if (
      error instanceof ApiClientError &&
      error.kind === 'http' &&
      error.envelope &&
      isReadinessData(error.envelope.data)
    ) {
      return error.envelope as ApiEnvelope<ReadinessData>;
    }
    throw error;
  }
}
