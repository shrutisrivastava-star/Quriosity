import { BackendStatusPanel } from '../../components/BackendStatusPanel';
import { Stack } from '../../components/layout';
import { PageHeading, TextLink } from '../../components/ui';

export default function DevHealthPage() {
  return (
    <div className="q-fade-in">
      <Stack gap={6}>
        <PageHeading
          eyebrow="Internal · Development-only route /__health"
          title="Backend Connectivity Diagnostics"
          lead="Verifies live FastAPI liveness and readiness probes through the Vite development proxy. Excluded from production bundles and navigation."
        />
        <div>
          <TextLink to="/__design" subtle>
            Open design system reference
          </TextLink>
        </div>
      </Stack>

      <BackendStatusPanel />
    </div>
  );
}
