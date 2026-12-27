export interface UserPublic {
  id: string;
  email: string;
  display_name: string;
  is_active: boolean;
  created_at: string;
}

export interface AuthSessionData {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  user: UserPublic;
}

export interface LogoutData {
  revoked: boolean;
}

export interface RegisterRequest {
  email: string;
  display_name: string;
  password: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export type AuthStatus =
  'initializing' | 'guest' | 'authenticated' | 'session_expired' | 'service_unavailable';

export type AuthBroadcastMessage =
  | { type: 'AUTH_REFRESH_COMPLETED'; generation: number }
  | { type: 'AUTH_SESSION_REVOKED'; generation: number }
  | { type: 'AUTH_SESSION_EXPIRED'; generation: number };

export type AuthCoordinationErrorCode =
  | 'LOCKS_UNAVAILABLE'
  | 'LOCK_TIMEOUT'
  | 'AMBIGUOUS_REFRESH_FAILURE'
  | 'SESSION_REVOKED'
  | 'SESSION_EXPIRED'
  | 'SERVICE_UNAVAILABLE';

export class AuthCoordinationError extends Error {
  readonly code: AuthCoordinationErrorCode;
  readonly causeError?: unknown;

  constructor(code: AuthCoordinationErrorCode, message: string, causeError?: unknown) {
    super(message);
    this.name = 'AuthCoordinationError';
    this.code = code;
    this.causeError = causeError;
  }
}
