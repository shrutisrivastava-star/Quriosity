export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced';

export interface LessonNavRef {
  id: string;
  slug: string;
  title: string;
  section_title: string;
}

export interface CourseSummary {
  id: string;
  slug: string;
  title: string;
  subtitle?: string | null;
  description: string;
  difficulty: DifficultyLevel;
  topics: string[];
  prerequisites: string[];
  estimated_minutes: number;
  sort_order: number;
  section_count: number;
  lesson_count: number;
  required_lesson_count: number;
  interactive_demo_count: number;
  first_lesson_slug?: string | null;
  curriculum_version: string;
}

export interface CourseListData {
  courses: CourseSummary[];
  curriculum_version?: string | null;
  curriculum_generation?: number;
  total_courses: number;
  total_lessons: number;
  total_required_lessons: number;
}

export interface LessonSummary {
  id: string;
  slug: string;
  title: string;
  summary: string;
  difficulty: DifficultyLevel;
  estimated_minutes: number;
  sort_order: number;
  is_required: boolean;
  is_public: boolean;
  has_interactive_demo: boolean;
  topics: string[];
}

export interface SectionDetail {
  id: string;
  slug: string;
  title: string;
  description?: string | null;
  sort_order: number;
  lessons: LessonSummary[];
}

export interface CourseDetailData {
  id: string;
  slug: string;
  title: string;
  subtitle?: string | null;
  description: string;
  difficulty: DifficultyLevel;
  topics: string[];
  prerequisites: string[];
  learning_outcomes: string[];
  estimated_minutes: number;
  sort_order: number;
  curriculum_version: string;
  curriculum_generation?: number;
  lesson_count: number;
  required_lesson_count: number;
  sections: SectionDetail[];
}

export interface CourseBreadcrumbRef {
  id: string;
  slug: string;
  title: string;
  difficulty: DifficultyLevel;
}

export interface SectionBreadcrumbRef {
  id: string;
  slug: string;
  title: string;
}

export interface FurtherReadingItem {
  title: string;
  author: string;
  source: string;
  url?: string;
  note?: string;
}

export interface WorkedExampleStep {
  explanation: string;
  latex?: string;
}

export type LessonContentBlock =
  | { type: 'heading'; level: 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'math'; latex: string; label?: string; caption?: string }
  | { type: 'definition'; term: string; text: string; latex?: string }
  | {
      type: 'callout';
      tone: 'info' | 'warning' | 'misconception' | 'tip';
      title: string;
      text: string;
      latex?: string;
    }
  | {
      type: 'worked_example';
      title: string;
      problem: string;
      steps: WorkedExampleStep[];
      conclusion: string;
    }
  | { type: 'list'; style: 'bullet' | 'ordered'; items: string[] }
  | { type: 'diagram'; diagram_id: string; caption: string; alt_text: string }
  | { type: 'interactive_demo'; demo_id: string; title: string; description: string }
  | { type: 'summary'; title: string; points: string[] }
  | { type: 'further_reading'; items: FurtherReadingItem[] };

export interface LessonDetailData {
  id: string;
  slug: string;
  title: string;
  summary: string;
  difficulty: DifficultyLevel;
  estimated_minutes: number;
  sort_order: number;
  is_required: boolean;
  is_public: boolean;
  has_interactive_demo: boolean;
  topics: string[];
  prerequisites: string[];
  learning_objectives: string[];
  sources: FurtherReadingItem[];
  content_blocks: LessonContentBlock[];
  curriculum_version: string;
  curriculum_generation?: number;
  course: CourseBreadcrumbRef;
  section: SectionBreadcrumbRef;
  previous_lesson?: LessonNavRef | null;
  next_lesson?: LessonNavRef | null;
}

export interface LessonCompletionData {
  lesson_id: string;
  lesson_slug: string;
  course_id: string;
  completed: boolean;
  completed_at?: string | null;
  curriculum_version: string;
  course_completed: boolean;
  course_completed_required_count: number;
  course_total_required_count: number;
}

export interface CourseProgressSummary {
  course_id: string;
  slug: string;
  title: string;
  difficulty: DifficultyLevel;
  completed_lessons_count: number;
  total_lessons_count: number;
  completed_required_count: number;
  total_required_count: number;
  is_completed: boolean;
  next_lesson_id?: string | null;
  next_lesson_slug?: string | null;
  next_lesson_title?: string | null;
}

export interface UserProgressData {
  completed_lessons_count: number;
  total_lessons_count: number;
  completed_required_lessons_count: number;
  total_required_lessons_count: number;
  completed_courses_count: number;
  total_courses_count: number;
  historical_completed_count: number;
  zero_required_course_rule: string;
  completed_lesson_ids: string[];
  courses: CourseProgressSummary[];
}
