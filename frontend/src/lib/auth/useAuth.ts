import { createContext, useContext } from 'react';
import type {
  AuthSessionData,
  AuthStatus,
  LoginRequest,
  RegisterRequest,
  UserPublic,
} from './types';

export interface AuthContextValue {
  status: AuthStatus;
  user: UserPublic | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  errorMessage: string | null;
  login: (payload: LoginRequest) => Promise<AuthSessionData>;
  register: (payload: RegisterRequest) => Promise<AuthSessionData>;
  logout: () => Promise<void>;
  refreshSession: (rejectedAccessToken?: string) => Promise<AuthSessionData>;
  retryBootstrap: () => Promise<void>;
  clearError: () => void;
  withAccessToken: <T>(operation: (accessToken: string) => Promise<T>) => Promise<T>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}
