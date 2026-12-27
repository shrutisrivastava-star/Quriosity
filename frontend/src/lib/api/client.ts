export interface ApiErrorDetail {
  code: string;
  message: string;
  details?: Array<Record<string, unknown>> | null;
}

export interface ApiResponseMeta {
  request_id: string;
  timestamp: string;
}

export interface ApiEnvelope<T> {
  data: T | null;
  meta: ApiResponseMeta;
  error: ApiErrorDetail | null;
}

export type ApiClientErrorKind = 'http' | 'network' | 'timeout' | 'invalid_response' | 'aborted';

export class ApiClientError extends Error {
  readonly kind: ApiClientErrorKind;
  readonly status?: number;
  readonly code?: string;
  readonly requestId?: string;
  readonly envelope?: ApiEnvelope<unknown>;

  constructor(
    kind: ApiClientErrorKind,
    message: string,
    options?: {
      status?: number;
      code?: string;
      requestId?: string;
      envelope?: ApiEnvelope<unknown>;
    },
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.kind = kind;
    this.status = options?.status;
    this.code = options?.code;
    this.requestId = options?.requestId;
    this.envelope = options?.envelope;
  }
}

export interface ApiClientOptions {
  basePath?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const DEFAULT_BASE_PATH = '/api/v1';
const DEFAULT_TIMEOUT_MS = 5000;

function normalizeBasePath(raw: string | undefined): string {
  const trimmed = (raw ?? DEFAULT_BASE_PATH).trim();
  if (!trimmed) {
    return DEFAULT_BASE_PATH;
  }
  return trimmed.replace(/\/+$/, '');
}

function parseTimeoutMs(raw: string | number | undefined): number {
  const value = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    return DEFAULT_TIMEOUT_MS;
  }
  return value;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isResponseMeta(value: unknown): value is ApiResponseMeta {
  return (
    isRecord(value) &&
    typeof value.request_id === 'string' &&
    value.request_id.length > 0 &&
    typeof value.timestamp === 'string' &&
    value.timestamp.length > 0
  );
}

function isErrorDetail(value: unknown): value is ApiErrorDetail {
  return (
    isRecord(value) &&
    typeof value.code === 'string' &&
    value.code.length > 0 &&
    typeof value.message === 'string'
  );
}

export function parseApiEnvelope<T>(
  raw: unknown,
  validateData: (value: unknown) => value is T,
): ApiEnvelope<T> {
  if (!isRecord(raw) || !('data' in raw) || !('meta' in raw) || !('error' in raw)) {
    throw new ApiClientError('invalid_response', 'API response did not match expected envelope.');
  }

  if (!isResponseMeta(raw.meta)) {
    throw new ApiClientError('invalid_response', 'API response metadata is missing or invalid.');
  }

  if (raw.error !== null && !isErrorDetail(raw.error)) {
    throw new ApiClientError('invalid_response', 'API error payload is invalid.');
  }

  if (raw.data !== null && !validateData(raw.data)) {
    throw new ApiClientError('invalid_response', 'API response data did not match schema.');
  }

  return {
    data: raw.data,
    meta: raw.meta,
    error: raw.error,
  };
}

export interface RequestInitOptions {
  body?: unknown;
  headers?: Record<string, string>;
  credentials?: RequestCredentials;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export function createApiClient(options: ApiClientOptions = {}) {
  const basePath = normalizeBasePath(options.basePath ?? import.meta.env.VITE_API_BASE_PATH);
  const timeoutMs = parseTimeoutMs(options.timeoutMs ?? import.meta.env.VITE_API_TIMEOUT_MS);

  async function request<T>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    validateData: (value: unknown) => value is T,
    init?: RequestInitOptions,
  ): Promise<ApiEnvelope<T>> {
    const fetchFn = options.fetchImpl ?? globalThis.fetch;
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const url = `${basePath}${normalizedPath}`;

    const controller = new AbortController();
    let timedOut = false;

    const timeoutId = globalThis.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, init?.timeoutMs ?? timeoutMs);

    const onExternalAbort = () => {
      controller.abort();
    };

    if (init?.signal) {
      if (init.signal.aborted) {
        globalThis.clearTimeout(timeoutId);
        throw new ApiClientError('aborted', 'Request was cancelled.');
      }
      init.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    const requestHeaders: Record<string, string> = {
      Accept: 'application/json',
      ...(init?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    };

    try {
      const response = await fetchFn(url, {
        method,
        headers: requestHeaders,
        body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
        credentials: init?.credentials,
        signal: controller.signal,
      });

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        if (!response.ok) {
          throw new ApiClientError('http', `Backend returned HTTP ${response.status}.`, {
            status: response.status,
          });
        }
        throw new ApiClientError('invalid_response', 'Backend response was not valid JSON.', {
          status: response.status,
        });
      }

      const envelope = parseApiEnvelope(payload, validateData);

      if (!response.ok || envelope.error !== null) {
        throw new ApiClientError(
          'http',
          envelope.error?.message ?? `Backend returned HTTP ${response.status}.`,
          {
            status: response.status,
            code: envelope.error?.code,
            requestId: envelope.meta.request_id,
            envelope,
          },
        );
      }

      if (envelope.data === null) {
        throw new ApiClientError('invalid_response', 'Backend returned an empty data payload.', {
          status: response.status,
          requestId: envelope.meta.request_id,
        });
      }

      return envelope;
    } catch (error) {
      if (error instanceof ApiClientError) {
        throw error;
      }
      if (error instanceof DOMException && error.name === 'AbortError') {
        if (timedOut) {
          throw new ApiClientError('timeout', 'Backend request timed out.');
        }
        throw new ApiClientError('aborted', 'Request was cancelled.');
      }
      throw new ApiClientError('network', 'Unable to reach the Quriosity backend service.');
    } finally {
      globalThis.clearTimeout(timeoutId);
      if (init?.signal) {
        init.signal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  async function get<T>(
    path: string,
    validateData: (value: unknown) => value is T,
    init?: RequestInitOptions,
  ): Promise<ApiEnvelope<T>> {
    return request('GET', path, validateData, init);
  }

  async function post<T>(
    path: string,
    validateData: (value: unknown) => value is T,
    init?: RequestInitOptions,
  ): Promise<ApiEnvelope<T>> {
    return request('POST', path, validateData, init);
  }

  return { request, get, post, basePath };
}

export const defaultApiClient = createApiClient();
