import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { ApiClientError } from '../lib/api/client';
import { fetchLiveness, fetchReadiness } from '../lib/api/health';
import type { DependencyCheck, ReadinessData } from '../lib/api/health';
import {
  Badge,
  Button,
  EyebrowLabel,
  StatusIndicator,
  Surface,
  TechnicalLabel,
  type StatusKind,
} from './ui';

export type ConnectionState =
  | { phase: 'pending' }
  | {
      phase: 'connected';
      service: string;
      requestId: string;
      readinessStatus: ReadinessData['status'] | 'unknown';
      databaseStatus: DependencyCheck['status'] | 'unknown';
      databaseRequired: boolean | null;
      databaseDetail: string | null;
      databaseLatencyMs: number | null;
    }
  | {
      phase: 'unavailable';
      reason: string;
      kind: ApiClientError['kind'] | 'unknown';
    };

function formatDatabaseStatus(status: DependencyCheck['status'] | 'unknown'): string {
  switch (status) {
    case 'ok':
      return 'Database ready';
    case 'unavailable':
      return 'Database unavailable';
    case 'not_configured':
      return 'Database not configured';
    default:
      return 'Status unknown';
  }
}

export function BackendStatusPanel() {
  const [state, setState] = useState<ConnectionState>({ phase: 'pending' });
  const abortRef = useRef<AbortController | null>(null);

  const checkBackend = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setState({ phase: 'pending' });

    try {
      const liveEnvelope = await fetchLiveness(controller.signal);
      if (controller.signal.aborted || liveEnvelope.data === null) {
        return;
      }

      let readinessStatus: ReadinessData['status'] | 'unknown' = 'unknown';
      let databaseStatus: DependencyCheck['status'] | 'unknown' = 'unknown';
      let databaseRequired: boolean | null = null;
      let databaseDetail: string | null = null;
      let databaseLatencyMs: number | null = null;

      try {
        const readyEnvelope = await fetchReadiness(controller.signal);
        if (readyEnvelope.data) {
          readinessStatus = readyEnvelope.data.status;
          const dbCheck = readyEnvelope.data.dependencies.database;
          if (dbCheck) {
            databaseStatus = dbCheck.status;
            databaseRequired = dbCheck.required;
            databaseDetail = dbCheck.detail ?? null;
            databaseLatencyMs = dbCheck.latency_ms ?? null;
          }
        }
      } catch (readyError) {
        if (readyError instanceof ApiClientError && readyError.kind === 'aborted') {
          return;
        }
        databaseDetail =
          readyError instanceof ApiClientError
            ? readyError.message
            : 'Readiness details could not be retrieved.';
      }

      if (!controller.signal.aborted) {
        setState({
          phase: 'connected',
          service: liveEnvelope.data.service,
          requestId: liveEnvelope.meta.request_id,
          readinessStatus,
          databaseStatus,
          databaseRequired,
          databaseDetail,
          databaseLatencyMs,
        });
      }
    } catch (error) {
      if (error instanceof ApiClientError && error.kind === 'aborted') {
        return;
      }
      const message =
        error instanceof ApiClientError ? error.message : 'Unable to verify backend connectivity.';
      const kind = error instanceof ApiClientError ? error.kind : 'unknown';

      if (!controller.signal.aborted) {
        setState({ phase: 'unavailable', reason: message, kind });
      }
    }
  }, []);

  useEffect(() => {
    void checkBackend();
    return () => {
      abortRef.current?.abort();
    };
  }, [checkBackend]);

  let statusKind: StatusKind = 'pending';
  let statusLabel = 'Checking backend…';

  if (state.phase === 'unavailable') {
    statusKind = 'error';
    statusLabel =
      state.kind === 'network' || state.kind === 'timeout'
        ? 'Network unavailable'
        : 'Backend unavailable';
  } else if (state.phase === 'connected') {
    if (state.readinessStatus === 'not_ready') {
      statusKind = 'error';
      statusLabel = 'API not ready';
    } else if (state.databaseStatus === 'unavailable') {
      statusKind = 'warning';
      statusLabel = 'API connected';
    } else {
      statusKind = 'ok';
      statusLabel = 'API connected';
    }
  }

  return (
    <Surface
      aria-label="Development backend diagnostics"
      role="region"
      tone="raised"
      padded="standard"
      className="mt-10"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <EyebrowLabel>Development diagnostics</EyebrowLabel>
            <Badge tone="neutral">Live probe</Badge>
          </div>
          <div className="mt-2.5" role="status" aria-live="polite">
            <StatusIndicator status={statusKind} label={statusLabel} />
          </div>
        </div>

        <Button
          variant="secondary"
          size="compact"
          loading={state.phase === 'pending'}
          loadingLabel="Checking…"
          onClick={() => void checkBackend()}
          leadingIcon={<RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />}
        >
          Retry connection
        </Button>
      </div>

      <dl className="mt-5 grid gap-3 border-t border-[var(--q-border-subtle)] pt-4 text-[length:var(--q-text-body-sm)] sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <dt>
            <TechnicalLabel muted>API liveness</TechnicalLabel>
          </dt>
          <dd className="mt-1 font-mono text-xs text-[var(--q-text-primary)]">
            {state.phase === 'connected'
              ? 'Alive (GET /api/v1/health/live)'
              : state.phase === 'pending'
                ? 'Checking…'
                : 'Unavailable'}
          </dd>
        </div>

        {state.phase === 'connected' && (
          <>
            <div>
              <dt>
                <TechnicalLabel muted>API readiness</TechnicalLabel>
              </dt>
              <dd
                className={
                  state.readinessStatus === 'not_ready'
                    ? 'mt-1 font-mono text-xs text-[var(--q-status-danger)]'
                    : 'mt-1 font-mono text-xs text-[var(--q-status-success)]'
                }
              >
                {state.readinessStatus === 'ready'
                  ? 'Ready'
                  : state.readinessStatus === 'not_ready'
                    ? 'Not ready (HTTP 503)'
                    : 'Unknown'}
              </dd>
            </div>

            <div>
              <dt>
                <TechnicalLabel muted>Service</TechnicalLabel>
              </dt>
              <dd className="mt-1 font-mono text-xs text-[var(--q-text-primary)]">
                {state.service}
              </dd>
            </div>

            <div>
              <dt>
                <TechnicalLabel muted>Database connectivity</TechnicalLabel>
              </dt>
              <dd
                className={
                  state.databaseStatus === 'ok'
                    ? 'mt-1 font-mono text-xs text-[var(--q-status-success)]'
                    : state.databaseStatus === 'unavailable'
                      ? 'mt-1 font-mono text-xs text-[var(--q-status-danger)]'
                      : 'mt-1 font-mono text-xs text-[var(--q-sea-green)]'
                }
              >
                {formatDatabaseStatus(state.databaseStatus)}
              </dd>
            </div>

            <div>
              <dt>
                <TechnicalLabel muted>Database requirement</TechnicalLabel>
              </dt>
              <dd className="mt-1 font-mono text-xs text-[var(--q-text-secondary)]">
                {state.databaseRequired === null
                  ? 'Unknown'
                  : state.databaseRequired
                    ? 'Required'
                    : 'Optional'}
              </dd>
            </div>

            <div>
              <dt>
                <TechnicalLabel muted>Check timing / Request ID</TechnicalLabel>
              </dt>
              <dd className="mt-1 break-all font-mono text-xs text-[var(--q-text-secondary)]">
                {state.databaseLatencyMs !== null ? `${state.databaseLatencyMs} ms · ` : ''}
                {state.requestId}
              </dd>
            </div>
          </>
        )}

        {state.phase === 'unavailable' && (
          <div className="sm:col-span-2">
            <dt className="font-mono text-[11px] tracking-[0.08em] text-[var(--q-status-danger)] uppercase">
              Reason ({state.kind})
            </dt>
            <dd className="mt-1 text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)]">
              {state.reason}
            </dd>
          </div>
        )}

        {state.phase === 'pending' && (
          <div>
            <dt>
              <TechnicalLabel muted>Status</TechnicalLabel>
            </dt>
            <dd className="mt-1 text-xs text-[var(--q-text-secondary)]">
              Waiting for live API response…
            </dd>
          </div>
        )}
      </dl>

      {state.phase === 'connected' && state.databaseDetail && (
        <p className="mt-3 text-[length:var(--q-text-caption)] text-[var(--q-text-tertiary)]">
          {state.databaseDetail}
        </p>
      )}
    </Surface>
  );
}
