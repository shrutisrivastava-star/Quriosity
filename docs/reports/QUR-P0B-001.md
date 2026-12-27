# Quriosity — Phase 0B Implementation Receipt (`QUR-P0B-001`)

**Task ID:** `QUR-P0B-001`  
**Date:** 25 December 2026  
**Status:** **READY FOR REVIEW**  
**Scope:** Design system, semantic tokens, self-hosted fonts, reusable UI primitives, dev-only `/__design` reference

## 1. Components Implemented

- **Layout (`src/components/layout/`):** `PageFrame`, `Container`, `Section`, `Stack`, `Inline`, `Divider`
- **Actions (`src/components/ui/Button.tsx`):** `Button` (primary/secondary/ghost/destructive, standard/compact, loading lock), `IconButton`, `TextLink`
- **Form Controls (`src/components/ui/FormControls.tsx`):** `FormField`, `Input`, `Textarea`, `Select`, `Checkbox`, `RadioGroup`, `Switch`
- **Feedback (`src/components/ui/Feedback.tsx`, `Toast.tsx`):** `Badge`, `StatusIndicator`, `Alert`, `Spinner`, `Skeleton`, `LoadingState`, `EmptyState`, `ErrorState`, `ToastProvider`, `ToastRegion`, `useToast`
- **Overlays & Interaction (`src/components/ui/Overlays.tsx`):** `Dialog`, `ConfirmDialog`, `TooltipProvider`, `Tooltip`, `Popover`, `Tabs`
- **Editorial & Instrument (`src/components/ui/Editorial.tsx`):** `EyebrowLabel`, `SectionHeading`, `PageHeading`, `TechnicalLabel`, `Surface`, `InstrumentPanel`
- **Dev Reference (`src/features/design-reference/`):** Lazy-loaded, `import.meta.env.DEV`-gated `/__design` route covering all 10 reference sections (excluded from production build).
- **Phase 0A Refactors:** `AppShell`, `FoundationPage` (lazy dev-gated `BackendStatusPanel`), `BackendStatusPanel`, `NotFoundPage` — preserving real health fetch, retry, timeout, and 404 behavior.

## 2. Components Deliberately Deferred

- Product-specific modules (no current reuse case): `GatePalette`, `CircuitCanvas`, `QubitWire`, `GateNode`, `GateInspector`, `CodeEditorPanel`, `BlochSphereView`, `ProbabilityChart`, `StatevectorView`, `MentorConversation`, `MathBlock` (KaTeX deferred), mobile nav drawer (Phase 0C landing/nav).

## 3. Token Mapping & Contrast Verification

Canonical source: `src/styles/tokens.css` integrated via Tailwind v4 `@theme inline` in `src/styles/globals.css`. Semantic aliases map surfaces (`--q-bg-page`, `--q-surface-raised`, `--q-surface-interactive`, `--q-surface-overlay`), text (`--q-text-primary/secondary/tertiary/disabled/inverse`), borders, focus rings, primary actions, and status tints.

Measured WCAG AA ratios: `cream` on `ink` **15.97:1**, `muted` on `ink` **9.59:1**, `ink` on `coral` **7.14:1** (vs `cream` on `coral` 2.24:1 — rejected), `--q-muted-dim-aa (#8EA9A5)` **5.61:1 on `soft`** (vs `#78938F` 4.27:1 — reserved for disabled/hints only), `danger` on `ink` **6.59:1**, `success` **9.30:1**, `warning` **9.64:1**, `info` **8.65:1**.

## 4. Typography & Dependencies

- **Fonts (self-hosted, SIL OFL 1.1, zero CDN):** `@fontsource/space-grotesk` (400–700), `@fontsource/dm-sans` (400–700), `@fontsource/ibm-plex-mono` (400–600). All 5 requested Latin `.woff2` files loaded HTTP 200 in browser.
- **Added runtime deps:** `@fontsource/space-grotesk`, `@fontsource/dm-sans`, `@fontsource/ibm-plex-mono`, `lucide-react`, `@radix-ui/react-dialog`, `@radix-ui/react-tabs`, `@radix-ui/react-tooltip`, `@radix-ui/react-popover` (headless accessible focus/keyboard primitives; zero heavy UI framework).
- **Added dev deps:** `axe-core` (automated accessibility checks).

## 5. Verification Results & Bundle Comparison

