import { ShieldCheck } from 'lucide-react';
import { Surface, TechnicalLabel } from '../../components/ui';

export interface QuantumObservatoryPanelProps {
  mode: 'login' | 'register';
}

export function QuantumObservatoryPanel({ mode }: QuantumObservatoryPanelProps) {
  const isRegister = mode === 'register';

  return (
    <Surface
      tone="raised"
      padded="standard"
      className="relative flex flex-col justify-between gap-6 overflow-hidden sm:p-7"
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <TechnicalLabel muted>Quantum Observatory · Session Layer</TechnicalLabel>
          <ShieldCheck aria-hidden="true" className="h-4 w-4 text-[var(--q-sea-green)]" />
        </div>
        <h2 className="font-display text-[length:var(--q-text-h3)] font-medium text-[var(--q-text-primary)]">
          {isRegister ? 'Prepared for personal experiments' : 'Continuous session across tabs'}
        </h2>
        <p className="text-[length:var(--q-text-body-sm)] leading-relaxed text-[var(--q-text-secondary)]">
          {isRegister
            ? 'Your account unlocks My Workspace for saved circuits, code experiments, and lesson completion records as each lab module opens.'
            : 'Public lessons, visual previews, and the interactive Bloch demonstration remain open without signing in. Sign in to enter My Workspace.'}
        </p>
      </div>

      {/* Original interferometric SVG diagram using semantic Quriosity palette tokens */}
      <div
        aria-hidden="true"
        className="rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-bg-page)] p-4"
      >
        <svg
          viewBox="0 0 320 176"
          className="h-auto w-full"
          role="presentation"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="q-phase-arc" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="var(--q-sea-green)" stopOpacity="0.25" />
              <stop offset="55%" stopColor="var(--q-coral)" stopOpacity="0.85" />
              <stop offset="100%" stopColor="var(--q-sea-green)" stopOpacity="0.4" />
            </linearGradient>
          </defs>

          {/* Subtle instrument coordinate lines */}
          <line x1="24" y1="88" x2="296" y2="88" stroke="var(--q-border-subtle)" strokeWidth="1" />
          <line
            x1="160"
            y1="16"
            x2="160"
            y2="160"
            stroke="var(--q-border-subtle)"
            strokeWidth="1"
            strokeDasharray="3 4"
          />

          {/* Equatorial ellipses and outer phase circle */}
          <circle
            cx="160"
            cy="88"
            r="60"
            fill="none"
            stroke="var(--q-sea-green)"
            strokeOpacity="0.45"
            strokeWidth="1.25"
          />
          <ellipse
            cx="160"
            cy="88"
            rx="60"
            ry="20"
            fill="none"
            stroke="var(--q-sea-green)"
            strokeOpacity="0.3"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          <path
            d="M 100 88 A 60 60 0 0 1 206 49"
            fill="none"
            stroke="url(#q-phase-arc)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* State vector from origin to surface node */}
          <line
            x1="160"
            y1="88"
            x2="206"
            y2="49"
            stroke="var(--q-coral)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="160" cy="88" r="3.5" fill="var(--q-cream)" />
          <circle cx="206" cy="49" r="5" fill="var(--q-coral)" />
          <circle
            cx="206"
            cy="49"
            r="10"
            fill="none"
            stroke="var(--q-coral)"
            strokeOpacity="0.38"
            strokeWidth="1"
          />

          {/* Ket labels */}
          <text
            x="166"
            y="24"
            fill="var(--q-text-secondary)"
            fontFamily="var(--q-font-mono)"
            fontSize="11"
          >
            |0⟩
          </text>
          <text
            x="166"
            y="162"
            fill="var(--q-text-tertiary)"
            fontFamily="var(--q-font-mono)"
            fontSize="11"
          >
            |1⟩
          </text>
          <text x="216" y="48" fill="var(--q-coral)" fontFamily="var(--q-font-mono)" fontSize="11">
            |ψ⟩
          </text>
          <text
            x="28"
            y="80"
            fill="var(--q-text-tertiary)"
            fontFamily="var(--q-font-mono)"
            fontSize="10"
          >
            θ, φ phase
          </text>
        </svg>
      </div>

      <dl className="m-0 grid grid-cols-2 gap-3 border-t border-[var(--q-border-subtle)] pt-4 font-mono text-[11px]">
        <div>
          <dt className="text-[var(--q-text-tertiary)] uppercase">Token storage</dt>
          <dd className="m-0 mt-0.5 text-[var(--q-text-primary)]">Memory + HttpOnly cookie</dd>
        </div>
        <div>
          <dt className="text-[var(--q-text-tertiary)] uppercase">Tab coordination</dt>
          <dd className="m-0 mt-0.5 text-[var(--q-text-primary)]">Web Locks single-flight</dd>
        </div>
      </dl>
    </Surface>
  );
}
