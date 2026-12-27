import { lazy, Suspense } from 'react';
import { ArrowRight } from 'lucide-react';
import { Divider, Stack } from '../../components/layout';
import { PageHeading, TechnicalLabel, TextLink } from '../../components/ui';

// Statically gated by import.meta.env.DEV so dev diagnostics are excluded from production bundles.
const DevBackendStatusPanel = import.meta.env.DEV
  ? lazy(() =>
      import('../../components/BackendStatusPanel').then((m) => ({
        default: m.BackendStatusPanel,
      })),
    )
  : null;

interface FoundationPageProps {
  showDiagnostics?: boolean;
}

export function FoundationPage({ showDiagnostics = import.meta.env.DEV }: FoundationPageProps) {
  const renderDevDiagnostics = showDiagnostics && DevBackendStatusPanel !== null;

  return (
    <div className="q-fade-in">
      <Stack gap={6}>
        <PageHeading
          eyebrow="Application Foundation"
          title="Quriosity"
          lead="Explore. Experiment. Understand."
        />

        <p className="max-w-[60ch] text-[length:var(--q-text-body)] leading-relaxed text-[var(--q-text-secondary)]">
          This minimal workspace shell runs on Quriosity&apos;s canonical design tokens, self-hosted
          typography, and live FastAPI health boundary. Product modules, database, authentication,
          simulation, and AI remain intentionally disabled.
        </p>

        <Divider />

        <div>
          <TechnicalLabel muted>Learning loop</TechnicalLabel>
          <p className="mt-2 font-mono text-xs leading-relaxed text-[var(--q-text-secondary)] sm:text-sm">
            Learn → Build → Predict → Execute → Visualize → Understand → Save
          </p>
        </div>

        {renderDevDiagnostics && (
          <div>
            <TextLink to="/__design">
              Open development design reference
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </TextLink>
          </div>
        )}
      </Stack>

      {renderDevDiagnostics && (
        <Suspense fallback={null}>
          <DevBackendStatusPanel />
        </Suspense>
      )}
    </div>
  );
}
