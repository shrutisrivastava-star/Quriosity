import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:5173';
const PREVIEW_URL = process.env.E2E_PREVIEW_URL || '';
const SCREENSHOT_DIR = path.resolve(
  process.env.E2E_SCREENSHOT_DIR ?? '../docs/reports/QUR-P3-001/screenshots',
);
const CHROME_PATH = process.env.E2E_CHROME_PATH || undefined;
const USER_A_EMAIL = process.env.E2E_USER_A_EMAIL ?? `p3-e2e-a-${Date.now()}@example.com`;
const USER_B_EMAIL = process.env.E2E_USER_B_EMAIL ?? `p3-e2e-b-${Date.now()}@example.com`;
const PASSWORD = process.env.E2E_PASSWORD ?? 'QuantumCodeLab2026!';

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
  const labelMismatch = results.violations.filter((v) => v.id === 'label-content-name-mismatch');
  if (labelMismatch.length > 0) {
    throw new Error(
      `Axe label-content-name-mismatch on ${label}: ${JSON.stringify(labelMismatch)}`,
    );
  }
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
          nodes: v.nodes.map((n) => ({ target: n.target, html: n.html.slice(0, 120) })),
        })),
      ),
    );
    throw new Error(`Axe accessibility failed on ${label} (${criticalOrSerious.length} issues)`);
  }
  console.log(
    `AXE [${label}]: PASS (${results.violations.length} minor/moderate, 0 serious/critical, 0 label-content-name-mismatch)`,
  );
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
}

async function waitForMonacoReady(page) {
  await page.locator('.monaco-editor').first().waitFor({ state: 'visible', timeout: 25_000 });
}

async function setMonacoSource(page, newSource) {
  await waitForMonacoReady(page);
  const ok = await page.evaluate((src) => {
    const editors = window.monaco?.editor?.getEditors?.();
    if (editors && editors.length > 0) {
      editors[0].setValue(src);
      return true;
    }
    return false;
  }, newSource);
  if (ok) return;
  // Fallback keyboard replacement if window.monaco global isn't attached by react wrapper
  await page.locator('.monaco-editor .view-lines').first().click();
  await page.keyboard.press('Control+A');
  await page.keyboard.insertText(newSource);
}

function attachDiagnostics(page, consoleErrors, pageErrors, cdnUrls, getExpectedErr) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (
        text.includes('401') ||
        (getExpectedErr() &&
          (text.includes('404') ||
            text.includes('503') ||
            text.includes('Failed to load resource')))
      ) {
        return;
      }
      consoleErrors.push(text);
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(String(err));
  });
  page.on('request', (req) => {
    const url = req.url();
    if (
      url.startsWith('http') &&
      !url.startsWith('http://127.0.0.1') &&
      !url.startsWith('http://localhost') &&
      !url.startsWith('data:') &&
      !url.startsWith('blob:')
    ) {
      cdnUrls.push(url);
    }
  });
}

