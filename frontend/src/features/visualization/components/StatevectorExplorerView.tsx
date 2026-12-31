import { RotateCcw, Search, Sigma } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Alert, Badge, Button, Input, Surface } from '../../../components/ui';
import type { ComplexAmplitudeItem } from '../../../lib/api/simulation';
import {
  analyzeStatevectorList,
  formatComplexNumber,
  validateStatevectorNormalization,
  type AnalyzedAmplitude,
} from '../quantumMath';

interface StatevectorExplorerViewProps {
  amplitudes: readonly ComplexAmplitudeItem[] | null;
  basisOrder: string | null;
  isPreMeasurement?: boolean;
  selectedBasis?: string | null;
  onSelectAmplitude?: (amp: AnalyzedAmplitude) => void;
}

const PAGE_SIZE = 32;

export function StatevectorExplorerView({
  amplitudes,
  basisOrder,
  isPreMeasurement = false,
  selectedBasis,
  onSelectAmplitude,
}: StatevectorExplorerViewProps) {
  const [reprMode, setReprMode] = useState<'re_im' | 'mag_phase' | 'prob'>('re_im');
  const [angleUnit, setAngleUnit] = useState<'rad' | 'deg'>('rad');
  const [searchQuery, setSearchQuery] = useState('');
  const [hideNegligible, setHideNegligible] = useState(false);
  const [sortBy, setSortBy] = useState<'basis' | 'probability'>('basis');
  const [page, setPage] = useState(0);

  const analyzed = useMemo(() => {
    if (!amplitudes) return [];
    return analyzeStatevectorList(amplitudes);
  }, [amplitudes]);

  const normalization = useMemo(
    () => (amplitudes ? validateStatevectorNormalization(amplitudes) : null),
    [amplitudes],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().replace(/^\|/, '').replace(/⟩$/, '');
    let list = analyzed;
    if (hideNegligible) {
      list = list.filter((a) => a.probability > 1e-6);
    }
    if (q) {
      list = list.filter((a) => a.basisState.includes(q));
    }
    if (sortBy === 'probability') {
      list = [...list].sort((a, b) => b.probability - a.probability || a.index - b.index);
    }
    return list;
  }, [analyzed, hideNegligible, searchQuery, sortBy]);

  if (!amplitudes || amplitudes.length === 0) {
    return (
      <Surface tone="raised" padded="standard" className="space-y-2">
        <div className="flex items-center gap-2 font-mono text-xs text-[var(--q-text-tertiary)] uppercase">
          <Sigma aria-hidden="true" className="h-4 w-4 text-[var(--q-sea-green)]" />
          <span>Statevector Amplitudes Unavailable</span>
        </div>
        <p className="m-0 text-sm text-[var(--q-text-secondary)]">
          Complex amplitudes require a <strong>Statevector</strong> execution (or unitary guided
          demonstration). Shot-based runs record classical counts only.
        </p>
      </Surface>
    );
  }

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const isFiltered = hideNegligible || searchQuery.trim().length > 0;

  return (
    <div className="space-y-4">
      {normalization && !normalization.valid && (
        <Alert tone="danger" title="Invalid statevector normalization">
          {normalization.reason} Quriosity refuses to silently renormalize invalid simulator data.
        </Alert>
      )}

      <Surface tone="raised" padded="standard" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="m-0 font-display text-[length:var(--q-text-h3)] font-medium text-[var(--q-text-primary)]">
                Statevector &amp; Complex Amplitude Explorer
              </h2>
              {isPreMeasurement && <Badge tone="info">Pre-measurement</Badge>}
              {normalization && (
                <Badge tone={normalization.valid ? 'success' : 'danger'}>
                  Σ|α|² ={' '}
                  {Number.isFinite(normalization.normSquared)
                    ? normalization.normSquared.toFixed(6)
                    : 'NaN'}
                </Badge>
              )}
              <Badge tone="neutral">{analyzed.length} basis states</Badge>
            </div>
            <p className="m-0 font-mono text-[11px] text-[var(--q-text-tertiary)]">
              {basisOrder ?? 'Qiskit little-endian basis ordering q_{n-1}...q_0 (q0 is rightmost)'}{' '}
              · Global phase equivalence: |ψ⟩ and e^(iγ)|ψ⟩ represent identical physical states.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant={reprMode === 're_im' ? 'primary' : 'secondary'}
              size="compact"
              onClick={() => setReprMode('re_im')}
            >
              Re + Im
            </Button>
            <Button
              variant={reprMode === 'mag_phase' ? 'primary' : 'secondary'}
              size="compact"
              onClick={() => setReprMode('mag_phase')}
            >
              |α| &amp; Phase
            </Button>
            <Button
              variant={reprMode === 'prob' ? 'primary' : 'secondary'}
              size="compact"
              onClick={() => setReprMode('prob')}
            >
              Probabilities
            </Button>
            {reprMode === 'mag_phase' && (
              <Button
                variant="secondary"
                size="compact"
                onClick={() => setAngleUnit((u) => (u === 'rad' ? 'deg' : 'rad'))}
              >
                {angleUnit === 'rad' ? 'rad' : 'deg'}
              </Button>
            )}
          </div>
        </div>

        {/* Filter, search, sort, and reset toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-48">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--q-text-tertiary)]"
              />
              <Input
                aria-label="Filter by basis state"
                placeholder="Filter basis (e.g. 11)"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(0);
                }}
                className="pl-8 font-mono text-xs"
              />
            </div>

            <Button
              variant={hideNegligible ? 'primary' : 'secondary'}
              size="compact"
              onClick={() => {
                setHideNegligible((v) => !v);
                setPage(0);
              }}
            >
              {hideNegligible ? 'Non-zero only' : 'Hide negligible'}
            </Button>

            <Button
              variant={sortBy === 'probability' ? 'primary' : 'secondary'}
              size="compact"
              onClick={() => {
                setSortBy((s) => (s === 'basis' ? 'probability' : 'basis'));
                setPage(0);
              }}
            >
              {sortBy === 'probability' ? 'Sorted: Probability' : 'Sorted: Basis'}
            </Button>

            {isFiltered && (
              <Button
                variant="ghost"
                size="compact"
                leadingIcon={<RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />}
                onClick={() => {
                  setSearchQuery('');
                  setHideNegligible(false);
                  setSortBy('basis');
                  setPage(0);
                }}
              >
                Reset filters
              </Button>
            )}
          </div>

          <span className="font-mono text-[11px] text-[var(--q-text-tertiary)]">
            Showing {filtered.length} of {analyzed.length} states
          </span>
        </div>

        {/* Accessible paginated numerical table (safe for 4,096 12-qubit basis states) */}
        <div className="overflow-x-auto rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[#030D11]">
          <table className="w-full border-collapse font-mono text-xs">
            <thead>
              <tr className="border-b border-[var(--q-border-subtle)] text-left text-[11px] text-[var(--q-text-tertiary)]">
                <th className="px-3 py-2">Basis</th>
                {reprMode === 're_im' && (
                  <>
                    <th className="px-3 py-2">Complex α (a + bi)</th>
                    <th className="px-3 py-2">Real (a)</th>
                    <th className="px-3 py-2">Imag (b)</th>
                  </>
                )}
                {reprMode === 'mag_phase' && (
                  <>
                    <th className="px-3 py-2">Magnitude |α|</th>
                    <th className="px-3 py-2">Phase ({angleUnit})</th>
                  </>
                )}
                <th className="px-3 py-2 text-right">Exact |α|²</th>
                <th className="px-3 py-2 text-right">Weight Bar</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-[var(--q-text-tertiary)]">
                    No computational basis states match the active filter.
                  </td>
                </tr>
              ) : (
                pageRows.map((amp) => {
                  const isSelected = selectedBasis === amp.basisState;
                  const phaseText =
                    amp.phaseRadians === null
                      ? '— (undefined)'
                      : angleUnit === 'rad'
                        ? `${amp.phaseRadians.toFixed(4)} rad`
                        : `${(amp.phaseDegrees ?? 0).toFixed(2)}°`;
                  return (
                    <tr
                      key={amp.basisState}
                      tabIndex={0}
                      onClick={() => onSelectAmplitude?.(amp)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectAmplitude?.(amp);
                        }
                      }}
                      className={`cursor-pointer border-b border-[var(--q-border-subtle)]/40 last:border-b-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--q-coral)] ${
                        isSelected ? 'bg-[#10303B]' : 'hover:bg-[#0A1F27]'
                      }`}
                    >
                      <td className="px-3 py-1.5 font-semibold text-[var(--q-text-primary)]">
                        |{amp.basisState}⟩
                      </td>
                      {reprMode === 're_im' && (
                        <>
                          <td className="px-3 py-1.5 text-[var(--q-text-secondary)]">
                            {formatComplexNumber(amp.real, amp.imag)}
                          </td>
                          <td
                            className={`px-3 py-1.5 ${
                              amp.real < -1e-9
                                ? 'text-[var(--q-coral)]'
                                : 'text-[var(--q-sea-green)]'
                            }`}
                          >
                            {amp.real.toFixed(6)}
                          </td>
                          <td className="px-3 py-1.5 text-[var(--q-amber)]">
                            {amp.imag.toFixed(6)}
                          </td>
                        </>
                      )}
                      {reprMode === 'mag_phase' && (
                        <>
                          <td className="px-3 py-1.5 text-[var(--q-text-secondary)]">
                            {amp.magnitude.toFixed(6)}
                          </td>
                          <td className="px-3 py-1.5 text-[var(--q-amber)]">{phaseText}</td>
                        </>
                      )}
                      <td className="px-3 py-1.5 text-right text-[var(--q-sea-green)]">
                        {(amp.probability * 100).toFixed(4)}%
                      </td>
                      <td className="w-28 px-3 py-1.5">
                        <div className="h-2 overflow-hidden rounded-full bg-[#091B22]">
                          <div
                            className="h-full rounded-full bg-[var(--q-sea-green)]"
                            style={{
                              width: `${Math.max(amp.probability > 1e-6 ? 2 : 0, amp.probability * 100)}%`,
                            }}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
            <span className="text-[var(--q-text-tertiary)]">
              Page {safePage + 1} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="compact"
                disabled={safePage === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
              >
                Previous page
              </Button>
              <Button
                variant="secondary"
                size="compact"
                disabled={safePage >= totalPages - 1}
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              >
                Next page
              </Button>
            </div>
          </div>
        )}
      </Surface>
    </div>
  );
}
