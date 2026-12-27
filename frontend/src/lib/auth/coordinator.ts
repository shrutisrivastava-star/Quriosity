import { ApiClientError } from '../api/client';
import { defaultAuthApi } from './authApi';
import { AuthCoordinationError, type AuthBroadcastMessage, type AuthSessionData } from './types';

export const REFRESH_LOCK_NAME = 'quriosity_refresh_lock';
export const REFRESH_GENERATION_KEY = 'auth_refresh_generation';
export const AUTH_CHANNEL_NAME = 'quriosity_auth';
const DEFAULT_LOCK_TIMEOUT_MS = 10_000;

export interface BroadcastChannelLike {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void;
  removeEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void;
  close(): void;
}

export interface LocksLike {
  request<T>(
    name: string,
    options: { mode?: 'exclusive' | 'shared'; signal?: AbortSignal },
    callback: () => Promise<T>,
  ): Promise<T>;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface AuthCoordinatorDependencies {
  authApi?: typeof defaultAuthApi;
  locks?: LocksLike | null;
  storage?: StorageLike | null;
  createChannel?: () => BroadcastChannelLike | null;
  lockTimeoutMs?: number;
}

function isBroadcastMessage(value: unknown): value is AuthBroadcastMessage {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.generation !== 'number' ||
    !Number.isInteger(candidate.generation) ||
    candidate.generation < 0
  ) {
    return false;
  }
  return (
    candidate.type === 'AUTH_REFRESH_COMPLETED' ||
    candidate.type === 'AUTH_SESSION_REVOKED' ||
    candidate.type === 'AUTH_SESSION_EXPIRED'
  );
}

const REVOKED_CODES = new Set([
  'AUTH_TOKEN_REPLAY_DETECTED',
  'AUTH_SESSION_REVOKED',
  'AUTH_TOKEN_REVOKED',
]);

const EXPIRED_OR_MISSING_CODES = new Set(['AUTH_TOKEN_EXPIRED', 'AUTH_COOKIE_MISSING']);

