# Quriosity — Frontend Design & Architecture Specification

**Product:** Quriosity  
**Tagline:** Explore. Experiment. Understand.  
**Document:** `design.md`  
**Version:** V1.0 — Draft for review  
**Status:** Design direction and frontend architecture specification  
**Primary reference:** User-provided PELAGIC website prompt  
**Audience:** Product team, frontend developers, Antigravity coding agent, reviewers

---

## 1. Purpose

This document defines the visual language, user experience, page layouts, responsive behavior, interaction patterns, and frontend architecture for Quriosity V1.

The user-provided PELAGIC reference is the primary visual inspiration. Quriosity should inherit its **cinematic, editorial, atmospheric, carefully composed visual character** rather than its ocean subject matter or exact website implementation.

The goal is not to reproduce PELAGIC page-for-page. The goal is to create a quantum-learning product that feels equally intentional and immersive while remaining highly usable for reading lessons, editing circuits, writing code, running simulations, inspecting results, and asking for help.

This is both a design specification and a frontend architecture guide. It is not permission to build unapproved product features.

### 1.1 Product experience

Quriosity is a hybrid learning platform and quantum laboratory. Its core learning cycle is:

1. **Learn** a concept through a structured lesson.
2. **Build** a circuit visually or with Python.
3. **Predict** the expected result before running it.
4. **Execute** it using a real quantum simulator.
5. **Visualize** states, probabilities, amplitudes, and measurement outcomes.
6. **Understand** the behavior with grounded explanations and debugging assistance.
7. **Save** the circuit, experiment, and learning progress.

The interface must make this cycle feel connected. It must not feel like a collection of unrelated tools.

### 1.2 V1 product boundaries

V1 includes:

- Public landing page and public introductory learning/demo access.
- Student registration and login.
- Learning Academy and structured lessons.
- Quantum Circuit Studio.
- Python Code Lab.
- Quantum Simulation Engine integration.
- Quantum Visualization Lab.
- AI Quantum Mentor.
- Circuit Explainer, Circuit Debugger, and prediction-before-execution workflow.
- My Workspace for saved circuits, saved code experiments, and basic lesson/course completion counts.

V1 does **not** include:

- A generic dashboard.
- Quizzes, MCQs, flashcards, graded exercises, or assessment modules.
- Instructor dashboards or classroom management.
- Performance analytics, topic mastery analytics, or leaderboards.
- Real-time collaboration or social feeds.
- Multi-backend UI or multi-backend comparison.
- Real quantum hardware execution.

Do not introduce excluded features through design shortcuts such as a “Progress Dashboard”, “Achievements” page, “Classroom” menu, or “Assessment Centre”.

---

## 2. Reference interpretation: PELAGIC → Quriosity

### 2.1 What to carry over

The PELAGIC reference establishes a recognizable design language. Preserve these qualities throughout Quriosity:

- Cinematic, immersive first impression.
- Dark, deep-toned visual foundation.
- Large, expressive editorial typography.
- Warm, restrained text contrast rather than harsh white-on-black everywhere.
- Muted technical labels in a monospaced typeface.
- Thin rules, subtle borders, carefully controlled spacing, and asymmetric layouts.
- Interfaces that resemble precise scientific instruments.
- Purposeful motion and layered entrances rather than excessive animation.
- Clear, quiet hierarchy: one dominant focus at a time.
- Responsive layouts that are deliberately composed, not merely squeezed down.

### 2.2 What must change for Quriosity

PELAGIC is a cinematic one-page ocean-listening concept. Quriosity is a multi-page learning and engineering product. Therefore:

- Apply the full cinematic scroll treatment primarily to the public landing-page introduction. Do not make users scroll through a 300svh animation every time they enter the application.
- Inside the product, prioritize stable navigation, readable content, editing precision, and task continuity.
- Replace whale photography and ocean acoustic motifs with quantum-inspired graphics: qubit state diagrams, Bloch-sphere geometry, circuit wires, amplitudes, probability distributions, state-vector notation, and restrained orbital/ring motifs.
- Use the reference's visual rhythm and compositional confidence, not its brand, content, photo, SVG artwork, or exact copy.
- Do not reuse the PELAGIC name, logo, supplied ocean photograph, whale annotations, field-note text, or ocean-specific assets in Quriosity.
- Do not copy the PELAGIC vanilla HTML/CSS/JS implementation. Quriosity uses the approved React + TypeScript frontend architecture.

### 2.3 Product design principle

**Cinematic at the edges; precise in the laboratory.**

The landing page can be atmospheric and expressive. The learning and laboratory surfaces must be calm, legible, predictable, and efficient. Visual drama must never obscure technical information or make core controls difficult to discover.

---

## 3. Visual identity

### 3.1 Brand

- **Name:** Quriosity
- **Tagline:** Explore. Experiment. Understand.
- **Brand personality:** Curious, intelligent, thoughtful, scientific, approachable, exploratory.
- **Avoid:** Childish classroom styling, generic corporate SaaS styling, neon cyberpunk styling, excessive glassmorphism, and decorative “AI magic” effects.

### 3.2 Recommended color system

The initial palette deliberately adapts the reference's ink/cream/sea-green/coral relationship. It is the proposed V1 design system and can be tuned during visual QA, but changes should be recorded rather than improvised page-by-page.

