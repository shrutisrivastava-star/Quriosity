import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '../lib/api/client';
import type { defaultAuthApi } from '../lib/auth/authApi';
import {
  createAuthCoordinator,
  REFRESH_GENERATION_KEY,
  type BroadcastChannelLike,
  type LocksLike,
  type StorageLike,
} from '../lib/auth/coordinator';
import { AuthCoordinationError, type AuthSessionData } from '../lib/auth/types';

function makeSession(tokenSuffix: string): AuthSessionData {
  return {
    access_token: `access-${tokenSuffix}`,
    token_type: 'Bearer',
    expires_in: 900,
    user: {
      id: 'user-1',
      email: 'ada@quriosity.org',
      display_name: 'Ada Lovelace',
      is_active: true,
      created_at: '2026-12-26T00:00:00Z',
    },
  };
}

class MemoryStorage implements StorageLike {
  private readonly store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  dump(): Record<string, string> {
    return Object.fromEntries(this.store.entries());
  }
}

class SerializedTestLocks implements LocksLike {
  private queue: Promise<void> = Promise.resolve();
  async request<T>(
    _name: string,
    _options: { mode?: 'exclusive' | 'shared'; signal?: AbortSignal },
    callback: () => Promise<T>,
  ): Promise<T> {
    const previous = this.queue;
    let release!: () => void;
    this.queue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await callback();
    } finally {
      release();
    }
  }
}

class FakeChannelHub {
  private readonly listeners = new Set<{
    ch: FakeChannel;
    fn: (event: MessageEvent<unknown>) => void;
  }>();

  create = (): BroadcastChannelLike => new FakeChannel(this);

  emit(sender: FakeChannel, data: unknown): void {
    for (const entry of this.listeners) {
      if (entry.ch !== sender) {
        entry.fn({ data } as MessageEvent<unknown>);
      }
    }
  }

  add(ch: FakeChannel, fn: (event: MessageEvent<unknown>) => void): void {
    this.listeners.add({ ch, fn });
  }

  remove(ch: FakeChannel, fn: (event: MessageEvent<unknown>) => void): void {
    for (const entry of this.listeners) {
      if (entry.ch === ch && entry.fn === fn) {
        this.listeners.delete(entry);
      }
    }
  }
}

class FakeChannel implements BroadcastChannelLike {
  readonly sent: unknown[] = [];
  private readonly hub: FakeChannelHub;

  constructor(hub: FakeChannelHub) {
    this.hub = hub;
  }

  postMessage(message: unknown): void {
    this.sent.push(message);
    this.hub.emit(this, message);
  }

  addEventListener(_type: 'message', listener: (event: MessageEvent<unknown>) => void): void {
    this.hub.add(this, listener);
  }

  removeEventListener(_type: 'message', listener: (event: MessageEvent<unknown>) => void): void {
    this.hub.remove(this, listener);
  }

  close(): void {
    // No-op in memory fake
  }
}

