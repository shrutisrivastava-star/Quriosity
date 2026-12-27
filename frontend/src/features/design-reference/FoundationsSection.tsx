import { Divider, Section, Stack } from '../../components/layout';
import { Badge, SectionHeading, Surface, TechnicalLabel } from '../../components/ui';

const PRIMITIVE_SWATCHES = [
  { name: 'Ink', token: '--q-ink', hex: '#04191E', contrast: 'Page base' },
  { name: 'Ink Raised', token: '--q-ink-raised', hex: '#08262B', contrast: 'Panel surface' },
  { name: 'Ink Soft', token: '--q-ink-soft', hex: '#0D3035', contrast: 'Interactive' },
  { name: 'Cream', token: '--q-cream', hex: '#F0F2E8', contrast: '15.97:1 on ink' },
  { name: 'Muted', token: '--q-muted', hex: '#ADC1BE', contrast: '9.59:1 on ink' },
  { name: 'Muted Dim AA', token: '--q-muted-dim-aa', hex: '#8EA9A5', contrast: '5.61:1 on soft' },
  { name: 'Muted Dim', token: '--q-muted-dim', hex: '#78938F', contrast: 'Disabled / hints' },
  { name: 'Coral', token: '--q-coral', hex: '#FA805B', contrast: '7.14:1 ink on coral' },
  { name: 'Sea Green', token: '--q-sea-green', hex: '#92B4AF', contrast: '8.06:1 on ink' },
  { name: 'Success', token: '--q-success', hex: '#8FC6A9', contrast: '9.30:1 on ink' },
  { name: 'Warning', token: '--q-warning', hex: '#E7B56A', contrast: '9.64:1 on ink' },
  { name: 'Danger', token: '--q-danger', hex: '#F07878', contrast: '6.59:1 on ink' },
  { name: 'Info', token: '--q-info', hex: '#8CB9D9', contrast: '8.65:1 on ink' },
];

const SEMANTIC_TOKENS = [
  { role: 'Page Background', token: '--q-bg-page', target: '--q-ink' },
  { role: 'Raised Surface', token: '--q-surface-raised', target: '--q-ink-raised' },
  { role: 'Interactive Surface', token: '--q-surface-interactive', target: '--q-ink-soft' },
  { role: 'Primary Text', token: '--q-text-primary', target: '--q-cream' },
  { role: 'Secondary Text', token: '--q-text-secondary', target: '--q-muted' },
  { role: 'Tertiary Text (AA)', token: '--q-text-tertiary', target: '--q-muted-dim-aa' },
  { role: 'Focus Ring', token: '--q-focus-ring', target: '--q-coral' },
  { role: 'Primary Action', token: '--q-action-primary-bg', target: '--q-coral (ink fg)' },
];

const SPACING_STEPS = [
  { name: '1', token: '--q-space-1', px: '4px' },
  { name: '2', token: '--q-space-2', px: '8px' },
  { name: '3', token: '--q-space-3', px: '12px' },
  { name: '4', token: '--q-space-4', px: '16px' },
  { name: '5', token: '--q-space-5', px: '24px' },
  { name: '6', token: '--q-space-6', px: '32px' },
  { name: '7', token: '--q-space-7', px: '48px' },
  { name: '8', token: '--q-space-8', px: '64px' },
];

