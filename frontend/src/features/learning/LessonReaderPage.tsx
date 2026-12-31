import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock,
  Compass,
  List,
  LogIn,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  ErrorState,
  LoadingState,
  useToast,
} from '../../components/ui';
import { ApiClientError } from '../../lib/api/client';
import { defaultLearningApi } from '../../lib/api/learning';
import { useAuth } from '../../lib/auth/useAuth';
import { useProgress } from '../../lib/learning/useProgress';
import type { CourseDetailData, LessonDetailData } from '../../lib/learning/types';
import { LessonContentRenderer, LessonSourcesList } from './components/LessonContentRenderer';
import { MathText } from './components/MathText';

function CurriculumOutline({
  course,
  activeLessonId,
  completedLessonIds,
  isAuthenticated,
  onSelect,
}: {
  course: CourseDetailData;
  activeLessonId: string;
  completedLessonIds: ReadonlySet<string>;
  isAuthenticated: boolean;
  onSelect?: () => void;
}) {
  return (
    <nav aria-label={`${course.title} curriculum`} className="space-y-5">
      <Link
        to={`/learn/${course.slug}`}
        onClick={onSelect}
        className="block font-display text-[length:var(--q-text-h4)] font-medium text-[var(--q-text-primary)] hover:text-[var(--q-coral)]"
      >
        {course.title}
      </Link>

      {course.sections.map((section) => (
        <div key={section.id} className="space-y-1.5">
          <div className="font-mono text-[10px] tracking-[0.12em] text-[var(--q-text-tertiary)] uppercase">
            {section.title}
          </div>
          <ul className="m-0 space-y-0.5 p-0 list-none">
            {section.lessons.map((item) => {
              const active = item.id === activeLessonId;
              const done = isAuthenticated && completedLessonIds.has(item.id);
              return (
                <li key={item.id}>
                  <Link
                    to={`/learn/${course.slug}/${item.slug}`}
                    onClick={onSelect}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-start gap-2 rounded-[var(--q-radius-small)] px-2.5 py-2 text-[length:var(--q-text-caption)] leading-snug transition-colors ${
                      active
                        ? 'bg-[var(--q-surface-selected)] font-medium text-[var(--q-coral)]'
                        : 'text-[var(--q-text-secondary)] hover:bg-[var(--q-surface-interactive)]/60 hover:text-[var(--q-text-primary)]'
                    }`}
                  >
                    {done ? (
                      <CheckCircle2
                        aria-hidden="true"
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--q-status-success)]"
                      />
                    ) : (
                      <Circle
                        aria-hidden="true"
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--q-muted-dim)]"
                      />
                    )}
                    <span className="min-w-0 flex-1">{item.title}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function LessonReaderPage() {
  const { courseSlug = '', lessonSlug = '' } = useParams<{
    courseSlug: string;
    lessonSlug: string;
  }>();
  const { isAuthenticated } = useAuth();
  const { completedLessonIds, mutatingLessonIds, setLessonCompleted } = useProgress();
  const { pushToast } = useToast();

  const [lesson, setLesson] = useState<LessonDetailData | null>(null);
  const [course, setCourse] = useState<CourseDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completionError, setCompletionError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const loadedCourseRef = useRef<CourseDetailData | null>(null);

  const loadData = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setNotFound(false);
      setError(null);
      setCompletionError(null);
      try {
        const cachedCourse = loadedCourseRef.current;
        const canReuseCourse =
          cachedCourse !== null &&
          (cachedCourse.slug === courseSlug || cachedCourse.id === courseSlug);

        if (canReuseCourse) {
          const lessonRes = await defaultLearningApi.getLesson(lessonSlug, courseSlug, signal);
          if (lessonRes.curriculum_generation !== cachedCourse.curriculum_generation) {
            const refreshedCourse = await defaultLearningApi.getCourse(courseSlug, signal);
            loadedCourseRef.current = refreshedCourse;
            setLesson(lessonRes);
            setCourse(refreshedCourse);
          } else {
            setLesson(lessonRes);
            setCourse(cachedCourse);
          }
        } else {
          const [lessonRes, courseRes] = await Promise.all([
            defaultLearningApi.getLesson(lessonSlug, courseSlug, signal),
            defaultLearningApi.getCourse(courseSlug, signal),
          ]);
          loadedCourseRef.current = courseRes;
          setLesson(lessonRes);
          setCourse(courseRes);
        }
      } catch (err) {
        if (signal?.aborted) {
          return;
        }
        if (err instanceof ApiClientError && err.status === 404) {
          loadedCourseRef.current = null;
          setNotFound(true);
        } else {
          setError(err instanceof Error ? err.message : 'Unable to load lesson content.');
        }
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [courseSlug, lessonSlug],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadData(controller.signal);
    return () => controller.abort();
  }, [loadData]);

  const isCompleted = lesson ? isAuthenticated && completedLessonIds.has(lesson.id) : false;
  const isMutating = lesson ? mutatingLessonIds.has(lesson.id) : false;
  const loginReturnHref = `/auth/login?next=${encodeURIComponent(`/learn/${courseSlug}/${lessonSlug}`)}`;

  async function handleToggleComplete() {
    if (!lesson) {
      return;
    }
    setCompletionError(null);
    const targetCompleted = !isCompleted;
    try {
      const result = await setLessonCompleted(lesson.id, targetCompleted);
      pushToast({
        title: targetCompleted ? 'Lesson marked complete' : 'Completion removed',
        description: result.course_completed
          ? `All required lessons in ${lesson.course.title} are complete.`
          : 'Your progress has been saved to your account.',
        tone: targetCompleted ? 'success' : 'info',
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not save lesson completion. Please try again.';
      setCompletionError(msg);
      pushToast({
        title: 'Progress not saved',
        description: msg,
        tone: 'danger',
      });
    }
  }

  if (loading) {
    return <LoadingState label="Loading lesson…" />;
  }

  if (notFound) {
    return (
      <div className="mx-auto max-w-[var(--q-reading-max)] space-y-5">
        <ErrorState
          title="Lesson not found"
          message="This lesson does not exist or is not currently published."
        />
        <Link
          to={courseSlug ? `/learn/${courseSlug}` : '/learn'}
          className="inline-flex items-center gap-2 font-mono text-xs text-[var(--q-coral)] hover:underline"
        >
          <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
          Back to course
        </Link>
      </div>
    );
  }

  if (error || !lesson || !course) {
    return (
      <div className="mx-auto max-w-[var(--q-reading-max)]">
        <ErrorState
          title="Could not load lesson"
          message={error ?? 'An unexpected error occurred.'}
          onRetry={() => {
            void loadData();
          }}
        />
      </div>
    );
  }

  return (
    <div className="q-fade-in">
      {/* Top reader utility bar */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--q-border-subtle)] pb-3">
        <nav
          aria-label="Breadcrumb"
          className="flex min-w-0 flex-wrap items-center gap-1.5 font-mono text-xs text-[var(--q-text-tertiary)]"
        >
          <Link to="/learn" className="hover:text-[var(--q-coral)]">
            Academy
          </Link>
          <span>/</span>
          <Link to={`/learn/${course.slug}`} className="truncate hover:text-[var(--q-coral)]">
            {course.title}
          </Link>
          <span>/</span>
          <span className="truncate text-[var(--q-text-secondary)]">{lesson.section.title}</span>
        </nav>

        <div className="flex items-center gap-2">
          {/* Mobile drawer trigger */}
          <span className="lg:hidden">
            <Button
              variant="secondary"
              size="compact"
              leadingIcon={<List aria-hidden="true" className="h-3.5 w-3.5" />}
              onClick={() => setMobileDrawerOpen(true)}
            >
              Lessons
            </Button>
          </span>

          {/* Desktop sidebar toggle */}
          <span className="hidden lg:inline-flex">
            <Button
              variant="ghost"
              size="compact"
              aria-expanded={sidebarOpen}
              aria-label={sidebarOpen ? 'Hide course outline' : 'Show course outline'}
              leadingIcon={
                sidebarOpen ? (
                  <PanelLeftClose aria-hidden="true" className="h-3.5 w-3.5" />
                ) : (
                  <PanelLeftOpen aria-hidden="true" className="h-3.5 w-3.5" />
                )
              }
              onClick={() => setSidebarOpen((open) => !open)}
            >
              {sidebarOpen ? 'Hide outline' : 'Show outline'}
            </Button>
          </span>
        </div>
      </div>

      {/* Main layout: collapsible left nav + centered readable article (no empty right panel!) */}
      <div
        className={`grid gap-10 ${
          sidebarOpen ? 'lg:grid-cols-[260px_minmax(0,1fr)]' : 'lg:grid-cols-1'
        }`}
      >
        {sidebarOpen && (
          <aside
            aria-label="Course outline"
            className="hidden lg:block lg:sticky lg:top-24 lg:self-start lg:max-h-[calc(100vh-8rem)] lg:overflow-y-auto lg:border-r lg:border-[var(--q-border-subtle)] lg:pr-5"
          >
            <CurriculumOutline
              course={course}
              activeLessonId={lesson.id}
              completedLessonIds={completedLessonIds}
              isAuthenticated={isAuthenticated}
            />
          </aside>
        )}

        <article
          aria-labelledby="lesson-title"
          className="mx-auto w-full min-w-0 max-w-[var(--q-reading-max)]"
        >
          <header className="mb-8 space-y-4 border-b border-[var(--q-border-subtle)] pb-6">
            <div className="flex flex-wrap items-center gap-2.5">
              <Badge tone="neutral">{lesson.section.title}</Badge>
              {!lesson.is_required && <Badge tone="neutral">Optional</Badge>}
              {isCompleted && <Badge tone="success">Completed</Badge>}
              <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--q-text-tertiary)]">
                <Clock aria-hidden="true" className="h-3.5 w-3.5" />
                {lesson.estimated_minutes} min read
              </span>
            </div>

            <h1
              id="lesson-title"
              className="m-0 font-display text-[length:var(--q-text-display)] leading-[1.08] font-medium text-[var(--q-text-primary)]"
            >
              {lesson.title}
            </h1>

            <p className="m-0 text-[length:var(--q-text-intro)] leading-relaxed text-[var(--q-text-secondary)]">
              <MathText text={lesson.summary} />
            </p>

            {lesson.learning_objectives.length > 0 && (
              <div className="rounded-[var(--q-radius-panel)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)]/70 p-4">
                <div className="mb-2 font-mono text-[11px] tracking-[0.1em] text-[var(--q-sea-green)] uppercase">
                  Learning Objectives
                </div>
                <ul className="m-0 space-y-1.5 pl-5 list-disc text-[length:var(--q-text-body-sm)] leading-relaxed text-[var(--q-text-secondary)]">
                  {lesson.learning_objectives.map((obj, idx) => (
                    <li key={idx}>
                      <MathText text={obj} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </header>

          {/* Validated structured content blocks */}
          <LessonContentRenderer blocks={lesson.content_blocks} />

          {/* Contextual Visualization Lab deep-link for core interactive concepts */}
          {(() => {
            const lessonDemoMap: Record<string, { demoId: string; label: string }> = {
              superposition: {
                demoId: 'hadamard-superposition',
                label: 'Hadamard Superposition |+⟩ (3D Bloch & Probabilities)',
              },
              'measurement-and-probability': {
                demoId: 'hadamard-superposition',
                label: 'Measurement Sampling & Born Probabilities',
              },
              'fundamental-quantum-gates': {
                demoId: 'hzh-interference',
                label: 'Gate-by-Gate Interference (H -> Z -> H)',
              },
              'the-bloch-sphere': {
                demoId: 's-t-phase-gates',
                label: 'Bloch Azimuthal Rotations (H + S + T)',
              },
              entanglement: {
                demoId: 'bell-entanglement',
                label: 'Bell State |Φ+⟩ Entanglement & Reduced Subsystems',
              },
              'composite-systems-and-tensor-products': {
                demoId: 'ghz-entanglement',
                label: '3-Qubit GHZ Amplitudes & Partial Trace',
              },
            };
            const matched = lessonDemoMap[lesson.slug];
            if (!matched) return null;
            return (
              <div className="mt-6 rounded-[var(--q-radius-panel)] border border-[var(--q-cyan)]/35 bg-[var(--q-surface-raised)] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.08em] text-[var(--q-cyan)] uppercase">
                    <Compass aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>Interactive Visualization</span>
                  </div>
                  <p className="m-0 text-xs text-[var(--q-text-secondary)]">
                    Explore{' '}
                    <strong className="text-[var(--q-text-primary)]">{matched.label}</strong> with
                    live 3D Bloch coordinates, probability comparisons, and gate evolution.
                  </p>
                </div>
                <Link to={`/visualize?demo=${encodeURIComponent(matched.demoId)}`}>
                  <Button variant="secondary" size="compact">
                    Open in Visualization Lab →
                  </Button>
                </Link>
              </div>
            );
          })()}

          {/* Sources */}
          <LessonSourcesList items={lesson.sources} />

          {/* Explicit lesson completion action */}
          <section
            aria-label="Lesson completion"
            className="mt-10 rounded-[var(--q-radius-panel)] border border-[var(--q-border-strong)] bg-[var(--q-surface-raised)] p-5"
          >
            {completionError && (
              <div className="mb-4">
                <Alert tone="danger" title="Could not update completion">
                  {completionError}
                </Alert>
              </div>
            )}

            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="font-mono text-[11px] tracking-[0.1em] text-[var(--q-text-tertiary)] uppercase">
                  Explicit Completion
                </div>
                {isAuthenticated ? (
                  <p className="m-0 text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)]">
                    {isCompleted
                      ? 'This lesson is recorded as completed on your account.'
                      : 'Reading a lesson does not mark it complete automatically. Mark it complete when you feel ready.'}
                  </p>
                ) : (
                  <p className="m-0 text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)]">
                    Sign in to save your progress and track completed lessons across sessions.
                  </p>
                )}
              </div>

              {isAuthenticated ? (
                <Button
                  variant={isCompleted ? 'secondary' : 'primary'}
                  loading={isMutating}
                  loadingLabel="Saving…"
                  leadingIcon={
                    isCompleted ? (
                      <CheckCircle2
                        aria-hidden="true"
                        className="h-4 w-4 text-[var(--q-status-success)]"
                      />
                    ) : (
                      <Circle aria-hidden="true" className="h-4 w-4" />
                    )
                  }
                  onClick={() => {
                    void handleToggleComplete();
                  }}
                >
                  {isCompleted ? 'Completed' : 'Mark lesson complete'}
                </Button>
              ) : (
                <Link
                  to={loginReturnHref}
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-[var(--q-radius-small)] bg-[var(--q-action-primary-bg)] px-4 text-[length:var(--q-text-body-sm)] font-medium text-[var(--q-action-primary-fg)] transition-colors hover:bg-[var(--q-action-primary-hover)]"
                >
                  <LogIn aria-hidden="true" className="h-4 w-4" />
                  Sign in to save progress
                </Link>
              )}
            </div>
          </section>

          {/* Previous / Next navigation */}
          <nav
            aria-label="Lesson sequence"
            className="mt-8 grid gap-4 border-t border-[var(--q-border-subtle)] pt-6 sm:grid-cols-2"
          >
            {lesson.previous_lesson ? (
              <Link
                to={`/learn/${course.slug}/${lesson.previous_lesson.slug}`}
                className="group rounded-[var(--q-radius-panel)] border border-[var(--q-border-subtle)] p-4 transition-colors hover:border-[var(--q-coral)]"
              >
                <div className="flex items-center gap-1.5 font-mono text-[11px] text-[var(--q-text-tertiary)] uppercase">
                  <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
                  Previous lesson
                </div>
                <div className="mt-1 font-display text-[length:var(--q-text-h4)] font-medium text-[var(--q-text-primary)] group-hover:text-[var(--q-coral)]">
                  {lesson.previous_lesson.title}
                </div>
              </Link>
            ) : (
              <div />
            )}

            {lesson.next_lesson ? (
              <Link
                to={`/learn/${course.slug}/${lesson.next_lesson.slug}`}
                className="group rounded-[var(--q-radius-panel)] border border-[var(--q-border-subtle)] p-4 text-right transition-colors hover:border-[var(--q-coral)]"
              >
                <div className="flex items-center justify-end gap-1.5 font-mono text-[11px] text-[var(--q-text-tertiary)] uppercase">
                  Next lesson
                  <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                </div>
                <div className="mt-1 font-display text-[length:var(--q-text-h4)] font-medium text-[var(--q-text-primary)] group-hover:text-[var(--q-coral)]">
                  {lesson.next_lesson.title}
                </div>
              </Link>
            ) : (
              <Link
                to={`/learn/${course.slug}`}
                className="group rounded-[var(--q-radius-panel)] border border-[var(--q-border-subtle)] p-4 text-right transition-colors hover:border-[var(--q-coral)]"
              >
                <div className="flex items-center justify-end gap-1.5 font-mono text-[11px] text-[var(--q-text-tertiary)] uppercase">
                  Finished course?
                  <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                </div>
                <div className="mt-1 font-display text-[length:var(--q-text-h4)] font-medium text-[var(--q-text-primary)] group-hover:text-[var(--q-coral)]">
                  Back to course overview
                </div>
              </Link>
            )}
          </nav>
        </article>
      </div>

      {/* Accessible mobile curriculum drawer */}
      <Dialog
        open={mobileDrawerOpen}
        onOpenChange={setMobileDrawerOpen}
        title="Course outline"
        description={`Jump between lessons in ${course.title}.`}
      >
        <div className="max-h-[60vh] overflow-y-auto pr-1">
          <CurriculumOutline
            course={course}
            activeLessonId={lesson.id}
            completedLessonIds={completedLessonIds}
            isAuthenticated={isAuthenticated}
            onSelect={() => setMobileDrawerOpen(false)}
          />
        </div>
      </Dialog>
    </div>
  );
}
