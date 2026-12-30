import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { ToastProvider, TooltipProvider } from '../components/ui';
import { AuthProvider } from '../lib/auth/AuthContext';
import { ProgressProvider } from '../lib/learning/ProgressContext';

export function ScrollManager() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'auto' });
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);

  return null;
}

export function AppRootProviders() {
  return (
    <TooltipProvider>
      <ToastProvider>
        <AuthProvider>
          <ProgressProvider>
            <ScrollManager />
            <Outlet />
          </ProgressProvider>
        </AuthProvider>
      </ToastProvider>
    </TooltipProvider>
  );
}
