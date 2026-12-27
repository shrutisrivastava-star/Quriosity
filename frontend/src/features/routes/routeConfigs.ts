import type { FeatureEntryProps } from './FeatureEntryPage';

export const PUBLIC_FEATURE_ENTRIES: Record<
  'studio' | 'code-lab' | 'visualize' | 'mentor',
  FeatureEntryProps
> = {
  studio: {
    eyebrow: 'Circuit Studio',
    title: 'Quantum Circuit Studio',
    description:
      'Visual circuit workspace for constructing quantum circuits with a clean circuit representation and deterministic validation.',
    accessNote:
      'Circuit Studio is currently under development. Interactive gate placement, circuit validation, and Qiskit code generation are being prepared, and no circuit persistence or simulator execution runs here yet.',
    plannedCapabilities: [
      'Configurable qubit and classical-bit wires with standard gates (X, Y, Z, H, S, T, RX, RY, RZ, CX, CZ, SWAP, Toffoli, measurement).',
      'Deterministic parameter and structural validation before execution.',
      'Undo/redo editing and visual-to-Qiskit code generation.',
    ],
  },
  'code-lab': {
    eyebrow: 'Code Lab',
    title: 'Python & Qiskit Code Lab',
    description:
      'Code environment for authoring supported Qiskit programs, inspecting circuit behavior, and running simulations safely.',
    accessNote:
      'Code Lab is currently under development. Browser code editing, circuit conversion, and isolated simulation execution are being prepared, and learner Python execution is not yet active.',
    plannedCapabilities: [
      'Python editor supporting documented Qiskit workflows with curated examples.',
      'Isolated simulator execution via Qiskit Aer outside the web application server.',
      'Clear reporting of unsupported Python constructs without silent truncation.',
    ],
  },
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
