import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { defaultLearningApi } from '../api/learning';
import { useAuth } from '../auth/useAuth';
import type { LessonCompletionData, UserProgressData } from './types';
import { ProgressContext, type ProgressContextValue } from './useProgress';

export interface ProgressProviderProps {
  children: ReactNode;
  learningApi?: typeof defaultLearningApi;
}

export function ProgressProvider({
  children,
  learningApi = defaultLearningApi,
}: ProgressProviderProps) {
  const { isAuthenticated, isInitializing, user, withAccessToken } = useAuth();
  const [progress, setProgress] = useState<UserProgressData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mutatingLessonIds, setMutatingLessonIds] = useState<ReadonlySet<string>>(new Set());

  const activeUserIdRef = useRef<string | null>(null);
  const requestSeqRef = useRef(0);

  const loadProgress = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    const expectedUserId = user?.id ?? null;
    if (!isAuthenticated || !expectedUserId) {
      setProgress(null);
      setError(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const data = await withAccessToken((token) => learningApi.getMyProgress(token));
      if (seq !== requestSeqRef.current || activeUserIdRef.current !== expectedUserId) {
        return;
      }
      setProgress(data);
    } catch (err) {
      if (seq !== requestSeqRef.current || activeUserIdRef.current !== expectedUserId) {
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to load learning progress.');
    } finally {
      if (seq === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [isAuthenticated, user?.id, withAccessToken, learningApi]);

  // Immediately invalidate cached personal progress whenever auth state or user identity changes.
  useEffect(() => {
    const nextUserId = isAuthenticated && user ? user.id : null;
    const userChanged = activeUserIdRef.current !== nextUserId;
    activeUserIdRef.current = nextUserId;

    if (userChanged) {
      requestSeqRef.current += 1;
      setProgress(null);
      setError(null);
      setMutatingLessonIds(new Set());
    }

    if (isInitializing) {
      return;
    }

    if (nextUserId) {
      void loadProgress();
    } else {
      setProgress(null);
      setIsLoading(false);
      setError(null);
    }
  }, [isAuthenticated, isInitializing, user, loadProgress]);

  const setLessonCompleted = useCallback(
    async (lessonId: string, completed = true): Promise<LessonCompletionData> => {
      if (!isAuthenticated || !user) {
        throw new Error('Sign in to save lesson progress.');
      }
      const callerUserId = user.id;

      setMutatingLessonIds((prev) => {
        const next = new Set(prev);
        next.add(lessonId);
        return next;
      });
      try {
        // Never mark complete optimistically before backend confirms persistence.
        const result = await withAccessToken((token) =>
          learningApi.setLessonCompletion(lessonId, token, completed),
        );
        if (activeUserIdRef.current === callerUserId) {
          await loadProgress();
        }
        return result;
      } finally {
        setMutatingLessonIds((prev) => {
          const next = new Set(prev);
          next.delete(lessonId);
          return next;
        });
      }
    },
    [isAuthenticated, user, withAccessToken, learningApi, loadProgress],
  );

  const completedLessonIds = useMemo<ReadonlySet<string>>(
    () => new Set(progress?.completed_lesson_ids ?? []),
    [progress],
  );

  const getCourseProgress = useCallback(
    (courseId: string) => progress?.courses.find((c) => c.course_id === courseId),
    [progress],
  );

  const value = useMemo<ProgressContextValue>(
    () => ({
      progress,
      completedLessonIds,
      isLoading,
      error,
      mutatingLessonIds,
      refreshProgress: loadProgress,
      setLessonCompleted,
      getCourseProgress,
    }),
    [
      progress,
      completedLessonIds,
      isLoading,
      error,
      mutatingLessonIds,
      loadProgress,
      setLessonCompleted,
      getCourseProgress,
    ],
  );

  return <ProgressContext.Provider value={value}>{children}</ProgressContext.Provider>;
}
