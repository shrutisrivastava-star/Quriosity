import { useCallback, useEffect, useRef, useState } from 'react';
import {
  defaultSimulationApi,
  type CreateSimulationRunInput,
  type SimulationRunDetail,
  type SimulationRunSummary,
} from '../../lib/api/simulation';
import { useAuth } from '../../lib/auth/useAuth';

const TERMINAL_STATUSES = new Set(['succeeded', 'failed', 'timed_out', 'cancelled']);

export function isTerminalRunStatus(status: string | undefined | null): boolean {
  return status !== undefined && status !== null && TERMINAL_STATUSES.has(status);
}

export interface UseSimulationRunnerOptions {
  currentSignature: string | null;
  sourceArtifactId?: string | null;
}

export function useSimulationRunner({
  currentSignature,
  sourceArtifactId,
}: UseSimulationRunnerOptions) {
  const { isAuthenticated, user, withAccessToken } = useAuth();
  const [activeRun, setActiveRun] = useState<SimulationRunDetail | null>(null);
  const [submittedSignature, setSubmittedSignature] = useState<string | null>(null);
  const [recentRuns, setRecentRuns] = useState<SimulationRunSummary[]>([]);
  const [recentLoading, setRecentLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const epochRef = useRef(0);
  const prevUserIdRef = useRef<string | null>(user?.id ?? null);
  const activeUserIdRef = useRef<string | null>(user?.id ?? null);
  const pollTimerRef = useRef<number | null>(null);
  const pollAbortRef = useRef<AbortController | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    pollAbortRef.current?.abort();
    pollAbortRef.current = null;
  }, []);

  const clearRunState = useCallback(() => {
    epochRef.current += 1;
    stopPolling();
    setActiveRun(null);
    setSubmittedSignature(null);
    setSubmitError(null);
    setSubmitting(false);
    setCancelling(false);
  }, [stopPolling]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopPolling();
    };
  }, [stopPolling]);

  // Clear active simulation state immediately on logout or account switch.
  useEffect(() => {
    const nextUid = isAuthenticated && user ? user.id : null;
    activeUserIdRef.current = nextUid;
    if (prevUserIdRef.current !== nextUid) {
      clearRunState();
      setRecentRuns([]);
    }
    prevUserIdRef.current = nextUid;
  }, [isAuthenticated, user, clearRunState]);

  const refreshRecentRuns = useCallback(async () => {
    if (!isAuthenticated || !user) {
      setRecentRuns([]);
      return;
    }
    const uid = user.id;
    const myEpoch = epochRef.current;
    setRecentLoading(true);
    try {
      const res = await withAccessToken((token) =>
        defaultSimulationApi.listSimulationRuns(token, {
          sourceArtifactId: sourceArtifactId ?? undefined,
          limit: 10,
          offset: 0,
        }),
      );
      if (!mountedRef.current || activeUserIdRef.current !== uid || myEpoch !== epochRef.current) {
        return;
      }
      setRecentRuns(res.items);
    } catch {
      // Keep recent run list non-blocking.
    } finally {
      if (mountedRef.current) {
        setRecentLoading(false);
      }
    }
  }, [isAuthenticated, user, withAccessToken, sourceArtifactId]);

  const pollRunUntilDone = useCallback(
    (runId: string, uid: string, myEpoch: number, attempt = 0) => {
      stopPolling();
      const delayMs = attempt < 5 ? 450 : 1000;
      pollTimerRef.current = window.setTimeout(async () => {
        if (
          !mountedRef.current ||
          activeUserIdRef.current !== uid ||
          myEpoch !== epochRef.current
        ) {
          return;
        }
        const controller = new AbortController();
        pollAbortRef.current = controller;
        try {
          const detail = await withAccessToken((token) =>
            defaultSimulationApi.getSimulationRun(token, runId, controller.signal),
          );
          if (
            !mountedRef.current ||
            controller.signal.aborted ||
            activeUserIdRef.current !== uid ||
            myEpoch !== epochRef.current
          ) {
            return;
          }
          setActiveRun(detail);
          if (!isTerminalRunStatus(detail.status)) {
            pollRunUntilDone(runId, uid, myEpoch, attempt + 1);
          } else {
            void refreshRecentRuns();
          }
        } catch (err) {
          if (
            !mountedRef.current ||
            controller.signal.aborted ||
            activeUserIdRef.current !== uid ||
            myEpoch !== epochRef.current
          ) {
            return;
          }
          // Transient polling errors retry briefly unless terminal/cancelled
          if (attempt < 15) {
            pollRunUntilDone(runId, uid, myEpoch, attempt + 1);
          } else {
            setSubmitError(
              err instanceof Error ? err.message : 'Lost connection while polling simulation run.',
            );
          }
        }
      }, delayMs);
    },
    [stopPolling, withAccessToken, refreshRecentRuns],
  );

  const submitRun = useCallback(
    async (input: CreateSimulationRunInput, signatureAtSubmit: string | null) => {
      if (!isAuthenticated || !user) {
        setSubmitError('Sign in to execute isolated quantum simulations.');
        return null;
      }
      stopPolling();
      const uid = user.id;
      const myEpoch = ++epochRef.current;
      setSubmitting(true);
      setSubmitError(null);
      setSubmittedSignature(signatureAtSubmit);
      const idempotencyKey =
        input.idempotency_key ||
        (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `run-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

      try {
        const created = await withAccessToken((token) =>
          defaultSimulationApi.createSimulationRun(token, {
            ...input,
            idempotency_key: idempotencyKey,
          }),
        );
        if (
          !mountedRef.current ||
          activeUserIdRef.current !== uid ||
          myEpoch !== epochRef.current
        ) {
          return null;
        }
        setActiveRun(created);
        if (!isTerminalRunStatus(created.status)) {
          pollRunUntilDone(created.id, uid, myEpoch, 0);
        } else {
          void refreshRecentRuns();
        }
        return created;
      } catch (err) {
        if (
          !mountedRef.current ||
          activeUserIdRef.current !== uid ||
          myEpoch !== epochRef.current
        ) {
          return null;
        }
        setSubmitError(err instanceof Error ? err.message : 'Unable to submit simulation run.');
        return null;
      } finally {
        if (mountedRef.current && myEpoch === epochRef.current) {
          setSubmitting(false);
        }
      }
    },
    [isAuthenticated, user, stopPolling, withAccessToken, pollRunUntilDone, refreshRecentRuns],
  );

  const cancelActiveRun = useCallback(async () => {
    if (!isAuthenticated || !user || !activeRun || isTerminalRunStatus(activeRun.status)) {
      return;
    }
    const uid = user.id;
    const myEpoch = epochRef.current;
    setCancelling(true);
    try {
      const updated = await withAccessToken((token) =>
        defaultSimulationApi.cancelSimulationRun(token, activeRun.id),
      );
      if (!mountedRef.current || activeUserIdRef.current !== uid || myEpoch !== epochRef.current) {
        return;
      }
      setActiveRun(updated);
      if (isTerminalRunStatus(updated.status)) {
        stopPolling();
        void refreshRecentRuns();
      }
    } catch (err) {
      if (mountedRef.current) {
        setSubmitError(err instanceof Error ? err.message : 'Unable to cancel simulation run.');
      }
    } finally {
      if (mountedRef.current) {
        setCancelling(false);
      }
    }
  }, [isAuthenticated, user, activeRun, withAccessToken, stopPolling, refreshRecentRuns]);

  const loadRunById = useCallback(
    async (runId: string) => {
      if (!isAuthenticated || !user) return;
      const uid = user.id;
      const myEpoch = epochRef.current;
      try {
        const detail = await withAccessToken((token) =>
          defaultSimulationApi.getSimulationRun(token, runId),
        );
        if (
          !mountedRef.current ||
          activeUserIdRef.current !== uid ||
          myEpoch !== epochRef.current
        ) {
          return;
        }
        setActiveRun(detail);
        setSubmittedSignature(detail.circuit_fingerprint);
        setSubmitError(null);
        if (!isTerminalRunStatus(detail.status)) {
          pollRunUntilDone(detail.id, uid, myEpoch, 0);
        }
      } catch (err) {
        if (mountedRef.current) {
          setSubmitError(err instanceof Error ? err.message : 'Unable to load simulation run.');
        }
      }
    },
    [isAuthenticated, user, withAccessToken, pollRunUntilDone],
  );

  const isResultStale =
    activeRun !== null &&
    submittedSignature !== null &&
    currentSignature !== null &&
    submittedSignature !== currentSignature;

  return {
    activeRun,
    recentRuns,
    recentLoading,
    submitting,
    cancelling,
    submitError,
    isResultStale,
    submitRun,
    cancelActiveRun,
    clearRunState,
    refreshRecentRuns,
    loadRunById,
  };
}
