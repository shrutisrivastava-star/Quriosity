import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, BookOpen, Clock, Layers, Search, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Divider, Stack } from '../../components/layout';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  PageHeading,
} from '../../components/ui';
import { defaultLearningApi } from '../../lib/api/learning';
import { useAuth } from '../../lib/auth/useAuth';
import { useProgress } from '../../lib/learning/useProgress';
import type { CourseListData, DifficultyLevel } from '../../lib/learning/types';

type DifficultyFilter = 'all' | DifficultyLevel;

const DIFFICULTY_TABS: ReadonlyArray<{ id: DifficultyFilter; label: string }> = [
  { id: 'all', label: 'All levels' },
  { id: 'beginner', label: 'Beginner' },
  { id: 'intermediate', label: 'Intermediate' },
  { id: 'advanced', label: 'Advanced' },
];

const DIFFICULTY_TONE = {
  beginner: 'success',
  intermediate: 'info',
  advanced: 'accent',
} as const;

export function CourseCataloguePage() {
  const { isAuthenticated } = useAuth();
  const { progress, getCourseProgress } = useProgress();

  const [data, setData] = useState<CourseListData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [difficulty, setDifficulty] = useState<DifficultyFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const loadCourses = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const result = await defaultLearningApi.listCourses(undefined, signal);
      setData(result);
    } catch (err) {
      if (signal?.aborted) {
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to load the course catalogue.');
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadCourses(controller.signal);
    return () => controller.abort();
  }, [loadCourses]);

  const filteredCourses = useMemo(() => {
    if (!data) {
      return [];
    }
    const q = searchQuery.trim().toLowerCase();
    return data.courses.filter((course) => {
      if (difficulty !== 'all' && course.difficulty !== difficulty) {
        return false;
      }
      if (!q) {
        return true;
      }
      const haystack = [
        course.title,
        course.subtitle ?? '',
        course.description,
        course.difficulty,
        ...course.topics,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [data, difficulty, searchQuery]);

  return (
    <section aria-labelledby="academy-catalogue-title" className="q-fade-in">
      <Stack gap={7}>
        <PageHeading
          id="academy-catalogue-title"
          eyebrow="Learning Academy"
          title="Quantum Learning Academy"
          lead="Structured courses from single-qubit fundamentals through foundational algorithms and hybrid variational methods—readable without an account, with optional progress tracking when signed in."
          actions={
            data && (
              <div className="font-mono text-xs text-[var(--q-text-tertiary)]">
                {data.total_courses} courses · {data.total_lessons} published lessons
              </div>
            )
          }
        />

        {isAuthenticated && progress && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--q-radius-panel)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)] px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 font-mono text-xs">
              <div>
                <span className="text-[var(--q-text-tertiary)] uppercase">Lessons completed: </span>
                <span className="text-[var(--q-text-primary)]">
                  {progress.completed_lessons_count} / {progress.total_lessons_count}
                </span>
              </div>
              <div>
                <span className="text-[var(--q-text-tertiary)] uppercase">Courses completed: </span>
                <span className="text-[var(--q-text-primary)]">
                  {progress.completed_courses_count} / {progress.total_courses_count}
                </span>
              </div>
            </div>
            <Link
              to="/workspace"
              className="font-mono text-xs text-[var(--q-coral)] hover:underline"
            >
              View in My Workspace →
            </Link>
          </div>
        )}

        {/* Filter & search toolbar */}
        <div className="flex flex-col gap-4 border-y border-[var(--q-border-subtle)] py-4 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="group"
            aria-label="Filter courses by difficulty"
            className="flex flex-wrap gap-2"
          >
            {DIFFICULTY_TABS.map((tab) => {
              const active = difficulty === tab.id;
              return (
                <Button
                  key={tab.id}
                  variant={active ? 'primary' : 'secondary'}
                  size="compact"
                  aria-pressed={active}
                  onClick={() => setDifficulty(tab.id)}
                >
                  {tab.label}
                </Button>
              );
            })}
          </div>

          <div className="relative w-full lg:max-w-xs">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--q-text-tertiary)]"
            />
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search topics, algorithms, concepts…"
              aria-label="Search courses and topics"
              className="pl-9"
            />
          </div>
        </div>

        {loading && <LoadingState label="Loading published curriculum…" />}

        {!loading && error && (
          <ErrorState
            title="Could not load courses"
            message={error}
            onRetry={() => {
              void loadCourses();
            }}
          />
        )}

        {!loading && !error && filteredCourses.length === 0 && (
          <EmptyState
            icon={<BookOpen aria-hidden="true" className="h-5 w-5" />}
            title="No matching courses"
            description="No published courses match the selected level or search term."
            action={
              <Button
                variant="secondary"
                size="compact"
                onClick={() => {
                  setDifficulty('all');
                  setSearchQuery('');
                }}
              >
                Reset filters
              </Button>
            }
          />
        )}

        {!loading && !error && filteredCourses.length > 0 && (
          <div className="divide-y divide-[var(--q-border-subtle)] border-b border-[var(--q-border-subtle)]">
            {filteredCourses.map((course, idx) => {
              const cp = isAuthenticated ? getCourseProgress(course.id) : undefined;
              const isStarted = (cp?.completed_lessons_count ?? 0) > 0;
              const continueSlug = cp?.next_lesson_slug ?? course.first_lesson_slug;
              const ctaHref =
                isStarted && continueSlug
                  ? `/learn/${course.slug}/${continueSlug}`
                  : `/learn/${course.slug}`;
              const ctaLabel = cp?.is_completed
                ? 'Review course'
                : isStarted
                  ? 'Continue learning'
                  : 'Start learning';

              return (
                <article
                  key={course.id}
                  aria-labelledby={`course-title-${course.id}`}
                  className="py-8 first:pt-2"
                >
                  <div className="grid gap-6 lg:grid-cols-[1fr_240px] lg:items-start">
                    <div className="min-w-0 space-y-3">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-mono text-xs text-[var(--q-text-tertiary)]">
                          0{idx + 1}
                        </span>
                        <Badge tone={DIFFICULTY_TONE[course.difficulty]}>{course.difficulty}</Badge>
                        {cp?.is_completed && <Badge tone="success">Completed</Badge>}
                      </div>

                      <h2
                        id={`course-title-${course.id}`}
                        className="m-0 font-display text-[length:var(--q-text-h1)] leading-[1.12] font-medium text-[var(--q-text-primary)]"
                      >
                        <Link
                          to={`/learn/${course.slug}`}
                          className="transition-colors hover:text-[var(--q-coral)]"
                        >
                          {course.title}
                        </Link>
                      </h2>

                      <p className="m-0 max-w-[68ch] text-[length:var(--q-text-body)] leading-relaxed text-[var(--q-text-secondary)]">
                        {course.description}
                      </p>

                      {course.prerequisites.length > 0 && (
                        <p className="m-0 text-[length:var(--q-text-caption)] text-[var(--q-text-tertiary)]">
                          <span className="font-mono uppercase tracking-[0.06em]">
                            Prerequisites:{' '}
                          </span>
                          {course.prerequisites[0]}
                        </p>
                      )}

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {course.topics.slice(0, 6).map((topic) => (
                          <button
                            key={topic}
                            type="button"
                            onClick={() => setSearchQuery(topic.replaceAll('-', ' '))}
                            className="rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--q-text-secondary)] transition-colors hover:border-[var(--q-coral)] hover:text-[var(--q-text-primary)]"
                          >
                            {topic.replaceAll('-', ' ')}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col gap-4 rounded-[var(--q-radius-panel)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)] p-4">
                      <dl className="m-0 space-y-2 font-mono text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <dt className="flex items-center gap-1.5 text-[var(--q-text-tertiary)]">
                            <Layers aria-hidden="true" className="h-3.5 w-3.5" />
                            Lessons
                          </dt>
                          <dd className="m-0 text-[var(--q-text-primary)]">
                            {course.lesson_count} ({course.required_lesson_count} req.)
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <dt className="flex items-center gap-1.5 text-[var(--q-text-tertiary)]">
                            <Clock aria-hidden="true" className="h-3.5 w-3.5" />
                            Est. time
                          </dt>
                          <dd className="m-0 text-[var(--q-text-primary)]">
                            ~{course.estimated_minutes} min
                          </dd>
                        </div>
                        {course.interactive_demo_count > 0 && (
                          <div className="flex items-center justify-between gap-2">
                            <dt className="flex items-center gap-1.5 text-[var(--q-text-tertiary)]">
                              <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
                              Demos
                            </dt>
                            <dd className="m-0 text-[var(--q-sea-green)]">
                              {course.interactive_demo_count} interactive
                            </dd>
                          </div>
                        )}
                      </dl>

                      {cp && (
                        <div className="space-y-1.5 border-t border-[var(--q-border-subtle)] pt-3">
                          <div className="flex justify-between font-mono text-[11px]">
                            <span className="text-[var(--q-text-tertiary)]">Progress</span>
                            <span className="text-[var(--q-text-primary)]">
                              {cp.completed_required_count} / {cp.total_required_count}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--q-surface-interactive)]">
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
                        </div>
                      )}

                      <Link
                        to={ctaHref}
                        className="inline-flex h-10 items-center justify-center gap-2 rounded-[var(--q-radius-small)] bg-[var(--q-action-primary-bg)] px-4 text-[length:var(--q-text-body-sm)] font-medium text-[var(--q-action-primary-fg)] transition-colors hover:bg-[var(--q-action-primary-hover)]"
                      >
                        {ctaLabel}
                        <ArrowRight aria-hidden="true" className="h-4 w-4" />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <Divider />

        <p className="m-0 font-mono text-[11px] text-[var(--q-text-tertiary)]">
          Public lessons are readable without an account. Sign in to persist explicit lesson
          completion across sessions.
        </p>
      </Stack>
    </section>
  );
}
