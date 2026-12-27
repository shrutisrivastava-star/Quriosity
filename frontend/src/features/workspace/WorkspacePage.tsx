import { useState } from 'react';
import { ArrowRight, Code2, Cpu, GraduationCap, LogOut } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Stack } from '../../components/layout';
import {
  Badge,
  Button,
  EmptyState,
  PageHeading,
  Surface,
  TextLink,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../lib/auth/useAuth';
import { useProgress } from '../../lib/learning/useProgress';

function formatMemberSince(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return 'Active account';
  }
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(parsed);
}

export function WorkspacePage() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const {
    progress,
    isLoading: progressLoading,
    error: progressError,
    refreshProgress,
  } = useProgress();
  const { pushToast } = useToast();
  const [signingOut, setSigningOut] = useState(false);

  if (!user) {
    return null;
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await logout();
      pushToast({
        title: 'Signed out',
        description: 'Your active session has been closed across tabs.',
        tone: 'info',
      });
      navigate('/auth/login', { replace: true });
    } catch {
      pushToast({
        title: 'Signed out locally',
        description:
          'Local access was cleared, though the server logout confirmation could not be reached.',
        tone: 'warning',
      });
      navigate('/auth/login', { replace: true });
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <section aria-labelledby="workspace-title" className="q-fade-in">
      <Stack gap={6}>
        <div className="flex flex-col gap-4 border-b border-[var(--q-border-subtle)] pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center gap-2.5">
              <Badge tone="success">Authenticated session</Badge>
              <Badge tone="neutral">Personal workspace</Badge>
            </div>
            <PageHeading
              id="workspace-title"
              eyebrow="My Workspace"
              title={`Welcome, ${user.display_name}`}
              lead="Your personal space for saved circuits, code experiments, and lesson completion history."
            />
          </div>

          <Button
            variant="secondary"
            loading={signingOut}
            loadingLabel="Signing out…"
            leadingIcon={<LogOut aria-hidden="true" className="h-4 w-4" />}
            onClick={() => {
              void handleSignOut();
            }}
          >
            Sign out
          </Button>
        </div>

        <Surface tone="raised" padded="standard">
          <dl className="m-0 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <dt className="font-mono text-[11px] tracking-[0.06em] text-[var(--q-text-tertiary)] uppercase">
                Signed in as
              </dt>
              <dd className="m-0 mt-1 text-[length:var(--q-text-body-sm)] font-medium text-[var(--q-text-primary)]">
                {user.display_name}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[11px] tracking-[0.06em] text-[var(--q-text-tertiary)] uppercase">
                Email address
              </dt>
              <dd className="m-0 mt-1 truncate font-mono text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)]">
                {user.email}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[11px] tracking-[0.06em] text-[var(--q-text-tertiary)] uppercase">
                Member since
              </dt>
              <dd className="m-0 mt-1 text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)]">
                {formatMemberSince(user.created_at)}
              </dd>
            </div>
          </dl>
        </Surface>

        <div className="flex flex-col gap-4">
          <h2 className="m-0 font-mono text-[length:var(--q-text-micro)] font-medium tracking-[var(--q-tracking-wider)] text-[var(--q-text-tertiary)] uppercase">
            Personal Workspace Collections
          </h2>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <EmptyState
              icon={<Cpu aria-hidden="true" className="h-5 w-5" />}
              title="No saved circuits yet"
              description="Saved quantum circuits from Circuit Studio will appear here once circuit authoring and storage open."
              action={
                <TextLink to="/studio">
                  Open Circuit Studio
                  <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                </TextLink>
              }
            />

            <EmptyState
              icon={<Code2 aria-hidden="true" className="h-5 w-5" />}
              title="No saved code experiments yet"
              description="Saved Python and Qiskit programs from Code Lab will appear here once isolated simulation runs open."
              action={
                <TextLink to="/code-lab">
                  Open Code Lab
                  <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                </TextLink>
              }
            />

            <Surface tone="raised" padded="standard" className="flex flex-col gap-4">
              <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.08em] text-[var(--q-sea-green)] uppercase">
                <GraduationCap aria-hidden="true" className="h-4 w-4" />
                <span>Learning Progress</span>
              </div>

              {progressLoading && !progress ? (
                <p className="m-0 text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)]">
                  Loading progress totals…
                </p>
              ) : progressError && !progress ? (
                <div className="space-y-2">
                  <p className="m-0 text-[length:var(--q-text-body-sm)] text-[var(--q-status-danger)]">
                    {progressError}
                  </p>
                  <Button
                    variant="secondary"
                    size="compact"
                    onClick={() => {
                      void refreshProgress();
                    }}
                  >
                    Retry
                  </Button>
                </div>
              ) : progress ? (
                <div className="space-y-3">
                  <dl className="m-0 grid grid-cols-2 gap-3 font-mono text-xs">
                    <div>
                      <dt className="text-[var(--q-text-tertiary)] uppercase">Lessons</dt>
                      <dd className="m-0 mt-1 font-display text-[length:var(--q-text-h2)] font-medium text-[var(--q-text-primary)]">
                        {progress.completed_lessons_count} / {progress.total_lessons_count}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--q-text-tertiary)] uppercase">Courses</dt>
                      <dd className="m-0 mt-1 font-display text-[length:var(--q-text-h2)] font-medium text-[var(--q-text-primary)]">
                        {progress.completed_courses_count} / {progress.total_courses_count}
                      </dd>
                    </div>
                  </dl>
                  <div className="border-t border-[var(--q-border-subtle)] pt-3">
                    <TextLink to="/learn">
                      {progress.completed_lessons_count > 0
                        ? 'Continue in Academy'
                        : 'Browse Academy'}
                      <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                    </TextLink>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="m-0 text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)]">
                    No completed lessons yet. Start exploring the Learning Academy.
                  </p>
                  <TextLink to="/learn">
                    Browse Academy
                    <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </TextLink>
                </div>
              )}
            </Surface>
          </div>
        </div>
      </Stack>
    </section>
  );
}
