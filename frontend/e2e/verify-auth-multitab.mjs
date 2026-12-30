import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:5173';
const PREVIEW_URL = process.env.E2E_PREVIEW_URL ?? 'http://127.0.0.1:4173';
const SCREENSHOT_DIR = path.resolve(
  process.env.E2E_SCREENSHOT_DIR ?? '../docs/reports/QUR-P0F-001/screenshots',
);
const AXE_SCRIPT_PATH = path.resolve('node_modules/axe-core/axe.min.js');
const RUN_ID = process.env.E2E_RUN_ID ?? Date.now().toString(36);
const CHROME_PATH = process.env.E2E_CHROME_PATH || undefined;

const TEST_EMAIL = `p0f-e2e-${RUN_ID}@example.com`;
const TEST_NAME = 'Ada E2E';
const TEST_PASSWORD = 'QuantumE2EPassword2026!';

async function snap(page, filename) {
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, filename),
    fullPage: false,
  });
}

async function runBrowserAxe(page, label, { includeColorContrast = true } = {}) {
  await page.evaluate(async () => {
    const finiteAnims = document
      .getAnimations()
      .filter((a) => Number.isFinite(Number(a.effect?.getComputedTiming?.().endTime)));
    await Promise.allSettled(finiteAnims.map((a) => a.finished));
  });
  const hasAxe = await page.evaluate(() => Boolean(window.axe));
  if (!hasAxe) {
    await page.addScriptTag({ path: AXE_SCRIPT_PATH });
  }
  const results = await page.evaluate((checkContrast) => {
    const options = checkContrast ? {} : { rules: { 'color-contrast': { enabled: false } } };
    return window.axe.run(document, options);
  }, includeColorContrast);

  if (results.violations.length > 0) {
    const summary = results.violations
      .map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(',')).join(' | ')}`)
      .join('; ');
    throw new Error(`axe-core violations on ${label}: ${summary}`);
  }
}

async function assertNoHorizontalOverflow(page, route, width, height) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(120);
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert.ok(
    metrics.scrollWidth <= metrics.innerWidth,
    `Horizontal overflow on ${route} at ${width}x${height}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
  );
}

