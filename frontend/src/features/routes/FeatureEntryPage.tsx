import { ArrowRight, Lock } from 'lucide-react';
import { Divider, Inline, Stack } from '../../components/layout';
import { Alert, Badge, PageHeading, Surface, TechnicalLabel, TextLink } from '../../components/ui';

export interface FeatureEntryProps {
  eyebrow: string;
  title: string;
  description: string;
  plannedCapabilities: string[];
  accessNote: string;
  requiresAuth?: boolean;
}

export function FeatureEntryPage({
  eyebrow,
  title,
  description,
  plannedCapabilities,
  accessNote,
  requiresAuth = false,
}: FeatureEntryProps) {
  return (
    <section aria-labelledby="entry-title" className="q-fade-in max-w-[64ch]">
      <Stack gap={6}>
        <div className="flex flex-wrap items-center gap-3">
          <Badge tone={requiresAuth ? 'warning' : 'neutral'}>
            {requiresAuth ? 'Sign-in required when active' : 'Public destination'}
          </Badge>
          <Badge tone="info">Not yet active</Badge>
        </div>

        <PageHeading id="entry-title" eyebrow={eyebrow} title={title} lead={description} />

        <Alert tone={requiresAuth ? 'warning' : 'info'} title="Module availability">
          {accessNote}
        </Alert>

        <Surface tone="raised" padded="standard">
          <Stack gap={3}>
            <TechnicalLabel muted>Planned capabilities</TechnicalLabel>
            <Divider />
            <ul className="m-0 flex list-none flex-col gap-2 p-0 font-sans text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)]">
              {plannedCapabilities.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--q-sea-green)]"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Stack>
        </Surface>

        <Inline gap={5}>
          <TextLink to="/#interactive-intro">
            Try interactive Bloch introduction
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
          </TextLink>
          {requiresAuth ? (
            <TextLink to="/auth/login" subtle>
              <Lock aria-hidden="true" className="h-3.5 w-3.5" />
              View sign-in boundary
            </TextLink>
          ) : (
            <TextLink to="/" subtle>
              Return to overview
            </TextLink>
          )}
        </Inline>
      </Stack>
    </section>
  );
}