| Token | Initial value | Usage |
|---|---|---|
| `--q-ink` | `#04191E` | Primary page background |
| `--q-ink-raised` | `#08262B` | Raised panels, editor surfaces |
| `--q-ink-soft` | `#0D3035` | Secondary panels, selected surfaces |
| `--q-cream` | `#F0F2E8` | Primary text and high-emphasis controls |
| `--q-muted` | `#ADC1BE` | Secondary text |
| `--q-muted-dim` | `#78938F` | Tertiary labels and hints |
| `--q-coral` | `#FA805B` | Primary accent, active markers, key actions |
| `--q-sea-green` | `#92B4AF` | Secondary accent, state/visualization highlights |
| `--q-rule` | `rgba(213, 236, 225, 0.20)` | Dividers and subtle borders |
| `--q-danger` | `#F07878` | Errors and destructive warnings |
| `--q-success` | `#8FC6A9` | Successful execution/save confirmation |
| `--q-warning` | `#E7B56A` | Caution and resource warnings |

#### Color usage rules

- Keep the overall interface dark by default in V1.
- Use cream for readable text, not pure white for every element.
- Use coral sparingly for the main action, selected tabs, active circuit gate outlines, focus highlights, or important state changes.
- Use sea-green for supporting quantum-state visualizations and secondary emphasis.
- Never use color alone to communicate success, failure, gate type, measurement, or selection. Pair color with text, labels, icons, or shape.
- Avoid large glowing gradients and decorative light blobs.
- Ensure text and controls remain legible against translucent surfaces.
- If an alternate theme is proposed later, it must preserve semantic token roles and be documented as a deliberate product decision.

### 3.3 Typography

Use the following font roles, matching the editorial tone of the reference:

| Font | Role | Typical usage |
|---|---|---|
| **Space Grotesk** | Display and editorial headings | Landing title, page titles, major section headings, prominent numerical values |
| **DM Sans** | Product interface and reading | Navigation, body copy, lesson content, buttons, forms, tooltips |
| **IBM Plex Mono** | Technical and instrument labels | Qubit labels, gate parameters, state notation, coordinates, metadata, execution IDs, compact labels |

Typography rules:

- Use large display type only where there is a clear editorial purpose.
- Use a comfortable reading measure for lesson content; do not stretch long paragraphs across the full viewport.
- Use monospaced text for technical metadata and short labels, not for long explanations.
- Mathematical expressions must use a dedicated math renderer (KaTeX is the preferred initial option, subject to dependency validation).
- Preserve line-height and spacing around equations, code, and diagrams so they remain readable at mobile widths.
- Do not use all-uppercase text for long descriptions. Uppercase is reserved for short instrument-style labels.

### 3.4 Spacing, sizing, and layout tokens

Use a consistent spacing scale and CSS variables rather than one-off pixel values.

Proposed base tokens:

```css
:root {
  --q-space-1: 4px;
  --q-space-2: 8px;
  --q-space-3: 12px;
  --q-space-4: 16px;
  --q-space-5: 24px;
  --q-space-6: 32px;
  --q-space-7: 48px;
  --q-space-8: 64px;

  --q-gutter: clamp(20px, 4.2vw, 72px);
  --q-content-max: 1440px;
  --q-reading-max: 760px;
  --q-radius-small: 3px;
  --q-radius-panel: 8px;
  --q-ease-out: cubic-bezier(.16, 1, .3, 1);
}
```

- Prefer generous page margins and deliberate whitespace.
- Use thin dividers to organize related content.
- Use small corner radii. Avoid pill-shaped containers as the default visual language.
- Do not place every section inside a separate rounded card.
- Use panels only when they represent a real working surface or a meaningful grouping.

### 3.5 Borders, surfaces, shadows

- Use low-contrast borders and hairline dividers.
- Use restrained shadows for overlays and raised panels only.
- A translucent panel may be used for a laboratory surface, but text and controls must remain stable and readable.
- Avoid excessive blur/backdrop-filter use because it can reduce performance and text clarity.
- Avoid stacking many layers of nested cards.

### 3.6 Iconography and graphic language

- Use one consistent line-icon family for general controls.
- Quantum diagrams should be purpose-built and technically meaningful.
- Use SVG for circuit gates, qubit wires, simple state diagrams, probability indicators, and diagrams where precise labels are important.
- Use Three.js only for visualizations that genuinely need a 3D scene, such as an interactive Bloch sphere. Lazy-load that module.
- Use subtle rings, axes, node markers, dashed guides, and measured grids to evoke scientific instrumentation.
- Do not add decorative icons that do not communicate an action or concept.

---

## 4. Global application experience

### 4.1 Public and authenticated access

Quriosity is publicly explorable, but user-specific persistence requires an account.

**Public visitors can:**

- View the landing page.
- Browse the public course catalogue.
- Read introductory/public lessons.
- Try designated public demonstrations and sample circuits.
- Explore a limited non-persistent demonstration of laboratory features where supported.

**Login is required to:**

- Save or update circuits and code experiments.
- Persist lesson completion.
- Keep personal experiment history.
- Save AI Mentor conversation history.
- Access user-specific workspace data and personalized continuity.

Do not block introductory learning behind an account wall. Do not imply that guest work is saved. Clearly communicate when an action requires signing in.

### 4.2 Application shell

The authenticated and public application share a coherent shell:

- Top masthead with Quriosity wordmark and primary navigation.
- A restrained page-level location/title area where useful.
- Main content region.
- Contextual side panels only on pages where they support the task.
- Toast/status region for confirmations and non-blocking errors.
- Responsive mobile navigation.

The masthead should feel editorial and lightweight, inspired by PELAGIC's fixed asymmetric masthead. It must not become a centered rounded navigation capsule.

Recommended primary navigation:

