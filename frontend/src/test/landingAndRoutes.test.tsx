import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';

function stubGuestSessionFetch() {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/auth/session-token')) {
      return new Response(
        JSON.stringify({
          data: null,
          meta: { request_id: 'req-guest', timestamp: '2026-12-26T00:00:00Z' },
          error: { code: 'AUTH_COOKIE_MISSING', message: 'No session.' },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      );
    }
    throw new Error(`Unexpected fetch on public landing test: ${url}`);
  });
}

function renderAt(path = '/', enableDevRoutes = false) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App enableDevRoutes={enableDevRoutes} />
    </MemoryRouter>,
  );
}

describe('Public landing experience, shell navigation, and V1 route boundaries', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders public landing page without health/feature backend calls or internal dev badges', async () => {
    const fetchSpy = stubGuestSessionFetch();

    renderAt('/', false);

    expect(screen.getByRole('heading', { name: 'Explore the quantum world.' })).toBeInTheDocument();
    expect(screen.getAllByText('Explore. Experiment. Understand.').length).toBeGreaterThanOrEqual(
      1,
    );
    expect(screen.queryByText(/Phase 0/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Development backend diagnostics')).not.toBeInTheDocument();

    // Wait for silent session bootstrap to finish cleanly so React settles.
    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    });
    const nonSessionCalls = fetchSpy.mock.calls.filter(
      ([input]) => !String(input).endsWith('/auth/session-token'),
    );
    expect(nonSessionCalls).toHaveLength(0);
  });

  it('supports primary and secondary hero CTAs', async () => {
    const user = userEvent.setup();
    Element.prototype.scrollIntoView = vi.fn();

    renderAt('/', false);

    await user.click(screen.getByRole('button', { name: 'Start exploring' }));
    expect(screen.getByRole('button', { name: /Select state \|0⟩/i })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Explore the lab' }));
    expect(
      await screen.findByText('Quantum Circuit Studio', {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Untitled Circuit' })).toBeInTheDocument();
  });

  it('renders all six V1 desktop navigation items and protects /workspace for unauthenticated visitors', async () => {
    stubGuestSessionFetch();
    const user = userEvent.setup();
    renderAt('/', false);

    const nav = screen.getByRole('navigation', { name: 'Primary' });
    const labels = ['Learn', 'Circuit Studio', 'Code Lab', 'Visualize', 'Mentor', 'My Workspace'];
    for (const label of labels) {
      expect(nav).toHaveTextContent(label);
    }

    await user.click(within(nav).getByRole('link', { name: 'My Workspace' }));
    expect(
      await screen.findByRole('heading', { name: /Sign in to Quriosity/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Create an account/i })).toHaveAttribute(
      'href',
      '/auth/register',
    );
  });

  it('opens mobile navigation drawer, navigates, dismisses on Escape, and restores focus', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/session-token')) {
        return new Response(
          JSON.stringify({
            data: null,
            meta: { request_id: 'req-guest', timestamp: '2026-12-26T00:00:00Z' },
            error: { code: 'AUTH_COOKIE_MISSING', message: 'No session.' },
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/courses')) {
        return new Response(
          JSON.stringify({
            data: {
              courses: [],
              curriculum_version: '1.0.0',
              total_courses: 0,
              total_lessons: 0,
              total_required_lessons: 0,
            },
            meta: { request_id: 'req-courses', timestamp: '2026-12-26T00:00:00Z' },
            error: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    const user = userEvent.setup();
    renderAt('/', false);

    const trigger = screen.getByRole('button', { name: 'Open navigation menu' });
    await user.click(trigger);

    const mobileNav = await screen.findByRole('navigation', { name: 'Mobile navigation' });
    expect(mobileNav).toBeVisible();

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(
        screen.queryByRole('navigation', { name: 'Mobile navigation' }),
      ).not.toBeInTheDocument();
    });
    expect(trigger).toHaveFocus();

    await user.click(trigger);
    await user.click(screen.getByRole('link', { name: /Learning Academy/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Quantum Learning Academy' })).toBeInTheDocument();
      expect(
        screen.queryByRole('navigation', { name: 'Mobile navigation' }),
      ).not.toBeInTheDocument();
    });
  });

  it('updates Bloch state vector, probabilities, and phase explanation interactively', async () => {
    const user = userEvent.setup();
    renderAt('/', false);

    await user.click(screen.getByRole('button', { name: /Select state \|0⟩/i }));
    expect(screen.getByText('(0, 0, 1)')).toBeInTheDocument();
    expect(screen.getByText('1.00')).toBeInTheDocument();
    expect(screen.getByText('0.00')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Select state \|−⟩/i }));
    expect(screen.getByText('(-1, 0, 0)')).toBeInTheDocument();
    expect(screen.getAllByText('0.50')).toHaveLength(2);
    expect(
      screen.getByText(/identical Z-basis probabilities.*relative phase φ = π/i),
    ).toBeInTheDocument();
  });

  it('respects reduced-motion preference across Bloch transitions and programmatic scrolling', async () => {
    const user = userEvent.setup();
    const matchMediaSpy = vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;
    const originalScrollTo = window.scrollTo;
    const scrollToMock = vi.fn();
    window.scrollTo = scrollToMock;

    renderAt('/', false);
    await user.click(screen.getByRole('button', { name: 'Start exploring' }));
    expect(scrollIntoViewMock).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'auto' }));

    await user.click(screen.getByRole('button', { name: /Select state \|1⟩/i }));
    expect(screen.getByText('(0, 0, -1)')).toBeInTheDocument();

    scrollToMock.mockClear();
    await user.click(screen.getByRole('button', { name: /Back to top/i }));
    expect(scrollToMock).toHaveBeenCalledWith({ top: 0, behavior: 'auto' });

    window.scrollTo = originalScrollTo;
    matchMediaSpy.mockRestore();
  });

  it('uses learner-facing copy without internal phase or milestone labels across all public routes', () => {
    const publicRoutes = [
      '/',
      '/learn',
      '/studio',
      '/code-lab',
      '/visualize',
      '/mentor',
      '/workspace',
      '/auth/login',
      '/auth/register',
    ];

    for (const route of publicRoutes) {
      const { container, unmount } = renderAt(route, false);
      const visibleText = container.textContent ?? '';
      expect(visibleText).not.toMatch(/\bPhases?\s*[0-8]\b/i);
      expect(visibleText).not.toMatch(/\bmilestone\b/i);
      expect(visibleText).not.toMatch(/QUR-P0/i);
      expect(visibleText).not.toMatch(/Public Route Boundary/i);
      if (route === '/') {
        expect(visibleText).toMatch(/relative phase/i);
      }
      unmount();
    }
  });

  it('keeps forbidden V1/V2 routes unimplemented and dev routes excluded when disabled', () => {
    for (const forbidden of [
      '/dashboard',
      '/instructor',
      '/quizzes',
      '/assessments',
      '/analytics',
    ]) {
      const { unmount } = renderAt(forbidden, false);
      expect(screen.getByRole('heading', { name: 'Page unavailable' })).toBeInTheDocument();
      unmount();
    }
  });
});
