import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:5173';
const PREVIEW_URL = process.env.E2E_PREVIEW_URL || '';
const UNPUBLISHED_SLUG = process.env.E2E_UNPUBLISHED_LESSON_SLUG || '';
const SCREENSHOT_DIR = path.resolve(
  process.env.E2E_SCREENSHOT_DIR ?? '../docs/reports/QUR-P1-001/screenshots',
);
const CHROME_PATH = process.env.E2E_CHROME_PATH || undefined;
const USER_A_EMAIL = process.env.E2E_USER_A_EMAIL ?? `p1-e2e-a-${Date.now()}@example.com`;
const USER_B_EMAIL = process.env.E2E_USER_B_EMAIL ?? `p1-e2e-b-${Date.now()}@example.com`;
const PASSWORD = process.env.E2E_PASSWORD ?? 'QuantumAcademy2026!';

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

async function shot(page, name) {
  const full = path.join(SCREENSHOT_DIR, name);
  await page.screenshot({ path: full, fullPage: true });
  return full;
}

async function runAxe(page, label) {
  await page.addScriptTag({ content: axeSource });
  const results = await page.evaluate(async () => {
    return window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] },
    });
  });
  const criticalOrSerious = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious',
  );
  if (criticalOrSerious.length > 0) {
    console.error(
      `AXE [${label}] serious/critical violations:`,
      JSON.stringify(
        criticalOrSerious.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          nodes: v.nodes.length,
        })),
      ),
    );
    throw new Error(`Axe accessibility failed on ${label} (${criticalOrSerious.length} issues)`);
  }
  console.log(
    `AXE [${label}]: PASS (${results.violations.length} minor/moderate, 0 serious/critical)`,
  );
  return results.violations.length;
}

async function checkNoHorizontalOverflow(page, label, width) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  if (overflow.scrollWidth > overflow.clientWidth + 2) {
    throw new Error(
      `Horizontal overflow on ${label} at ${width}px: scrollWidth=${overflow.scrollWidth} > clientWidth=${overflow.clientWidth}`,
    );
  }
  console.log(
    `OVERFLOW [${label} @ ${width}px]: OK (${overflow.scrollWidth}/${overflow.clientWidth})`,
  );
  return { label, width, scrollWidth: overflow.scrollWidth, clientWidth: overflow.clientWidth };
}

