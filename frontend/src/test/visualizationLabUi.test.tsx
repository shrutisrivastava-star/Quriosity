import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import { clearSimulationHandoffs } from '../features/simulation/handoff';
import type { SimulationRunDetail } from '../lib/api/simulation';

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
      meta: { request_id: 'req-p4-test', timestamp: '2026-12-31T00:00:00Z' },
      error,
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

const INV_SQRT2 = Math.SQRT1_2;

function makeRunDetail(overrides: Partial<SimulationRunDetail> = {}): SimulationRunDetail {
  const defaultCircuit = {
    schema_version: '1.0' as const,
    name: 'Bell Circuit',
    num_qubits: 2,
    num_clbits: 2,
    operations: [
      { id: 'op-1', gate: 'H' as const, qubits: [0], params: [] },
      { id: 'op-2', gate: 'CX' as const, qubits: [0, 1], params: [] },
      { id: 'op-3', gate: 'MEASURE' as const, qubits: [0], clbits: [0], params: [] },
      { id: 'op-4', gate: 'MEASURE' as const, qubits: [1], clbits: [1], params: [] },
    ],
  };

  return {
    id: 'run-shot-bell',
    status: 'succeeded',
    input_type: 'circuit_ir',
    execution_mode: 'shot_based',
    simulator_name: 'qiskit_aer',
    requested_shots: 1024,
    circuit_fingerprint: 'fp-bell-123456',
    source_artifact_id: null,
    source_artifact_revision: 1,
    attempt_count: 1,
    duration_ms: 42.3,
    error_code: null,
    error_message: null,
    created_at: '2026-12-31T10:00:00Z',
    started_at: '2026-12-31T10:00:00Z',
    completed_at: '2026-12-31T10:00:01Z',
    cancelled_at: null,
    result_schema_version: '1.0',
    circuit_snapshot: defaultCircuit,
    config: { shots: 1024, pre_measurement_statevector: false },
    retention_expires_at: '2027-01-30T10:00:00Z',
    result: {
      result_schema_version: '1.0',
      job_id: 'run-shot-bell',
      status: 'succeeded',
      input_type: 'circuit_ir',
      source_revision: 1,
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
      counts: { '00': 508, '11': 516 },
      observed_probabilities: { '00': 508 / 1024, '11': 516 / 1024 },
      amplitudes: null,
      norm_squared: null,
      basis_order: 'little_endian_rightmost_q0',
      classical_bit_order: 'little_endian_rightmost_c0',
      measurement_mapping: [
        { operation_id: 'op-3', qubit: 0, clbit: 0, order_index: 0 },
        { operation_id: 'op-4', qubit: 1, clbit: 1, order_index: 1 },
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
        queue_wait_ms: 4,
        translation_ms: 5,
        simulation_ms: 28,
        total_ms: 42.3,
        started_at: '2026-12-31T10:00:00Z',
        completed_at: '2026-12-31T10:00:01Z',
      },
      errors: [],
    },
    ...overrides,
  };
}

function makeBellStatevectorRun(overrides: Partial<SimulationRunDetail> = {}): SimulationRunDetail {
  const base = makeRunDetail();
  return {
    ...base,
    id: 'run-sv-bell',
    execution_mode: 'statevector',
    requested_shots: null,
    config: { pre_measurement_statevector: true },
    result: {
      ...base.result!,
      job_id: 'run-sv-bell',
      execution_mode: 'statevector',
      simulator_method: 'statevector',
      shots: null,
      completed_shots: null,
      counts: null,
      observed_probabilities: null,
      amplitudes: [
        {
          index: 0,
          basis_state: '00',
          real: INV_SQRT2,
          imag: 0,
          probability: 0.5,
          phase_radians: 0,
        },
        { index: 1, basis_state: '01', real: 0, imag: 0, probability: 0, phase_radians: 0 },
        { index: 2, basis_state: '10', real: 0, imag: 0, probability: 0, phase_radians: 0 },
        {
          index: 3,
          basis_state: '11',
          real: INV_SQRT2,
          imag: 0,
          probability: 0.5,
          phase_radians: 0,
        },
      ],
      norm_squared: 1.0,
      capabilities: {
        supports_statevector: true,
        supports_shots: true,
        pre_measurement_statevector: true,
        has_measurements: true,
        exact_statevector_available: true,
      },
    },
    ...overrides,
  };
}

