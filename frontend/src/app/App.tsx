import { lazy, Suspense, useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { LoadingState, ToastProvider, TooltipProvider } from '../components/ui';
import { AuthPage } from '../features/auth/AuthPage';
import { LandingPage } from '../features/landing/LandingPage';
import { FeatureEntryPage } from '../features/routes/FeatureEntryPage';
import { PUBLIC_FEATURE_ENTRIES } from '../features/routes/routeConfigs';
import { ProtectedRoute } from '../features/workspace/ProtectedRoute';
import { WorkspacePage } from '../features/workspace/WorkspacePage';
import { AuthProvider } from '../lib/auth/AuthContext';
import { ProgressProvider } from '../lib/learning/ProgressContext';
import { AppShell } from './AppShell';
import { NotFoundPage } from './NotFoundPage';

// Lazy-load Learning Academy routes so KaTeX CSS/JS and demos stay out of the landing bundle.
const CourseCataloguePage = lazy(() =>
  import('../features/learning/CourseCataloguePage').then((m) => ({
    default: m.CourseCataloguePage,
  })),
);
const CourseOverviewPage = lazy(() =>
  import('../features/learning/CourseOverviewPage').then((m) => ({
    default: m.CourseOverviewPage,
  })),
);
const LessonReaderPage = lazy(() =>
  import('../features/learning/LessonReaderPage').then((m) => ({
    default: m.LessonReaderPage,
  })),
);
const StudioPage = lazy(() =>
  import('../features/studio/StudioPage').then((m) => ({
    default: m.StudioPage,
  })),
);

// Statically gated by import.meta.env.DEV so Vite/Rollup excludes dev-only routes from production builds.
const DevDesignReferencePage = import.meta.env.DEV
  ? lazy(() => import('../features/design-reference/DesignReferencePage'))
  : null;

const DevHealthPage = import.meta.env.DEV
  ? lazy(() => import('../features/dev/DevHealthPage'))
  : null;

interface AppProps {
  enableDevRoutes?: boolean;
}

function ScrollManager() {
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

export function App({ enableDevRoutes = import.meta.env.DEV }: AppProps) {
  const showDesignRoute = enableDevRoutes && DevDesignReferencePage !== null;
  const showHealthRoute = enableDevRoutes && DevHealthPage !== null;

  return (
    <TooltipProvider>
      <ToastProvider>
        <AuthProvider>
          <ProgressProvider>
            <ScrollManager />
            <Routes>
              <Route
                path="/"
                element={
                  <AppShell flush>
                    <LandingPage />
                  </AppShell>
                }
              />
              <Route
                path="/learn"
                element={
                  <AppShell width="content">
                    <Suspense fallback={<LoadingState label="Loading Learning Academy…" />}>
                      <CourseCataloguePage />
                    </Suspense>
                  </AppShell>
                }
              />
              <Route
                path="/learn/:courseSlug"
                element={
                  <AppShell width="content">
                    <Suspense fallback={<LoadingState label="Loading course overview…" />}>
                      <CourseOverviewPage />
                    </Suspense>
                  </AppShell>
                }
              />
              <Route
                path="/learn/:courseSlug/:lessonSlug"
                element={
                  <AppShell width="wide">
                    <Suspense fallback={<LoadingState label="Loading lesson…" />}>
                      <LessonReaderPage />
                    </Suspense>
                  </AppShell>
                }
              />
              <Route
                path="/studio"
                element={
                  <AppShell width="wide">
                    <Suspense fallback={<LoadingState label="Loading Quantum Circuit Studio…" />}>
                      <StudioPage />
                    </Suspense>
                  </AppShell>
                }
              />
              <Route
                path="/studio/circuits/:circuitId"
                element={
                  <AppShell width="wide">
                    <Suspense fallback={<LoadingState label="Loading Quantum Circuit Studio…" />}>
                      <StudioPage />
                    </Suspense>
                  </AppShell>
                }
              />
              <Route
                path="/code-lab"
                element={
                  <AppShell width="reading">
                    <FeatureEntryPage {...PUBLIC_FEATURE_ENTRIES['code-lab']} />
                  </AppShell>
                }
              />
              <Route
                path="/visualize"
                element={
                  <AppShell width="reading">
                    <FeatureEntryPage {...PUBLIC_FEATURE_ENTRIES.visualize} />
                  </AppShell>
                }
              />
              <Route
                path="/mentor"
                element={
                  <AppShell width="reading">
                    <FeatureEntryPage {...PUBLIC_FEATURE_ENTRIES.mentor} />
                  </AppShell>
                }
              />
              <Route
                path="/workspace"
                element={
                  <AppShell width="content">
                    <ProtectedRoute>
                      <WorkspacePage />
                    </ProtectedRoute>
                  </AppShell>
                }
              />
              <Route
                path="/auth/login"
                element={
                  <AppShell width="content">
                    <AuthPage mode="login" />
                  </AppShell>
                }
              />
              <Route
                path="/auth/register"
                element={
                  <AppShell width="content">
                    <AuthPage mode="register" />
                  </AppShell>
                }
              />
              {showDesignRoute && (
                <Route
                  path="/__design"
                  element={
                    <AppShell width="content">
                      <Suspense fallback={<LoadingState label="Loading design reference…" />}>
                        <DevDesignReferencePage />
                      </Suspense>
                    </AppShell>
                  }
                />
              )}
              {showHealthRoute && (
                <Route
                  path="/__health"
                  element={
                    <AppShell width="reading">
                      <Suspense fallback={<LoadingState label="Loading backend diagnostics…" />}>
                        <DevHealthPage />
                      </Suspense>
                    </AppShell>
                  }
                />
              )}
              <Route
                path="*"
                element={
                  <AppShell width="reading">
                    <NotFoundPage />
                  </AppShell>
                }
              />
            </Routes>
          </ProgressProvider>
        </AuthProvider>
      </ToastProvider>
    </TooltipProvider>
  );
}
