# Quriosity — Phase 0A Implementation Receipt (`QUR-P0A-001`)

**Task ID:** `QUR-P0A-001`  
**Date:** 25 December 2026  
**Status:** **READY FOR REVIEW**  
**Scope:** Phase 0A runnable application foundation (no DB, auth, Qiskit, AI, or full landing page)

## 1. What Was Implemented

- **Backend (`backend/`):** Python `3.13.7` project-local `.venv`, FastAPI app factory (`create_app`), `pydantic-settings` configuration working with zero DB/API credentials, unified `{data, meta, error}` JSON envelope, `X-Request-ID` middleware, global exception handlers (`AppError`, HTTP/404, 422 validation, safe 500 without stack traces), `GET /api/v1/health/live` (200), `GET /api/v1/health/ready` (truthful `not_configured` in Phase 0A; supports 503 when required deps fail), and explicit restricted CORS.
- **Frontend (`frontend/`):** React 19, TypeScript strict mode, Vite 6, Tailwind CSS v4, React Router 7, npm with `package-lock.json`, ESLint, Prettier, Vitest + React Testing Library + jsdom. Includes `tokens.css`/`globals.css` (from `docs/design.md`, reduced-motion, focus-visible), minimal `AppShell`, `FoundationPage` with Quriosity branding/tagline (`Explore. Experiment. Understand.`), `NotFoundPage` (`*`), typed `fetch` API client (lazy `globalThis.fetch`, timeout, abort, runtime envelope validation), and dev-only `BackendStatusPanel` using Vite `/api` proxy.
- **Tooling & Hygiene:** `.env.example` (safe placeholders; reserves `DATABASE_URL` and `DATABASE_URL_DIRECT`), updated `.gitignore`, `scripts/dev-backend.ps1`, `scripts/dev-frontend.ps1`, Windows setup docs in `README.md`, and targeted Phase 0 status update in `docs/phase-tracker.md`.

## 2. Files Created & Modified

**Created:**
- `.env.example`, `scripts/dev-backend.ps1`, `scripts/dev-frontend.ps1`
- `backend/pyproject.toml`, `backend/requirements.txt`, `backend/app/__init__.py`, `backend/app/main.py`
- `backend/app/core/{__init__,config,errors,logging}.py`
- `backend/app/schemas/{__init__,common,health}.py`
- `backend/app/api/__init__.py`, `backend/app/api/v1/{__init__,health,router}.py`
- `backend/tests/{conftest,test_config_and_errors,test_health}.py`
- `frontend/{package.json,package-lock.json,index.html,tsconfig.json,tsconfig.app.json,tsconfig.node.json,vite.config.ts,eslint.config.js,.prettierrc.json,.prettierignore}`
- `frontend/src/{main.tsx,app/App.tsx,app/AppShell.tsx,app/NotFoundPage.tsx,components/BackendStatusPanel.tsx,features/landing/FoundationPage.tsx,lib/api/client.ts,lib/api/health.ts,styles/tokens.css,styles/globals.css}`
- `frontend/src/test/{setup.ts,apiClient.test.tsx,FoundationPage.test.tsx}`
- `docs/reports/QUR-P0A-001.md` and 4 screenshots under `docs/reports/QUR-P0A-001/screenshots/`

**Modified (targeted):** `.gitignore`, `README.md`, `docs/phase-tracker.md`. *(All prior uncommitted documentation edits preserved untouched.)*

## 3. Verified Dependency Versions

- **Runtimes:** Python `3.13.7` (`backend\.venv`), Node `v24.20.0`, npm `11.19.0`
- **Backend:** `fastapi 0.168.4`, `uvicorn 0.58.0`, `pydantic 2.14.4`, `pydantic-settings 2.16.4`, `httpx 0.29.0`, `starlette 1.11.2`, `python-dotenv 1.2.4`, `pytest 9.2.0`, `ruff 0.17.8`, `mypy 1.20.2`
- **Frontend:** `react 19.3.1`, `react-dom 19.3.1`, `react-router-dom 7.18.8`, `vite 6.4.6`, `tailwindcss 4.3.5`, `@tailwindcss/vite 4.3.5`, `typescript 5.9.3`, `eslint 9.39.5`, `prettier 3.10.3`, `vitest 3.2.7`, `jsdom 26.1.0`, `@testing-library/react 16.3.3`, `@testing-library/jest-dom 6.9.1`, `@testing-library/user-event 14.6.15`

## 4. Validation Commands & Results

