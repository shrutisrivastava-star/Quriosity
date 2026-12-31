import { AlertTriangle, Compass, Cpu, Play, Square, Timer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Alert, Badge, Button, Surface } from '../../components/ui';
import type { SimulationRunDetail, SimulationRunSummary } from '../../lib/api/simulation';
import { isTerminalRunStatus } from './useSimulationRunner';

interface SimulationResultsPanelProps {
  activeRun: SimulationRunDetail | null;
  recentRuns: readonly SimulationRunSummary[];
  submitting: boolean;
  cancelling: boolean;
  submitError: string | null;
  isResultStale: boolean;
  onRetry?: () => void;
  onCancel?: () => void;
  onVisualize?: () => void;
  onSelectRecentRun?: (runId: string) => void;
}

function getStatusBadge(status: string): {
  tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
  label: string;
} {
  switch (status) {
    case 'queued':
      return { tone: 'info', label: 'Queued' };
    case 'running':
      return { tone: 'info', label: 'Running in worker…' };
    case 'succeeded':
      return { tone: 'success', label: 'Succeeded' };
    case 'timed_out':
      return { tone: 'warning', label: 'Timed out' };
    case 'cancelled':
      return { tone: 'neutral', label: 'Cancelled' };
    case 'failed':
    default:
      return { tone: 'danger', label: 'Failed' };
  }
}

function formatComplex(re: number, im: number): string {
  const reStr = re.toFixed(4);
  const absIm = Math.abs(im).toFixed(4);
  return `${reStr} ${im >= 0 ? '+' : '−'} ${absIm}i`;
}

