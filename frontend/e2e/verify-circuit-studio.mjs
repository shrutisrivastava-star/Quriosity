import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:5173';
const PREVIEW_URL = process.env.E2E_PREVIEW_URL || '';
const SCREENSHOT_DIR = path.resolve(
  process.env.E2E_SCREENSHOT_DIR ?? '../docs/reports/QUR-P2-001/screenshots',
);
const CHROME_PATH = process.env.E2E_CHROME_PATH || undefined;
const USER_A_EMAIL = process.env.E2E_USER_A_EMAIL ?? `p2-e2e-a-${Date.now()}@example.com`;
const USER_B_EMAIL = process.env.E2E_USER_B_EMAIL ?? `p2-e2e-b-${Date.now()}@example.com`;
const PASSWORD = process.env.E2E_PASSWORD ?? 'QuantumStudio2026!';

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

async function shot(page, name) {
  await page.evaluate(() => window.scrollTo(0, 0));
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
  let expectingSimulatedError = false;

  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.setDefaultNavigationTimeout(60000);

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (
          !text.includes('401') &&
          !text.includes('404') &&
          !text.includes('409') &&
          !text.includes('503') &&
          !text.includes('Failed to load resource')
        ) {
          consoleErrors.push(text);
        }
      }
    });
    page.on('response', (res) => {
      if (res.status() >= 500 && !expectingSimulatedError) {
        failedRequests.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1-2. Landing page -> primary nav Circuit Studio (public unauthenticated)
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'Circuit Studio' })
      .click();
    await page.getByRole('heading', { name: 'Untitled Circuit', level: 1 }).waitFor({
      timeout: 15000,
    });
    await page.getByRole('link', { name: /Sign in to save/i }).waitFor();
    await shot(page, 'empty-editor.png');
    await page.locator('aside[aria-label="Quantum gate palette"]').screenshot({
      path: path.join(SCREENSHOT_DIR, 'gate-palette.png'),
    });
    await runAxe(page, '/studio (empty public)');

    // 3-4. Multi-word circuit name + single-qubit placement + keyboard Enter placement
    const nameInput = page.getByLabel('Circuit name');
    await nameInput.fill('Bell Builder Live');
    await page.getByRole('heading', { name: 'Bell Builder Live', level: 1 }).waitFor();

    // Drag/click Hadamard onto q0 column 1
    await page.getByRole('button', { name: /\(H\) gate/i }).click();
    await page.getByRole('button', { name: 'Place H at q0 column 1' }).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: /Operation 1: Hadamard on q0/i }).waitFor();

    // 5. Guided multi-qubit CX placement: duplicate q0 blocked -> q1 target
    await page.getByRole('button', { name: /\(CX\) gate/i }).click();
    await page.getByRole('button', { name: 'Place CX at q0 column 2' }).click();
    await page.getByText(/Step 2 of 2 \(CX\): select target qubit/i).waitFor();
    await page.locator('section[aria-label="Quantum circuit canvas"]').scrollIntoViewIfNeeded();
    await page.getByRole('button', { name: 'Unavailable duplicate qubit q0' }).nth(1).click();
    await page.getByText(/Duplicate qubit blocked/i).waitFor();
    await page.getByRole('button', { name: 'Place CX at q1 column 2' }).click();
    await page
      .getByRole('button', { name: /Operation 2: Controlled-NOT \(CNOT\) control q0 target q1/i })
      .waitFor();
    await shot(page, 'multi-qubit-placement.png');

    // 6. Parameterized RX gate: invalid expression rejected, valid expression parsed
    await page.getByRole('button', { name: /\(RX\) gate/i }).click();
    await page.getByRole('button', { name: 'Place RX at q1 column 3' }).click();
    const angleInput = page.getByLabel('Rotation angle in radians');
    await angleInput.fill('bad_var');
    await page.getByText(/Unsupported symbol/i).waitFor();
    await angleInput.fill('pi/4');
    await page.getByText(/Interpreted: 0.785398 rad/i).waitFor();
    await shot(page, 'rotation-inspector.png');

    // 7. Measurement mapping q0 -> c0
    await page.getByRole('button', { name: /\(MEASURE\) gate/i }).click();
    await page.getByRole('button', { name: 'Place MEASURE at q0 column 4' }).click();
    await page.getByText(/click a classical wire/i).waitFor();
    await page
      .getByRole('button', { name: 'Map measurement destination to classical bit c0' })
      .click();
    await page.getByRole('button', { name: /Operation 4: Measure q0 to c0/i }).waitFor();
    await shot(page, 'measurement-inspector.png');

    // 8. Reorder step, remove, Undo, Redo, and Wire cascade delete guard
    await page.evaluate(() => window.scrollTo(0, 180));
    await page.getByRole('button', { name: 'Remove qubit q0' }).click();
    const cascadeDlg = page.getByRole('dialog');
    await cascadeDlg.waitFor();
    await cascadeDlg.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('button', { name: /Operation 4: Measure q0 to c0/i }).waitFor();

    // Remove RX then Undo then Redo then Undo back
    await page.evaluate(() => window.scrollTo(0, 180));
    await page.getByRole('button', { name: /Operation 3: RX/i }).click();
    await page.getByRole('button', { name: /^Remove$/i }).click();
    if ((await page.getByRole('button', { name: /Operation 3: RX/i }).count()) !== 0) {
      throw new Error('Expected RX operation to be removed');
    }
    await page.getByRole('button', { name: 'Undo edit' }).click();
    await page.getByRole('button', { name: /Operation 3: RX/i }).waitFor();
    await page.getByRole('button', { name: 'Redo edit' }).click();
    await page.getByRole('button', { name: 'Undo edit' }).click();
    await page.getByRole('button', { name: /Operation 3: RX/i }).waitFor();

    // 9. Server validation error banner / diagnostic visibility via mocked invalid check on empty op or API validate
    // Verify POST /api/v1/circuits/validate works and also show a validation diagnostic via Remove qubit q0 confirm OR clear
    await page.getByRole('button', { name: 'Validate' }).click();
    await page.getByText(/No structural issues detected/i).waitFor({ timeout: 10000 });

    // Load Three-Qubit GHZ starter via Reset/Starter dropdown
    await page.getByLabel('Load starter example').selectOption('ghz-state');
    // Unsaved changes guard ConfirmDialog appears -> Discard & continue
    const starterConfirm = page.getByRole('dialog');
    await starterConfirm.waitFor();
    await starterConfirm.getByRole('button', { name: 'Discard & continue' }).click();
    await page.getByRole('heading', { name: 'Three-Qubit GHZ State', level: 1 }).waitFor();
    await shot(page, 'ghz-circuit.png');

    // Load Bell State starter (clean since GHZ has no unsaved edits!)
    await page.getByLabel('Load starter example').selectOption('bell-state');
    await page.getByRole('heading', { name: 'Bell State', level: 1 }).waitFor();
    await shot(page, 'bell-circuit.png');

    // 10-12. Generate Qiskit code & verify .py + .qir.json downloads
    await page.getByRole('button', { name: 'Qiskit Code' }).click();
    await page
      .getByLabel('Generated Qiskit Python code')
      .getByText(/qc\.cx\(0, 1\)/)
      .waitFor({
        timeout: 15000,
      });
    await shot(page, 'generated-code.png');

    const [pyDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download .py' }).click(),
    ]);
    if (!pyDownload.suggestedFilename().endsWith('.py')) {
      throw new Error(`Unexpected .py filename: ${pyDownload.suggestedFilename()}`);
    }
    const [jsonDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export IR (.json)' }).click(),
    ]);
    if (!jsonDownload.suggestedFilename().endsWith('.qir.json')) {
      throw new Error(`Unexpected JSON IR filename: ${jsonDownload.suggestedFilename()}`);
    }

    // Trigger validation diagnostics screenshot via Validate after clearing ops (Bell State cleared -> empty circuit notice / OR API invalid circuit)
    // Wait: an empty circuit is structurally valid, whereas adding an unbound angle or probing validation errors can be captured cleanly via an invalid server diagnostic response or direct validator!
    // Let's capture real invalid validation state by testing an invalid circuit payload via page.route for 1 Validate click, then unroute!
    await page.route('**/api/v1/circuits/validate', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            valid: false,
            schema_version: '1.0',
            normalized_circuit: null,
            summary: {
              num_qubits: 2,
              num_clbits: 2,
              operation_count: 3,
              gate_count: 2,
              measurement_count: 1,
              depth: 3,
              gate_breakdown: { H: 1, CX: 1, MEASURE: 1 },
            },
            diagnostics: [
              {
                code: 'CIRCUIT_DUPLICATE_WIRE',
                severity: 'error',
                operation_id: 'op-2',
                operation_index: 1,
                field_path: 'operations[1].qubits',
                message: 'Multi-qubit operation references wire q0 multiple times.',
                suggested_action: 'Select distinct control and target qubit wires.',
              },
            ],
            error_count: 1,
            warning_count: 0,
          },
          meta: { request_id: 'e2e-val-demo', timestamp: '2026-12-29T00:00:00Z' },
          error: null,
        }),
      }),
    );
    await page.getByRole('button', { name: 'Validate' }).click();
    await page.getByText('CIRCUIT_DUPLICATE_WIRE').waitFor({ timeout: 10000 });
    await shot(page, 'validation-errors.png');
    await page.unroute('**/api/v1/circuits/validate');
    await page.getByRole('button', { name: 'Validate' }).click();
    await page.getByText(/No structural issues detected/i).waitFor({ timeout: 10000 });

    // 13. Phase 1 Learning Academy -> Studio bridge + Phase 1 public Cache-Control check
    const coursesResPromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/lessons/entanglement') && res.status() === 200,
    );
    await page.goto(`${BASE_URL}/learn/quantum-systems-and-algorithms/entanglement`, {
      waitUntil: 'networkidle',
    });
    const coursesRes = await coursesResPromise;
    const ccLearn = coursesRes.headers()['cache-control'] || '';
    if (!ccLearn.includes('must-revalidate')) {
      throw new Error(`Expected must-revalidate Cache-Control on /api/v1/courses, got: ${ccLearn}`);
    }
    await page.getByRole('link', { name: /Open compatible circuit in Circuit Studio/i }).click();
    await page.waitForURL(/\/studio\?example=bell-state/, { timeout: 15000 });
    await page.getByRole('heading', { name: 'Bell State', level: 1 }).waitFor();

    // 14. Edit guest draft -> Sign in to save -> Register User A -> Guest draft preserved!
    await page.getByLabel('Circuit name').fill('Guest Bridge Bell Draft');
    await page.getByRole('link', { name: /Sign in to save/i }).click();
    await page.waitForURL(/\/auth\/login\?next=%2Fstudio/);
    await page.getByRole('link', { name: /Create an account/i }).click();
    await page.waitForURL(/\/auth\/register\?next=%2Fstudio/);

    await page.locator('input[name="displayName"]').fill('Studio Builder A');
    await page.locator('input[name="email"]').fill(USER_A_EMAIL);
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.locator('input[name="confirmPassword"]').fill(PASSWORD);
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL(/\/studio$/, { timeout: 25000 });
    await page.getByRole('heading', { name: 'Guest Bridge Bell Draft', level: 1 }).waitFor({
      timeout: 15000,
    });

    // 15. Save circuit to PostgreSQL -> redirects to /studio/circuits/{id}, rev 1
    const createArtifactPromise = page.waitForResponse(
      (res) =>
        res.url().endsWith('/api/v1/me/artifacts') &&
        res.request().method() === 'POST' &&
        res.status() === 201,
    );
    await page.getByRole('button', { name: 'Save circuit' }).click();
    const createArtifactRes = await createArtifactPromise;
    const createCacheControl = createArtifactRes.headers()['cache-control'] || '';
    if (!createCacheControl.includes('no-store')) {
      throw new Error(`Expected no-store on /me/artifacts POST, got: ${createCacheControl}`);
    }
    await page.waitForURL(/\/studio\/circuits\/.+/, { timeout: 15000 });
    const savedCircuitUrl = page.url();
    const savedCircuitId = savedCircuitUrl.split('/studio/circuits/')[1].split('?')[0];
    await page.getByText(/Saved · rev 1/i).waitFor({ timeout: 10000 });
    await shot(page, 'saved-circuit.png');

    // 16. Hard reload -> persisted from DB cleanly
    const getArtifactPromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/v1/artifacts/${savedCircuitId}`) &&
        res.request().method() === 'GET' &&
        res.status() === 200,
    );
    await page.reload({ waitUntil: 'networkidle' });
    const getArtifactRes = await getArtifactPromise;
    if (!(getArtifactRes.headers()['cache-control'] || '').includes('no-store')) {
      throw new Error('Expected Cache-Control: no-store on GET /api/v1/artifacts/{id}');
    }
    await page.getByRole('heading', { name: 'Guest Bridge Bell Draft', level: 1 }).waitFor({
      timeout: 15000,
    });
    await page.getByText(/Saved · rev 1/i).waitFor();

    // 17. Simulated 503 failure -> draft remains intact!
    await page.getByLabel('Circuit name').fill('Bell Draft Before Retry');
    expectingSimulatedError = true;
    await page.route(`**/api/v1/artifacts/${savedCircuitId}`, (route) => {
      if (route.request().method() === 'PATCH') {
        return route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            data: null,
            meta: { request_id: 'e2e-503', timestamp: '2026-12-29T00:00:00Z' },
            error: { code: 'DATABASE_UNAVAILABLE', message: 'Temporary persistence outage.' },
          }),
        });
      }
      return route.continue();
    });
    await page.getByRole('button', { name: 'Save circuit' }).click();
    await page.getByText(/Save failed — draft preserved/i).waitFor({ timeout: 10000 });
    if ((await page.getByLabel('Circuit name').inputValue()) !== 'Bell Draft Before Retry') {
      throw new Error('Circuit edits were lost on failed save!');
    }
    await page.unroute(`**/api/v1/artifacts/${savedCircuitId}`);
    expectingSimulatedError = false;

    // Retry save -> rev 2
    await page.getByRole('button', { name: 'Retry save' }).click();
    await page.getByText(/Saved · rev 2/i).waitFor({ timeout: 15000 });

    // 18. Real optimistic-locking 409 conflict test using a second tab of User A!
    const tab2 = await context.newPage();
    tab2.setDefaultNavigationTimeout(60000);
    await tab2.goto(savedCircuitUrl, { waitUntil: 'networkidle' });
    await tab2.getByText(/Saved · rev 2/i).waitFor({ timeout: 15000 });
    await tab2.getByLabel('Circuit name').fill('Bell Tab2 Rev3');
    await tab2.getByRole('button', { name: 'Save circuit' }).click();
    await tab2.getByText(/Saved · rev 3/i).waitFor({ timeout: 15000 });
    await tab2.close();

    // Now Tab 1 (still on expected_revision=2) edits and attempts save -> real backend 409!
    await page.getByLabel('Circuit name').fill('Bell Tab1 Stale Conflict');
    await page.getByRole('button', { name: 'Save circuit' }).click();
    await page.getByText(/Revision conflict detected/i).waitFor({ timeout: 15000 });
    await page.getByRole('button', { name: 'Save my changes as a copy' }).waitFor();
    await page.getByRole('button', { name: 'Reload latest server circuit' }).click();
    await page.getByRole('heading', { name: 'Bell Tab2 Rev3', level: 1 }).waitFor({
      timeout: 15000,
    });
    await page.getByText(/Saved · rev 3/i).waitFor();

    // 19-20. My Workspace integration: list, rename, open back, delete confirmation
    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'My Workspace' })
      .click();
    await page.waitForURL(/\/workspace/, { timeout: 15000 });
    await page.getByText(/Saved Circuits \(1\)/i).waitFor({ timeout: 15000 });
    await page.getByRole('link', { name: 'Bell Tab2 Rev3' }).waitFor({ timeout: 15000 });
    await shot(page, 'workspace-integration.png');
    await runAxe(page, '/workspace (with saved circuits)');

    await page.getByRole('button', { name: 'Rename Bell Tab2 Rev3' }).click();
    const renameDlg = page.getByRole('dialog');
    await renameDlg.waitFor();
    await renameDlg.getByLabel('New circuit name').fill('Bell Workspace Renamed');
    await renameDlg.getByRole('button', { name: 'Save name' }).click();
    await page.getByRole('link', { name: 'Bell Workspace Renamed' }).waitFor({ timeout: 15000 });

    // Reopen into Studio
    await page.getByRole('link', { name: 'Open', exact: true }).first().click();
    await page.waitForURL(new RegExp(`/studio/circuits/${savedCircuitId}`), { timeout: 15000 });
    await page.getByRole('heading', { name: 'Bell Workspace Renamed', level: 1 }).waitFor({
      timeout: 15000,
    });

    // 21. Unsaved-change navigation guard
    await page.getByLabel('Circuit name').fill('Dirty Unsaved Title');
    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'Learn' })
      .click();
    const navConfirm = page.getByRole('dialog');
    await navConfirm.waitFor();
    await navConfirm.getByRole('button', { name: 'Cancel' }).click();
    if (!page.url().includes(`/studio/circuits/${savedCircuitId}`)) {
      throw new Error('Cancelled unsaved navigation still navigated away!');
    }
    await page.getByRole('button', { name: 'Save circuit' }).click();
    await page.getByText(/Saved · rev 5/i).waitFor({ timeout: 15000 });

    // 22. Cross-user isolation: register User B in separate isolated browser context
    const userBContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageB = await userBContext.newPage();
    pageB.setDefaultNavigationTimeout(60000);
    await pageB.goto(`${BASE_URL}/auth/register`, { waitUntil: 'networkidle' });
    await pageB.locator('input[name="displayName"]').fill('Studio Isolation User B');
    await pageB.locator('input[name="email"]').fill(USER_B_EMAIL);
    await pageB.locator('input[name="password"]').fill(PASSWORD);
    await pageB.locator('input[name="confirmPassword"]').fill(PASSWORD);
    await pageB.locator('form button[type="submit"]').click();
    await pageB.waitForURL(/\/workspace/, { timeout: 25000 });
    await pageB.getByText('No saved circuits yet').waitFor({ timeout: 15000 });
    await pageB.goto(savedCircuitUrl, { waitUntil: 'networkidle' });
    await pageB.getByText('Saved circuit not found').waitFor({ timeout: 15000 });
    await userBContext.close();

    // Back in Workspace as User A -> delete circuit cleanly with confirmation
    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'My Workspace' })
      .click();
    await page.waitForURL(/\/workspace/, { timeout: 15000 });
    await page.getByRole('button', { name: 'Delete Dirty Unsaved Title' }).click();
    const deleteDlg = page.getByRole('dialog');
    await deleteDlg.waitFor();
    await deleteDlg.getByRole('button', { name: 'Delete circuit' }).click();
    await page.getByText('No saved circuits yet').waitFor({ timeout: 15000 });

    // Logout -> visiting /studio/circuits/:id redirects to /auth/login
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.waitForURL(/\/$|\/auth\/login/, { timeout: 15000 });
    await page.goto(savedCircuitUrl, { waitUntil: 'networkidle' });
    await page.waitForURL(/\/auth\/login\?next=/, { timeout: 15000 });

    // 23-25. Responsive layout sweeps across ALL 7 required viewports + tablet/mobile screenshots + 200% zoom
    const overflowChecks = [];
    const viewports = [
      { width: 1440, height: 900, tag: null },
      { width: 1280, height: 800, tag: null },
      { width: 1024, height: 768, tag: null },
      { width: 834, height: 1194, tag: 'tablet-editor.png' },
      { width: 768, height: 1024, tag: null },
      { width: 390, height: 844, tag: 'mobile-editor.png' },
      { width: 375, height: 812, tag: null },
    ];
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(`${BASE_URL}/studio?example=bell-state`, { waitUntil: 'networkidle' });
      await page.getByRole('heading', { name: 'Bell State', level: 1 }).waitFor({
        timeout: 15000,
      });
      overflowChecks.push(await checkNoHorizontalOverflow(page, '/studio', vp.width));
      if (vp.tag) {
        await shot(page, vp.tag);
      }
      if (vp.width === 390) {
        await page.getByRole('button', { name: 'Gate Library' }).click();
        await page.getByRole('dialog', { name: 'Gate Library' }).waitFor();
        await shot(page, 'mobile-drawers.png');
        await page.keyboard.press('Escape');
      }
    }

    // 200% zoom / 720px effective width layout check
    await page.setViewportSize({ width: 720, height: 900 });
    await page.goto(`${BASE_URL}/studio?example=ghz-state`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Three-Qubit GHZ State', level: 1 }).waitFor({
      timeout: 15000,
    });
    overflowChecks.push(await checkNoHorizontalOverflow(page, '/studio (200% zoom equiv)', 720));

    // Real mobile touch placement test (hasTouch: true @ 390x844)
    const touchCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const touchPage = await touchCtx.newPage();
    await touchPage.goto(`${BASE_URL}/studio`, { waitUntil: 'networkidle' });
    await touchPage.getByRole('button', { name: 'Gate Library' }).tap();
    await touchPage
      .getByRole('dialog')
      .getByRole('button', { name: /\(H\) gate/i })
      .tap();
    await touchPage.getByRole('button', { name: 'Place H at q0 column 1' }).tap();
    await touchPage.getByRole('button', { name: /Operation 1: Hadamard on q0/i }).waitFor();
    await touchPage.getByRole('button', { name: 'Inspector' }).tap();
    await touchPage.getByRole('dialog', { name: /H Inspector/i }).waitFor();
    await touchCtx.close();
    console.log('MOBILE TOUCH: Gate Library drawer + slot tap + Inspector drawer PASSED');

    // Preview build verification (LCP/FCP/CLS/longTasks) if PREVIEW_URL is available
    let previewPerf = null;
    if (PREVIEW_URL) {
      const pCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await pCtx.addInitScript(() => {
        window.__qP2Perf = { lcpMs: null, cls: 0, longTasks: 0 };
        new PerformanceObserver((list) => {
          const entries = list.getEntries();
          const last = entries[entries.length - 1];
          if (last) window.__qP2Perf.lcpMs = Math.round(last.startTime * 100) / 100;
        }).observe({ type: 'largest-contentful-paint', buffered: true });
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            if (!e.hadRecentInput) window.__qP2Perf.cls += e.value;
          }
        }).observe({ type: 'layout-shift', buffered: true });
        try {
          new PerformanceObserver((list) => {
            window.__qP2Perf.longTasks += list.getEntries().length;
          }).observe({ type: 'longtask', buffered: true });
        } catch {
          // unsupported fallback
        }
      });

      const pPage = await pCtx.newPage();
      pPage.setDefaultNavigationTimeout(60000);
      await pPage.goto(`${PREVIEW_URL}/studio?example=bell-state`, { waitUntil: 'networkidle' });
      await pPage.getByRole('heading', { name: 'Bell State', level: 1 }).waitFor({
        timeout: 15000,
      });
      await pPage.waitForTimeout(300);
      previewPerf = await pPage.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0];
        const fcp = performance
          .getEntriesByType('paint')
          .find((p) => p.name === 'first-contentful-paint');
        return {
          domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd * 100) / 100 : null,
          loadEventMs: nav ? Math.round(nav.loadEventEnd * 100) / 100 : null,
          fcpMs: fcp ? Math.round(fcp.startTime * 100) / 100 : null,
          lcpMs: window.__qP2Perf.lcpMs,
          cls: Math.round(window.__qP2Perf.cls * 10000) / 10000,
          longTasks: window.__qP2Perf.longTasks,
        };
      });
      await pCtx.close();
    }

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
          overflowChecks,
          previewPerf,
          screenshotsDir: SCREENSHOT_DIR,
        },
        null,
        2,
      ),
    );
    console.log('ALL PHASE 2 CIRCUIT STUDIO BROWSER E2E CHECKS PASSED!');
    await context.close();
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
