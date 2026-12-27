import { createContext, useContext } from 'react';
import type { CourseProgressSummary, LessonCompletionData, UserProgressData } from './types';

export interface ProgressContextValue {
  progress: UserProgressData | null;
  completedLessonIds: ReadonlySet<string>;
  isLoading: boolean;
  error: string | null;
  mutatingLessonIds: ReadonlySet<string>;
  refreshProgress: () => Promise<void>;
  setLessonCompleted: (lessonId: string, completed?: boolean) => Promise<LessonCompletionData>;
  getCourseProgress: (courseId: string) => CourseProgressSummary | undefined;
}

export const ProgressContext = createContext<ProgressContextValue | null>(null);

export function useProgress(): ProgressContextValue {
  const ctx = useContext(ProgressContext);
  if (!ctx) {
    throw new Error('useProgress must be used inside ProgressProvider.');
  }
  return ctx;
}
