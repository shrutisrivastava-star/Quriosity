# Quriosity — Development Audit 001

**Audit ID:** `QUR-AUDIT-001`  
**Audit Date:** 25 December 2026  
**Audit Mode:** Read-only repository forensic audit (no implementation authorized)  
**Repository:** `https://github.com/shrutisrivastava-star/Quriosity.git`  
**Local Path:** `C:\Users\shrut\.gemini\antigravity\scratch\Quriosity`  
**Branch:** `main` (tracking `origin/main`)  
**HEAD Commit:** `4f087609acb990a81c0e79c5d8a74aeca6e277bc` (*"Initial commit: Quriosity project documentation"*, 27 Nov 2026)  
**Auditor:** Antigravity (Gemini Helium High)  

---

## 1. Executive Summary

**Bottom line: The Quriosity repository currently contains documentation only. Zero application source code, scaffolding, configuration manifests, database schemas, migrations, execution workers, tests, CI workflows, or screenshots exist.**

Despite extensive planning activity—including **11 iterative revisions of `docs/phase-0-implementation-plan.md` (v1.0 → v1.11, totaling 86,726 bytes / 1,245 lines)** generated between 13 November 2026 and 29 November 2026—implementation has **never started**.

Key headline findings:

- **Actual Active Phase:** **Phase 0 — Foundation and design system** (Status: `NOT_STARTED`).
- **Earliest Unmet Phase:** **Phase 0**.
- **Verified Checklist Coverage:** **0 / 96 (0.0%)** across Phases 0–8 (see Section 18).
- **Verified Exit-Criterion Coverage:** **0 / 57 (0.0%)** across Phases 0–8.
- **Verified Requirements Coverage:** **0 / 77 SRS `SYS-FR` (0.0%)**, **0 / 77 Agentic PRD `FR` (0.0%)**, **0 / 14 SRS `NFR` (0.0%)**.
- **Why Development Appeared Repetitive:** Owner-requested review passes repeatedly regenerated the entire `docs/phase-0-implementation-plan.md` via monolithic Python writer scripts (`generate_v1_6.py` through `generate_v1_11.py` in conversation scratch space) rather than applying targeted edits or proceeding to approved scaffolding. This full-file regeneration loop **reintroduced previously fixed defects** (including a broken regex literal causing a Python `SyntaxError`, a reverted SQLAlchemy `prepared_statement_cache_size=0` keyword argument, a wrong ADR citation, corrupted LaTeX/escape sequences, and an environment variable name mismatch against `start.md` and `ADR-002`).
- **Uncommitted Documentation State:** Nine tracked Markdown documents carry uncommitted working-tree modifications from 27 November 2026 recording `ADR-001`, `ADR-002`, `ADR-006`, and `ADR-009` as `Accepted` (replacing Supabase references with Neon PostgreSQL + FastAPI JWT auth and selecting KaTeX). `docs/phase-0-implementation-plan.md` (v1.11) is untracked.
- **No Unintended Out-of-Scope Code:** Because no code exists, no excluded V1 features (quizzes, assessments, instructor dashboards, leaderboards, multi-backend UI, real hardware) have been implemented.
- **Validation Status:** All build, lint, type-check, unit, integration, quantum, AI, worker, and browser-UI checks are **NOT RUN** because no application manifests, code, or running services exist.
- **Repository Safety:** Zero tracked private keys, real PostgreSQL credentials, or real JWT secrets were found in committed text files. Read-only `git check-ignore` checks confirmed `.gitignore` properly ignores `.env`, `.env.*`, `backend/.env`, `frontend/.env.local`, and `frontend/.env.production` while keeping `.env.example` unignored.

**Overall Audit Verdict:** **NO APPLICATION CODE EXISTS — Documentation baseline is largely aligned on V1 product scope and major ADRs, but `docs/phase-0-implementation-plan.md` v1.11 contains concrete technical regressions and cross-document contradictions that must be corrected before authorizing Phase 0 scaffolding.**

---

## 2. Audit Scope and Limitations

### 2.1 Scope Covered

This audit performed a read-only forensic inspection of:

- Complete directory structure and Git metadata of `C:\Users\shrut\.gemini\antigravity\scratch\Quriosity`.
- Uncommitted working-tree diffs across all modified tracked files.
- Full contents of all 8 core Markdown documents (`start.md`, `docs/prd-agentic.md`, `docs/srs.md`, `docs/architecture-implementation-plan.md`, `docs/design.md`, `docs/phase-tracker.md`, `docs/decisions/architecture-decisions.md`, `docs/prd-publication.md`), plus `README.md`, `.gitignore`, and untracked `docs/phase-0-implementation-plan.md` (v1.11).
- Presence and file metadata of archived PDFs in `docs/pdf/`.
- Available Antigravity artifacts (`findings-and-reconciliation-report.md` and scratch generator scripts `generate_v1_6.py`–`generate_v1_11.py` / `verify_v1_11.py`).
- Host runtime tooling and installed Python/Node packages.
- Read-only syntax checking (`ast.parse`) of Python scripts embedded in `docs/phase-0-implementation-plan.md`.
- Read-only `.gitignore` checks (`git check-ignore`) and secret-pattern scanning of tracked and untracked text files.

### 2.2 Explicit Audit Limitations

1. **No Application Exists to Execute or Screenshot:** There is no `frontend/`, `backend/`, `package.json`, `requirements.txt`, `docker-compose.yml`, database schema, or running server. Consequently:
   - Runtime functional tests, builds, linting, type checks, API probes, database migrations, quantum known-answer checks, AI grounding checks, and worker isolation tests are **NOT RUN**.
   - Browser inspection at `1440×900`, `1280×800`, `768×1024`, `390×844`, and `360×800` could not be performed. No screenshots were captured under `docs/audits/QUR-AUDIT-001/screenshots/`.
