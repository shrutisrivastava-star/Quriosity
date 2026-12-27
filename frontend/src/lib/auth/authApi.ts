import { defaultApiClient, isRecord, type createApiClient } from '../api/client';
import type {
  AuthSessionData,
  LoginRequest,
  LogoutData,
  RegisterRequest,
  UserPublic,
} from './types';

const AUTH_TIMEOUT_MS = 15_000;
const CSRF_HEADERS: Record<string, string> = {
  'X-Requested-With': 'XMLHttpRequest',
};

export function isUserPublic(value: unknown): value is UserPublic {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.email === 'string' &&
    value.email.length > 0 &&
    typeof value.display_name === 'string' &&
    value.display_name.length > 0 &&
    typeof value.is_active === 'boolean' &&
    typeof value.created_at === 'string'
  );
}

export function isAuthSessionData(value: unknown): value is AuthSessionData {
  return (
    isRecord(value) &&
    typeof value.access_token === 'string' &&
    value.access_token.length > 0 &&
    value.token_type === 'Bearer' &&
    typeof value.expires_in === 'number' &&
    Number.isFinite(value.expires_in) &&
    value.expires_in > 0 &&
    isUserPublic(value.user)
  );
}

export function isLogoutData(value: unknown): value is LogoutData {
  return isRecord(value) && typeof value.revoked === 'boolean';
}

export type ApiClientInstance = ReturnType<typeof createApiClient>;

export function createAuthApi(client: ApiClientInstance = defaultApiClient) {
  return {
    async register(payload: RegisterRequest, signal?: AbortSignal): Promise<AuthSessionData> {
      const envelope = await client.post('/auth/register', isAuthSessionData, {
        body: payload,
        headers: CSRF_HEADERS,
        credentials: 'include',
        timeoutMs: AUTH_TIMEOUT_MS,
        signal,
      });
      if (!envelope.data) {
        throw new Error('Missing registration session data.');
      }
      return envelope.data;
    },

    async login(payload: LoginRequest, signal?: AbortSignal): Promise<AuthSessionData> {
      const envelope = await client.post('/auth/login', isAuthSessionData, {
        body: payload,
        headers: CSRF_HEADERS,
        credentials: 'include',
        timeoutMs: AUTH_TIMEOUT_MS,
        signal,
      });
      if (!envelope.data) {
        throw new Error('Missing login session data.');
      }
      return envelope.data;
    },

    async refresh(signal?: AbortSignal): Promise<AuthSessionData> {
      const envelope = await client.post('/auth/refresh', isAuthSessionData, {
        headers: CSRF_HEADERS,
        credentials: 'include',
        timeoutMs: AUTH_TIMEOUT_MS,
        signal,
      });
      if (!envelope.data) {
        throw new Error('Missing refresh session data.');
      }
      return envelope.data;
    },

    async sessionToken(signal?: AbortSignal): Promise<AuthSessionData> {
      const envelope = await client.post('/auth/session-token', isAuthSessionData, {
        headers: CSRF_HEADERS,
        credentials: 'include',
        timeoutMs: AUTH_TIMEOUT_MS,
        signal,
      });
      if (!envelope.data) {
        throw new Error('Missing session-token response.');
      }
      return envelope.data;
    },

    async logout(signal?: AbortSignal): Promise<LogoutData> {
      const envelope = await client.post('/auth/logout', isLogoutData, {
        headers: CSRF_HEADERS,
        credentials: 'include',
        timeoutMs: AUTH_TIMEOUT_MS,
        signal,
      });
      if (!envelope.data) {
        throw new Error('Missing logout status.');
      }
      return envelope.data;
    },

    async fetchMe(accessToken: string, signal?: AbortSignal): Promise<UserPublic> {
      const envelope = await client.get('/auth/me', isUserPublic, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        timeoutMs: AUTH_TIMEOUT_MS,
        signal,
      });
      if (!envelope.data) {
        throw new Error('Missing current user payload.');
      }
      return envelope.data;
    },
  };
}

export const defaultAuthApi = createAuthApi();
