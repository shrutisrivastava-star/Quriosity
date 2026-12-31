import type { FeatureEntryProps } from './FeatureEntryPage';

export const PUBLIC_FEATURE_ENTRIES: Record<'visualize' | 'mentor', FeatureEntryProps> = {
  visualize: {
    eyebrow: 'Visualization Lab',
    title: 'Quantum Visualization Lab',
    description:
      'Scientific inspection views for simulation outputs, statevectors, complex amplitudes, measurement probabilities, and single-qubit pure states.',
    accessNote:
      'Visualization Lab is coming soon. Full simulation histograms, amplitude tables, and stepwise inspection are under development alongside the interactive single-qubit Bloch preview on the home page.',
    plannedCapabilities: [
      'Theoretical statevectors and finite-shot measurement histograms clearly separated.',
      'Bloch sphere visualizations reserved for supported single-qubit pure states.',
      'Honest capability indicators for entangled or mixed multi-qubit states.',
    ],
  },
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
