import { GitCompareArrows, Layers } from 'lucide-react';
import { useMemo } from 'react';
import { Alert, Badge, Surface } from '../../../components/ui';
import type { SimulationRunDetail } from '../../../lib/api/simulation';
import {
  analyzeStatevectorList,
  buildComparisonRows,
  buildShotHistogramBins,
  checkRunComparisonCompatibility,
} from '../quantumMath';

interface ProbabilityDistributionViewProps {
  primaryRun: SimulationRunDetail;
  comparisonRun: SimulationRunDetail | null;
  availableComparisonRuns: readonly SimulationRunDetail[];
  onSelectComparisonRunId: (runId: string | null) => void;
  isPreMeasurementModel?: boolean;
  onSelectBasis?: (basis: string) => void;
}

export function ProbabilityDistributionView({
  primaryRun,
  comparisonRun,
  availableComparisonRuns,
  onSelectComparisonRunId,
  isPreMeasurementModel = false,
  onSelectBasis,
}: ProbabilityDistributionViewProps) {
  const res = primaryRun.result;
  const isShot = res?.execution_mode === 'shot_based' && Boolean(res.counts);
  const isExact = res?.execution_mode === 'statevector' && Boolean(res.amplitudes);

  const exactAmps = useMemo(() => {
    if (isExact && res?.amplitudes) {
      return analyzeStatevectorList(res.amplitudes);
    }
    if (
      comparisonRun?.result?.execution_mode === 'statevector' &&
      comparisonRun.result.amplitudes
    ) {
      return analyzeStatevectorList(comparisonRun.result.amplitudes);
    }
    return null;
  }, [isExact, res, comparisonRun]);

  const compatibility = useMemo(() => {
    if (!isShot || !comparisonRun) return null;
    return checkRunComparisonCompatibility(primaryRun, comparisonRun);
  }, [isShot, primaryRun, comparisonRun]);

  if (!res || res.status !== 'succeeded' || (!isShot && !isExact)) {
    return (
      <Surface tone="raised" padded="standard" className="space-y-2">
        <div className="flex items-center gap-2 font-mono text-xs text-[var(--q-text-tertiary)] uppercase">
          <Layers aria-hidden="true" className="h-4 w-4 text-[var(--q-sea-green)]" />
          <span>Probability Distribution Unavailable</span>
        </div>
        <p className="m-0 text-sm text-[var(--q-text-secondary)]">
          No succeeded shot-based counts or statevector amplitudes are attached to this result.
        </p>
      </Surface>
    );
  }

  // Build clean display rows depending on verified mode & compatible comparison
  const canCompare = Boolean(isShot && comparisonRun && compatibility?.compatible && exactAmps);
  const comparisonRows =
    canCompare && exactAmps && res ? buildComparisonRows(exactAmps, res) : null;

  const exactRowsTop =
    exactAmps && !comparisonRows
      ? [...exactAmps]
          .filter((a) => a.probability > 1e-6 || exactAmps.length <= 16)
          .sort((a, b) => a.index - b.index)
          .slice(0, 24)
      : null;

  const shotOnlyBins =
    isShot && !comparisonRows && res.counts && res.completed_shots !== null
      ? buildShotHistogramBins(res.counts, res.completed_shots, { sortBy: 'basis' }).slice(0, 24)
      : null;

  const exactBadgeText =
    isPreMeasurementModel || res.capabilities.pre_measurement_statevector
      ? 'Pre-measurement probability |α|²'
      : 'Exact probability |α|²';

  return (
    <div className="space-y-4">
      <Surface tone="raised" padded="standard" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="m-0 font-display text-[length:var(--q-text-h3)] font-medium text-[var(--q-text-primary)]">
                Probability Distribution
              </h2>
              {isShot && <Badge tone="warning">Observed probability (count / N)</Badge>}
              {isExact && <Badge tone="success">{exactBadgeText}</Badge>}
            </div>
            <p className="m-0 text-xs text-[var(--q-text-secondary)]">
              {isShot
                ? 'Finite-shot empirical frequencies approach exact probabilities as O(1/√N_shots); exact amplitudes cannot be inferred from counts alone.'
                : 'Derived strictly from normalized complex amplitudes P(x) = |α_x|² without sampling variance.'}
            </p>
          </div>

          {isShot && (
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="viz-compare-select"
                className="flex items-center gap-1.5 font-mono text-[11px] text-[var(--q-text-tertiary)] uppercase"
              >
                <GitCompareArrows
                  aria-hidden="true"
                  className="h-3.5 w-3.5 text-[var(--q-sea-green)]"
                />
                Compare Exact Run
              </label>
              <select
                id="viz-compare-select"
                value={comparisonRun?.id ?? ''}
                onChange={(e) => onSelectComparisonRunId(e.target.value || null)}
                className="h-[var(--q-control-h-compact)] max-w-[260px] rounded-[var(--q-radius-small)] border border-[var(--q-border-strong)] bg-[var(--q-surface-base)] px-2.5 font-mono text-xs text-[var(--q-text-primary)]"
              >
                <option value="">None (observed only)</option>
                {availableComparisonRuns.map((cand) => (
                  <option key={cand.id} value={cand.id}>
                    {cand.circuit_snapshot?.name ?? cand.execution_mode} ·{' '}
                    {cand.circuit_fingerprint.slice(0, 8)}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {isShot && !comparisonRun && (
          <Alert tone="info" title="Exact distribution unavailable for this shot-based run alone">
            A shot-based run records only sampled classical bitstrings. To compare observed
            frequencies against exact |α|² probabilities, select a compatible{' '}
            <strong>Statevector</strong> run from the same circuit fingerprint above (or open a
            guided demonstration). Quriosity never fabricates exact distributions from shot counts.
          </Alert>
        )}

        {isShot && comparisonRun && compatibility && !compatibility.compatible && (
          <Alert tone="warning" title="Runs cannot be overlaid directly">
            <ul className="m-0 list-disc space-y-1 pl-4 text-xs">
              {compatibility.reasons.map((reason, idx) => (
                <li key={idx}>{reason}</li>
              ))}
            </ul>
          </Alert>
        )}

        {/* Comparison Chart + Delta Table */}
        {comparisonRows && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-[var(--q-text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[var(--q-sea-green)]" />
                Exact |α|²
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[var(--q-coral)]" />
                Observed ({res.completed_shots} shots)
              </span>
            </div>

            <div className="space-y-2">
              {comparisonRows.slice(0, 32).map((row) => (
                <button
                  key={row.basisState}
                  type="button"
                  onClick={() => onSelectBasis?.(row.basisState)}
                  className="block w-full cursor-pointer rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] px-3 py-2 text-left transition-colors hover:border-[var(--q-coral)]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                    <span className="font-semibold text-[var(--q-text-primary)]">
                      |{row.basisState}⟩
                    </span>
                    <span className="text-[var(--q-text-secondary)]">
                      Exact {(row.exactProbability * 100).toFixed(2)}% · Observed{' '}
                      {row.observedProbability !== null
                        ? `${(row.observedProbability * 100).toFixed(2)}%`
                        : '0.00%'}{' '}
                      (Δ{' '}
                      {row.deltaProbability !== null
                        ? `${row.deltaProbability >= 0 ? '+' : ''}${(row.deltaProbability * 100).toFixed(2)}%`
                        : '0.00%'}
                      )
                    </span>
                  </div>
                  <div className="mt-1.5 space-y-1">
                    <div className="h-2 overflow-hidden rounded-full bg-[#091B22]">
                      <div
                        className="h-full rounded-full bg-[var(--q-sea-green)]"
                        style={{
                          width: `${Math.max(row.exactProbability > 0 ? 1.5 : 0, row.exactProbability * 100)}%`,
                        }}
                      />
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-[#091B22]">
                      <div
                        className="h-full rounded-full bg-[var(--q-coral)]"
                        style={{
                          width: `${Math.max((row.observedProbability ?? 0) > 0 ? 1.5 : 0, (row.observedProbability ?? 0) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Single-source Exact Probability Bars */}
        {exactRowsTop && (
          <div className="space-y-2">
            {exactAmps && exactAmps.length > exactRowsTop.length && (
              <p className="m-0 font-mono text-[11px] text-[var(--q-text-tertiary)]">
                Showing {exactRowsTop.length} non-zero computational basis states out of{' '}
                {exactAmps.length} total states. Use the Statevector Explorer tab to page or search
                all basis states.
              </p>
            )}
            {exactRowsTop.map((amp) => (
              <button
                key={amp.basisState}
                type="button"
                onClick={() => onSelectBasis?.(amp.basisState)}
                className="grid w-full cursor-pointer grid-cols-[minmax(4.5rem,auto)_1fr_auto] items-center gap-3 rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] px-3 py-2 text-left font-mono text-xs transition-colors hover:border-[var(--q-sea-green)]"
              >
                <span className="font-semibold text-[var(--q-text-primary)]">
                  |{amp.basisState}⟩
                </span>
                <div className="h-2.5 overflow-hidden rounded-full bg-[#091B22]">
                  <div
                    className="h-full rounded-full bg-[var(--q-sea-green)]"
                    style={{
                      width: `${Math.max(amp.probability > 0 ? 1.5 : 0, amp.probability * 100)}%`,
                    }}
                  />
                </div>
                <span className="text-right text-[var(--q-sea-green)]">
                  {(amp.probability * 100).toFixed(2)}%
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Single-source Observed Probability Bars */}
        {shotOnlyBins && (
          <div className="space-y-2">
            {shotOnlyBins.map((bin) => (
              <button
                key={bin.bitstring}
                type="button"
                onClick={() => onSelectBasis?.(bin.bitstring)}
                className="grid w-full cursor-pointer grid-cols-[minmax(4.5rem,auto)_1fr_auto] items-center gap-3 rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] px-3 py-2 text-left font-mono text-xs transition-colors hover:border-[var(--q-coral)]"
              >
                <span className="font-semibold text-[var(--q-text-primary)]">
                  |{bin.bitstring}⟩
                </span>
                <div className="h-2.5 overflow-hidden rounded-full bg-[#091B22]">
                  <div
                    className="h-full rounded-full bg-[var(--q-coral)]"
                    style={{
                      width: `${Math.max(bin.observedProbability > 0 ? 1.5 : 0, bin.observedProbability * 100)}%`,
                    }}
                  />
                </div>
                <span className="text-right text-[var(--q-coral)]">
                  {(bin.observedProbability * 100).toFixed(2)}% ({bin.count})
                </span>
              </button>
            ))}
          </div>
        )}
      </Surface>
    </div>
  );
}
