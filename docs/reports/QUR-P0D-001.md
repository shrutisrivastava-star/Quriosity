# Quriosity — Phase 0D Implementation Receipt (`QUR-P0D-001`)

**Task ID:** `QUR-P0D-001`  
**Date:** 25 December 2026  
**Status:** **IMPLEMENTED — READY FOR REVIEW (Live Neon/PostgreSQL Verification Pending Owner Credentials)**  
**Scope:** Neon PostgreSQL dual-connection async database layer (`SQLAlchemy 2.1.10` + `asyncpg 0.32.0`), request-scoped `AsyncSession`, async `SELECT 1` readiness probes, `Alembic 1.20.1` baseline foundation (`20261225_0001`), `/__health` HTTP 503 readiness diagnostics, batched Toast ID fix, SVG favicon, and targeted `ADR-004`/`BL-002` documentation cleanup.  
**Related Requirements:** `ADR-002` (Accepted), `prd-agentic.md NFR-011` / `srs.md NFR-013` (Configuration & secrets), `prd-agentic.md NFR-004` / `srs.md NFR-005` (Reliability), `prd-agentic.md NFR-012` / `srs.md NFR-014` (Testability).

## 1. Database Architecture & Modules Implemented

| Component | Implementation | Evidence Path | Status |
|---|---|---|---|
| **Environment & Validation** | Canonical `backend/.env` path resolved from `BACKEND_DIR`; `SecretStr` masks passwords in `repr`/`str`; `hide_input_in_errors=True` prevents raw credentials leaking in Pydantic `ValidationError`; rejects example placeholders and wrong schemes (`!= postgresql+asyncpg`); empty strings coerced to `None`; OS env overrides `.env` | [config.py](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/backend/app/core/config.py) | **VERIFIED** (unit + env precedence tests) |
| **Metadata & Base** | Deterministic `NAMING_CONVENTION` (`ix`, `uq`, `ck`, `fk`, `pk`) and shared `Base(DeclarativeBase)` ready for Phase 0E+ ORM models; zero speculative Phase 0E–7 tables created | [base.py](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/backend/app/db/base.py) | **VERIFIED** |
| **Async Engine & Connection Modes** | `prepare_asyncpg_engine_config` & `build_async_engine` construct engines lazily in FastAPI `lifespan` and dispose on shutdown; `NullPool` avoids double pooling; pooled runtime sets `?prepared_statement_cache_size=0` + `connect_args['statement_cache_size'] = 0`; direct migration preserves unpooled statement semantics (`pooled=False`); enforces `ssl.create_default_context()` TLS on Neon (`*.neon.tech`) and rejects `ssl=disable` on Neon hosts; decodes percent-encoded passwords cleanly | [engine.py](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/backend/app/db/engine.py), [main.py](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/backend/app/main.py) | **VERIFIED** (unit & lifecycle tests); **IMPLEMENTED BUT UNVERIFIED** against live Neon socket |
| **Request-Scoped Sessions** | `create_session_factory` (`expire_on_commit=False`, `autoflush=False`) and `get_db_session` yielding independent per-request `AsyncSession` instances with explicit caller commit ownership, rollback on error, reliable closure, and HTTP 503 `DATABASE_UNAVAILABLE` when unconfigured | [session.py](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/backend/app/db/session.py) | **VERIFIED** (unit & concurrent task tests) |
| **Async Database Health & Readiness** | `/api/v1/health/live` stays independent of DB (HTTP 200); async `check_database_health` runs bounded `SELECT 1` (`asyncio.timeout`), records safe `latency_ms`, reports `not_configured` / `ok` / `unavailable`, distinguishes optional degraded DB (200 `ready`) vs required outage (503 `not_ready`, `SERVICE_NOT_READY`), and redacts hosts, DSNs, and raw driver errors | [health.py](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/backend/app/db/health.py), [health.py](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/backend/app/api/v1/health.py), [health.py](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/backend/app/schemas/health.py) | **VERIFIED** (mocked async engine & FastAPI client tests) |
| **Alembic Migrations** | Empty `sqlalchemy.url` in `alembic.ini` (`path_separator = os`); `env.py` resolves `DATABASE_URL_DIRECT` (or `TEST_DATABASE_URL_DIRECT` via `-x use_test_db=true` / `ALEMBIC_USE_TEST_DB=1`), never falls back to pooled `DATABASE_URL`, bypasses ConfigParser `%` interpolation on encoded passwords; empty baseline revision `20261225_0001` | [alembic.ini](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/backend/alembic.ini), [env.py](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/backend/alembic/env.py), [20261225_0001_baseline_foundation.py](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/backend/alembic/versions/20261225_0001_baseline_foundation.py) | **VERIFIED** (heads, history, offline SQL `--sql` pass); **IMPLEMENTED BUT UNVERIFIED** online `upgrade head` against live PostgreSQL/Neon |
| **Dev Scripts & Docs** | Added `scripts/check-db.ps1` and `scripts/db-migrate.ps1`; updated `.env.example`, `README.md`, `docs/phase-tracker.md`, and `docs/decisions/architecture-decisions.md` (`ADR-004` dedup, `BL-002` -> `ADR-003`) | [check-db.ps1](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/scripts/check-db.ps1), [db-migrate.ps1](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/scripts/db-migrate.ps1), [README.md](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/README.md) | **VERIFIED** (`check-db.ps1` optional mode & `db-migrate.ps1 -Command heads` executed cleanly) |
| **Frontend `/__health`, Toast & Favicon** | `ApiClientError` retains optional parsed envelope so `fetchReadiness` surfaces structured HTTP 503 `not_ready` payloads cleanly; `BackendStatusPanel` renders liveness, readiness, DB status, requirement, `latency_ms`, and `Retry connection`; fixed batched Toast ID tracking via synchronous `toastsRef` in `Toast.tsx`; added original SVG orbital favicon at `/favicon.svg` | [client.ts](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/frontend/src/lib/api/client.ts), [health.ts](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/frontend/src/lib/api/health.ts), [BackendStatusPanel.tsx](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/frontend/src/components/BackendStatusPanel.tsx), [Toast.tsx](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/frontend/src/components/ui/Toast.tsx), [favicon.svg](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/frontend/public/favicon.svg) | **VERIFIED** (42 Vitest tests, Vite build, live browser & prod preview checks) |

