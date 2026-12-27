import { useState } from 'react';
import {
  ArrowRight,
  Bell,
  Compass,
  Copy,
  HelpCircle,
  Info,
  Play,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { Divider, Inline, Section, Stack } from '../../components/layout';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  ConfirmDialog,
  Dialog,
  EmptyState,
  ErrorState,
  EyebrowLabel,
  FormField,
  IconButton,
  Input,
  InstrumentPanel,
  LoadingState,
  PageHeading,
  Popover,
  RadioGroup,
  SectionHeading,
  Select,
  Skeleton,
  Spinner,
  StatusIndicator,
  Surface,
  Switch,
  Tabs,
  TechnicalLabel,
  Textarea,
  TextLink,
  Tooltip,
  useToast,
} from '../../components/ui';
import { FoundationsSection } from './FoundationsSection';

const JUMP_LINKS = [
  { href: '#typography', label: 'Typography' },
  { href: '#palette', label: 'Colors' },
  { href: '#spacing', label: 'Spacing' },
  { href: '#actions', label: 'Actions' },
  { href: '#forms', label: 'Forms' },
  { href: '#feedback', label: 'Feedback' },
  { href: '#overlays', label: 'Overlays & Tabs' },
  { href: '#contexts', label: 'Contexts' },
];

export default function DesignReferencePage() {
  const { pushToast } = useToast();

  // Actions demo state
  const [loadingAction, setLoadingAction] = useState(false);

  // Forms demo state
  const [circuitLabel, setCircuitLabel] = useState('Bell pair draft');
  const [rotationAngle, setRotationAngle] = useState('1.5708');
  const [angleError, setAngleError] = useState<string | undefined>(undefined);
  const [notes, setNotes] = useState('Design example only — not persisted.');
  const [gateFamily, setGateFamily] = useState('superposition');
  const [mode, setMode] = useState('statevector');
  const [includeMeasurement, setIncludeMeasurement] = useState(true);
  const [compactLabels, setCompactLabels] = useState(false);

  // Overlays demo state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const handleSimulatedAction = () => {
    setLoadingAction(true);
    window.setTimeout(() => {
      setLoadingAction(false);
      pushToast({
        tone: 'success',
        title: 'Design example completed',
        description: 'Demonstrates non-blocking toast notification.',
      });
    }, 900);
  };

  const handleAngleChange = (value: string) => {
    setRotationAngle(value);
    const parsed = Number(value);
    if (!value.trim() || !Number.isFinite(parsed)) {
      setAngleError('Enter a numeric angle in radians (example: 1.5708).');
    } else if (Math.abs(parsed) > Math.PI * 2) {
      setAngleError('Keep design example angle between -2π and 2π radians.');
    } else {
      setAngleError(undefined);
    }
  };

  return (
    <div className="q-fade-in">
      <Stack gap={6}>
        <PageHeading
          eyebrow="Internal · Development-only route /__design"
          title="Quriosity Design System"
          lead="Canonical visual tokens, accessible primitives, and editorial vs. instrument reference patterns. All quantum labels and values shown here are static design examples — never real simulation outputs."
          actions={
            <Badge tone="accent" icon={<Info className="h-3 w-3" />}>
              Dev only · excluded from prod
            </Badge>
          }
        />

        <nav
          aria-label="Design reference sections"
          className="border-y border-[var(--q-border-subtle)] py-3"
        >
          <Inline gap={4}>
            {JUMP_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="font-mono text-xs tracking-[0.06em] text-[var(--q-text-secondary)] uppercase transition-colors hover:text-[var(--q-coral)]"
              >
                {link.label}
              </a>
            ))}
          </Inline>
        </nav>
      </Stack>

      <FoundationsSection />

      <Divider />

      <Section id="actions" aria-labelledby="heading-actions">
        <Stack gap={6}>
          <SectionHeading
            id="heading-actions"
            eyebrow="04 · Actions"
            title="Buttons, icon actions & links"
            description="Four variants, two densities (standard 40px, compact 32px), accessible disabled states, and duplicate-activation locking while loading."
          />

          <Surface padded="standard">
            <Stack gap={5}>
              <div>
                <TechnicalLabel muted>Standard density</TechnicalLabel>
                <Inline gap={3} className="mt-3">
                  <Button
                    variant="primary"
                    leadingIcon={<Play aria-hidden="true" className="h-4 w-4" />}
                  >
                    Primary action
                  </Button>
                  <Button variant="secondary">Secondary</Button>
                  <Button variant="ghost">Ghost</Button>
                  <Button
                    variant="destructive"
                    leadingIcon={<Trash2 aria-hidden="true" className="h-4 w-4" />}
                  >
                    Destructive
                  </Button>
                  <Button variant="secondary" disabled>
                    Disabled
                  </Button>
                  <Button
                    variant="primary"
                    loading={loadingAction}
                    loadingLabel="Running demo…"
                    onClick={handleSimulatedAction}
                  >
                    Test loading state
                  </Button>
                </Inline>
              </div>

              <Divider />

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <TechnicalLabel muted>Compact instrument density</TechnicalLabel>
                  <Inline gap={2} className="mt-3">
                    <Button variant="primary" size="compact">
                      Apply
                    </Button>
                    <Button variant="secondary" size="compact">
                      Inspect
                    </Button>
                    <Button variant="ghost" size="compact">
                      Reset
                    </Button>
                    <IconButton
                      aria-label="Copy design example label"
                      size="compact"
                      variant="secondary"
                      icon={<Copy aria-hidden="true" className="h-3.5 w-3.5" />}
                      onClick={() =>
                        pushToast({
                          tone: 'info',
                          title: 'Copied example',
                          description: 'Design example toast triggered from IconButton.',
                        })
                      }
                    />
                    <IconButton
                      aria-label="Configure parameters"
                      size="compact"
                      variant="ghost"
                      icon={<SlidersHorizontal aria-hidden="true" className="h-3.5 w-3.5" />}
                    />
                  </Inline>
                </div>

                <div>
                  <TechnicalLabel muted>Text links</TechnicalLabel>
                  <Inline gap={5} className="mt-3">
                    <TextLink to="/">
                      Return to landing page
                      <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                    </TextLink>
                    <TextLink to="/__health" subtle>
                      Open backend diagnostics
                    </TextLink>
                  </Inline>
                </div>
              </div>
            </Stack>
          </Surface>
        </Stack>
      </Section>

      <Divider />

      <Section id="forms" aria-labelledby="heading-forms">
        <Stack gap={6}>
          <SectionHeading
            id="heading-forms"
            eyebrow="05 · Form Controls"
            title="Accessible inputs & live validation"
            description="Native HTML semantics paired with explicit labels, helper text, error announcements, and keyboard navigation. Values are design examples only."
          />

          <Surface padded="standard">
            <div className="grid gap-6 md:grid-cols-2">
              <Stack gap={4}>
                <FormField
                  id="demo-circuit-label"
                  label="Circuit label"
                  helperText="Design example field — not saved to any backend."
                  required
                >
                  {(fieldProps) => (
                    <Input
                      {...fieldProps}
                      value={circuitLabel}
                      onChange={(e) => setCircuitLabel(e.target.value)}
                      placeholder="Example: H on q[0]"
                    />
                  )}
                </FormField>

                <FormField
                  id="demo-rotation-angle"
                  label="Rotation angle (radians)"
                  helperText="Try entering text or 9 to preview live error handling."
                  error={angleError}
                >
                  {(fieldProps) => (
                    <Input
                      {...fieldProps}
                      value={rotationAngle}
                      onChange={(e) => handleAngleChange(e.target.value)}
                      className="font-mono"
                    />
                  )}
                </FormField>

                <FormField id="demo-gate-family" label="Gate category">
                  {(fieldProps) => (
                    <Select
                      {...fieldProps}
                      value={gateFamily}
                      onChange={(e) => setGateFamily(e.target.value)}
                      options={[
                        { value: 'superposition', label: 'Superposition (H)' },
                        { value: 'pauli', label: 'Pauli (X, Y, Z)' },
                        { value: 'controlled', label: 'Controlled gates (CX, CZ)' },
                        { value: 'rotation', label: 'Parametric rotations (RX, RY, RZ)' },
                      ]}
                    />
                  )}
                </FormField>

                <FormField id="demo-notes" label="Notes">
                  {(fieldProps) => (
                    <Textarea
                      {...fieldProps}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      rows={3}
                    />
                  )}
                </FormField>
              </Stack>

              <Stack gap={5}>
                <RadioGroup
                  name="demo-mode"
                  legend="Inspection mode (design example)"
                  value={mode}
                  onChange={setMode}
                  options={[
                    {
                      value: 'statevector',
                      label: 'Statevector view',
                      description: 'Complex amplitude display convention.',
                    },
                    {
                      value: 'shots',
                      label: 'Shot-based view',
                      description: 'Statistical sample frequencies.',
                    },
                  ]}
                />

                <Divider />

                <Checkbox
                  label="Include classical measurement register"
                  description="Maps qubit wires onto classical bit labels in preview."
                  checked={includeMeasurement}
                  onChange={(e) => setIncludeMeasurement(e.target.checked)}
                />

                <Switch
                  label="Compact instrument labels"
                  description="Switches parameter preview between standard and dense notation."
                  checked={compactLabels}
                  onCheckedChange={setCompactLabels}
                />

                <Surface tone="plain" padded="compact">
                  <TechnicalLabel muted>Live form state</TechnicalLabel>
                  <p className="mt-1 font-mono text-xs text-[var(--q-text-secondary)]">
                    label=&quot;{circuitLabel}&quot; · family={gateFamily} · mode={mode} · measure=
                    {String(includeMeasurement)} · compact={String(compactLabels)}
                  </p>
                </Surface>
              </Stack>
            </div>
          </Surface>
        </Stack>
      </Section>

      <Divider />

      <Section id="feedback" aria-labelledby="heading-feedback">
        <Stack gap={6}>
          <SectionHeading
            id="heading-feedback"
            eyebrow="06 · Feedback & Status"
            title="Explicit non-color-only states"
            description="Every semantic state combines color with iconography and descriptive text so meaning survives color-vision differences."
          />

          <Surface padded="standard">
            <Stack gap={5}>
              <Inline gap={2}>
                <Badge tone="neutral">Neutral</Badge>
                <Badge tone="accent">Design example</Badge>
                <Badge tone="success">Ready</Badge>
                <Badge tone="warning">Pending</Badge>
                <Badge tone="danger">Invalid</Badge>
                <Badge tone="info">Note</Badge>
              </Inline>

              <Inline gap={5}>
                <StatusIndicator status="ok" label="Connected" />
                <StatusIndicator status="pending" label="Checking" />
                <StatusIndicator status="warning" label="Degraded" />
                <StatusIndicator status="error" label="Unavailable" />
                <StatusIndicator status="inactive" label="Not configured" />
              </Inline>

              <div className="grid gap-3 md:grid-cols-2">
                <Alert tone="info" title="Informational state">
                  Use calm context notes for non-blocking guidance or capability boundaries.
                </Alert>
                <Alert tone="success" title="Saved example">
                  Confirm state changes clearly with text and iconography.
                </Alert>
                <Alert tone="warning" title="Finite-shot variation">
                  Sampled measurement counts need not match theoretical expectations exactly.
                </Alert>
                <Alert tone="danger" title="Validation issue">
                  Controlled gate requires distinct control and target qubit indices.
                </Alert>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <LoadingState
                  label="Loading panel…"
                  description="Stable placeholder skeleton reduces layout shift."
                />
                <EmptyState
                  icon={<Compass className="h-5 w-5" />}
                  title="No saved drafts"
                  description="Empty states explain why nothing appears and offer one clear next action."
                  action={
                    <Button
                      size="compact"
                      variant="secondary"
                      onClick={() =>
                        pushToast({
                          tone: 'info',
                          title: 'Empty-state action clicked',
                          description: 'No real artifact created (design example).',
                        })
                      }
                    >
                      Trigger toast
                    </Button>
                  }
                />
                <ErrorState
                  title="Could not reach service"
                  message={`Design example error state. Retries triggered: ${retryCount}.`}
                  onRetry={() => setRetryCount((c) => c + 1)}
                />
              </div>

              <Inline gap={4}>
                <div className="flex items-center gap-3">
                  <Spinner size="sm" label="Small spinner" />
                  <Spinner size="md" label="Medium spinner" />
                  <Skeleton className="h-5 w-28" />
                </div>
                <Button
                  size="compact"
                  variant="secondary"
                  leadingIcon={<Bell aria-hidden="true" className="h-3.5 w-3.5" />}
                  onClick={() =>
                    pushToast({
                      tone: 'warning',
                      title: 'Design notification',
                      description: 'Dismiss using the close button or announce via live region.',
                    })
                  }
                >
                  Show toast
                </Button>
              </Inline>
            </Stack>
          </Surface>
        </Stack>
      </Section>

      <Divider />

      <Section id="overlays" aria-labelledby="heading-overlays">
        <Stack gap={6}>
          <SectionHeading
            id="heading-overlays"
            eyebrow="07–08 · Overlays & Tabs"
            title="Accessible dialogs, popovers, tooltips & tabs"
            description="Built on Radix UI headless primitives for Escape handling, focus trapping, focus restoration, and ArrowLeft/ArrowRight/Home/End roving tab navigation."
          />

          <Surface padded="standard">
            <Stack gap={6}>
              <Inline gap={3}>
                <Button variant="primary" onClick={() => setDialogOpen(true)}>
                  Open dialog
                </Button>
                <Button variant="destructive" onClick={() => setConfirmOpen(true)}>
                  Open confirm dialog
                </Button>
                <Popover
                  title="Parameter note"
                  trigger={
                    <Button variant="secondary" leadingIcon={<HelpCircle className="h-4 w-4" />}>
                      Open popover
                    </Button>
                  }
                >
                  <p>
                    Design example popover: shows contextual help without leaving the working
                    surface. Press Escape to close.
                  </p>
                </Popover>
                <Tooltip content="Compact tooltip anchored safely within viewport bounds.">
                  <Button variant="ghost">Hover or focus for tooltip</Button>
                </Tooltip>
              </Inline>

              <Divider />

              <Tabs
                ariaLabel="Design example inspection tabs"
                items={[
                  {
                    value: 'overview',
                    label: 'Overview',
                    content: (
                      <p className="max-w-[60ch] text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)]">
                        Use Left and Right arrow keys to move across tabs. Focus ring remains
                        clearly visible using <code className="q-inline-code">--q-focus-ring</code>.
                      </p>
                    ),
                  },
                  {
                    value: 'parameters',
                    label: 'Circuit parameters',
                    content: (
                      <p className="font-mono text-xs text-[var(--q-sea-green)]">
                        [DESIGN EXAMPLE] qubits=2 · gate=RY · theta=1.5708 rad
                      </p>
                    ),
                  },
                  {
                    value: 'notes',
                    label: 'Notes',
                    content: (
                      <p className="max-w-[60ch] text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)]">
                        Tab content avoids unnecessary decorative containers and stays aligned to
                        the horizontal rule.
                      </p>
                    ),
                  },
                ]}
              />
            </Stack>
          </Surface>
        </Stack>
      </Section>

      <Divider />

      <Section id="contexts" aria-labelledby="heading-contexts">
        <Stack gap={6}>
          <SectionHeading
            id="heading-contexts"
            eyebrow="09–10 · Editorial & Instrument Contexts"
            title="Two densities, one identity"
            description="Both contexts share palette, fonts, and border discipline while adapting measure and control height to the task."
          />

          <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
            <article className="rounded-[var(--q-radius-panel)] border border-[var(--q-border-subtle)] bg-[var(--q-bg-page)] p-6 sm:p-8">
              <Stack gap={4}>
                <Inline justify="between">
                  <EyebrowLabel accent>Editorial context</EyebrowLabel>
                  <Badge tone="neutral">Design example</Badge>
                </Inline>
                <h3 className="font-display text-[length:var(--q-text-h2)] leading-[1.15] font-medium">
                  Understanding controlled gates
                </h3>
                <p className="max-w-[58ch] text-[length:var(--q-text-body)] leading-relaxed text-[var(--q-text-secondary)]">
                  Editorial surfaces prioritize calm reading measure, expressive Space Grotesk
                  headings, and generous vertical rhythm. Technical notation integrates inline via{' '}
                  <code className="q-inline-code">q[0] → q[1]</code> without breaking paragraph
                  flow.
                </p>
                <p className="text-[length:var(--q-text-caption)] text-[var(--q-text-tertiary)]">
                  Static copy sample only — Learning Academy lessons are not implemented yet.
                </p>
              </Stack>
            </article>

            <InstrumentPanel
              title="Gate inspector"
              meta="DESIGN EXAMPLE"
              actions={<Badge tone="info">Static</Badge>}
            >
              <Stack gap={3}>
                <div className="grid grid-cols-2 gap-3 border-b border-[var(--q-border-subtle)] pb-3">
                  <div>
                    <TechnicalLabel muted>Control</TechnicalLabel>
                    <p className="mt-0.5 font-mono text-xs text-[var(--q-text-primary)]">q[0]</p>
                  </div>
                  <div>
                    <TechnicalLabel muted>Target</TechnicalLabel>
                    <p className="mt-0.5 font-mono text-xs text-[var(--q-text-primary)]">q[1]</p>
                  </div>
                </div>
                <FormField id="inst-angle" label="Parameter θ (rad)">
                  {(fieldProps) => (
                    <Input
                      {...fieldProps}
                      density="compact"
                      readOnly
                      value={compactLabels ? 'π/2' : '1.5708'}
                      className="font-mono"
                    />
                  )}
                </FormField>
                <Inline justify="between">
                  <TechnicalLabel muted>No simulation run</TechnicalLabel>
                  <Button size="compact" variant="secondary" disabled>
                    Inspect output
                  </Button>
                </Inline>
              </Stack>
            </InstrumentPanel>
          </div>
        </Stack>
      </Section>

      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title="Dialog focus & keyboard demo"
        description="Press Escape or click Close to dismiss and restore focus to the trigger button."
        footer={
          <Button variant="primary" onClick={() => setDialogOpen(false)}>
            Done
          </Button>
        }
      >
        <p className="text-[length:var(--q-text-body-sm)] leading-relaxed text-[var(--q-text-secondary)]">
          Overlays stay bounded within mobile viewports, keep scrolling contained, and preserve
          keyboard focus order without custom focus-trap hacks.
        </p>
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Reset design example?"
        description="This confirmation dialog demonstrates destructive intent without modifying any real data."
        confirmLabel="Reset example"
        onConfirm={() => {
          setCircuitLabel('Bell pair draft');
          setRotationAngle('1.5708');
          setAngleError(undefined);
          pushToast({
            tone: 'success',
            title: 'Design example reset',
            description: 'Sample form fields restored.',
          });
        }}
      />
    </div>
  );
}