- **Learn** — Learning Academy.
- **Circuit Studio** — Visual circuit builder.
- **Code Lab** — Python/Qiskit environment.
- **Visualize** — Quantum Visualization Lab.
- **Mentor** — AI Quantum Mentor.
- **My Workspace** — saved work and basic completion summary.

At narrower widths, collapse this into a deliberate menu/drawer. Do not cram all destinations into a tiny horizontal row.

### 4.3 Navigation behavior

- Use real route navigation for major product areas.
- Preserve unsaved circuit/code state when moving to a route only when the user has an explicit save/draft mechanism; warn before destructive navigation where appropriate.
- Keep the current course/lesson context visible in the lesson viewer.
- Use breadcrumbs for nested course and lesson locations, not for every small interaction.
- Use tabs only for closely related views within one tool.
- Avoid deep, ambiguous navigation labels.
- The logo returns to the landing page.

### 4.4 Route map

The following is the recommended V1 route structure. Route names may be adjusted to the final implementation, but equivalent destinations and access boundaries must remain.

| Route | Page | Access |
|---|---|---|
| `/` | Public landing page | Public |
| `/learn` | Course catalogue | Public |
| `/learn/:courseSlug` | Course overview and lesson list | Public |
| `/learn/:courseSlug/:lessonSlug` | Lesson viewer | Public for published lessons; sign-in for persistence |
| `/studio` | Quantum Circuit Studio | Public demo; sign-in to save |
| `/studio/circuits/:circuitId` | Saved circuit editor | Authenticated owner |
| `/code-lab` | Python Code Lab | Public examples; sign-in to save |
| `/visualize` | Visualization Lab | Public demonstrations; sign-in for personal history |
| `/mentor` | AI Quantum Mentor | Public/guest behavior subject to backend limits; sign-in for saved history and personalization |
| `/workspace` | My Workspace | Authenticated |
| `/auth/login` | Login | Public |
| `/auth/register` | Registration | Public |
| `/auth/callback` | Authentication callback | System route |

Do not create `/dashboard`, `/instructor`, `/assessments`, `/quizzes`, or `/analytics` routes in V1.

---

## 5. Page-level design specifications

## 5.1 Public landing page

### Purpose

Introduce Quriosity as a place where abstract quantum concepts become understandable through learning, experimentation, and visualization. The page should immediately communicate that the product is both an academy and a working quantum laboratory.

### Visual direction

- Use a cinematic dark hero inspired by PELAGIC.
- Use one strong editorial headline and a short supporting statement.
- Use a quantum-inspired motion/visual composition: a qubit state evolving, a clean circuit line, a restrained Bloch-sphere/ring construction, or a probability field.
- Avoid random stock imagery of glowing brains, generic AI robots, or generic circuit-board backgrounds.
- Use a confident, asymmetric layout rather than a grid of marketing cards.
- Keep the brand and navigation visible without a large opaque header block.

### Suggested content hierarchy

1. Masthead with Quriosity identity and primary navigation.
2. Hero headline, concise introduction, and primary action such as “Start exploring”.
3. A visual transition into the learning/laboratory concept.
4. A concise explanation of the Learn → Build → Predict → Execute → Visualize → Understand loop.
5. A small number of curated entry points into the Academy and Quantum Lab.
6. A simple footer with essential links only.

This hierarchy is a design recommendation, not fixed marketing copy. Do not invent testimonials, pricing, partner logos, impact statistics, or claims of real-hardware access.

### Motion

- A smooth cinematic entrance/scroll transition is acceptable on the landing page.
- The transition must not hijack scroll, block controls, delay access to content, or become a prerequisite to navigating.
- Keep motion short and purposeful; avoid reproducing PELAGIC's exact 300svh ocean camera sequence.
- Provide a reduced-motion experience that presents the same information without animation.
- Do not run expensive 3D animation continuously when the section is off-screen.

### Acceptance criteria

- A first-time visitor can identify Quriosity's purpose and reach learning or a public demo quickly.
- The visual identity is recognizably aligned with the PELAGIC reference.
- The page works without animation and on narrow screens.
- No non-existent backend, live simulator, or hardware capability is claimed.

## 5.2 Learning Academy — catalogue

### Purpose

Help learners discover the structured quantum computing curriculum.

### Layout

- Editorial page title and short explanatory copy.
- Clear beginner, intermediate, and advanced grouping.
- Course entries should favor a well-composed list or structured rows over a large grid of generic cards.
- Show course title, concise description, level, and lesson count.
- Provide topic navigation/search if the curriculum size justifies it.
- Keep the page visually calm; do not make it resemble a student analytics dashboard.

### Content scope

Initial topics include:

**Beginner**
- Classical computing vs quantum computing.
- Qubits.
- Dirac notation.
- Superposition.
- Measurement.
- Quantum gates.
- Bloch sphere.

**Intermediate**
- Entanglement.
- Tensor products.
- Quantum circuits.
- Deutsch–Jozsa algorithm.
- Quantum teleportation.
- Grover's algorithm.

**Advanced**
- Quantum Fourier Transform.
- Shor's algorithm.
- Variational quantum algorithms.

The exact number and ordering of lessons are content decisions. Do not invent curriculum completion data or mark lessons complete by default.

## 5.3 Course overview

### Layout

- Course title, level, concise learning outcomes, and an editorial introduction.
- A vertical or grouped lesson list with clear ordering.
- Lesson completion indicators only when an authenticated learner's state is available.
- Show public lesson access clearly.
- Show a minimal course completion status; do not add scores, ranking, or mastery analytics.

