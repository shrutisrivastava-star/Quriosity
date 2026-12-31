import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import { clearSimulationHandoffs } from '../features/simulation/handoff';

vi.mock('@monaco-editor/react', () => ({
  __esModule: true,
  loader: { config: vi.fn() },
  default: ({
    value,
    onChange,
    options,
  }: {
    value: string;
    onChange?: (val: string) => void;
    options?: { ariaLabel?: string; readOnly?: boolean };
  }) => (
    <textarea
      aria-label={options?.ariaLabel ?? 'Qiskit Python circuit editor'}
      readOnly={options?.readOnly}
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
    />
  ),
}));

function envelope(data: unknown, status = 200, error: unknown = null) {
  return new Response(
    JSON.stringify({
      data,
      meta: { request_id: 'req-p3-test', timestamp: '2026-12-30T00:00:00Z' },
      error,
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

describe('Phase 3 Code Lab, Studio Simulation, Workspace Integration, and Handoffs', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    clearSimulationHandoffs();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('supports public Code Lab conversion, AST diagnostics, and Open in Circuit Studio handoff', async () => {
    const bellCircuit = {
      schema_version: '1.0',
      name: 'Bell State',
      num_qubits: 2,
      num_clbits: 2,
      operations: [
        { id: 'op-1', gate: 'H', qubits: [0], clbits: [], params: [] },
        { id: 'op-2', gate: 'CX', qubits: [0, 1], clbits: [], params: [] },
        { id: 'op-3', gate: 'MEASURE', qubits: [0], clbits: [0], params: [] },
        { id: 'op-4', gate: 'MEASURE', qubits: [1], clbits: [1], params: [] },
      ],
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/session-token')) {
        return envelope(null, 401, { code: 'AUTH_COOKIE_MISSING', message: 'Guest' });
      }
      if (url.endsWith('/code-lab/examples')) {
        return envelope({
          schema_version: '1.0',
          examples: [
            {
              id: 'bell-state',
              title: 'Bell State',
              recommended_mode: 'shot_based',
              recommended_shots: 1024,
              demonstrates: 'Entanglement',
              theoretical_expectation: '50/50 00 and 11',
              sampling_note: 'Shots vary',
              source:
                'from qiskit import QuantumCircuit\nqc = QuantumCircuit(2, 2, name="Bell State")\nqc.h(0)\nqc.cx(0, 1)\nqc.measure(0, 0)\nqc.measure(1, 1)\n',
            },
          ],
        });
      }
      if (url.endsWith('/circuits/from-qiskit-subset')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as { source: string };
        if (body.source.includes('eval(')) {
          return envelope({
            valid: false,
            schema_version: '1.0',
            circuit_name: null,
            parsed_circuit: null,
            summary: null,
            diagnostics: [
              {
                code: 'SUBSET_UNSUPPORTED_CALL',
                severity: 'error',
                message: 'Call `eval(...)` is not allowed in the V1 Code Lab subset.',
                line: 2,
                column: 1,
                suggested_alternative: 'Remove arbitrary Python runtime calls.',
              },
            ],
          });
        }
        return envelope({
          valid: true,
          schema_version: '1.0',
          circuit_name: 'Bell State',
          parsed_circuit: bellCircuit,
          summary: {
            num_qubits: 2,
            num_clbits: 2,
            operation_count: 4,
            gate_count: 2,
            measurement_count: 2,
            depth: 3,
            gate_breakdown: { H: 1, CX: 1, MEASURE: 2 },
          },
          diagnostics: [],
        });
      }
      if (url.endsWith('/circuits/validate')) {
        return envelope({
          valid: true,
          schema_version: '1.0',
          normalized_circuit: bellCircuit,
          summary: {
            num_qubits: 2,
            num_clbits: 2,
            operation_count: 4,
            gate_count: 2,
            measurement_count: 2,
            depth: 3,
            gate_breakdown: { H: 1, CX: 1, MEASURE: 2 },
          },
          diagnostics: [],
          error_count: 0,
          warning_count: 0,
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/code-lab']}>
        <App enableDevRoutes={false} />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { name: 'Python & Qiskit Code Lab' }, { timeout: 10_000 }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Valid Qiskit Subset')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Parsed quantum circuit preview' })).toBeInTheDocument();

    // Unsupported eval() triggers line/column subset diagnostic
    const editor = screen.getByLabelText('Qiskit Python circuit editor');
    await user.clear(editor);
    await user.type(editor, "from qiskit import QuantumCircuit\neval('1+1')\n");

    expect(await screen.findByText('SUBSET_UNSUPPORTED_CALL')).toBeInTheDocument();
    expect(screen.getByText(/Line 2, Col 1/i)).toBeInTheDocument();

    // Restore valid code via example selector and Open in Circuit Studio
    await user.selectOptions(screen.getByLabelText('Curated examples'), 'bell-state');
    await waitFor(() => {
      expect(screen.getByText('Valid Qiskit Subset')).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Open in Circuit Studio' }));

    expect(
      await screen.findByRole('heading', { name: 'Bell State' }, { timeout: 10_000 }),
    ).toBeInTheDocument();
  });

  it('executes simulation runs with polling, stale-result banner, save, and Workspace visibility', async () => {
    let runPolls = 0;
    const savedCodeArtifact = {
      id: 'code-exp-1',
      kind: 'code',
      name: 'Bell Code Exp',
      schema_version: '1.0',
      revision: 1,
      summary: {
        num_qubits: 2,
        num_clbits: 2,
        operation_count: 4,
        gate_count: 2,
        measurement_count: 2,
        depth: 3,
        gate_breakdown: { H: 1, CX: 1, MEASURE: 2 },
      },
      created_at: '2026-12-30T00:00:00Z',
      updated_at: '2026-12-30T00:00:00Z',
      payload: {
        schema_version: '1.0',
        name: 'Bell Code Exp',
        source:
          'from qiskit import QuantumCircuit\nqc = QuantumCircuit(2, 2)\nqc.h(0)\nqc.cx(0, 1)\nqc.measure(0, 0)\nqc.measure(1, 1)\n',
        preferred_mode: 'shot_based',
        preferred_shots: 1024,
        pre_measurement_statevector: false,
      },
    };

    const completedRun = {
      id: 'run-1',
      status: 'succeeded',
      input_type: 'qiskit_subset',
      execution_mode: 'shot_based',
      simulator_name: 'qiskit_aer',
      requested_shots: 1024,
      circuit_fingerprint: 'fp-bell',
      source_artifact_id: null,
      source_artifact_revision: null,
      attempt_count: 1,
      duration_ms: 12.5,
      error_code: null,
      error_message: null,
      created_at: '2026-12-30T00:00:00Z',
      started_at: '2026-12-30T00:00:01Z',
      completed_at: '2026-12-30T00:00:02Z',
      cancelled_at: null,
      result_schema_version: '1.0',
      config: { shots: 1024 },
      retention_expires_at: '2027-01-30T00:00:00Z',
      result: {
        result_schema_version: '1.0',
        job_id: 'run-1',
        status: 'succeeded',
        input_type: 'qiskit_subset',
        source_revision: null,
        circuit_schema_version: '1.0',
        simulator_name: 'qiskit_aer',
        simulator_version: '0.18.4',
        qiskit_version: '2.6.3',
        execution_mode: 'shot_based',
        simulator_method: 'automatic',
        num_qubits: 2,
        num_clbits: 2,
        shots: 1024,
        completed_shots: 1024,
        counts: { '00': 510, '11': 514 },
        observed_probabilities: { '00': 510 / 1024, '11': 514 / 1024 },
        amplitudes: null,
        norm_squared: null,
        basis_order: null,
        classical_bit_order: 'c_1...c_0 (Qiskit big-endian classical register; c0 is rightmost)',
        measurement_mapping: [
          { operation_id: 'op-3', qubit: 0, clbit: 0, order_index: 2 },
          { operation_id: 'op-4', qubit: 1, clbit: 1, order_index: 3 },
        ],
        capabilities: {
          supports_statevector: true,
          supports_shots: true,
          pre_measurement_statevector: false,
          has_measurements: true,
          exact_statevector_available: false,
        },
        warnings: [],
        timing: {
          queue_wait_ms: 4.1,
          translation_ms: 1.2,
          simulation_ms: 7.2,
          total_ms: 12.5,
          started_at: '2026-12-30T00:00:01Z',
          completed_at: '2026-12-30T00:00:02Z',
        },
        errors: [],
      },
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      if (url.endsWith('/auth/session-token')) {
        return envelope({
          access_token: 'tok-p3',
          token_type: 'Bearer',
          expires_in: 900,
          user: {
            id: 'u-p3',
            email: 'ada@quriosity.edu',
            display_name: 'Ada Lovelace',
            is_active: true,
            created_at: '2026-12-30T00:00:00Z',
          },
        });
      }
      if (url.endsWith('/code-lab/examples')) {
        return envelope({ schema_version: '1.0', examples: [] });
      }
      if (url.endsWith('/circuits/from-qiskit-subset')) {
        return envelope({
          valid: true,
          schema_version: '1.0',
          circuit_name: 'Bell State',
          parsed_circuit: {
            schema_version: '1.0',
            name: 'Bell State',
            num_qubits: 2,
            num_clbits: 2,
            operations: [{ id: 'op-1', gate: 'H', qubits: [0], clbits: [], params: [] }],
          },
          summary: savedCodeArtifact.summary,
          diagnostics: [],
        });
      }
      if (url.endsWith('/simulation-runs') && method === 'POST') {
        return envelope(
          { ...completedRun, status: 'queued', result: null, duration_ms: null },
          202,
        );
      }
      if (url.endsWith('/simulation-runs/run-1') && method === 'GET') {
        runPolls += 1;
        return envelope(completedRun);
      }
      if (url.includes('/simulation-runs') && method === 'GET') {
        return envelope({ items: [completedRun], total: 1, limit: 10, offset: 0 });
      }
      if (url.endsWith('/me/artifacts') && method === 'POST') {
        return envelope(savedCodeArtifact, 201);
      }
      if (url.includes('/me/artifacts') && method === 'GET') {
        if (url.includes('kind=code')) {
          return envelope({ items: [savedCodeArtifact], total: 1, limit: 50, offset: 0 });
        }
        return envelope({ items: [], total: 0, limit: 50, offset: 0 });
      }
      if (url.endsWith('/me/progress')) {
        return envelope({
          completed_lessons_count: 0,
          total_lessons_count: 16,
          completed_required_lessons_count: 0,
          total_required_lessons_count: 16,
          completed_courses_count: 0,
          total_courses_count: 3,
          historical_completed_count: 0,
          zero_required_course_rule: 'Rule',
          completed_lesson_ids: [],
          courses: [],
        });
      }
      throw new Error(`Unexpected ${method} ${url}`);
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/code-lab']}>
        <App enableDevRoutes={false} />
      </MemoryRouter>,
    );

    const runBtn = await screen.findByRole(
      'button',
      { name: 'Run Simulation' },
      { timeout: 10_000 },
    );
    await waitFor(() => expect(runBtn).toBeEnabled());
    await user.click(runBtn);

    expect(await screen.findByText('|00⟩', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText('|11⟩')).toBeInTheDocument();
    expect(screen.getByText(/c_1\.\.\.c_0/)).toBeInTheDocument();
    expect(runPolls).toBeGreaterThanOrEqual(1);

    // Editing shot count or source marks previous output as stale
    await user.selectOptions(screen.getByLabelText('Shot count'), '2048');
    expect(await screen.findByText(/Results reflect an earlier snapshot/i)).toBeInTheDocument();

    // Save experiment & visit Workspace
    await user.click(screen.getByRole('button', { name: 'Save experiment' }));
    expect(await screen.findByText('Experiment saved')).toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Primary' });
    await user.click(within(nav).getByRole('link', { name: 'My Workspace' }));
    expect(await screen.findByText('Bell Code Exp')).toBeInTheDocument();
    expect(screen.getByText(/Saved Code \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Recent Simulation Runs \(1\)/i)).toBeInTheDocument();
  });
});
