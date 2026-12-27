import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import { EntanglementCorrelationDemo } from '../features/learning/components/demos/EntanglementCorrelationDemo';
import { SingleQubitGateExplorerDemo } from '../features/learning/components/demos/SingleQubitGateExplorerDemo';
import { SuperpositionMeasurementDemo } from '../features/learning/components/demos/SuperpositionMeasurementDemo';
import { MathFormula, MathText } from '../features/learning/components/MathText';

const SAMPLE_COURSES = {
  courses: [
    {
      id: 'course-qc-fundamentals',
      slug: 'quantum-computing-fundamentals',
      title: 'Quantum Computing Fundamentals',
      subtitle: 'Qubits, Dirac notation, gates.',
      description: 'Build an intuitive foundation in qubits and gates.',
      difficulty: 'beginner',
      topics: ['qubits', 'superposition'],
      prerequisites: ['Basic algebra'],
      estimated_minutes: 115,
      sort_order: 0,
      section_count: 1,
      lesson_count: 1,
      required_lesson_count: 1,
      interactive_demo_count: 1,
      first_lesson_slug: 'superposition',
      curriculum_version: '1.0.0',
    },
    {
      id: 'course-qc-advanced',
      slug: 'advanced-quantum-computing',
      title: 'Advanced Quantum Computing',
      subtitle: 'QFT and variational methods.',
      description: 'Explore QFT and hybrid variational quantum algorithms.',
      difficulty: 'advanced',
      topics: ['qft', 'vqe'],
      prerequisites: ['Quantum Systems and Algorithms'],
      estimated_minutes: 75,
      sort_order: 1,
      section_count: 1,
      lesson_count: 1,
      required_lesson_count: 1,
      interactive_demo_count: 0,
      first_lesson_slug: 'quantum-fourier-transform',
      curriculum_version: '1.0.0',
    },
  ],
  curriculum_version: '1.0.0',
  total_courses: 2,
  total_lessons: 2,
  total_required_lessons: 2,
};

const SAMPLE_COURSE_DETAIL = {
  id: 'course-qc-fundamentals',
  slug: 'quantum-computing-fundamentals',
  title: 'Quantum Computing Fundamentals',
  description: 'Build an intuitive foundation in qubits and gates.',
  difficulty: 'beginner',
  topics: ['qubits', 'superposition'],
  prerequisites: ['Basic algebra'],
  learning_outcomes: ['Understand superposition.'],
  estimated_minutes: 115,
  sort_order: 0,
  curriculum_version: '1.0.0',
  lesson_count: 1,
  required_lesson_count: 1,
  sections: [
    {
      id: 'sec-qc-behavior',
      slug: 'superposition-and-measurement',
      title: 'Superposition & Measurement',
      description: 'Linear combinations and Born rule.',
      sort_order: 0,
      lessons: [
        {
          id: 'lesson-qc-superposition',
          slug: 'superposition',
          title: 'Superposition',
          summary: 'Explore normalized single-qubit states.',
          difficulty: 'beginner',
          estimated_minutes: 18,
          sort_order: 0,
          is_required: true,
          is_public: true,
          has_interactive_demo: true,
          topics: ['superposition'],
        },
      ],
    },
  ],
};

const SAMPLE_LESSON_DETAIL = {
  id: 'lesson-qc-superposition',
  slug: 'superposition',
  title: 'Superposition',
  summary: 'Explore \\(|\\psi\\rangle = \\alpha|0\\rangle + \\beta|1\\rangle\\).',
  difficulty: 'beginner',
  estimated_minutes: 18,
  sort_order: 0,
  is_required: true,
  is_public: true,
  has_interactive_demo: true,
  topics: ['superposition'],
  prerequisites: ['Dirac Notation'],
  learning_objectives: ['Distinguish relative phase from global phase.'],
  sources: [],
  content_blocks: [
    { type: 'paragraph', text: 'Normalized states satisfy \\(|\\alpha|^2 + |\\beta|^2 = 1\\).' },
    {
      type: 'math',
      latex: '|+\\rangle = \\frac{|0\\rangle + |1\\rangle}{\\sqrt{2}}',
      label: 'Plus state',
    },
  ],
  curriculum_version: '1.0.0',
  course: {
    id: 'course-qc-fundamentals',
    slug: 'quantum-computing-fundamentals',
    title: 'Quantum Computing Fundamentals',
    difficulty: 'beginner',
  },
  section: {
    id: 'sec-qc-behavior',
    slug: 'superposition-and-measurement',
    title: 'Superposition & Measurement',
  },
  previous_lesson: null,
  next_lesson: null,
};

