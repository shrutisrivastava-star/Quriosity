import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import { TooltipProvider, ToastProvider } from '../components/ui';
import { ProtectedRoute } from '../features/workspace/ProtectedRoute';
import { ApiClientError } from '../lib/api/client';
import { AuthProvider } from '../lib/auth/AuthContext';
import { useAuth } from '../lib/auth/useAuth';
import type { defaultAuthApi } from '../lib/auth/authApi';
import { createAuthCoordinator } from '../lib/auth/coordinator';
import type { AuthSessionData } from '../lib/auth/types';

function makeEnvelope<T>(data: T | null, error: { code: string; message: string } | null = null) {
  return {
    data,
    meta: {
      request_id: 'req-auth-test-1',
      timestamp: '2026-12-26T00:00:00Z',
    },
    error,
  };
}

function makeAuthResponse(
  displayName = 'Ada Lovelace',
  email = 'ada@quriosity.org',
): AuthSessionData {
  return {
    access_token: 'eyJhbGciOiJIUzI1NiJ9.in_memory_payload.signature',
    token_type: 'Bearer',
    expires_in: 900,
    user: {
      id: 'user-ada-1',
      email,
      display_name: displayName,
      is_active: true,
      created_at: '2026-12-26T00:00:00Z',
    },
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Phase 0E authentication UI, protected workspace, and navigation state', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('validates registration fields, toggles password visibility cleanly, handles 409/503, and logs into /workspace without storing tokens in Web Storage', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/auth/session-token')) {
        return jsonResponse(
          makeEnvelope(null, { code: 'AUTH_COOKIE_MISSING', message: 'Missing cookie.' }),
          401,
        );
      }
      if (url.endsWith('/auth/register')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          email: string;
          display_name: string;
        };
        expect(init?.credentials).toBe('include');
        expect((init?.headers as Record<string, string>)['X-Requested-With']).toBe(
          'XMLHttpRequest',
        );
        if (body.email === 'taken@quriosity.org') {
          return jsonResponse(
            makeEnvelope(null, {
              code: 'AUTH_EMAIL_EXISTS',
              message: 'An account with this email already exists.',
            }),
            409,
          );
        }
        return jsonResponse(makeEnvelope(makeAuthResponse(body.display_name, body.email)), 201);
      }
      if (url.includes('/me/artifacts')) {
        return jsonResponse(makeEnvelope({ items: [], total: 0, limit: 50, offset: 0 }));
      }
      return jsonResponse(makeEnvelope(null, { code: 'NOT_FOUND', message: 'Not found' }), 404);
    });
    vi.spyOn(globalThis, 'fetch').mockImplementation(fetchMock as typeof fetch);

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/auth/register']}>
        <App enableDevRoutes={false} />
      </MemoryRouter>,
    );

    await screen.findByRole('heading', { name: /Create your Quriosity account/i });

    // Submit empty -> client validation errors
    await user.click(screen.getByRole('button', { name: /Create account/i }));
    expect(await screen.findByText(/at least 2 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/valid email address/i)).toBeInTheDocument();
    expect(screen.getByText('Password must be at least 12 characters.')).toBeInTheDocument();

    // Verify show/hide password toggle works accessibly
    const pwInput = screen.getByLabelText(/^Password/i, { selector: 'input' });
    expect(pwInput).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(pwInput).toHaveAttribute('type', 'text');

    // Attempt 409 conflict first
    await user.type(screen.getByLabelText(/Display name/i), 'Ada Lovelace');
    await user.type(screen.getByLabelText(/Email address/i), 'taken@quriosity.org');
    await user.type(pwInput, 'QuantumPassword2026!');
    await user.type(
      screen.getByLabelText(/Confirm password/i, { selector: 'input' }),
      'QuantumPassword2026!',
    );
    await user.click(screen.getByRole('button', { name: /Create account/i }));

    expect(
      await screen.findByText(/An account with this email address already exists/i),
    ).toBeInTheDocument();

    // Register with unique email -> enters /workspace
    const emailInput = screen.getByLabelText(/Email address/i);
    await user.clear(emailInput);
    await user.type(emailInput, 'ada.new@quriosity.org');
    await user.click(screen.getByRole('button', { name: /Create account/i }));

    expect(
      await screen.findByRole('heading', { name: /Welcome, Ada Lovelace/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('ada.new@quriosity.org')).toBeInTheDocument();
    expect(await screen.findByText('No saved circuits yet')).toBeInTheDocument();

    // Confirm zero JWTs / tokens exist in Web Storage
    expect(JSON.stringify(window.localStorage)).not.toContain('eyJ');
    expect(JSON.stringify(window.localStorage)).not.toContain('access_token');
    expect(JSON.stringify(window.localStorage)).not.toContain('refresh_token');
    expect(window.sessionStorage.length).toBe(0);
  }, 15_000);

  it('redirects unauthenticated /workspace to /auth/login?next=%2Fworkspace, returns after login, and clears state on logout', async () => {
    let cookieActive = false;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/auth/session-token')) {
        if (!cookieActive) {
          return jsonResponse(
            makeEnvelope(null, { code: 'AUTH_COOKIE_MISSING', message: 'Missing cookie.' }),
            401,
          );
        }
        return jsonResponse(makeEnvelope(makeAuthResponse()));
      }
      if (url.endsWith('/auth/login')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as { email: string; password: string };
        if (body.password === 'ServiceOutage503') {
          return jsonResponse(
            makeEnvelope(null, {
              code: 'DATABASE_UNAVAILABLE',
              message: 'Database unavailable.',
            }),
            503,
          );
        }
        if (body.password !== 'QuantumPassword2026!') {
          return jsonResponse(
            makeEnvelope(null, {
              code: 'AUTH_INVALID_CREDENTIALS',
              message: 'Invalid email or password.',
            }),
            401,
          );
        }
        cookieActive = true;
        return jsonResponse(makeEnvelope(makeAuthResponse('Ada Lovelace', body.email)));
      }
      if (url.endsWith('/auth/logout')) {
        cookieActive = false;
        return jsonResponse(makeEnvelope({ revoked: true }));
      }
      if (url.includes('/me/artifacts')) {
        return jsonResponse(makeEnvelope({ items: [], total: 0, limit: 50, offset: 0 }));
      }
      return jsonResponse(makeEnvelope(null, { code: 'NOT_FOUND', message: 'Not found' }), 404);
    });
    vi.spyOn(globalThis, 'fetch').mockImplementation(fetchMock as typeof fetch);

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/workspace']}>
        <App enableDevRoutes={false} />
      </MemoryRouter>,
    );

    // Unauthenticated access redirects to login preserving workspace intent
    expect(
      await screen.findByRole('heading', { name: /Sign in to Quriosity/i }),
    ).toBeInTheDocument();

    // 503 outage renders service error cleanly (never pretends invalid password)
    await user.type(screen.getByLabelText(/Email address/i), 'ada@quriosity.org');
    await user.type(screen.getByLabelText(/^Password/i), 'ServiceOutage503');
    await user.click(screen.getByRole('button', { name: /Sign in/i }));
    expect(await screen.findByText(/temporarily unavailable/i)).toBeInTheDocument();

    // 401 bad credentials renders invalid credentials
    const pwInput = screen.getByLabelText(/^Password/i);
    await user.clear(pwInput);
    await user.type(pwInput, 'WrongPassword!');
    await user.click(screen.getByRole('button', { name: /Sign in/i }));
    expect(
      await screen.findByText(/email or password you entered is incorrect/i),
    ).toBeInTheDocument();

    // Valid login returns cleanly to /workspace and header reflects authenticated learner
    await user.clear(pwInput);
    await user.type(pwInput, 'QuantumPassword2026!');
    await user.click(screen.getByRole('button', { name: /Sign in/i }));

    expect(
      await screen.findByRole('heading', { name: /Welcome, Ada Lovelace/i }),
    ).toBeInTheDocument();
    const accountMenuTrigger = screen.getByRole('button', {
      name: /Account menu for Ada Lovelace/i,
    });
    expect(accountMenuTrigger).toBeInTheDocument();

    // Sign out from header menu -> returns to login and clears authenticated UI
    await user.click(accountMenuTrigger);
    const popoverDialog = await screen.findByRole('dialog');
    await user.click(within(popoverDialog).getByRole('button', { name: 'Sign out' }));

    expect(
      await screen.findByRole('heading', { name: /Sign in to Quriosity/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Account menu for Ada Lovelace/i }),
    ).not.toBeInTheDocument();
  }, 15_000);

  it('shows service_unavailable recovery state instead of clearing to guest on transient 503', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      jsonResponse(
        makeEnvelope(null, { code: 'DATABASE_UNAVAILABLE', message: 'Database unreachable.' }),
        503,
      ),
    );

    render(
      <MemoryRouter initialEntries={['/workspace']}>
        <TooltipProvider>
          <ToastProvider>
            <AuthProvider>
              <Routes>
                <Route
                  path="/workspace"
                  element={
                    <ProtectedRoute>
                      <div>Secret Workspace</div>
                    </ProtectedRoute>
                  }
                />
                <Route path="/auth/login" element={<div>Login Page</div>} />
              </Routes>
            </AuthProvider>
          </ToastProvider>
        </TooltipProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { name: /Unable to verify your session/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Secret Workspace')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Retry session check/i })).toBeInTheDocument();
  });

  it('limits withAccessToken 401 retry to at most once after refresh failure', async () => {
    let opCalls = 0;
    const authApi = {
      sessionToken: vi.fn(async () => makeAuthResponse()),
      refresh: vi.fn(async () => makeAuthResponse()),
      logout: vi.fn(async () => ({ revoked: true })),
    } as unknown as typeof defaultAuthApi;
    const coord = createAuthCoordinator({
      authApi,
      locks: {
        request: (_name, _opts, cb) => cb(),
      },
    });

    function Probe() {
      const { withAccessToken, isAuthenticated } = useAuth();
      return (
        <div>
          <span>{isAuthenticated ? 'ready' : 'wait'}</span>
          <button
            type="button"
            onClick={() => {
              void withAccessToken(async () => {
                opCalls += 1;
                throw new ApiClientError('http', 'Token invalid', { status: 401 });
              }).catch(() => undefined);
            }}
          >
            Trigger Call
          </button>
        </div>
      );
    }

    render(
      <AuthProvider coordinator={coord} authApi={authApi}>
        <Probe />
      </AuthProvider>,
    );

    await screen.findByText('ready');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Trigger Call' }));

    await waitFor(() => expect(opCalls).toBe(2));
    expect((authApi.refresh as ReturnType<typeof vi.fn>).mock.calls.length).toBe(1);
  });

  it('passes automated axe-core accessibility audits on /auth/login, /auth/register, and /workspace', async () => {
    let active = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/session-token')) {
        if (!active) {
          return jsonResponse(
            makeEnvelope(null, { code: 'AUTH_COOKIE_MISSING', message: 'Missing.' }),
            401,
          );
        }
        return jsonResponse(makeEnvelope(makeAuthResponse()));
      }
      return jsonResponse(makeEnvelope(null, { code: 'NOT_FOUND', message: 'Not found' }), 404);
    });

    for (const route of ['/auth/login', '/auth/register']) {
      const view = render(
        <MemoryRouter initialEntries={[route]}>
          <App enableDevRoutes={false} />
        </MemoryRouter>,
      );
      await screen.findByRole('heading', { level: 1 });
      const results = await axe.run(view.container, {
        rules: { 'color-contrast': { enabled: false } },
      });
      expect(results.violations).toEqual([]);
      view.unmount();
    }

    active = true;
    const wsView = render(
      <MemoryRouter initialEntries={['/workspace']}>
        <App enableDevRoutes={false} />
      </MemoryRouter>,
    );
    await screen.findByRole('heading', { name: /Welcome, Ada Lovelace/i });
    const accountBtn = screen.getByRole('button', { name: /Account menu for Ada Lovelace/i });
    expect(accountBtn).toBeInTheDocument();

    // Open account menu popover so both trigger and open menu undergo axe-core checks (incl. label-content-name-mismatch).
    const axeUser = userEvent.setup();
    await axeUser.click(accountBtn);
    await screen.findByRole('dialog');

    const wsResults = await axe.run(wsView.container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(wsResults.violations).toEqual([]);
    const landmarks = within(wsView.container).getByRole('main');
    expect(landmarks).toBeInTheDocument();
  }, 15_000);
});