| Check | Result |
|---|---|
| Baseline Phase 0A `npm test` / `build` | 11 passed / `CSS 12.93 kB (gzip 3.76 kB)`, `JS 275.58 kB (gzip 87.05 kB)` |
| Phase 0B `npm ci` | PASS (`exit 0`, 339 audited packages) |
| Phase 0B `typecheck` / `lint` / `format:check` | PASS / PASS / PASS (`exit 0` each) |
| Phase 0B `npm test` (Vitest + `axe-core`) | **21 passed** (3 files; +10 new tests; `axe-core` 0 structural violations on `/` and `/__design`) |
| Phase 0B `npm run build` | PASS (`CSS 47.03 kB / gzip 8.82 kB`, `JS 285.16 kB / gzip 90.73 kB`; **+9.58 kB raw / +3.68 kB gzip JS**) |
| Prod bundle exclusion (`dist/assets/*.js`) | CLEAN — zero `/__design`, `DesignReferencePage`, or `BackendStatusPanel` strings in prod JS |
| Prod preview (`http://127.0.0.1:4173`) | `/` hides dev diagnostics & `/__design` link; `/__design` renders 404 `Page unavailable` |
| Backend regression (`pytest -q`) | **11 passed** (1 Starlette `httpx`/`httpx2` warning) |

*Real bugs caught & fixed during QA:*
1. `ToastRegion` missing `role="region"` (caught by `axe-core` WCAG 4.1.2).
2. Controlled `Dialog` not restoring focus on Escape (fixed via `previousFocusRef` + `onCloseAutoFocus`).
3. **46 Tailwind v4 `text-[var(--q-text-*)]` classes** emitted as `color:` instead of `font-size:`, breaking primary coral button dark-ink contrast and red error text (fixed to `text-[length:var(...)]`).
4. `qOverlayIn` `transform: translate(...)` stacked with Tailwind v4's `translate` property, shifting `Dialog` off-center (fixed to animate `opacity` + `scale` only; verified dead-center `{x:460, y:302, w:520, h:296}` at 1440×900).
5. Duplicate `<select>` dropdown arrow in Chromium WebView (fixed with single native arrow + `color-scheme: dark`).
6. `320×640` semantic table internal scroll (removed `min-w-[420px]`, added `break-all`; verified `maxRight=289px` in `305px` viewport).

## 6. Responsive & Browser QA

Tested in real browser across **8 viewports** (`320×640`, `360×800`, `393×852`, `768×1024`, `900×700`, `1280×800`, `1440×900`, `1920×1080`): **0 page horizontal overflow (`scrollShiftX=0`)** and **0 console errors**. Interactive checks verified: live form validation, switch `aria-checked`, tab click + `ArrowRight`, Dialog open + `Escape`, Toast appear + dismiss, font HTTP 200 loading.

**Screenshots (`docs/reports/QUR-P0B-001/screenshots/`):** 14 PNGs (`01-design-overview` through `13-prod-preview-design-404`, including `03a-actions-buttons`, `03b-forms-validation`, `05-dialog-centered`, `06-editorial-and-instrument`, `07-instrument-panel`, `08-mobile-design-reference`, `09-foundation-home`, `10-backend-connected-mobile`, `11-palette-table-320x640`).

## 7. `npm audit` Triage & Remaining Limitations

- **Runtime (`npm audit --omit=dev`):** **0 vulnerabilities**.
- **Full (`npm audit`):** **5 dev-only vulnerabilities** (`1 moderate, 2 high, 2 critical`) across `vitest` / `@vitest/mocker` / `tinypool` and `jsdom` / `parse5`. All available fixes require **SemVer-major upgrades** (`vitest 5.1.2`, `jsdom 31.3.0`); deferred per no-forced-major-upgrade rule.
- **`esbuild@0.25.12` warning:** npm 11 `allowScripts` notice for standard postinstall; `npm ci` and `vite build` remain reproducible. **`eslint@9.39.5` EOL:** deferred to dedicated tooling upgrade.
- **Accessibility note:** Automated `axe-core` ran with `color-contrast` disabled inside jsdom (no computed paint engine); palette contrast was verified separately mathematically and visually in screenshots. Full manual screen-reader audit remains outstanding.
- **Review ZIP:** `C:\Users\shrut\.gemini\antigravity\scratch\Quriosity-P0B-Review.zip`
