import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ErrorState, LoadingState } from '../../components/ui';
import { useAuth } from '../../lib/auth/useAuth';

export interface ProtectedRouteProps {
  children: ReactNode;
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const location = useLocation();
  const { status, isAuthenticated, errorMessage, retryBootstrap } = useAuth();

  if (status === 'initializing') {
    return (
      <LoadingState
        label="Checking your session…"
        description="Restoring authenticated workspace access safely."
      />
    );
  }

  if (status === 'service_unavailable') {
    return (
      <ErrorState
        title="Unable to verify your session"
        message={
          errorMessage ??
          'The Quriosity authentication service is temporarily unavailable. Retry once connectivity is restored.'
        }
        onRetry={() => {
          void retryBootstrap();
        }}
        retryLabel="Retry session check"
      />
    );
  }

  if (!isAuthenticated) {
    const requestedPath = `${location.pathname}${location.search}`;
    const target =
      requestedPath && requestedPath !== '/'
        ? `/auth/login?next=${encodeURIComponent(requestedPath)}`
        : '/auth/login';
    return <Navigate to={target} replace state={{ from: location }} />;
  }

  return <>{children}</>;
}