async function main() {
  const launchOpts = { headless: true };
  if (CHROME_PATH) {
    launchOpts.executablePath = CHROME_PATH;
  }

  const browser = await chromium.launch(launchOpts);
  const consoleErrors = [];
  const failedRequests = [];
  let expectingSimulated503 = false;

  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.setDefaultNavigationTimeout(60000);

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Ignore expected 401/404/503 probes we intentionally trigger.
        if (
          !text.includes('401') &&
          !text.includes('404') &&
          !text.includes('503') &&
          !text.includes('Failed to load resource')
        ) {
          consoleErrors.push(text);
        }
      }
    });
    page.on('response', (res) => {
      if (res.status() >= 500 && !expectingSimulated503) {
        failedRequests.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Open landing page & navigate to Learning Academy
    page.on('response', async (res) => {
      if (res.url().includes('/api/v1/')) {
        console.log(`API ${res.status()} ${res.url()}`);
      }
    });
    page.on('requestfailed', (req) => {
      console.log(`REQ FAILED ${req.url()} -> ${req.failure()?.errorText}`);
    });
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'Learn' })
      .click();
    await page
      .getByRole('heading', { name: 'Quantum Learning Academy' })
      .waitFor({ timeout: 15000 });
    try {
      await page
        .getByRole('heading', { name: 'Quantum Computing Fundamentals' })
        .waitFor({ timeout: 15000 });
    } catch (e) {
      await shot(page, 'DEBUG-learn-failed.png');
      const txt = await page.locator('main').innerText();
      console.log('DEBUG /learn main text:', txt);
      throw e;
    }
    await shot(page, '01-catalogue-1440x900.png');
    await runAxe(page, '/learn');

    // 2. Keyboard navigation + search/filter check
    const advBtn = page.getByRole('button', { name: 'Advanced' });
    await advBtn.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Advanced Quantum Computing' }).waitFor();
    await page.getByRole('button', { name: 'All levels' }).click();

    // 3. Open Course Overview
    await page.getByRole('link', { name: 'Quantum Computing Fundamentals' }).click();
    await page.getByRole('heading', { name: 'Course Syllabus' }).waitFor({ timeout: 15000 });
    await shot(page, '02-course-overview-1440x900.png');
    await runAxe(page, '/learn/quantum-computing-fundamentals');

    // 4. Open Lesson as public visitor (Superposition with KaTeX + interactive demo)
    await page
      .getByRole('link', { name: /Superposition/i })
      .first()
      .click();
    await page
      .getByRole('heading', { name: 'Superposition', exact: true, level: 1 })
      .waitFor({ timeout: 20000 });
    // Verify KaTeX rendered
    await page.locator('.katex').first().waitFor({ timeout: 10000 });
    const katexCount = await page.locator('.katex').count();
    if (katexCount < 2) {
      throw new Error(`Expected KaTeX elements on Superposition lesson, found ${katexCount}`);
    }
    console.log(`KATEX [Superposition]: rendered ${katexCount} expressions`);
    // Interact with Superposition & Measurement demo
    await page.getByRole('button', { name: '|−⟩' }).click();
    await page.getByRole('button', { name: 'Sample 200 shots' }).click();
    await page.getByText(/Illustrative Z-basis sample/i).waitFor();
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, '03-lesson-superposition-1440x900.png');
    await runAxe(page, '/learn/quantum-computing-fundamentals/superposition');

    // 5. Navigate to next lesson and initiate progress saving via Sign-In return link
    await page.getByRole('link', { name: /Sign in to save progress/i }).click();
    await page.waitForURL(/\/auth\/login\?next=/);
    await page.getByRole('link', { name: /Create an account/i }).click();
    await page.waitForURL(/\/auth\/register\?next=/);

    // 6. Register synthetic User A and confirm return to original lesson
    await page.locator('input[name="displayName"]').fill('Phase One Learner A');
    await page.locator('input[name="email"]').fill(USER_A_EMAIL);
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.locator('input[name="confirmPassword"]').fill(PASSWORD);
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL(/\/learn\/quantum-computing-fundamentals\/superposition/, {
      timeout: 25000,
    });
    await page.getByRole('button', { name: 'Mark lesson complete' }).waitFor({ timeout: 15000 });
    console.log('AUTH RETURN: Returned to original lesson after registration');

    // 7. Test completion network failure -> never marks complete -> recover cleanly
    expectingSimulated503 = true;
    await page.route('**/api/v1/lessons/**/completion', (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          data: null,
          meta: { request_id: 'e2e-comp-fail', timestamp: '2026-12-28T00:00:00Z' },
          error: { code: 'DATABASE_UNAVAILABLE', message: 'Temporary save error.' },
        }),
      }),
    );
    await page.getByRole('button', { name: 'Mark lesson complete' }).click();
    await page.getByText('Could not update completion').waitFor({ timeout: 10000 });
    const stillIncomplete = await page
      .getByRole('button', { name: 'Mark lesson complete' })
      .isVisible();
    if (!stillIncomplete) {
      throw new Error('Lesson falsely appeared completed after failed PUT request!');
    }
    await page.unroute('**/api/v1/lessons/**/completion');
    expectingSimulated503 = false;

    // Mark lesson complete, refresh, verify persistence
    await page.getByRole('button', { name: 'Mark lesson complete' }).click();
    await page.getByRole('button', { name: 'Completed' }).waitFor({ timeout: 15000 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, '04-lesson-completed-1440x900.png');

    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Completed' }).waitFor({ timeout: 15000 });
    console.log('PERSISTENCE: Lesson completion failure stayed safe & completion survived refresh');

    // 8. Navigate to Fundamental Quantum Gates, test Gate Explorer H->Z->H, mark complete
    await page
      .getByRole('link', { name: /Fundamental Quantum Gates/i })
      .first()
      .click();
    await page
      .getByRole('heading', { name: 'Fundamental Quantum Gates', exact: true, level: 1 })
      .waitFor({ timeout: 20000 });
    await page.getByRole('button', { name: /Apply H gate/i }).click();
    await page.getByRole('button', { name: /Apply Z gate/i }).click();
    await page.getByRole('button', { name: /Apply H gate/i }).click();
    await page.getByText(/turned the invisible Z phase flip/i).waitFor();
    await page.getByRole('button', { name: 'Mark lesson complete' }).click();
    await page.getByRole('button', { name: 'Completed' }).waitFor({ timeout: 15000 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, '05-gate-explorer-1440x900.png');

    // 9. Verify Bell state Entanglement demo
    await page.goto(`${BASE_URL}/learn/quantum-systems-and-algorithms/entanglement`, {
      waitUntil: 'networkidle',
    });
    await page
      .getByRole('heading', { name: 'Entanglement', exact: true, level: 1 })
      .waitFor({ timeout: 20000 });
    await page.getByRole('button', { name: 'X⊗X' }).click();
    await page.getByRole('button', { name: '|Φ⁻⟩' }).click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, '06-entanglement-demo-1440x900.png');

    // 10. Check Workspace totals (2 / 16 lessons, 0 / 3 courses)
    await page.goto(`${BASE_URL}/workspace`, { waitUntil: 'networkidle' });
    await page.getByText('2 / 16').waitFor({ timeout: 15000 });
    await page.getByText('0 / 3').waitFor({ timeout: 15000 });
    await shot(page, '07-workspace-progress-1440x900.png');
    await runAxe(page, '/workspace');

    // 11. Logout and login again -> confirm restored progress
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.waitForURL(/\/auth\/login/, { timeout: 15000 });
    await page.locator('input[name="email"]').fill(USER_A_EMAIL);
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL(/\/workspace/, { timeout: 25000 });
    await page.getByText('2 / 16').waitFor({ timeout: 20000 });
    console.log('LOGOUT/LOGIN: Restored exact 2 / 16 progress totals');

    // 12. Verify cross-user isolation with fresh context (User B sees 0 / 16)
    const ctxB = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const pageB = await ctxB.newPage();
    pageB.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!text.includes('401') && !text.includes('Failed to load resource')) {
          consoleErrors.push(`[ctxB] ${text}`);
        }
      }
    });
    pageB.on('response', (res) => {
      if (res.status() >= 500) {
        failedRequests.push(`[ctxB] ${res.status()} ${res.url()}`);
      }
    });
    await pageB.goto(`${BASE_URL}/auth/register`, { waitUntil: 'networkidle' });
    await pageB.locator('input[name="displayName"]').fill('Phase One Learner B');
    await pageB.locator('input[name="email"]').fill(USER_B_EMAIL);
    await pageB.locator('input[name="password"]').fill(PASSWORD);
    await pageB.locator('input[name="confirmPassword"]').fill(PASSWORD);
    await pageB.locator('form button[type="submit"]').click();
    await pageB.waitForURL(/\/workspace/, { timeout: 25000 });
    await pageB.getByText('0 / 16').waitFor({ timeout: 20000 });
    console.log('ISOLATION: User B correctly sees 0 / 16 (zero leakage from User A)');
    await ctxB.close();

    // 13. Simulated backend failure & recovery on /learn
    expectingSimulated503 = true;
    await page.route('**/api/v1/courses', (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          data: null,
          meta: { request_id: 'e2e-fail', timestamp: '2026-12-27T00:00:00Z' },
          error: { code: 'DATABASE_UNAVAILABLE', message: 'Temporary simulated outage.' },
        }),
      }),
    );
    await page.goto(`${BASE_URL}/learn`, { waitUntil: 'networkidle' });
    await page.getByText('Could not load courses').waitFor({ timeout: 15000 });
    await page.unroute('**/api/v1/courses');
    expectingSimulated503 = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await page
      .getByRole('heading', { name: 'Quantum Computing Fundamentals' })
      .waitFor({ timeout: 15000 });
    console.log('RECOVERY: Recovered cleanly from simulated 503 outage');

    // 14. Invalid course, invalid lesson, and seeded unpublished lesson return clear 404 states
    await page.goto(`${BASE_URL}/learn/does-not-exist-course-999`, {
      waitUntil: 'networkidle',
    });
    await page.getByText('Course not found').waitFor({ timeout: 15000 });

    await page.goto(`${BASE_URL}/learn/quantum-computing-fundamentals/does-not-exist-999`, {
      waitUntil: 'networkidle',
    });
    await page.getByText('Lesson not found').waitFor({ timeout: 15000 });

    if (UNPUBLISHED_SLUG) {
      await page.goto(`${BASE_URL}/learn/quantum-computing-fundamentals/${UNPUBLISHED_SLUG}`, {
        waitUntil: 'networkidle',
      });
      await page.getByText('Lesson not found').waitFor({ timeout: 15000 });
      console.log(
        `UNPUBLISHED: Confirmed unpublished lesson ${UNPUBLISHED_SLUG} is inaccessible (404)`,
      );
    }

    // 15. Responsive viewport sweep (7 required widths) + mobile button visibility assertion
    const viewports = [
      { width: 1440, height: 900 },
      { width: 1280, height: 800 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
      { width: 375, height: 812 },
      { width: 320, height: 640 },
    ];
    const overflowChecks = [];
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      await page.goto(`${BASE_URL}/learn/quantum-computing-fundamentals/superposition`, {
        waitUntil: 'networkidle',
      });
      await page.evaluate(() => window.scrollTo(0, 0));
      overflowChecks.push(await checkNoHorizontalOverflow(page, 'Superposition Lesson', vp.width));
      if (vp.width === 390) {
        await page.getByRole('button', { name: 'Lessons' }).click();
        await page.getByRole('dialog').waitFor();
        await shot(page, '08-mobile-outline-drawer-390x844.png');
        await page.keyboard.press('Escape');
      }
      if (vp.width === 320) {
        const hideOutlineVisible = await page
          .getByRole('button', { name: /Hide outline|Show outline/i })
          .isVisible()
          .catch(() => false);
        if (hideOutlineVisible) {
          throw new Error(
            'Desktop outline toggle button must stay hidden on 320px mobile viewport.',
          );
        }
        await shot(page, '09-mobile-lesson-320x640.png');
      }
      if (vp.width === 768) {
        await shot(page, '10-tablet-lesson-768x1024.png');
      }
    }

    // 16. 200% zoom simulation on 1440x900 desktop (720px CSS viewport equivalent)
    await page.setViewportSize({ width: 720, height: 450 });
    await page.goto(`${BASE_URL}/learn`, { waitUntil: 'networkidle' });
    overflowChecks.push(await checkNoHorizontalOverflow(page, 'Catalogue 200% zoom eq.', 720));

    // 17. Production preview performance measurement on Learning Academy routes
    const previewPerf = {};
    if (PREVIEW_URL) {
      const pCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await pCtx.addInitScript(() => {
        window.__qP1Perf = { lcpMs: null, cls: 0, longTasks: 0 };
        new PerformanceObserver((list) => {
          const entries = list.getEntries();
          const last = entries[entries.length - 1];
          if (last) window.__qP1Perf.lcpMs = Math.round(last.startTime * 100) / 100;
        }).observe({ type: 'largest-contentful-paint', buffered: true });
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            if (!e.hadRecentInput) window.__qP1Perf.cls += e.value;
          }
        }).observe({ type: 'layout-shift', buffered: true });
        try {
          new PerformanceObserver((list) => {
            window.__qP1Perf.longTasks += list.getEntries().length;
          }).observe({ type: 'longtask', buffered: true });
        } catch {
          // unsupported fallback
        }
      });

      const pPage = await pCtx.newPage();
      pPage.setDefaultNavigationTimeout(60000);
      await pPage.goto(`${PREVIEW_URL}/learn`, { waitUntil: 'networkidle' });
      await pPage.getByRole('heading', { name: 'Quantum Computing Fundamentals' }).waitFor({
        timeout: 15000,
      });
      await pPage.waitForTimeout(300);
      previewPerf.catalogue = await pPage.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0];
        const fcp = performance
          .getEntriesByType('paint')
          .find((p) => p.name === 'first-contentful-paint');
        return {
          domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd * 100) / 100 : null,
          loadEventMs: nav ? Math.round(nav.loadEventEnd * 100) / 100 : null,
          fcpMs: fcp ? Math.round(fcp.startTime * 100) / 100 : null,
          lcpMs: window.__qP1Perf.lcpMs,
          cls: Math.round(window.__qP1Perf.cls * 10000) / 10000,
          longTasks: window.__qP1Perf.longTasks,
        };
      });

      await pPage.goto(`${PREVIEW_URL}/learn/quantum-computing-fundamentals/superposition`, {
        waitUntil: 'networkidle',
      });
      await pPage.locator('.katex').first().waitFor({ timeout: 15000 });
      await pPage.waitForTimeout(300);
      previewPerf.lesson = await pPage.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0];
        return {
          domInteractiveMs: nav ? Math.round(nav.domInteractive * 100) / 100 : null,
          loadedFonts: document.fonts ? document.fonts.size : 0,
        };
      });
      await pCtx.close();
    }

    // 18. Check console/server errors
    if (failedRequests.length > 0) {
      throw new Error(`Unexpected 5xx responses:\n${failedRequests.join('\n')}`);
    }
    if (consoleErrors.length > 0) {
      throw new Error(`Unexpected console errors:\n${consoleErrors.join('\n')}`);
    }

    console.log(
      JSON.stringify(
        {
          status: 'PASS',
          katexExpressionsOnSuperposition: katexCount,
          overflowChecks,
          previewPerf,
        },
        null,
        2,
      ),
    );
    console.log('ALL PHASE 1 BROWSER E2E CHECKS PASSED!');
    await context.close();
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
