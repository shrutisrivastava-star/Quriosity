import { BarChart3, Info, Table2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Alert, Badge, Button, Surface } from '../../../components/ui';
import type { MeasurementMappingEntry } from '../../../lib/api/simulation';
import { buildShotHistogramBins } from '../quantumMath';

interface MeasurementHistogramViewProps {
  counts: Readonly<Record<string, number>> | null;
  completedShots: number | null;
  requestedShots: number | null;
  numClbits: number;
  classicalBitOrder: string | null;
  measurementMapping: readonly MeasurementMappingEntry[];
  isSyntheticSample?: boolean;
  syntheticNote?: string;
  selectedBasis?: string | null;
  onSelectBasis?: (bitstring: string) => void;
}

export function MeasurementHistogramView({
  counts,
  completedShots,
  requestedShots,
  numClbits,
  classicalBitOrder,
  measurementMapping,
  isSyntheticSample = false,
  syntheticNote,
  selectedBasis,
  onSelectBasis,
}: MeasurementHistogramViewProps) {
  const [unit, setUnit] = useState<'count' | 'percent'>('count');
  const [sortBy, setSortBy] = useState<'basis' | 'frequency'>('basis');
  const [includeZeroCounts, setIncludeZeroCounts] = useState(numClbits > 0 && numClbits <= 3);
  const [showTable, setShowTable] = useState(false);
  const [hoveredBitstring, setHoveredBitstring] = useState<string | null>(null);

  const canExpandZeroCounts = numClbits >= 1 && numClbits <= 4;

  const bins = useMemo(() => {
    if (!counts || completedShots === null) return [];
    return buildShotHistogramBins(counts, completedShots, {
      numClbits,
      includeZeroCounts: canExpandZeroCounts && includeZeroCounts,
      sortBy,
    });
  }, [counts, completedShots, numClbits, canExpandZeroCounts, includeZeroCounts, sortBy]);

  if (!counts || completedShots === null) {
    return (
      <Surface tone="raised" padded="standard" className="space-y-2">
        <div className="flex items-center gap-2 font-mono text-xs text-[var(--q-text-tertiary)] uppercase">
          <BarChart3 aria-hidden="true" className="h-4 w-4 text-[var(--q-coral)]" />
          <span>Measurement Histogram Unavailable</span>
        </div>
        <p className="m-0 text-sm text-[var(--q-text-secondary)]">
          This run did not produce shot-based measurement counts. Choose a{' '}
          <strong>Shot-based</strong> simulation run (with explicit <code>MEASURE</code> gates) to
          inspect finite-shot histograms.
        </p>
      </Surface>
    );
  }

  const totalSum = bins.reduce((acc, item) => acc + item.count, 0);
  const maxChartBars = 32;
  const chartBins = bins.slice(0, maxChartBars);
  const isSparseTruncated = bins.length > maxChartBars;
  const omittedCountSum = isSparseTruncated
    ? bins.slice(maxChartBars).reduce((acc, item) => acc + item.count, 0)
    : 0;
  const maxProb = Math.max(0.01, ...chartBins.map((b) => b.observedProbability));
  const activeInspect =
    bins.find((b) => b.bitstring === (hoveredBitstring ?? selectedBasis)) ?? bins[0] ?? null;

  const svgWidth = Math.max(360, chartBins.length * 46 + 56);
  const svgHeight = 232;
  const plotLeft = 46;
  const plotTop = 18;
  const plotWidth = svgWidth - plotLeft - 18;
  const plotHeight = 166;
  const barStep = chartBins.length > 0 ? plotWidth / chartBins.length : plotWidth;
  const barWidth = Math.max(12, Math.min(34, barStep * 0.62));

  return (
    <div className="space-y-4">
      {isSyntheticSample && syntheticNote && (
        <Alert tone="warning" title="Illustrative finite-shot teaching sample (not live Aer)">
          {syntheticNote}
        </Alert>
      )}

      <Surface tone="raised" padded="standard" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="m-0 font-display text-[length:var(--q-text-h3)] font-medium text-[var(--q-text-primary)]">
                Shot-Based Measurement Histogram
              </h2>
              <Badge tone="info">{completedShots} completed shots</Badge>
              {requestedShots !== null && requestedShots !== completedShots && (
                <Badge tone="neutral">{requestedShots} requested</Badge>
              )}
              <Badge tone={totalSum === completedShots ? 'success' : 'warning'}>
                Σ counts = {totalSum}
              </Badge>
            </div>
            <p className="m-0 text-xs text-[var(--q-text-secondary)]">
              Finite-shot measurement counts reflect statistical sampling and are{' '}
              <strong>not</strong> exact theoretical probabilities.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant={unit === 'count' ? 'primary' : 'secondary'}
              size="compact"
              onClick={() => setUnit('count')}
            >
              Counts
            </Button>
            <Button
              variant={unit === 'percent' ? 'primary' : 'secondary'}
              size="compact"
              onClick={() => setUnit('percent')}
            >
              Percentages
            </Button>
            <Button
              variant={sortBy === 'basis' ? 'primary' : 'secondary'}
              size="compact"
              onClick={() => setSortBy('basis')}
            >
              Basis Order
            </Button>
            <Button
              variant={sortBy === 'frequency' ? 'primary' : 'secondary'}
              size="compact"
              onClick={() => setSortBy('frequency')}
            >
              Frequency
            </Button>
            {canExpandZeroCounts && (
              <Button
                variant={includeZeroCounts ? 'primary' : 'secondary'}
                size="compact"
                onClick={() => setIncludeZeroCounts((v) => !v)}
              >
                {includeZeroCounts ? 'Showing 0-counts' : 'Include 0-counts'}
              </Button>
            )}
            <Button
              variant={showTable ? 'primary' : 'secondary'}
              size="compact"
              leadingIcon={<Table2 aria-hidden="true" className="h-3.5 w-3.5" />}
              onClick={() => setShowTable((v) => !v)}
            >
              {showTable ? 'Hide Table' : 'Data Table'}
            </Button>
          </div>
        </div>

        {/* Live keyboard/hover readout bar */}
        {activeInspect && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] px-3 py-2 font-mono text-xs">
            <span className="text-[var(--q-text-primary)]">
              Outcome <strong>|{activeInspect.bitstring}⟩</strong>
            </span>
            <span className="text-[var(--q-coral)]">
              {activeInspect.count} / {completedShots} shots · observed{' '}
              {(activeInspect.observedProbability * 100).toFixed(2)}%
            </span>
          </div>
        )}

        {/* Contained horizontal scroll for wide bitstring charts while preventing page overflow */}
        <div className="overflow-x-auto rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[#030D11] p-3">
          <svg
            role="group"
            aria-label={`Measurement count histogram across ${chartBins.length} outcomes totaling ${completedShots} completed shots`}
            width={svgWidth}
            height={svgHeight}
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="block max-w-none font-mono"
          >
            {/* Horizontal reference gridlines */}
            {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
              const y = plotTop + plotHeight * (1 - frac);
              const val = frac * maxProb;
              const label =
                unit === 'count'
                  ? `${Math.round(val * completedShots)}`
                  : `${(val * 100).toFixed(0)}%`;
              return (
                <g key={frac}>
                  <line
                    x1={plotLeft}
                    y1={y}
                    x2={plotLeft + plotWidth}
                    y2={y}
                    stroke="#113440"
                    strokeDasharray={frac > 0 ? '3 3' : undefined}
                  />
                  <text x={plotLeft - 6} y={y + 4} textAnchor="end" fontSize="10" fill="#8FB3BE">
                    {label}
                  </text>
                </g>
              );
            })}

            {chartBins.map((bin, idx) => {
              const barH =
                maxProb > 0
                  ? Math.max(
                      bin.count > 0 ? 3 : 0,
                      (bin.observedProbability / maxProb) * plotHeight,
                    )
                  : 0;
              const cx = plotLeft + idx * barStep + barStep / 2;
              const x = cx - barWidth / 2;
              const y = plotTop + plotHeight - barH;
              const isSelected =
                selectedBasis === bin.bitstring || hoveredBitstring === bin.bitstring;
              return (
                <g
                  key={bin.bitstring}
                  tabIndex={0}
                  role="button"
                  aria-label={`Basis outcome ${bin.bitstring}: ${bin.count} of ${completedShots} shots (${(bin.observedProbability * 100).toFixed(1)}%)`}
                  className="cursor-pointer outline-none"
                  onMouseEnter={() => setHoveredBitstring(bin.bitstring)}
                  onMouseLeave={() => setHoveredBitstring(null)}
                  onFocus={() => setHoveredBitstring(bin.bitstring)}
                  onBlur={() => setHoveredBitstring(null)}
                  onClick={() => onSelectBasis?.(bin.bitstring)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectBasis?.(bin.bitstring);
                    }
                  }}
                >
                  <rect x={x} y={plotTop} width={barWidth} height={plotHeight} fill="transparent" />
                  <rect
                    x={x}
                    y={y}
                    width={barWidth}
                    height={barH}
                    rx={3}
                    fill={isSelected ? '#FF8F6B' : '#E56B4E'}
                    stroke={isSelected ? '#F5F0E1' : 'none'}
                    strokeWidth={isSelected ? 1.5 : 0}
                  />
                  <text
                    x={cx}
                    y={Math.max(12, y - 5)}
                    textAnchor="middle"
                    fontSize="10"
                    fill="#E2ECEF"
                  >
                    {unit === 'count'
                      ? bin.count
                      : `${(bin.observedProbability * 100).toFixed(1)}%`}
                  </text>
                  <text
                    x={cx}
                    y={plotTop + plotHeight + 16}
                    textAnchor="middle"
                    fontSize="11"
                    fill={isSelected ? '#F5F0E1' : '#8FB3BE'}
                  >
                    |{bin.bitstring}⟩
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {isSparseTruncated && (
          <Alert
            tone="info"
            title={`Sparse histogram: top ${maxChartBars} of ${bins.length} outcomes plotted`}
          >
            The remaining {bins.length - maxChartBars} rare outcomes account for{' '}
            <strong>{omittedCountSum}</strong> shots (
            {((omittedCountSum / completedShots) * 100).toFixed(2)}% of total probability mass).
            Enable <strong>Data Table</strong> to inspect all recorded bitstrings.
          </Alert>
        )}

        <div className="flex flex-wrap items-center gap-2 rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] px-3 py-2 font-mono text-[11px] text-[var(--q-text-secondary)]">
          <Info aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--q-sea-green)]" />
          <span>
            {classicalBitOrder ?? `c_${Math.max(0, numClbits - 1)}...c_0`}
            {measurementMapping.length > 0 &&
              ` · Mapping: ${measurementMapping.map((m) => `q[${m.qubit}]→c[${m.clbit}]`).join(', ')}`}
          </span>
        </div>

        {showTable && (
          <div className="max-h-72 overflow-auto rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[#030D11]">
            <table
              aria-label="Measurement histogram counts table"
              className="w-full border-collapse font-mono text-xs"
            >
              <thead>
                <tr className="border-b border-[var(--q-border-subtle)] text-left text-[11px] text-[var(--q-text-tertiary)]">
                  <th className="px-3 py-2">Classical Bitstring</th>
                  <th className="px-3 py-2 text-right">Shot Count</th>
                  <th className="px-3 py-2 text-right">Observed Probability</th>
                </tr>
              </thead>
              <tbody>
                {bins.map((b) => (
                  <tr
                    key={b.bitstring}
                    className="border-b border-[var(--q-border-subtle)]/40 last:border-b-0 hover:bg-[#0A1F27]"
                  >
                    <td className="px-3 py-1.5 font-semibold text-[var(--q-text-primary)]">
                      |{b.bitstring}⟩
                    </td>
                    <td className="px-3 py-1.5 text-right text-[var(--q-text-secondary)]">
                      {b.count}
                    </td>
                    <td className="px-3 py-1.5 text-right text-[var(--q-coral)]">
                      {(b.observedProbability * 100).toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Surface>
    </div>
  );
}
