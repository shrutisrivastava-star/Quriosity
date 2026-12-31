import type { FeatureEntryProps } from './FeatureEntryPage';

export const PUBLIC_FEATURE_ENTRIES: Record<'mentor', FeatureEntryProps> = {
  mentor: {
    eyebrow: 'AI Quantum Mentor',
    title: 'AI Quantum Mentor, Explainer & Debugger',
    description:
      'Context-grounded tutoring, circuit explanations, and validator-first debugging suggestions backed by curated learning references.',
    accessNote:
      'AI Quantum Mentor is currently under development. Context-grounded explanations and circuit correction previews are being prepared, and no AI tutoring session operates here yet.',
    plannedCapabilities: [
      'Deterministic circuit validation precedes AI debugging diagnoses.',
      'Context-grounded explanations referencing the active lesson, circuit, and real results.',
      'Suggested fixes previewed with explicit learner approval before application.',
    ],
  },
};
