import { Routes } from 'react-router-dom';
import { ToastProvider, TooltipProvider } from '../components/ui';
import { AuthProvider } from '../lib/auth/AuthContext';
import { ProgressProvider } from '../lib/learning/ProgressContext';
import { AppRootProviders, ScrollManager } from './AppProviders';
import { renderAppRouteElements, type AppRouterOptions } from './router';

// Re-export unused binding check avoided by rendering Routes directly.
void AppRootProviders;

export function App({ enableDevRoutes = import.meta.env.DEV }: AppRouterOptions) {
  return (
    <TooltipProvider>
      <ToastProvider>
        <AuthProvider>
          <ProgressProvider>
            <ScrollManager />
            <Routes>{renderAppRouteElements({ enableDevRoutes })}</Routes>
          </ProgressProvider>
        </AuthProvider>
      </ToastProvider>
    </TooltipProvider>
  );
}
