import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Circle, Clock, Sparkles } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Stack } from '../../components/layout';
import { Badge, ErrorState, LoadingState, PageHeading, Surface } from '../../components/ui';
import { ApiClientError } from '../../lib/api/client';
import { defaultLearningApi } from '../../lib/api/learning';
import { useAuth } from '../../lib/auth/useAuth';
import { useProgress } from '../../lib/learning/useProgress';
import type { CourseDetailData } from '../../lib/learning/types';

const DIFFICULTY_TONE = {
  beginner: 'success',
  intermediate: 'info',
  advanced: 'accent',
} as const;

export function CourseOverviewPage() {
  const { courseSlug = '' } = useParams<{ courseSlug: string }>();
  const { isAuthenticated } = useAuth();
  const { completedLessonIds, getCourseProgress } = useProgress();

  const [course, setCourse] = useState<CourseDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCourse = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setNotFound(false);
      setError(null);
      try {
        const result = await defaultLearningApi.getCourse(courseSlug, signal);
        setCourse(result);
      } catch (err) {
        if (signal?.aborted) {
          return;
        }
        if (err instanceof ApiClientError && err.status === 404) {
          setNotFound(true);
        } else {
          setError(err instanceof Error ? err.message : 'Unable to load course details.');
        }
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [courseSlug],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadCourse(controller.signal);
    return () => controller.abort();
  }, [loadCourse]);

  if (loading) {
    return <LoadingState label="Loading course syllabus…" />;
  }

  if (notFound) {
    return (
      <Stack gap={5}>
        <ErrorState
          title="Course not found"
          message="This course does not exist or is not currently published."
        />
        <div>
          <Link
            to="/learn"
            className="inline-flex items-center gap-2 font-mono text-xs text-[var(--q-coral)] hover:underline"
          >
            <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
            Back to Learning Academy
          </Link>
        </div>
      </Stack>
    );
  }

  if (error || !course) {
    return (
      <ErrorState
        title="Could not load course"
        message={error ?? 'An unexpected error occurred.'}
        onRetry={() => {
          void loadCourse();
        }}
      />
    );
  }

  const cp = isAuthenticated ? getCourseProgress(course.id) : undefined;
  const firstLesson = course.sections[0]?.lessons[0];
  const resumeSlug = cp?.next_lesson_slug ?? firstLesson?.slug;
  const ctaLabel = cp?.is_completed
    ? 'Review from beginning'
    : (cp?.completed_lessons_count ?? 0) > 0
      ? 'Continue learning'
      : 'Start first lesson';

  return (
    <article aria-labelledby="course-overview-title" className="q-fade-in">
      <Stack gap={7}>
        <div>
          <nav
            aria-label="Breadcrumb"
            className="mb-4 font-mono text-xs text-[var(--q-text-tertiary)]"
          >
            <Link to="/learn" className="hover:text-[var(--q-coral)]">
              Learning Academy
            </Link>
            <span className="mx-2">/</span>
            <span className="text-[var(--q-text-secondary)]">{course.title}</span>
          </nav>

          <div className="mb-3 flex flex-wrap items-center gap-2.5">
            <Badge tone={DIFFICULTY_TONE[course.difficulty]}>{course.difficulty}</Badge>
            <span className="font-mono text-xs text-[var(--q-text-tertiary)]">
              {course.lesson_count} lessons · {course.required_lesson_count} required · ~
              {course.estimated_minutes} min
            </span>
            {cp?.is_completed && <Badge tone="success">Course completed</Badge>}
          </div>

          <PageHeading
            id="course-overview-title"
            title={course.title}
            lead={course.description}
            actions={
              resumeSlug && (
                <Link
                  to={`/learn/${course.slug}/${cp?.is_completed ? (firstLesson?.slug ?? resumeSlug) : resumeSlug}`}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-[var(--q-radius-small)] bg-[var(--q-action-primary-bg)] px-5 text-[length:var(--q-text-body-sm)] font-medium text-[var(--q-action-primary-fg)] transition-colors hover:bg-[var(--q-action-primary-hover)]"
                >
                  {ctaLabel}
                  <ArrowRight aria-hidden="true" className="h-4 w-4" />
                </Link>
              )
            }
          />
        </div>

        {/* Auth progress note */}
        {cp ? (
          <Surface
            tone="raised"
            padded="compact"
            className="flex flex-wrap items-center justify-between gap-4"
          >
            <div className="font-mono text-xs text-[var(--q-text-secondary)]">
              Required lessons completed:{' '}
              <span className="text-[var(--q-text-primary)]">
                {cp.completed_required_count} / {cp.total_required_count}
              </span>
            </div>
            <div className="h-2 w-full max-w-xs overflow-hidden rounded-full bg-[var(--q-surface-interactive)]">
              <div
                className="h-full bg-[var(--q-coral)] transition-[width] duration-200 motion-reduce:transition-none"
                style={{
                  width:
                    cp.total_required_count > 0
                      ? `${(cp.completed_required_count / cp.total_required_count) * 100}%`
                      : '0%',
                }}
              />
            </div>
          </Surface>
        ) : (
          <p className="m-0 rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)]/60 px-4 py-3 text-[length:var(--q-text-caption)] text-[var(--q-text-secondary)]">
            All published lessons below are publicly readable.{' '}
            <Link
              to={`/auth/login?next=${encodeURIComponent(`/learn/${course.slug}`)}`}
              className="font-medium text-[var(--q-coral)] underline underline-offset-4"
            >
              Sign in
            </Link>{' '}
            to save completion progress across sessions.
          </p>
        )}

        {/* Outcomes & prerequisites */}
        <div className="grid gap-6 md:grid-cols-2">
          <Surface tone="raised" padded="standard">
            <h2 className="m-0 font-mono text-[11px] tracking-[0.12em] text-[var(--q-sea-green)] uppercase">
              Learning Outcomes
            </h2>
            <ul className="m-0 mt-3 space-y-2 pl-5 list-disc text-[length:var(--q-text-body-sm)] leading-relaxed text-[var(--q-text-secondary)]">
              {course.learning_outcomes.map((outcome, i) => (
                <li key={i}>{outcome}</li>
              ))}
            </ul>
          </Surface>

          <Surface tone="plain" padded="standard">
            <h2 className="m-0 font-mono text-[11px] tracking-[0.12em] text-[var(--q-text-tertiary)] uppercase">
              Prerequisites
            </h2>
            <ul className="m-0 mt-3 space-y-2 pl-5 list-disc text-[length:var(--q-text-body-sm)] leading-relaxed text-[var(--q-text-secondary)]">
              {course.prerequisites.map((prereq, i) => (
                <li key={i}>{prereq}</li>
              ))}
            </ul>
          </Surface>
        </div>

        {/* Ordered sections and lessons */}
        <section aria-labelledby="syllabus-heading" className="space-y-6">
          <h2
            id="syllabus-heading"
            className="m-0 font-display text-[length:var(--q-text-h2)] font-medium text-[var(--q-text-primary)]"
          >
            Course Syllabus
          </h2>

          <div className="space-y-6">
            {course.sections.map((section, sIdx) => (
              <div
                key={section.id}
                className="overflow-hidden rounded-[var(--q-radius-panel)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)]"
              >
                <div className="border-b border-[var(--q-border-subtle)] bg-[var(--q-surface-interactive)] px-5 py-3.5">
                  <div className="font-mono text-[11px] tracking-[0.12em] text-[var(--q-text-tertiary)] uppercase">
                    Section {sIdx + 1}
                  </div>
                  <h3 className="m-0 mt-0.5 font-display text-[length:var(--q-text-h3)] font-medium text-[var(--q-text-primary)]">
                    {section.title}
                  </h3>
                  {section.description && (
                    <p className="m-0 mt-1 text-[length:var(--q-text-caption)] text-[var(--q-text-secondary)]">
                      {section.description}
                    </p>
                  )}
                </div>

                <ol className="m-0 divide-y divide-[var(--q-border-subtle)] p-0 list-none">
                  {section.lessons.map((lesson) => {
                    const isDone = isAuthenticated && completedLessonIds.has(lesson.id);
                    return (
                      <li key={lesson.id}>
                        <Link
                          to={`/learn/${course.slug}/${lesson.slug}`}
                          className="group flex flex-wrap items-start justify-between gap-4 px-5 py-4 transition-colors hover:bg-[var(--q-surface-interactive)]/60"
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            {isDone ? (
                              <CheckCircle2
                                aria-label="Completed"
                                className="mt-0.5 h-5 w-5 shrink-0 text-[var(--q-status-success)]"
                              />
                            ) : (
                              <Circle
                                aria-label="Not yet completed"
                                className="mt-0.5 h-5 w-5 shrink-0 text-[var(--q-muted-dim)]"
                              />
                            )}
                            <div className="min-w-0 space-y-1">
                              <div className="font-display text-[length:var(--q-text-h4)] font-medium text-[var(--q-text-primary)] group-hover:text-[var(--q-coral)]">
                                {lesson.title}
                              </div>
                              <p className="m-0 text-[length:var(--q-text-caption)] leading-relaxed text-[var(--q-text-secondary)]">
                                {lesson.summary}
                              </p>
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-2 font-mono text-[11px] text-[var(--q-text-tertiary)]">
                            {lesson.has_interactive_demo && (
                              <span className="inline-flex items-center gap-1 text-[var(--q-sea-green)]">
                                <Sparkles aria-hidden="true" className="h-3 w-3" />
                                Demo
                              </span>
                            )}
                            {!lesson.is_required && <Badge tone="neutral">Optional</Badge>}
                            <span className="inline-flex items-center gap-1">
                              <Clock aria-hidden="true" className="h-3 w-3" />
                              {lesson.estimated_minutes} min
                            </span>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              </div>
            ))}
          </div>
        </section>
      </Stack>
    </article>
  );
}