### Interactions

- Select a lesson to open the lesson viewer.
- Allow the learner to continue from the next incomplete lesson when persisted progress exists.
- For guests, do not imply that completion will persist between sessions.

## 5.4 Lesson viewer

### Purpose

Deliver readable, structured educational content while providing enough interaction to connect theory with quantum behavior.

### Desktop layout

Use a balanced three-region composition where viewport space allows:

- **Left:** course/lesson navigation, collapsible.
- **Center:** primary lesson content with a controlled reading width.
- **Right:** contextual concept visualization, equation notes, or relevant circuit demonstration.

The right region must not be a permanent empty panel. If there is no relevant visualization, allow the lesson body to use more width.

### Content components

- Lesson title and introduction.
- Structured sections and subheadings.
- Paragraphs and worked examples.
- KaTeX-rendered equations and Dirac notation.
- SVG diagrams and quantum-state illustrations.
- Interactive concept demonstrations where relevant.
- “Open in Circuit Studio” or “Try this example” actions when an actual supported example exists.
- Previous/next lesson navigation.
- Mark lesson complete / completed state.

### Lesson completion behavior

- Completion is an explicit learner action or a clearly defined completion event approved by the product requirements.
- Store completion state per user and lesson.
- Course completion is derived when all required lessons in that course are marked complete.
- Do not infer course completion from time spent or scrolling.
- Guests may read content but must sign in to persist completion.

### Exclusions

No quizzes, flashcards, MCQs, graded exercises, score summaries, or instructor comments in V1.

## 5.5 Quantum Circuit Studio

### Purpose

Provide a precise visual environment to construct, inspect, validate, and save quantum circuits.

### Visual treatment

The Studio should feel like a scientific instrument: dark work surface, subtle grid, crisp qubit wires, clean gate symbols, restrained accent color, clear selection state, and carefully aligned parameter controls.

Do not sacrifice editing clarity for decorative effects. The circuit itself is the main visual focus.

### Recommended desktop layout

- **Top toolbar:** circuit title, save state, undo, redo, clear/reset, and execution/next-step actions where appropriate.
- **Left gate palette:** gate categories and available gate controls.
- **Center canvas:** circuit grid, qubit/classical wires, gate placement, connections, and measurement operations.
- **Right inspector:** selected gate parameters, qubit/wire properties, and validation feedback.
- **Lower or adjacent result area:** prediction and run status/results when part of the current flow.

The canvas must receive the largest area. The side panels may collapse or become drawers on smaller screens.

### Initial gate library

- Pauli X, Y, Z.
- Hadamard H.
- S and T.
- RX, RY, RZ.
- CNOT, CZ, SWAP.
- Toffoli.
- Measurement.

Additional gates such as S† and T† may be introduced only if included in the approved gate schema and validation rules.

### Circuit interactions

- Add/remove qubits and classical bits.
- Place gates on valid wire/column positions.
- Configure rotation angles and gate parameters.
- Connect multi-qubit gates to their target/control qubits.
- Insert measurements.
- Select and inspect gates.
- Move gates where valid.
- Undo/redo supported edits.
- Clear/reset with confirmation when destructive.
- Validate circuit structure and gate parameters.
- Save, reopen, rename, update, and delete saved circuits.

### Canonical representation

The frontend must consume and edit one framework-independent canonical circuit representation (Circuit IR/schema) approved by the backend architecture. The visual editor must not maintain a second incompatible private representation.

- Gate type, target qubits, control qubits, parameters, order, measurements, classical destinations, and circuit metadata must be represented explicitly.
- UI-only selection/drag state must remain separate from persisted circuit data.
- Serialization and API payloads must be versioned.
- Do not make Qiskit-specific fields the primary frontend domain model.

### Validation feedback

- Show concise inline validation near the affected gate/wire where possible.
- Provide a readable issue list for broader circuit problems.
- Distinguish blocking errors from warnings.
- Do not claim the circuit is valid because an LLM says so; validation must come from deterministic backend/frontend rules.
- AI may explain validated issues and propose corrections, but applying a correction requires user approval.

### Mobile behavior

- Do not attempt to shrink the full desktop editor until all gates and labels become unreadable.
- Use a compact canvas viewport with horizontal scrolling/zoom where necessary.
- Convert gate palette and properties into accessible drawers/sheets.
- Keep essential actions reachable and preserve visible selection context.
- The full circuit editor may be best-effort on very narrow screens; never silently hide circuit content.

## 5.6 Python Code Lab

### Purpose

Allow learners to write, inspect, and execute supported Qiskit Python examples.

### Desktop layout

- Top bar with experiment title, save state, example selector, and run action.
- Main code editor using Monaco Editor (lazy-loaded).
- Output and error panel.
- Optional circuit preview or split view showing the circuit produced by supported code.
- Execution metadata such as backend, shots, and job state.

### Behavior

- Provide syntax highlighting and a small curated set of example programs.
- Allow saving/reopening code experiments for authenticated users.
- Support circuit-to-Python generation for circuits represented in the canonical IR.
- Support code-to-circuit conversion only for a documented, deterministic subset of Qiskit operations.
- Unsupported Python constructs must be reported clearly; never imply arbitrary Python can be safely or reliably converted into a visual circuit.
- Run code only through the isolated execution worker architecture.
- Never run user-authored Python directly inside the FastAPI application process or browser.
- Show execution state: queued, running, completed, failed, or cancelled where supported.
- Distinguish code execution errors from circuit validation errors and simulator errors.