describe('Multi-tab AuthCoordinator protocol', () => {
  let sharedStorage: MemoryStorage;
  let sharedLocks: SerializedTestLocks;
  let hub: FakeChannelHub;

  beforeEach(() => {
    sharedStorage = new MemoryStorage();
    sharedLocks = new SerializedTestLocks();
    hub = new FakeChannelHub();
  });

  it('coordinates 5 concurrent tabs so only ONE /refresh executes and waiting tabs use /session-token', async () => {
    let refreshCount = 0;
    let sessionTokenCount = 0;

    const authApi = {
      refresh: vi.fn(async () => {
        refreshCount += 1;
        await new Promise((r) => setTimeout(r, 15));
        return makeSession(`rotated-${refreshCount}`);
      }),
      sessionToken: vi.fn(async () => {
        sessionTokenCount += 1;
        return makeSession('synced-cookie');
      }),
      logout: vi.fn(async () => ({ revoked: true })),
    } as unknown as typeof defaultAuthApi;

    const tabStates: Array<{
      coordinator: ReturnType<typeof createAuthCoordinator>;
      channel: BroadcastChannelLike | null;
      session: AuthSessionData | null;
    }> = [];

    for (let i = 0; i < 5; i++) {
      const coord = createAuthCoordinator({
        authApi,
        locks: sharedLocks,
        storage: sharedStorage,
        createChannel: hub.create,
      });
      const sub = coord.subscribe({
        onRefreshCompleted: () => undefined,
        onSessionEnded: () => undefined,
      });
      tabStates.push({ coordinator: coord, channel: sub.channel, session: null });
    }

    const results = await Promise.all(
      tabStates.map((tab) =>
        tab.coordinator.coordinateRefresh({
          getCurrentSession: () => tab.session,
          isCurrentSessionFresh: () => false,
          channel: tab.channel,
        }),
      ),
    );

    expect(refreshCount).toBe(1);
    expect(sessionTokenCount).toBe(4);
    expect(results.every((r) => r.access_token.startsWith('access-'))).toBe(true);
    expect(sharedStorage.getItem(REFRESH_GENERATION_KEY)).toBe('1');

    // Broadcast payloads must contain ONLY non-secret { type, generation } fields.
    const sent = (tabStates[0].channel as FakeChannel).sent;
    expect(sent).toEqual([{ type: 'AUTH_REFRESH_COMPLETED', generation: 1 }]);
    expect(JSON.stringify(sent)).not.toContain('access-');
  });

  it('ignores stale or duplicate broadcasts based on monotonic generation', () => {
    const authApi = {} as typeof defaultAuthApi;
    const coord = createAuthCoordinator({
      authApi,
      locks: sharedLocks,
      storage: sharedStorage,
      createChannel: hub.create,
    });

    const onRefreshCompleted = vi.fn();
    const onSessionEnded = vi.fn();
    const sub = coord.subscribe({ onRefreshCompleted, onSessionEnded });
    const otherChannel = hub.create();

    otherChannel.postMessage({ type: 'AUTH_REFRESH_COMPLETED', generation: 2 });
    otherChannel.postMessage({ type: 'AUTH_REFRESH_COMPLETED', generation: 2 }); // duplicate
    otherChannel.postMessage({ type: 'AUTH_REFRESH_COMPLETED', generation: 1 }); // stale
    otherChannel.postMessage({ type: 'AUTH_SESSION_REVOKED', generation: 3 });

    expect(onRefreshCompleted).toHaveBeenCalledTimes(1);
    expect(onRefreshCompleted).toHaveBeenCalledWith(2);
    expect(onSessionEnded).toHaveBeenCalledTimes(1);
    expect(onSessionEnded).toHaveBeenCalledWith('revoked', 3);

    sub.unsubscribe();
  });

  it('fails safely without issuing an uncoordinated /refresh when Web Locks are unavailable', async () => {
    const refreshSpy = vi.fn();
    const coord = createAuthCoordinator({
      authApi: { refresh: refreshSpy } as unknown as typeof defaultAuthApi,
      locks: null,
      storage: sharedStorage,
      createChannel: hub.create,
    });

    await expect(
      coord.coordinateRefresh({
        getCurrentSession: () => null,
        isCurrentSessionFresh: () => false,
        channel: null,
      }),
    ).rejects.toMatchObject({
      name: 'AuthCoordinationError',
      code: 'LOCKS_UNAVAILABLE',
    });

    expect(refreshSpy).not.toHaveBeenCalled();
  });

  it('fails safely on Web Lock acquisition timeout without issuing /refresh', async () => {
    const refreshSpy = vi.fn();
    const stuckLocks: LocksLike = {
      request(_name, options) {
        return new Promise((_resolve, reject) => {
          options.signal?.addEventListener('abort', () => {
            reject(new DOMException('Lock aborted', 'AbortError'));
          });
        });
      },
    };

    const coord = createAuthCoordinator({
      authApi: { refresh: refreshSpy } as unknown as typeof defaultAuthApi,
      locks: stuckLocks,
      storage: sharedStorage,
      createChannel: hub.create,
      lockTimeoutMs: 25,
    });

    await expect(
      coord.coordinateRefresh({
        getCurrentSession: () => null,
        isCurrentSessionFresh: () => false,
        channel: null,
      }),
    ).rejects.toBeInstanceOf(AuthCoordinationError);

    expect(refreshSpy).not.toHaveBeenCalled();
  });

  it('never automatically retries /refresh after an ambiguous network failure', async () => {
    const refreshSpy = vi.fn(async () => {
      throw new ApiClientError('network', 'Connection dropped mid-response');
    });

    const coord = createAuthCoordinator({
      authApi: { refresh: refreshSpy } as unknown as typeof defaultAuthApi,
      locks: sharedLocks,
      storage: sharedStorage,
      createChannel: hub.create,
    });

    await expect(
      coord.coordinateRefresh({
        getCurrentSession: () => null,
        isCurrentSessionFresh: () => false,
        channel: null,
      }),
    ).rejects.toMatchObject({
      code: 'AMBIGUOUS_REFRESH_FAILURE',
    });

    // Strict fail-closed policy: 1 attempt max, zero automatic retries.
    expect(refreshSpy).toHaveBeenCalledTimes(1);
  });

  it('broadcasts AUTH_SESSION_REVOKED across tabs when replay or logout occurs', async () => {
    const coord = createAuthCoordinator({
      authApi: {
        refresh: vi.fn(async () => {
          throw new ApiClientError('http', 'Replay detected', {
            status: 401,
            code: 'AUTH_TOKEN_REPLAY_DETECTED',
          });
        }),
        logout: vi.fn(async () => ({ revoked: true })),
      } as unknown as typeof defaultAuthApi,
      locks: sharedLocks,
      storage: sharedStorage,
      createChannel: hub.create,
    });

    const listenerSpy = vi.fn();
    const coord2 = createAuthCoordinator({
      authApi: {} as typeof defaultAuthApi,
      locks: sharedLocks,
      storage: sharedStorage,
      createChannel: hub.create,
    });
    const sub2 = coord2.subscribe({
      onRefreshCompleted: vi.fn(),
      onSessionEnded: listenerSpy,
    });

    const senderChannel = hub.create();
    await expect(
      coord.coordinateRefresh({
        getCurrentSession: () => null,
        isCurrentSessionFresh: () => false,
        channel: senderChannel,
      }),
    ).rejects.toMatchObject({ code: 'SESSION_REVOKED' });

    await coord.coordinateLogout(senderChannel);
    expect(listenerSpy).toHaveBeenCalledWith('revoked', 1);
    expect(listenerSpy).toHaveBeenCalledWith('revoked', 2);

    sub2.unsubscribe();
  });

  it('gracefully handles localStorage write errors without leaking secrets or crashing', async () => {
    const throwingStorage: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const refreshSpy = vi.fn(async () => makeSession('no-storage'));

    const coord = createAuthCoordinator({
      authApi: { refresh: refreshSpy } as unknown as typeof defaultAuthApi,
      locks: sharedLocks,
      storage: throwingStorage,
      createChannel: hub.create,
    });

    const session = await coord.coordinateRefresh({
      getCurrentSession: () => null,
      isCurrentSessionFresh: () => false,
      channel: null,
    });

    expect(session.access_token).toBe('access-no-storage');
    expect(coord.readGeneration()).toBe(1);
  });
});
