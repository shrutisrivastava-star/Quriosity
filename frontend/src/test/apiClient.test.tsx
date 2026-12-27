import { describe, expect, it, vi } from 'vitest';
import { ApiClientError, createApiClient, isRecord } from '../lib/api/client';

function isPing(value: unknown): value is { ok: boolean } {
  return isRecord(value) && typeof value.ok === 'boolean';
}

describe('createApiClient', () => {
  it('parses a valid API envelope response', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: { ok: true },
          meta: { request_id: 'req-123', timestamp: '2026-12-25T12:00:00Z' },
          error: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = createApiClient({ basePath: '/api/v1', fetchImpl: fetchMock });
    const result = await client.get('/ping', isPing);

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/ping',
      expect.objectContaining({ method: 'GET' }),
    );
    expect(result.data).toEqual({ ok: true });
    expect(result.meta.request_id).toBe('req-123');
  });

  it('throws invalid_response for malformed response shapes', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ status: 'ok' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const client = createApiClient({ basePath: '/api/v1', fetchImpl: fetchMock });

    await expect(client.get('/ping', isPing)).rejects.toMatchObject({
      name: 'ApiClientError',
      kind: 'invalid_response',
    });
  });

  it('maps HTTP error envelopes to ApiClientError with status and code', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: null,
          meta: { request_id: 'req-404', timestamp: '2026-12-25T12:00:00Z' },
          error: { code: 'ROUTE_NOT_FOUND', message: 'Endpoint not found.' },
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = createApiClient({ basePath: '/api/v1', fetchImpl: fetchMock });

    await expect(client.get('/missing', isPing)).rejects.toMatchObject({
      kind: 'http',
      status: 404,
      code: 'ROUTE_NOT_FOUND',
      requestId: 'req-404',
    });
  });

  it('handles request timeouts distinctly', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          });
        }),
    );

    const client = createApiClient({ basePath: '/api/v1', timeoutMs: 25, fetchImpl: fetchMock });

    await expect(client.get('/slow', isPing)).rejects.toBeInstanceOf(ApiClientError);
    await expect(client.get('/slow', isPing)).rejects.toMatchObject({ kind: 'timeout' });
  });
});