function renderAt(path = '/visualize') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App enableDevRoutes={false} />
    </MemoryRouter>,
  );
}

describe('Phase 4 Quantum Visualization Lab UI, Math Honesty & Integrations', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    clearSimulationHandoffs();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('renders public guided demonstrations, Bloch SVG fallback, synthetic sampling, and Gate Evolution without login', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/session-token')) {
        return envelope(null, 401, { code: 'AUTH_COOKIE_MISSING', message: 'Guest' });
      }
      throw new Error(`Unexpected network fetch on public /visualize: ${url}`);
    });

    const user = userEvent.setup();
    const { container } = renderAt('/visualize');

    expect(
      await screen.findByRole('heading', { name: /Hadamard Superposition/i }, { timeout: 10_000 }),
    ).toBeInTheDocument();
    // jsdom lacks WebGL, so accessible 2D SVG fallback renders cleanly without crashing
    expect(
      screen.getByRole('img', {
        name: /2D accessible Bloch sphere showing coordinates \(1\.00, 0\.00, 0\.00\)/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('1.0000')).toBeInTheDocument();

    // Switch to H-Z-H phase interference demo and step through Gate Evolution
    const demoSelect = screen.getByLabelText('Guided Quantum Demonstration');
    await user.selectOptions(demoSelect, 'hzh-interference');
    expect(
      screen.getByRole('heading', { name: /H → Z → H Quantum Interference/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Gate Evolution' }));
    expect(
      await screen.findByRole('heading', { name: 'Gate-by-Gate Quantum State Evolution' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Step 0 \/ 3/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Next/i }));
    await user.click(screen.getByRole('button', { name: /Next/i }));
    expect(screen.getByText(/Step 2 \/ 3/)).toBeInTheDocument();

    // Sample synthetic teaching shots & verify honest synthetic sample badge in Histogram and Probabilities tabs
    await user.click(screen.getByRole('button', { name: 'Sample Shots (Demo)' }));
    await user.click(screen.getByRole('tab', { name: 'Measurement Histogram' }));
    expect(
      await screen.findByText(/Illustrative finite-shot teaching sample \(not live Aer\)/i),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Percentages' }));
    await user.click(screen.getByRole('button', { name: 'Frequency' }));
    await user.click(screen.getByRole('button', { name: 'Data Table' }));
    expect(
      screen.getByRole('table', { name: /Measurement histogram counts table/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Probabilities & Compare' }));
    expect(screen.getByText('Observed probability (count / N)')).toBeInTheDocument();
    expect(screen.getByText('Exact |α|²')).toBeInTheDocument();

    // Switch to Bell entanglement demo & verify truthful multi-qubit Bloch unavailability + reduced density subsystems
    await user.selectOptions(demoSelect, 'bell-entanglement');
    await user.click(screen.getByRole('tab', { name: '3D Bloch Sphere' }));
    expect(
      await screen.findByText('Single-Qubit Pure Bloch Sphere Unavailable'),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(/Why correlated counts alone do not prove entanglement/i).length,
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Maximally Mixed \(Entangled\)/i)).toHaveLength(2);

    // Run axe-core on public /visualize view
    const results = await axe.run(container);
    const serious = results.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    );
    expect(serious).toEqual([]);
  });

  it('handles 10-qubit statevectors safely with pagination, search, non-negligible filter, and inspector sync', async () => {
    const dim = 1024;
    const amplitudes = Array.from({ length: dim }, (_, idx) => {
      const basis = idx.toString(2).padStart(10, '0');
      const amp = idx === 0 || idx === dim - 1 ? INV_SQRT2 : 0;
      return {
        index: idx,
        basis_state: basis,
        real: amp,
        imag: 0,
        probability: amp * amp,
        phase_radians: 0,
      };
    });
    const tenQRun = makeBellStatevectorRun({
      id: 'run-10q-ghz',
      circuit_fingerprint: 'fp-10q-ghz',
      circuit_snapshot: {
        schema_version: '1.0',
        name: '10-Qubit GHZ',
        num_qubits: 10,
        num_clbits: 0,
        operations: [{ id: 'op-1', gate: 'H', qubits: [0], params: [] }],
      },
      result: {
        ...makeBellStatevectorRun().result!,
        job_id: 'run-10q-ghz',
        num_qubits: 10,
        num_clbits: 0,
        amplitudes,
        capabilities: {
          supports_statevector: true,
          supports_shots: true,
          pre_measurement_statevector: false,
          has_measurements: false,
          exact_statevector_available: true,
        },
      },
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/session-token')) {
        return envelope({
          access_token: 'tok-user-a',
          token_type: 'Bearer',
          expires_in: 900,
          user: {
            id: 'user-a',
            email: 'a@q.dev',
            display_name: 'Alice',
            is_active: true,
            created_at: '2026-01-01T00:00:00Z',
          },
        });
      }
      if (url.includes('/simulation-runs/run-10q-ghz')) {
        return envelope(tenQRun);
      }
      if (url.includes('/simulation-runs')) {
        return envelope({ items: [tenQRun], total: 1, limit: 20, offset: 0 });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const user = userEvent.setup();
    renderAt('/visualize/run-10q-ghz');

    expect(
      await screen.findByText('1024 basis states', {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Page 1 of 32/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Hide negligible' }));
    expect(screen.getByText(/Showing 2 of 1024 states/i)).toBeInTheDocument();

    await user.click(screen.getByText('|1111111111⟩'));
    expect(
      screen.getByRole('complementary', { name: 'Contextual quantum inspector' }),
    ).toHaveTextContent('|1111111111⟩');

    await user.click(screen.getByRole('button', { name: '|α| & Phase' }));
    await user.click(screen.getByRole('button', { name: 'rad' }));
    expect(screen.getByText(/0\.0°/)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Filter by basis state'), '1111111111');
    expect(screen.getByText(/Showing 1 of 1024 states/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(screen.getByText(/Page 1 of 32/)).toBeInTheDocument();
  });

  it('redirects guests on /visualize/:runId and handles comparison compatibility, errors, and 404 isolation', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/session-token')) {
        return envelope(null, 401, { code: 'AUTH_COOKIE_MISSING', message: 'Guest' });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const first = renderAt('/visualize/private-run-1');
    expect(
      await screen.findByRole('heading', { name: /Sign in to Quriosity/i }),
    ).toBeInTheDocument();
    first.unmount();

    // Authenticated user loads shot-based run + compatible and incompatible comparison runs
    const shotRun = makeRunDetail();
    const compatibleSvRun = makeBellStatevectorRun();
    const incompatibleSvRun = makeBellStatevectorRun({
      id: 'run-sv-different',
      circuit_fingerprint: 'fp-other-circuit',
      circuit_snapshot: {
        schema_version: '1.0',
        name: 'Different Circuit',
        num_qubits: 2,
        num_clbits: 2,
        operations: [{ id: 'op-1', gate: 'X', qubits: [0], params: [] }],
      },
    });
    const failedRun = makeRunDetail({
      id: 'run-failed',
      status: 'failed',
      error_code: 'AER_ERROR',
      error_message: 'Simulation worker failed due to invalid gate parameterization.',
      result: null,
    });
    const valOnlyRun = makeRunDetail({
      id: 'run-val-only',
      execution_mode: 'validation_only',
      result: {
        ...makeRunDetail().result!,
        execution_mode: 'validation_only',
        counts: null,
        observed_probabilities: null,
        completed_shots: null,
        shots: null,
        capabilities: {
          supports_statevector: true,
          supports_shots: true,
          pre_measurement_statevector: false,
          has_measurements: true,
          exact_statevector_available: false,
        },
      },
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/session-token')) {
        return envelope({
          access_token: 'tok-user-a',
          token_type: 'Bearer',
          expires_in: 900,
          user: {
            id: 'user-a',
            email: 'a@q.dev',
            display_name: 'Alice',
            is_active: true,
            created_at: '2026-01-01T00:00:00Z',
          },
        });
      }
      if (url.includes('/simulation-runs/run-shot-bell')) return envelope(shotRun);
      if (url.includes('/simulation-runs/run-sv-bell')) return envelope(compatibleSvRun);
      if (url.includes('/simulation-runs/run-sv-different')) return envelope(incompatibleSvRun);
      if (url.includes('/simulation-runs/run-failed')) return envelope(failedRun);
      if (url.includes('/simulation-runs/run-val-only')) return envelope(valOnlyRun);
      if (url.includes('/simulation-runs/run-missing-other-user')) {
        return envelope(null, 404, { code: 'SIMULATION_NOT_FOUND', message: 'Not found' });
      }
      if (url.includes('/simulation-runs')) {
        return envelope({
          items: [shotRun, compatibleSvRun, incompatibleSvRun],
          total: 3,
          limit: 20,
          offset: 0,
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const user = userEvent.setup();
    const { container, unmount } = renderAt('/visualize/run-shot-bell');

    expect(
      await screen.findByRole('heading', { name: 'Bell Circuit' }, { timeout: 10_000 }),
    ).toBeInTheDocument();

    // Switch to Probabilities & Compare
    await user.click(screen.getByRole('tab', { name: 'Probabilities & Compare' }));
    expect(
      await screen.findByText(/Exact distribution unavailable for this shot-based run alone/i),
    ).toBeInTheDocument();

    const compareSelect = screen.getByLabelText('Compare Exact Run');
    await user.selectOptions(compareSelect, 'run-sv-different');
    expect(await screen.findByText('Runs cannot be overlaid directly')).toBeInTheDocument();
    expect(screen.getByText(/different circuit fingerprints/i)).toBeInTheDocument();

    await user.selectOptions(compareSelect, 'run-sv-bell');
    await waitFor(() => {
      expect(screen.getByText('Exact |α|²')).toBeInTheDocument();
    });
    expect(screen.getByText(/Observed \(1024 shots\)/i)).toBeInTheDocument();

    const axeRes = await axe.run(container);
    expect(
      axeRes.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);
    unmount();

    // Failed run honest banner without fabricated histogram/amplitudes
    const failedRender = renderAt('/visualize/run-failed');
    expect(
      await screen.findByText(/Simulation failed/i, {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    expect(screen.getByText(/AER_ERROR/)).toBeInTheDocument();
    failedRender.unmount();

    // Validation-only honest alert
    const valRender = renderAt('/visualize/run-val-only');
    expect(
      await screen.findByText(/Validation-only execution completed/i, {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    valRender.unmount();

    // Cross-user / 404 isolation
    const notFoundRender = renderAt('/visualize/run-missing-other-user');
    expect(
      await screen.findByRole(
        'heading',
        { name: 'Simulation run unavailable' },
        { timeout: 10_000 },
      ),
    ).toBeInTheDocument();
    notFoundRender.unmount();
  });

  it('integrates Visualize Results from Studio/CodeLab without losing unsaved edits and shows Visualize links in Workspace', async () => {
    const svRun = makeBellStatevectorRun();
    const userPayload = {
      id: 'user-a',
      email: 'a@q.dev',
      display_name: 'Alice',
      is_active: true,
      created_at: '2026-01-01T00:00:00Z',
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/session-token')) {
        return envelope({
          access_token: 'tok-user-a',
          token_type: 'Bearer',
          expires_in: 900,
          user: userPayload,
        });
      }
      if (url.endsWith('/code-lab/examples')) {
        return envelope({ schema_version: '1.0', examples: [] });
      }
      if (url.endsWith('/circuits/from-qiskit-subset')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as { source?: string };
        const hasExtraX = Boolean(body.source?.includes('qc.x(0)'));
        const ops = hasExtraX
          ? [
              ...svRun.circuit_snapshot!.operations,
              { id: 'op-x', gate: 'X' as const, qubits: [0], params: [] },
            ]
          : svRun.circuit_snapshot!.operations;
        return envelope({
          valid: true,
          schema_version: '1.0',
          circuit_name: 'Bell State',
          parsed_circuit: { ...svRun.circuit_snapshot!, operations: ops },
          summary: {
            num_qubits: 2,
            num_clbits: 2,
            operation_count: ops.length,
            gate_count: hasExtraX ? 3 : 2,
            measurement_count: 2,
            depth: hasExtraX ? 4 : 3,
            gate_breakdown: hasExtraX
              ? { H: 1, CX: 1, X: 1, MEASURE: 2 }
              : { H: 1, CX: 1, MEASURE: 2 },
          },
          diagnostics: [],
        });
      }
      if (url.endsWith('/simulation-runs') && init?.method === 'POST') {
        return envelope(svRun);
      }
      if (url.includes(`/simulation-runs/${svRun.id}`)) {
        return envelope(svRun);
      }
      if (url.includes('/simulation-runs')) {
        return envelope({ items: [svRun], total: 1, limit: 20, offset: 0 });
      }
      if (url.includes('/artifacts')) {
        return envelope({ items: [], total: 0, limit: 50, offset: 0 });
      }
      if (url.includes('/progress')) {
        return envelope({
          completed_lessons_count: 0,
          total_lessons_count: 16,
          completed_lesson_ids: [],
          completion_percentage: 0,
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const user = userEvent.setup();
    const codeRender = renderAt('/code-lab');
    expect(
      await screen.findByRole('heading', { name: 'Python & Qiskit Code Lab' }, { timeout: 10_000 }),
    ).toBeInTheDocument();

    // Wait for debounced AST subset validation before clicking Run Simulation
    expect(
      await screen.findByText('Valid Qiskit Subset', {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Run Simulation/i }));
    const vizBtn = await screen.findByRole(
      'button',
      { name: /Visualize Results/i },
      { timeout: 10_000 },
    );

    // Edit circuit source after running so result becomes stale, then open Visualization Lab
    const editor = screen.getByLabelText('Qiskit Python circuit editor');
    await user.type(editor, '\nqc.x(0)\n');
    expect(
      await screen.findByText('Results reflect an earlier snapshot', {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    await user.click(vizBtn);

    expect(
      await screen.findByText(
        /Displayed simulation belongs to an earlier circuit revision/i,
        {},
        { timeout: 10_000 },
      ),
    ).toBeInTheDocument();
    const backBtn = screen.getByRole('button', { name: /Back to Code Lab/i });
    await user.click(backBtn);

    expect(
      await screen.findByRole('heading', { name: 'Python & Qiskit Code Lab' }, { timeout: 10_000 }),
    ).toBeInTheDocument();
    expect(
      (screen.getByLabelText('Qiskit Python circuit editor') as HTMLTextAreaElement).value,
    ).toContain('qc.x(0)');
    codeRender.unmount();

    // Workspace Recent Simulation Runs links directly to /visualize/:runId
    const wsRender = renderAt('/workspace');
    const vizLink = await screen.findByRole('link', { name: 'Visualize →' }, { timeout: 10_000 });
    expect(vizLink).toHaveAttribute('href', `/visualize/${svRun.id}`);
    wsRender.unmount();
  });
});