async function main() {
  await fs.mkdir(SCREENSHOT_DIR, { recursive: true });

  const launchOpts = {
    headless: true,
    args: ['--no-sandbox', '--disable-gpu'],
    ...(CHROME_PATH ? { executablePath: CHROME_PATH } : { channel: 'chrome' }),
  };

  const browser = await chromium.launch(launchOpts);
  const consoleErrors = [];
  const pageErrors = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });

    const authEvents = [];
    context.on('response', (res) => {
      if (res.url().includes('/api/v1/auth/')) {
        authEvents.push({ url: res.url(), status: res.status(), at: Date.now() });
      }
    });

    const tab1 = await context.newPage();
    tab1.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    tab1.on('pageerror', (err) => pageErrors.push(String(err)));

    // 1. Public landing page, Bloch sphere interaction, fonts, favicon, and real-browser axe
    await tab1.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    await tab1.getByRole('heading', { name: 'Explore the quantum world.' }).waitFor();
    await tab1.getByRole('link', { name: 'Sign in' }).waitFor();
    await runBrowserAxe(tab1, 'LandingPage (1440x900)');
    await snap(tab1, '01-landing-1440.png');

    // Interactive Bloch sphere transitions
    await tab1.getByRole('button', { name: /Select state \|−⟩/i }).click();
    await tab1.getByText('(-1, 0, 0)', { exact: true }).waitFor();
    await tab1.getByRole('button', { name: /Select state \|0⟩/i }).click();
    await tab1.getByText('(0, 0, 1)', { exact: true }).waitFor();

    const faviconHref = await tab1.locator('link[rel="icon"]').first().getAttribute('href');
    assert.ok(faviconHref, 'Expected favicon link tag');
    const faviconRes = await tab1.request.get(`${BASE_URL}${faviconHref}`);
    assert.equal(faviconRes.status(), 200, 'Expected favicon HTTP 200');

    const fonts = await tab1.evaluate(async () => {
      await document.fonts.ready;
      const h1 = document.querySelector('h1');
      const body = document.body;
      const mono = document.querySelector('code, .font-mono');
      return {
        loadedCount: Array.from(document.fonts).filter((f) => f.status === 'loaded').length,
        display: h1 ? getComputedStyle(h1).fontFamily : '',
        body: getComputedStyle(body).fontFamily,
        mono: mono ? getComputedStyle(mono).fontFamily : '',
      };
    });
    assert.ok(fonts.display.includes('Space Grotesk'));
    assert.ok(fonts.body.includes('DM Sans'));
    assert.ok(fonts.mono.includes('IBM Plex Mono'));
    assert.ok(fonts.loadedCount > 0);

    // Check all 9 viewports cleanly for overflow
    for (const [w, h] of [
      [320, 640],
      [360, 800],
      [393, 852],
      [768, 1024],
      [900, 700],
      [1280, 800],
      [1440, 900],
      [1920, 1080],
      [2560, 1600],
    ]) {
      await assertNoHorizontalOverflow(tab1, '/', w, h);
    }

    // Check mobile navigation drawer accessibility at 393x852
    await tab1.setViewportSize({ width: 393, height: 852 });
    await tab1.getByRole('button', { name: 'Open navigation menu' }).click();
    await tab1.getByRole('navigation', { name: 'Mobile navigation' }).waitFor();
    await runBrowserAxe(tab1, 'MobileNavigation drawer (393x852)');
    await snap(tab1, '06-mobile-nav-drawer-393.png');
    await tab1.keyboard.press('Escape');

    // Check 200% zoom reflow behavior (1440x900 display at 200% zoom = 720x450 CSS viewport)
    const zoomCtx = await browser.newContext({
      viewport: { width: 720, height: 450 },
      deviceScaleFactor: 2,
    });
    const zoomPage = await zoomCtx.newPage();
    await zoomPage.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    await assertNoHorizontalOverflow(zoomPage, '/ (200% zoom reflow)', 720, 450);
    await zoomPage.goto(`${BASE_URL}/auth/login`, { waitUntil: 'networkidle' });
    await assertNoHorizontalOverflow(zoomPage, '/auth/login (200% zoom reflow)', 720, 450);
    await zoomCtx.close();

    await tab1.setViewportSize({ width: 1440, height: 900 });

    // 2. Public route boundaries & /__health DB ready screenshot
    for (const publicRoute of ['/learn', '/studio', '/code-lab', '/visualize', '/mentor']) {
      await tab1.goto(`${BASE_URL}${publicRoute}`, { waitUntil: 'networkidle' });
      assert.equal(new URL(tab1.url()).pathname, publicRoute);
      await tab1.getByRole('heading', { level: 1 }).waitFor();
    }

    await tab1.goto(`${BASE_URL}/unknown-route-404`, { waitUntil: 'networkidle' });
    await tab1.getByRole('heading', { name: 'Page unavailable' }).waitFor();

    await tab1.goto(`${BASE_URL}/__health`, { waitUntil: 'networkidle' });
    await tab1.getByText('Database ready').waitFor({ timeout: 15000 });
    await snap(tab1, '08-dev-health-db-ready-1440.png');

    await tab1.goto(`${BASE_URL}/__design`, { waitUntil: 'networkidle' });
    await tab1.getByRole('heading', { name: 'Quriosity Design System' }).waitFor();

    // 3. Unauthenticated /workspace -> /auth/login redirect + Login & Register axe checks
    await tab1.goto(`${BASE_URL}/workspace`, { waitUntil: 'networkidle' });
    await tab1.getByRole('heading', { name: /Sign in to Quriosity/i }).waitFor();
    assert.ok(tab1.url().includes('/auth/login'));
    await runBrowserAxe(tab1, 'LoginPage (1440x900)');
    await snap(tab1, '02-login-1440.png');

    await assertNoHorizontalOverflow(tab1, '/auth/login', 320, 640);
    await snap(tab1, '07-auth-responsive-320.png');
    await tab1.setViewportSize({ width: 1440, height: 900 });

    await tab1.getByRole('link', { name: /Create an account/i }).click();
    await tab1.getByRole('heading', { name: /Create your Quriosity account/i }).waitFor();
    await runBrowserAxe(tab1, 'RegisterPage (1440x900)');
    await snap(tab1, '03-register-1440.png');

    // 4. Register synthetic user -> lands on /workspace
    await tab1.getByLabel(/Display name/i).fill(TEST_NAME);
    await tab1.getByLabel(/Email address/i).fill(TEST_EMAIL);
    await tab1
      .getByLabel(/^Password/i, { exact: false })
      .first()
      .fill(TEST_PASSWORD);
    await tab1
      .getByLabel(/Confirm password/i, { exact: false })
      .first()
      .fill(TEST_PASSWORD);
    await tab1.getByRole('button', { name: /Create account/i }).click();

    await tab1.getByRole('heading', { name: `Welcome, ${TEST_NAME}` }).waitFor({ timeout: 15000 });
    assert.equal(new URL(tab1.url()).pathname, '/workspace');
    await runBrowserAxe(tab1, 'WorkspacePage (1440x900)');
    await snap(tab1, '04-workspace-auth-1440.png');

    // Verify account menu accessible-name & label-content-name-mismatch passes cleanly in Chromium!
    await tab1.getByRole('button', { name: `Account menu for ${TEST_NAME}` }).click();
    await tab1.getByRole('dialog').waitFor();
    await runBrowserAxe(tab1, 'Authenticated Account Menu Popover (1440x900)');
    await snap(tab1, '05-account-menu-open-1440.png');
    await tab1.keyboard.press('Escape');

    // 5. Open Tab 2 simultaneously -> verifies shared session via /session-token (0 extra refreshes)
    const tab2 = await context.newPage();
    tab2.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    tab2.on('pageerror', (err) => pageErrors.push(String(err)));

    await tab2.goto(`${BASE_URL}/workspace`, { waitUntil: 'networkidle' });
    await tab2.getByRole('heading', { name: `Welcome, ${TEST_NAME}` }).waitFor({ timeout: 15000 });

    // 6. GENUINE AUTOMATIC MULTI-TAB REFRESH TEST:
    // FastAPI started with DEV_ACCESS_TOKEN_TTL_SECONDS=12 -> background scheduler triggers ~8s after login.
    const markIndex = authEvents.length;
    const waitForRefresh200 = Promise.any([
      tab1.waitForResponse(
        (res) => res.url().endsWith('/api/v1/auth/refresh') && res.status() === 200,
        { timeout: 15000 },
      ),
      tab2.waitForResponse(
        (res) => res.url().endsWith('/api/v1/auth/refresh') && res.status() === 200,
        { timeout: 15000 },
      ),
    ]);
    const waitForSync200 = Promise.any([
      tab1.waitForResponse(
        (res) => res.url().endsWith('/api/v1/auth/session-token') && res.status() === 200,
        { timeout: 15000 },
      ),
      tab2.waitForResponse(
        (res) => res.url().endsWith('/api/v1/auth/session-token') && res.status() === 200,
        { timeout: 15000 },
      ),
    ]);
    await Promise.all([waitForRefresh200, waitForSync200]);
    await tab1.waitForTimeout(600);
    const windowEvents = authEvents.slice(markIndex);

    const refresh200 = windowEvents.filter(
      (e) => e.url.endsWith('/api/v1/auth/refresh') && e.status === 200,
    );
    const refreshErrors = windowEvents.filter(
      (e) => e.url.endsWith('/api/v1/auth/refresh') && e.status >= 400,
    );
    const sync200 = windowEvents.filter(
      (e) => e.url.endsWith('/api/v1/auth/session-token') && e.status === 200,
    );

    assert.ok(
      refresh200.length >= 1 && refresh200.length <= 2,
      `Expected automatic coordinated refresh across 2 tabs (1..2 rotations), saw ${refresh200.length}`,
    );
    assert.equal(
      refreshErrors.length,
      0,
      `Expected zero replay/401 errors during multi-tab auto-refresh, saw ${refreshErrors.length}`,
    );
    assert.ok(
      sync200.length >= 1,
      `Expected waiting tab to synchronize via /session-token after broadcast, saw ${sync200.length}`,
    );

    // Both Tab 1 and Tab 2 remain authenticated cleanly on /workspace!
    await tab1.getByRole('heading', { name: `Welcome, ${TEST_NAME}` }).waitFor();
    await tab2.getByRole('heading', { name: `Welcome, ${TEST_NAME}` }).waitFor();
    await tab2.bringToFront();
    await snap(tab2, '09-multitab-auto-refresh-synced-1440.png');

    // Verify cookies & Web Storage invariants after auto-refresh
    const browserCookies = await context.cookies();
    const refreshCookie = browserCookies.find((c) => c.name === 'quriosity_refresh_token');
    assert.ok(refreshCookie && refreshCookie.httpOnly && refreshCookie.sameSite === 'Lax');

    const storageAudit = await tab1.evaluate(async () => {
      const ls = JSON.stringify(window.localStorage);
      const ss = JSON.stringify(window.sessionStorage);
      const dbs = window.indexedDB?.databases ? await window.indexedDB.databases() : [];
      return {
        documentCookie: document.cookie,
        localStorage: ls,
        sessionStorage: ss,
        gen: window.localStorage.getItem('auth_refresh_generation'),
        dbNames: dbs.map((d) => d.name),
      };
    });
    assert.ok(!storageAudit.documentCookie.includes('quriosity_refresh_token'));
    assert.ok(!storageAudit.localStorage.includes('eyJ'));
    assert.ok(!storageAudit.localStorage.includes('access_token'));
    assert.ok(!storageAudit.localStorage.includes('refresh_token'));
    assert.equal(storageAudit.sessionStorage, '{}');
    assert.equal(storageAudit.dbNames.length, 0);
    assert.ok(Number(storageAudit.gen) >= 2);

    // 7. Logout in Tab 1 -> Tab 2 updates immediately without reload, and reload stays logged out
    await tab1.bringToFront();
    await tab1.getByRole('button', { name: `Account menu for ${TEST_NAME}` }).click();
    const pop = tab1.getByRole('dialog');
    await pop.waitFor();
    await pop.getByRole('button', { name: 'Sign out' }).click();
    await tab1.getByRole('heading', { name: /Sign in to Quriosity/i }).waitFor({ timeout: 15000 });

    await tab2.bringToFront();
    await tab2.getByRole('heading', { name: /Sign in to Quriosity/i }).waitFor({ timeout: 10000 });
    await tab2.getByText(/You were signed out in another tab/i).waitFor({ timeout: 5000 });
    await snap(tab2, '10-logged-out-tab2-redirect-1440.png');

    await tab2.reload({ waitUntil: 'networkidle' });
    await tab2.getByRole('heading', { name: /Sign in to Quriosity/i }).waitFor();
    await tab2.goto(`${BASE_URL}/workspace`, { waitUntil: 'networkidle' });
    await tab2.getByRole('heading', { name: /Sign in to Quriosity/i }).waitFor();

    // 8. Refresh network failure (abort) must NOT automatically retry /refresh in real browser
    const netFailCtx = await browser.newContext();
    const netPage = await netFailCtx.newPage();
    await netPage.goto(`${BASE_URL}/auth/login`, { waitUntil: 'networkidle' });
    await netPage.getByLabel(/Email address/i).fill(TEST_EMAIL);
    await netPage
      .getByLabel(/^Password/i, { exact: false })
      .first()
      .fill(TEST_PASSWORD);
    await netPage.getByRole('button', { name: /Sign in/i }).click();
    await netPage
      .getByRole('heading', { name: `Welcome, ${TEST_NAME}` })
      .waitFor({ timeout: 15000 });

    let abortedRefreshAttempts = 0;
    await netPage.route('**/api/v1/auth/refresh', (route) => {
      abortedRefreshAttempts += 1;
      void route.abort('failed');
    });
    await netPage
      .getByRole('heading', { name: /Sign in to Quriosity/i })
      .waitFor({ timeout: 15000 });
    await netPage.waitForTimeout(500);
    assert.equal(
      abortedRefreshAttempts,
      1,
      `Expected strict single-attempt fail-closed on network abort, got ${abortedRefreshAttempts}`,
    );
    await netFailCtx.close();

    // 9. Unsupported Web Locks fallback safety (must NOT send uncoordinated /refresh)
    const noLockCtx = await browser.newContext();
    await noLockCtx.addInitScript(() => {
      Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true });
    });
    const noLockPage = await noLockCtx.newPage();
    let uncoordinatedRefreshCalls = 0;
    noLockPage.on('request', (req) => {
      if (req.url().endsWith('/api/v1/auth/refresh')) {
        uncoordinatedRefreshCalls += 1;
      }
    });
    await noLockPage.goto(`${BASE_URL}/auth/login`, { waitUntil: 'networkidle' });
    await noLockPage.getByLabel(/Email address/i).fill(TEST_EMAIL);
    await noLockPage
      .getByLabel(/^Password/i, { exact: false })
      .first()
      .fill(TEST_PASSWORD);
    await noLockPage.getByRole('button', { name: /Sign in/i }).click();
    await noLockPage
      .getByRole('heading', { name: `Welcome, ${TEST_NAME}` })
      .waitFor({ timeout: 15000 });
    await noLockPage
      .getByRole('heading', { name: /Sign in to Quriosity/i })
      .waitFor({ timeout: 15000 });
    assert.equal(uncoordinatedRefreshCalls, 0, 'Must never call /refresh when Web Locks missing');
    await noLockCtx.close();

    // 10. Production Vite preview exclusions + real browser performance metrics
    let perfMetrics = null;
    if (PREVIEW_URL) {
      const previewCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const previewPage = await previewCtx.newPage();
      await previewPage.addInitScript(() => {
        window.__qPerf = { lcpMs: null, cls: 0, longTasks: 0 };
        new PerformanceObserver((list) => {
          const entries = list.getEntries();
          const last = entries[entries.length - 1];
          if (last) window.__qPerf.lcpMs = Math.round(last.startTime * 100) / 100;
        }).observe({ type: 'largest-contentful-paint', buffered: true });
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            if (!e.hadRecentInput) window.__qPerf.cls += e.value;
          }
        }).observe({ type: 'layout-shift', buffered: true });
        try {
          new PerformanceObserver((list) => {
            window.__qPerf.longTasks += list.getEntries().length;
          }).observe({ type: 'longtask', buffered: true });
        } catch {
          // longtask unsupported fallback
        }
      });

      await previewPage.goto(`${PREVIEW_URL}/`, { waitUntil: 'networkidle' });
      await previewPage.waitForTimeout(400);
      perfMetrics = await previewPage.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0];
        const paints = performance.getEntriesByType('paint');
        const fcp = paints.find((p) => p.name === 'first-contentful-paint');
        return {
          domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd * 100) / 100 : null,
          loadEventMs: nav ? Math.round(nav.loadEventEnd * 100) / 100 : null,
          fcpMs: fcp ? Math.round(fcp.startTime * 100) / 100 : null,
          lcpMs: window.__qPerf.lcpMs,
          cls: Math.round(window.__qPerf.cls * 10000) / 10000,
          longTasks: window.__qPerf.longTasks,
        };
      });

      for (const devRoute of ['/__design', '/__health']) {
        await previewPage.goto(`${PREVIEW_URL}${devRoute}`, { waitUntil: 'domcontentloaded' });
        await previewPage
          .getByRole('heading', { name: 'Page unavailable' })
          .waitFor({ timeout: 10000 });
      }
      await previewCtx.close();
    }

    assert.equal(pageErrors.length, 0, `Uncaught page errors: ${pageErrors.join('; ')}`);
    const unexpectedConsole = consoleErrors.filter((msg) => !msg.includes('401 (Unauthorized)'));
    assert.equal(
      unexpectedConsole.length,
      0,
      `Unexpected console errors: ${unexpectedConsole.join('; ')}`,
    );

    console.log(
      JSON.stringify(
        {
          status: 'PASS',
          runId: RUN_ID,
          trackedSyntheticEmail: TEST_EMAIL,
          screenshotsCaptured: 10,
          autoRefreshRotations: refresh200.length,
          autoSyncCalls: sync200.length,
          abortedRefreshAttempts,
          uncoordinatedRefreshCalls,
          authEndpointRequests: authEvents.length,
          fonts,
          perfMetrics,
        },
        null,
        2,
      ),
    );
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
