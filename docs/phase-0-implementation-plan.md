# Quriosity — Phase 0 Implementation Plan (v1.11)

**Project:** Quriosity — AI-Powered Interactive Quantum Computing Learning Platform  
**Document:** Phase 0 Implementation Plan  
**Version:** 1.11 (Consolidated Final Implementation-Ready Baseline)  
**Date:** 29 November 2026  
**Status:** **Historical planning baseline — superseded for implementation details by Phases 0A–0F receipts (`docs/reports/QUR-P0A-001.md` through `QUR-P0F-001.md`) and `ADR-002`**  
**Repository:** [https://github.com/shrutisrivastava-star/Quriosity](https://github.com/shrutisrivastava-star/Quriosity)  
**Local Project Directory:** `C:\Users\shrut\.gemini\antigravity\scratch\Quriosity`  

---

## 1. Executive Summary & Change Log (v1.10 → v1.11)

This plan integrates five targeted technical and security corrections following the final architectural and security readiness review:

1. **Monotonically Increasing Refresh Generation & Multi-Tab Synchronization Protocol (§4.1, AC-0.6, §12.1 Tier 4):**
   - Replaced fragile timestamp-based broadcast synchronization with a **monotonically increasing, non-secret refresh generation counter** (`auth_refresh_generation`) shared across browser tabs via `localStorage`.
   - Explicitly defined the 10 core synchronization lifecycle rules:
     - Storage location: `localStorage` key `auth_refresh_generation` as a stringified integer (initialized to `"0"`). Contains zero secret token material.
     - Pre-lock generation capture: Tabs read `local_gen = parseInt(localStorage.getItem('auth_refresh_generation') || '0', 10)` before requesting the Web Lock.
     - Post-lock comparison: Upon acquiring `quriosity_refresh_lock`, the tab re-reads `current_gen`. If `current_gen > local_gen`, another tab completed rotation while waiting; the tab synchronizes via `POST /api/v1/auth/session-token` instead of triggering a redundant rotation.
     - Generation increment: Incremented strictly by the elected tab immediately upon receiving HTTP 200 from `POST /api/v1/auth/refresh`.
     - Generation persistence: Synchronously written to `localStorage` before broadcasting or releasing the Web Lock.
     - Broadcast distribution: Broadcasts `{ type: "AUTH_REFRESH_COMPLETED", generation: new_gen }` over `BroadcastChannel('quriosity_auth')`.
     - Stale/duplicate broadcast filtering: Tabs discard incoming messages with `generation <= tab_observed_generation`.
     - Missed-broadcast recovery: Background/suspended tabs waking with expired tokens inspect `localStorage`; if `latest_gen > tab_observed_gen`, they synchronize via `/session-token` without attempting rotation.
     - Storage unavailability/failure: Fails safely; if `localStorage` throws or is disabled, tabs fall back to Web Lock serialization with an in-lock `/session-token` probe; if Web Locks are also unavailable, tabs fail closed with a recoverable session-expired notification.
     - Ambiguous refresh network failures: Retains strict non-retry policy; no blind retry with old cookies; state is cleared and user is prompted to log in.
   - Refined the 5-tab scenario: Tied expected behavior directly to synchronization assumptions, distinguishing simultaneous expiration within the lock window (1 rotation, 4 synchronizations) from asynchronous/staggered expirations across distinct generations.

2. **Frontend-to-API Cookie & CORS Browser Integration Architecture (§4.2, §4.3, §5.3, AC-0.16):**
   - Explicitly defined the 9 browser integration requirements across `https://app.quriosity.com` (Frontend) and `https://api.quriosity.com` (API):
     - Mandatory `credentials: "include"` (or Axios `withCredentials: true`) on all cookie-bearing frontend API calls.
     - Strict backend CORS origin allowlist matching the exact frontend origin without wildcards.
     - Mandatory `allow_credentials=True` on backend CORS middleware.
     - Prohibition of wildcard origins (`allow_origins=["*"]`) with credentialed requests.
     - Host-only refresh cookie policy (no `Domain=` attribute), restricting cookie scoping to `api.quriosity.com` to prevent subdomain tampering.
     - Symmetrical cookie creation and clearance attributes (`Path=/api/v1/auth`, `SameSite=Lax`, `Secure`, `HttpOnly`).
     - Production HTTPS and same-site registrable domain (`.quriosity.com`) ensuring `SameSite=Lax` browser cookie delivery.
     - `HttpOnly` protection preventing any frontend JavaScript access via `document.cookie`.
     - Retention of mandatory `Origin`, Fetch Metadata (`Sec-Fetch-Site`, `Sec-Fetch-Mode`), and custom header (`X-Requested-With: XMLHttpRequest`) protections.
   - Added dedicated browser-level integration acceptance criteria (AC-0.16) covering cookie establishment, JS inaccessibility, credentialed transmission, bootstrap, logout clearance, disallowed origin rejection, and omitted-credential behavior.

3. **Hardened Cross-Platform Git Secret-Audit Specification (§12.3, AC-0.15):**
   - Redesigned `scripts/audit_git_secrets.py` to meet all 10 reliability and security requirements:
     - Independent inspection of tracked files (`git ls-files`).
     - Independent inspection of staged content (`git diff --cached --name-only` and `git show :<path>`), catching staged changes that differ from working-tree files.
     - Comprehensive detection of credential-bearing PostgreSQL connection strings across all schemes (`postgres://`, `postgresql://`, `postgresql+asyncpg://`).
     - Generic Neon PostgreSQL hostname detection (`.*\.neon\.tech`, `.*\.pooler\.neon\.tech`, `.*\.aws\.neon\.tech`) without hardcoding prefix assumptions, while permitting documented dummy placeholders.
     - Active verification that local secret files (`.env`, `.env.*`, `frontend/.env.local`, etc.) are ignored by Git via `git check-ignore`.
     - Explicit verification that `.env.example` remains tracked and contains only dummy placeholder values.
     - Fail-closed error handling: exits with code 1 if files or Git content cannot be read or inspected.
     - Reporting of specific violating file paths and reasons without printing sensitive values.
     - Non-zero exit status on any audit check failure.
     - Detailed test specifications covering positive detections, valid exceptions, staged-only secrets, unreadable files, and false positives.
   - Explicitly noted that this script is a planned specification for Phase 0 implementation, not claimed as executed.

4. **PostgreSQL Refresh & Logout Transaction Concurrency Model (§4.4, AC-0.5, AC-0.7, §12.1 Tier 3):**
   - Formalized the database transaction model, constraints, and row-locking semantics:
     - Unique constraint: `CONSTRAINT uq_refresh_tokens_token_hash UNIQUE (token_hash)`.
     - Explicit token-family data model: `family_id UUID`, `is_revoked BOOLEAN`, `is_used BOOLEAN`, `rotated_at`, `revoked_at`.
     - Row-locking strategy: `SELECT ... FOR UPDATE` on token rows to serialize concurrent refresh requests.
     - Consistent lock acquisition order: Locking by specific token row or locking family members in index order (`ORDER BY id`) to prevent database deadlocks.
     - Concurrent refresh race handling: The winning transaction rotates the token and marks `is_used = true`; the queued transaction acquires the row lock, detects `is_used = true` (replay attack), immediately revokes the entire family (`UPDATE refresh_tokens SET is_revoked = true WHERE family_id = :family_id`), and returns 401.
     - Concurrent refresh vs. logout race handling:
       - Refresh commits before logout: Logout revokes all family rows, including the newly rotated child token.
       - Logout commits before refresh: Refresh detects `is_revoked = true`, creates no child token, and aborts with 401.
       - Lock contention: Whichever transaction acquires the lock first, the family ends up completely revoked. A concurrent refresh can never create a usable token in a family that has been revoked.
     - Indexes specified: `uq_refresh_tokens_token_hash`, `idx_refresh_tokens_family_id`, `idx_refresh_tokens_user_id`, `idx_refresh_tokens_family_lookup`.
     - Pure PostgreSQL ACID transactions with zero Redis or distributed locking dependencies.

5. **Five-Tiered Verification Framework & Browser-Level Testing (§12.1, §12.2):**
   - Restructured the verification plan into five explicit tiers:
     - **Tier 1: Unit Tests** (backend schemas, JWT claims, Argon2 hashing, frontend state).
     - **Tier 2: API Integration Tests** (endpoints, security headers, CORS, CSRF, health probes).
     - **Tier 3: Database Transaction & Concurrency Tests** (row-lock races, reuse detection, logout races).
     - **Tier 4: Browser-Level Authentication Tests** (Playwright automated tests: full auth lifecycle, multi-tab Web Lock coordination, BroadcastChannel sync, HttpOnly cookie handling across origins, `credentials: "include"`, session bootstrap, multi-tab logout, network drop).
     - **Tier 5: Manual Smoke Tests** (Fast Refresh, DevTools cookie attribute verification, multi-tab interactive testing).
   - Clearly separated automated tests from manual smoke tests.
   - Reaffirmed: No tests have been executed; Phase 0 implementation is not started.

---

## 2. Approved Architecture Baseline Summary

| Decision Area | Approved Baseline | Architectural Source | Key Constraints & Invariants |
|---|---|---|---|
| **System Pattern** | Modular Monolith | `design.md`, ADR-001 | Single FastAPI application; modular internal structure; strict worker boundary. |
| **Backend Framework** | FastAPI (Python 3.12+ / 3.14 compatible) | `design.md`, ADR-001 | Pydantic v2 schemas; async endpoints; structured JSON logging. |
| **Frontend Framework** | React 19 + TypeScript + Tailwind CSS | `design.md`, ADR-006 | Vite bundler; Lucide React icons; PELAGIC design tokens. |
| **Database & ORM** | PostgreSQL (Neon serverless) + SQLAlchemy 2 async | `design.md`, ADR-002 | `asyncpg` driver; Alembic migrations; dual-connection configuration. |
| **Authentication** | FastAPI-managed; Argon2 + PyJWT; HttpOnly refresh cookie | `design.md`, ADR-002 | In-memory access token (15m); single-use refresh rotation; family-wide replay revocation; generation-tracked multi-tab coordination; no Redis. |
| **Client Coordination** | Web Locks API + BroadcastChannel + Generation Counter | ADR-002 | `auth_refresh_generation` in `localStorage`; Web Lock serializes rotations; BroadcastChannel notifies tabs; no token material in web storage. |
| **Quantum Engine** | Qiskit Aer (V1 single authoritative engine) | `design.md`, ADR-003 | Isolated worker boundary; deterministic execution; no mocked simulation outputs. |
| **Worker Boundary** | Isolated execution process (`WORKER_EXECUTION_ENABLED=false`) | ADR-001, ADR-003 | Abstract worker interface only in Phase 0; zero student Python code executed in web process. |
| **AI Integration** | Provider adapter (candidate: Gemini) | ADR-009 | Backend-only AI calls; structured JSON output; strictly grounded in circuit/validator context. |

---

## 3. Neon Database Connection Architecture

### 3.1 SQLAlchemy & `asyncpg` Configuration Precision

To eliminate database connection pooling conflicts between SQLAlchemy and Neon's PgBouncer transaction pooler, Quriosity uses a strict **dual-connection architecture**:

```
+-------------------------------------------------------------------------------+
|                             Quriosity Application                             |
+-------------------------------------------------------------------------------+
       |                                                               |
       | (Application Queries)                                         | (Migrations Only)
       v                                                               v
+------------------------------------------------+  +---------------------------+
| FastAPI Async Engine (`app/db/session.py`)     |  | Alembic (`alembic/env.py`)|
| Driver: `postgresql+asyncpg://`               |  | Driver: `postgresql+...`  |
| Connection: Neon Pooled (PgBouncer, Port 5432) |  | Connection: Neon Direct   |
| Pool Class: `NullPool`                         |  | Pool Class: `NullPool`    |
| Prepared Statement Cache: `0` (Disabled)       |  | Port: 5432 (Unpooled)     |
+------------------------------------------------+  +---------------------------+
       |                                                               |
       v                                                               v
+------------------------------------------------+  +---------------------------+
| Neon PgBouncer Pooler (`ep-...-pooler...`)     |  | Neon Direct Compute Node  |
+------------------------------------------------+  +---------------------------+
```

1. **Application Connection (FastAPI async engine):**
   - **Target:** Neon Pooled endpoint (contains `-pooler` in hostname).
   - **Pool Strategy:** `poolclass=NullPool`.
     - *Rationale:* PgBouncer manages transaction-level connection pooling at the infrastructure layer. Maintaining a persistent client-side connection pool in SQLAlchemy causes connection exhaustion and idle timeout issues with serverless compute nodes.
   - **Prepared Statement Cache Size:** `0` (Completely disabled).
     - *Critical Dialect Distinction:*
       - `prepared_statement_cache_size=0` is passed to SQLAlchemy's `create_async_engine()`.
       - `statement_cache_size=0` is passed inside `connect_args={"statement_cache_size": 0, "ssl": "require"}` to the underlying `asyncpg` driver.
       - Passing SQLAlchemy arguments into `connect_args` causes `asyncpg` initialization failures; passing driver arguments into engine kwargs causes SQLAlchemy configuration errors. Both must be configured at their respective layers.
   - **SSL Configuration:** `ssl="require"` enforced in `connect_args`.

2. **Migration Connection (Alembic exclusively):**
   - **Target:** Neon Direct endpoint (unpooled direct compute node).
   - **Pool Strategy:** `NullPool`.
   - *Rationale:* DDL operations, transactional schema migrations, and table locks require persistent session state unsupported by PgBouncer transaction pooling.

### 3.2 Real Neon Connection Verification Script (`scripts/test_neon_connection.py`)

During Phase 0 implementation, developers execute an automated script to verify both connections against live Neon infrastructure before writing models or running migrations:

```python
# scripts/test_neon_connection.py
import asyncio
import os
import sys
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy import text
from sqlalchemy.pool import NullPool

async def verify_neon_connections():
    pooled_url = os.getenv("DATABASE_URL")
    direct_url = os.getenv("DIRECT_DATABASE_URL")
    
    if not pooled_url or not direct_url:
        print("FAIL: DATABASE_URL and DIRECT_DATABASE_URL must both be set in environment.")
        sys.exit(1)
        
    print("[1/2] Testing Neon Pooled Application Connection (NullPool + No Prepared Statements)...")
    engine_pooled = create_async_engine(
        pooled_url,
        poolclass=NullPool,
        prepared_statement_cache_size=0,
        connect_args={"statement_cache_size": 0, "ssl": "require"}
    )
    try:
        async with engine_pooled.connect() as conn:
            res = await conn.execute(text("SELECT 1 AS alive, current_database(), pg_backend_pid();"))
            row = res.fetchone()
            print(f"  -> SUCCESS: Connected to {row[1]} via PID {row[2]} (Pooled).")
    except Exception as e:
        print(f"  -> FAIL: Application pooled connection failed: {e}")
        sys.exit(1)
    finally:
        await engine_pooled.dispose()

    print("[2/2] Testing Neon Direct Migration Connection...")
    engine_direct = create_async_engine(
        direct_url,
        poolclass=NullPool,
        connect_args={"ssl": "require"}
    )
    try:
        async with engine_direct.connect() as conn:
            res = await conn.execute(text("SELECT 1 AS alive, current_database(), pg_backend_pid();"))
            row = res.fetchone()
            print(f"  -> SUCCESS: Connected to {row[1]} via PID {row[2]} (Direct).")
    except Exception as e:
        print(f"  -> FAIL: Direct migration connection failed: {e}")
        sys.exit(1)
    finally:
        await engine_direct.dispose()

    print("ALL NEON DATABASE CONNECTIONS VERIFIED SUCCESSFULLY.")

if __name__ == "__main__":
    asyncio.run(verify_neon_connections())
```

---

## 4. Authentication Security Architecture & Multi-Tab Protocol

```mermaid
sequenceDiagram
    autonumber
    actor Learner as Learner Browser (Tab A & Tab B)
    participant Storage as Shared Storage (localStorage: auth_refresh_generation)
    participant Coord as Client Auth Coordinator (Web Locks API / BroadcastChannel)
    participant API as FastAPI API (/api/v1/auth)
    participant DB as Neon PostgreSQL (Pooled)

    Note over Learner,DB: User Login & Session Establishment
    Learner->>API: POST /api/v1/auth/login {email, password} (Origin, X-Requested-With, credentials: "include")
    API->>API: Validate Origin, Fetch-Metadata, CSRF header
    API->>DB: Verify Argon2 password hash; create token family F
    DB-->>API: Committed session record
    API-->>Storage: (Tab sets auth_refresh_generation = "0")
    API-->>Learner: 200 OK {access_token, user} + Set-Cookie (HttpOnly, Secure, SameSite=Lax, Path=/api/v1/auth; Host-only)

    Note over Learner,DB: Multi-Tab Scheduled Refresh vs. Synchronization
    rect rgb(25, 45, 55)
        Note over Learner,Coord: Tab A (Elected) and Tab B (Waiting) detect access token expiration
        Learner->>Storage: Tab A & Tab B read local_gen = localStorage.getItem('auth_refresh_generation') || 0
        Learner->>Coord: Both request Web Lock: navigator.locks.request('quriosity_refresh_lock', {signal: AbortSignal.timeout(5000)})
        Note over Coord: Tab A acquires lock; Tab B queues behind lock
        Coord->>Storage: Tab A re-reads current_gen. Matches local_gen! Tab A is elected tab.
        Coord->>API: Tab A sends POST /api/v1/auth/refresh (Cookie, Origin, X-Requested-With, credentials: "include")
    end

    rect rgb(20, 35, 45)
        Note over API,DB: Backend Single-Use Rotation in Atomic DB Transaction
        API->>DB: BEGIN TRANSACTION
        API->>DB: SELECT * FROM refresh_tokens WHERE token_hash = :hash FOR UPDATE
        DB-->>API: Row locked
        alt Token Already Used (Replay Attack Detected)
            API->>DB: UPDATE refresh_tokens SET is_revoked = true, revoked_at = NOW() WHERE family_id = :family_id
            API->>DB: COMMIT TRANSACTION
            API-->>Learner: 401 Unauthorized (AUTH_TOKEN_REPLAY_DETECTED) + Clear-Cookie
        else Token Valid & Active
            API->>DB: UPDATE refresh_tokens SET is_used = true, rotated_at = NOW() WHERE id = :id
            API->>DB: INSERT INTO refresh_tokens (family_id, token_hash, expires_at) VALUES (:family_id, :new_hash, :exp)
            API->>DB: COMMIT TRANSACTION
            API-->>Coord: 200 OK {access_token, user} + Set-Cookie (New Token, Host-only)
        end
    end

    rect rgb(25, 45, 55)
        Note over Coord,Storage: Tab A increments generation, persists, broadcasts, releases lock
        Coord->>Storage: localStorage.setItem('auth_refresh_generation', (current_gen + 1).toString())
        Coord->>Learner: BroadcastChannel.postMessage({ type: 'AUTH_REFRESH_COMPLETED', generation: new_gen })
        Note over Coord: Tab A exits lock callback (lock released)
        Note over Coord: Tab B acquires Web Lock
        Coord->>Storage: Tab B re-reads current_gen. Sees current_gen > local_gen!
        Note over Coord: Tab B detects completed rotation -> executes synchronization
        Coord->>API: Tab B sends POST /api/v1/auth/session-token (Cookie, Origin, X-Requested-With, credentials: "include")
        API-->>Coord: 200 OK {access_token, user} (Fresh access token issued from active cookie)
        Note over Coord: Tab B updates in-memory token, exits lock callback
    end
```

### 4.1 Monotonically Increasing Refresh Generation & Multi-Tab Synchronization Protocol

To safely coordinate multiple browser tabs without backend grace periods, race conditions, or secret leakage, the client combines the **Web Locks API**, **BroadcastChannel**, and a **monotonically increasing, non-secret refresh generation counter**.

#### The 10 Core Synchronization Lifecycle Rules:

1. **Storage Location:**
   - The refresh generation counter is stored in `localStorage` under the key `auth_refresh_generation` as a stringified non-negative integer (e.g. `"0"`, `"1"`, `"2"`).
   - **Zero Secret Material:** The generation counter is purely coordination metadata. It contains no access tokens, refresh tokens, user IDs, or sensitive session claims.
2. **Pre-Lock Generation Capture:**
   - Before requesting the Web Lock, any tab experiencing access token expiration captures the currently observed generation:
     `const local_gen = parseInt(localStorage.getItem('auth_refresh_generation') || '0', 10);`
3. **Post-Lock Comparison:**
   - Immediately upon acquiring `quriosity_refresh_lock`, the tab re-reads the latest generation from `localStorage`:
     `const current_gen = parseInt(localStorage.getItem('auth_refresh_generation') || '0', 10);`
   - If `current_gen > local_gen`, another tab has already executed a scheduled rotation while this tab was waiting in the lock queue. The tab knows the browser's cookie jar already contains a fresh refresh cookie. It proceeds to **Waiting-Tab Synchronization** via `POST /api/v1/auth/session-token` instead of triggering a redundant rotation.
   - If `current_gen === local_gen`, no rotation has completed. The tab is the **Elected Tab** and proceeds to execute `POST /api/v1/auth/refresh`.
4. **Generation Increment Timing:**
   - The generation counter is incremented **strictly by the elected tab** immediately upon receiving an HTTP 200 OK response from `POST /api/v1/auth/refresh`:
     `const new_gen = current_gen + 1;`
5. **Generation Persistence Timing:**
   - The updated generation is synchronously written to storage **before** broadcasting completion and **before** releasing the Web Lock:
     `localStorage.setItem('auth_refresh_generation', new_gen.toString());`
6. **Broadcast Distribution:**
   - Immediately after updating `localStorage`, the elected tab broadcasts the notification across tabs:
     `broadcastChannel.postMessage({ type: 'AUTH_REFRESH_COMPLETED', generation: new_gen });`
7. **Stale or Duplicate Broadcast Handling:**
   - Each browser tab maintains an in-memory variable `tab_observed_generation`.
   - When a tab receives an `AUTH_REFRESH_COMPLETED` message over `BroadcastChannel`, it compares `message.generation` with `tab_observed_generation`.
   - If `message.generation <= tab_observed_generation`, the message is an out-of-order, stale, or duplicate broadcast and is discarded immediately.
   - If `message.generation > tab_observed_generation`, the tab updates `tab_observed_generation = message.generation` and records that a fresh cookie is available.
8. **Missed-Broadcast Recovery:**
   - If a background tab was asleep, frozen, or suspended by the operating system, it may miss `BroadcastChannel` messages entirely.
   - Upon being foregrounded or when user action triggers an API call, the tab checks its in-memory access token. If expired, it inspects `localStorage.getItem('auth_refresh_generation')`.
   - If `latest_gen > tab_observed_generation`, the tab immediately discovers that another tab rotated the session while it was suspended. It updates `tab_observed_generation = latest_gen` and calls `POST /api/v1/auth/session-token` to synchronize without touching the refresh endpoint.
   - If `latest_gen === tab_observed_generation`, it requests `quriosity_refresh_lock` to execute a scheduled rotation.
9. **Storage Unavailability or Read/Write Failure Handling:**
   - If `localStorage` is disabled, inaccessible (e.g. strict private browsing restrictions), or throws a `QuotaExceededError`:
     - The coordinator logs a warning and falls back to strict **Web Lock serialization**:
     - Inside the lock, the tab issues a probing `POST /api/v1/auth/session-token` request. If the existing cookie is valid and returns a fresh access token (indicating another tab already rotated), it adopts the token. If `/session-token` fails or returns an expired token, it executes `POST /api/v1/auth/refresh`.
     - If both Web Locks and `localStorage` are unavailable, the coordinator **fails safely**: it refuses to issue uncoordinated concurrent requests, clears in-memory state, and presents a recoverable session notification prompting the user to refresh the page or log in.
10. **Ambiguous Refresh Network Failure Handling:**
    - If the elected tab issues `POST /api/v1/auth/refresh` and the network connection drops, times out, or resets before the HTTP 200 response and new `Set-Cookie` header are received:
      - The client **MUST NOT automatically retry** `POST /api/v1/auth/refresh` using the previous cookie. If the backend had already committed the rotation transaction, retrying with the old cookie would present an already-consumed token, tripping backend replay detection and revoking the entire token family.
      - The generation counter is **not incremented**.
      - The browser treats the session as **unrecoverable**.
      - The tab clears its in-memory access token, broadcasts `{ type: 'AUTH_SESSION_EXPIRED', reason: 'NETWORK_ERROR' }` to all tabs, redirects protected routes (`/workspace`) to `/auth/login`, and presents a clear message: *"Your session was interrupted by a network failure. Please log in again to continue."*

#### Step-by-Step Client Coordination Implementation:

```typescript
// frontend/src/auth/coordinator.ts
const LOCK_NAME = 'quriosity_refresh_lock';
const GEN_KEY = 'auth_refresh_generation';
const authChannel = new BroadcastChannel('quriosity_auth');
let tabObservedGen = parseInt(localStorage.getItem(GEN_KEY) || '0', 10);

export async function coordinateTokenRefresh(): Promise<string> {
  // Capture local generation before requesting Web Lock
  let localGen = tabObservedGen;
  try {
    localGen = parseInt(localStorage.getItem(GEN_KEY) || '0', 10);
  } catch {
    // Storage disabled fallback
  }

  return await navigator.locks.request(
    LOCK_NAME,
    { signal: AbortSignal.timeout(5000) },
    async () => {
      // Step A: Re-check in-memory token freshness (another request may have updated it)
      if (isAccessTokenFresh()) {
        return getInMemoryAccessToken()!;
      }

      // Step B: Inspect current generation after acquiring lock
      let currentGen = localGen;
      try {
        currentGen = parseInt(localStorage.getItem(GEN_KEY) || '0', 10);
      } catch {
        // Storage disabled fallback
      }

      if (currentGen > localGen) {
        // A refresh already completed while waiting in queue -> synchronize
        const newToken = await executeSessionTokenSync();
        tabObservedGen = currentGen;
        return newToken;
      }

      // Step C: Elected tab executes scheduled refresh rotation
      try {
        const { accessToken } = await executeRefreshRotation();
        const newGen = currentGen + 1;
        try {
          localStorage.setItem(GEN_KEY, newGen.toString());
        } catch {
          // Storage write error handling
        }
        tabObservedGen = newGen;
        authChannel.postMessage({ type: 'AUTH_REFRESH_COMPLETED', generation: newGen });
        return accessToken;
      } catch (error: any) {
        if (error.isNetworkError) {
          // Ambiguous failure: do not retry; terminate session safely
          authChannel.postMessage({ type: 'AUTH_SESSION_EXPIRED', reason: 'NETWORK_ERROR' });
          clearInMemoryAuthState();
          throw new Error('AUTH_NETWORK_FAILURE');
        }
        throw error;
      }
    }
  );
}
```

#### Detailed Concurrency Scenario (5-Tab Refresh Demand):

The expected behavior of multiple concurrent tabs depends strictly on their timing relative to the synchronization protocol:

- **Case 1: Simultaneous Expiration within the Lock Window (High Concurrency):**
  - Five tabs (Tabs 1–5) experience token expiration simultaneously.
  - All five tabs read `local_gen = 0` and request `quriosity_refresh_lock`.
  - Tab 1 acquires the lock. Tabs 2–5 queue behind it.
  - Tab 1 verifies `current_gen === 0`, calls `POST /api/v1/auth/refresh`, receives a new token, increments generation to `1`, persists `auth_refresh_generation = "1"`, broadcasts completion, and releases the lock.
  - Tab 2 acquires the lock. It re-reads `current_gen = 1`. Since `1 > 0`, it calls `POST /api/v1/auth/session-token` (lightweight sync), updates its in-memory token, and releases the lock.
  - Tabs 3, 4, and 5 sequentially acquire the lock, detect `current_gen > local_gen`, and execute lightweight session synchronizations.
  - **Outcome under simultaneous expiration:** Exactly **1 refresh rotation** and **4 session synchronizations**. Zero race conditions, zero replay detection false positives.

- **Case 2: Staggered Expirations Across Asynchronous Lifecycles:**
  - If tabs expire at widely separated intervals (e.g. Tab 1 refreshes at $T=0$, Tab 2 was in a closed laptop that opens at $T=30	ext{m}$), Tab 2 wakes with an expired access token and its local generation matches storage. Tab 2 acquires the lock and naturally performs a new scheduled rotation, advancing generation from $1$ to $2$.
  - The protocol makes no false claims of "always exactly 1 refresh for all time"; instead, it guarantees that **for any given expiration window, exactly one rotation occurs per generation, and all queued tabs synchronize without advancing the token family**.

---

### 4.2 Application-Wide Security Policy for Authentication Endpoints

The backend enforces a unified, defense-in-depth security policy across all authentication operations, distinguished into two operational categories:

| Category | Endpoints | Authentication Source | Primary Function |
|---|---|---|---|
| **Cookie-Setting Endpoints** | `POST /api/v1/auth/login`<br>`POST /api/v1/auth/register` | Request Body (email, password) | Authenticate user, issue in-memory access token, and establish host-only refresh cookie. |
| **Cookie-Authenticated Endpoints** | `POST /api/v1/auth/refresh`<br>`POST /api/v1/auth/session-token`<br>`POST /api/v1/auth/logout` | `HttpOnly` Cookie (`quriosity_refresh_token`) | Perform token rotation, multi-tab synchronization, or family-wide session revocation. |

#### Uniform Security Requirements Across All Authentication Endpoints:

1. **Mandatory Origin Header Validation:**
   - The `Origin` header is **strictly required** on all five endpoints (`/login`, `/register`, `/refresh`, `/session-token`, `/logout`).
   - Any request missing an `Origin` header is immediately rejected with HTTP `403 Forbidden` (`AUTH_ORIGIN_MISSING`).
   - The incoming `Origin` must match exactly an entry in `settings.CORS_ORIGINS`:
     - Development: strictly `http://localhost:5173` or `http://127.0.0.1:5173`.
     - Production: strictly `https://app.quriosity.com`.
   - Mismatched origins are immediately rejected with HTTP `403 Forbidden` (`AUTH_ORIGIN_INVALID`).
2. **Fetch Metadata (`Sec-Fetch-Site` & `Sec-Fetch-Mode`) Architecture:**
   - **`Sec-Fetch-Mode` Verification:** If present, must be `cors` or `same-origin`. Requests initiated by navigation (`navigate`, `nested-navigate`, `no-cors`) are rejected immediately with HTTP `403 Forbidden` (`AUTH_FETCH_MODE_INVALID`).
   - **`Sec-Fetch-Site` Verification & Same-Site Mechanics:**
     - `http://localhost:5173` and `http://localhost:8000` have different origins (different ports), but share the same registrable domain (`localhost`), making them technically **same-site**. However, `localhost` and `127.0.0.1` are different hostnames (one domain, one IP) and are classified as **cross-site**.
     - **Production Environment (`ENVIRONMENT=production`):** Must be `same-origin` (when served under reverse-proxy `/api`) or `same-site` (subdomain to subdomain: `app.quriosity.com` → `api.quriosity.com`). Any request presenting `Sec-Fetch-Site: cross-site` is rejected with HTTP `403 Forbidden` (`AUTH_FETCH_SITE_CROSS_SITE`).
     - **Development Environment (`ENVIRONMENT=development`):** Explicitly permits cross-port localhost requests where `Origin` is in the local development allowlist.
     - **Missing Headers:** If Fetch Metadata headers are omitted by older or non-browser clients, strict `Origin` header verification and `X-Requested-With` header verification enforce defense-in-depth.
3. **Custom Preflight Header Requirement (`X-Requested-With: XMLHttpRequest`):**
   - Serves as an additional layer of defense. Because browsers restrict custom headers on cross-origin requests unless explicitly permitted by CORS preflight OPTIONS, simple cross-site requests (`<form>`, `<img>`, `<iframe>`, `sendBeacon`) cannot send this header.
   - Any request to authentication endpoints missing `X-Requested-With: XMLHttpRequest` is rejected with HTTP `400 Bad Request` (`CSRF_PROTECTION_FAILED`).
4. **Application-Wide CORS Configuration:**
   - Handled via FastAPI's `CORSMiddleware`:
     ```python
     app.add_middleware(
         CORSMiddleware,
         allow_origins=settings.CORS_ORIGINS,
         allow_credentials=True,
         allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
         allow_headers=["Content-Type", "Authorization", "X-Requested-With"],
     )
     ```
   - **Zero Wildcards:** `allow_origins=["*"]` is strictly prohibited when `allow_credentials=True`.

---

### 4.3 Frontend-to-API Cookie & CORS Browser Integration Architecture

The interaction between `https://app.quriosity.com` (Frontend) and `https://api.quriosity.com` (API) is governed by strict browser integration rules:

1. **Credentialed Requests (`credentials: "include"`):**
   - All authenticated frontend `fetch()` or `axios` calls that read or set cookies must explicitly configure `credentials: "include"` (or Axios `withCredentials: true`). If omitted, the browser will not transmit the HttpOnly refresh cookie to `api.quriosity.com`, resulting in `401 AUTH_COOKIE_MISSING`.
2. **Exact Origin Allowance:**
   - The backend `CORSMiddleware` allows only the exact origin `https://app.quriosity.com` (and localhost origins in development).
3. **Credentials Permitted in CORS:**
   - The backend sets `Access-Control-Allow-Credentials: true` on all preflight and direct responses to allowlisted origins.
4. **Prohibition of Wildcard Origins:**
   - Under Fetch and CORS specifications, browsers strictly reject credentialed requests if `Access-Control-Allow-Origin: *` is returned. Quriosity strictly uses explicit origin reflection from `CORS_ORIGINS`.
5. **Host-Only Refresh Cookie:**
   - The `Set-Cookie` header for `quriosity_refresh_token` deliberately omits the `Domain=` attribute:
     `Set-Cookie: quriosity_refresh_token=<token>; Path=/api/v1/auth; HttpOnly; Secure; SameSite=Lax`
   - *Rationale:* Omitting `Domain` makes the cookie **host-only**, restricting it exclusively to `api.quriosity.com`. It prevents other subdomains from reading, overwriting, or tossing cookies.
6. **Symmetrical Cookie Attributes on Creation and Deletion:**
   - When clearing the cookie upon logout, the backend sets an identical path and flags with an expired date:
     `Set-Cookie: quriosity_refresh_token=; Path=/api/v1/auth; Max-Age=0; HttpOnly; Secure; SameSite=Lax`
   - Mismatched paths or attributes prevent the browser from deleting the active cookie.
7. **Same-Site Registrable Domain over HTTPS:**
   - In production, `app.quriosity.com` and `api.quriosity.com` share the registrable domain `quriosity.com`. Under browser cookie rules, requests between subdomains of the same registrable domain are classified as **same-site**, ensuring `SameSite=Lax` cookies are delivered on fetch requests with `credentials: "include"`. Both endpoints enforce HTTPS.
8. **Inaccessibility to JavaScript:**
   - The `HttpOnly` flag guarantees that `document.cookie` in frontend code cannot read or tamper with the refresh token, completely shielding it from DOM-based XSS token theft.
9. **Endpoint Protection Retention:**
   - All browser cookie delivery remains subject to the Origin check, `X-Requested-With` header check, and Fetch Metadata rules.

---

### 4.4 PostgreSQL Refresh & Logout Transaction Concurrency Model

All refresh token operations are executed within PostgreSQL ACID transactions using row-level locking (`SELECT ... FOR UPDATE`), ensuring complete serialization and race immunity without distributed locking infrastructure:

#### Database Schema & Constraints:

```sql
CREATE TABLE refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    family_id UUID NOT NULL,
    token_hash VARCHAR(64) NOT NULL,
    is_used BOOLEAN NOT NULL DEFAULT FALSE,
    is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    rotated_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    CONSTRAINT uq_refresh_tokens_token_hash UNIQUE (token_hash)
);

CREATE INDEX idx_refresh_tokens_family_id ON refresh_tokens (family_id);
CREATE INDEX idx_refresh_tokens_user_id ON refresh_tokens (user_id);
CREATE INDEX idx_refresh_tokens_family_lookup ON refresh_tokens (family_id, is_revoked, is_used);
```

#### Row-Locking Strategy & Acquisition Order:

To prevent database deadlocks under high concurrency, all transactions touching token families follow a **consistent lock acquisition order**:

1. **Refresh Rotation Transaction (`POST /api/v1/auth/refresh`):**
   ```sql
   BEGIN TRANSACTION;
   -- Step 1: Lock the presented token row exclusively
   SELECT id, user_id, family_id, is_used, is_revoked, expires_at 
   FROM refresh_tokens 
   WHERE token_hash = :token_hash 
   FOR UPDATE;

   -- Step 2: Evaluate token state
   -- CASE A: Token already revoked -> abort
   -- CASE B: Token already used -> REPLAY ATTACK! Revoke entire family:
   UPDATE refresh_tokens 
   SET is_revoked = TRUE, revoked_at = NOW() 
   WHERE family_id = :family_id AND is_revoked = FALSE;
   COMMIT; -- Returns 401 AUTH_TOKEN_REPLAY_DETECTED

   -- CASE C: Token expired -> abort with 401 AUTH_TOKEN_EXPIRED

   -- CASE D: Token active, unused, unrevoked -> execute rotation:
   UPDATE refresh_tokens 
   SET is_used = TRUE, rotated_at = NOW() 
   WHERE id = :id;

   INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at) 
   VALUES (:user_id, :family_id, :new_token_hash, :expires_at);

   COMMIT; -- Returns 200 OK with new tokens
   ```

2. **Logout Revocation Transaction (`POST /api/v1/auth/logout`):**
   ```sql
   BEGIN TRANSACTION;
   -- Step 1: Resolve family_id from presented token hash
   SELECT family_id FROM refresh_tokens WHERE token_hash = :token_hash;

   -- Step 2: Lock and revoke ALL active tokens in the family in consistent order
   UPDATE refresh_tokens 
   SET is_revoked = TRUE, revoked_at = NOW() 
   WHERE family_id = :family_id AND is_revoked = FALSE;

   COMMIT; -- Returns 200 OK and clears cookie
   ```

#### Concurrency Race Analyses & Invariants:

- **Race 1: Two Concurrent Refresh Requests Presenting the Same Token:**
  - Request 1 locks the token row via `SELECT ... FOR UPDATE`. It observes `is_used = FALSE`. It marks `is_used = TRUE`, inserts child token $T_{new}$, and commits.
  - Request 2 was blocked waiting for the row lock. Upon acquiring the lock after Request 1 commits, Request 2 reads `is_used = TRUE`.
  - **Replay Detected:** Request 2 immediately executes `UPDATE refresh_tokens SET is_revoked = TRUE WHERE family_id = :family_id`, commits, and returns 401 `AUTH_TOKEN_REPLAY_DETECTED`. The entire token family is revoked.

- **Race 2: Refresh Commits Before Logout Begins:**
  - Refresh completes rotation and commits child token $T_{new}$ in family $F$.
  - Logout transaction begins. It resolves family $F$ and executes `UPDATE refresh_tokens SET is_revoked = TRUE WHERE family_id = :family_id AND is_revoked = FALSE`.
  - **Outcome:** The logout transaction revokes all tokens in family $F$, including the newly created child token $T_{new}$. Zero active tokens remain in family $F$.

- **Race 3: Logout Commits Before Refresh Begins:**
  - Logout marks all tokens in family $F$ as `is_revoked = TRUE` and commits.
  - Refresh transaction begins and acquires the row lock. It observes `is_revoked = TRUE`.
  - **Outcome:** Refresh immediately aborts with 401 `AUTH_TOKEN_REVOKED`. No child token is created.

- **Race 4: Concurrent Row-Lock Contention Between Refresh and Logout:**
  - If Refresh wins the row lock: Refresh creates $T_{new}$ and commits. Logout executes immediately next and revokes the whole family (including $T_{new}$). Outcome: Family revoked.
  - If Logout wins the family lock: Logout marks family revoked. Refresh acquires lock, reads `is_revoked = TRUE`, and aborts. Outcome: Family revoked.
  - **Guaranteed Invariant:** A concurrent refresh can **never create a usable token in a family that has already been revoked**.

---

### 4.5 Edge Cases, Missed Notifications & Failure Handling Matrix

| Scenario | System State | Trigger / Detection | Coordinator & Tab Behavior | Security & User Experience Outcome |
|---|---|---|---|---|
| **Newly Opened Tab** | In-memory token is `null`. Cookie may exist. | Tab loads or user navigates to site. | Initiates **Session Bootstrap**: calls `POST /api/v1/auth/session-token`. If cookie valid, tab receives access token and user info. | Authenticated seamlessly without re-login or redundant rotation. If no cookie, tab remains unauthenticated visitor; public routes accessible, `/workspace` redirects to `/auth/login`. |
| **Missed Broadcast Notification** | Tab was backgrounded/frozen by OS during broadcast. | Tab is foregrounded or user initiates an action. | Tab checks in-memory token: expired. Inspects `localStorage` generation. If `latest_gen > tab_gen`, updates gen and calls `POST /api/v1/auth/session-token`. | Synchronizes session cleanly without advancing token family. Learner experiences seamless continuity. |
| **Web Locks Unavailable** | Browser environment lacks `navigator.locks` support. | Lock request attempted. | Coordinator **fails safely without issuing an uncoordinated refresh request**. | Displays recoverable UI banner: *"Multi-tab coordination unsupported. Please refresh the page or log in."* Prevents racing rotations. |
| **Lock Acquisition Timeout** | Another tab hung or crashed while holding lock (>5000ms). | `AbortSignal.timeout(5000)` fires `TimeoutError`. | Lock acquisition aborted. Coordinator catches error, **fails safely without firing uncoordinated request**. | Surfaces recoverable error: *"Session synchronization timed out. Please try again or re-authenticate."* Provides retry button. |
| **Ambiguous Refresh Network Failure** | Server rotated token in DB and set cookie, but network dropped before client received HTTP 200 response. Client holds old cookie. | Fetch throws network/timeout error during `/refresh`. | Initiating tab **strictly does not automatically retry** `/refresh` with old cookie. Treats session as unrecoverable, clears in-memory state, broadcasts `AUTH_SESSION_EXPIRED`, and redirects `/workspace` to `/auth/login`. | Preserves atomic single-use rotation and replay protection without grace periods. Learner sees: *"Your session expired or was interrupted by a network failure. Please log in again to continue."* Reauthentication restores a clean session. |
| **Backend Replay Detection** | Old, already-rotated refresh token presented (replay attack). | Backend `SELECT ... FOR UPDATE` detects `is_used = TRUE`. | Backend revokes all tokens in `family_id`, clears cookie, returns 401. Tab broadcasts `AUTH_SESSION_REVOKED`. | All listening tabs immediately clear in-memory state, set user to null, and redirect protected routes to `/auth/login`. |

---

### 4.6 Token Security & Storage Model

- **Access Token:**
  - Stateless JWT signed with `HS256`. Lifespan: **15 minutes**.
  - Stored **in-memory only** (in React AuthContext state).
  - **Never stored in `localStorage`, `sessionStorage`, or cookies.**
- **Stateless Access Token Validity & Logout Security Boundary:**
  - **Logout Revocation Scope:** Calling `POST /api/v1/auth/logout` revokes the entire refresh token family in PostgreSQL, clears the `HttpOnly` refresh cookie, and prompts all open browser tabs to discard their in-memory access tokens immediately via `BroadcastChannel`.
  - **Architectural Boundary:** Under the approved stateless JWT architecture, **logout permanently invalidates future refresh operations, but does NOT instantly invalidate an already-issued access token in a distributed sense**. An access token that was issued prior to logout remains cryptographically valid until its short 15-minute expiration (`exp`).
  - **Intentional Design Decision:** To maintain high performance and horizontal scalability, we **explicitly do NOT introduce a server-side token blacklist, distributed Redis cache, or per-request database lookup**. The short 15-minute lifespan strictly bounds this window without degrading API performance.
- **Refresh Token Lifecycle & Hashing:**
  - Plaintext: 64-character random string (`secrets.token_hex(32)`).
  - Database stores only the **SHA-256 hash** in `refresh_tokens.token_hash`. Plaintext is never persisted.
  - Stored in browser exclusively via `HttpOnly`, `SameSite=Lax`, `Secure` (production), `Path=/api/v1/auth`, host-only cookie.
- **Password Hashing:**
  - Direct implementation of **`argon2-cffi`** (`PasswordHasher(time_cost=3, memory_cost=65536, parallelism=4)`).

---

## 5. Deployment Safeguards, Canonical Origin & CSP Architecture

### 5.1 Content Security Policy (CSP) Delivery & Phase 8 Deferrals

1. **Development Environment CSP Delivery:**
   - In local development, CSP is injected directly into HTTP response headers by Vite's development server (`frontend/vite.config.ts`):
     ```typescript
     server: {
       headers: {
         'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self' http://localhost:8000 http://127.0.0.1:8000 ws://localhost:5173 ws://127.0.0.1:5173; frame-ancestors 'none';",
         'X-Content-Type-Options': 'nosniff',
         'X-Frame-Options': 'DENY',
         'Referrer-Policy': 'strict-origin-when-cross-origin'
       }
     }
     ```
   - **WebSocket Permission Consistency:** `connect-src` explicitly includes both `localhost` and `127.0.0.1` origins and WebSocket URLs (`ws://localhost:5173 ws://127.0.0.1:5173`), preventing Vite HMR connection failures.

2. **Phase 8 Production CSP Deferral (By Design):**
   - Production deployment headers (including dynamic nonce generation, edge CDN delivery, and HSTS preloading) are formally deferred to **Phase 8 (Production Deployment & Verification)**.
   - Injecting placeholder nonces during Phase 0 would break local development without providing security value.

### 5.2 Cryptographic Production JWT Secret Validation & Operator Responsibilities

1. **Application-Level Validation (Pydantic Settings):**
   - In production (`ENVIRONMENT=production`), the application strictly validates that `JWT_SECRET_KEY` is a **64-character hexadecimal string** (which decodes to exactly 32 bytes / 256 bits of cryptographic entropy).
   - Rejects missing keys, strings of length $
eq 64$, non-hexadecimal characters, and known insecure placeholders (e.g. `change-me`, `secret`, `0000000000000000000000000000000000000000000000000000000000000000`).

2. **Operator Generation Responsibility:**
   - The deployment operator generates the key using a cryptographically secure pseudorandom number generator (CSPRNG):
     `python -c "import secrets; print(secrets.token_hex(32))"` or `openssl rand -hex 32`

### 5.3 Canonical Frontend Origin & Host-Only Cookie Policy

- **Production Frontend:** `https://app.quriosity.com`
- **Production API:** `https://api.quriosity.com`
- **Host-Only Cookie Policy:** The refresh cookie is set strictly without a `Domain=` attribute. This creates a **host-only cookie** tied exclusively to `api.quriosity.com`, eliminating subdomain cookie tossing or hijacking vulnerabilities.
- **Symmetrical Cookie Attributes:** When setting or clearing `quriosity_refresh_token`, the server enforces:
  `Path=/api/v1/auth; HttpOnly; Secure; SameSite=Lax`

---

## 6. Health Checks: Liveness vs. Readiness

Quriosity cleanly separates liveness and readiness to prevent cascading restart failures during temporary database maintenance:

1. **Liveness Probe (`GET /api/v1/health/live`):**
   - Verifies that the FastAPI process is running and accepting HTTP requests.
   - **Strict Invariant:** Executes **zero database queries** and zero external network calls.
   - Always returns `200 OK` with payload:
     `{"status": "live", "timestamp": "2026-11-29T12:00:00Z"}`

2. **Readiness Probe (`GET /api/v1/health/ready`):**
   - Verifies that the application can service user traffic by executing a low-overhead probe (`SELECT 1`) against the Neon PostgreSQL pooled database.
   - Enforces a strict **2.0-second timeout**.
   - If database responds: returns `200 OK` with payload:
     `{"status": "ready", "database": "connected", "timestamp": "..."}`
   - If database query fails or times out: returns `503 Service Unavailable` with payload:
     `{"status": "not_ready", "database": "disconnected", "error": "Database probe timed out"}`

---

## 7. Public Routes, Feature Placeholders & Access Boundaries

### 7.1 Public Access Requirements
In accordance with `prd-agentic.md` FR-013 and `srs.md` SYS-FR-003, exactly **8 routes** are publicly accessible without authentication:
1. `/` (Public Landing Page & 7-Step Learning Loop)
2. `/learn` (Learning Academy Curriculum Overview)
3. `/studio` (Quantum Circuit Studio Sandbox)
4. `/code-lab` (Code Lab Editor Sandbox)
5. `/visualize` (Visualization Lab Sandbox)
6. `/mentor` (AI Quantum Mentor Sandbox)
7. `/auth/login` (Authentication Login)
8. `/auth/register` (Authentication Registration)

### 7.2 Protected Routes
- `/workspace` (My Workspace) is strictly protected. Navigating to `/workspace` without an active session immediately redirects the browser to `/auth/login?redirect=/workspace`.

### 7.3 Strict Placeholder Route Policy
No interactive feature routes will ever return 404 Not Found. Unimplemented Phase 1–7 modules render standard **Feature Placeholders** displaying the module name, learning objectives, and a badge indicating the phase in which it will be implemented.

---

## 8. Shared API Response Contract

All backend API endpoints return responses adhering to a unified JSON envelope:

```python
# backend/app/schemas/common.py
from pydantic import BaseModel, Field
from typing import Generic, TypeVar, Optional, Any
from datetime import datetime

T = TypeVar("T")

class ErrorDetail(BaseModel):
    code: str = Field(..., description="Machine-readable snake_case error code")
    message: str = Field(..., description="Human-readable error explanation")
    details: Optional[dict[str, Any]] = Field(None, description="Additional context or validation details")

class ResponseMeta(BaseModel):
    request_id: str = Field(..., description="Unique UUID request correlation ID")
    timestamp: datetime = Field(..., description="ISO 8601 UTC timestamp")

class ApiResponse(BaseModel, Generic[T]):
    data: Optional[T] = Field(None, description="Primary payload on success")
    meta: ResponseMeta = Field(..., description="Response metadata")
    error: Optional[ErrorDetail] = Field(None, description="Error detail on failure")
```

---

## 9. Dependency Verification Evidence & Environment Budget

### 9.1 Multi-Tier Verification Standards

Quriosity enforces a strict four-tier verification framework for all third-party dependencies:
- **Tier 1 (Host Audit & Pre-Implementation Evidence):** Static verification that target wheels, runtimes, and packages exist and install cleanly on the host environment (Python 3.14 / Node v24).
- **Tier 2 (Dependency Resolution & Lockfile Generation):** Formal dependency tree resolution during Phase 0 implementation.
- **Tier 3 (Automated Unit & Integration Test Execution):** Test suite execution passing in CI/local sandbox.
- **Tier 4 (End-to-End Build & Dev Server Execution):** Production build compilation (`npm run build`, `alembic upgrade head`) and running server health checks.

### 9.2 Host Audit & Tier 1 Evidence

An active host audit performed on the development environment confirmed:
- **Operating System:** Windows 11 AMD64
- **Python Runtime:** Python 3.14.7 AMD64
- **Node.js Runtime:** Node v24.20.0
- **Package Manager:** npm 11.19.0
- **Verified Compatibility:** Standardized on `argon2-cffi` and `PyJWT` for authentication, completely replacing legacy `passlib` which was broken by the removal of the standard-library `crypt` module in Python 3.13+.

### 9.3 Backend Dependencies (`backend/requirements.txt`)

```text
fastapi>=0.115.0,<0.116.0
uvicorn[standard]>=0.32.0,<0.33.0
pydantic>=2.10.0,<2.11.0
pydantic-settings>=2.6.0,<2.7.0
sqlalchemy>=2.0.36,<2.1.0
asyncpg>=0.30.0,<0.31.0
alembic>=1.14.0,<1.15.0
argon2-cffi>=23.1.0,<24.0.0
pyjwt[crypto]>=2.10.0,<2.11.0
httpx>=0.28.0,<0.29.0
python-dotenv>=1.0.1,<1.1.0
python-multipart>=0.0.12,<0.0.13
pytest>=8.3.0,<8.4.0
pytest-asyncio>=0.24.0,<0.25.0
```

### 9.4 Frontend Dependencies (`frontend/package.json`)

```json
{
  "name": "quriosity-frontend",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "lint": "eslint .",
    "preview": "vite preview",
    "test": "vitest",
    "test:e2e": "playwright test"
  },
  "dependencies": {
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "react-router-dom": "^7.2.0",
    "lucide-react": "^0.460.0",
    "clsx": "^2.1.1",
    "tailwind-merge": "^2.5.4"
  },
  "devDependencies": {
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "@vitejs/plugin-react": "^4.3.4",
    "typescript": "^5.6.3",
    "vite": "^6.0.1",
    "tailwindcss": "^3.4.15",
    "postcss": "^8.4.49",
    "autoprefixer": "^10.4.20",
    "vitest": "^2.1.5",
    "@playwright/test": "^1.50.0"
  }
}
```

### 9.5 Exact Backend Environment Variables (`.env.example`)

```bash
# Application Environment
ENVIRONMENT=development
PORT=8000
LOG_LEVEL=INFO
CORS_ORIGINS=["http://localhost:5173", "http://127.0.0.1:5173"]

# Neon PostgreSQL Database Configuration
# 1. Pooled Connection (FastAPI async engine - PgBouncer transaction pooler)
DATABASE_URL=postgresql+asyncpg://user:password@ep-sample-pooler-123456.us-east-2.aws.neon.tech/neondb?ssl=require

# 2. Direct Connection (Alembic migrations exclusively - Unpooled)
DIRECT_DATABASE_URL=postgresql+asyncpg://user:password@ep-sample-123456.us-east-2.aws.neon.tech/neondb?ssl=require

# Authentication & JWT Configuration
# In production, JWT_SECRET_KEY must be a 64-hexadecimal character string (decoding to 32 bytes).
# Operator generation: python -c "import secrets; print(secrets.token_hex(32))" or openssl rand -hex 32
JWT_SECRET_KEY=development_jwt_secret_key_placeholder_must_be_overridden_in_production
JWT_ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=15
REFRESH_TOKEN_EXPIRE_DAYS=7
COOKIE_SECURE=false

# Quantum Worker Boundary (Phase 0: Mock Interface Only)
WORKER_EXECUTION_ENABLED=false

# Rate Limiting & Quotas (Provisional)
RATE_LIMIT_PER_MINUTE=60
```

---

## 10. Requirement Traceability Matrix & Test Mapping

| Task / AC ID | Originating Document | Exact Section / Requirement | Planned Implementation | Verification Method & Category |
|---|---|---|---|---|
| **Task 0.1** | `start.md` §6, `architecture-implementation-plan.md` §3 | Modular repository structure; clean `.gitignore` | `backend/`, `frontend/`, `.gitignore`, `.env.example` | **Tier 1 Auditable Check:** `git status` & directory tree verification |
| **Task 0.2** | `prd-agentic.md` NFR-009, NFR-011; `srs.md` NFR-012 | Pydantic Settings, structured JSON logging, error envelopes | `backend/app/core/config.py`, `logging.py`, `errors.py` | **Tier 1 Automated Test:** `pytest backend/tests/test_config.py` |
| **Task 0.3** | `srs.md` SYS-FR-010; `architecture-decisions.md` ADR-002 | Neon dual-connection (pooled NullPool + direct); SQLAlchemy 2 async; Alembic | `backend/app/db/session.py`, `alembic/env.py`, `scripts/test_neon_connection.py` | **Tier 2 Integration Check:** `python -m scripts.test_neon_connection`, `pytest backend/tests/test_db_config.py` |
| **Task 0.4** | `prd-agentic.md` FR-010, FR-011; `srs.md` SYS-FR-010; ADR-002 | Argon2 hashing, PyJWT, atomic rotation, family replay revocation, SHA-256 token hashes, session-token sync endpoint (`POST /api/v1/auth/session-token`), uniform security policy across auth endpoints | `backend/app/core/security.py`, `api/v1/auth.py`, `models/token.py` | **Tier 2 & Tier 3 Automated Tests:** `pytest backend/tests/test_auth.py` (register, login, atomic refresh, ambiguous refresh rejection, session-token sync, origin verification, CSRF rejection, replay revocation, logout family revocation, concurrent race tests) |
| **Task 0.5** | `prd-agentic.md` FR-042; `srs.md` NFR-002; ADR-001, ADR-003 | Abstract worker interface; zero live subprocess execution | `backend/app/modules/simulation/worker_interface.py` | **Tier 1 Automated Test:** `pytest backend/tests/test_worker_interface.py` |
| **Task 0.6** | `architecture-implementation-plan.md` §12.1; `srs.md` §5.2 | Unified API envelope (`request_id`, ISO 8601 UTC timestamps, error details) | `backend/app/schemas/common.py`, `frontend/src/types/api.ts` | **Tier 1 Automated Test:** `pytest backend/tests/test_api_contract.py` |
| **Task 0.7** | `design.md` §3.2, §3.3; ADR-006 | PELAGIC design tokens (`--q-ink`, etc.), typography (Space Grotesk, DM Sans, IBM Plex Mono) | `frontend/src/styles/tokens.css`, `tailwind.config.ts`, `index.css` | **Tier 1 Automated Test:** `vitest frontend/tests/tokens.test.tsx` |
| **Task 0.8** | `prd-agentic.md` FR-002, FR-013; `srs.md` SYS-FR-002, SYS-FR-003, SYS-FR-014; `design.md` §4.2 | Responsive masthead, drawer, unauthenticated public placeholders for 8 routes; protected `/workspace`; Web Locks + BroadcastChannel auth coordinator with generation counter | `frontend/src/app/Masthead.tsx`, `Layout.tsx`, `routes.tsx`, `FeaturePlaceholder.tsx`, `auth/coordinator.ts` | **Tier 1 & Tier 4 Automated Tests:** `vitest frontend/tests/routes.test.tsx` & `playwright test tests/auth_multitab.spec.ts` |
| **Task 0.9** | `design.md` §5.1; `prd-agentic.md` FR-001; `srs.md` SYS-FR-001 | Public Landing Page, 7-step learning loop walkthrough, reduced-motion media query | `frontend/src/features/landing/LandingPage.tsx` | **Tier 1 Automated Test:** `vitest frontend/tests/landing.test.tsx` |
| **Task 0.10** | `prd-agentic.md` NFR-012; `srs.md` NFR-014 | Automated test suite for backend (Pytest), frontend (Vitest), live Vite development CSP integration check, Playwright browser test suite | `backend/tests/`, `frontend/tests/`, `scripts/verify_dev_headers.py`, `tests/` | **Tier 1-4 Checks:** `pytest backend/tests/`, `npm test`, `npx playwright test`, and `python scripts/verify_dev_headers.py` exit code 0 |
| **Task 0.11** | `start.md` §8; `phase-tracker.md` Phase 0 | Record real test evidence in phase tracker and execute cross-platform git secret audit | `docs/phase-tracker.md`, `scripts/audit_git_secrets.py` | **Tier 1 Auditable Check:** Phase tracker completion gate audit + AC-0.15 Python audit suite |

---

## 11. Confirmation of V1 Scope Exclusions

To prevent scope creep and maintain complete architectural discipline, the following features are **explicitly confirmed as excluded from Phase 0 and the entire V1 release**:
1. **Interactive Quizzes, MCQs & Flashcards:** Excluded. Learning is active and validated through hands-on circuit construction, not rote testing.
2. **Graded Assessments & Exams:** Excluded.
3. **Instructor Dashboards & Classroom Management:** Excluded. Quriosity V1 is a self-directed learner platform.
4. **Student Performance Analytics & Tracking:** Excluded beyond personal completion totals in My Workspace.
5. **Real Quantum Hardware Access (IBM Quantum, Rigetti, IonQ):** Excluded. V1 simulation is exclusively powered by Qiskit Aer running locally in isolated worker processes.
6. **Multi-Backend Quantum Providers (Braket, Cirq, Pennylane):** Excluded from V1.
7. **Real-Time Collaboration & Pair Programming:** Excluded.
8. **Public Social Feeds & Leaderboards:** Excluded.
9. **OAuth / Third-Party Social Logins:** Excluded. Authentication is strictly minimal and self-contained via FastAPI, Argon2, and PyJWT.

---

## 12. Verification Architecture & Acceptance Criteria

### 12.1 Five-Tiered Verification Framework

The Phase 0 implementation verification plan is structured into five distinct testing tiers to guarantee comprehensive coverage across unit boundaries, API contracts, database concurrency, real browser behavior, and manual developer workflows:

```
+---------------------------------------------------------------------------------+
|                    Tier 5: Manual Smoke Tests                                   |
|   Vite Fast Refresh State Retention | DevTools Cookie Attributes | UX Review    |
+---------------------------------------------------------------------------------+
                                      ^
+---------------------------------------------------------------------------------+
|                    Tier 4: Browser-Level Authentication Tests                   |
|   Playwright (Real Chromium/Firefox) | Multi-Tab Web Locks | Cookie Isolation   |
+---------------------------------------------------------------------------------+
                                      ^
+---------------------------------------------------------------------------------+
|                    Tier 3: Database Concurrency & Race Tests                    |
|   SQLAlchemy 2 Async / asyncpg | Row-Lock Contention | Family Replay Revocation |
+---------------------------------------------------------------------------------+
                                      ^
+---------------------------------------------------------------------------------+
|                    Tier 2: API Integration Tests                                |
|   FastAPI TestClient / httpx | Endpoint Contracts | CSRF & Origin Headers       |
+---------------------------------------------------------------------------------+
                                      ^
+---------------------------------------------------------------------------------+
|                    Tier 1: Isolated Unit Tests                                  |
|   Pytest (Backend Schemas, Argon2, JWT) | Vitest (Frontend Tokens & Routes)     |
+---------------------------------------------------------------------------------+
```

1. **Tier 1: Unit Tests (Isolated Component Logic):**
   - Backend Pydantic v2 schemas and validation models.
   - JWT encoding, claims validation (`exp`, `sub`), signature verification.
   - Argon2 password hashing and verification (`argon2-cffi`).
   - Frontend design token compilation and DOM CSS variable resolution.
   - FeaturePlaceholder component rendering across all public routes.

2. **Tier 2: API Integration Tests (FastAPI HTTP Contracts):**
   - User registration and login flows.
   - Refresh token rotation (`POST /api/v1/auth/refresh`).
   - Session-token bootstrap (`POST /api/v1/auth/session-token`).
   - Logout and cookie clearance (`POST /api/v1/auth/logout`).
   - Origin header validation (missing, invalid, exact allowlist).
   - Fetch Metadata handling (`Sec-Fetch-Mode`, `Sec-Fetch-Site`).
   - Custom header CSRF verification (`X-Requested-With`).
   - Liveness probe (`/live` executes zero DB queries).
   - Readiness probe (`/ready` queries DB with 2.0s timeout).

3. **Tier 3: Database Transaction & Concurrency Tests (PostgreSQL Row-Locking):**
   - Two concurrent refresh requests racing on the same token: verifies row lock serialization, atomic rotation of the winning transaction, and replay detection/family revocation on the losing transaction.
   - Concurrent refresh vs. logout race: verifies that regardless of lock order, the logout transaction revokes all family rows (including newly created child tokens), and a refresh can never create a usable token in a revoked family.
   - Unique constraint enforcement on `refresh_tokens.token_hash`.

4. **Tier 4: Browser-Level Authentication Tests (Playwright Automated Multi-Tab Suite):**
   - Real browser automation tests running against live frontend and backend instances:
     - User registration and login via UI forms.
     - Verification of host-only `HttpOnly`, `SameSite=Lax`, `Secure` cookie establishment.
     - Verification that `document.cookie` in frontend JavaScript cannot access the refresh cookie.
     - Credentialed API requests: verifies browser sends cookie when `credentials: "include"` is set.
     - Uncredentialed request rejection: verifies requests without credentials return 401.
     - Protected route navigation: `/workspace` allows authenticated access, redirects unauthenticated visitors to `/auth/login`.
     - Single-tab scheduled refresh token rotation.
     - New-tab session bootstrap: opening a secondary tab executes `/session-token` without advancing or rotating the token family.
     - Multi-tab scheduled refresh: Tab 1 acquires Web Lock, increments generation counter, broadcasts completion; Tab 2 waiting in lock queue observes incremented generation and executes lightweight `/session-token` synchronization.
     - Missed-broadcast recovery: a suspended tab wakes up, inspects `localStorage` generation, synchronizes via `/session-token`, and avoids redundant rotation.
     - Multi-tab logout synchronization: logging out in Tab 1 clears the cookie and broadcasts logout; Tab 2 immediately clears in-memory state and redirects to `/auth/login`.
     - Ambiguous refresh network drop: simulating network drop during `/refresh`, ensuring the browser clears state and displays recoverable error without retrying the old cookie.

5. **Tier 5: Manual Smoke Tests (Developer Environment Checklist):**
   - Vite Fast Refresh smoke test: editing a React component preserves local component state without full page reload.
   - DevTools Application tab inspection: verifying cookie flags (HttpOnly, Secure, SameSite=Lax, Domain matches host).
   - Interactive multi-tab sanity check: opening 3 tabs, verifying shared session, logging out from Tab 3, verifying Tabs 1 and 2 redirect to login.

> [!IMPORTANT]
> **Implementation Truthfulness Policy:** The verification procedures above represent the planned specification for Phase 0 implementation. **No tests have been executed or claimed as passed.** All test executions will take place strictly during Phase 0 implementation following owner authorization.

---

### 12.2 Acceptance Criteria Matrix

| ID | Criterion | Originating Requirement | Category | Verification Method |
|---|---|---|---|---|
| **AC-0.1** | Liveness probe `/api/v1/health/live` returns 200 without DB query | `srs.md` NFR-006 | **Tier 2 Automated Test** | `pytest backend/tests/test_health.py::test_liveness_probe` |
| **AC-0.2** | Readiness probe `/api/v1/health/ready` returns 200 when DB connected, 503 when disconnected | `srs.md` NFR-005, NFR-006 | **Tier 2 Automated Test** | `pytest backend/tests/test_health.py::test_readiness_probe` |
| **AC-0.3** | Dual Neon connection configured (pooled NullPool for app, direct for Alembic) | ADR-002 | **Tier 2 Integration Check** | `python -m scripts.test_neon_connection` & `pytest backend/tests/test_db_config.py` |
| **AC-0.4** | User registration and login succeed with Argon2 password hashing; plain text never persisted | `prd-agentic.md` FR-010 | **Tier 1 & 2 Automated Test** | `pytest backend/tests/test_auth.py::test_user_registration_and_login` |
| **AC-0.5** | Atomic refresh-token rotation and token family replay revocation succeed; ambiguous refresh failure rejects old token reuse without grace period | `prd-agentic.md` FR-010, NFR-001 | **Tier 2 & 3 Automated Test** | `pytest backend/tests/test_auth.py::test_refresh_token_atomic_rotation_and_replay` & `pytest backend/tests/test_concurrency.py` |
| **AC-0.6** | Multi-tab single-flight refresh coordination via Web Locks, BroadcastChannel, and generation counter; waiting tabs synchronize valid access tokens via `/session-token` without redundant rotation; uniform security policy enforced across cookie-setting (`/login`, `/register`) and cookie-authenticated (`/refresh`, `/session-token`, `/logout`) endpoints | ADR-002 | **Tier 2 & 4 Automated Test** | `vitest frontend/tests/auth_coordinator.test.ts` & `playwright test tests/auth_multitab.spec.ts` |
| **AC-0.7** | Logout clears refresh cookie and revokes all refresh tokens in family (`WHERE family_id = :family_id`); stateless access tokens remain bounded by short 15m expiration | `prd-agentic.md` FR-010 | **Tier 2 & 3 Automated Test** | `pytest backend/tests/test_auth.py::test_logout_family_revocation_and_stateless_boundary` |
| **AC-0.8** | Production configuration validation rejects `COOKIE_SECURE=false`, missing/malformed `JWT_SECRET_KEY`, non-hex string, length != 64 chars (decoded != 32 bytes), and known placeholders | `prd-agentic.md` NFR-011 | **Tier 1 Automated Test** | `pytest backend/tests/test_config.py::test_production_rejects_insecure_cookie_and_invalid_jwt_secret` |
| **AC-0.9** | Development CSP delivered via running Vite development server headers with consistent WebSocket permissions (`localhost` and `127.0.0.1`); HTTP headers and TCP listener reachability verified via automated script; Fast Refresh verified via manual smoke test | `design.md` §1.1 | **Tier 2 Check & Tier 5 Smoke Test** | `python scripts/verify_dev_headers.py` + Manual Fast Refresh Smoke Test |
| **AC-0.10** | Public access verified for all 8 routes (`/`, `/learn`, `/studio`, `/code-lab`, `/visualize`, `/mentor`, `/auth/login`, `/auth/register`) without credentials | `prd-agentic.md` FR-013, `srs.md` SYS-FR-003, SYS-FR-014 | **Tier 1 Automated Test** | `vitest frontend/tests/routes.test.tsx::test_unauthenticated_public_routes` |
| **AC-0.11** | Access to `/workspace` strictly requires authentication (redirects unauthenticated users to `/auth/login`) | `prd-agentic.md` FR-002, `srs.md` SYS-FR-010 | **Tier 1 & 4 Automated Test** | `vitest frontend/tests/routes.test.tsx` & `playwright test tests/auth_routes.spec.ts` |
| **AC-0.12** | Shared API envelope (`request_id`, `timestamp`, `error`) matches across frontend and backend | `architecture-implementation-plan.md` §12.1 | **Tier 1 Automated Test** | `pytest backend/tests/test_api_contract.py` |
| **AC-0.13** | Worker interface defines contract only; zero untrusted student code execution service exposed | ADR-001, ADR-003 | **Tier 1 Automated Test** | `pytest backend/tests/test_worker_interface.py` |
| **AC-0.14** | Frontend builds with Vite and renders landing page without console errors | `design.md` §1.1 | **Tier 4 Integration Check** | `npm run build` & Vitest |
| **AC-0.15** | Zero credentials or `.env` committed to Git (independent audit of tracked files, staged changes, database URL patterns, generic Neon hosts, and ignored local secret files) | `start.md` §11, NFR-011 | **Tier 1 Auditable Check** | `python scripts/audit_git_secrets.py` (defined in §12.3) |
| **AC-0.16** | Frontend-to-API cookie and CORS browser integration verified: credentials included, host-only cookie inaccessible to JS, exact origin allowed, credentials omitted yields 401 | ADR-002 | **Tier 4 Automated Test** | `playwright test tests/auth_browser_integration.spec.ts` |

---

### 12.3 Hardened Git Secret-Audit Specification (`scripts/audit_git_secrets.py`)

To strictly enforce ADR-002, `start.md` §11, and NFR-011 without reliance on fragile shell lookarounds, repository hygiene is enforced via a dedicated, cross-platform Python script (`scripts/audit_git_secrets.py`) adhering to all 10 audit requirements:

```python
# scripts/audit_git_secrets.py
import subprocess
import sys
import os
import re

def run_command(cmd):
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, check=True)
        return res.stdout
    except subprocess.CalledProcessError as e:
        print(f"FAIL: Git command failed ({' '.join(cmd)}): {e.stderr.strip()}", file=sys.stderr)
        sys.exit(1)

def audit_git_secrets():
    print("[1/5] Auditing Git-tracked files for forbidden environment or credential files...")
    tracked_files = run_command(["git", "ls-files"]).splitlines()
    
    # Prohibit root or nested .env files, allowing ONLY intentionally tracked .env.example
    env_pattern = re.compile(r"(^|/)\.env(\.(?!example$)[^/]+)?$")
    credential_pattern = re.compile(r"(^|/)(credentials\.json|id_rsa|id_ed25519|.*\.pem|.*\.key)$", re.IGNORECASE)
    
    forbidden_files = []
    for f in tracked_files:
        if env_pattern.search(f) and not f.endswith(".env.example"):
            forbidden_files.append(f)
        elif credential_pattern.search(f):
            forbidden_files.append(f)
            
    if forbidden_files:
        print(f"FAIL: Forbidden files tracked in Git: {forbidden_files}", file=sys.stderr)
        sys.exit(1)
    print("  -> PASS: Zero forbidden environment or credential files tracked in Git.")

    print("[2/5] Auditing Git-staged content independently for staged secrets...")
    staged_files = run_command(["git", "diff", "--cached", "--name-only"]).splitlines()
    for sf in staged_files:
        if env_pattern.search(sf) and not sf.endswith(".env.example"):
            print(f"FAIL: Forbidden environment file staged for commit: {sf}", file=sys.stderr)
            sys.exit(1)
    print("  -> PASS: Zero forbidden environment files staged for commit.")

    print("[3/5] Verifying local secret files are ignored by Git (.env, .env.*)...")
    # Test common local secret files across root and subdirectories
    test_ignored_paths = [
        ".env", ".env.local", ".env.production", ".env.staging",
        "backend/.env", "frontend/.env.local", "frontend/.env.production"
    ]
    for p in test_ignored_paths:
        res = subprocess.run(["git", "check-ignore", "-q", p])
        if res.returncode != 0:
            print(f"FAIL: Local secret file pattern is NOT ignored by Git: {p}", file=sys.stderr)
            sys.exit(1)
            
    # Verify .env.example is NOT ignored
    res_ex = subprocess.run(["git", "check-ignore", "-q", ".env.example"])
    if res_ex.returncode == 0:
        print("FAIL: .env.example is ignored by Git, but it MUST be tracked!", file=sys.stderr)
        sys.exit(1)
    print("  -> PASS: Local secret files correctly ignored; .env.example correctly tracked.")

    print("[4/5] Scanning tracked and staged content for real PostgreSQL credentials, Neon hosts, or JWT keys...")
    # Matches postgres://, postgresql://, postgresql+asyncpg:// containing credentials
    # Excludes documented dummy placeholders like 'user:password' or '<user>'
    pg_conn_regex = re.compile(r"postgres(ql(\+asyncpg)?)?://(?!user:password@|[^:]+:<password>@)[^ 	
"'>]+@[a-zA-Z0-9.-]+")
    
    # Generic Neon host regex: matches any *.neon.tech host, excluding documented dummy sample
    neon_host_regex = re.compile(r"(?!ep-sample-pooler-123456\.us-east-2\.aws\.neon\.tech)[a-z0-9-]+\.([a-z0-9-]+\.)*neon\.tech")
    
    private_key_regex = re.compile(r"BEGIN (RSA|EC|OPENSSH|DSA) PRIVATE KEY")
    jwt_secret_regex = re.compile(r"JWT_SECRET_KEY=[a-f0-9]{32,}")
    
    findings = []
    
    # 4A: Check tracked working-tree files
    for f in tracked_files:
        if not os.path.isfile(f):
            continue
        try:
            with open(f, "r", encoding="utf-8", errors="strict") as fh:
                content = fh.read()
        except UnicodeDecodeError:
            # Binary files are skipped safely
            continue
        except Exception as e:
            print(f"FAIL: Unreadable tracked file (fail-closed): {f} ({e})", file=sys.stderr)
            sys.exit(1)

        if pg_conn_regex.search(content):
            findings.append(f"{f}: Real PostgreSQL connection string detected")
        if neon_host_regex.search(content):
            findings.append(f"{f}: Real Neon host endpoint detected")
        if private_key_regex.search(content):
            findings.append(f"{f}: Private key detected")
        if f != ".env.example" and jwt_secret_regex.search(content):
            findings.append(f"{f}: Committed JWT secret detected")

    # 4B: Check staged content independently via git show :<path>
    for sf in staged_files:
        staged_content = run_command(["git", "show", f":{sf}"])
        if pg_conn_regex.search(staged_content):
            findings.append(f"STAGED:{sf}: Real PostgreSQL connection string detected")
        if neon_host_regex.search(staged_content):
            findings.append(f"STAGED:{sf}: Real Neon host endpoint detected")
        if private_key_regex.search(staged_content):
            findings.append(f"STAGED:{sf}: Private key detected")
        if sf != ".env.example" and jwt_secret_regex.search(staged_content):
            findings.append(f"STAGED:{sf}: Committed JWT secret detected")

    if findings:
        print("FAIL: Secrets detected in tracked or staged content (redacted):", file=sys.stderr)
        for fnd in findings:
            print(f"  - {fnd}", file=sys.stderr)
        sys.exit(1)
    print("  -> PASS: Zero real database credentials, Neon hosts, or JWT secrets detected.")

    print("[5/5] Auditing .env.example for dummy placeholder values only...")
    if os.path.exists(".env.example"):
        with open(".env.example", "r", encoding="utf-8") as fh:
            example_content = fh.read()
            if neon_host_regex.search(example_content):
                print("FAIL: .env.example contains real Neon host endpoint!", file=sys.stderr)
                sys.exit(1)
            if re.search(r"JWT_SECRET_KEY=[a-f0-9]{64}", example_content):
                print("FAIL: .env.example contains real 64-character hex secret!", file=sys.stderr)
                sys.exit(1)
    print("  -> PASS: .env.example contains exclusively dummy placeholder values.")
    print("All AC-0.15 Git audit checks PASSED.")

if __name__ == "__main__":
    audit_git_secrets()
```

#### Test Specifications for `scripts/audit_git_secrets.py`:

The audit script's reliability will be verified by a dedicated test suite (`backend/tests/test_git_audit.py`):
1. **Positive Detection Test:** Asserts that injecting dummy real credentials (e.g. `postgresql://admin:supersecret@my-cluster.neon.tech/db`) into a temporary tracked file triggers a non-zero exit code and reports the file path without printing the secret.
2. **Valid Exception Test:** Asserts that `.env.example` containing `ep-sample-pooler-123456.us-east-2.aws.neon.tech` passes cleanly.
3. **Staged-Only Secrets Test:** Asserts that staging a secret via `git add` triggers a failure even if the working tree copy has been reverted.
4. **Ignored Files Test:** Asserts that `.env`, `.env.local`, and `frontend/.env.local` are confirmed as ignored by Git.
5. **Fail-Closed Test:** Asserts that permission errors or unreadable files abort with an error code rather than silently passing.
6. **False-Positive Handling Test:** Asserts that standard documentation markdown and test files referencing generic schemas do not trigger false detections.

#### Cross-Platform Execution Commands:
- **Windows PowerShell:**
  ```powershell
  python scripts/audit_git_secrets.py
  ```
- **Unix / Bash:**
  ```bash
  python3 scripts/audit_git_secrets.py
  ```

---

### 12.4 Integration Verification Procedure for AC-0.9 (Running Vite Dev Server CSP & Smoke Test)

To satisfy AC-0.9 and eliminate false reporting, developers execute `scripts/verify_dev_headers.py`, which spawns the live Vite development server, validates security headers and socket connectivity, and terminates the process tree cleanly:

```python
# scripts/verify_dev_headers.py
import subprocess
import time
import urllib.request
import sys
import os
import signal
import socket

def verify_headers():
    print("[1/4] Pre-checking port 5173 availability...")
    s_pre = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    if s_pre.connect_ex(("127.0.0.1", 5173)) == 0:
        s_pre.close()
        print("FAIL: Port 5173 is already in use by another process.", file=sys.stderr)
        sys.exit(1)
    s_pre.close()

    print("[2/4] Spawning Vite development server from frontend directory...")
    # Use direct executable resolution without shell=True list ambiguity
    npm_cmd = "npm.cmd" if sys.platform == "win32" else "npm"
    proc = subprocess.Popen(
        [npm_cmd, "run", "dev", "--", "--port", "5173", "--host", "127.0.0.1"],
        cwd="frontend",
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL
    )
    
    try:
        print("Waiting for Vite dev server to bind to port 5173...")
        ready = False
        for _ in range(30):
            time.sleep(0.5)
            s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            if s.connect_ex(("127.0.0.1", 5173)) == 0:
                s.close()
                ready = True
                break
            s.close()

        if not ready:
            print("FAIL: Vite development server failed to start within 15 seconds.", file=sys.stderr)
            sys.exit(1)

        print("[3/4] Requesting http://127.0.0.1:5173 and inspecting security headers...")
        req = urllib.request.Request("http://127.0.0.1:5173")
        with urllib.request.urlopen(req, timeout=5) as resp:
            headers = {k.lower(): v for k, v in resp.headers.items()}
            
        csp = headers.get("content-security-policy", "")
        if not csp:
            print("FAIL: Content-Security-Policy header is missing!", file=sys.stderr)
            sys.exit(1)

        required_csp_tokens = [
            "default-src 'self'",
            "ws://localhost:5173",
            "ws://127.0.0.1:5173",
            "frame-ancestors 'none'"
        ]
        for token in required_csp_tokens:
            if token not in csp:
                print(f"FAIL: CSP missing required directive: {token}", file=sys.stderr)
                sys.exit(1)
        print("  -> PASS: Content-Security-Policy header verified with consistent WebSocket directives.")

        # Additional security headers
        assert headers.get("x-frame-options") == "DENY", "X-Frame-Options must be DENY"
        assert headers.get("x-content-type-options") == "nosniff", "X-Content-Type-Options must be nosniff"
        print("  -> PASS: X-Frame-Options and X-Content-Type-Options verified.")

        print("[4/4] Verifying TCP listener reachability on development port 5173...")
        s_verify = socket.create_connection(("127.0.0.1", 5173), timeout=2)
        s_verify.close()
        print("  -> PASS: TCP listener reachability verified on port 5173.")

        print("ALL DEV HEADER & LISTENER VERIFICATION CHECKS PASSED.")

    finally:
        print("Terminating Vite development server process tree...")
        if sys.platform == "win32":
            subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True)
        else:
            try:
                os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
            except Exception:
                proc.terminate()
        proc.wait()

if __name__ == "__main__":
    verify_headers()
```

#### Manual Fast Refresh & HMR Development Smoke Test Procedure:
In addition to the automated header and listener reachability check, developers execute the following manual smoke test during Phase 0 implementation:
1. Run `npm run dev` in `frontend/`.
2. Open `http://localhost:5173` in a desktop browser and open Browser DevTools Console.
3. Edit `frontend/src/features/landing/LandingPage.tsx` by changing a visible string (e.g. "Interactive Quantum Platform" to "Interactive Quantum Laboratory").
4. Observe that the browser updates the DOM instantly without a full page refresh, and DevTools console displays `[vite] hot updated: /src/features/landing/LandingPage.tsx`.

---

## 13. Unresolved Technical Decisions (Deferred by Design)

The following architectural topics are deliberately deferred to subsequent phases in accordance with product priorities:
1. **High-Concurrency Worker Task Queuing:** Phase 0 implements the abstract worker interface only. Distributed worker queuing (Celery/Redis/BullMQ) is deferred to **Phase 3 (Simulation Engine & Code Lab)**.
2. **Production Content Security Policy & Edge Deployment:** Static production build headers, nonce generation, and CDN edge termination are deferred to **Phase 8 (Production Deployment & Verification)**.
3. **Idempotent Refresh Recovery:** Client-generated refresh transaction tokens or server-side pre-commit caches to recover from ambiguous network drops are candidate optimizations for **Phase 8**.
4. **Sliding Window Refresh Session Expiration:** Absolute maximum session lifetimes (e.g. force re-login after 30 days regardless of refresh activity) are deferred to **Phase 8**.

---

**End of Phase 0 Implementation Plan (v1.11)**