export function SimulationResultsPanel({
  activeRun,
  recentRuns,
  submitting,
  cancelling,
  submitError,
  isResultStale,
  onRetry,
  onCancel,
  onVisualize,
  onSelectRecentRun,
}: SimulationResultsPanelProps) {
  const [amplitudeFilter, setAmplitudeFilter] = useState<'nonzero' | 'all'>('nonzero');
  const result = activeRun?.result ?? null;
  const isActiveNonTerminal = activeRun !== null && !isTerminalRunStatus(activeRun.status);

  const countEntries = useMemo(() => {
    if (!result?.counts || !result.observed_probabilities) return [];
    return Object.entries(result.counts)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([bitstring, count]) => ({
        bitstring,
        count,
        prob: result.observed_probabilities?.[bitstring] ?? 0,
      }));
  }, [result]);

  const amplitudeRows = useMemo(() => {
    if (!result?.amplitudes) return [];
    const base =
      amplitudeFilter === 'nonzero'
        ? result.amplitudes.filter((a) => a.probability > 1e-6)
        : result.amplitudes;
    return base.slice(0, 128);
  }, [result, amplitudeFilter]);

  return (
    <section aria-label="Simulation execution results" className="space-y-4">
      {submitError && (
        <Alert tone="danger" title="Simulation request failed">
          <div className="space-y-2">
            <p className="m-0">{submitError}</p>
            {onRetry && (
              <Button variant="secondary" size="compact" onClick={onRetry}>
                <Play aria-hidden="true" className="mr-1 h-3.5 w-3.5" />
                Retry simulation
              </Button>
            )}
          </div>
        </Alert>
      )}

      {isResultStale && (
        <Alert tone="warning" title="Results reflect an earlier snapshot">
          The active circuit or Python code has changed since this simulation run was submitted.
          Re-run to obtain updated measurements or amplitudes.
        </Alert>
      )}

      {!activeRun ? (
        <Surface tone="raised" padded="standard" className="space-y-2">
          <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.06em] text-[var(--q-text-tertiary)] uppercase">
            <Cpu aria-hidden="true" className="h-3.5 w-3.5 text-[var(--q-sea-green)]" />
            <span>Isolated Qiskit Aer Output</span>
          </div>
          <p className="m-0 text-xs leading-relaxed text-[var(--q-text-secondary)]">
            Submit a circuit in <strong>Shot-based</strong>, <strong>Statevector</strong>, or{' '}
            <strong>Validation only</strong> mode to inspect real Qiskit Aer measurement counts,
            observed frequencies, or exact complex amplitudes.
          </p>
        </Surface>
      ) : (
        <Surface tone="raised" padded="standard" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--q-border-subtle)] pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={getStatusBadge(activeRun.status).tone}>
                {getStatusBadge(activeRun.status).label}
              </Badge>
              <Badge tone="neutral">{activeRun.execution_mode.replace('_', ' ')}</Badge>
              <span className="font-mono text-[11px] text-[var(--q-text-tertiary)]">
                {result
                  ? `Qiskit ${result.qiskit_version ?? '2.6'} · Aer ${result.simulator_version ?? '0.18'}`
                  : activeRun.simulator_name}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeRun.duration_ms !== null && (
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--q-text-secondary)]">
                  <Timer aria-hidden="true" className="h-3.5 w-3.5 text-[var(--q-sea-green)]" />
                  {activeRun.duration_ms.toFixed(1)} ms
                </span>
              )}
              {onVisualize && (
                <Button
                  variant="secondary"
                  size="compact"
                  onClick={onVisualize}
                  leadingIcon={<Compass aria-hidden="true" className="h-3.5 w-3.5" />}
                >
                  Visualize Results
                </Button>
              )}
              {isActiveNonTerminal && onCancel && (
                <Button
                  variant="secondary"
                  size="compact"
                  loading={cancelling}
                  loadingLabel="Cancelling…"
                  onClick={onCancel}
                  leadingIcon={<Square aria-hidden="true" className="h-3 w-3" />}
                >
                  Stop run
                </Button>
              )}
            </div>
          </div>

          {(activeRun.status === 'queued' || activeRun.status === 'running') && (
            <p className="m-0 font-mono text-xs text-[var(--q-text-secondary)]">
              {submitting
                ? 'Validating and enqueueing job…'
                : 'Executing inside isolated simulation worker…'}
            </p>
          )}

          {(activeRun.status === 'failed' ||
            activeRun.status === 'timed_out' ||
            activeRun.status === 'cancelled') && (
            <Alert
              tone={activeRun.status === 'timed_out' ? 'warning' : 'danger'}
              title={
                activeRun.status === 'cancelled'
                  ? 'Simulation run cancelled'
                  : activeRun.status === 'timed_out'
                    ? 'Execution limit reached'
                    : (activeRun.error_code ?? 'Simulation failed')
              }
            >
              <div className="space-y-2">
                <p className="m-0">
                  {activeRun.error_message ||
                    result?.errors?.[0]?.message ||
                    'Simulation did not complete.'}
                </p>
                {onRetry && (
                  <Button variant="secondary" size="compact" onClick={onRetry}>
                    Run again
                  </Button>
                )}
              </div>
            </Alert>
          )}

          {result && result.warnings.length > 0 && (
            <Alert tone="info" title="Simulation scope note">
              <ul className="m-0 list-disc space-y-1 pl-4 text-xs">
                {result.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </Alert>
          )}

          {activeRun.status === 'succeeded' && result && result.execution_mode === 'shot_based' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="m-0 font-sans text-sm font-medium text-[var(--q-text-primary)]">
                  Measurement Counts &amp; Observed Frequencies
                </h3>
                <span className="font-mono text-[11px] text-[var(--q-text-tertiary)]">
                  {result.completed_shots} shots · observed finite-shot frequencies (not theoretical
                  probabilities)
                </span>
              </div>

              <div className="space-y-2" role="list" aria-label="Shot histogram">
                {countEntries.map((entry) => (
                  <div
                    key={entry.bitstring}
                    role="listitem"
                    className="grid grid-cols-[minmax(4.5rem,auto)_1fr_auto] items-center gap-3 rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] px-3 py-2 font-mono text-xs"
                  >
                    <span className="font-semibold text-[var(--q-text-primary)]">
                      |{entry.bitstring}⟩
                    </span>
                    <div className="h-2.5 overflow-hidden rounded-full bg-[#091B22]">
                      <div
                        className="h-full rounded-full bg-[var(--q-coral)] transition-[width] duration-300"
                        style={{ width: `${Math.max(1.5, entry.prob * 100)}%` }}
                      />
                    </div>
                    <span className="text-right text-[var(--q-text-secondary)]">
                      {entry.count} / {result.completed_shots} ({(entry.prob * 100).toFixed(1)}%)
                    </span>
                  </div>
                ))}
              </div>

              {result.classical_bit_order && (
                <p className="m-0 font-mono text-[11px] text-[var(--q-text-tertiary)]">
                  Classical bitstring convention: <strong>{result.classical_bit_order}</strong>.
                  {result.measurement_mapping.length > 0 && (
                    <>
                      {' '}
                      Mapping:{' '}
                      {result.measurement_mapping
                        .map((m) => `q[${m.qubit}]→c[${m.clbit}]`)
                        .join(', ')}
                      .
                    </>
                  )}
                </p>
              )}
            </div>
          )}

          {activeRun.status === 'succeeded' &&
            result &&
            result.execution_mode === 'statevector' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="m-0 font-sans text-sm font-medium text-[var(--q-text-primary)]">
                      Theoretical Statevector Amplitudes
                    </h3>
                    <p className="m-0 mt-0.5 font-mono text-[11px] text-[var(--q-text-tertiary)]">
                      {result.basis_order} · Σ|α|² = {result.norm_squared?.toFixed(6) ?? '1.000000'}
                    </p>
                  </div>

                  {result.amplitudes && result.amplitudes.length > 8 && (
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant={amplitudeFilter === 'nonzero' ? 'primary' : 'secondary'}
                        size="compact"
                        onClick={() => setAmplitudeFilter('nonzero')}
                      >
                        Non-zero only
                      </Button>
                      <Button
                        variant={amplitudeFilter === 'all' ? 'primary' : 'secondary'}
                        size="compact"
                        onClick={() => setAmplitudeFilter('all')}
                      >
                        All ({result.amplitudes.length})
                      </Button>
                    </div>
                  )}
                </div>

                <div className="max-h-72 overflow-auto rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[#030D11]">
                  <table className="w-full border-collapse font-mono text-xs">
                    <thead>
                      <tr className="border-b border-[var(--q-border-subtle)] text-left text-[11px] text-[var(--q-text-tertiary)]">
                        <th className="px-3 py-2">Basis</th>
                        <th className="px-3 py-2">Amplitude α</th>
                        <th className="px-3 py-2">Phase (rad)</th>
                        <th className="px-3 py-2 text-right">Exact |α|²</th>
                      </tr>
                    </thead>
                    <tbody>
                      {amplitudeRows.map((amp) => (
                        <tr
                          key={amp.basis_state}
                          className="border-b border-[var(--q-border-subtle)]/50 last:border-b-0"
                        >
                          <td className="px-3 py-1.5 font-semibold text-[var(--q-text-primary)]">
                            |{amp.basis_state}⟩
                          </td>
                          <td className="px-3 py-1.5 text-[var(--q-text-secondary)]">
                            {formatComplex(amp.real, amp.imag)}
                          </td>
                          <td className="px-3 py-1.5 text-[var(--q-text-tertiary)]">
                            {amp.phase_radians.toFixed(4)}
                          </td>
                          <td className="px-3 py-1.5 text-right text-[var(--q-sea-green)]">
                            {(amp.probability * 100).toFixed(2)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {result.amplitudes &&
                  result.amplitudes.length > 128 &&
                  amplitudeFilter === 'all' && (
                    <p className="m-0 flex items-center gap-1.5 font-mono text-[11px] text-[var(--q-text-tertiary)]">
                      <AlertTriangle
                        aria-hidden="true"
                        className="h-3.5 w-3.5 text-[var(--q-amber)]"
                      />
                      Showing first 128 computational basis states out of {result.amplitudes.length}
                      .
                    </p>
                  )}
              </div>
            )}

          {activeRun.status === 'succeeded' &&
            result &&
            result.execution_mode === 'validation_only' && (
              <p className="m-0 font-mono text-xs text-[var(--q-sea-green)]">
                Validation passed in Qiskit Aer translation ({result.num_qubits} qubits,{' '}
                {result.num_clbits} classical bits). No sampling or statevector simulation was run.
              </p>
            )}
        </Surface>
      )}

      {recentRuns.length > 0 && (
        <Surface tone="raised" padded="standard" className="space-y-2.5">
          <h3 className="m-0 font-mono text-[11px] tracking-[0.06em] text-[var(--q-text-tertiary)] uppercase">
            Recent Runs ({recentRuns.length})
          </h3>
          <ul className="m-0 list-none space-y-1.5 p-0">
            {recentRuns.slice(0, 6).map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] px-3 py-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={getStatusBadge(item.status).tone}>{item.status}</Badge>
                  <span className="font-mono text-[11px] text-[var(--q-text-primary)]">
                    {item.execution_mode}
                    {item.requested_shots ? ` · ${item.requested_shots} shots` : ''}
                  </span>
                </div>
                {onSelectRecentRun && (
                  <Button variant="ghost" size="compact" onClick={() => onSelectRecentRun(item.id)}>
                    Inspect
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Surface>
      )}
    </section>
  );
}
