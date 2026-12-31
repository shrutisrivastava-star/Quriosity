import {
  CheckCircle2,
  Code2,
  Eraser,
  FlaskConical,
  FolderOpen,
  LogIn,
  Play,
  Redo2,
  RotateCcw,
  Save,
  ShieldCheck,
  Undo2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge, Button, Input } from '../../../components/ui';
import { STARTER_EXAMPLES } from '../starterExamples';
import type { StudioSaveStatus } from '../studioReducer';

interface StudioToolbarProps {
  circuitName: string;
  onNameChange: (name: string) => void;
  saveStatus: StudioSaveStatus;
  revision: number | null;
  canUndo: boolean;
  canRedo: boolean;
  hasOperations: boolean;
  isAuthenticated: boolean;
  codePanelOpen: boolean;
  simulationPanelOpen?: boolean;
  openingCodeLab?: boolean;
  loginReturnHref: string;
  onUndo: () => void;
  onRedo: () => void;
  onRequestClear: () => void;
  onRequestReset: () => void;
  onValidate: () => void;
  onToggleCodePanel: () => void;
  onToggleSimulationPanel?: () => void;
  onOpenInCodeLab?: () => void;
  onSave: () => void;
  onBeforeAuthRedirect: () => void;
  onSelectStarter: (exampleId: string) => void;
}

function getSaveBadge(status: StudioSaveStatus, revision: number | null) {
  switch (status) {
    case 'saved':
      return {
        tone: 'success' as const,
        label: revision ? `Saved · rev ${revision}` : 'Saved',
      };
    case 'saving':
      return { tone: 'info' as const, label: 'Saving…' };
    case 'unsaved':
      return { tone: 'warning' as const, label: 'Unsaved changes' };
    case 'save_failed':
      return { tone: 'danger' as const, label: 'Save failed' };
    case 'conflict':
      return { tone: 'danger' as const, label: 'Revision conflict' };
    case 'new':
    default:
      return { tone: 'neutral' as const, label: 'New draft' };
  }
}

export function StudioToolbar({
  circuitName,
  onNameChange,
  saveStatus,
  revision,
  canUndo,
  canRedo,
  hasOperations,
  isAuthenticated,
  codePanelOpen,
  simulationPanelOpen = false,
  openingCodeLab = false,
  loginReturnHref,
  onUndo,
  onRedo,
  onRequestClear,
  onRequestReset,
  onValidate,
  onToggleCodePanel,
  onToggleSimulationPanel,
  onOpenInCodeLab,
  onSave,
  onBeforeAuthRedirect,
  onSelectStarter,
}: StudioToolbarProps) {
  const badge = getSaveBadge(saveStatus, revision);

  return (
    <div
      role="region"
      aria-label="Circuit Studio toolbar"
      className="flex flex-col gap-2.5 rounded-[var(--q-radius-panel)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)]/95 p-3 shadow-sm sm:p-3.5 lg:sticky lg:top-[calc(var(--q-header-h)+0.5rem)] lg:z-20 lg:backdrop-blur-md"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
          <div className="w-full min-w-[200px] sm:w-64">
            <label htmlFor="studio-circuit-name" className="sr-only">
              Circuit name
            </label>
            <Input
              id="studio-circuit-name"
              aria-label="Circuit name"
              value={circuitName}
              maxLength={120}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="Untitled Circuit"
            />
          </div>
          <Badge
            tone={badge.tone}
            icon={
              saveStatus === 'saved' ? (
                <CheckCircle2 aria-hidden="true" className="h-3 w-3" />
              ) : undefined
            }
          >
            {badge.label}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <label htmlFor="studio-starter-select" className="sr-only">
              Load starter circuit example
            </label>
            <FolderOpen aria-hidden="true" className="h-4 w-4 text-[var(--q-text-tertiary)]" />
            <select
              id="studio-starter-select"
              aria-label="Load starter example"
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) {
                  onSelectStarter(e.target.value);
                  e.target.value = '';
                }
              }}
              className="h-[var(--q-control-h-compact)] rounded-[var(--q-radius-small)] border border-[var(--q-border-strong)] bg-[var(--q-surface-base)] px-2.5 font-sans text-xs text-[var(--q-text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--q-coral)]"
            >
              <option value="" disabled>
                Starter examples…
              </option>
              {STARTER_EXAMPLES.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.label}
                </option>
              ))}
            </select>
          </div>

          <Button
            variant="secondary"
            size="compact"
            disabled={!canUndo}
            onClick={onUndo}
            leadingIcon={<Undo2 aria-hidden="true" className="h-3.5 w-3.5" />}
            aria-label="Undo edit"
            title="Undo (Ctrl+Z)"
          >
            Undo
          </Button>
          <Button
            variant="secondary"
            size="compact"
            disabled={!canRedo}
            onClick={onRedo}
            leadingIcon={<Redo2 aria-hidden="true" className="h-3.5 w-3.5" />}
            aria-label="Redo edit"
            title="Redo (Ctrl+Y)"
          >
            Redo
          </Button>
          <Button
            variant="ghost"
            size="compact"
            disabled={!hasOperations}
            onClick={onRequestClear}
            leadingIcon={<Eraser aria-hidden="true" className="h-3.5 w-3.5" />}
          >
            Clear
          </Button>
          <Button
            variant="ghost"
            size="compact"
            onClick={onRequestReset}
            leadingIcon={<RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />}
          >
            Reset
          </Button>
          <Button
            variant="secondary"
            size="compact"
            onClick={onValidate}
            leadingIcon={<ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" />}
          >
            Validate
          </Button>
          <Button
            variant={codePanelOpen ? 'primary' : 'secondary'}
            size="compact"
            onClick={onToggleCodePanel}
            aria-pressed={codePanelOpen}
            leadingIcon={<Code2 aria-hidden="true" className="h-3.5 w-3.5" />}
          >
            Qiskit Code
          </Button>
          {onToggleSimulationPanel && (
            <Button
              variant={simulationPanelOpen ? 'primary' : 'secondary'}
              size="compact"
              onClick={onToggleSimulationPanel}
              aria-pressed={simulationPanelOpen}
              leadingIcon={<Play aria-hidden="true" className="h-3.5 w-3.5" />}
            >
              Simulate
            </Button>
          )}
          {onOpenInCodeLab && (
            <Button
              variant="secondary"
              size="compact"
              loading={openingCodeLab}
              loadingLabel="Opening…"
              onClick={onOpenInCodeLab}
              leadingIcon={<FlaskConical aria-hidden="true" className="h-3.5 w-3.5" />}
            >
              Open in Code Lab
            </Button>
          )}

          {isAuthenticated ? (
            <Button
              variant="primary"
              size="compact"
              loading={saveStatus === 'saving'}
              loadingLabel="Saving…"
              onClick={onSave}
              leadingIcon={<Save aria-hidden="true" className="h-3.5 w-3.5" />}
            >
              Save circuit
            </Button>
          ) : (
            <Link
              to={loginReturnHref}
              onClick={onBeforeAuthRedirect}
              className="inline-flex min-h-[var(--q-control-h-compact)] items-center gap-1.5 rounded-[var(--q-radius-small)] bg-[var(--q-action-primary-bg)] px-3 font-sans text-xs font-medium text-[var(--q-action-primary-fg)] no-underline transition-colors hover:bg-[var(--q-action-primary-hover)] hover:text-[var(--q-action-primary-fg)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--q-coral)]"
            >
              <LogIn aria-hidden="true" className="h-3.5 w-3.5" />
              Sign in to save
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