function jsonEnvelope(data: unknown, status = 200) {
  return new Response(
    JSON.stringify({
      data,
      meta: { request_id: 'req-test', timestamp: '2026-12-27T00:00:00Z' },
      error: null,
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

describe('Learning Academy UI, KaTeX fallback, demos, and progress tracking', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders valid KaTeX and safely falls back on invalid LaTeX without crashing', () => {
    const { rerender } = render(
      <MathText text="State \(|\psi\rangle = \alpha|0\rangle + \beta|1\rangle\) is normalized." />,
    );
    expect(screen.getByText(/is normalized\./)).toBeInTheDocument();

    rerender(<MathFormula latex="\frac{1}{2" display label="Broken formula" />);
    expect(screen.getByText('(expression preview unavailable)')).toBeInTheDocument();
    expect(screen.getByText('\\frac{1}{2')).toBeInTheDocument();
  });

  it('supports Superposition, Gate Explorer (H-Z-H), and Entanglement interactive demos', async () => {
    const user = userEvent.setup();

    const { unmount: u1 } = render(
      <SuperpositionMeasurementDemo title="Superposition" description="Adjust theta and phi." />,
    );
    await user.click(screen.getByRole('button', { name: '|0⟩' }));
    expect(screen.getByText('100.0%')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reset' }));
    u1();

    const { unmount: u2 } = render(
      <SingleQubitGateExplorerDemo title="Gate Explorer" description="Apply gates." />,
    );
    await user.click(screen.getByRole('button', { name: /Apply H gate/i }));
    await user.click(screen.getByRole('button', { name: /Apply Z gate/i }));
    await user.click(screen.getByRole('button', { name: /Apply H gate/i }));
    expect(
      screen.getByText(/turned the invisible Z phase flip into a measurable X bit flip/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/P\(0\)=0\.0%, P\(1\)=100\.0%/)).toBeInTheDocument();
    u2();

    render(<EntanglementCorrelationDemo title="Bell Explorer" description="Compare states." />);
    expect(screen.getByText('Entangled state')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'X⊗X' }));
    await user.click(screen.getByRole('button', { name: '|++⟩ (separable)' }));
    expect(screen.getByText('Separable product state')).toBeInTheDocument();
    expect(screen.getByText(/no local measurement reveals/i)).toBeInTheDocument();
  });

  it('filters courses on /learn by difficulty and search query', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/session-token')) {
        return new Response(
          JSON.stringify({
            data: null,
            meta: { request_id: 'req-guest', timestamp: '2026-12-27T00:00:00Z' },
            error: { code: 'AUTH_COOKIE_MISSING', message: 'No session.' },
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/courses')) {
        return jsonEnvelope(SAMPLE_COURSES);
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/learn']}>
        <App enableDevRoutes={false} />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { name: 'Quantum Computing Fundamentals' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Advanced Quantum Computing' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Advanced' }));
    expect(
      screen.queryByRole('heading', { name: 'Quantum Computing Fundamentals' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Advanced Quantum Computing' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'All levels' }));
    await user.type(screen.getByRole('searchbox', { name: /Search courses/i }), 'qubits');
    expect(
      screen.getByRole('heading', { name: 'Quantum Computing Fundamentals' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Advanced Quantum Computing' }),
    ).not.toBeInTheDocument();
  });

  it('allows public reading with safe sign-in return link and never marks complete on failed request', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/session-token')) {
        return new Response(
          JSON.stringify({
            data: null,
            meta: { request_id: 'req-guest', timestamp: '2026-12-27T00:00:00Z' },
            error: { code: 'AUTH_COOKIE_MISSING', message: 'No session.' },
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/lessons/superposition')) {
        return jsonEnvelope(SAMPLE_LESSON_DETAIL);
      }
      if (url.includes('/courses/quantum-computing-fundamentals')) {
        return jsonEnvelope(SAMPLE_COURSE_DETAIL);
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(
      <MemoryRouter initialEntries={['/learn/quantum-computing-fundamentals/superposition']}>
        <App enableDevRoutes={false} />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: 'Superposition' })).toBeInTheDocument();
    const signInLink = screen.getByRole('link', { name: /Sign in to save progress/i });
    expect(signInLink).toHaveAttribute(
      'href',
      '/auth/login?next=%2Flearn%2Fquantum-computing-fundamentals%2Fsuperposition',
    );
  });

  it('does not show false completed state when completion PUT fails for authenticated user', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/session-token')) {
        return jsonEnvelope({
          access_token: 'tok-test',
          token_type: 'Bearer',
          expires_in: 900,
          user: {
            id: 'user-1',
            email: 'a@example.invalid',
            display_name: 'Alice',
            is_active: true,
            created_at: '2026-12-27T00:00:00Z',
          },
        });
      }
      if (url.endsWith('/me/progress')) {
        return jsonEnvelope({
          completed_lessons_count: 0,
          total_lessons_count: 1,
          completed_required_lessons_count: 0,
          total_required_lessons_count: 1,
          completed_courses_count: 0,
          total_courses_count: 1,
          historical_completed_count: 0,
          zero_required_course_rule: 'Rule',
          completed_lesson_ids: [],
          courses: [],
        });
      }
      if (url.includes('/completion') && init?.method === 'PUT') {
        return new Response(
          JSON.stringify({
            data: null,
            meta: { request_id: 'req-fail', timestamp: '2026-12-27T00:00:00Z' },
            error: { code: 'DATABASE_UNAVAILABLE', message: 'Backend temporarily down.' },
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/lessons/superposition')) {
        return jsonEnvelope(SAMPLE_LESSON_DETAIL);
      }
      if (url.includes('/courses/quantum-computing-fundamentals')) {
        return jsonEnvelope(SAMPLE_COURSE_DETAIL);
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/learn/quantum-computing-fundamentals/superposition']}>
        <App enableDevRoutes={false} />
      </MemoryRouter>,
    );

    const completeBtn = await screen.findByRole('button', { name: 'Mark lesson complete' });
    await user.click(completeBtn);

    await waitFor(() => {
      expect(screen.getByText('Could not update completion')).toBeInTheDocument();
    });
    // Button must remain "Mark lesson complete", never falsely flipped to "Completed"!
    expect(screen.getByRole('button', { name: 'Mark lesson complete' })).toBeInTheDocument();
  });

  it('displays real authenticated learning progress totals in My Workspace', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/session-token')) {
        return jsonEnvelope({
          access_token: 'tok-ws',
          token_type: 'Bearer',
          expires_in: 900,
          user: {
            id: 'user-ws',
            email: 'ws@example.invalid',
            display_name: 'Workspace Learner',
            is_active: true,
            created_at: '2026-12-27T00:00:00Z',
          },
        });
      }
      if (url.endsWith('/me/progress')) {
        return jsonEnvelope({
          completed_lessons_count: 5,
          total_lessons_count: 16,
          completed_required_lessons_count: 5,
          total_required_lessons_count: 16,
          completed_courses_count: 1,
          total_courses_count: 3,
          historical_completed_count: 0,
          zero_required_course_rule: 'Rule',
          completed_lesson_ids: ['a', 'b', 'c', 'd', 'e'],
          courses: [],
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(
      <MemoryRouter initialEntries={['/workspace']}>
        <App enableDevRoutes={false} />
      </MemoryRouter>,
    );

    expect(await screen.findByText('5 / 16')).toBeInTheDocument();
    expect(screen.getByText('1 / 3')).toBeInTheDocument();
  });
});