## 2. Backend Dependencies Installed & Locked

- **Runtime (`backend/requirements.txt`):** `fastapi 0.168.4`, `uvicorn 0.58.0`, `pydantic 2.14.4`, `pydantic-settings 2.16.4`, `SQLAlchemy 2.1.10` (`greenlet 3.5.6` via `[asyncio]`), `asyncpg 0.32.0`, `alembic 1.20.1` (`Mako 1.4.3`, `MarkupSafe 3.0.4`).
- **Dev & Test (`backend/requirements-dev.txt`):** `httpx 0.29.0`, `pytest 9.2.0`, `pytest-asyncio 1.5.0`, `ruff 0.17.8`, `mypy 1.20.2`.
- **Reproducible Lockfile:** [requirements.lock](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/backend/requirements.lock) (`pip freeze`).

## 3. Validation Results

| Check | Scope / Command | Outcome |
|---|---|---|
| Backend compile & static | `python -m compileall -q app tests alembic`, `ruff check app tests alembic`, `ruff format --check app tests alembic`, `mypy app` | **VERIFIED** (`0` errors across `18` mypy files, `24` formatted files) |
| Backend tests | `pytest -v` ([test_config_and_errors.py](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/backend/tests/test_config_and_errors.py), [test_database.py](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/backend/tests/test_database.py), [test_health.py](file:///C:/Users/shrut/.gemini/antigravity/scratch/Quriosity/backend/tests/test_health.py)) | **24 passed, 1 skipped** (`test_live_test_database_pooled_direct_and_migrations` explicitly skipped: `TEST_DATABASE_URL / TEST_DATABASE_URL_DIRECT not configured.`) |
| Alembic CLI | `alembic heads`, `alembic history --verbose`, `alembic upgrade head --sql` | **VERIFIED** (single head `20261225_0001`; clean Postgres DDL output without DB socket) |
| PowerShell scripts | `.\scripts\check-db.ps1`, `.\scripts\db-migrate.ps1 -Command heads` | **VERIFIED** (`database_required=False`, `runtime_configured=False`, `20261225_0001 (head)`) |
| Live Neon / PostgreSQL integration | Pooled `SELECT 1`, direct `SELECT 1`, online `alembic upgrade head` | **BLOCKED** (no `backend/.env` credentials or local PostgreSQL service on host) |
| Frontend static & unit | `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` | **VERIFIED** (**42 passed across 6 files**; includes 3 batched Toast IDs + StrictMode + HTTP 503 readiness tests) |
| Frontend build & audits | `npm run build`, `npm audit`, `npm audit --omit=dev` | **VERIFIED** (`dist/favicon.svg` present; CSS `54.12 kB / gzip 9.85 kB`, JS `376.03 kB / gzip 117.65 kB`; **0 vulnerabilities**) |
| Live browser QA (`5173` & `4173`) | Landing, `/favicon.svg` (HTTP 200 on both `5173` & `4173`), `/__design`, `/__health` (live optional `Database not configured`, `Retry connection` -> new request ID, `393×852` zero overflow, stopped-backend `Backend unavailable` HTTP 500), prod preview `/__design` & `/__health` -> 404 | **VERIFIED** (0 console errors; note `503` readiness & `Database ready` states verified via Vitest mocked fetch + FastAPI unit tests, not live Neon in browser) |

## 4. Phase 0D Screenshots (`docs/reports/QUR-P0D-001/screenshots/`)

1. `01-landing-with-favicon.png` — Public landing page with `/favicon.svg` loaded HTTP 200 (`1440×900`, live dev)
2. `02-health-desktop-not-configured.png` — Live `/__health` connected to FastAPI showing `API connected`, `Ready`, `Database not configured`, `Optional` (`1440×900`, live dev)
3. `03-health-mobile-393x852.png` — Responsive mobile `/__health` layout with zero horizontal overflow (`393×852`, live dev)
4. `04-prod-health-404.png` — Production preview `/__health` returning `404 · Route not found` (`1440×900`, live `vite preview`)
5. `05-health-backend-unavailable.png` — `/__health` failure state (`Backend unavailable`, `Unavailable`, `Reason (http)`) observed live with FastAPI backend stopped (`1440×900`)

## 5. Remaining Limitations & Required Owner Configuration

- **Live Database & Migration Verification Outstanding:** Because no PostgreSQL instance or Neon credentials exist on this machine, live TLS handshake against Neon (`*.neon.tech`), live `SELECT 1` on `DATABASE_URL` and `DATABASE_URL_DIRECT`, and online `alembic upgrade head` remain **IMPLEMENTED BUT UNVERIFIED / BLOCKED** awaiting owner credentials.
- **How to Verify Once Credentials Are Ready:**
  1. Create `backend/.env` (ignored by Git via `.gitignore`) with real Neon pooled `DATABASE_URL` and direct `DATABASE_URL_DIRECT` (percent-encode any special password characters), plus disposable `TEST_DATABASE_URL` and `TEST_DATABASE_URL_DIRECT`.
  2. Run `.\scripts\check-db.ps1 -RequireConfigured`.
  3. Run `.\scripts\db-migrate.ps1 -Command upgrade` (or `-TestDb` against disposable test DB) and `.\scripts\db-migrate.ps1 -Command current`.
  4. Run `cd backend; .\.venv\Scripts\pytest.exe -v -m db_integration`.
- **Review Archive:** `C:\Users\shrut\.gemini\antigravity\scratch\Quriosity-P0D-Review.zip`
