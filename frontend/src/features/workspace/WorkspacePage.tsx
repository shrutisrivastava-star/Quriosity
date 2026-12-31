import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Code2,
  Cpu,
  FlaskConical,
  GraduationCap,
  LogOut,
  Pencil,
  Trash2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Stack } from '../../components/layout';
import {
  Badge,
  Button,
  ConfirmDialog,
  Dialog,
  EmptyState,
  Input,
  PageHeading,
  Surface,
  TextLink,
  useToast,
} from '../../components/ui';
import { defaultSimulationApi, type SimulationRunSummary } from '../../lib/api/simulation';
import { defaultStudioApi, type SavedArtifactSummary } from '../../lib/api/studio';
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

function formatUpdatedAt(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return 'Recently updated';
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(parsed);
}

export function WorkspacePage() {
  const navigate = useNavigate();
  const { user, isAuthenticated, withAccessToken, logout } = useAuth();
  const {
    progress,
    isLoading: progressLoading,
    error: progressError,
    refreshProgress,
  } = useProgress();
  const { pushToast } = useToast();
  const [signingOut, setSigningOut] = useState(false);

  const [circuits, setCircuits] = useState<SavedArtifactSummary[]>([]);
  const [circuitsLoading, setCircuitsLoading] = useState(true);
  const [circuitsError, setCircuitsError] = useState<string | null>(null);

  const [codeExperiments, setCodeExperiments] = useState<SavedArtifactSummary[]>([]);
  const [codeLoading, setCodeLoading] = useState(true);
  const [codeError, setCodeError] = useState<string | null>(null);

  const [recentRuns, setRecentRuns] = useState<SimulationRunSummary[]>([]);
  const [runsLoading, setRunsLoading] = useState(true);

  const [renameTarget, setRenameTarget] = useState<SavedArtifactSummary | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<SavedArtifactSummary | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const activeUserIdRef = useRef<string | null>(user?.id ?? null);

  const loadWorkspaceData = useCallback(
    async (signal?: AbortSignal) => {
      if (!isAuthenticated || !user) {
        setCircuits([]);
        setCodeExperiments([]);
        setRecentRuns([]);
        setCircuitsLoading(false);
        setCodeLoading(false);
        setRunsLoading(false);
        return;
      }
      const expectedUserId = user.id;
      setCircuitsLoading(true);
      setCodeLoading(true);
      setRunsLoading(true);
      setCircuitsError(null);
      setCodeError(null);

      await Promise.all([
        (async () => {
          try {
            const res = await withAccessToken((token) =>
              defaultStudioApi.listMyCircuits(token, { limit: 50, offset: 0 }, signal),
            );
            if (signal?.aborted || activeUserIdRef.current !== expectedUserId) return;
            setCircuits(res.items.filter((item) => item.kind === 'circuit'));
          } catch (err) {
            if (signal?.aborted || activeUserIdRef.current !== expectedUserId) return;
            setCircuitsError(err instanceof Error ? err.message : 'Unable to load saved circuits.');
          } finally {
            if (!signal?.aborted) setCircuitsLoading(false);
          }
        })(),
        (async () => {
          try {
            const res = await withAccessToken((token) =>
              defaultStudioApi.listMyCodeExperiments(token, { limit: 50, offset: 0 }, signal),
            );
            if (signal?.aborted || activeUserIdRef.current !== expectedUserId) return;
            setCodeExperiments(res.items.filter((item) => item.kind === 'code'));
          } catch (err) {
            if (signal?.aborted || activeUserIdRef.current !== expectedUserId) return;
            setCodeError(
              err instanceof Error ? err.message : 'Unable to load saved code experiments.',
            );
          } finally {
            if (!signal?.aborted) setCodeLoading(false);
          }
        })(),
        (async () => {
          try {
            const res = await withAccessToken((token) =>
              defaultSimulationApi.listSimulationRuns(token, { limit: 10, offset: 0 }, signal),
            );
            if (signal?.aborted || activeUserIdRef.current !== expectedUserId) return;
            setRecentRuns(res.items);
          } catch {
            // Keep non-blocking when older test stubs mock only /me/artifacts.
          } finally {
            if (!signal?.aborted) setRunsLoading(false);
          }
        })(),
      ]);
    },
    [isAuthenticated, user, withAccessToken],
  );

  // Immediately invalidate cached private workspace artifacts & runs when user changes.
  useEffect(() => {
    const nextUid = isAuthenticated && user ? user.id : null;
    if (activeUserIdRef.current !== nextUid) {
      activeUserIdRef.current = nextUid;
      setCircuits([]);
      setCodeExperiments([]);
      setRecentRuns([]);
      setCircuitsError(null);
      setCodeError(null);
    }
    if (!nextUid) {
      setCircuitsLoading(false);
      setCodeLoading(false);
      setRunsLoading(false);
      return;
    }
    const controller = new AbortController();
    void loadWorkspaceData(controller.signal);
    return () => controller.abort();
  }, [isAuthenticated, user, loadWorkspaceData]);

  if (!user) {
    return null;
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await logout();
      setCircuits([]);
      setCodeExperiments([]);
      setRecentRuns([]);
      pushToast({
        title: 'Signed out',
        description: 'Your active session has been closed across tabs.',
        tone: 'info',
      });
      navigate('/auth/login', { replace: true });
    } catch {
      setCircuits([]);
      setCodeExperiments([]);
      setRecentRuns([]);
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

  async function handleRenameSubmit() {
    if (!renameTarget) return;
    const trimmed = renameValue.trim();
    if (!trimmed) {
      setRenameError('Enter a non-empty circuit name.');
      return;
    }
    setRenameBusy(true);
    setRenameError(null);
    try {
      const updated = await withAccessToken((token) =>
        defaultStudioApi.updateCircuitArtifact(token, renameTarget.id, {
          expected_revision: renameTarget.revision,
          name: trimmed,
        }),
      );
      if (renameTarget.kind === 'code') {
        setCodeExperiments((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      } else {
        setCircuits((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      }
      setRenameTarget(null);
      pushToast({
        title: renameTarget.kind === 'code' ? 'Experiment renamed' : 'Circuit renamed',
        description: `Renamed to "${updated.name}".`,
        tone: 'success',
      });
    } catch (err) {
      setRenameError(err instanceof Error ? err.message : 'Unable to rename circuit.');
    } finally {
      setRenameBusy(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      await withAccessToken((token) =>
        defaultStudioApi.deleteCircuitArtifact(token, deleteTarget.id),
      );
      if (deleteTarget.kind === 'code') {
        setCodeExperiments((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      } else {
        setCircuits((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      }
      pushToast({
        title: deleteTarget.kind === 'code' ? 'Experiment deleted' : 'Circuit deleted',
        description: `"${deleteTarget.name}" has been removed.`,
        tone: 'info',
      });
      setDeleteTarget(null);
    } catch (err) {
      pushToast({
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Could not delete circuit.',
        tone: 'danger',
      });
    } finally {
      setDeleteBusy(false);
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
            {/* Saved Quantum Circuits */}
            {circuitsLoading ? (
              <Surface tone="raised" padded="standard" className="flex flex-col gap-3">
                <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.08em] text-[var(--q-coral)] uppercase">
                  <Cpu aria-hidden="true" className="h-4 w-4" />
                  <span>Saved Circuits</span>
                </div>
                <p className="m-0 text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)]">
                  Loading saved quantum circuits…
                </p>
              </Surface>
            ) : circuitsError ? (
              <Surface tone="raised" padded="standard" className="flex flex-col gap-3">
                <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.08em] text-[var(--q-coral)] uppercase">
                  <Cpu aria-hidden="true" className="h-4 w-4" />
                  <span>Saved Circuits</span>
                </div>
                <p className="m-0 text-[length:var(--q-text-body-sm)] text-[var(--q-status-danger)]">
                  {circuitsError}
                </p>
                <div>
                  <Button
                    variant="secondary"
                    size="compact"
                    onClick={() => void loadWorkspaceData()}
                  >
                    Retry
                  </Button>
                </div>
              </Surface>
            ) : circuits.length === 0 ? (
              <EmptyState
                icon={<Cpu aria-hidden="true" className="h-5 w-5" />}
                title="No saved circuits yet"
                description="Build and save quantum circuits in Circuit Studio to reopen, rename, or update them here."
                action={
                  <TextLink to="/studio">
                    Open Circuit Studio
                    <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </TextLink>
                }
              />
            ) : (
              <Surface tone="raised" padded="standard" className="flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.08em] text-[var(--q-coral)] uppercase">
                    <Cpu aria-hidden="true" className="h-4 w-4" />
                    <span>Saved Circuits ({circuits.length})</span>
                  </div>
                  <TextLink to="/studio" subtle className="font-mono text-xs">
                    New →
                  </TextLink>
                </div>

                <ul className="m-0 list-none divide-y divide-[var(--q-border-subtle)] p-0">
                  {circuits.map((art) => (
                    <li key={art.id} className="space-y-2 py-2.5 first:pt-0 last:pb-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <TextLink
                            to={`/studio/circuits/${art.id}`}
                            className="block truncate font-sans text-sm font-medium text-[var(--q-text-primary)]"
                          >
                            {art.name}
                          </TextLink>
                          <p className="m-0 mt-0.5 font-mono text-[11px] text-[var(--q-text-tertiary)]">
                            {art.summary
                              ? `${art.summary.num_qubits}q · ${art.summary.gate_count} gates · ${art.summary.measurement_count} meas · rev ${art.revision}`
                              : `IR v${art.schema_version} · rev ${art.revision}`}{' '}
                            · {formatUpdatedAt(art.updated_at)}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <TextLink to={`/studio/circuits/${art.id}`} className="font-mono text-xs">
                          Open
                        </TextLink>
                        <button
                          type="button"
                          onClick={() => {
                            setRenameTarget(art);
                            setRenameValue(art.name);
                            setRenameError(null);
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 font-mono text-xs text-[var(--q-text-secondary)] hover:bg-[var(--q-surface-interactive)] hover:text-[var(--q-text-primary)]"
                          aria-label={`Rename ${art.name}`}
                        >
                          <Pencil aria-hidden="true" className="h-3 w-3" />
                          Rename
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(art)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 font-mono text-xs text-[var(--q-status-danger)] hover:bg-[var(--q-status-danger-bg)]"
                          aria-label={`Delete ${art.name}`}
                        >
                          <Trash2 aria-hidden="true" className="h-3 w-3" />
                          Delete
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </Surface>
            )}

            {/* Saved Code Lab Experiments */}
            {codeLoading ? (
              <Surface tone="raised" padded="standard" className="flex flex-col gap-3">
                <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.08em] text-[var(--q-sea-green)] uppercase">
                  <Code2 aria-hidden="true" className="h-4 w-4" />
                  <span>Saved Code Experiments</span>
                </div>
                <p className="m-0 text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)]">
                  Loading saved code experiments…
                </p>
              </Surface>
            ) : codeError ? (
              <Surface tone="raised" padded="standard" className="flex flex-col gap-3">
                <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.08em] text-[var(--q-sea-green)] uppercase">
                  <Code2 aria-hidden="true" className="h-4 w-4" />
                  <span>Saved Code Experiments</span>
                </div>
                <p className="m-0 text-[length:var(--q-text-body-sm)] text-[var(--q-status-danger)]">
                  {codeError}
                </p>
                <div>
                  <Button
                    variant="secondary"
                    size="compact"
                    onClick={() => void loadWorkspaceData()}
                  >
                    Retry
                  </Button>
                </div>
              </Surface>
            ) : codeExperiments.length === 0 ? (
              <EmptyState
                icon={<Code2 aria-hidden="true" className="h-5 w-5" />}
                title="No saved code experiments yet"
                description="Save Python Qiskit-subset programs in Code Lab to reopen, simulate, rename, or update them here."
                action={
                  <TextLink to="/code-lab">
                    Open Code Lab
                    <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </TextLink>
                }
              />
            ) : (
              <Surface tone="raised" padded="standard" className="flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.08em] text-[var(--q-sea-green)] uppercase">
                    <Code2 aria-hidden="true" className="h-4 w-4" />
                    <span>Saved Code ({codeExperiments.length})</span>
                  </div>
                  <TextLink to="/code-lab" subtle className="font-mono text-xs">
                    New →
                  </TextLink>
                </div>

                <ul className="m-0 list-none divide-y divide-[var(--q-border-subtle)] p-0">
                  {codeExperiments.map((exp) => (
                    <li key={exp.id} className="space-y-2 py-2.5 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <TextLink
                          to={`/code-lab/experiments/${exp.id}`}
                          className="block truncate font-sans text-sm font-medium text-[var(--q-text-primary)]"
                        >
                          {exp.name}
                        </TextLink>
                        <p className="m-0 mt-0.5 font-mono text-[11px] text-[var(--q-text-tertiary)]">
                          {exp.summary
                            ? `${exp.summary.num_qubits}q · ${exp.summary.gate_count} gates · rev ${exp.revision}`
                            : `Subset v${exp.schema_version} · rev ${exp.revision}`}{' '}
                          · {formatUpdatedAt(exp.updated_at)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <TextLink
                          to={`/code-lab/experiments/${exp.id}`}
                          className="font-mono text-xs"
                        >
                          Open
                        </TextLink>
                        <button
                          type="button"
                          onClick={() => {
                            setRenameTarget(exp);
                            setRenameValue(exp.name);
                            setRenameError(null);
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 font-mono text-xs text-[var(--q-text-secondary)] hover:bg-[var(--q-surface-interactive)] hover:text-[var(--q-text-primary)]"
                          aria-label={`Rename ${exp.name}`}
                        >
                          <Pencil aria-hidden="true" className="h-3 w-3" />
                          Rename
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(exp)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 font-mono text-xs text-[var(--q-status-danger)] hover:bg-[var(--q-status-danger-bg)]"
                          aria-label={`Delete ${exp.name}`}
                        >
                          <Trash2 aria-hidden="true" className="h-3 w-3" />
                          Delete
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </Surface>
            )}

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

          {!runsLoading && recentRuns.length > 0 && (
            <Surface tone="raised" padded="standard" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.08em] text-[var(--q-sea-green)] uppercase">
                  <FlaskConical aria-hidden="true" className="h-4 w-4" />
                  <span>Recent Simulation Runs ({recentRuns.length})</span>
                </div>
                <TextLink to="/code-lab" subtle className="font-mono text-xs">
                  Code Lab →
                </TextLink>
              </div>
              <ul className="m-0 list-none divide-y divide-[var(--q-border-subtle)] p-0">
                {recentRuns.slice(0, 6).map((run) => (
                  <li
                    key={run.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        tone={
                          run.status === 'succeeded'
                            ? 'success'
                            : run.status === 'failed'
                              ? 'danger'
                              : run.status === 'timed_out'
                                ? 'warning'
                                : 'info'
                        }
                      >
                        {run.status}
                      </Badge>
                      <span className="font-mono text-[var(--q-text-primary)]">
                        {run.input_type === 'qiskit_subset' ? 'Code Lab' : 'Circuit Studio'} ·{' '}
                        {run.execution_mode}
                        {run.requested_shots ? ` · ${run.requested_shots} shots` : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-mono text-[11px] text-[var(--q-text-tertiary)]">
                        {run.duration_ms !== null ? `${run.duration_ms.toFixed(1)} ms · ` : ''}
                        {formatUpdatedAt(run.created_at)}
                      </span>
                      <TextLink to={`/visualize/${run.id}`} subtle className="font-mono text-xs">
                        Visualize →
                      </TextLink>
                    </div>
                  </li>
                ))}
              </ul>
            </Surface>
          )}
        </div>
      </Stack>

      <Dialog
        open={renameTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRenameTarget(null);
        }}
        title="Rename saved circuit"
        description="Update the circuit title stored in your personal workspace."
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenameTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={renameBusy}
              loadingLabel="Saving…"
              onClick={() => void handleRenameSubmit()}
            >
              Save name
            </Button>
          </>
        }
      >
        <div className="space-y-2">
          <label
            htmlFor="workspace-rename-input"
            className="block font-mono text-xs text-[var(--q-text-secondary)]"
          >
            Circuit name
          </label>
          <Input
            id="workspace-rename-input"
            aria-label="New circuit name"
            value={renameValue}
            maxLength={120}
            onChange={(e) => setRenameValue(e.target.value)}
          />
          {renameError && (
            <p role="alert" className="m-0 text-xs text-[var(--q-status-danger)]">
              {renameError}
            </p>
          )}
        </div>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={`Delete "${deleteTarget?.name ?? 'circuit'}"?`}
        description="This permanently removes the saved circuit from your workspace and cannot be undone."
        confirmLabel={deleteBusy ? 'Deleting…' : 'Delete circuit'}
        confirmVariant="destructive"
        onConfirm={() => void handleDeleteConfirm()}
      />
    </section>
  );
}
