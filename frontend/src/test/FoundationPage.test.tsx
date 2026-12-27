import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const liveOkPayload = {
  data: { status: 'alive', service: 'quriosity-api' },
  meta: { request_id: 'req-live-1', timestamp: '2026-12-25T12:00:00Z' },
  error: null,
};

const readyNotConfiguredPayload = {
  data: {
    status: 'ready',
    service: 'quriosity-api',
    environment: 'development',
    dependencies: {
      database: {
        status: 'not_configured',
        required: false,
        detail: 'Database is not configured; application is running without persistence.',
      },
    },
  },
  meta: { request_id: 'req-ready-1', timestamp: '2026-12-25T12:00:00Z' },
  error: null,
};

function renderDevHealth(enableDevRoutes = true) {
  return render(
    <MemoryRouter initialEntries={['/__health']}>
      <App enableDevRoutes={enableDevRoutes} />
    </MemoryRouter>,
  );
}

describe('Quriosity dev backend diagnostics route (/__health)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hides dev diagnostics when dev routes are disabled', () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}));

    renderDevHealth(false);

    expect(screen.getByRole('heading', { name: 'Page unavailable' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Development backend diagnostics')).not.toBeInTheDocument();
  });

  it('shows pending state before health response arrives', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}));

    renderDevHealth(true);

    expect(await screen.findByText('Checking backend…')).toBeInTheDocument();
    expect(screen.getByText('Waiting for live API response…')).toBeInTheDocument();
  });

  it('displays API connected and Database not configured when optional DB is unset', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/session-token')) {
        return new Response(
          JSON.stringify({
            data: null,
            meta: { request_id: 'req-auth-guest', timestamp: '2026-12-26T00:00:00Z' },
            error: { code: 'AUTH_COOKIE_MISSING', message: 'No session.' },
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/health/live')) {
        return jsonResponse(liveOkPayload);
      }
      if (url.endsWith('/health/ready')) {
        return jsonResponse(readyNotConfiguredPayload);
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    renderDevHealth(true);

    await waitFor(() => {
      expect(screen.getByText('API connected')).toBeInTheDocument();
    });

    expect(screen.getByText('quriosity-api')).toBeInTheDocument();
    expect(screen.getByText('Database not configured')).toBeInTheDocument();
    expect(screen.getByText('Optional')).toBeInTheDocument();
    expect(screen.getByText(/req-live-1/)).toBeInTheDocument();
    const healthCalls = fetchSpy.mock.calls.filter(([input]) => String(input).includes('/health/'));
    expect(healthCalls).toHaveLength(2);
  });

  it('displays Database ready and safe latency timing when PostgreSQL probe succeeds', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/health/live')) {
        return jsonResponse(liveOkPayload);
      }
      return jsonResponse({
        data: {
          status: 'ready',
          service: 'quriosity-api',
          environment: 'development',
          dependencies: {
            database: {
              status: 'ok',
              required: true,
              detail: 'PostgreSQL connection verified via SELECT 1.',
              latency_ms: 14.2,
            },
          },
        },
        meta: { request_id: 'req-ready-ok', timestamp: '2026-12-25T12:00:00Z' },
        error: null,
      });
    });

    renderDevHealth(true);

    await waitFor(() => {
      expect(screen.getByText('Database ready')).toBeInTheDocument();
    });

    expect(screen.getByText('API connected')).toBeInTheDocument();
    expect(screen.getByText('Required')).toBeInTheDocument();
    expect(screen.getByText(/14\.2 ms/)).toBeInTheDocument();
  });

  it('parses HTTP 503 readiness envelope to show API not ready and Database unavailable', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/health/live')) {
        return jsonResponse(liveOkPayload);
      }
      return jsonResponse(
        {
          data: {
            status: 'not_ready',
            service: 'quriosity-api',
            environment: 'development',
            dependencies: {
              database: {
                status: 'unavailable',
                required: true,
                detail: 'Database connectivity check failed.',
              },
            },
          },
          meta: { request_id: 'req-ready-503', timestamp: '2026-12-25T12:00:00Z' },
          error: {
            code: 'SERVICE_NOT_READY',
            message: 'One or more required dependencies are unavailable.',
          },
        },
        503,
      );
    });

    renderDevHealth(true);

    await waitFor(() => {
      expect(screen.getByText('API not ready')).toBeInTheDocument();
    });

    expect(screen.getByText('Not ready (HTTP 503)')).toBeInTheDocument();
    expect(screen.getByText('Database unavailable')).toBeInTheDocument();
    expect(screen.getByText('Required')).toBeInTheDocument();
    expect(screen.getByText('Database connectivity check failed.')).toBeInTheDocument();
  });

  it('displays network unavailable state when backend request fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    renderDevHealth(true);

    await waitFor(() => {
      expect(screen.getByText('Network unavailable')).toBeInTheDocument();
    });

    expect(screen.getByText(/Unable to reach the Quriosity backend service/i)).toBeInTheDocument();
  });

  it('rejects malformed health response and does not display connected state', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({ ok: true, status: 'connected' }),
    );

    renderDevHealth(true);

    await waitFor(() => {
      expect(screen.getByText('Backend unavailable')).toBeInTheDocument();
    });

    expect(screen.queryByText('API connected')).not.toBeInTheDocument();
    expect(screen.getByText(/did not match expected envelope/i)).toBeInTheDocument();
  });

  it('recovers when retry succeeds after initial failure', async () => {
    const user = userEvent.setup();
    let shouldFail = true;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (shouldFail) {
        throw new TypeError('Connection refused');
      }
      const url = String(input);
      if (url.endsWith('/health/live')) {
        return jsonResponse(liveOkPayload);
      }
      return jsonResponse(readyNotConfiguredPayload);
    });

    renderDevHealth(true);

    await waitFor(() => {
      expect(screen.getByText('Network unavailable')).toBeInTheDocument();
    });

    shouldFail = false;
    await user.click(screen.getByRole('button', { name: 'Retry connection' }));

    await waitFor(() => {
      expect(screen.getByText('API connected')).toBeInTheDocument();
    });
  });

  it('renders a clear not-found experience for unknown routes', () => {
    render(
      <MemoryRouter initialEntries={['/unknown/path']}>
        <App enableDevRoutes={false} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Page unavailable' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Return home' })).toHaveAttribute('href', '/');
  });
});