| Command | Working Dir | Exit | Result |
|---|---|---:|---|
| `backend\.venv\Scripts\pytest.exe -q` | `backend/` | `0` | **11 passed**, 1 Starlette deprecation warning (`httpx` vs `httpx2`) |
| `backend\.venv\Scripts\ruff.exe check app tests` | `backend/` | `0` | All checks passed |
| `backend\.venv\Scripts\ruff.exe format --check app tests` | `backend/` | `0` | 16 files already formatted |
| `backend\.venv\Scripts\mypy.exe` | `backend/` | `0` | Success: 13 source files (strict) |
| `npm ci` | `frontend/` | `0` | Clean reproducible install (288 packages) |
| `npm run typecheck` | `frontend/` | `0` | Clean (`tsc -b --noEmit`) |
| `npm run lint` | `frontend/` | `0` | Clean (`eslint .`) |
| `npm run format:check` | `frontend/` | `0` | All matched files use Prettier code style |
| `npm test` | `frontend/` | `0` | **11 passed** (2 test files, Vitest) |
| `npm run build` | `frontend/` | `0` | Built `dist/` in 1.01s (`12.93 kB` CSS, `275.58 kB` JS) |

*Defect caught & fixed during validation:* `client.ts` initially bound `globalThis.fetch` at module load time, preventing Vitest spies from intercepting requests; fixed to look up `globalThis.fetch` at call time. `common.py` updated to Python 3.13 generic syntax for Ruff `UP046`.

## 5. Live API Response Examples

`GET /api/v1/health/live` (HTTP 200, direct & via Vite proxy):
```json
{"data":{"status":"alive","service":"quriosity-api"},"meta":{"request_id":"4d506f9e-d389-499b-b71f-0be973c74498","timestamp":"2026-12-25T12:47:48.926260+00:00"},"error":null}
```

`GET /api/v1/health/ready` (HTTP 200):
```json
{"data":{"status":"ready","service":"quriosity-api","environment":"development","dependencies":{"database":{"status":"not_configured","required":false,"detail":"Database integration is not required or configured in Phase 0A."}}},"meta":{"request_id":"39a1c309-4899-4b75-a2ee-6c9c2fa45bdd","timestamp":"2026-12-25T12:47:48.806473+00:00"},"error":null}
```

`GET /api/v1/missing` (HTTP 404):
```json
{"data":null,"meta":{"request_id":"61a40074-e1db-4df0-ac66-c4a895875a57","timestamp":"2026-12-25T12:49:59.968623+00:00"},"error":{"code":"ROUTE_NOT_FOUND","message":"The requested endpoint '/api/v1/missing' was not found.","details":null}}
```

## 6. Browser & Responsive Verification

Verified in real browser subagent against live Vite (`127.0.0.1:5173`) + FastAPI (`127.0.0.1:8000`):
- **Connected state:** Shows `Backend connected`, `quriosity-api`, `Not configured (Phase 0A)` — **0 console errors**.
- **Backend stopped → Retry:** Shows `Backend unavailable` (`Reason (http)` — `Backend returned HTTP 500.` via Vite proxy) — **0 console errors**.
- **Backend restarted → Retry:** Recovers to `Backend connected` (`ef04bba4-5938-4f4c-9722-f8f8598d691c`) — **0 console errors, 0 failed requests**.
- **404 route (`/unknown/route`):** Renders `Page unavailable` with working `Return home` link to `/`.
- **Responsive overflow check (0 overflow & 0 horizontal scroll shift at all 4):** `1440×900` (`maxRight=1425`), `768×1024` (`maxRight=768`), `390×844` (`maxRight=375`), `320×640` (`maxRight=305`). *(Note: `page.evaluate` unavailable in webview browser; bounding boxes & wheel scroll measured instead.)*
- **Screenshots:**
  - `docs/reports/QUR-P0A-001/screenshots/desktop-connected-1440x900.png`
  - `docs/reports/QUR-P0A-001/screenshots/mobile-connected-390x844.png`
  - `docs/reports/QUR-P0A-001/screenshots/desktop-unavailable-1440x900.png`
  - `docs/reports/QUR-P0A-001/screenshots/desktop-recovered-1440x900.png`

## 7. Remaining Limitations & Deferred Requirements

- **Deferred:** Neon DB & Alembic (`DATABASE_URL` / `DATABASE_URL_DIRECT`), auth/JWT/Argon2, full landing page (Phase 0C), CI workflow, Circuit Studio, Code Lab/Qiskit Aer worker, Visualization Lab, AI Mentor/Explainer/Debugger, Prediction, My Workspace.
- **Tooling warnings (non-blocking):** `starlette.testclient` deprecation warning regarding `httpx` vs `httpx2`; `npm ci` notes `eslint@9.39.5` EOL warning, `whatwg-encoding@3.1.1` deprecation, `esbuild` install-script warning, and 5 transitive `npm audit` findings (untouched to avoid forced breaking upgrades in Phase 0A).
- **Unresolved historical doc issues preserved out of scope:** `ADR-004` duplicated block (`docs/decisions/architecture-decisions.md`), `BL-002` missing `ADR-003` ref (`docs/phase-tracker.md`), `NFR` numbering drift between `prd-agentic.md` and `srs.md`, and defects inside reference-only `docs/phase-0-implementation-plan.md` v1.11 (`QUR-ISS-002/003/004/007/009`).
- **Artifacts:** Review archive generated at `C:\Users\shrut\.gemini\antigravity\scratch\Quriosity-P0A-Review.zip` (outside Git working tree; no secrets, `.git`, `.venv`, `node_modules`, or `dist`).
