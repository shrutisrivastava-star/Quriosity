import { defaultApiClient, isRecord } from './client';
import type {
  CourseDetailData,
  CourseListData,
  LessonCompletionData,
  LessonDetailData,
  UserProgressData,
} from '../learning/types';

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isDifficulty(value: unknown): value is 'beginner' | 'intermediate' | 'advanced' {
  return value === 'beginner' || value === 'intermediate' || value === 'advanced';
}

function isCourseListData(value: unknown): value is CourseListData {
  return (
    isRecord(value) &&
    Array.isArray(value.courses) &&
    typeof value.total_courses === 'number' &&
    typeof value.total_lessons === 'number' &&
    typeof value.total_required_lessons === 'number' &&
    value.courses.every(
      (c) =>
        isRecord(c) &&
        typeof c.id === 'string' &&
        typeof c.slug === 'string' &&
        typeof c.title === 'string' &&
        typeof c.description === 'string' &&
        isDifficulty(c.difficulty) &&
        isStringArray(c.topics) &&
        typeof c.lesson_count === 'number',
    )
  );
}

function isCourseDetailData(value: unknown): value is CourseDetailData {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.slug === 'string' &&
    typeof value.title === 'string' &&
    isDifficulty(value.difficulty) &&
    Array.isArray(value.sections) &&
    isStringArray(value.learning_outcomes) &&
    isStringArray(value.prerequisites)
  );
}

function isLessonDetailData(value: unknown): value is LessonDetailData {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.slug === 'string' &&
    typeof value.title === 'string' &&
    isDifficulty(value.difficulty) &&
    Array.isArray(value.content_blocks) &&
    isRecord(value.course) &&
    isRecord(value.section)
  );
}

function isLessonCompletionData(value: unknown): value is LessonCompletionData {
  return (
    isRecord(value) &&
    typeof value.lesson_id === 'string' &&
    typeof value.completed === 'boolean' &&
    typeof value.course_completed === 'boolean'
  );
}

function isUserProgressData(value: unknown): value is UserProgressData {
  return (
    isRecord(value) &&
    typeof value.completed_lessons_count === 'number' &&
    typeof value.total_lessons_count === 'number' &&
    typeof value.completed_courses_count === 'number' &&
    typeof value.total_courses_count === 'number' &&
    isStringArray(value.completed_lesson_ids) &&
    Array.isArray(value.courses)
  );
}

// Serverless Neon TLS + SCRAM-SHA-256-PLUS connections can exceed the 5s default on cold start.
const LEARNING_TIMEOUT_MS = 20_000;

export function createLearningApi(client = defaultApiClient) {
  return {
    async listCourses(
      params?: { difficulty?: string; q?: string },
      signal?: AbortSignal,
    ): Promise<CourseListData> {
      const search = new URLSearchParams();
      if (params?.difficulty && params.difficulty !== 'all') {
        search.set('difficulty', params.difficulty);
      }
      if (params?.q && params.q.trim()) {
        search.set('q', params.q.trim());
      }
      const queryStr = search.toString();
      const path = queryStr ? `/courses?${queryStr}` : '/courses';
      const envelope = await client.get(path, isCourseListData, {
        signal,
        timeoutMs: LEARNING_TIMEOUT_MS,
      });
      return envelope.data!;
    },

    async getCourse(courseSlugOrId: string, signal?: AbortSignal): Promise<CourseDetailData> {
      const envelope = await client.get(
        `/courses/${encodeURIComponent(courseSlugOrId)}`,
        isCourseDetailData,
        { signal, timeoutMs: LEARNING_TIMEOUT_MS },
      );
      return envelope.data!;
    },

    /** Fetch one active published lesson; always pass `courseSlugOrId` when navigating by slug. */
    async getLesson(
      lessonSlugOrId: string,
      courseSlugOrId?: string,
      signal?: AbortSignal,
    ): Promise<LessonDetailData> {
      const query = courseSlugOrId ? `?course=${encodeURIComponent(courseSlugOrId)}` : '';
      const envelope = await client.get(
        `/lessons/${encodeURIComponent(lessonSlugOrId)}${query}`,
        isLessonDetailData,
        { signal, timeoutMs: LEARNING_TIMEOUT_MS },
      );
      return envelope.data!;
    },

    /** Explicitly persist completion using canonical stable `lesson.id` (never slug). */
    async setLessonCompletion(
      lessonId: string,
      accessToken: string,
      completed = true,
    ): Promise<LessonCompletionData> {
      const envelope = await client.request(
        'PUT',
        `/lessons/${encodeURIComponent(lessonId)}/completion`,
        isLessonCompletionData,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          body: { completed },
          timeoutMs: LEARNING_TIMEOUT_MS,
        },
      );
      return envelope.data!;
    },

    async getMyProgress(accessToken: string, signal?: AbortSignal): Promise<UserProgressData> {
      const envelope = await client.get('/me/progress', isUserProgressData, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal,
        timeoutMs: LEARNING_TIMEOUT_MS,
      });
      return envelope.data!;
    },
  };
}

export const defaultLearningApi = createLearningApi();