### Mobile behavior

- Use tabs or stacked panes for Editor, Output, and Circuit Preview.
- Keep Run and Save actions visible.
- Avoid rendering a tiny desktop split view that becomes unusable.

## 5.7 Quantum Visualization Lab

### Purpose

Turn actual simulation results into interpretable visual representations.

### Layout

Use an asymmetric layout with one primary visualization and a smaller inspector/metadata panel. Avoid a dashboard of equally sized statistic cards.

### Supported views

- Interactive Bloch sphere for supported single-qubit pure-state representations.
- Statevector viewer.
- Complex amplitude representation.
- Measurement probability distribution.
- Shot-based measurement histogram.
- Entanglement demonstrations.
- Gate-by-gate state evolution for supported circuit types.
- Before/after state comparisons.

### Truthfulness and representation rules

- A Bloch-sphere point represents a single-qubit pure state. Do not display arbitrary multi-qubit or mixed states as if they were one pure-state Bloch vector.
- Use density-matrix or another suitable representation when mixed-state data is supported.
- Label theoretical probabilities separately from finite-shot measurement counts.
- Explain that shot sampling introduces statistical variation; do not expect sampled counts to exactly equal theoretical probabilities.
- Show the backend and execution metadata for actual results.
- Do not substitute fabricated charts or sample outputs when a real simulation result is unavailable. A clearly labeled tutorial example is acceptable when it is genuinely static teaching content.

### Visualization technology

- Use SVG/Canvas for simple diagrams, state markers, and circuit illustrations.
- Use Plotly for data charts where the chart's interactivity adds value.
- Use Three.js for the Bloch sphere only if a true 3D interactive model is required; lazy-load it and provide a fallback/static representation.
- Avoid loading all visualization libraries on the landing page or unrelated routes.

## 5.8 AI Quantum Mentor

### Purpose

Provide context-aware tutoring grounded in the learner's current lesson, circuit, code, and actual simulation data where available.

### Layout

- Conversation-first page or docked panel, not a generic chatbot marketing card.
- A clear conversation title/context area.
- Message stream with readable paragraphs, mathematical notation, code blocks, and references to relevant circuit/lesson context.
- Composer anchored at the bottom of the conversation region.
- Context chips/indicators such as current lesson, selected circuit, or latest simulation result when those contexts are actually attached.

### UX rules

- The mentor should ask one useful follow-up at a time when clarification is necessary.
- Support concept explanation, guided hints, code explanation, and circuit-aware help.
- Preserve conversation history for authenticated users.
- Do not pretend a new conversation has access to an old circuit unless that context is explicitly attached.
- Distinguish sourced technical facts from AI explanations where the product supports citations.
- Show errors and model unavailability clearly.
- Do not label generated content as a validated simulator result.

### First-class features

Circuit Explainer, Circuit Debugger, and AI feedback for prediction comparison are required product capabilities. They may share the AI service layer but must be discoverable as explicit actions in the relevant context. They must not be hidden exclusively inside an open-ended chat.

## 5.9 Predict Before You Execute

### Purpose

Encourage learners to reason about the circuit before observing the simulator output.

### Interaction sequence

1. Present the current circuit and a concise prediction prompt.
2. Allow the learner to enter expected measurement probabilities/outcomes or choose an appropriate supported representation.
3. Submit the prediction.
4. Execute the actual circuit on the approved simulator.
5. Compare the learner's prediction with the theoretical result and sampled result.
6. Explain discrepancies, including shot noise where applicable.
7. Offer grounded AI feedback when available.

### Design rules

- Keep the prediction step visibly separate from the execution result.
- Do not reveal the result before the learner submits a prediction, where the workflow is intended to require prediction first.
- Do not score this as a graded assessment in V1.
- A lightweight prediction history may be associated with a saved experiment, but do not build performance analytics or an assessment system.
- Always label theoretical and sampled values separately.

## 5.10 AI Quantum Circuit Debugger

### UX

- Provide a visible “Validate” or “Debug circuit” action in the Circuit Studio and Code Lab context.
- Show deterministic validation findings first.
- Present the AI's explanation and suggested correction in a separate region.
- Show a corrected circuit/code preview before applying changes.
- Require explicit user approval before applying a suggested fix.

### Responsibility boundary

- Deterministic validators detect structural, parameter, qubit-reference, measurement, and supported-operation errors.
- The backend/Qiskit execution path returns actual execution errors.
- AI explains those findings and proposes user-reviewable corrections.
- AI must not independently certify circuit correctness.

## 5.11 My Workspace

### Purpose

Give learners a simple place to reopen saved work and see basic completion state.

### Layout

- Editorial page title: “My Workspace”.
- A compact completion summary showing completed lessons / total lessons and completed courses / total courses.
- Saved circuits list.
- Saved code experiments list.
- Optional recently opened items only if useful and inexpensive to support.
- Clear empty states with actions to create a circuit, open Code Lab, or continue learning.

### Saved item behavior

Authenticated users can:

- View saved circuits and code experiments.
- Open and edit an item.
- Rename an item.
- Save updates.
- Delete an item with confirmation.

### Completion rules

- A lesson is complete only when its persisted completion state is set.
- A course is complete when all required lessons in that course are complete.
- Summary counts must be calculated from actual persisted lesson/course data.
- Do not invent progress percentages, time-spent charts, streaks, topic mastery, rankings, or “achievements”.

### Explicit prohibition

My Workspace is not a dashboard. Do not add a KPI tile grid, analytics charts, recommendation engine, leaderboards, social activity, or instructor tools.