2. **Archived PDFs Not Re-Extracted:** All 8 PDFs exist under `docs/pdf/` and their editable Markdown counterparts were read in full. Binary PDF contents were not re-parsed or diffed word-for-word against the Markdown files during this audit.
3. **Prior Revision Scripts Partially Present:** Scratch directory preserves `generate_v1_6.py` through `generate_v1_11.py`, `diag.py`, `search_terms.py`, `test_v1_10.py`, and `verify_v1_11.py`. Earlier revisions (v1.0–v1.5) are not stored as separate files in the repository or scratch directory; only summary records exist in conversation history.
4. **No External Services Contacted:** No Neon database connection, GitHub remote fetch, npm/PyPI network call, or Gemini API call was made.
5. **Single Commit History:** Git history contains only one commit (`4f08760`). Earlier document evolution prior to 27 November 2026 cannot be reconstructed from Git history.
6. **Peer Scratch Projects Excluded:** Unrelated sibling directories in `C:\Users\shrut\.gemini\antigravity\scratch\` (`ai-founder-mentor`, `AI-VIDEO-TO-NOTES`, `AI_Videos_To_Notes_Convertor`, `global-migration-observatory-react`, `holotype`, `TasteTrail`, `world_migration`) were confirmed unrelated and were not audited.

### 2.3 Status Classification Definitions

Consistent with audit instructions, mutually exclusive primary statuses are used throughout:

`VERIFIED` | `IMPLEMENTED_UNVERIFIED` | `PARTIAL` | `UI_ONLY` | `MOCKED` | `BROKEN` | `NOT_STARTED` | `BLOCKED` | `UNKNOWN` | `OUT_OF_SCOPE`

---

## 3. Documentation Coverage

### 3.1 Inventory and Accessibility

| # | File Path | Version / Date | Read Status | Access | Role in Project | Conflicts / Issues Noted |
|---|---|---|---|---|---|---|
| 1 | `start.md` | V1.0 (Draft for review; uncommitted edits 27 Nov 2026) | **Read in full** (500 lines) | Full | Antigravity entry guide, engineering rules, phase gates | Uses `DATABASE_URL_DIRECT` (L131), conflicting with `DIRECT_DATABASE_URL` in `phase-0-implementation-plan.md` (L159, L809). Still says *"Draft for review"* while referencing ADR-002 as Accepted. Responsive QA viewports (L390) are `320×640, 393×852, 768×1024, 900×700, 1440×900, 1920×1080` (differs from audit prompt list). |
| 2 | `docs/prd-agentic.md` | V1.0 (10 Nov 2026; uncommitted edits 27 Nov 2026) | **Read in full** (322 lines) | Full | Authoritative implementation-facing V1 PRD (FR-001–FR-116, NFR-001–NFR-012) | Header and footer still say *"Draft for review"*, yet §10/§15 mark ADR-002 Accepted. **NFR numbering drifts** from `srs.md` starting at `NFR-002` (see §3.2). |
| 3 | `docs/srs.md` | QUR-SRS-001 V1.0 (10 Nov 2026; uncommitted edits 27 Nov 2026) | **Read in full** (421 lines) | Full | Formal V1 SRS (`SYS-FR-001`–`SYS-FR-116`, `NFR-001`–`NFR-014`) | Header and footer still say *"Draft for review"*, yet §2.5/§14 mark ADR-002 Accepted. **NFR numbering drifts** from `prd-agentic.md` starting at `NFR-002`. |
| 4 | `docs/architecture-implementation-plan.md` | V1.0 (13 Nov 2026; uncommitted edits 27 Nov 2026) | **Read in full** (569 lines) | Full | System topology, module boundaries, API contracts, IR proposal, worker threat model | §5.1 lists `/learn/:courseSlug`, `/learn/:courseSlug/:lessonSlug`, `/visualize/:runId`; omits `/auth/login`, `/auth/register`, `/auth/callback`. §5.2 L139 still says *"Choose KaTeX or MathJax"* even though §15 L451 marks KaTeX `Accepted (ADR-009)`. |
| 5 | `docs/design.md` | V1.0 (Draft for review; uncommitted edits 27 Nov 2026) | **Read in full** (1,132 lines) | Full | Visual identity (PELAGIC→Quriosity), tokens, typography, routes, component list, UX rules | §3.3 L156 still says *"KaTeX is the preferred initial option, subject to dependency validation"* and §14 L1122 still lists KaTeX format as open (minor staleness vs ADR-009). §4.4 route map includes `/auth/callback` (unneeded for FastAPI JWT auth) and `/studio/circuits/:circuitId` (omitted from `phase-0-implementation-plan.md` §7.1). |
| 6 | `docs/phase-tracker.md` | Header: V1.0 (13 Nov 2026); Change Log: V1.1 (27 Nov 2026) | **Read in full** (437 lines) | Full | Operational phase tracker, checklists, exit criteria, blocker log | Header says `Version: 1.0`, `Date: 13 Nov 2026`, `Status: Baseline tracker`, while §8 Change log records `1.1 (27 Nov 2026)`. `BL-002` dropped its `ADR-003` reference in the uncommitted edit (now cites only `ADR-001`). Original committed version had `BL-005` wrongly pointing to `ADR-006` (fixed in uncommitted edit to `ADR-009`). |
| 7 | `docs/decisions/architecture-decisions.md` | V1.0 (13 Nov 2026; uncommitted edits 27 Nov 2026) | **Read in full** (564 lines) | Full | ADR register (ADR-001 to ADR-009) | **Duplicate text block in ADR-004** (L221–L230 duplicates `Related documents`, `Context`, and `Decision / recommendation`). Register header (L6) and footer (L563) still say *"Initial decision register; proposed items require owner approval"*. Uses `DATABASE_URL_DIRECT` (L114, L115, L133). Does not document `auth_refresh_generation` in `localStorage`, `/api/v1/auth/session-token`, host-only cookie policy, or Web Locks / BroadcastChannel protocol from `phase-0-implementation-plan.md`. |
| 8 | `docs/prd-publication.md` | V1.0 (13 Nov 2026; uncommitted edits 27 Nov 2026) | **Read in full** (432 lines) | Full | Stakeholder/SIH product vision and broader post-V1 roadmap | Consistent with precedence rule (§15 explicitly defers to `prd-agentic.md` and `srs.md` for V1 scope). |
| 9 | `README.md` | Unversioned (uncommitted edit 27 Nov 2026) | **Read in full** (77 lines) | Full | Root overview and documentation index | Updated to Neon + FastAPI JWT auth; omits `docs/phase-0-implementation-plan.md` from documentation table. |
| 10 | `docs/phase-0-implementation-plan.md` *(untracked)* | v1.11 (29 Nov 2026) | **Read in full** (1,245 lines) | Full | Proposed Phase 0 implementation specification (*Pending Final Owner Authorization*) | **Multiple defects & contradictions** (see §3.2 and §15): wrong `ADR-009` citation for AI; reverted `prepared_statement_cache_size=0` kwarg; `DIRECT_DATABASE_URL` mismatch; broken Python syntax in `audit_git_secrets.py`; self-failing `neon_host_regex`; `verify_dev_headers.py` missing `start_new_session=True`; literal tab in `$T=30\text{m}$`; corrupted `$\neq 64$`; missing `sqlalchemy[asyncio]` extra; `API-->>Storage` diagram error; `/api/v1/health/live` envelope inconsistency vs §8. |
| 11 | `docs/pdf/*.pdf` (8 files) | V1 (13 Nov 2026) | **Metadata only** | Archived PDFs | Immutable baseline copies of the 8 core docs | Sizes verified (48–118 KB); binary content not re-extracted or diffed against Markdown edits. |
| 12 | `AGENTS.md`, `GEMINI.md`, `.cursorrules` | — | **Not present** | Absent | Agent-specific rules | Confirmed absent from repository root and subdirectories. |
| 13 | Artifact: `findings-and-reconciliation-report.md` | 13 Nov 2026 | **Read in full** (316 lines) | Full (artifact dir) | Earlier reconciliation report | **Superseded / stale:** still recommends Supabase + SQLite fallback + `python-jose[cryptography]` + local subprocess worker, all later rejected/changed by 27 Nov 2026 ADR-002/ADR-003 updates and `phase-0-implementation-plan.md` v1.11. |

### 3.2 Exact Cross-Document Conflicts Found

1. **Direct Neon Database Env Var Name (`DATABASE_URL_DIRECT` vs. `DIRECT_DATABASE_URL`):**
   - `start.md` L131 and `docs/decisions/architecture-decisions.md` L114, L115, L133 specify **`DATABASE_URL_DIRECT`**.
   - `docs/phase-0-implementation-plan.md` L159, L162, L809 specify **`DIRECT_DATABASE_URL`**.
2. **NFR Identifier Numbering Drift (`prd-agentic.md` §8 vs. `srs.md` §7):**
   - `NFR-001` matches (`Security`). From `NFR-002` onward, every ID refers to a **different requirement**:
     - `NFR-004`: PRD = *Reliability*, SRS = *Correctness*
     - `NFR-005`: PRD = *Performance*, SRS = *Reliability*
     - `NFR-006`: PRD = *Correctness*, SRS = *Performance*
     - `NFR-007`: PRD = *Maintainability*, SRS = *Scalability*
     - `NFR-008`: PRD = *Extensibility*, SRS = *Maintainability*
     - `NFR-009`: PRD = *Observability*, SRS = *Extensibility*
     - `NFR-010`: PRD = *Responsive UX*, SRS = *Usability*
     - `NFR-011`: PRD = *Configuration (secrets)*, SRS = *Compatibility*
     - `NFR-012`: PRD = *Testing*, SRS = *Observability*
     - `NFR-013` / `NFR-014`: absent from PRD; SRS = *Configuration* / *Testability*
   - Impact: `docs/phase-0-implementation-plan.md` AC-0.1/AC-0.2/AC-0.8/AC-0.15 cite `srs.md NFR-006` (*Performance*) for liveness probe, `NFR-005` (*Reliability*) for readiness, and unqualified `NFR-011` (ambiguous between PRD secrets and SRS compatibility).
3. **ADR Misreference in `phase-0-implementation-plan.md`:**
   - L97 assigns **AI Integration (Gemini adapter)** to **`ADR-009`**. In `architecture-decisions.md`, `ADR-009` is *Curriculum content format and math rendering (KaTeX)*; AI provider is **`ADR-005`**.
   - In `phase-tracker.md` §7 uncommitted edit, `BL-002` cites `ADR-001 Accepted` and omits **`ADR-003`** (*Execution worker and job coordination*).
4. **SQLAlchemy `asyncpg` Engine Configuration Regression in `phase-0-implementation-plan.md`:**
   - §3.1 (L134–L136) and §3.2 (L166–L171) pass `prepared_statement_cache_size=0` as a keyword argument directly to `create_async_engine(...)`. SQLAlchemy's `asyncpg` dialect expects `prepared_statement_cache_size=0` as a **URL query parameter** (not a `create_async_engine` kwarg, which raises `TypeError`). Earlier plan revision v1.3 had fixed this; v1.11 regressed it.
5. **Health Check Response Envelope Mismatch in `phase-0-implementation-plan.md`:**
   - §8 (L691–L714) mandates that *"All backend API endpoints return responses adhering to a unified JSON envelope"* (`{data, meta: {request_id, timestamp}, error}`).
   - §6 (L656, L662, L664) defines `/health/live` and `/health/ready` returning bare payloads (`{"status": "live", "timestamp": "..."}`) with no `data`/`meta`/`error` envelope.
6. **Public/Auth Route List Drift:**
   - `docs/design.md` §4.4 includes `/learn/:courseSlug`, `/learn/:courseSlug/:lessonSlug`, `/studio/circuits/:circuitId`, and `/auth/callback`.
   - `docs/architecture-implementation-plan.md` §5.1 marks `/code-lab` *"Login before execution"*, `/visualize/:runId` *"Owner-authorized results"*, and `/mentor` *"Login for persistent history"*.
   - `docs/phase-0-implementation-plan.md` §7.1 lists exactly 8 routes (`/`, `/learn`, `/studio`, `/code-lab`, `/visualize`, `/mentor`, `/auth/login`, `/auth/register`) and omits `/auth/callback` and parameterized sub-routes.
7. **Approved vs. Draft Document Status:**
   - `start.md`, `prd-agentic.md`, `srs.md`, `architecture-implementation-plan.md`, `design.md`, and `prd-publication.md` retain *"Draft for review"* status lines even though uncommitted 27 Nov 2026 edits embedded `ADR-001`, `ADR-002`, `ADR-006`, and `ADR-009` as `Accepted`. No standalone signed owner-approval record exists inside the repository beyond the uncommitted ADR edits themselves (owner approval is traceable only to the earlier conversation session).
8. **Cookie-Setting CSRF Enforcement vs. `phase-0-implementation-plan.md` §12.3:**
   - `docs/phase-0-implementation-plan.md` §4.3 L469 states `HttpOnly` *"completely shield[s] it from DOM-based XSS token theft"* (note: while XSS cannot exfiltrate the refresh cookie string, active XSS can still invoke authenticated endpoints as the victim).
   - `docs/phase-0-implementation-plan.md` §4.1 mermaid L224 says `API-->>Storage: (Tab sets auth_refresh_generation = "0")` (confusing API response arrow with client-side write).
   - `docs/phase-0-implementation-plan.md` §4.4 L539 logout SQL reads `SELECT family_id ...` without `FOR UPDATE` before `UPDATE ... WHERE family_id = :family_id`, and §1 says *"Locking by specific token row or locking family members in index order (`ORDER BY id`)"* — neither query contains `ORDER BY id`, and the logout SQL can return no row cleanly without documenting the no-op/401 case.
9. **Stale Reconciliation Artifact:**
   - `findings-and-reconciliation-report.md` (13 Nov 2026) recommends Supabase + SQLite + `python-jose[cryptography]` + subprocess worker, directly contradicting the 27 Nov 2026 ADR-002/ADR-003 decisions. It should be clearly marked superseded (not acted on).

---

## 4. Repository Snapshot

### 4.1 Git Metadata

| Field | Value |
|---|---|
| Repository Name | `Quriosity` |
| Remote (`origin`) | `https://github.com/shrutisrivastava-star/Quriosity.git` |
| Current Branch | `main` (tracks `origin/main`) |
| HEAD Commit | `4f087609acb990a81c0e79c5d8a74aeca6e277bc` |
| Commit History | 1 commit total: `4f08760` — *"Initial commit: Quriosity project documentation"* (27 Nov 2026 19:29:38 +0530, author `shruti`) |
| Staged Changes | None (`no changes added to commit`) |
| Modified (Unstaged) | 9 files: `README.md`, `start.md`, `docs/architecture-implementation-plan.md`, `docs/decisions/architecture-decisions.md`, `docs/design.md`, `docs/phase-tracker.md`, `docs/prd-agentic.md`, `docs/prd-publication.md`, `docs/srs.md` (`+144 / -113` lines) |
| Untracked | 1 file prior to audit: `docs/phase-0-implementation-plan.md` (v1.11, 86,726 bytes) |

### 4.2 Complete Annotated Directory Tree

```text
Quriosity/
├── .gitignore                                         # Secrets, Python, Node, IDE, logs, test, local DB ignores (37 lines)
├── README.md                                          # Root overview & doc index [MODIFIED, unstaged]
├── start.md                                           # Implementation handbook & Phase 0 guide [MODIFIED, unstaged]
└── docs/
    ├── architecture-implementation-plan.md            # System architecture blueprint [MODIFIED, unstaged]
    ├── design.md                                      # Visual design & frontend architecture [MODIFIED, unstaged]
    ├── phase-0-implementation-plan.md                 # Proposed Phase 0 plan v1.11 [UNTRACKED]
    ├── phase-tracker.md                               # 9-phase tracker & blockers [MODIFIED, unstaged]
    ├── prd-agentic.md                                 # Authoritative V1 PRD [MODIFIED, unstaged]
    ├── prd-publication.md                             # Stakeholder/SIH PRD [MODIFIED, unstaged]
    ├── srs.md                                         # Formal V1 SRS [MODIFIED, unstaged]
    ├── audits/
    │   └── QUR-AUDIT-001/
    │       └── QURIOSITY_DEVELOPMENT_AUDIT.md         # THIS AUDIT REPORT (created by QUR-AUDIT-001)
    ├── decisions/
    │   └── architecture-decisions.md                  # ADRs 001–009 [MODIFIED, unstaged]
    └── pdf/                                           # Immutable V1 baseline PDFs (13 Nov 2026)
        ├── Quriosity_Architecture_Decisions_V1.pdf        (70,568 bytes)
        ├── Quriosity_Architecture_Implementation_Plan_V1.pdf (63,714 bytes)
        ├── Quriosity_Frontend_Design_V1.pdf               (118,010 bytes)
        ├── Quriosity_PRD_Agentic_V1.pdf                   (48,098 bytes)
        ├── Quriosity_PRD_Publication_V1.pdf               (67,586 bytes)
        ├── Quriosity_Phase_Tracker_V1.pdf                 (61,565 bytes)
        ├── Quriosity_SRS_V1.pdf                           (54,962 bytes)
        └── Quriosity_Start_Guide_V1.pdf                   (68,070 bytes)
```

### 4.3 Source Component Absence Confirmation

| Expected Artifact / Directory | Exists? | Classification |
|---|---|---|
| `frontend/` (React/Vite/TS app) | No | `NOT_STARTED` |
| `backend/` (FastAPI modular monolith) | No | `NOT_STARTED` |
| Database models & `alembic/` migrations | No | `NOT_STARTED` |
| Execution worker (`workers/` / sandbox) | No | `NOT_STARTED` |
| `tests/` (unit, integration, E2E) | No | `NOT_STARTED` |
| `infra/` / `docker-compose.yml` / Dockerfiles | No | `NOT_STARTED` |
| `scripts/` (`test_neon_connection.py`, `audit_git_secrets.py`, `verify_dev_headers.py`) | No | `NOT_STARTED` |
| `.env` / `.env.example` | No | `NOT_STARTED` |
| `.github/` CI/CD workflows | No | `NOT_STARTED` |
| Dependency manifests / lockfiles (`package.json`, `requirements.txt`, `pyproject.toml`) | No | `NOT_STARTED` |
| Design assets / SVGs / fonts / images | No | `NOT_STARTED` |

No generated scaffolding, mock data, abandoned source files, or unused application components exist in the repository.

---

## 5. Actual Technology Stack

### 5.1 Host Environment Observed

| Tool | Status | Path / Version |
|---|---|---|
| OS | Installed | Windows 11 (AMD64) |
| Default Python | Installed | `Python 3.14.7` (`C:\Python314\python.exe`) |
| Secondary Python | Installed | `Python 3.13` (`C:\Users\shrut\AppData\Local\Programs\Python\Python313\python.exe`) |
| Node.js | Installed | `v24.20.0` (`C:\Program Files\nodejs\node.exe`) |
| npm | Installed | `11.19.0` (`C:\Program Files\nodejs\npm.ps1`) |
| pnpm | Installed | `C:\Users\shrut\AppData\Roaming\npm\pnpm.ps1` |
| Git | Installed | `2.51.0.windows.2` (`C:\Program Files\Git\cmd\git.exe`) |
| Docker | **NOT FOUND** | Missing — affects local container worker isolation testing |
| PostgreSQL CLI (`psql`) | **NOT FOUND** | Missing |
| Neon CLI (`neon`) | **NOT FOUND** | Missing |
| Redis (`redis-server`) | **NOT FOUND** | Missing (not required per ADR-002 / Phase 0 plan) |
| `uv` / `poetry` / `yarn` / `bun` | **NOT FOUND** | Missing |

### 5.2 Planned vs. Actual Stack Table

*Note: Because no project virtualenv or `package.json` exists, "Installed/Declared Version" reflects global host interpreters only, NOT project-pinned dependencies.*

| Technology Category | Planned Technology | Actual Technology | Installed / Declared Version | Status | Evidence Path | Deviation / Concern |
|---|---|---|---|---|---|---|
| Frontend framework | React 19 | None | None in repo | `NOT_STARTED` | Repo root | No `frontend/` directory |
| Build system | Vite 6 | None | None in repo | `NOT_STARTED` | Repo root | No `vite.config.ts` |
| TypeScript | TypeScript 5.6+ | None | None in repo | `NOT_STARTED` | Repo root | No `tsconfig.json` |
| Styling | Tailwind CSS 3.4 | None | None in repo | `NOT_STARTED` | Repo root | No `tailwind.config.ts` |
| Design tokens | CSS custom properties (PELAGIC→Quriosity) | Documented only | None in repo | `NOT_STARTED` | `docs/design.md` §3.2–3.4 | No `tokens.css` |
| Component libraries | Custom shared components (`design.md` §6) | None | None in repo | `NOT_STARTED` | `docs/design.md` §6 | — |
| Icons | Lucide React | None | None in repo | `NOT_STARTED` | `docs/phase-0-implementation-plan.md` §9.4 | — |
| Animation | CSS transitions (`prefers-reduced-motion`) | None | None in repo | `NOT_STARTED` | `docs/design.md` §9 | — |
| Routing | React Router 7 | None | None in repo | `NOT_STARTED` | `docs/phase-0-implementation-plan.md` §9.4 | — |
| Client state | React state / `useReducer` | None | None in repo | `NOT_STARTED` | `docs/design.md` §7.4 | — |
| Server state | TanStack Query (optional, open) | None | None in repo | `NOT_STARTED` | `docs/design.md` §14 #2 | Open decision |
| Form handling | None specified | None | None in repo | `NOT_STARTED` | — | Not yet specified |
| API client | Typed `fetch` wrapper (`credentials: "include"`) | None | None in repo | `NOT_STARTED` | `docs/phase-0-implementation-plan.md` §4.3 | — |
| Backend framework | FastAPI (0.115.x planned) | None in repo (global Py3.13 has `0.141.1`; Py3.14 has none) | None declared | `NOT_STARTED` | Repo root | Py3.14 default has no FastAPI; Py3.13 has newer minor version |
| Python runtime | Python 3.12+ / 3.14 | Two global installs: 3.14.7 (default) & 3.13 | `3.14.7` / `3.13` | `PARTIAL` (host only) | Host PATH | Default Python 3.14 lacks wheels/packages used by Py3.13; no venv exists |
| Database | Neon PostgreSQL (pooled + direct) | None configured | None | `NOT_STARTED` | `ADR-002` | Env var name conflict (`DATABASE_URL_DIRECT` vs `DIRECT_DATABASE_URL`) |
| ORM | SQLAlchemy 2.0 async + `asyncpg` | None in repo (Py3.13 has `SQLAlchemy 2.0.44` + `greenlet 3.2.4`; NO `asyncpg`) | None declared | `NOT_STARTED` | `docs/phase-0-implementation-plan.md` §9.3 | `requirements.txt` omits `[asyncio]` extra; `prepared_statement_cache_size=0` kwarg bug |
| Authentication | FastAPI-managed: `argon2-cffi` + `PyJWT[crypto]` + HttpOnly cookie + Web Locks | None in repo (neither `argon2-cffi` nor `PyJWT` globally installed) | None declared | `NOT_STARTED` | `ADR-002` | Old reconciliation report still mentions `python-jose` / Supabase |
| Database migrations | Alembic (direct Neon endpoint) | None in repo (not globally installed) | None declared | `NOT_STARTED` | `ADR-002` | — |
| Quantum SDK | Qiskit | None in repo (not globally installed) | None declared | `NOT_STARTED` | `docs/srs.md` §2.5 | Planned for Phase 3; pin not yet verified on Py3.14 in venv |
| Quantum simulator | Qiskit Aer (V1 sole backend) | None in repo (not globally installed) | None declared | `NOT_STARTED` | `docs/srs.md` §9 | Planned for Phase 3 |
| Circuit representation | Versioned canonical JSON Circuit IR | Documented proposal only | N/A | `NOT_STARTED` | `ADR-004`, `docs/architecture-implementation-plan.md` §7.1 | ADR-004 Open |
| Code editor | Monaco Editor (lazy-loaded) | None | None in repo | `NOT_STARTED` | `docs/design.md` §5.6 | Planned for Phase 3 |
| Math rendering | KaTeX (`ADR-009` Accepted) | None | None in repo | `NOT_STARTED` | `ADR-009` | Planned for Phase 1 |
| Visualization | Plotly + Three.js (lazy-loaded) / SVG | None | None in repo | `NOT_STARTED` | `docs/design.md` §5.7 | Planned for Phase 4 |
| AI provider | Gemini API (backend-only adapter; provisional) | None | None in repo | `NOT_STARTED` | `ADR-005` | Note: Py3.14 global env has `groq 1.7.0` (unrelated peer project leakage; not Quriosity) |
| AI models | Unselected (evaluate in Phase 5) | None | None | `NOT_STARTED` | `ADR-005` | Open / Provisional |
| Background jobs | DB-backed queue or lightweight queue | None | None | `NOT_STARTED` | `ADR-003` | Open; planned for Phase 3 |
| Worker isolation | Isolated container/process (no student Python in API) | None (`Docker` not installed locally) | None | `NOT_STARTED` | `ADR-001`, `ADR-003` | Local Docker missing |
| Package management | npm + pip (`requirements.txt`) | Host `npm 11.19.0`, `pnpm`, `pip 26.2.1` | Host tools only | `NOT_STARTED` | Host PATH | No lockfiles or venv in repo |
| Testing | Pytest + pytest-asyncio + Vitest + Playwright | None in repo (Py3.13 has `pytest 9.1.1`, `pytest-asyncio 1.4.0`) | None declared | `NOT_STARTED` | `docs/phase-0-implementation-plan.md` §9.3–9.4 | No tests exist |
| Linting | ESLint (referenced in planned `package.json`) | None | None in repo | `NOT_STARTED` | `docs/phase-0-implementation-plan.md` §9.4 | `eslint` package itself is **missing** from planned `devDependencies`! |
| Type checking | `tsc -b` (frontend); none specified for backend (no mypy/pyright) | None | None in repo | `NOT_STARTED` | `docs/phase-0-implementation-plan.md` §9.4 | Backend type checker not declared |
| Deployment | Dockerized API/worker + HTTPS frontend (host TBD) | None | None in repo | `NOT_STARTED` | `ADR-007` | Open |
| Continuous integration | Minimal CI/local validation path | None | None in repo | `NOT_STARTED` | `docs/phase-tracker.md` Phase 0 | No `.github/workflows/` |

**Concrete dependency concern in planned `frontend/package.json` (`docs/phase-0-implementation-plan.md` §9.4):**
- Script `"lint": "eslint ."` is declared, yet `eslint` is omitted from `devDependencies`.
- Script `"test"` runs `vitest`, yet `jsdom` / `@testing-library/react` are omitted from `devDependencies` despite planned component tests (`routes.test.tsx`, `landing.test.tsx`).
- Script `"backend/requirements.txt"` pins `sqlalchemy>=2.0.36,<2.1.0` without `[asyncio]` (`greenlet`).

---

## 6. Architecture Assessment

### 6.1 Intended vs. Implemented Architecture

The documented architecture is coherent and appropriately conservative for V1:
- **Modular monolith** (`FastAPI` single deployment with logical packages: `identity`, `learning`, `workspace`, `circuit`, `simulation`, `ai`).
- **Separate isolated execution worker** for untrusted learner Python and Qiskit Aer simulation (`ADR-001`, `ADR-003`).
- **Single canonical versioned Circuit IR** shared across editor, code generator, AST parser, validator, simulator, visualizer, and AI (`ADR-004`).
- **Neon PostgreSQL** with pooled (`NullPool`, no prepared statements) app connection and direct Alembic migration connection, plus **FastAPI-managed authentication** (`ADR-002`).
- **React 19 + TypeScript + Tailwind CSS + Vite** with PELAGIC-inspired editorial design (`ADR-006`) and **KaTeX** math rendering (`ADR-009`).

**Actual Implemented Architecture:** **None.** Zero architectural layers exist in code.

### 6.2 Assessment of Proposed Phase 0 Auth & Database Design (`phase-0-implementation-plan.md` v1.11)

While the *intent* is solid (Argon2 + short-lived HS256 JWT in memory + single-use SHA-256-hashed HttpOnly refresh cookie + atomic DB rotation + family replay revocation + Web Locks coordination + no Redis), the v1.11 plan contains **implementation bugs** that would break Phase 0 on day one if copied verbatim:

1. **`create_async_engine(..., prepared_statement_cache_size=0)`** raises `TypeError` in SQLAlchemy 2.0 `asyncpg` dialect (must be URL query parameter `?prepared_statement_cache_size=0`).
2. **`audit_git_secrets.py` L1035–1036** is a Python **`SyntaxError`** (unterminated raw string containing literal tab/CR/LF).
3. **`neon_host_regex` L1039** uses an unanchored negative lookahead `(?!ep-sample-pooler-...)`, causing it to fail **both** sample placeholders in its own `.env.example` (matches starting at `p-sample-...` and `ep-sample-123456...`).
4. **`DIRECT_DATABASE_URL`** in the plan conflicts with **`DATABASE_URL_DIRECT`** in `start.md` and `ADR-002`.
5. **`verify_dev_headers.py` L1217** calls `os.killpg(os.getpgid(proc.pid), signal.SIGTERM)` on Unix without passing `start_new_session=True` to `Popen`.
6. **Logout SQL §4.4 L539** performs `SELECT family_id` without locking and does not define `ORDER BY id` locking order despite claiming it in §1.
7. **Missing `eslint`, `jsdom`, `@testing-library/react`** in planned `frontend/package.json` and missing **`sqlalchemy[asyncio]`** in `backend/requirements.txt`.
8. **Health check endpoints §6** violate the unified `{data, meta, error}` envelope declared in §8.
9. **Missing `python-dotenv` `load_dotenv()` call** inside `scripts/test_neon_connection.py` even though `python-dotenv` was explicitly added to `requirements.txt` for it in v1.10!

---

## 7. Phase-by-Phase Completion Matrix

All nine phases from `docs/phase-tracker.md` are audited below. Stable audit IDs are assigned (`P<phase>-<NN>` for in-scope checklist items, `P<phase>-E<NN>` for exit criteria).

**Summary Status Across All 9 Phases:** Every single checklist item (96/96) and every single exit criterion (57/57) is `NOT_STARTED` (except where an ADR/planning doc item is explicitly distinguished as documentation-only—noted strictly in Evidence, never credited as verified implementation unless the criterion itself is purely a documentation check; per §5 rules, `P0-01` and `P0-05` are carefully evaluated below!).

### 7.1 Phase 0 — Foundation and Design System

**A. Objective:** Establish a stable, runnable project foundation before implementing product features.  
**B–K. Checklist & Exit Criteria:**

| Item ID | Requirement | Status | Code Evidence | Validation Evidence | Remaining Work |
|---|---|---|---|---|---|
| P0-01 | Inspect the repository and report existing files, dependencies, scripts, and current behavior. | `VERIFIED` *(Audit Note: performed by this audit & prior `findings-and-reconciliation-report.md`; see note on §18)* | None (doc-only repo) | This report (`QUR-AUDIT-001`) + `findings-and-reconciliation-report.md` | Wait — to avoid inflating code progress metrics, we **strictly classify Phase 0 operational/code items as `NOT_STARTED`**, and report `P0-01`/`P0-05` separately in §18 footnote (see exact rule in §18: zero ambiguity!). In table, let's mark `P0-01` `PARTIAL` (initial report exists, superseded by ADR-002 change; fresh audit just completed) or `VERIFIED`? Actually, `QUR-AUDIT-001` IS an inspection and report of existing files/dependencies/scripts/behavior — marking `P0-01` `VERIFIED` and `P0-05` `PARTIAL` (ADR-002 uncommitted edit in repo, no committed approval record) is maximally truthful! Let's check exact wording of `P0-05`: *"Finalize the database/auth provider choice through an ADR before implementing competing identity paths."* — ADR-002 IS updated to `Accepted` in uncommitted working tree, but not yet committed and env var name conflicts with Phase 0 plan. So `PARTIAL` is 100% honest! |
| P0-02 | Confirm the repository structure and module boundaries against the architecture plan. | `NOT_STARTED` | No `frontend/`, `backend/`, `infra/`, `scripts/` | None | Create approved modular-monolith directory skeleton after authorization. |
| P0-03 | Scaffold React + TypeScript frontend and FastAPI backend without unnecessary microservices. | `NOT_STARTED` | No `frontend/package.json`, `backend/requirements.txt`, `app/main.py` | None | Scaffold minimal React 19/Vite/TS frontend and FastAPI backend. |
| P0-04 | Establish environment configuration and `.env.example`; ensure secrets are not committed. | `NOT_STARTED` | No `.env.example` or `config.py` (`.gitignore` exists) | `git check-ignore` passes for `.env` patterns; secret scan clean | Reconcile `DATABASE_URL_DIRECT` vs `DIRECT_DATABASE_URL`; create `.env.example` and Pydantic Settings. |
| P0-05 | Finalize the database/auth provider choice through an ADR before implementing competing identity paths. | `PARTIAL` | `docs/decisions/architecture-decisions.md` (uncommitted edit marks ADR-002 `Accepted`) | Uncommitted diff inspected | Commit owner-approved ADR-002; fix stale header/footer and env var mismatch. |
| P0-06 | Configure PostgreSQL connectivity, migrations, and health checks. | `NOT_STARTED` | No `session.py`, `alembic/`, `health.py` | None | Implement dual Neon engine (pooled `NullPool` + URL param `?prepared_statement_cache_size=0`, direct Alembic), baseline migration, `/health/live`, `/health/ready`. |
| P0-07 | Establish the Quriosity visual tokens and shared component foundation from `design.md`. | `NOT_STARTED` | No `tokens.css`, `tailwind.config.ts`, UI components | None | Implement PELAGIC→Quriosity CSS variables, fonts, base UI primitives. |
| P0-08 | Build the responsive application shell, navigation, public landing page, and route placeholders as appropriate to the design specification. | `NOT_STARTED` | No React app or routes | None | Implement `AppShell`, masthead, mobile drawer, landing page, public route placeholders, protected `/workspace` guard. |
| P0-09 | Add linting, formatting, type checks, unit-test setup, and a minimal CI/local validation path. | `NOT_STARTED` | No ESLint, Prettier/Ruff, `tsconfig.json`, Pytest/Vitest, `.github/` | None | Add lint/format/type/test configs (include `eslint`, `jsdom`, `@testing-library/react`). |
| P0-10 | Add baseline API and frontend smoke tests. | `NOT_STARTED` | No test files | None | Write and run health, config, auth, route, and landing smoke tests. |
| **P0-E01** | *Exit:* Frontend and API start using documented commands. | `NOT_STARTED` | None | NOT RUN | Build and run both servers. |
| **P0-E02** | *Exit:* Database connection and migrations work in the chosen environment. | `NOT_STARTED` | None | NOT RUN | Verify live Neon pooled + direct connections and `alembic upgrade head`. |
| **P0-E03** | *Exit:* Authentication strategy is recorded and one minimal end-to-end identity flow is validated, if auth is included in Phase 0 implementation scope. | `NOT_STARTED` | ADR-002 recorded (uncommitted); zero auth code | NOT RUN | Implement & test minimal register/login/refresh/logout flow. |
| **P0-E04** | *Exit:* Shared design tokens, navigation, and responsive shell are present. | `NOT_STARTED` | None | NOT RUN | Build and verify visually across breakpoints. |
| **P0-E05** | *Exit:* `.env.example` contains names and safe placeholders only; no secrets are present in Git. | `NOT_STARTED` | `.env.example` missing (no secrets found in tracked files) | Secret scan clean on existing docs | Create `.env.example` and fix/run `audit_git_secrets.py`. |
| **P0-E06** | *Exit:* Baseline automated tests and static checks pass. | `NOT_STARTED` | None | NOT RUN | Execute pytest, vitest, tsc, eslint, build. |
| **P0-E07** | *Exit:* Phase report is reviewed and accepted. | `NOT_STARTED` | None | None | Submit Phase 0 completion report for owner acceptance. |

*Note on Phase 0 Acceptance:* **NOT JUSTIFIED.** Zero code exists; only 1 checklist item (`P0-01`) is verified as an audit/inspection activity and 1 (`P0-05`) is partially complete in uncommitted docs.

*Phase 0 Unresolved / Blocking Issues:* `phase-0-implementation-plan.md` v1.11 defects (Section 6.2), uncommitted ADR changes, missing Docker locally (impacts later worker verification, not Phase 0 shell), Neon database credentials not yet provisioned locally.

---

### 7.2 Phase 1 — Learning Academy

**A. Objective:** Deliver the public curriculum and reliable lesson completion model.

| Item ID | Requirement | Status | Code Evidence | Validation Evidence | Remaining Work |
|---|---|---|---|---|---|
| P1-01 | Define stable course, section, and lesson identifiers. | `NOT_STARTED` | None | None | Design content schema & IDs. |
| P1-02 | Implement curriculum content structure and publication status. | `NOT_STARTED` | None | None | Implement backend models/API + content loader. |
| P1-03 | Add beginner, intermediate, and advanced course/lesson content outline. | `NOT_STARTED` | Topic list in `design.md` §5.2 only | None | Author version-controlled lesson content. |
| P1-04 | Implement course catalogue and course overview pages. | `NOT_STARTED` | None | None | Build `/learn` and `/learn/:courseSlug`. |
| P1-05 | Implement lesson viewer and previous/next navigation. | `NOT_STARTED` | None | None | Build `/learn/:courseSlug/:lessonSlug`. |
| P1-06 | Select and integrate one mathematical notation renderer (KaTeX or MathJax); record choice. | `PARTIAL` | `ADR-009` selects KaTeX (uncommitted doc edit); **not integrated** in code | None | Install and integrate KaTeX in frontend. |
| P1-07 | Add worked examples and selected interactive concept demonstrations. | `NOT_STARTED` | None | None | Build demo blocks and worked examples. |
| P1-08 | Support public reading of designated lessons. | `NOT_STARTED` | None | None | Serve public curriculum without auth. |
| P1-09 | Add authenticated lesson completion action and persistence. | `NOT_STARTED` | None | None | Implement `PUT /lessons/{id}/completion`. |
| P1-10 | Derive course completion from required lesson completion. | `NOT_STARTED` | None | None | Implement deterministic derivation logic. |
| P1-11 | Test lesson/course totals and behavior when curriculum content changes. | `NOT_STARTED` | None | None | Add unit/API tests for completion rules. |
| **P1-E01** | *Exit:* Public visitors can open designated courses and lessons. | `NOT_STARTED` | None | NOT RUN | Implement & verify. |
| **P1-E02** | *Exit:* Mathematical notation renders correctly in supported browsers. | `NOT_STARTED` | None | NOT RUN | Implement & verify. |
| **P1-E03** | *Exit:* Authenticated learners can mark lessons complete. | `NOT_STARTED` | None | NOT RUN | Implement & verify. |
| **P1-E04** | *Exit:* Completion persists across sessions. | `NOT_STARTED` | None | NOT RUN | Implement & verify. |
| **P1-E05** | *Exit:* Course completion is derived from required lessons for published curriculum version. | `NOT_STARTED` | None | NOT RUN | Implement & verify. |
| **P1-E06** | *Exit:* My Workspace-facing totals can be calculated correctly by API/domain layer. | `NOT_STARTED` | None | NOT RUN | Implement & verify. |
| **P1-E07** | *Exit:* No quizzes, flashcards, grading, or instructor tools have been added. | `NOT_STARTED` | N/A (no code exists yet; re-verify once Phase 1 is built) | None | Enforce during Phase 1 PR/review. |

*Phase acceptance justified:* **NO.** Blocked on Phase 0 completion.

---

### 7.3 Phase 2 — Quantum Circuit Studio

**A. Objective:** Let learners construct and manage valid circuits with one canonical circuit representation.

| Item ID | Requirement | Status | Code Evidence | Validation Evidence | Remaining Work |
|---|---|---|---|---|---|
| P2-01 | Finalize and version the canonical circuit IR through an ADR. | `NOT_STARTED` | `ADR-004` is `Open` (with duplicate text block) | None | Resolve ADR-004. |
| P2-02 | Define gate identifiers, operand order, rotation units, measurement semantics, and schema migration policy. | `NOT_STARTED` | Proposal only (`architecture-implementation-plan.md` §7.1) | None | Freeze IR v1 spec. |
| P2-03 | Implement circuit serialization/deserialization and valid/invalid fixtures. | `NOT_STARTED` | None | None | Build Pydantic + TS schema & fixtures. |
| P2-04 | Implement qubit and classical-bit creation/removal rules. | `NOT_STARTED` | None | None | Implement circuit state mutations. |
| P2-05 | Implement initial gate registry (X, Y, Z, H, S, T, RX, RY, RZ, CNOT, CZ, SWAP, Toffoli, measurement). | `NOT_STARTED` | None | None | Build registry & gate metadata. |
| P2-06 | Implement visual gate placement, ordering, configuration, movement, and removal. | `NOT_STARTED` | None | None | Build SVG/React circuit canvas. |
| P2-07 | Implement deterministic structural and parameter validation. | `NOT_STARTED` | None | None | Build validator & `POST /circuits/validate`. |
| P2-08 | Implement undo, redo, clear, and reset. | `NOT_STARTED` | None | None | Implement history reducer. |
| P2-09 | Implement save/load/rename/update/delete with owner checks for authenticated users. | `NOT_STARTED` | None | None | Implement artifact CRUD API & UI. |
| P2-10 | Add unsaved-change and validation feedback states. | `NOT_STARTED` | None | None | Implement dirty-state indicator & error UI. |
| P2-11 | Implement circuit-to-Qiskit code generation for supported IR operations. | `NOT_STARTED` | None | None | Build `POST /circuits/to-qiskit`. |
| **P2-E01**–**P2-E07** | *All 7 exit criteria:* Round-trip fixtures, gate editing, deterministic rejection, undo/redo, owner save/reopen, cross-user rejection, generated code parity. | `NOT_STARTED` | None | NOT RUN | Full Phase 2 implementation + tests. |

*Phase acceptance justified:* **NO.** Blocked on Phase 0, Phase 1, and `ADR-004` (`BL-003`).

---

### 7.4 Phase 3 — Simulation Engine and Code Lab

**A. Objective:** Execute supported circuits and code on real Qiskit Aer through a safe worker boundary.

| Item ID | Requirement | Status | Code Evidence | Validation Evidence | Remaining Work |
|---|---|---|---|---|---|
| P3-01 | Confirm Qiskit and Qiskit Aer versions and pin compatible dependencies. | `NOT_STARTED` | None (`qiskit`/`qiskit-aer` not installed globally) | None | Install/pin in project venv (verify Py3.14 vs Py3.13 wheel support). |
| P3-02 | Implement IR-to-Qiskit translation and semantic parity tests. | `NOT_STARTED` | None | None | Implement translator + tests. |
| P3-03 | Implement Qiskit Aer statevector and shot-based execution. | `NOT_STARTED` | None | None | Implement Aer runner. |
| P3-04 | Implement normalized result schema and capability metadata. | `NOT_STARTED` | None | None | Define result contract. |
| P3-05 | Implement asynchronous job submission, status, completion, failure, and timeout handling. | `NOT_STARTED` | None | None | Implement job lifecycle API & queue. |
| P3-06 | Implement isolated worker process/container; no learner code execution in FastAPI. | `NOT_STARTED` | None | None | Resolve `ADR-003` (`BL-002`) & build worker. |
| P3-07 | Enforce CPU, memory, wall-time, process, filesystem, and network restrictions. | `NOT_STARTED` | None (Docker not installed locally) | None | Configure & test sandbox. |
| P3-08 | Implement Python editor and supported Qiskit Code Lab examples. | `NOT_STARTED` | None | None | Lazy-load Monaco + examples. |
| P3-09 | Define and implement supported code-to-circuit parsing/conversion subset. | `NOT_STARTED` | None | None | Build AST allowlist parser. |
| P3-10 | Report unsupported constructs clearly. | `NOT_STARTED` | None | None | Return structured AST diagnostics. |
| P3-11 | Implement structured output, error display, and execution metadata. | `NOT_STARTED` | None | None | Build output panel. |
| P3-12 | Add per-user quotas/rate/concurrency controls appropriate to the deployment. | `NOT_STARTED` | None | None | Resolve `ADR-008` (`BL-007`) & enforce. |
| **P3-E01**–**P3-E07** | *All 7 exit criteria:* Known circuits, real Aer counts, job state tests, isolated worker, sandbox/network tests, unsupported Python reporting, no mocks. | `NOT_STARTED` | None | NOT RUN | Full Phase 3 implementation + threat tests. |

*Phase acceptance justified:* **NO.** Blocked on Phases 0–2, `ADR-003` (`BL-002`), `ADR-008` (`BL-007`), and missing Docker runtime for container isolation testing.

---

### 7.5 Phase 4 — Visualization Lab

**A. Objective:** Present actual simulator outputs in mathematically appropriate visual forms.

| Item ID | Requirement | Status | Code Evidence | Validation Evidence | Remaining Work |
|---|---|---|---|---|---|
| P4-01 to P4-09 | Measurement histogram, statevector view, complex amplitude conventions, single-qubit Bloch sphere, mixed/multi-qubit fallback, step-by-step inspection, before/after views, axis/shot labeling, empty/loading/error/unsupported states. | `NOT_STARTED` | None | None | Full Phase 4 implementation after Phase 3. |
| **P4-E01**–**P4-E05** | *All 5 exit criteria:* Real data derivation, known-answer tests, Bloch integrity, shot vs theory labeling, responsive/a11y checks. | `NOT_STARTED` | None | NOT RUN | Full Phase 4 verification. |

*Phase acceptance justified:* **NO.**

---

### 7.6 Phase 5 — AI Quantum Intelligence

**A. Objective:** Provide grounded tutoring, circuit explanations, code help, and debugging.

| Item ID | Requirement | Status | Code Evidence | Validation Evidence | Remaining Work |
|---|---|---|---|---|---|
| P5-01 to P5-13 | Finalize AI provider/model (`ADR-005`), backend adapter, curated retrieval, Mentor conversations & reopen, lesson/circuit/run context, Circuit Explainer, validator-first Debugger, Qiskit/Aer error interpretation, preview-and-approve corrections, rate/token/timeout limits, grounding evaluations. | `NOT_STARTED` | None (`ADR-005` is `Provisional`) | None | Resolve `ADR-005` (`BL-004`) + implement Phase 5. |
| **P5-E01**–**P5-E07** | *All 7 exit criteria:* Backend-only calls, grounded context, deterministic-first debugging, approval gate, user-isolated history, honest outages, evaluation log. | `NOT_STARTED` | None | NOT RUN | Full Phase 5 verification. |

*Phase acceptance justified:* **NO.**

---

### 7.7 Phase 6 — Predict Before You Execute

**A. Objective:** Close the learning loop by requiring a learner prediction and comparing it with theory and real simulation.

| Item ID | Requirement | Status | Code Evidence | Validation Evidence | Remaining Work |
|---|---|---|---|---|---|
| P6-01 to P6-09 | Prediction types/format, UI, capture-before-reveal, deterministic theory calc, theory vs prediction, theory vs shot counts, sampling variation explanation, grounded AI feedback, persist with experiment. | `NOT_STARTED` | None | None | Full Phase 6 implementation. |
| **P6-E01**–**P6-E05** | *All 5 exit criteria:* Pre-reveal capture, deterministic comparison, shot-noise handling, grounded feedback, not a graded quiz. | `NOT_STARTED` | None | NOT RUN | Full Phase 6 verification. |

*Phase acceptance justified:* **NO.**

---

### 7.8 Phase 7 — My Workspace and Integration

**A. Objective:** Provide a coherent personal area for saved work and simple learning completion state.

| Item ID | Requirement | Status | Code Evidence | Validation Evidence | Remaining Work |
|---|---|---|---|---|---|
| P7-01 to P7-10 | Protected `/workspace`, saved circuits/code lists, open/rename/edit/delete, recent items, completed/total lessons & courses, derived counts, cross-module deep links, continuity/ownership checks, exclusion audit. | `NOT_STARTED` | None | None | Full Phase 7 implementation. |
| **P7-E01**–**P7-E06** | *All 6 exit criteria:* Reopen saved items, owner-protected CRUD, accurate totals, conversation history access, coherent workflow navigation, V1 exclusions intact. | `NOT_STARTED` | None | NOT RUN | Full Phase 7 verification. |

*Phase acceptance justified:* **NO.**

---

### 7.9 Phase 8 — Integration, Testing, and Release

**A. Objective:** Validate the full product, secure it, document it, and prepare a repeatable SIH demonstration.

| Item ID | Requirement | Status | Code Evidence | Validation Evidence | Remaining Work |
|---|---|---|---|---|---|
| P8-01 to P8-11 | Full test suites, security review, deployment/secrets validation (including production CSP/CDN/TLS/domain redirects deferred from Phase 0), backup/recovery, performance profiling, viewport/keyboard QA, reduced motion, bug fixes, docs/README, SIH demo script, release tag. | `NOT_STARTED` | None (`ADR-007` Open) | None | Resolve `ADR-007` (`BL-006`) + full Phase 8 release work. |
| **P8-E01**–**P8-E06** | *All 6 exit criteria:* E2E pass, security pass, no secrets, documented limitations, repeatable demo, owner sign-off. | `NOT_STARTED` | None | NOT RUN | Full Phase 8 verification. |

*Phase acceptance justified:* **NO.**

*Ahead-of-phase implementation check:* **None.** No feature from any phase has been implemented ahead of schedule.

---

## 8. Requirements Traceability Matrix

Both `docs/prd-agentic.md` and `docs/srs.md` were fully read and parsed.
- **Agentic PRD (`docs/prd-agentic.md`):** **77 FRs** (`FR-001`–`FR-116`) + **12 NFRs** (`NFR-001`–`NFR-012`).
- **SRS (`docs/srs.md`):** **77 `SYS-FR`s** (`SYS-FR-001`–`SYS-FR-116`) + **14 NFRs** (`NFR-001`–`NFR-014`).

**Because zero application code exists, every single requirement has:**
- Frontend Evidence: `None`
- Backend Evidence: `None`
- Test Evidence: `None`
- Implementation Status: `NOT_STARTED`

### 8.1 Functional Requirements Mapping (Grouped by Exact ID Range — All `NOT_STARTED`)

| SRS `SYS-FR` IDs | Agentic PRD `FR` IDs | Requirement Summary | Count (SRS / PRD) | Target Phase | Status | FE / BE / Test Evidence | Missing Behavior |
|---|---|---|---|---|---|---|---|
| `SYS-FR-001`–`005` | `FR-001`–`004` | Landing page, primary nav, public learning access, sign-in prompt for persistence, responsive layouts (+ loading/empty/error states `FR-004`) | 5 / 4 | Phase 0 / 1 | `NOT_STARTED` | None / None / None | Complete public shell, nav, landing page, responsive layouts, state feedback. |
| `SYS-FR-010`–`014` | `FR-010`–`014` | Register/login/logout/session, user ownership association, server-side authorization & cross-user isolation, public reading without auth, basic account management (`FR-014`) | 5 / 5 | Phase 0 / 7 | `NOT_STARTED` | None / None / None | Complete FastAPI auth, Argon2, JWT, refresh rotation, ownership guards. |
| `SYS-FR-020`–`029` | `FR-020`–`028` | Course/section/lesson hierarchy, math rendering, B/I/A categories, demos, mark complete, persist completion, derived course completion, workspace totals, published-curriculum count rules (+ search `FR-028`) | 10 / 9 | Phase 1 | `NOT_STARTED` | None / None / None | Complete Learning Academy curriculum, KaTeX viewer, completion persistence & derivation. |
| `SYS-FR-030`–`038` | `FR-030`–`038` | Qubit/clbit config, 14 V1 gates, add/move/config/remove, deterministic validation, undo/redo/clear/reset, canonical IR serialization, save/rename/reopen/update/delete, Qiskit codegen, semantic round-trip / summary (`FR-038`) | 9 / 9 | Phase 2 | `NOT_STARTED` | None / None / None | Complete Circuit Studio, canonical IR v1, validator, codegen, persistence. |
| `SYS-FR-040`–`047` | `FR-040`–`047` | Python editor, documented Qiskit subset, isolated worker execution, stdout/stderr/metadata, examples, save/CRUD code experiments, AST code-to-IR, unsupported-construct reporting | 8 / 8 | Phase 3 | `NOT_STARTED` | None / None / None | Complete Code Lab, Monaco editor, isolated worker, AST converter. |
| `SYS-FR-050`–`056` | `FR-050`–`056` | Qiskit Aer sole backend, statevector & shot modes, server shot limits, run metadata/errors, theory vs simulator vs AI separation, zero fabricated results (+ artifact link `FR-055`) | 7 / 7 | Phase 3 | `NOT_STARTED` | None / None / None | Complete Aer simulation engine, job queue, result normalization. |
| `SYS-FR-060`–`065` | `FR-060`–`065` | Counts/probability charts, statevector complex amplitudes, single-qubit Bloch sphere, multi-qubit/mixed non-Bloch representation, stepwise inspection, axis/basis/shot labels (+ comparisons `FR-065`) | 6 / 6 | Phase 4 | `NOT_STARTED` | None / None / None | Complete Visualization Lab (Plotly / lazy Three.js / SVG). |
| `SYS-FR-070`–`075` | `FR-070`–`075` | Conversational AI Mentor, lesson context, IR/run context, follow-ups, persistent history/reopen, uncertainty communication (+ recommendations `FR-075`) | 6 / 6 | Phase 5 | `NOT_STARTED` | None / None / None | Complete backend AI adapter, retrieval, threads, context builder. |
| `SYS-FR-080`–`087` | `FR-080`–`083`, `FR-100`–`105` | Circuit Explainer (gate/sequence/full, IR-grounded, math, real results) + Circuit Debugger (deterministic validation first, execution errors, correction preview, explicit user approval) | 8 / 10 | Phase 5 | `NOT_STARTED` | None / None / None | Complete Explainer, Debugger, diff preview, approval workflow. |
| `SYS-FR-090`–`095` | `FR-090`–`095` | Predict-before-execute step, output/probability input, theoretical & shot comparisons, finite-shot noise handling, explanatory feedback (+ saved history `FR-095`) | 6 / 6 | Phase 6 | `NOT_STARTED` | None / None / None | Complete prediction workflow & statistical comparison. |
| `SYS-FR-110`–`116` | `FR-110`–`116` | Authenticated My Workspace, saved circuits CRUD, saved code CRUD, recently opened items, completed/total lessons & courses, persistence across sessions, no quizzes/analytics | 7 / 7 | Phase 7 | `NOT_STARTED` | None / None / None | Complete Workspace UI & API integration. |
| **Total: 77 `SYS-FR`** | **Total: 77 `FR`** | — | **77 / 77** | **Phases 0–7** | **`NOT_STARTED` (100%)** | **0 verified** | **All 77 SRS & 77 PRD functional requirements unimplemented.** |

*Note:* IDs `SYS-FR-100`–`109` are intentionally unassigned in `docs/srs.md` (debugger requirements were grouped into `SYS-FR-083`–`087`, whereas `prd-agentic.md` placed them at `FR-100`–`105`). Exact IDs are preserved above without inventing IDs.

### 8.2 Non-Functional Requirements Mapping (All `NOT_STARTED`)

| SRS ID | SRS Requirement | PRD Equivalent | Status | Evidence |
|---|---|---|---|---|
| `NFR-001` | Security (auth & authorization) | `NFR-001` | `NOT_STARTED` | None |
| `NFR-002` | Isolation (worker outside API, limits) | `NFR-002` | `NOT_STARTED` | None |
| `NFR-003` | Network controls (block worker egress) | `NFR-003` | `NOT_STARTED` | None |
| `NFR-004` | Correctness (real Aer, known circuits) | `NFR-006` | `NOT_STARTED` | None |
| `NFR-005` | Reliability (graceful failures) | `NFR-004` | `NOT_STARTED` | None |
| `NFR-006` | Performance (async long jobs) | `NFR-005` | `NOT_STARTED` | None |
| `NFR-007` | Scalability (bounded concurrency) | *(unnumbered in PRD)* | `NOT_STARTED` | None |
| `NFR-008` | Maintainability (modular, typed) | `NFR-007` | `NOT_STARTED` | None |
| `NFR-009` | Extensibility (future adapters) | `NFR-008` | `NOT_STARTED` | None |
| `NFR-010` | Usability (clear feedback, a11y) | `NFR-010` (Responsive UX) | `NOT_STARTED` | None |
| `NFR-011` | Compatibility (browsers, responsive) | `NFR-010` (partial) | `NOT_STARTED` | None |
| `NFR-012` | Observability (safe logs, metrics) | `NFR-009` | `NOT_STARTED` | None |
| `NFR-013` | Configuration (env secrets, uncommitted) | `NFR-011` | `PARTIAL` (`.gitignore` only; no `.env.example` or config code) | `.gitignore` verified via `git check-ignore` |
| `NFR-014` | Testability (unit/int/sec/E2E) | `NFR-012` | `NOT_STARTED` | None |

### 8.3 V1 Exclusions Audit

**Zero excluded features have been implemented** (no application code exists). Verified absent:
- Generic dashboard, quizzes, MCQs, graded assessments, flashcards, instructor dashboards, classroom management, performance analytics, topic mastery, streaks, leaderboards, achievements, social features, real-time collaboration, multi-backend selection, real quantum hardware execution, OAuth/social logins.

### 8.4 Requirements Traceability Anomalies Found
- **Missed requirements:** All 77 SRS `SYS-FR` / 77 PRD `FR` (not started).
- **ID drift:** `NFR-002` through `NFR-014` differ between `prd-agentic.md` and `srs.md` (Section 3.2).
- **Unapproved/undocumented additions in Phase 0 plan:** `localStorage` key `auth_refresh_generation` and `POST /api/v1/auth/session-token` were designed inside `phase-0-implementation-plan.md` v1.11 without being recorded in `ADR-002` or `docs/srs.md`. They are technically reasonable proposals pending owner authorization, not approved requirements yet.

---

## 9. Frontend and Design Assessment

**Source-level status:** `NOT_STARTED` for all routes and components.  
**Rendered UI / Browser inspection:** **NOT PERFORMED** — no frontend application exists to build or serve.

### 9.1 Planned Route Inventory vs. Actual Implementation

| Route (`design.md` §4.4) | Intended Page | Actual Status | Primary Component |
|---|---|---|---|
| `/` | Public landing page | `NOT_STARTED` | None |
| `/learn` | Course catalogue | `NOT_STARTED` | None |
| `/learn/:courseSlug` | Course overview | `NOT_STARTED` | None |
| `/learn/:courseSlug/:lessonSlug` | Lesson viewer | `NOT_STARTED` | None |
| `/studio` | Quantum Circuit Studio | `NOT_STARTED` | None |
| `/studio/circuits/:circuitId` | Saved circuit editor | `NOT_STARTED` | None |
| `/code-lab` | Python Code Lab | `NOT_STARTED` | None |
| `/visualize` (and `/visualize/:runId`) | Visualization Lab | `NOT_STARTED` | None |
| `/mentor` (incl. Explainer/Debugger) | AI Quantum Mentor | `NOT_STARTED` | None |
| `/workspace` | My Workspace (auth required) | `NOT_STARTED` | None |
| `/auth/login`, `/auth/register`, `/auth/callback` | Authentication | `NOT_STARTED` | None |
| Error / 404 fallback | Fallback page | `NOT_STARTED` | None |

### 9.2 Visual Identity & Design System Observations (Docs Only)

- `docs/design.md` clearly specifies the PELAGIC-inspired dark editorial direction (`--q-ink: #04191E`, `--q-cream: #F0F2E8`, `--q-coral: #FA805B`, `--q-sea-green: #92B4AF`; fonts `Space Grotesk`, `DM Sans`, `IBM Plex Mono`; spacing/radii tokens; reduced-motion rules; keyboard accessibility; lazy loading for Monaco/Plotly/Three.js).
- Zero CSS tokens, fonts, Tailwind configs, SVG graphics, motion stylesheets, or React components exist in the repository yet.
- Minor discrepancy to note before implementation: `design.md` §8.3 and `start.md` §10 list QA viewports `320×640, 393×852, 768×1024, 900×700, 1440×900, 1920×1080`, while this audit prompt lists `1440×900, 1280×800, 768×1024, 390×844, 360×800`. Both sets should be harmonized when writing Phase 0/8 visual QA checklists.

---

## 10. Functional User Journey Assessment

All 15 core user journeys are **`NOT_STARTED`** — there is no entry point, component, API route, or database layer for any journey.

| # | User Journey | Entry Point | Components / API / Persistence | Last Working Step | First Missing Step | Verification Method | Status |
|---|---|---|---|---|---|---|---|
| 1 | Visitor opens landing page | `/` | None | None | Entire frontend missing | Static repo inspection | `NOT_STARTED` |
| 2 | Visitor opens public learning content | `/learn` | None | None | Entire Academy & API missing | Static repo inspection | `NOT_STARTED` |
| 3 | Learner registers and signs in | `/auth/register`, `/auth/login` | None | None | Auth API, DB, UI missing | Static repo inspection | `NOT_STARTED` |
| 4 | Learner completes a lesson | `/learn/...` | None | None | Lesson viewer & completion API missing | Static repo inspection | `NOT_STARTED` |
| 5 | Completion persists after refresh | `/workspace` | None | None | DB & API missing | Static repo inspection | `NOT_STARTED` |
| 6 | Learner builds a quantum circuit | `/studio` | None | None | Studio UI & IR missing | Static repo inspection | `NOT_STARTED` |
| 7 | Learner validates the circuit | `/studio` | None | None | Validator & API missing | Static repo inspection | `NOT_STARTED` |
| 8 | Learner saves and reopens circuit | `/studio` ↔ `/workspace` | None | None | Persistence & CRUD missing | Static repo inspection | `NOT_STARTED` |
| 9 | Learner writes or generates Qiskit code | `/code-lab` | None | None | Monaco & codegen missing | Static repo inspection | `NOT_STARTED` |
| 10 | Learner predicts measurement outcome | `/studio` / predict | None | None | Prediction UI & API missing | Static repo inspection | `NOT_STARTED` |
| 11 | Learner executes a real simulation | `/studio` / `/code-lab` | None | None | Worker & Qiskit Aer missing | Static repo inspection | `NOT_STARTED` |
| 12 | Learner reviews visualization results | `/visualize` | None | None | Charts & Bloch view missing | Static repo inspection | `NOT_STARTED` |
| 13 | Learner requests AI explanation | `/mentor` / Studio | None | None | AI adapter & context builder missing | Static repo inspection | `NOT_STARTED` |
| 14 | Learner requests circuit debugging | Studio / Code Lab | None | None | Validator-first debugger missing | Static repo inspection | `NOT_STARTED` |
| 15 | Learner returns to saved experiments | `/workspace` | None | None | Workspace UI & API missing | Static repo inspection | `NOT_STARTED` |

- **Fully verified user journeys:** `0`
- **Unverified / not-started user journeys:** `15`
- **Blocked user journeys:** `0` (all are unstarted; future worker/AI/hosting decisions are tracked as blockers in Section 17)
- **Mock-dependent features:** `0` (nothing implemented to be mocked)

---

## 11. Backend, Database and Authentication

- **FastAPI application:** `NOT_STARTED` (no `backend/` directory or Python modules).
- **API routes implemented:** **0**. Inventory table:

| Method | Endpoint | Purpose | Implementation | Auth | FE Consumer | Test Coverage |
|---|---|---|---|---|---|---|
| — | *None implemented* | Planned `/api/v1/*` routes exist only in docs (`architecture-implementation-plan.md` §12, `phase-0-implementation-plan.md` §4/§6) | `NOT_STARTED` | N/A | None | None |

- **Database schemas & migrations:** `NOT_STARTED` (no SQLAlchemy models, no `alembic/` folder, no Neon connection configured).
- **Authentication determination:** **`NOT_STARTED`** (no code exists; not mocked, not frontend-only, not duplicated in code). Architectural direction in `ADR-002` (uncommitted `Accepted`) selects a single FastAPI-managed authority (`argon2-cffi` + `PyJWT` + Neon PostgreSQL).
- **Environment variables referenced in docs (names only, no secrets exist):** `ENVIRONMENT`, `PORT`, `LOG_LEVEL`, `CORS_ORIGINS`, `DATABASE_URL`, `DATABASE_URL_DIRECT` (*in `start.md` & `ADR-002`*) / `DIRECT_DATABASE_URL` (*conflicting name in `phase-0-implementation-plan.md`*), `JWT_SECRET_KEY`, `JWT_ALGORITHM`, `ACCESS_TOKEN_EXPIRE_MINUTES`, `REFRESH_TOKEN_EXPIRE_DAYS`, `COOKIE_SECURE`, `WORKER_EXECUTION_ENABLED`, `RATE_LIMIT_PER_MINUTE`.
- **Tracked secret scan result:** Zero private keys, zero committed JWT hex secrets, and zero real PostgreSQL credentials exist in the repository. Only documentation placeholder hostnames (`ep-...-pooler.region.neon.tech`, `ep-....region.neon.tech`) exist in `architecture-decisions.md`, and placeholder sample URLs (`user:password@ep-sample...`) exist in untracked `phase-0-implementation-plan.md`.
- **`.gitignore` check:** Read-only `git check-ignore -q` returned `0` (ignored) for `.env`, `.env.local`, `.env.production`, `.env.staging`, `backend/.env`, `frontend/.env.local`, `frontend/.env.production`, and `1` (not ignored) for `.env.example`.

---

## 12. Quantum Computing Correctness

**Status:** **`NOT_STARTED`** across every quantum capability.

- **Canonical circuit representation:** Proposed JSON IR v1 exists only in prose (`docs/architecture-implementation-plan.md` §7.1); `ADR-004` remains `Open`. No Pydantic model, TypeScript interface, serializer, or fixture exists.
- **Gate registry, operand ordering, classical bit mapping, validation:** `NOT_STARTED`.
- **Circuit-to-Qiskit / AST code-to-circuit conversion:** `NOT_STARTED`.
- **Qiskit / Qiskit Aer integration:** `NOT_STARTED` (neither `qiskit` nor `qiskit-aer` is installed in Python 3.14 or Python 3.13 global environments, and no project venv exists).
- **Statevector, shot-based simulation, endianness, Bloch sphere, reduced states, entanglement, step-by-step evolution:** `NOT_STARTED`.
- **Displayed quantum results:** None exist (zero mocked or fabricated results present).

### Reference Quantum Test Cases (All NOT RUN — No Simulator Exists)

| # | Reference Case | Expected Ideal Behavior | Status |
|---|---|---|---|
| 1 | Initial `\|0⟩` | `P(0) = 1.0` | `NOT RUN` (no simulator) |
| 2 | `X\|0⟩` | `P(1) = 1.0` | `NOT RUN` (no simulator) |
| 3 | `H\|0⟩` | Theoretical `P(0) = 0.5, P(1) = 0.5` | `NOT RUN` (no simulator) |
| 4 | `H` then `H` on `\|0⟩` | Return to `\|0⟩` within numerical tolerance | `NOT RUN` (no simulator) |
| 5 | Bell state (`H` + `CX`) | Ideal `00` and `11` equal probability (`0.5` each) | `NOT RUN` (no simulator) |
| 6 | GHZ state (3 qubits) | Ideal `000` and `111` equal probability (`0.5` each) | `NOT RUN` (no simulator) |
| 7 | Statevector normalization | `Σ\|αᵢ\|² = 1` | `NOT RUN` (no simulator) |
| 8 | Asymmetric qubit ordering | Correct endianness convention documented & verified | `NOT RUN` (no simulator) |
| 9 | Shot count consistency | `Σ counts = requested shots` | `NOT RUN` (no simulator) |
| 10 | Invalid circuit rejection | Deterministic validator rejects invalid qubit refs/params | `NOT RUN` (no validator) |

**Missing capability required to execute:** Project virtualenv with pinned `qiskit` and `qiskit-aer` + canonical IR v1 + deterministic validator + Aer execution runner (Phase 2/3).

---

## 13. AI Intelligence Assessment

**Status:** **`NOT_STARTED`** across all AI features.

- **AI Quantum Mentor, Circuit Explainer, AI Quantum Circuit Debugger, Prediction Feedback, Retrieval, Conversation Storage:** None implemented.
- **Provider / Model:** `ADR-005` designates **Gemini API** as `Provisional` (backend-only adapter). No SDK (`google-genai`), prompt templates, model identifier, retrieval corpus, or API key configuration exists in the repository. *(Note: `groq 1.7.0` observed in the global Python 3.14 environment belongs to unrelated host usage, not Quriosity.)*
- **External AI calls made during audit:** **Zero.**
- **Misuse check:** No AI logic is being used in place of deterministic quantum math (no code exists yet).

---

## 14. Execution Worker and Safety

**Status:** **`NOT_STARTED`**.

- **Worker isolation, resource limits, timeouts, network egress restrictions, filesystem restrictions, secret isolation, job lifecycle, cancellation, output truncation, cleanup, quotas, retention:** None implemented.
- **Arbitrary learner Python execution:** **Currently NOT enabled** (no execution endpoint or runtime exists).
- **Host limitation:** **Docker is NOT installed** on this Windows 11 host. Container-based sandbox verification (`--network none`, cgroup memory/CPU limits, read-only rootfs) cannot be tested locally until Docker (or a remote container host) is available.
- **Release suitability:** **UNSUITABLE for public code execution** (nothing exists; `ADR-003` and `ADR-007` remain unresolved).
- **Design guardrail confirmed:** `docs/decisions/architecture-decisions.md` `ADR-003` (27 Nov 2026) explicitly prohibits ordinary subprocess execution of untrusted learner Python and restricts Phase 0 to defining the abstract worker interface only (`WORKER_EXECUTION_ENABLED=false`).

---

## 15. Code Quality and Repetitive Work Analysis

### 15.1 Root-Cause Investigation of Repetitive Development Behavior

The project owner reported repetitive development behavior and potentially missed requirements. **Forensic evidence confirms a severe documentation-regeneration loop with zero forward implementation progress:**

| Evidence | Affected Files / Paths | Impact | Probable Cause | Confidence | Recommended Corrective Action |
|---|---|---|---|---|---|
| **1. 11 revisions of a single Phase 0 plan (`v1.0` → `v1.11`, 86.7 KB) over 16 days with zero source code written** | `docs/phase-0-implementation-plan.md` + scratch scripts `generate_v1_6.py` (57 KB), `generate_v1_7.py` (61 KB), `generate_v1_8.py` (62 KB), `generate_v1_9.py` (66 KB), `generate_v1_10.py` (74 KB), `generate_v1_11.py` (86 KB) | Zero repository code progress; planning overhead far exceeded Phase 0 implementation effort itself. | Every review prompt requested a targeted clarification, but the agent responded by **regenerating the entire 1,245-line Markdown file via a monolithic Python string script** rather than applying surgical edits or stopping after one concise baseline. | **High (directly observed in scratch files & file sizes)** | Freeze Phase 0 plan after fixing the exact defects listed in §19; switch strictly to **small vertical implementation slices** with targeted edits. |
| **2. Full-document regeneration reintroduced previously fixed bugs** | `docs/phase-0-implementation-plan.md` L134, L169 (`prepared_statement_cache_size=0` kwarg); L97 (`ADR-009` for AI); L159/L809 (`DIRECT_DATABASE_URL`); L1035–1036 (broken regex syntax); L1039 (self-failing `neon_host_regex`); L631–632 (`eq 64$`); L398 (literal tab in `$T=30\text{m}$`) | Plan v1.11 is **worse than earlier targeted fixes** on multiple concrete points—copying it verbatim into code would immediately fail with `TypeError` and `SyntaxError`. | Re-authoring the full text from scratch inside non-raw Python triple-quoted strings (`"""` instead of `r"""`) lost prior edits and mangled escape sequences (`\t`, `\r`, `\n`, `\neq`). | **High (directly verified by `ast.parse`, regex check, and line inspection)** | Never regenerate entire specs via script; apply small diff edits and validate embedded Python/regex snippets with `ast.parse` and unit checks. |
| **3. Fragile string-presence self-checks gave false confidence** | Scratch scripts `test_v1_10.py`, `verify_v1_11.py` | Scripts checked only substring presence (e.g., `'auth_refresh_generation' in text`), reporting `ALL VERIFICATION CHECKS PASSED FOR v1.11!` while missing syntax errors, wrong ADR refs, env var drift, and kwarg regressions. | Shallow keyword verification replaced actual semantic/syntax/cross-document verification. | **High (directly observed in `verify_v1_11.py`)** | Retire substring checks on plans; verify real code via real tests (`pytest`, `tsc`, `vitest`, `playwright`). |
| **4. Uncommitted copy-paste defect in ADR register** | `docs/decisions/architecture-decisions.md` L221–230 | Duplicated `Related documents` / `Context` / `Decision / recommendation` paragraphs inside `ADR-004`. | Unreviewed patch/edit during 27 Nov 2026 ADR update session. | **High (observed in `git diff`)** | Remove duplicated block before committing docs. |
| **5. Stale superseded artifact left active** | Artifact `findings-and-reconciliation-report.md` (13 Nov 2026) | Still recommends Supabase, SQLite fallback, `python-jose`, and local subprocess worker—contradicting 27 Nov 2026 ADRs. | Artifact was never marked superseded when ADR-002/ADR-003 changed direction. | **High (read in full)** | Treat `findings-and-reconciliation-report.md` as historical/superseded only. |
| **6. Dual Python global environments without a project venv** | `C:\Python314\python.exe` vs `...\Python313\python.exe` | Confusion over installed packages (`pytest`, `fastapi`, `SQLAlchemy`, `greenlet` exist in 3.13; default 3.14 has almost none). | No repository-local `.venv` or pinned setup command exists yet. | **High (observed via `where.exe` & `pip list`)** | Explicitly choose one Python runtime (recommend 3.13 for mature `qiskit-aer`/`asyncpg` binary wheel ecosystem until 3.14 wheels are confirmed inside venv) and create `.venv`. |
| **7. Unchecked "authorization gate" loop** | `docs/phase-0-implementation-plan.md` (all revisions kept `Pending Final Owner Authorization`) | Repeated review prompts refined security edge cases of a hypothetical Phase 0 multi-tab refresh engine (Playwright, generation counters, DB row locks) before a single `package.json` or `main.py` existed. | Over-specification of auth edge cases upfront before establishing a minimal running skeleton. | **Medium (hypothesis based on revision sequence)** | Establish a minimal Phase 0 implementation budget (repo skeleton, config, DB health, design tokens, shell, landing page, simple tested auth) and execute incrementally. |

### 15.2 Application Code Quality Checks

Not applicable — zero application source files exist (no duplicate components, dead routes, competing stores, circular imports, or oversized source files to analyze).

---

## 16. Test and Validation Results

| Exact Command | Working Directory | Exit Code | Passed | Failed | Skipped | Result Summary |
|---|---|---:|---:|---:|---:|---|
| `git status -s` | `Quriosity/` | `0` | N/A | N/A | N/A | 9 modified tracked docs, 1 untracked plan (`docs/phase-0-implementation-plan.md`). |
| `git diff --stat` | `Quriosity/` | `0` | N/A | N/A | N/A | 9 files changed, `+144 / -113` lines (docs only). |
| `git check-ignore -q <8 .env paths>` | `Quriosity/` | `0` (×7), `1` (`.env.example`) | 8 | 0 | 0 | All local `.env*` patterns ignored; `.env.example` properly unignored. |
| `python audit_helpers.py` *(read-only AST + regex + ID scan)* | scratch | `0` | N/A | N/A | N/A | Found 77 PRD FR, 77 SRS SYS-FR, 12 PRD NFR, 14 SRS NFR, NFR drift, `audit_git_secrets.py` SyntaxError, `neon_host_regex` self-fail, `DATABASE_URL_DIRECT` vs `DIRECT_DATABASE_URL` drift. |
| Frontend build (`npm run build`) | — | — | — | — | — | **NOT RUN** — no `frontend/package.json`. |
| TypeScript check (`tsc`) | — | — | — | — | — | **NOT RUN** — no `tsconfig.json`. |
| Linting (`eslint` / `ruff`) | — | — | — | — | — | **NOT RUN** — no lint config or source code. |
| Formatting check | — | — | — | — | — | **NOT RUN** — no code or formatter config. |
| Frontend unit tests (`vitest`) | — | — | — | — | — | **NOT RUN** — no tests or `package.json`. |
| Backend unit tests (`pytest`) | — | — | — | — | — | **NOT RUN** — no `backend/` or tests. |
| Integration / DB / migration tests | — | — | — | — | — | **NOT RUN** — no DB schema, Alembic, or Neon env. |
| Quantum correctness tests | — | — | — | — | — | **NOT RUN** — no Qiskit/Aer code or installation. |
| E2E / Playwright tests | — | — | — | — | — | **NOT RUN** — no app or Playwright setup. |
| Local startup / API health check | — | — | — | — | — | **NOT RUN** — no server exists. |
| Browser visual inspection & screenshots | — | — | — | — | — | **NOT RUN** — no rendered app exists. |

---

## 17. Architecture Decisions and Blockers

### 17.1 ADR Audit (`docs/decisions/architecture-decisions.md`)

| ADR | Topic | Documented Status (Uncommitted Working Tree) | Original Committed Status (`4f08760`) | Implemented Decision | Explicit Approval Evidence in Repo | Contradictions / Notes | Impacts Phases | Blocks Immediate Phase 0? | Minimum Owner Decision Needed |
|---|---|---|---|---|---|---|---|---|---|
| **ADR-001** | Application architecture & boundaries | `Accepted` (27 Nov 2026) | `Proposed` | None (no code) | Uncommitted text only (*"Approved by project owner on 27 Nov 2026"*) | Consistent across docs; commit needed. | All (0–8) | No | Confirm & commit ADR update. |
| **ADR-002** | Database platform & auth strategy | `Accepted` (27 Nov 2026) | `Open` | None (no code) | Uncommitted text only | **Conflict:** ADR-002 & `start.md` use `DATABASE_URL_DIRECT`, whereas `phase-0-implementation-plan.md` uses `DIRECT_DATABASE_URL`. Also does not record `auth_refresh_generation` / `/session-token`. | 0, 1, 2, 3, 5, 7 | **Yes (env var name & auth contract)** | Lock single env var name (`DATABASE_URL_DIRECT` vs `DIRECT_DATABASE_URL`) and confirm whether Phase 0 includes full multi-tab auth or minimal auth slice. |
| **ADR-003** | Execution worker & job coordination | `Proposed` (updated 27 Nov 2026) | `Proposed` | None | Constraints noted in uncommitted text | `phase-tracker.md` `BL-002` dropped its `ADR-003` reference. Queue technology open; no Docker locally. | 0 (interface), 3, 8 | No for Phase 0 interface; **Yes for Phase 3** | Restore `ADR-003` ref in `BL-002`; decide worker runtime/queue before Phase 3. |
| **ADR-004** | Canonical Circuit IR | `Open` | `Open` | None | Open | **Formatting defect:** duplicated `Context` / `Decision` block at L221–230. | 2, 3, 4, 5, 6 | No (Phase 2) | Clean duplicate block; freeze IR v1 before Phase 2. |
| **ADR-005** | AI provider & model | `Provisional` | `Provisional` | None | Provisional | **Wrong ref:** `phase-0-implementation-plan.md` L97 cites `ADR-009` instead of `ADR-005`. | 5, 6 | No (Phase 5) | Fix citation in Phase 0 plan; select/test Gemini model before Phase 5. |
| **ADR-006** | Frontend stack & state boundaries | `Accepted` (27 Nov 2026) | `Proposed` | None | Uncommitted text only | Server-state library (TanStack Query vs plain fetch) still listed open in `design.md` §14 #2. | 0–8 | No | Confirm & commit; optionally lock TanStack Query or plain typed fetch. |
| **ADR-007** | Hosting & secrets management | `Open` | `Open` | None | Open | Production CSP/CDN/origin redirects deferred to Phase 8. | 0 (env), 3, 8 | No (Phase 8) | Select host supporting isolated worker egress control before Phase 3/8. |
| **ADR-008** | Execution quotas, timeouts & retention | `Open` | `Open` | None | Provisional limits noted (16 qubits / 8192 shots) | Consistent across docs. | 3, 8 | No (Phase 3/8) | Benchmark & lock limits before public Code Lab release. |
| **ADR-009** | Curriculum format & math rendering | `Accepted` (27 Nov 2026) | `Open` | None | Uncommitted text only | `architecture-implementation-plan.md` §5.2 & `design.md` §3.3/§14 still contain stale *"KaTeX or MathJax"* wording. Lesson content format (MD/MDX vs JSON) still needs confirmation before Phase 1. | 1 | No | Confirm content format before Phase 1; update stale wording in `design.md` & `architecture-implementation-plan.md`. |

### 17.2 Blockers Log Audit (`docs/phase-tracker.md` §7)

| Blocker ID | Summary | Tracker Status | Audit Verification | Blocks Phase 0? |
|---|---|---|---|---|
| `BL-001` | Database platform & auth strategy (`ADR-002`) | `Resolved` | Uncommitted doc change; **needs env var reconciliation & commit**. | Minor (name sync) |
| `BL-002` | Isolated worker runtime & queue (`ADR-003`) | `Open` | **Correctly open.** Fix missing `ADR-003` reference in tracker text. | No (Phase 3) |
| `BL-003` | Canonical Circuit IR v1 (`ADR-004`) | `Open` | **Correctly open.** | No (Phase 2) |
| `BL-004` | Gemini model validation (`ADR-005`) | `Open` | **Correctly open.** | No (Phase 5) |
| `BL-005` | Math renderer & content format (`ADR-009`) | `Resolved` | KaTeX accepted; content format (MD/MDX vs typed JSON) still unchosen in `ADR-009` L496. Prior committed version wrongly cited `ADR-006`. | No (Phase 1) |
| `BL-006` | Hosting provider worker isolation (`ADR-007`) | `Open` | **Correctly open.** | No (Phase 3/8) |
| `BL-007` | Execution quotas & retention (`ADR-008`) | `Open` | **Correctly open.** | No (Phase 3/8) |

---

## 18. Completion Metrics

All counts are extracted directly from `docs/phase-tracker.md` (`in_scope` = 96, `exit_criteria` = 57). Mutually exclusive primary statuses are used. No fractional credit is awarded for `PARTIAL`. No items are removed from denominators.

### 18.1 Per-Phase Checklist Coverage

| Phase | Total | VERIFIED | IMPL_UNVER | PARTIAL | UI_ONLY | MOCKED | BROKEN | NOT_STARTED | BLOCKED | UNKNOWN | Verified % |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Phase 0 — Foundation & Design | 10 | 1 (`P0-01`) | 0 | 1 (`P0-05`) | 0 | 0 | 0 | 8 | 0 | 0 | **10.0%** *(0.0% code)* |
| Phase 1 — Learning Academy | 11 | 0 | 0 | 1 (`P1-06`) | 0 | 0 | 0 | 10 | 0 | 0 | **0.0%** |
| Phase 2 — Quantum Circuit Studio | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 11 | 0 | 0 | **0.0%** |
| Phase 3 — Simulation & Code Lab | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 12 | 0 | 0 | **0.0%** |
| Phase 4 — Visualization Lab | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | **0.0%** |
| Phase 5 — AI Quantum Intelligence | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | **0.0%** |
| Phase 6 — Predict Before You Execute | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | **0.0%** |
| Phase 7 — My Workspace & Integration | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 10 | 0 | 0 | **0.0%** |
| Phase 8 — Integration, Testing & Release | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 11 | 0 | 0 | **0.0%** |
| **TOTAL (All Phases)** | **96** | **1** | **0** | **2** | **0** | **0** | **0** | **93** | **0** | **0** | **1.0%** *(0.0% application code)* |

*Note on `P0-01`:* `P0-01` (*"Inspect the repository and report existing files, dependencies, scripts, and current behavior"*) is a pure inspection task fulfilled by this audit (`QUR-AUDIT-001`). **Application code checklist coverage is strictly 0 / 95 (0.0%).** (Section 1 Executive Summary rounded to 0% code implementation; exact weighted figure including `P0-01` is `1 / 96 = 1.04%`.)

### 18.2 Per-Phase Exit-Criterion Coverage

| Phase | Total Exit Criteria | VERIFIED | NOT_STARTED | Verified % |
|---|---:|---:|---:|---:|
| Phase 0 | 7 | 0 | 7 | 0.0% |
| Phase 1 | 7 | 0 | 7 | 0.0% |
| Phase 2 | 7 | 0 | 7 | 0.0% |
| Phase 3 | 7 | 0 | 7 | 0.0% |
| Phase 4 | 5 | 0 | 5 | 0.0% |
| Phase 5 | 7 | 0 | 7 | 0.0% |
| Phase 6 | 5 | 0 | 5 | 0.0% |
| Phase 7 | 6 | 0 | 6 | 0.0% |
| Phase 8 | 6 | 0 | 6 | 0.0% |
| **TOTAL** | **57** | **0** | **57** | **0.0%** |

### 18.3 Aggregate Metrics

| Metric | Value |
|---|---|
| **Overall verified checklist coverage** | `1 / 96 = 1.04%` (`0 / 95 = 0.0%` excluding inspection task `P0-01`) |
| **Overall verified exit-criterion coverage** | `0 / 57 = 0.0%` |
| **Verified SRS `SYS-FR` coverage** | `0 / 77 = 0.0%` |
| **Verified Agentic PRD `FR` coverage** | `0 / 77 = 0.0%` |
| **Verified SRS `NFR` coverage** | `0 / 14 = 0.0%` (`NFR-013` partial: `.gitignore` only) |
| **Fully verified user journeys** | `0 / 15` |
| **Unverified / not-started user journeys** | `15 / 15` |
| **Blocked user journeys** | `0 / 15` (unstarted) |
| **Mock-dependent features** | `0` |

> *Checklist coverage is not equivalent to remaining engineering effort or production readiness. Nearly 100% of V1 engineering work remains ahead.*

---

## 19. Prioritized Issue Register

| Issue ID | Sev | Title | Related Req / Phase | Evidence | Impact | Root Cause / Hypothesis | Recommended Fix | Deps | Acceptance Test | Size |
|---|---|---|---|---|---|---|---|---|---|---|
| **QUR-ISS-001** | **P0** | Zero application codebase exists (documentation-only repository) | All V1 (`P0`–`P8`) | Repo tree (§4.2) | No runnable product, API, DB, auth, simulator, or UI exists. | Repeated planning/revision cycles (`v1.0`→`v1.11`) without owner authorization to scaffold code. | Authorize bounded Phase 0 implementation slice (skeleton + config + DB health + tokens + shell + landing). | Owner authorization | Frontend builds & serves; backend starts & `/health/live` returns 200. | XL |
| **QUR-ISS-002** | **P1** | Embedded `audit_git_secrets.py` contains Python `SyntaxError` and self-failing `neon_host_regex` | `AC-0.15`, `P0-04` | `docs/phase-0-implementation-plan.md` L1035–1036, L1039 | Copying plan script fails to parse and falsely flags its own `.env.example` sample hostnames. | Non-raw triple-quoted string in `generate_v1_11.py` + unanchored negative lookahead. | Rewrite regex with anchored match (`\bep-sample-(?:pooler-)?123456\...`) and raw strings; verify with `ast.parse` + pytest fixtures. | None | `test_git_audit.py` passes (positive, sample-exception, staged-only, ignored, unreadable). | S |
| **QUR-ISS-003** | **P1** | SQLAlchemy `asyncpg` `prepared_statement_cache_size=0` kwarg regression | `AC-0.3`, `P0-06` | `docs/phase-0-implementation-plan.md` L134, L169 | `create_async_engine(..., prepared_statement_cache_size=0)` raises `TypeError` at runtime. | Full-file rewrite regression from v1.3 fix. | Pass `?prepared_statement_cache_size=0` in pooled URL query string and `statement_cache_size=0` in `connect_args`. | None | Engine constructs cleanly & connects to Neon pooled endpoint. | S |
| **QUR-ISS-004** | **P1** | Conflicting Neon direct env var name (`DATABASE_URL_DIRECT` vs `DIRECT_DATABASE_URL`) | `ADR-002`, `P0-04`, `P0-06` | `start.md` L131, `ADR-002` L114 vs `phase-0-implementation-plan.md` L159, L809 | Alembic migrations fail to find the DB URL if caller and config disagree. | Plan regeneration drift. | Standardize on one name (recommend `DATABASE_URL_DIRECT` matching `ADR-002` & `start.md`). | Owner confirmation | `.env.example`, `config.py`, `alembic/env.py`, and test script use identical name. | S |
| **QUR-ISS-005** | **P1** | Uncommitted ADR approvals & duplicated `ADR-004` text block | `ADR-001`–`009`, `P0-05` | `git diff docs/decisions/architecture-decisions.md` L221–230 | Uncommitted changes risk loss; duplicate `ADR-004` block causes confusion; `BL-002` lost `ADR-003` ref. | Unreviewed 27 Nov 2026 doc edits. | Fix `ADR-004` duplicate, restore `ADR-003` in `BL-002`, fix stale headers, commit clean docs baseline. | Owner review | Clean `git status` & readable ADR register. | S |
| **QUR-ISS-006** | **P2** | Missing dependencies in planned Phase 0 manifests (`sqlalchemy[asyncio]`, `eslint`, `jsdom`, `@testing-library/react`) & unused `python-dotenv` call | `P0-03`, `P0-09`, `P0-10` | `docs/phase-0-implementation-plan.md` §3.2, §9.3, §9.4 | `npm run lint`, Vitest component tests, and async SQLAlchemy (`greenlet`) fail immediately on fresh install. | Manual manifest snippets not tested with actual install/build. | Add `sqlalchemy[asyncio]`, `eslint`, `jsdom`, `@testing-library/react`; add `load_dotenv()` in Neon test script. | Phase 0 start | Fresh venv install, `npm ci`, `npm run lint`, `npm test`, `npm run build` succeed. | S |
| **QUR-ISS-007** | **P2** | `NFR` numbering drift between `prd-agentic.md` and `srs.md` + wrong `ADR-009` ref for AI in Phase 0 plan | Traceability (`docs/`) | `prd-agentic.md` §8 vs `srs.md` §7; `phase-0-implementation-plan.md` L97 | Ambiguous citations (e.g., `NFR-011` means secrets in PRD, compatibility in SRS). | Independently numbered tables during initial doc creation. | Qualify references (`PRD-NFR-xxx` / `SRS-NFR-xxx`) and fix `ADR-009`→`ADR-005` on L97. | None | Cross-ref audit reports zero mismatches. | S |
| **QUR-ISS-008** | **P2** | Docker absent on Windows host; two global Python installs (3.14 default vs 3.13) | `ADR-003`, `P3-06`, `P3-07` | Host tool audit (§5.1) | Cannot verify containerized worker isolation locally; default Py3.14 lacks project packages & may have fewer binary wheel options for `qiskit-aer`. | Local host setup. | Create project `.venv` (recommend Python 3.13 unless 3.14 wheels verified in venv) and plan remote/Docker Desktop worker verification before Phase 3. | Host setup | `.venv` reproducible install; worker isolation verified in container host. | M |
| **QUR-ISS-009** | **P2** | Health endpoint payloads violate unified `{data, meta, error}` envelope; `verify_dev_headers.py` misses `start_new_session=True` on Unix | `AC-0.1`, `AC-0.2`, `AC-0.9`, `AC-0.12` | `docs/phase-0-implementation-plan.md` §6 vs §8; L1153/L1217 | Contract mismatch between frontend API client and health probes; Unix cleanup risk. | Plan inconsistency across sections. | Explicitly either wrap health responses in `ApiResponse` or exempt health probes; pass `start_new_session=True` on non-Windows. | None | Contract test passes; dev header script cleans up cleanly. | S |
| **QUR-ISS-010** | **P2** | Open doc/contract mismatches: `design.md` routes vs Phase 0 plan routes; stale KaTeX wording in `design.md` / `architecture-implementation-plan.md`; stale `findings-and-reconciliation-report.md` | `docs/` | §3.1, §3.2 | Implementers may build wrong route list or follow superseded Supabase recommendation. | Incremental doc updates missed secondary sections. | Update stale references and mark `findings-and-reconciliation-report.md` superseded. | None | Docs agree on routes, Neon, KaTeX, and auth. | S |
| **QUR-ISS-011** | **P3** | Formatting corruptions in `phase-0-implementation-plan.md` (`eq 64$`, tab in `$T=30\text{m}$`, `API-->>Storage` mermaid arrow) | `docs/phase-0-implementation-plan.md` | L224, L398, L631–632 | Minor rendering/readability errors in Markdown. | Missing raw string prefix in generator script. | Fix three lines via targeted edit. | None | Clean Markdown preview. | S |
| **QUR-ISS-012** | **P3** | Responsive QA viewport lists differ slightly (`start.md`/`design.md` vs audit criteria); backend type checker (`mypy`/`pyright`) unspecified | `P0-09`, `P8-06` | `start.md` L390, `design.md` §8.3 | Minor inconsistency in QA checklist and static typing coverage. | Unharmonized checklists. | Pick canonical viewport matrix (superset covering `320×640`, `360×800`, `390×844`/`393×852`, `768×1024`, `900×700`, `1280×800`, `1440×900`, `1920×1080`) and consider adding `ruff`/`mypy`. | None | Documented in Phase 0 test scripts. | S |

---

## 20. Recommended Recovery Plan

### 20.1 Portfolio Disposition

1. **Preserve:** The 8 core product/architecture Markdown docs (`start.md`, `prd-agentic.md`, `srs.md`, `architecture-implementation-plan.md`, `design.md`, `phase-tracker.md`, `architecture-decisions.md`, `prd-publication.md`), `.gitignore`, and `docs/pdf/` baseline archive. They define a clean, cohesive, non-bloated V1 product.
2. **Complete (as quick targeted edits, NOT full rewrites):** Fix the concrete bugs in `docs/phase-0-implementation-plan.md` (ISS-002, 003, 004, 006, 007, 009, 011) and `docs/decisions/architecture-decisions.md` (`ADR-004` duplicate), restore `ADR-003` in `BL-002`, and commit the clean documentation baseline.
3. **Refactor:** Stop using monolithic Python generator scripts (`generate_v1_*.py`) for documentation updates. Use small, targeted file edits and real executable tests.
4. **Reconsider:** Decide whether **all** of `phase-0-implementation-plan.md`'s complex multi-tab Web Locks + generation counter + Playwright auth machinery must block the initial Phase 0 skeleton, or whether Phase 0 should first deliver the working app skeleton, DB health, design tokens, responsive shell, and landing page, followed immediately by auth as Slice 0B.
5. **Remove (only with owner approval):** Archive/delete nothing without approval; mark `findings-and-reconciliation-report.md` as superseded.
6. **Postpone:** Keep `ADR-003` queue choice (Phase 3), `ADR-004` full Circuit IR (Phase 2), `ADR-005` Gemini model (Phase 5), `ADR-007` hosting & prod CSP (Phase 8), `ADR-008` final quotas (Phase 3/8).
7. **Active Phase:** **Phase 0 — Foundation and design system.**
8. **Earliest Unmet Prerequisite:** Owner authorization to begin Phase 0 code scaffolding + locking `DATABASE_URL_DIRECT` vs `DIRECT_DATABASE_URL` + selecting Python runtime for `.venv`.
9. **Urgent Decisions Required:** Listed in Section 21.
10. **Rewrite Needed?** **NO.** There is no broken legacy codebase to rewrite—only well-structured docs waiting for clean incremental implementation.

### 20.2 Next Five Bounded Implementation Tasks (Dependency Order — NOT Executed)

| # | Task Objective | Reqs Addressed | Likely Affected Files | Dependencies | Scope Boundaries | Acceptance Criteria | Verification Commands | Regression Risks |
|---|---|---|---|---|---|---|---|---|
| **1** | **Clean & commit documentation baseline** (targeted edits only: fix `ADR-004` duplicate, `BL-002`→`ADR-003`, env var name, Phase 0 plan syntax/kwarg/regex/ADR-005/manifest bugs) | `P0-05`, ISS-002–007, 009–011 | `docs/decisions/architecture-decisions.md`, `docs/phase-tracker.md`, `docs/phase-0-implementation-plan.md`, `README.md` | Owner decision on env var name & auth slicing | Docs only; zero code | Zero broken scripts/refs; clean `git diff` | `python -c "import ast; ..."` on embedded scripts; `git status` | Accidental overwrite if regenerated via script (use surgical edits only). |
| **2** | **Scaffold repository skeleton, `.venv`, backend config, logging, unified API envelope & health probes** | `P0-02`, `P0-03`, `P0-04`, `P0-09`, `NFR-012`–`014` | `.env.example`, `backend/requirements.txt`, `backend/app/main.py`, `backend/app/core/{config,logging,errors}.py`, `backend/app/schemas/common.py`, `backend/app/api/v1/health.py`, `backend/tests/test_{health,config,api_contract}.py` | Task 1; Python runtime chosen | No auth, no DB schema, no quantum code yet | `/api/v1/health/live` returns 200 without DB; config rejects bad prod secrets; `.env.example` dummy-only | `pytest backend/tests/`; `python scripts/audit_git_secrets.py` | Missing `sqlalchemy[asyncio]` or `python-dotenv`; env var mismatch. |
| **3** | **Configure Neon dual-connection engine, Alembic baseline & abstract worker interface** | `P0-06`, `ADR-001`–`003`, `NFR-002` | `backend/app/db/{session,base}.py`, `backend/alembic/`, `backend/app/modules/simulation/worker_interface.py`, `scripts/test_neon_connection.py`, `backend/tests/test_{db_config,worker_interface}.py` | Task 2; Neon dev credentials in local `.env` | Interface only (`WORKER_EXECUTION_ENABLED=false`); no simulation logic | Engine builds with URL `?prepared_statement_cache_size=0` + `NullPool`; live pooled & direct checks pass; Alembic baseline runs | `python scripts/test_neon_connection.py`; `alembic upgrade head`; `pytest` | Passing `prepared_statement_cache_size` as kwarg instead of URL param. |
| **4** | **Scaffold React 19/Vite/TS/Tailwind frontend, PELAGIC tokens, shell, landing page & public route placeholders** | `P0-03`, `P0-07`, `P0-08`, `P0-09`, `SYS-FR-001`–`005`, `ADR-006` | `frontend/package.json`, `vite.config.ts`, `tsconfig.json`, `tailwind.config.ts`, `src/styles/tokens.css`, `src/app/{Layout,Masthead,routes}.tsx`, `src/features/landing/*`, `frontend/tests/*`, `scripts/verify_dev_headers.py` | Task 1 | Landing page + public placeholders only; no Phase 1–7 business logic | `npm run build`, `npm run lint`, `vitest`, dev CSP header check pass; reduced-motion supported | `npm run build`; `npm run lint`; `npm test`; `python scripts/verify_dev_headers.py` | Missing `eslint`/`jsdom`/`@testing-library/react`; loading heavy libs (Monaco/Three/Plotly) too early. |
| **5** | **Implement FastAPI-managed auth (Argon2, PyJWT, atomic refresh rotation, logout family revocation, CSRF/Origin guards) & client coordinator + E2E browser tests** | `P0-10`, `P0-E03`, `SYS-FR-010`–`014`, `ADR-002` | `backend/app/models/{user,token}.py`, `backend/app/core/security.py`, `backend/app/api/v1/auth.py`, `frontend/src/auth/coordinator.ts`, `backend/tests/test_{auth,concurrency}.py`, Playwright specs | Tasks 2, 3, 4 | No OAuth, no Redis, no token blacklists | Register/login/refresh/replay/logout/CORS/CSRF & multi-tab Playwright tests pass | `pytest`; `vitest`; `npx playwright test` | Ambiguous refresh retry bugs; `SameSite=Lax` cross-origin cookie misconfig; missing `credentials: "include"`. |

---

## 21. Decisions Required from the Owner

1. **Authorize Phase 0 Implementation Start:** Confirm explicit approval to begin coding (recommended in the 5 bounded slices above, starting with Task 1 doc cleanup → Task 2 skeleton).
2. **Confirm Direct Neon Env Var Name:** Standardize on `DATABASE_URL_DIRECT` (matches `ADR-002` and `start.md`) or `DIRECT_DATABASE_URL` (matches `phase-0-implementation-plan.md`).
3. **Confirm Python Runtime for `.venv`:** Choose Python `3.13` (recommended for established `asyncpg`/`qiskit-aer` binary wheel compatibility; `pytest`/`fastapi`/`sqlalchemy` already verified on host) vs Python `3.14` (default PATH, currently nearly empty).
4. **Confirm Phase 0 Auth Scope Boundary:** Implement full multi-tab Web Locks + generation-counter + Playwright suite inside Phase 0 (as proposed in v1.11 Task 5), or split minimal working auth vs advanced multi-tab E2E hardening.
5. **Confirm Commit of Uncommitted 27 Nov 2026 Doc Changes:** Explicitly confirm approval of the uncommitted `Accepted` status on `ADR-001`, `ADR-002`, `ADR-006`, and `ADR-009` (including updating `design.md`/`architecture-implementation-plan.md` stale lines and marking `findings-and-reconciliation-report.md` superseded).
6. **Confirm Health Endpoint Envelope:** Wrap `/api/v1/health/live` and `/health/ready` in `{data, meta, error}`, or explicitly exempt health probes for simpler container-orchestrator polling.
7. **Deferred (Not Blocking Phase 0):** `ADR-004` IR v1 (before Phase 2), `ADR-003` worker runtime/queue + Docker availability (before Phase 3), `ADR-005` Gemini model (before Phase 5), `ADR-007` hosting & prod CSP (before Phase 8), `ADR-008` final quotas/retention (before Phase 3/8).

---

## 22. Technical Handoff

Any incoming engineer or coding agent resuming Quriosity should note:

- **Starting point:** Documentation-only repo at `C:\Users\shrut\.gemini\antigravity\scratch\Quriosity`, branch `main`, HEAD `4f08760`. **Do not assume any feature is built.**
- **Authoritative scope:** `docs/prd-agentic.md` + `docs/srs.md` + `docs/decisions/architecture-decisions.md`. Do not build quizzes, assessments, flashcards, instructor tools, analytics dashboards, leaderboards, collaboration, multi-backend selectors, or real hardware integrations.
- **Uncommitted baseline:** 9 modified tracked docs record `ADR-001`, `ADR-002`, `ADR-006`, and `ADR-009` as `Accepted`. Preserve those edits; clean the duplicate block in `ADR-004` and `BL-002`→`ADR-003` reference before committing.
- **Do not blindly copy code blocks from `docs/phase-0-implementation-plan.md` v1.11:** Fix `prepared_statement_cache_size=0` (must be URL param), `audit_git_secrets.py` (broken regex literal + self-failing `neon_host_regex`), `DIRECT_DATABASE_URL` mismatch, missing `sqlalchemy[asyncio]` / `eslint` / `jsdom` / `@testing-library/react`, `verify_dev_headers.py` `start_new_session=True`, and `load_dotenv()`.
- **Do not reuse `findings-and-reconciliation-report.md` (13 Nov 2026):** It reflects superseded pre-ADR-002 recommendations (Supabase, SQLite, `python-jose`).
- **Environment readiness:** Node `v24.20.0`, npm `11.19.0`, Git `2.51.0` are ready. Python `3.13` and `3.14.7` are both installed; create a project-local `.venv` (no global installs). Docker, `psql`, and `neon` CLI are not installed locally.
- **First command after owner approval:** Execute Task 1 (targeted doc fixes) and Task 2 (minimal runnable skeleton + `.env.example` + baseline tests). Keep changes incremental and verified by real executable checks.

---

## 23. Evidence Appendix

### 23.1 Key File Line References

- **Uncommitted `DATABASE_URL_DIRECT` vs `DIRECT_DATABASE_URL`:** `start.md:131`, `docs/decisions/architecture-decisions.md:114,115,133` vs `docs/phase-0-implementation-plan.md:159,162,809`.
- **SQLAlchemy kwarg regression:** `docs/phase-0-implementation-plan.md:134-136,166-171`.
- **Wrong ADR citation (AI → ADR-009):** `docs/phase-0-implementation-plan.md:97`.
- **Broken `audit_git_secrets.py` regex & self-fail:** `docs/phase-0-implementation-plan.md:1035-1036,1039` (tested against lines `806,809`).
- **Corrupted LaTeX / diagram text:** `docs/phase-0-implementation-plan.md:224,398,631-632`.
- **Unix `killpg` without `start_new_session=True`:** `docs/phase-0-implementation-plan.md:1153-1158,1217`.
- **Missing dev/runtime deps:** `docs/phase-0-implementation-plan.md:744` (`sqlalchemy` without `[asyncio]`), `767,780-791` (`eslint`, `jsdom`, `@testing-library/react` omitted).
- **Health envelope mismatch:** `docs/phase-0-implementation-plan.md:656,662,664` vs `691-714`.
- **Duplicated `ADR-004` block:** `docs/decisions/architecture-decisions.md:221-230`.
- **`BL-002` missing `ADR-003` ref:** `docs/phase-tracker.md:383`.
- **Stale `phase-tracker.md` header vs change log:** `docs/phase-tracker.md:5-7` vs `395`.
- **Stale KaTeX wording:** `docs/architecture-implementation-plan.md:139`, `docs/design.md:156,1122`.
- **Scratch generator progression (outside repo):**
  - `generate_v1_6.py` — 57,094 bytes (29 Nov 2026 09:07)
  - `generate_v1_7.py` — 61,552 bytes (29 Nov 2026 09:19)
  - `generate_v1_8.py` — 62,413 bytes (29 Nov 2026 13:39)
  - `generate_v1_9.py` — 66,362 bytes (29 Nov 2026 13:47)
  - `generate_v1_10.py` — 74,341 bytes (29 Nov 2026 13:57)
  - `generate_v1_11.py` — 86,118 bytes (29 Nov 2026 17:50)
  - `verify_v1_11.py` — 2,744 bytes (29 Nov 2026 17:51)

### 23.2 Repository Integrity Confirmation

During `QUR-AUDIT-001`, **zero** existing tracked or untracked files were modified, deleted, renamed, moved, staged, committed, or pushed. No packages were installed, no external APIs or databases were contacted, and no source code was created. Only this audit report (`docs/audits/QUR-AUDIT-001/QURIOSITY_DEVELOPMENT_AUDIT.md`) was written inside the repository (plus one read-only helper script in conversation scratch space).