async function registerUser(page, email, displayName) {
  await page.goto(`${BASE_URL}/auth/register`, { waitUntil: 'networkidle' });
  await page.locator('input[name="displayName"]').fill(displayName);
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.locator('input[name="confirmPassword"]').fill(PASSWORD);
  const [regRes] = await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/register') && res.request().method() === 'POST',
      { timeout: 45_000 },
    ),
    page.locator('form button[type="submit"]').click(),
  ]);
  if (regRes.status() !== 201) {
    throw new Error(`POST /auth/register failed (${regRes.status()}): ${await regRes.text()}`);
  }
  await page.waitForURL(/\/workspace/, { timeout: 30_000, waitUntil: 'commit' });
  await page.getByText(new RegExp(`Welcome, ${displayName}`, 'i')).waitFor({ timeout: 20_000 });
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  const consoleErrors = [];
  const pageErrors = [];
  const externalUrls = [];
  let expectingSimulatedError = false;
  const isExpectedErr = () => expectingSimulatedError;

  try {
    // 1. Public Code Lab (desktop 1440x900) -> Monaco mount, examples, AST diagnostic, Studio handoff
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    attachDiagnostics(page, consoleErrors, pageErrors, externalUrls, isExpectedErr);

    await page.goto(`${BASE_URL}/code-lab`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Python & Qiskit Code Lab' }).waitFor();
    await waitForMonacoReady(page);
    await page.getByText('Valid Qiskit Subset').waitFor({ timeout: 15_000 });
    await page
      .getByRole('img', { name: 'Parsed quantum circuit preview' })
      .waitFor({ timeout: 10_000 });
    await runAxe(page, 'codelab-public');
    await shot(page, '01-codelab-public-desktop.png');

    // Verify unsupported Python construct produces inline line/col AST diagnostics without crashing
    await setMonacoSource(
      page,
      'from qiskit import QuantumCircuit\nqc = QuantumCircuit(2, 2)\nfor i in range(2):\n    qc.h(i)\n',
    );
    await page.getByText('SUBSET_UNSUPPORTED_STATEMENT').waitFor({ timeout: 10_000 });
    await page.getByText(/Line 3, Col 1/i).waitFor();
    await shot(page, '02-codelab-ast-diagnostic.png');

    // Load GHZ curated example & Open in Circuit Studio -> modify -> Open back in Code Lab
    await page.locator('#codelab-example-select option[value="ghz-three-qubit"]').waitFor({
      state: 'attached',
      timeout: 10_000,
    });
    await page.getByLabel('Curated examples').selectOption('ghz-three-qubit');
    await page.getByText('Valid Qiskit Subset').waitFor({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Open in Circuit Studio' }).click();
    await page.waitForURL('**/studio', { timeout: 10_000 });
    await page.getByRole('heading', { name: /Three-Qubit GHZ/i }).waitFor({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Open in Code Lab' }).click();
    await page.waitForURL('**/code-lab', { timeout: 10_000 });
    await waitForMonacoReady(page);
    await page.getByText('Valid Qiskit Subset').waitFor({ timeout: 10_000 });
    await shot(page, '03-studio-codelab-roundtrip.png');

    // 2. Register User A and run real Qiskit Aer simulations from Code Lab & Studio
    await registerUser(page, USER_A_EMAIL, 'Ada Phase3');

    await page.goto(`${BASE_URL}/code-lab`, { waitUntil: 'domcontentloaded' });
    await waitForMonacoReady(page);
    await page.locator('#codelab-example-select option[value="bell-state"]').waitFor({
      state: 'attached',
      timeout: 10_000,
    });
    await page.getByLabel('Curated examples').selectOption('bell-state');
    await page.getByText('Valid Qiskit Subset').waitFor({ timeout: 10_000 });

    await page.getByRole('button', { name: 'Run Simulation' }).click();
    await page.getByText('Measurement Counts & Observed Frequencies').waitFor({ timeout: 45_000 });
    await page.getByText('|00⟩').waitFor();
    await page.getByText('|11⟩').waitFor();
    await page.getByText(/c_1\.\.\.c_0/).waitFor();
    await runAxe(page, 'codelab-authenticated-results');
    await shot(page, '04-codelab-bell-shots.png');

    // Verify stale-result warning triggers immediately when editing shot count or code
    await page.getByLabel('Shot count').selectOption('2048');
    await page.getByText(/Results reflect an earlier snapshot/i).waitFor({ timeout: 5_000 });
    await shot(page, '05-codelab-stale-banner.png');

    // Run reversed classical bit ordering X(0), MEASURE(0, 2) on 3-bit circuit -> verifies "100"
    await setMonacoSource(
      page,
      'from qiskit import QuantumCircuit\nqc = QuantumCircuit(3, 3, name="Bit Order")\nqc.x(0)\nqc.measure(0, 2)\n',
    );
    await page.getByText('Valid Qiskit Subset').waitFor({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Run Simulation' }).click();
    await page.getByText('|100⟩').waitFor({ timeout: 45_000 });
    await page.getByText(/q\[0\]→c\[2\]/).waitFor();

    // Switch to Controlled-Z Phase example & run Statevector mode -> reveals exact amplitudes & -0.5000 phase flip
    await page.getByLabel('Curated examples').selectOption('controlled-z-phase');
    await page.getByText('Valid Qiskit Subset').waitFor({ timeout: 10_000 });
    await page.getByLabel('Execution mode').selectOption('statevector');
    await page.getByRole('button', { name: 'Run Simulation' }).click();
    await page.getByText('Theoretical Statevector Amplitudes').waitFor({ timeout: 45_000 });
    await page.getByText('|00⟩').waitFor();
    await page.getByText('|11⟩').waitFor();
    await page.getByText('-0.5000 + 0.0000i').waitFor();
    await shot(page, '06-codelab-statevector.png');

    // Save code experiment -> reload /code-lab/experiments/:id -> verify persisted state
    await page.getByRole('button', { name: 'Save experiment' }).click();
    await page.waitForURL('**/code-lab/experiments/**', { timeout: 15_000 });
    const savedExpUrl = page.url();
    await page.reload({ waitUntil: 'networkidle' });
    await waitForMonacoReady(page);
    await page.getByText(/Saved · rev 1/).waitFor({ timeout: 10_000 });

    // Negative check: transient 503 WORKER_UNAVAILABLE alert renders cleanly & allows recovery
    expectingSimulatedError = true;
    await page.route('**/api/v1/simulation-runs', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            data: null,
            meta: { request_id: 'e2e-503', timestamp: '2026-12-30T00:00:00Z' },
            error: {
              code: 'WORKER_UNAVAILABLE',
              message: 'No active simulation worker is currently accepting jobs.',
            },
          }),
        });
      } else {
        await route.continue();
      }
    });
    await page.getByRole('button', { name: 'Run Simulation' }).click();
    await page.getByText(/No active simulation worker/i).waitFor({ timeout: 8_000 });
    await page.unroute('**/api/v1/simulation-runs');
    expectingSimulatedError = false;
    // Recover directly via Retry simulation button
    await page.getByRole('button', { name: 'Retry simulation' }).click();
    await page.getByText('Theoretical Statevector Amplitudes').waitFor({ timeout: 45_000 });

    // 2b. Real large-statevector execution (10-qubit and 12-qubit GHZ) through UI + coordinator
    const ghz10Source = [
      'from qiskit import QuantumCircuit',
      'qc = QuantumCircuit(10, 0, name="GHZ 10q")',
      'qc.h(0)',
      ...Array.from({ length: 9 }, (_, i) => `qc.cx(${i}, ${i + 1})`),
      '',
    ].join('\n');
    await setMonacoSource(page, ghz10Source);
    await page.getByText('Valid Qiskit Subset').waitFor({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Run Simulation' }).click();
    await page.getByText('|0000000000⟩').waitFor({ timeout: 45_000 });
    await page.getByText('|1111111111⟩').waitFor({ timeout: 10_000 });
    await page.getByText('0.7071 + 0.0000i').first().waitFor({ timeout: 10_000 });

    const ghz12Source = [
      'from qiskit import QuantumCircuit',
      'qc = QuantumCircuit(12, 0, name="GHZ 12q")',
      'qc.h(0)',
      ...Array.from({ length: 11 }, (_, i) => `qc.cx(${i}, ${i + 1})`),
      '',
    ].join('\n');
    await setMonacoSource(page, ghz12Source);
    await page.getByText('Valid Qiskit Subset').waitFor({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Run Simulation' }).click();
    await page.getByText('|000000000000⟩').waitFor({ timeout: 45_000 });
    await page.getByText('|111111111111⟩').waitFor({ timeout: 10_000 });
    await shot(page, '06b-codelab-ghz12-statevector.png');

    // 2c. Real cancellation flow from UI (Stop run while queued/running)
    await page.getByRole('button', { name: 'Run Simulation' }).click();
    const stopBtn = page.getByRole('button', { name: 'Stop run' });
    await stopBtn.waitFor({ timeout: 15_000 });
    await stopBtn.click();
    await page.getByText('Simulation run cancelled').waitFor({ timeout: 25_000 });

    // 3. Execute simulation directly from Circuit Studio
    await page.goto(`${BASE_URL}/studio`, { waitUntil: 'networkidle' });
    await page.getByLabel('Load starter example').waitFor({ timeout: 15_000 });
    await page.getByLabel('Load starter example').selectOption('bell-state');
    const discardBtn = page.getByRole('button', { name: 'Discard & continue' });
    if (await discardBtn.isVisible().catch(() => false)) {
      await discardBtn.click();
    }
    await page.getByRole('button', { name: 'Simulate' }).click();
    await page.getByRole('button', { name: 'Run Simulation' }).click();
    await page.getByText('Measurement Counts & Observed Frequencies').waitFor({ timeout: 45_000 });
    await shot(page, '07-studio-simulation-results.png');

    // 4. Verify Workspace shows Saved Code Experiments & Recent Simulation Runs
    await page.goto(`${BASE_URL}/workspace`, { waitUntil: 'networkidle' });
    await page.getByText(/Saved Code \(1\)/i).waitFor({ timeout: 10_000 });
    await page.getByText(/Recent Simulation Runs/i).waitFor({ timeout: 10_000 });
    await runAxe(page, 'workspace-with-code-and-runs');
    await shot(page, '08-workspace-code-and-runs.png');

    // 5. Verify 2-user isolation: User B cannot load User A's saved code experiment
    const contextB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageB = await contextB.newPage();
    attachDiagnostics(pageB, consoleErrors, pageErrors, externalUrls, isExpectedErr);
    await registerUser(pageB, USER_B_EMAIL, 'Bob Isolated');
    expectingSimulatedError = true;
    await pageB.goto(savedExpUrl, { waitUntil: 'domcontentloaded' });
    await pageB.getByText(/Saved experiment unavailable/i).waitFor({ timeout: 20_000 });
    expectingSimulatedError = false;
    await contextB.close();

    // 6. Responsive audit across required widths down to 320px (zero overflow)
    const viewports = [
      { width: 1920, height: 1080, label: 'desktop-1920' },
      { width: 1440, height: 900, label: 'desktop-1440' },
      { width: 1280, height: 800, label: 'desktop-1280' },
      { width: 1024, height: 768, label: 'tablet-1024' },
      { width: 768, height: 1024, label: 'tablet-768' },
      { width: 390, height: 844, label: 'mobile-390' },
      { width: 375, height: 812, label: 'mobile-375' },
      { width: 360, height: 800, label: 'mobile-360' },
      { width: 320, height: 640, label: 'mobile-320' },
    ];
    await page.goto(`${BASE_URL}/code-lab`, { waitUntil: 'domcontentloaded' });
    await waitForMonacoReady(page);
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(150);
      await checkNoHorizontalOverflow(page, `codelab-${vp.label}`, vp.width);
      if (vp.width === 768) await shot(page, '09-codelab-tablet-768.png');
      if (vp.width === 390) {
        await page.getByRole('button', { name: /Circuit & Output/i }).click();
        await page.waitForTimeout(150);
        await shot(page, '10-codelab-mobile-390.png');
      }
      if (vp.width === 320) {
        await page.getByRole('button', { name: /Code Editor/i }).click();
        await page.waitForTimeout(150);
        await shot(page, '11-codelab-mobile-320.png');
      }
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE_URL}/studio`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { level: 1 }).waitFor({ timeout: 15_000 });
    await checkNoHorizontalOverflow(page, 'studio-mobile-390', 390);
    await shot(page, '12-studio-mobile-390.png');

    // 7. Placeholder boundary remains cleanly unimplemented for Mentor while /visualize renders Visualization Lab
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE_URL}/mentor`, { waitUntil: 'domcontentloaded' });
    await page.getByText(/currently under development|coming soon/i).waitFor({ timeout: 12_000 });
    await page.goto(`${BASE_URL}/visualize`, { waitUntil: 'domcontentloaded' });
    await page.getByText(/Quantum Visualization Lab/i).waitFor({ timeout: 12_000 });

    // 8. Production preview verification + verify Monaco is NOT loaded on / landing page!
    if (PREVIEW_URL) {
      const previewCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const previewPage = await previewCtx.newPage();
      const landingScripts = [];
      attachDiagnostics(previewPage, consoleErrors, pageErrors, externalUrls, isExpectedErr);
      previewPage.on('request', (req) => {
        if (req.url().endsWith('.js')) {
          landingScripts.push(req.url());
        }
      });

      await previewPage.goto(`${PREVIEW_URL}/`, { waitUntil: 'networkidle' });
      const monacoOnLanding = landingScripts.filter((u) => /monaco|edcore|CodeLabPage/i.test(u));
      if (monacoOnLanding.length > 0) {
        throw new Error(
          `Landing page unexpectedly loaded CodeLab/Monaco chunks: ${monacoOnLanding}`,
        );
      }

      await previewPage.goto(`${PREVIEW_URL}/code-lab`, { waitUntil: 'networkidle' });
      await waitForMonacoReady(previewPage);
      await previewPage.getByText('Valid Qiskit Subset').waitFor({ timeout: 15_000 });
      await shot(previewPage, '13-prod-preview-codelab.png');
      await previewCtx.close();
    }

    await context.close();

    if (externalUrls.length > 0) {
      throw new Error(`Unexpected external CDN/network requests: ${externalUrls.join(', ')}`);
    }
    if (consoleErrors.length > 0 || pageErrors.length > 0) {
      throw new Error(
        `Console/page errors detected:\nConsole: ${consoleErrors.join('\n')}\nPage: ${pageErrors.join('\n')}`,
      );
    }
    console.log('PHASE 3 CHROMIUM E2E COMPLETE: ALL CHECKS PASSED CLEANLY.');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('PHASE 3 E2E FAILED:', err);
  process.exit(1);
});
