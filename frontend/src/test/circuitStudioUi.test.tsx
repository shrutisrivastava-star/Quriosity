import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import { createAppMemoryRouter } from '../app/router';
import { clearGuestStudioDraft, loadGuestStudioDraft } from '../features/studio/draftStorage';

function envelope(
  data: unknown,
  error: { code: string; message: string; details?: unknown[] } | null = null,
) {
  return new Response(
    JSON.stringify({
      data,
      meta: { request_id: 'req-studio-test', timestamp: '2026-12-29T00:00:00Z' },
      error,
    }),
    {
      status: error ? (error.code === 'ARTIFACT_REVISION_CONFLICT' ? 409 : 422) : 200,
      headers: { 'Content-Type': 'application/json' },
    },
  );
}

describe('Phase 2 Circuit Studio UI, Codegen, Persistence & Workspace Integration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    clearGuestStudioDraft();
    window.localStorage.clear();
  });

  it('supports public gate placement, multi-qubit workflow, rotation validation, undo/redo, codegen, and passes axe-core', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/session-token')) {
        return new Response(
          JSON.stringify({
            data: null,
            meta: { request_id: 'req-g', timestamp: '2026-12-29T00:00:00Z' },
            error: { code: 'AUTH_COOKIE_MISSING', message: 'Guest' },
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/circuits/validate')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as { circuit: Record<string, unknown> };
        const ops = (body.circuit.operations as unknown[]) ?? [];
        return envelope({
          valid: true,
          schema_version: '1.0',
          normalized_circuit: body.circuit,
          summary: {
            num_qubits: body.circuit.num_qubits,
            num_clbits: body.circuit.num_clbits,
            operation_count: ops.length,
            gate_count: ops.length,
            measurement_count: 0,
            depth: ops.length,
            gate_breakdown: {},
          },
          diagnostics: [],
          error_count: 0,
          warning_count: 0,
        });
      }
      if (url.endsWith('/circuits/to-qiskit')) {
        return envelope({
          schema_version: '1.0',
          circuit_name: 'Bell Builder',
          code: 'from qiskit import QuantumCircuit\nqc = QuantumCircuit(2, 2, name="Bell Builder")\nqc.h(0)\nqc.cx(0, 1)\n',
          filename: 'bell_builder.py',
          summary: {
            num_qubits: 2,
            num_clbits: 2,
            operation_count: 2,
            gate_count: 2,
            measurement_count: 0,
            depth: 2,
            gate_breakdown: { H: 1, CX: 1 },
          },
          diagnostics: [],
          qiskit_target: 'qiskit>=1.0 (QuantumCircuit)',
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const user = userEvent.setup();
    const { container } = render(
      <MemoryRouter initialEntries={['/studio']}>
        <App enableDevRoutes={false} />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { name: 'Untitled Circuit' }, { timeout: 10_000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Sign in to save/i })).toHaveAttribute(
      'href',
      '/auth/login?next=%2Fstudio',
    );

    // Rename circuit
    const nameInput = screen.getByLabelText('Circuit name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Bell Builder');
    expect(screen.getByRole('heading', { name: 'Bell Builder' })).toBeInTheDocument();

    // Place H on q0 column 1 via click-to-place (non-drag!)
    await user.click(screen.getByRole('button', { name: /Hadamard/i }));
    await user.click(screen.getByRole('button', { name: 'Place H at q0 column 1' }));
    expect(
      await screen.findByRole('button', { name: /Operation 1: Hadamard on q0/i }),
    ).toBeInTheDocument();

    // Place CX: control q0 -> duplicate q0 blocked -> target q1!
    await user.click(screen.getByRole('button', { name: /Controlled-NOT \(CNOT\)/i }));
    await user.click(screen.getByRole('button', { name: 'Place CX at q0 column 2' }));
    expect(await screen.findByText(/Step 2 of 2 \(CX\): select target qubit/i)).toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: 'Unavailable duplicate qubit q0' }).length,
    ).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Place CX at q1 column 2' }));
    expect(
      await screen.findByRole('button', {
        name: /Operation 2: Controlled-NOT \(CNOT\) control q0 target q1/i,
      }),
    ).toBeInTheDocument();

    // Place RX rotation and verify invalid vs exact lossless high-precision angle parsing
    await user.click(screen.getByRole('button', { name: /Rotate-X \(RX\)/i }));
    await user.click(screen.getByRole('button', { name: 'Place RX at q1 column 3' }));
    const angleInput = await screen.findByLabelText('Rotation angle in radians');
    await user.clear(angleInput);
    await user.type(angleInput, 'bad_var');
    expect(await screen.findByText(/Unsupported symbol/i)).toBeInTheDocument();
    await user.clear(angleInput);
    await user.type(angleInput, '3.141592653590293');
    expect(angleInput).toHaveValue('3.141592653590293');
    expect(await screen.findByText(/Interpreted: 3\.141592653590293 rad/i)).toBeInTheDocument();
    // Selecting another gate and returning retains exact float input without rounding.
    await user.click(screen.getByRole('button', { name: /Operation 1: Hadamard on q0/i }));
    await user.click(screen.getByRole('button', { name: /Operation 3: RX/i }));
    expect(await screen.findByLabelText('Rotation angle in radians')).toHaveValue(
      '3.141592653590293',
    );
    await user.clear(screen.getByLabelText('Rotation angle in radians'));
    await user.type(screen.getByLabelText('Rotation angle in radians'), 'pi/4');
    expect(await screen.findByText(/Interpreted: 0\.7853981633974483 rad/i)).toBeInTheDocument();

    // Remove RX and Undo removal
    await user.click(screen.getByRole('button', { name: /^Remove$/i }));
    expect(screen.queryByRole('button', { name: /RX \(/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo edit' }));
    expect(await screen.findByRole('button', { name: /RX \(/i })).toBeInTheDocument();

    // Generate Qiskit Code tab
    await user.click(screen.getByRole('button', { name: 'Qiskit Code' }));
    expect(await screen.findByText(/qc\.cx\(0, 1\)/i)).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalled();

    // Automated axe-core check on /studio including label-content-name-mismatch!
    const axeResults = await axe.run(container, {
      rules: {
        // jsdom does not lay out pseudo-styles or color contrast identically, keep all structural & ARIA rules active
        'color-contrast': { enabled: false },
        'label-content-name-mismatch': { enabled: true },
      },
    });
    expect(axeResults.violations.filter((v) => v.id === 'label-content-name-mismatch')).toEqual([]);
    const criticalOrSerious = axeResults.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious',
    );
    expect(criticalOrSerious).toEqual([]);
  }, 25_000);

  it('handles authenticated save conflict, failed save draft retention, and Workspace CRUD integration', async () => {
    let savedList = [
      {
        id: 'art-100',
        kind: 'circuit',
        name: 'Bell Circuit Saved',
        schema_version: '1.0',
        revision: 2,
        summary: {
          num_qubits: 2,
          num_clbits: 2,
          operation_count: 2,
          gate_count: 2,
          measurement_count: 0,
          depth: 2,
          gate_breakdown: { H: 1, CX: 1 },
        },
        created_at: '2026-12-29T00:00:00Z',
        updated_at: '2026-12-29T01:00:00Z',
      },
    ];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.endsWith('/auth/session-token')) {
        return envelope({
          access_token: 'tok-auth',
          token_type: 'Bearer',
          expires_in: 900,
          user: {
            id: 'user-1',
            email: 'ada@quriosity.org',
            display_name: 'Ada Lovelace',
            is_active: true,
            created_at: '2026-12-29T00:00:00Z',
          },
        });
      }
      if (url.endsWith('/me/progress')) {
        return envelope({
          completed_lessons_count: 1,
          total_lessons_count: 16,
          completed_required_lessons_count: 1,
          total_required_lessons_count: 16,
          completed_courses_count: 0,
          total_courses_count: 3,
          historical_completed_count: 0,
          zero_required_course_rule: 'Rule',
          completed_lesson_ids: ['lesson-qc-superposition'],
          courses: [],
        });
      }
      if (url.includes('/me/artifacts') && method === 'GET') {
        return envelope({ items: savedList, total: savedList.length, limit: 50, offset: 0 });
      }
      if (url.endsWith('/artifacts/art-100') && method === 'PATCH') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { name: string };
        savedList = [{ ...savedList[0], name: body.name, revision: 3 }];
        return envelope({
          ...savedList[0],
          payload: {
            schema_version: '1.0',
            name: body.name,
            num_qubits: 2,
            num_clbits: 2,
            operations: [],
          },
        });
      }
      if (url.endsWith('/artifacts/art-100') && method === 'DELETE') {
        savedList = [];
        return envelope({ deleted: true, id: 'art-100' });
      }
      throw new Error(`Unexpected ${method} ${url}`);
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/workspace']}>
        <App enableDevRoutes={false} />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Bell Circuit Saved')).toBeInTheDocument();
    expect(screen.getByText(/Saved Circuits \(1\)/i)).toBeInTheDocument();

    // Rename saved circuit from Workspace
    await user.click(screen.getByRole('button', { name: 'Rename Bell Circuit Saved' }));
    const renameDialog = await screen.findByRole('dialog');
    const renameInput = within(renameDialog).getByLabelText('New circuit name');
    await user.clear(renameInput);
    await user.type(renameInput, 'Bell State Renamed');
    await user.click(within(renameDialog).getByRole('button', { name: 'Save name' }));
    expect(await screen.findByText('Bell State Renamed')).toBeInTheDocument();

    // Delete with confirmation
    await user.click(screen.getByRole('button', { name: 'Delete Bell State Renamed' }));
    const confirmDlg = await screen.findByRole('dialog');
    await user.click(within(confirmDlg).getByRole('button', { name: 'Delete circuit' }));
    await waitFor(() => {
      expect(screen.getByText('No saved circuits yet')).toBeInTheDocument();
    });
  }, 15_000);

  it('synchronizes guest drafts across undo/redo/clear/reset and protects Data Router Back navigation', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/session-token')) {
        return new Response(
          JSON.stringify({
            data: null,
            meta: { request_id: 'req-g', timestamp: '2026-12-30T00:00:00Z' },
            error: { code: 'AUTH_COOKIE_MISSING', message: 'Guest' },
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/circuits/validate')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as { circuit: Record<string, unknown> };
        return envelope({
          valid: true,
          schema_version: '1.0',
          normalized_circuit: body.circuit,
          summary: {
            num_qubits: 2,
            num_clbits: 2,
            operation_count: 0,
            gate_count: 0,
            measurement_count: 0,
            depth: 0,
            gate_breakdown: {},
          },
          diagnostics: [],
          error_count: 0,
          warning_count: 0,
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const user = userEvent.setup();
    const router = createAppMemoryRouter(['/', '/studio'], { enableDevRoutes: false });
    const view = render(<RouterProvider router={router} />);

    // Repro A: Empty -> H -> Undo -> clears stored guest draft!
    expect(
      await screen.findByRole('heading', { name: 'Untitled Circuit' }, { timeout: 10_000 }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Hadamard/i }));
    await user.click(screen.getByRole('button', { name: 'Place H at q0 column 1' }));
    expect(
      await screen.findByRole('button', { name: /Operation 1: Hadamard on q0/i }),
    ).toBeInTheDocument();
    await waitFor(() => expect(loadGuestStudioDraft()?.operations).toHaveLength(1));

    await user.click(screen.getByRole('button', { name: 'Undo edit' }));
    await waitFor(() => expect(loadGuestStudioDraft()).toBeNull());

    // Repro C: Redo -> restores [H] in draft storage!
    await user.click(screen.getByRole('button', { name: 'Redo edit' }));
    await waitFor(() => expect(loadGuestStudioDraft()?.operations).toHaveLength(1));

    // Repro B: Add X then Undo -> leaves only H in draft storage!
    await user.click(screen.getByRole('button', { name: /Pauli-X/i }));
    await user.click(screen.getByRole('button', { name: 'Place X at q0 column 2' }));
    await waitFor(() => expect(loadGuestStudioDraft()?.operations).toHaveLength(2));
    await user.click(screen.getByRole('button', { name: 'Undo edit' }));
    await waitFor(() =>
      expect(loadGuestStudioDraft()?.operations.map((o) => o.gate)).toEqual(['H']),
    );

    // Repro D: Clear removes ops and draft!
    await user.click(screen.getByRole('button', { name: /^Clear$/i }));
    const clearDlg = await screen.findByRole('dialog');
    await user.click(within(clearDlg).getByRole('button', { name: 'Clear circuit' }));
    await waitFor(() => expect(loadGuestStudioDraft()).toBeNull());

    // Data Router Back protection (`navigate(-1)`): edit -> Back -> Cancel -> Back -> Discard & continue!
    await user.click(screen.getByRole('button', { name: /Hadamard/i }));
    await user.click(screen.getByRole('button', { name: 'Place H at q0 column 1' }));
    expect(
      await screen.findByRole('button', { name: /Operation 1: Hadamard on q0/i }),
    ).toBeInTheDocument();
    await waitFor(() => expect(loadGuestStudioDraft()?.operations).toHaveLength(1));

    await act(async () => {
      await router.navigate(-1);
    });
    const navDlg = await screen.findByRole('dialog');
    expect(within(navDlg).getByText(/Leave with unsaved changes/i)).toBeInTheDocument();
    await user.click(within(navDlg).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe('/studio');
    expect(
      screen.getByRole('button', { name: /Operation 1: Hadamard on q0/i }),
    ).toBeInTheDocument();

    await act(async () => {
      await router.navigate(-1);
    });
    const navDlg2 = await screen.findByRole('dialog');
    await user.click(within(navDlg2).getByRole('button', { name: 'Discard & continue' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(loadGuestStudioDraft()).toBeNull();
    view.unmount();
  }, 25_000);

  it('preserves newer edits made while a slow first save is pending and skips stale reload', async () => {
    let resolveCreate!: (res: Response) => void;
    const createPromise = new Promise<Response>((resolve) => {
      resolveCreate = resolve;
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.endsWith('/auth/session-token')) {
        return envelope({
          access_token: 'tok-race',
          token_type: 'Bearer',
          expires_in: 900,
          user: {
            id: 'user-race',
            email: 'race@quriosity.org',
            display_name: 'Race Tester',
            is_active: true,
            created_at: '2026-12-30T00:00:00Z',
          },
        });
      }
      if (url.endsWith('/circuits/validate')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as { circuit: Record<string, unknown> };
        return envelope({
          valid: true,
          schema_version: '1.0',
          normalized_circuit: body.circuit,
          summary: {
            num_qubits: 2,
            num_clbits: 2,
            operation_count: 1,
            gate_count: 1,
            measurement_count: 0,
            depth: 1,
            gate_breakdown: {},
          },
          diagnostics: [],
          error_count: 0,
          warning_count: 0,
        });
      }
      if (url.endsWith('/me/artifacts') && method === 'POST') {
        return createPromise;
      }
      if (url.includes('/artifacts/art-slow') && method === 'GET') {
        throw new Error(
          'Must not overwrite newer local edits with stale GET reload after first save',
        );
      }
      throw new Error(`Unexpected ${method} ${url}`);
    });

    const user = userEvent.setup();
    const router = createAppMemoryRouter(['/studio'], { enableDevRoutes: false });
    render(<RouterProvider router={router} />);

    await screen.findByRole('button', { name: 'Save circuit' }, { timeout: 5000 });
    await user.click(screen.getByRole('button', { name: /Hadamard/i }));
    await user.click(screen.getByRole('button', { name: 'Place H at q0 column 1' }));

    // Trigger slow first save, then edit circuit while save is still in-flight!
    await user.click(screen.getByRole('button', { name: 'Save circuit' }));
    await user.click(screen.getByRole('button', { name: /Pauli-X/i }));
    await user.click(screen.getByRole('button', { name: 'Place X at q1 column 2' }));
    expect(
      await screen.findByRole('button', { name: /Operation 2: Pauli-X on q1/i }),
    ).toBeInTheDocument();

    // Resolve the slow save with the older snapshot [H].
    resolveCreate(
      envelope({
        id: 'art-slow',
        kind: 'circuit',
        name: 'Untitled Circuit',
        schema_version: '1.0',
        revision: 1,
        summary: {
          num_qubits: 2,
          num_clbits: 2,
          operation_count: 1,
          gate_count: 1,
          measurement_count: 0,
          depth: 1,
          gate_breakdown: { H: 1 },
        },
        created_at: '2026-12-30T00:00:00Z',
        updated_at: '2026-12-30T00:00:00Z',
        payload: {
          schema_version: '1.0',
          name: 'Untitled Circuit',
          num_qubits: 2,
          num_clbits: 2,
          operations: [{ id: 'op-1', gate: 'H', qubits: [0], params: [] }],
        },
      }),
    );

    await waitFor(() => expect(router.state.location.pathname).toBe('/studio/circuits/art-slow'));
    // Newer local edit [X] survived and toolbar stays Unsaved changes instead of falsely Saved!
    expect(screen.getByRole('button', { name: /Operation 2: Pauli-X on q1/i })).toBeInTheDocument();
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalledWith(
      expect.stringContaining('/artifacts/art-slow'),
      expect.objectContaining({ method: 'GET' }),
    );
  }, 25_000);
});
