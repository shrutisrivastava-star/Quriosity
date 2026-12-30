import { cn } from '../../../lib/cn';
import {
  GATE_REGISTRY,
  PALETTE_GROUP_ORDER,
  type GateAccent,
  type GateDefinition,
  type GateId,
} from '../circuitIr';

interface GatePaletteProps {
  activePlacementGate: GateId | null;
  onSelectGateForPlacement: (gate: GateId | null) => void;
  onDragGateStart: (gate: GateId) => void;
  onDragGateEnd: () => void;
  embedded?: boolean;
}

const ACCENT_RING: Record<GateAccent, string> = {
  coral: 'border-[rgba(250,128,91,0.45)] text-[var(--q-coral)]',
  'sea-green': 'border-[rgba(45,212,191,0.45)] text-[var(--q-sea-green)]',
  amber: 'border-[rgba(245,158,11,0.45)] text-[#FBBF24]',
  cream: 'border-[rgba(241,245,249,0.4)] text-[var(--q-text-primary)]',
};

function GateTile({
  gate,
  selected,
  onSelect,
  onDragStart,
  onDragEnd,
}: {
  gate: GateDefinition;
  selected: boolean;
  onSelect: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  const arityHint =
    gate.id === 'MEASURE' ? '1q → c' : gate.num_qubits > 1 ? `${gate.num_qubits}q` : '1q';
  const descId = `gate-tile-desc-${gate.id.toLowerCase()}`;

  return (
    <div className="relative">
      <button
        type="button"
        draggable
        aria-pressed={selected}
        aria-describedby={descId}
        title={`${gate.name} (${gate.id}): ${gate.description} Drag onto the canvas or click to select for placement.`}
        onClick={onSelect}
        onDragStart={(e) => {
          e.dataTransfer.setData('application/x-quriosity-gate', gate.id);
          e.dataTransfer.setData('text/plain', gate.id);
          e.dataTransfer.effectAllowed = 'copy';
          onDragStart();
        }}
        onDragEnd={onDragEnd}
        className={cn(
          'group flex w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--q-radius-small)] border px-2.5 py-2 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--q-coral)]',
          selected
            ? 'border-[var(--q-coral)] bg-[var(--q-surface-interactive)] ring-1 ring-[var(--q-coral)]'
            : 'border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] hover:border-[var(--q-border-strong)] hover:bg-[var(--q-surface-interactive)]/60',
        )}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className={cn(
              'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--q-radius-small)] border bg-[var(--q-surface-raised)] font-mono text-xs font-semibold',
              ACCENT_RING[gate.accent],
            )}
          >
            {gate.symbol}
          </span>
          <span className="min-w-0">
            <span className="block font-sans text-xs leading-snug font-medium text-[var(--q-text-primary)]">
              {gate.name}
            </span>
            <span className="block font-mono text-[11px] text-[var(--q-text-secondary)]">
              {arityHint}
            </span>
          </span>
        </span>
      </button>
      <span id={descId} className="sr-only">
        Gate ID {gate.id}. {gate.description} Drag onto canvas or click to select for placement.
      </span>
    </div>
  );
}

export function GatePalette({
  activePlacementGate,
  onSelectGateForPlacement,
  onDragGateStart,
  onDragGateEnd,
  embedded = false,
}: GatePaletteProps) {
  return (
    <aside
      aria-label="Quantum gate palette"
      className={cn(
        'flex flex-col gap-3',
        !embedded &&
          'rounded-[var(--q-radius-panel)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)] p-3.5 lg:max-h-[calc(100dvh-13.5rem)] lg:overflow-y-auto',
      )}
    >
      {!embedded && (
        <div className="flex items-center justify-between gap-2 border-b border-[var(--q-border-subtle)] pb-2.5">
          <div>
            <h2 className="m-0 font-display text-sm font-medium text-[var(--q-text-primary)]">
              Gate Library
            </h2>
            <p className="m-0 mt-0.5 text-[11px] text-[var(--q-text-tertiary)]">
              Drag to a wire or click to arm placement
            </p>
          </div>
          {activePlacementGate && (
            <button
              type="button"
              onClick={() => onSelectGateForPlacement(null)}
              className="cursor-pointer rounded-[var(--q-radius-small)] border border-[var(--q-border-strong)] px-2 py-1 font-mono text-[10px] text-[var(--q-text-secondary)] hover:text-[var(--q-text-primary)]"
            >
              Cancel
            </button>
          )}
        </div>
      )}

      <div className="space-y-4">
        {PALETTE_GROUP_ORDER.map((groupName) => {
          const items = GATE_REGISTRY.filter((g) => g.palette_group === groupName);
          return (
            <section key={groupName} aria-label={groupName}>
              <h3 className="m-0 mb-1.5 font-mono text-[10px] font-medium tracking-[0.08em] text-[var(--q-text-tertiary)] uppercase">
                {groupName}
              </h3>
              <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
                {items.map((gate) => (
                  <GateTile
                    key={gate.id}
                    gate={gate}
                    selected={activePlacementGate === gate.id}
                    onSelect={() =>
                      onSelectGateForPlacement(activePlacementGate === gate.id ? null : gate.id)
                    }
                    onDragStart={() => onDragGateStart(gate.id)}
                    onDragEnd={onDragGateEnd}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </aside>
  );
}