export function FoundationsSection() {
  return (
    <>
      <Section id="typography" aria-labelledby="heading-typography">
        <Stack gap={6}>
          <SectionHeading
            id="heading-typography"
            eyebrow="01 · Brand & Typography"
            title="Self-hosted type system"
            description="Space Grotesk for display hierarchy, DM Sans for readable interface and lessons, and IBM Plex Mono for compact instrument labels. All served locally via @fontsource (SIL OFL 1.1)."
          />

          <Surface padded="standard">
            <Stack gap={5}>
              <div>
                <TechnicalLabel muted>Display XL · Space Grotesk</TechnicalLabel>
                <p className="mt-1 font-display text-[length:var(--q-text-display-xl)] leading-[1.02] font-medium tracking-[-0.03em] text-[var(--q-text-primary)]">
                  Explore. Experiment.
                </p>
              </div>
              <Divider />
              <div className="grid gap-5 md:grid-cols-2">
                <Stack gap={3}>
                  <div>
                    <TechnicalLabel muted>Display · --q-text-display</TechnicalLabel>
                    <p className="font-display text-[length:var(--q-text-display)] leading-[1.08] font-medium">
                      Quantum superposition
                    </p>
                  </div>
                  <div>
                    <TechnicalLabel muted>Heading 1 · --q-text-h1</TechnicalLabel>
                    <p className="font-display text-[length:var(--q-text-h1)] leading-[1.12] font-medium">
                      Controlled gates
                    </p>
                  </div>
                  <div>
                    <TechnicalLabel muted>Heading 2 · --q-text-h2</TechnicalLabel>
                    <p className="font-display text-[length:var(--q-text-h2)] leading-[1.18] font-medium">
                      Circuit parameters
                    </p>
                  </div>
                  <div>
                    <TechnicalLabel muted>Heading 3 · --q-text-h3</TechnicalLabel>
                    <p className="font-display text-[length:var(--q-text-h3)] leading-[1.25] font-medium">
                      Measurement results
                    </p>
                  </div>
                  <div>
                    <TechnicalLabel muted>Heading 4 · --q-text-h4</TechnicalLabel>
                    <p className="font-display text-[length:var(--q-text-h4)] font-medium">
                      Qubit register configuration
                    </p>
                  </div>
                </Stack>

                <Stack gap={3}>
                  <div>
                    <TechnicalLabel muted>Intro Body · DM Sans</TechnicalLabel>
                    <p className="text-[length:var(--q-text-intro)] leading-relaxed text-[var(--q-text-secondary)]">
                      Connect abstract linear algebra to inspectable circuit behavior through calm,
                      legible educational prose.
                    </p>
                  </div>
                  <div>
                    <TechnicalLabel muted>Standard Body · --q-text-body</TechnicalLabel>
                    <p className="text-[length:var(--q-text-body)] leading-relaxed text-[var(--q-text-secondary)]">
                      A single qubit evolves under unitary operations before measurement projects it
                      onto a classical basis state. Design example copy only.
                    </p>
                  </div>
                  <div>
                    <TechnicalLabel muted>Small Body · --q-text-body-sm</TechnicalLabel>
                    <p className="text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)]">
                      Secondary panel guidance, helper descriptions, and compact controls.
                    </p>
                  </div>
                  <div>
                    <TechnicalLabel muted>Caption · --q-text-caption</TechnicalLabel>
                    <p className="text-[length:var(--q-text-caption)] text-[var(--q-text-tertiary)]">
                      Helper hint: radians are canonical for rotation angles.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <Badge tone="neutral">Eyebrow label</Badge>
                    <TechnicalLabel>q[0] · RY(π/2)</TechnicalLabel>
                    <code className="q-inline-code">cx(0, 1)</code>
                  </div>
                </Stack>
              </div>
            </Stack>
          </Surface>
        </Stack>
      </Section>

      <Divider />

      <Section id="palette" aria-labelledby="heading-palette">
        <Stack gap={6}>
          <SectionHeading
            id="heading-palette"
            eyebrow="02 · Color & Semantic Tokens"
            title="Verified contrast palette"
            description="All foreground/background pairings were measured against WCAG 2.2 AA. Primary coral buttons use dark ink text (7.14:1), and tertiary text uses --q-muted-dim-aa (5.61:1 on soft panels)."
          />

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {PRIMITIVE_SWATCHES.map((swatch) => (
              <div
                key={swatch.token}
                className="overflow-hidden rounded-[var(--q-radius-panel)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)]"
              >
                <div
                  className="h-14 border-b border-[var(--q-border-subtle)]"
                  style={{ backgroundColor: `var(${swatch.token})` }}
                />
                <div className="p-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-display text-sm font-medium text-[var(--q-text-primary)]">
                      {swatch.name}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--q-text-tertiary)]">
                      {swatch.hex}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-[var(--q-text-secondary)]">
                    {swatch.token}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--q-text-tertiary)]">
                    {swatch.contrast}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <Surface padded="compact">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[length:var(--q-text-body-sm)]">
                <thead>
                  <tr className="border-b border-[var(--q-border-subtle)] font-mono text-[11px] tracking-[0.08em] text-[var(--q-text-tertiary)] uppercase">
                    <th className="py-2 pr-3 font-medium">Semantic Role</th>
                    <th className="py-2 pr-3 font-medium">Alias Token</th>
                    <th className="py-2 font-medium">Mapped Source</th>
                  </tr>
                </thead>
                <tbody>
                  {SEMANTIC_TOKENS.map((item) => (
                    <tr
                      key={item.token}
                      className="border-b border-[var(--q-border-subtle)] last:border-b-0"
                    >
                      <td className="py-2 pr-3 text-[var(--q-text-primary)]">{item.role}</td>
                      <td className="py-2 pr-3 break-all font-mono text-xs text-[var(--q-sea-green)]">
                        {item.token}
                      </td>
                      <td className="py-2 break-all font-mono text-xs text-[var(--q-text-tertiary)]">
                        {item.target}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Surface>
        </Stack>
      </Section>

      <Divider />

      <Section id="spacing" aria-labelledby="heading-spacing">
        <Stack gap={6}>
          <SectionHeading
            id="heading-spacing"
            eyebrow="03 · Spacing & Surfaces"
            title="Scale & surface elevation"
            description="Restrained corner radii (3px controls, 8px panels), hairline dividers, and tonal depth before drop shadows."
          />

          <div className="grid gap-6 lg:grid-cols-2">
            <Surface padded="standard">
              <Stack gap={3}>
                <TechnicalLabel muted>Spacing scale</TechnicalLabel>
                {SPACING_STEPS.map((step) => (
                  <div key={step.token} className="flex items-center gap-3">
                    <span className="w-24 shrink-0 font-mono text-xs text-[var(--q-text-tertiary)]">
                      {step.token}
                    </span>
                    <div
                      className="h-3 rounded-[2px] bg-[var(--q-sea-green)]"
                      style={{ width: `var(${step.token})` }}
                    />
                    <span className="font-mono text-xs text-[var(--q-text-secondary)]">
                      {step.px}
                    </span>
                  </div>
                ))}
              </Stack>
            </Surface>

            <div className="flex flex-col gap-3">
              <Surface tone="plain" padded="compact">
                <TechnicalLabel muted>Plain · transparent + hairline</TechnicalLabel>
                <p className="mt-1 text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)]">
                  Lightweight structural grouping without extra background density.
                </p>
              </Surface>
              <Surface tone="raised" padded="compact">
                <TechnicalLabel>Raised · --q-surface-raised</TechnicalLabel>
                <p className="mt-1 text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)]">
                  Primary laboratory workspace surface and diagnostic panels.
                </p>
              </Surface>
              <Surface tone="soft" padded="compact">
                <TechnicalLabel>Soft · --q-surface-interactive</TechnicalLabel>
                <p className="mt-1 text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)]">
                  Selected states, toolbars, and higher-emphasis control strips.
                </p>
              </Surface>
            </div>
          </div>
        </Stack>
      </Section>
    </>
  );
}
