export interface NavDestination {
  to: string;
  label: string;
  description: string;
}

export const PRIMARY_NAV_ITEMS: readonly NavDestination[] = [
  { to: '/learn', label: 'Learn', description: 'Learning Academy' },
  { to: '/studio', label: 'Circuit Studio', description: 'Visual circuit construction' },
  { to: '/code-lab', label: 'Code Lab', description: 'Supported Python/Qiskit experiments' },
  { to: '/visualize', label: 'Visualize', description: 'Quantum state & probability views' },
  { to: '/mentor', label: 'Mentor', description: 'Context-grounded AI guidance' },
  { to: '/workspace', label: 'My Workspace', description: 'Saved work and learner profile' },
] as const;

export function QuriosityMark() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle cx="12" cy="12" r="9" stroke="var(--q-sea-green)" strokeWidth="1.4" />
      <ellipse
        cx="12"
        cy="12"
        rx="9"
        ry="3.6"
        transform="rotate(-28 12 12)"
        stroke="var(--q-coral)"
        strokeWidth="1.4"
      />
      <line x1="12" y1="3" x2="12" y2="21" stroke="var(--q-rule)" strokeWidth="1" />
      <circle cx="17.2" cy="9.2" r="1.8" fill="var(--q-cream)" />
    </svg>
  );
}
