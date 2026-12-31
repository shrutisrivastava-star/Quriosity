import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Compass,
  Eye,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Alert, Badge, Button, Surface } from '../../../components/ui';
import {
  formatComplexNumber,
  type PureBlochStateMetrics,
  type ReducedQubitMetrics,
} from '../quantumMath';
import { BlochSphereSvgFallback } from './BlochSphereSvgFallback';

const LazyBlochSphere3DCanvas = lazy(() => import('./BlochSphere3DCanvas'));

function detectWebGLSupport(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

interface BlochSphereViewProps {
  numQubits: number;
  pureBloch: PureBlochStateMetrics | null;
  beforeBloch?: PureBlochStateMetrics | null;
  reducedQubits: readonly ReducedQubitMetrics[];
  unavailableReason: string | null;
  onSwitchToProbabilities?: () => void;
  onSwitchToStatevector?: () => void;
}

export function BlochSphereView({
  numQubits,
  pureBloch,
  beforeBloch = null,
  reducedQubits,
  unavailableReason,
  onSwitchToProbabilities,
  onSwitchToStatevector,
}: BlochSphereViewProps) {
  const [webglAvailable, setWebglAvailable] = useState<boolean>(() => detectWebGLSupport());
  const [prefer2DFallback, setPrefer2DFallback] = useState<boolean>(false);
  const [showGuides, setShowGuides] = useState<boolean>(true);
  const [resetTrigger, setResetTrigger] = useState<number>(0);
  const [zoomTrigger, setZoomTrigger] = useState<{ delta: number; seq: number } | null>(null);
  const [rotTrigger, setRotTrigger] = useState<{
    dAzimuth: number;
    dPolar: number;
    seq: number;
  } | null>(null);
  const [svgYaw, setSvgYaw] = useState(0);
  const [svgPitch, setSvgPitch] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      setReducedMotion(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }
  }, []);

  const handleWebGLUnavailable = useCallback(() => {
    setWebglAvailable(false);
  }, []);

  if (numQubits > 1 || !pureBloch) {
    return (
      <div className="space-y-4">
        <Alert tone="warning" title="Single-Qubit Pure Bloch Sphere Unavailable">
          <div className="space-y-2">
            <p className="m-0">
              {unavailableReason ??
                (numQubits > 1
                  ? `A Bloch-sphere point represents only a single-qubit pure state. This ${numQubits}-qubit system cannot be plotted truthfully as a single pure Bloch vector without hiding multi-qubit correlations or entanglement.`
                  : 'Single-qubit pure Bloch visualization requires exact normalized statevector amplitudes (α|0⟩ + β|1⟩). Finite-shot counts alone cannot determine relative phase φ.')}
            </p>
            <div className="flex flex-wrap gap-2">
              {onSwitchToProbabilities && (
                <Button variant="secondary" size="compact" onClick={onSwitchToProbabilities}>
                  Open Probability Distribution
                </Button>
              )}
              {onSwitchToStatevector && (
                <Button variant="secondary" size="compact" onClick={onSwitchToStatevector}>
                  Open Statevector Explorer
                </Button>
              )}
            </div>
          </div>
        </Alert>

        {reducedQubits.length > 0 && (
          <Surface tone="raised" padded="standard" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="m-0 font-display text-[length:var(--q-text-h4)] font-medium text-[var(--q-text-primary)]">
                  Reduced Single-Qubit Subsystem Diagnostics (ρ_k = Tr_&#123;≠k&#125;(|ψ⟩⟨ψ|))
                </h3>
                <p className="m-0 mt-0.5 text-xs text-[var(--q-text-secondary)]">
                  Computed via partial trace. Mixed subsystems (purity Tr(ρ_k²) &lt; 1, vector
                  radius ‖r_k‖ &lt; 1) prove entanglement with other qubits and sit strictly
                  inside—never on—the Bloch sphere surface.
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {reducedQubits.map((qInfo) => (
                <div
                  key={qInfo.qubit}
                  className="space-y-2 rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] p-3 font-mono text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--q-text-primary)]">
                      q[{qInfo.qubit}] Subsystem
                    </span>
                    <Badge tone={qInfo.isApproximatelyPure ? 'success' : 'warning'}>
                      {qInfo.isMaximallyMixed
                        ? 'Maximally Mixed (Entangled)'
                        : qInfo.isApproximatelyPure
                          ? 'Separable / Pure'
                          : 'Partially Mixed'}
                    </Badge>
                  </div>
                  <div className="space-y-0.5 text-[11px] text-[var(--q-text-secondary)]">
                    <div>
                      Bloch vector r: ({qInfo.blochVector.x.toFixed(3)},{' '}
                      {qInfo.blochVector.y.toFixed(3)}, {qInfo.blochVector.z.toFixed(3)})
                    </div>
                    <div>
                      ‖r‖ = {qInfo.blochRadius.toFixed(4)} · Purity Tr(ρ²) ={' '}
                      {qInfo.purity.toFixed(4)}
                    </div>
                    <div>
                      Marginal P(0) = {(qInfo.p0 * 100).toFixed(1)}% · P(1) ={' '}
                      {(qInfo.p1 * 100).toFixed(1)}%
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Surface>
        )}
      </div>
    );
  }

  const use2DFallback = !webglAvailable || prefer2DFallback;

  const rotateCamera = (dAzimuth: number, dPolar: number) => {
    if (use2DFallback) {
      setSvgYaw((y) => y + dAzimuth);
      setSvgPitch((p) => Math.max(-0.9, Math.min(0.9, p + dPolar)));
    } else {
      setRotTrigger((prev) => ({ dAzimuth, dPolar, seq: (prev?.seq ?? 0) + 1 }));
    }
  };

  const resetCamera = () => {
    setSvgYaw(0);
    setSvgPitch(0);
    setResetTrigger((n) => n + 1);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
      <Surface tone="raised" padded="standard" className="min-w-0 space-y-3 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="m-0 font-display text-[length:var(--q-text-h3)] font-medium text-[var(--q-text-primary)]">
              Interactive Single-Qubit Bloch Sphere
            </h2>
            <Badge tone="success">Pure state · ‖r‖ = {pureBloch.radius.toFixed(4)}</Badge>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant={showGuides ? 'primary' : 'secondary'}
              size="compact"
              onClick={() => setShowGuides((g) => !g)}
            >
              Guides
            </Button>
            {webglAvailable && (
              <Button
                variant="secondary"
                size="compact"
                leadingIcon={<Eye aria-hidden="true" className="h-3.5 w-3.5" />}
                onClick={() => setPrefer2DFallback((v) => !v)}
              >
                {prefer2DFallback ? 'Use 3D WebGL' : '2D Fallback'}
              </Button>
            )}
          </div>
        </div>

        {/* Keyboard-accessible spherical controls & canvas region */}
        <div
          tabIndex={0}
          role="application"
          aria-label="Bloch sphere camera controls. Use arrow keys to rotate, plus or minus to zoom, 0 to reset camera."
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              rotateCamera(-0.22, 0);
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              rotateCamera(0.22, 0);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              rotateCamera(0, -0.18);
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              rotateCamera(0, 0.18);
            } else if (e.key === '+' || e.key === '=') {
              e.preventDefault();
              setZoomTrigger((prev) => ({ delta: -0.35, seq: (prev?.seq ?? 0) + 1 }));
            } else if (e.key === '-') {
              e.preventDefault();
              setZoomTrigger((prev) => ({ delta: 0.35, seq: (prev?.seq ?? 0) + 1 }));
            } else if (e.key === '0') {
              e.preventDefault();
              resetCamera();
            }
          }}
          className="rounded-[var(--q-radius-small)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--q-coral)]"
        >
          {use2DFallback ? (
            <BlochSphereSvgFallback
              vector={{ x: pureBloch.x, y: pureBloch.y, z: pureBloch.z }}
              beforeVector={
                beforeBloch ? { x: beforeBloch.x, y: beforeBloch.y, z: beforeBloch.z } : null
              }
              showGuides={showGuides}
              yawOffset={svgYaw}
              pitchOffset={svgPitch}
              reason={
                !webglAvailable
                  ? 'WebGL context unavailable in this environment — rendering exact accessible 2D SVG projection.'
                  : undefined
              }
            />
          ) : (
            <Suspense
              fallback={
                <BlochSphereSvgFallback
                  vector={{ x: pureBloch.x, y: pureBloch.y, z: pureBloch.z }}
                  beforeVector={
                    beforeBloch ? { x: beforeBloch.x, y: beforeBloch.y, z: beforeBloch.z } : null
                  }
                  showGuides={showGuides}
                  reason="Loading interactive 3D Three.js Bloch scene…"
                />
              }
            >
              <LazyBlochSphere3DCanvas
                vector={{ x: pureBloch.x, y: pureBloch.y, z: pureBloch.z }}
                beforeVector={
                  beforeBloch ? { x: beforeBloch.x, y: beforeBloch.y, z: beforeBloch.z } : null
                }
                showGuides={showGuides}
                resetTrigger={resetTrigger}
                zoomStepTrigger={zoomTrigger}
                keyboardRotateTrigger={rotTrigger}
                onWebGLUnavailable={handleWebGLUnavailable}
              />
            </Suspense>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            <Button
              variant="secondary"
              size="compact"
              aria-label="Rotate camera left"
              onClick={() => rotateCamera(-0.25, 0)}
            >
              <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="secondary"
              size="compact"
              aria-label="Rotate camera right"
              onClick={() => rotateCamera(0.25, 0)}
            >
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="secondary"
              size="compact"
              aria-label="Tilt camera up"
              onClick={() => rotateCamera(0, -0.2)}
            >
              <ArrowUp aria-hidden="true" className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="secondary"
              size="compact"
              aria-label="Tilt camera down"
              onClick={() => rotateCamera(0, 0.2)}
            >
              <ArrowDown aria-hidden="true" className="h-3.5 w-3.5" />
            </Button>
            {!use2DFallback && (
              <>
                <Button
                  variant="secondary"
                  size="compact"
                  aria-label="Zoom in"
                  onClick={() =>
                    setZoomTrigger((prev) => ({ delta: -0.35, seq: (prev?.seq ?? 0) + 1 }))
                  }
                >
                  <ZoomIn aria-hidden="true" className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="secondary"
                  size="compact"
                  aria-label="Zoom out"
                  onClick={() =>
                    setZoomTrigger((prev) => ({ delta: 0.35, seq: (prev?.seq ?? 0) + 1 }))
                  }
                >
                  <ZoomOut aria-hidden="true" className="h-3.5 w-3.5" />
                </Button>
              </>
            )}
          </div>

          <Button
            variant="ghost"
            size="compact"
            leadingIcon={<RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />}
            onClick={resetCamera}
          >
            Reset camera
          </Button>
        </div>

        {reducedMotion && (
          <p className="m-0 font-mono text-[11px] text-[var(--q-text-tertiary)]">
            Reduced-motion preference detected: camera updates remain manual without continuous
            motion loops.
          </p>
        )}
      </Surface>

      {/* Numerical Coordinate & Phase Inspector */}
      <Surface tone="raised" padded="standard" className="min-w-0 space-y-3 lg:col-span-5">
        <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.06em] text-[var(--q-sea-green)] uppercase">
          <Compass aria-hidden="true" className="h-3.5 w-3.5" />
          <span>Bloch Coordinate Inspector</span>
        </div>

        <dl className="m-0 grid grid-cols-1 gap-2 font-mono text-xs sm:grid-cols-3">
          <div className="rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] p-2.5">
            <dt className="text-[10px] text-[var(--q-coral)] uppercase">X = 2Re(α*β)</dt>
            <dd className="m-0 mt-1 text-sm font-semibold text-[var(--q-text-primary)]">
              {pureBloch.x.toFixed(4)}
            </dd>
          </div>
          <div className="rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] p-2.5">
            <dt className="text-[10px] text-[var(--q-amber)] uppercase">Y = 2Im(α*β)</dt>
            <dd className="m-0 mt-1 text-sm font-semibold text-[var(--q-text-primary)]">
              {pureBloch.y.toFixed(4)}
            </dd>
          </div>
          <div className="rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] p-2.5">
            <dt className="text-[10px] text-[var(--q-sea-green)] uppercase">Z = |α|²−|β|²</dt>
            <dd className="m-0 mt-1 text-sm font-semibold text-[var(--q-text-primary)]">
              {pureBloch.z.toFixed(4)}
            </dd>
          </div>
        </dl>

        <div className="space-y-1.5 rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] p-3 font-mono text-xs">
          <div className="flex justify-between gap-2">
            <span className="text-[var(--q-text-tertiary)]">Polar angle θ</span>
            <span className="text-[var(--q-text-primary)]">
              {pureBloch.thetaRadians.toFixed(4)} rad (
              {((pureBloch.thetaRadians * 180) / Math.PI).toFixed(1)}°)
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[var(--q-text-tertiary)]">Azimuthal phase φ</span>
            <span className="text-[var(--q-amber)]">
              {pureBloch.phiRadians === null
                ? '— (undefined at pole)'
                : `${pureBloch.phiRadians.toFixed(4)} rad (${((pureBloch.phiRadians * 180) / Math.PI).toFixed(1)}°)`}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[var(--q-text-tertiary)]">α (|0⟩ coeff)</span>
            <span className="text-[var(--q-text-secondary)]">
              {formatComplexNumber(pureBloch.alpha.real, pureBloch.alpha.imag)}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[var(--q-text-tertiary)]">β (|1⟩ coeff)</span>
            <span className="text-[var(--q-text-secondary)]">
              {formatComplexNumber(pureBloch.beta.real, pureBloch.beta.imag)}
            </span>
          </div>
          <div className="flex justify-between gap-2 border-t border-[var(--q-border-subtle)] pt-1.5">
            <span className="text-[var(--q-text-tertiary)]">P(0) / P(1)</span>
            <span className="text-[var(--q-sea-green)]">
              {(pureBloch.p0 * 100).toFixed(2)}% / {(pureBloch.p1 * 100).toFixed(2)}%
            </span>
          </div>
        </div>

        {beforeBloch && (
          <div className="flex items-start gap-2 rounded-[var(--q-radius-small)] border border-[var(--q-status-warning-border)] bg-[var(--q-status-warning-bg)] p-2.5 font-mono text-[11px] text-[var(--q-text-secondary)]">
            <AlertTriangle
              aria-hidden="true"
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--q-amber)]"
            />
            <span>
              Gold dashed vector marks previous state ({beforeBloch.x.toFixed(2)},{' '}
              {beforeBloch.y.toFixed(2)}, {beforeBloch.z.toFixed(2)}); coral solid vector marks
              current state.
            </span>
          </div>
        )}
      </Surface>
    </div>
  );
}