---

## 6. Shared component system

Create reusable components around stable visual and interaction patterns. Avoid creating a large generic component framework before the product needs it.

### 6.1 App-level components

- `AppShell`
- `SiteHeader`
- `PrimaryNavigation`
- `MobileNavigation`
- `PageFrame`
- `PageHeading`
- `Breadcrumbs`
- `ToastRegion`
- `ConfirmDialog`
- `SignInRequiredDialog`
- `LoadingState`
- `ErrorState`
- `EmptyState`

### 6.2 Editorial/content components

- `EyebrowLabel`
- `SectionHeading`
- `LessonSection`
- `MathBlock`
- `CodeBlock`
- `DiagramFrame`
- `WorkedExample`
- `LessonNavigation`
- `CompletionControl`

### 6.3 Laboratory components

- `LabToolbar`
- `GatePalette`
- `CircuitCanvas`
- `QubitWire`
- `GateNode`
- `GateInspector`
- `CircuitValidationList`
- `ExecutionStatus`
- `RunConfiguration`
- `SimulationResultPanel`
- `PredictionPanel`
- `VisualizationFrame`
- `StatevectorView`
- `ProbabilityChart`
- `BlochSphereView`
- `CodeEditorPanel`
- `CodeOutputPanel`

### 6.4 AI components

- `MentorConversation`
- `MentorMessage`
- `MentorComposer`
- `ContextIndicator`
- `CircuitExplanationPanel`
- `DebugFindingsPanel`
- `SuggestedCorrectionPreview`
- `PredictionFeedbackPanel`

### 6.5 Component rules

- Components must have a clear owner feature and purpose.
- Shared components belong in the shared component layer only when used by multiple features.
- Do not create abstractions for a single one-off visual element without a meaningful reuse case.
- Do not allow components to fetch arbitrary data from unrelated feature modules.
- Prefer explicit props and typed data contracts.
- Keep visual components separate from API calls and quantum-domain logic.

---

## 7. Frontend architecture

## 7.1 Architectural approach

Use a **feature-oriented React + TypeScript frontend** with a shared app shell and typed API boundary.

Recommended stack:

- React + TypeScript.
- Vite for development/build tooling.
- Tailwind CSS for utility styling, with Quriosity design tokens defined as CSS variables.
- React Router for route composition.
- A typed API client for FastAPI endpoints.
- React Query/TanStack Query may be used for server-state caching if confirmed in the dependency plan.
- Local React state and `useReducer` should handle ordinary component/feature state.
- Add a global state library only when measured cross-feature complexity justifies it; do not install Redux/Zustand preemptively.
- Monaco Editor for the Code Lab, loaded only on the Code Lab route.
- KaTeX for lesson equations, loaded as needed.
- Plotly for selected charts and Three.js for the Bloch sphere only where their capabilities justify the bundle cost.

These are the recommended frontend choices. The architecture implementation plan and an architecture decision record remain authoritative if a dependency is changed.

## 7.2 Frontend boundaries

The frontend is responsible for:

- Rendering pages and shared navigation.
- Collecting user input and showing interaction state.
- Editing a canonical circuit representation.
- Calling backend APIs through typed service functions.
- Presenting actual backend validation and simulation results.
- Displaying grounded AI responses.
- Managing temporary UI/editor state.

The frontend is **not** responsible for:

- Executing arbitrary student Python.
- Implementing the authoritative quantum simulator.
- Pretending to be a Qiskit backend.
- Making AI-generated claims authoritative.
- Storing API secrets or provider keys.
- Reimplementing backend validation as the only source of truth.

Client-side checks may improve responsiveness, but the backend remains authoritative for persisted data, security, validation, and simulation.

## 7.3 Recommended directory structure

```text
frontend/
└── src/
    ├── app/
    │   ├── App.tsx
    │   ├── router.tsx
    │   ├── providers/
    │   └── layouts/
    │       ├── PublicLayout.tsx
    │       └── AppLayout.tsx
    ├── components/
    │   ├── ui/
    │   ├── navigation/
    │   ├── feedback/
    │   └── editorial/
    ├── features/
    │   ├── landing/
    │   ├── academy/
    │   ├── lessons/
    │   ├── circuit-studio/
    │   ├── code-lab/
    │   ├── visualization/
    │   ├── mentor/
    │   ├── prediction/
    │   ├── debugger/
    │   └── workspace/
    ├── services/
    │   ├── api-client.ts
    │   ├── auth-api.ts
    │   ├── learning-api.ts
    │   ├── circuit-api.ts
    │   ├── simulation-api.ts
    │   ├── mentor-api.ts
    │   └── workspace-api.ts
    ├── hooks/
    ├── lib/
    ├── styles/
    │   ├── tokens.css
    │   ├── globals.css
    │   └── motion.css
    ├── types/
    └── test/
```

This is a logical feature structure, not a command to create every empty file at project start. Create modules when the corresponding phase requires them.

## 7.4 State management

Keep state ownership explicit.

| State category | Examples | Recommended owner |
|---|---|---|
| Server state | Courses, lessons, saved circuits, progress, conversations, simulation jobs/results | API query/cache layer or feature service |
| Feature/editor state | Selected gate, active tool, unsaved circuit edits, code editor content, selected visualization tab | Feature-level React state/reducer |
| Transient UI state | Dialog open, menu open, toast visible, selected tab | Component/local state |
| Authentication state | Session and user identity | One approved auth integration/provider |

Rules:

