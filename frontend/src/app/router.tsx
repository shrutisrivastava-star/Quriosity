import { lazy, Suspense } from 'react';
import { createMemoryRouter, createRoutesFromElements, Route } from 'react-router-dom';
import { LoadingState } from '../components/ui';
import { AuthPage } from '../features/auth/AuthPage';
import { LandingPage } from '../features/landing/LandingPage';
import { FeatureEntryPage } from '../features/routes/FeatureEntryPage';
import { PUBLIC_FEATURE_ENTRIES } from '../features/routes/routeConfigs';
import { ProtectedRoute } from '../features/workspace/ProtectedRoute';
import { WorkspacePage } from '../features/workspace/WorkspacePage';
import { AppRootProviders } from './AppProviders';
import { AppShell } from './AppShell';
import { NotFoundPage } from './NotFoundPage';

// Lazy-load Learning Academy and Studio routes so KaTeX and canvas tools stay out of the landing bundle.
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
const CodeLabPage = lazy(() =>
  import('../features/code-lab/CodeLabPage').then((m) => ({
    default: m.CodeLabPage,
  })),
);
const VisualizationLabPage = lazy(() =>
  import('../features/visualization/VisualizationLabPage').then((m) => ({
    default: m.VisualizationLabPage,
  })),
);

const DevDesignReferencePage = import.meta.env.DEV
  ? lazy(() => import('../features/design-reference/DesignReferencePage'))
  : null;

const DevHealthPage = import.meta.env.DEV
  ? lazy(() => import('../features/dev/DevHealthPage'))
  : null;

export interface AppRouterOptions {
  enableDevRoutes?: boolean;
}

export function renderAppRouteElements({
  enableDevRoutes = import.meta.env.DEV,
}: AppRouterOptions = {}) {
  const showDesignRoute = enableDevRoutes && DevDesignReferencePage !== null;
  const showHealthRoute = enableDevRoutes && DevHealthPage !== null;

  return (
    <>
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
          <AppShell width="wide" compact>
            <Suspense fallback={<LoadingState label="Loading Quantum Circuit Studio…" />}>
              <StudioPage />
            </Suspense>
          </AppShell>
        }
      />
      <Route
        path="/studio/circuits/:circuitId"
        element={
          <AppShell width="wide" compact>
            <Suspense fallback={<LoadingState label="Loading Quantum Circuit Studio…" />}>
              <StudioPage />
            </Suspense>
          </AppShell>
        }
      />
      <Route
        path="/code-lab"
        element={
          <AppShell width="wide" compact>
            <Suspense fallback={<LoadingState label="Loading Code Lab…" />}>
              <CodeLabPage />
            </Suspense>
          </AppShell>
        }
      />
      <Route
        path="/code-lab/experiments/:experimentId"
        element={
          <AppShell width="wide" compact>
            <Suspense fallback={<LoadingState label="Loading Code Lab experiment…" />}>
              <CodeLabPage />
            </Suspense>
          </AppShell>
        }
      />
      <Route
        path="/visualize"
        element={
          <AppShell width="wide" compact>
            <Suspense
              fallback={
                <LoadingState
                  label="Loading Visualization Lab…"
                  description="Preparing 3D Bloch sphere, probability distributions, and statevector tools."
                />
              }
            >
              <VisualizationLabPage />
            </Suspense>
          </AppShell>
        }
      />
      <Route
        path="/visualize/:runId"
        element={
          <AppShell width="wide" compact>
            <Suspense
              fallback={
                <LoadingState
                  label="Loading simulation visualization…"
                  description="Preparing quantum visualization views for your persisted simulation run."
                />
              }
            >
              <VisualizationLabPage />
            </Suspense>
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
    </>
  );
}

export function buildAppRoutes(options: AppRouterOptions = {}) {
  return createRoutesFromElements(
    <Route element={<AppRootProviders />}>{renderAppRouteElements(options)}</Route>,
  );
}

export function createAppMemoryRouter(initialEntries: string[], options: AppRouterOptions = {}) {
  return createMemoryRouter(buildAppRoutes(options), { initialEntries });
}