export function createAuthCoordinator(deps: AuthCoordinatorDependencies = {}) {
  const authApi = deps.authApi ?? defaultAuthApi;
  const lockTimeoutMs = deps.lockTimeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS;

  const getLocks = (): LocksLike | null => {
    if (deps.locks !== undefined) {
      return deps.locks;
    }
    if (typeof navigator !== 'undefined' && navigator.locks) {
      return navigator.locks as unknown as LocksLike;
    }
    return null;
  };

  const getStorage = (): StorageLike | null => {
    if (deps.storage !== undefined) {
      return deps.storage;
    }
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage;
      }
    } catch {
      return null;
    }
    return null;
  };

  const openChannel = (): BroadcastChannelLike | null => {
    if (deps.createChannel) {
      return deps.createChannel();
    }
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        return new BroadcastChannel(AUTH_CHANNEL_NAME);
      }
    } catch {
      return null;
    }
    return null;
  };

  // Module-scoped monotonic watermark acts cleanly alongside localStorage and filters stale broadcasts.
  let memoryGeneration = 0;
  let lastBroadcastGeneration = 0;

  function readGeneration(): number {
    const storage = getStorage();
    if (!storage) {
      return memoryGeneration;
    }
    try {
      const raw = storage.getItem(REFRESH_GENERATION_KEY);
      if (raw === null) {
        return memoryGeneration;
      }
      const parsed = Number.parseInt(raw, 10);
      if (!Number.isFinite(parsed) || parsed < 0) {
        return memoryGeneration;
      }
      if (parsed > memoryGeneration) {
        memoryGeneration = parsed;
      }
      return memoryGeneration;
    } catch {
      return memoryGeneration;
    }
  }

  function advanceGeneration(): number {
    const next = readGeneration() + 1;
    memoryGeneration = next;
    lastBroadcastGeneration = Math.max(lastBroadcastGeneration, next);
    const storage = getStorage();
    if (storage) {
      try {
        storage.setItem(REFRESH_GENERATION_KEY, String(next));
      } catch {
        // Storage quota/privacy block should not crash lock-serialized coordination; memory watermark remains monotonic.
      }
    }
    return next;
  }

  function postBroadcast(
    channel: BroadcastChannelLike | null,
    message: AuthBroadcastMessage,
  ): void {
    if (!channel) {
      return;
    }
    try {
      // Strictly non-secret signal: only message type and monotonic generation.
      channel.postMessage({ type: message.type, generation: message.generation });
    } catch {
      // Ignore closed/blocked BroadcastChannel silently.
    }
  }

  async function withExclusiveLock<T>(operation: () => Promise<T>): Promise<T> {
    const locks = getLocks();
    if (!locks || typeof locks.request !== 'function') {
      throw new AuthCoordinationError(
        'LOCKS_UNAVAILABLE',
        'Browser multi-tab lock coordination is unavailable. Please sign in again.',
      );
    }

    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => {
      controller.abort();
    }, lockTimeoutMs);

    try {
      return await locks.request(
        REFRESH_LOCK_NAME,
        { mode: 'exclusive', signal: controller.signal },
        operation,
      );
    } catch (error) {
      if (error instanceof AuthCoordinationError) {
        throw error;
      }
      if (
        controller.signal.aborted ||
        (error instanceof DOMException && error.name === 'AbortError')
      ) {
        throw new AuthCoordinationError(
          'LOCK_TIMEOUT',
          'Session coordination timed out across browser tabs. Please retry.',
          error,
        );
      }
      throw new AuthCoordinationError(
        'LOCKS_UNAVAILABLE',
        'Unable to coordinate session refresh safely across tabs.',
        error,
      );
    } finally {
      globalThis.clearTimeout(timer);
    }
  }

  function classifyAuthHttpError(
    error: ApiClientError,
    channel: BroadcastChannelLike | null,
    isRefreshOperation: boolean,
  ): AuthCoordinationError {
    const status = error.status ?? 0;
    const code = error.code ?? '';

    if (status === 401 && REVOKED_CODES.has(code)) {
      const nextGen = advanceGeneration();
      postBroadcast(channel, { type: 'AUTH_SESSION_REVOKED', generation: nextGen });
      return new AuthCoordinationError(
        'SESSION_REVOKED',
        'Your session was signed out or revoked. Please sign in again.',
        error,
      );
    }

    if (
      status === 401 &&
      (EXPIRED_OR_MISSING_CODES.has(code) || code === 'AUTH_ACCOUNT_INACTIVE')
    ) {
      const nextGen = advanceGeneration();
      postBroadcast(channel, { type: 'AUTH_SESSION_EXPIRED', generation: nextGen });
      return new AuthCoordinationError(
        'SESSION_EXPIRED',
        'Your session expired. Please sign in again to continue.',
        error,
      );
    }

    if (status === 503) {
      return new AuthCoordinationError(
        'SERVICE_UNAVAILABLE',
        'Authentication service is temporarily unavailable.',
        error,
      );
    }

    if (isRefreshOperation) {
      // Ambiguous 5xx, network disconnect, or timeout after /refresh might have already committed rotation on Neon.
      // Never automatically retry with an old refresh cookie.
      return new AuthCoordinationError(
        'AMBIGUOUS_REFRESH_FAILURE',
        'Unable to confirm session renewal due to a network or server interruption. Please sign in again.',
        error,
      );
    }

    return new AuthCoordinationError(
      'SERVICE_UNAVAILABLE',
      'Unable to synchronize session right now.',
      error,
    );
  }

  async function bootstrapSession(): Promise<AuthSessionData | null> {
    const locks = getLocks();

    const runSync = async (): Promise<AuthSessionData | null> => {
      try {
        return await authApi.sessionToken();
      } catch (error) {
        if (error instanceof ApiClientError && error.kind === 'http' && error.status === 401) {
          return null;
        }
        if (error instanceof ApiClientError && error.kind === 'http' && error.status === 503) {
          throw new AuthCoordinationError(
            'SERVICE_UNAVAILABLE',
            'Database service is temporarily unavailable.',
            error,
          );
        }
        throw new AuthCoordinationError(
          'SERVICE_UNAVAILABLE',
          'Unable to verify current session status.',
          error,
        );
      }
    };

    // Bootstrap uses /session-token (read-only cookie validation, zero rotation).
    // Serialize under Web Lock whenever available so we never race an active refresh.
    if (locks && typeof locks.request === 'function') {
      return withExclusiveLock(runSync);
    }
    return runSync();
  }

  async function synchronizeTab(channel: BroadcastChannelLike | null): Promise<AuthSessionData> {
    return withExclusiveLock(async () => {
      try {
        return await authApi.sessionToken();
      } catch (error) {
        if (error instanceof ApiClientError) {
          throw classifyAuthHttpError(error, channel, false);
        }
        throw new AuthCoordinationError(
          'SERVICE_UNAVAILABLE',
          'Unable to synchronize session.',
          error,
        );
      }
    });
  }

  async function coordinateRefresh(options: {
    getCurrentSession: () => AuthSessionData | null;
    isCurrentSessionFresh: () => boolean;
    channel: BroadcastChannelLike | null;
  }): Promise<AuthSessionData> {
    const observedGen = readGeneration();

    return withExclusiveLock(async () => {
      // Re-check in-memory state after acquiring lock; another tab or listener may have updated it.
      const existing = options.getCurrentSession();
      if (existing && options.isCurrentSessionFresh()) {
        return existing;
      }

      const currentGen = readGeneration();
      if (currentGen > observedGen) {
        // Another tab completed a refresh while we waited for the lock -> synchronize without rotating again!
        try {
          return await authApi.sessionToken();
        } catch (error) {
          if (error instanceof ApiClientError) {
            throw classifyAuthHttpError(error, options.channel, false);
          }
          throw new AuthCoordinationError(
            'AMBIGUOUS_REFRESH_FAILURE',
            'Unable to verify renewed session. Please sign in again.',
            error,
          );
        }
      }

      // Elected tab performs single-use atomic rotation on the backend.
      try {
        const refreshed = await authApi.refresh();
        const nextGen = advanceGeneration();
        postBroadcast(options.channel, { type: 'AUTH_REFRESH_COMPLETED', generation: nextGen });
        return refreshed;
      } catch (error) {
        if (error instanceof ApiClientError) {
          throw classifyAuthHttpError(error, options.channel, true);
        }
        throw new AuthCoordinationError(
          'AMBIGUOUS_REFRESH_FAILURE',
          'Session renewal failed ambiguously. Please sign in again.',
          error,
        );
      }
    });
  }

  async function notifyLoggedIn(channel: BroadcastChannelLike | null): Promise<void> {
    const nextGen = advanceGeneration();
    postBroadcast(channel, { type: 'AUTH_REFRESH_COMPLETED', generation: nextGen });
  }

  async function coordinateLogout(channel: BroadcastChannelLike | null): Promise<void> {
    try {
      await authApi.logout();
    } finally {
      const nextGen = advanceGeneration();
      postBroadcast(channel, { type: 'AUTH_SESSION_REVOKED', generation: nextGen });
    }
  }

  function subscribe(handlers: {
    onRefreshCompleted: (generation: number) => void;
    onSessionEnded: (reason: 'revoked' | 'expired', generation: number) => void;
  }): { channel: BroadcastChannelLike | null; unsubscribe: () => void } {
    const channel = openChannel();
    if (!channel) {
      return { channel: null, unsubscribe: () => undefined };
    }

    const listener = (event: MessageEvent<unknown>) => {
      if (!isBroadcastMessage(event.data)) {
        return;
      }
      const msg = event.data;
      if (msg.generation <= lastBroadcastGeneration) {
        return;
      }
      lastBroadcastGeneration = msg.generation;
      if (msg.generation > memoryGeneration) {
        memoryGeneration = msg.generation;
      }
      if (msg.type === 'AUTH_REFRESH_COMPLETED') {
        handlers.onRefreshCompleted(msg.generation);
      } else if (msg.type === 'AUTH_SESSION_REVOKED') {
        handlers.onSessionEnded('revoked', msg.generation);
      } else if (msg.type === 'AUTH_SESSION_EXPIRED') {
        handlers.onSessionEnded('expired', msg.generation);
      }
    };

    channel.addEventListener('message', listener);
    return {
      channel,
      unsubscribe: () => {
        channel.removeEventListener('message', listener);
        channel.close();
      },
    };
  }

  return {
    openChannel,
    readGeneration,
    advanceGeneration,
    bootstrapSession,
    synchronizeTab,
    coordinateRefresh,
    notifyLoggedIn,
    coordinateLogout,
    subscribe,
  };
}