- Do not duplicate API records in multiple unrelated global stores.
- Do not persist secrets or sensitive auth data in local storage.
- Unsaved circuit edits must be distinguishable from the last saved server version.
- Debounce autosave only if autosave is explicitly implemented and approved; otherwise use clear Save behavior.
- Keep editor selection/drag state out of the persisted canonical Circuit IR.

## 7.5 API integration boundary

- All backend calls must pass through typed service functions.
- Components should not construct raw endpoint URLs throughout the UI.
- Centralize base URL, error normalization, auth headers, and request cancellation.
- Use typed request/response models aligned with backend schemas.
- Preserve backend job IDs and status transitions for simulation execution.
- Render actual error messages safely; do not expose stack traces or secrets.
- Never call Gemini or other model providers directly from the browser. AI provider credentials belong on the backend.

## 7.6 Authentication boundary

The product must use one clear authentication authority. Supabase Auth is the preferred candidate because the proposed data platform is Supabase/PostgreSQL, but the final selection must be confirmed in the architecture decision record.

Do not implement Supabase Auth and a separate custom JWT/password system in parallel. The frontend should consume a normalized user/session interface so that auth-provider changes do not leak through every page.

## 7.7 Circuit-domain boundary

- Use the backend-approved, versioned framework-independent Circuit IR as the shared contract.
- Frontend circuit editing, circuit preview, circuit-to-code display, validation, and simulation requests must refer to that same circuit identity/schema.
- Do not store Qiskit objects or Python source as the only representation of a visual circuit.
- Do not build a client-only simulator and present its output as the production result.

## 7.8 Route-level code splitting

Lazy-load heavy pages/dependencies:

- Monaco Editor only for Code Lab.
- Plotly only for pages requiring charts.
- Three.js only for the Bloch sphere view.
- Large visualization modules only when the user opens them.

Avoid loading the editor and 3D visualization libraries on the public landing page.

---

## 8. Responsive design

Responsive behavior must be deliberately designed at each breakpoint. Do not simply scale down the desktop layout.

### 8.1 Breakpoint guidance

Use content-driven breakpoints, with these initial inspection targets:

- Narrow mobile: 320–599 px.
- Large mobile: 600–767 px.
- Tablet: 768–1023 px.
- Desktop: 1024–1439 px.
- Wide desktop: 1440 px and above.

Exact Tailwind breakpoints can be adjusted to suit content, but must be documented if changed.

### 8.2 Mobile rules

- Collapse primary navigation into a menu/drawer with accessible focus behavior.
- Keep the page title and primary action visible without excessive vertical scrolling.
- Convert complex side panels into drawers, tabs, or stacked sections.
- Avoid multi-column technical layouts when text and controls become cramped.
- Preserve circuit canvas visibility with controlled horizontal scrolling/zoom rather than compressing gate labels.
- Keep Run, Save, and critical editor actions reachable.
- Provide mobile-specific forms for gate parameters and selected item properties.
- Use readable chart labels and a table/list alternative where visualization density is too high.
- Avoid hover-only behavior; all actions need touch/keyboard equivalents.

### 8.3 Responsive QA viewports

At minimum, validate:

- 320 × 640.
- 393 × 852.
- 768 × 1024.
- 900 × 700.
- 1440 × 900.
- 1920 × 1080.

Check for horizontal overflow, clipped controls, unreadable labels, overlays hiding actions, and editor interaction failures.

---

## 9. Motion and interaction standards

### 9.1 Motion philosophy

Motion should communicate continuity, hierarchy, cause-and-effect, and state change. It is not decoration for its own sake.

- Use the PELAGIC-inspired easing style for short reveal/hover transitions.
- Prefer CSS transitions for simple opacity/transform changes.
- Use requestAnimationFrame only for interactions that genuinely require a continuous timeline.
- Do not add GSAP, Lenis, or a scroll-hijacking library by default.
- Avoid heavy continuous animation in the circuit editor.
- Stop or pause off-screen animation where possible.

### 9.2 Reduced motion

Respect `prefers-reduced-motion`.

- Remove nonessential entrance and parallax effects.
- Replace animated state transitions with immediate or very short transitions.
- Keep every control and all information available.
- Never make an animation the only way to understand a state change.

### 9.3 Interaction feedback

Every meaningful action needs a visible state:

- Save → saving, saved, or save failed.
- Run → queued/running/completed/failed.
- Validate → checking/valid/issues found.
- AI request → responding/error/unavailable.
- Delete → confirmation and success/failure.
- Lesson completion → completed and persisted, or sign-in prompt for guest.

Do not display success before the backend confirms the operation.

---

## 10. Loading, empty, error, and unavailable states

Every data-backed page must define these states.

### 10.1 Loading

- Use a restrained skeleton or progress indicator that matches the page structure.
- Keep layout dimensions stable where practical to reduce layout shift.
- For long-running simulation jobs, show a job status rather than an indefinite spinner.
- Allow cancellation only if the backend supports it.

### 10.2 Empty

- Explain why the region is empty.
- Provide one contextual next action.
- Do not fill an empty workspace with fake user data.
- Public example circuits may be presented as curated examples, clearly separated from the user's saved items.

### 10.3 Errors

- Provide a concise explanation and safe retry action where appropriate.
- Distinguish network errors, auth/session errors, validation errors, worker errors, simulator errors, and AI provider errors.
- Do not display raw stack traces, environment variables, internal paths, or API keys.
- Preserve user-authored circuit/code content after a failed run whenever possible.

### 10.4 Unavailable capabilities

