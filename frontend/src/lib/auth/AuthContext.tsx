import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { clearGuestStudioDraft } from '../../features/studio/draftStorage';
import { ApiClientError } from '../api/client';
import { defaultAuthApi } from './authApi';
import { createAuthCoordinator, type BroadcastChannelLike } from './coordinator';
import {
  AuthCoordinationError,
  type AuthSessionData,
  type AuthStatus,
  type LoginRequest,
  type RegisterRequest,
} from './types';
import { AuthContext, type AuthContextValue } from './useAuth';

const REFRESH_BUFFER_MS = 90_000;

export interface AuthProviderProps {
  children: ReactNode;
  coordinator?: ReturnType<typeof createAuthCoordinator>;
  authApi?: typeof defaultAuthApi;
}

export function AuthProvider({
  children,
  coordinator: injectedCoordinator,
  authApi = defaultAuthApi,
}: AuthProviderProps) {
  const coordinator = useMemo(
    () => injectedCoordinator ?? createAuthCoordinator({ authApi }),
    [injectedCoordinator, authApi],
  );

  // Access token stays in JavaScript memory only (never localStorage/sessionStorage/IndexedDB).
  const [session, setSession] = useState<AuthSessionData | null>(null);
  const [status, setStatus] = useState<AuthStatus>('initializing');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const sessionRef = useRef<AuthSessionData | null>(null);
  const expiresAtMsRef = useRef<number>(0);
  const channelRef = useRef<BroadcastChannelLike | null>(null);

  const applySession = useCallback((next: AuthSessionData) => {
    sessionRef.current = next;
    expiresAtMsRef.current = Date.now() + next.expires_in * 1000;
    setSession(next);
    setStatus('authenticated');
    setErrorMessage(null);
  }, []);

  const clearSessionState = useCallback((nextStatus: AuthStatus, message: string | null) => {
    sessionRef.current = null;
    expiresAtMsRef.current = 0;
    setSession(null);
    setStatus(nextStatus);
    setErrorMessage(message);
  }, []);

  const runBootstrap = useCallback(async () => {
    setStatus('initializing');
    try {
      const restored = await coordinator.bootstrapSession();
      if (restored) {
        applySession(restored);
      } else {
        clearSessionState('guest', null);
      }
    } catch (error) {
      if (error instanceof AuthCoordinationError && error.code === 'SERVICE_UNAVAILABLE') {
        clearSessionState('service_unavailable', error.message);
        return;
      }
      clearSessionState('guest', null);
    }
  }, [applySession, clearSessionState, coordinator]);

  useEffect(() => {
    let mounted = true;
    const { channel, unsubscribe } = coordinator.subscribe({
      onRefreshCompleted: () => {
        void (async () => {
          try {
            const synchronized = await coordinator.synchronizeTab(channelRef.current);
            if (mounted) {
              applySession(synchronized);
            }
          } catch (error) {
            if (!mounted) {
              return;
            }
            if (error instanceof AuthCoordinationError) {
              clearSessionState(
                error.code === 'SERVICE_UNAVAILABLE' ? 'service_unavailable' : 'session_expired',
                error.message,
              );
            }
          }
        })();
      },
      onSessionEnded: (reason) => {
        if (!mounted) {
          return;
        }
        clearGuestStudioDraft();
        clearSessionState(
          reason === 'revoked' ? 'guest' : 'session_expired',
          reason === 'revoked'
            ? 'You were signed out in another tab.'
            : 'Your session expired. Please sign in again.',
        );
      },
    });
    channelRef.current = channel;

    void runBootstrap();

    return () => {
      mounted = false;
      channelRef.current = null;
      unsubscribe();
    };
  }, [applySession, clearSessionState, coordinator, runBootstrap]);

  const refreshSession = useCallback(
    async (rejectedAccessToken?: string): Promise<AuthSessionData> => {
      try {
        const refreshed = await coordinator.coordinateRefresh({
          getCurrentSession: () => sessionRef.current,
          isCurrentSessionFresh: () =>
            sessionRef.current !== null &&
            sessionRef.current.access_token !== rejectedAccessToken &&
            Date.now() + REFRESH_BUFFER_MS < expiresAtMsRef.current,
          channel: channelRef.current,
        });
        applySession(refreshed);
        return refreshed;
      } catch (error) {
        const nextStatus: AuthStatus =
          error instanceof AuthCoordinationError && error.code === 'SERVICE_UNAVAILABLE'
            ? 'service_unavailable'
            : 'session_expired';
        const message =
          error instanceof Error
            ? error.message
            : 'Your session could not be renewed. Please sign in again.';
        clearSessionState(nextStatus, message);
        throw error;
      }
    },
    [applySession, clearSessionState, coordinator],
  );

  // Proactive background refresh before short-lived JWT expires.
  useEffect(() => {
    if (status !== 'authenticated' || !session) {
      return;
    }
    const leadMs = Math.min(REFRESH_BUFFER_MS, Math.floor((session.expires_in * 1000) / 3));
    const delayMs = Math.max(1_000, session.expires_in * 1000 - leadMs);
    const timer = globalThis.setTimeout(() => {
      void refreshSession().catch(() => {
        // State transition and recoverable error message are handled inside refreshSession().
      });
    }, delayMs);
    return () => globalThis.clearTimeout(timer);
  }, [status, session, refreshSession]);

  const login = useCallback(
    async (payload: LoginRequest): Promise<AuthSessionData> => {
      const next = await authApi.login(payload);
      applySession(next);
      await coordinator.notifyLoggedIn(channelRef.current);
      return next;
    },
    [applySession, authApi, coordinator],
  );

  const register = useCallback(
    async (payload: RegisterRequest): Promise<AuthSessionData> => {
      const next = await authApi.register(payload);
      applySession(next);
      await coordinator.notifyLoggedIn(channelRef.current);
      return next;
    },
    [applySession, authApi, coordinator],
  );

  const logout = useCallback(async (): Promise<void> => {
    clearGuestStudioDraft();
    clearSessionState('guest', null);
    await coordinator.coordinateLogout(channelRef.current);
  }, [clearSessionState, coordinator]);

  const clearError = useCallback(() => {
    setErrorMessage(null);
  }, []);

  const withAccessToken = useCallback(
    async <T,>(operation: (token: string) => Promise<T>): Promise<T> => {
      const activeToken = sessionRef.current?.access_token;
      if (!activeToken) {
        const refreshed = await refreshSession();
        return operation(refreshed.access_token);
      }

      try {
        return await operation(activeToken);
      } catch (error) {
        if (error instanceof ApiClientError && error.kind === 'http' && error.status === 401) {
          // Retry at most once after coordinated single-flight refresh; never loop indefinitely.
          const refreshed = await refreshSession(activeToken);
          return operation(refreshed.access_token);
        }
        throw error;
      }
    },
    [refreshSession],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user: session?.user ?? null,
      accessToken: session?.access_token ?? null,
      isAuthenticated: status === 'authenticated' && session !== null,
      isInitializing: status === 'initializing',
      errorMessage,
      login,
      register,
      logout,
      refreshSession,
      retryBootstrap: runBootstrap,
      clearError,
      withAccessToken,
    }),
    [
      status,
      session,
      errorMessage,
      login,
      register,
      logout,
      refreshSession,
      runBootstrap,
      clearError,
      withAccessToken,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