If a backend or provider capability is not enabled, label it as unavailable or unsupported. Do not render a disabled-looking control that appears broken, and do not fabricate a successful result.

---

## 11. Accessibility requirements

- Use semantic landmarks and a logical heading hierarchy.
- All interactive controls must be keyboard reachable.
- Provide visible focus indicators that match the design system.
- Give icon-only buttons accessible names.
- Implement correct tab semantics and keyboard interaction for gate tabs, species/visualization tabs, and other tablists.
- Ensure dialog focus enters, remains appropriately managed, and returns to the triggering control after close.
- Do not communicate selection or validation state through color alone.
- Support reduced motion.
- Keep body text and technical labels legible at zoom levels up to 200%.
- Provide text/table alternatives for information conveyed only through a chart or visualization.
- Announce important asynchronous updates through an appropriate live region without announcing every minor visual update.
- Do not make the circuit editor usable only with drag-and-drop; provide keyboard-accessible add/place/move alternatives.

---

## 12. Frontend quality and testing strategy

### 12.1 Component and feature tests

Test:

- Route access and public/authenticated boundaries.
- Lesson navigation and completion persistence.
- Course completion derived from required lesson completion.
- Circuit add/select/configure/remove/undo/redo behavior.
- Circuit schema serialization and round-tripping.
- Validation issue display.
- Save/load/rename/delete behavior.
- Code Lab execution state rendering and error handling.
- Simulation job status and result rendering.
- Correct distinction between theoretical probabilities and measured counts.
- Visualization handling for supported and unsupported state representations.
- AI context indicators and error states.
- Prediction submitted-before-execution flow.
- My Workspace counts and saved item lists.

### 12.2 End-to-end tests

At minimum, validate these critical journeys:

1. Public visitor opens a beginner lesson.
2. Learner signs in and marks a lesson complete.
3. Learner constructs and saves a simple circuit.
4. Learner reopens and edits the saved circuit.
5. Learner submits a prediction, executes a circuit, and compares the actual result.
6. Learner opens a visualization based on actual simulation output.
7. Learner uses the Circuit Explainer or Debugger with actual circuit context.
8. Learner writes and runs a supported Qiskit example in the isolated worker path.
9. Learner saves and reopens a code experiment.
10. Learner opens My Workspace and sees correct lesson/course counts and saved items.

### 12.3 Visual QA

Review the landing page and every major tool at the responsive viewports in Section 8.3. Compare the result with the PELAGIC visual direction: hierarchy, typography, negative space, asymmetry, restrained accents, scientific-instrument treatment, and motion quality.

A page is not accepted merely because it renders without an exception. It must also be usable at its intended viewport and preserve the product's visual identity.

---

## 13. Design acceptance checklist

### Brand and visual system

- [ ] Quriosity wordmark and tagline are used consistently.
- [ ] Dark editorial palette, warm text, muted labels, and restrained coral/sea-green accents are implemented as shared tokens.
- [ ] Space Grotesk, DM Sans, and IBM Plex Mono are assigned to the correct roles or approved equivalents are documented.
- [ ] The visual language feels inspired by PELAGIC without copying its brand, assets, or page content.
- [ ] Generic SaaS card grids, neon-glow decoration, and capsule navigation are avoided.

### Application structure

- [ ] Public and authenticated navigation are coherent.
- [ ] Landing page, Academy, lesson viewer, Circuit Studio, Code Lab, Visualization Lab, Mentor, and My Workspace have defined page structures.
- [ ] The UI does not contain a generic dashboard.
- [ ] V1 excludes quizzes, assessments, flashcards, instructor tools, and analytics.

### Functional clarity

- [ ] Circuit editor is the main focus of Circuit Studio.
- [ ] Code execution is clearly separated from visual circuit editing.
- [ ] Actual simulation outputs are distinguishable from illustrative examples.
- [ ] Prediction, execution, and comparison are separate identifiable steps.
- [ ] Debug suggestions are reviewable and require user approval before application.
- [ ] Workspace shows only saved work and basic completion counts.

### Architecture and quality

- [ ] Frontend is feature-oriented and TypeScript-typed.
- [ ] API access is centralized through service modules.
- [ ] Heavy editors/visualization libraries are lazy-loaded.
- [ ] Frontend does not execute arbitrary Python or own the authoritative simulator.
- [ ] Keyboard, focus, reduced-motion, and responsive behavior are tested.

---

## 14. Open decisions

The following decisions must be finalized in the architecture decision record or implementation plan. Antigravity must not silently invent answers if the decision changes architecture or product behavior.

1. Final authentication authority: preferred candidate is Supabase Auth; exactly one auth authority must be used.
2. Final data-fetching/cache library and conventions.
3. Whether the circuit canvas uses SVG, Canvas, or a specialized library. Prefer SVG/custom React components initially unless requirements prove otherwise.
4. Exact supported mobile editing behavior for complex multi-qubit circuits.
5. Final KaTeX configuration and content authoring format.
6. Whether guest AI Mentor access is available and what rate/feature limits apply.
7. Final deployment-specific font hosting and content security policy.

---

## 15. Final direction for implementation

Build Quriosity as a polished, responsive, dark editorial learning-and-laboratory experience. The landing page should deliver the cinematic first impression suggested by PELAGIC. The Academy should make difficult concepts readable. The Studio and Code Lab should feel like capable technical tools. The Visualization Lab should make real quantum results understandable. The AI Mentor should be contextual and grounded. My Workspace should remain deliberately simple.

**The product should feel like entering a thoughtfully designed quantum observatory—not opening a generic course dashboard.**
