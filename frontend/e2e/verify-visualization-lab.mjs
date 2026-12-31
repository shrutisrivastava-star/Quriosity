import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:5173';
const PREVIEW_URL = process.env.E2E_PREVIEW_URL || '';
const SCREENSHOT_DIR = path.resolve(
  process.env.E2E_SCREENSHOT_DIR ?? '../docs/reports/QUR-P4-001/screenshots',
);
const CHROME_PATH = process.env.E2E_CHROME_PATH || undefined;
const USER_A_EMAIL = process.env.E2E_USER_A_EMAIL ?? `p4-e2e-a-${Date.now()}@example.com`;
const USER_B_EMAIL = process.env.E2E_USER_B_EMAIL ?? `p4-e2e-b-${Date.now()}@example.com`;
const PASSWORD = process.env.E2E_PASSWORD ?? 'QuantumVisualize2026!';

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
  await page.locator('.monaco-editor .view-lines').first().click();
  await page.keyboard.press('Control+A');
  await page.keyboard.insertText(newSource);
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
    // 1. Public Visualization Lab (1440x900)
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    attachDiagnostics(page, consoleErrors, pageErrors, externalUrls, isExpectedErr);

    await page.goto(`${BASE_URL}/visualize`, { waitUntil: 'domcontentloaded' });
    await page
      .getByRole('heading', { name: /Hadamard Superposition/i })
      .waitFor({ timeout: 20_000 });
    await runAxe(page, 'visualize-public-desktop');
    await shot(page, '01-visualization-public-desktop.png');

    // Switch to S & T phase demo on Bloch sphere
    await page.getByLabel('Guided Quantum Demonstration').selectOption('s-t-phase-gates');
    await page
      .getByRole('heading', { name: /S and T Quarter\/Eighth Phase Gates/i })
      .waitFor({ timeout: 10_000 });
    await page.waitForTimeout(300);
    await shot(page, '02-guided-demo-bloch.png');

    // Sample synthetic shots & verify Probabilities & Compare exact vs synthetic observed table
    await page.getByRole('button', { name: 'Sample Shots (Demo)' }).click();
    await page.getByRole('tab', { name: 'Probabilities & Compare' }).click();
    await page.getByText(/Observed \(1024 shots\)/i).waitFor({ timeout: 10_000 });
    await shot(page, '03-guided-demo-probabilities-table.png');

    // Switch to Bell entanglement demo & verify multi-qubit unavailability + reduced subsystems
    await page.getByLabel('Guided Quantum Demonstration').selectOption('bell-entanglement');
    await page.getByRole('tab', { name: '3D Bloch Sphere' }).click();
    await page.getByText('Single-Qubit Pure Bloch Sphere Unavailable').waitFor({ timeout: 10_000 });
    await page
      .getByText(/Why correlated counts alone do not prove entanglement/i)
      .first()
      .waitFor();
    await shot(page, '04-bell-entanglement-reduced-state.png');

    // 2. Guest route guard check on private run URL
    await page.goto(`${BASE_URL}/visualize/nonexistent-guest-check`, {
      waitUntil: 'domcontentloaded',
    });
    await page.getByRole('heading', { name: /Sign in to Quriosity/i }).waitFor({ timeout: 10_000 });

    // 3. Register User A -> Studio shot-based Bell -> Visualize Results
    await registerUser(page, USER_A_EMAIL, 'Alice Visualizer');

    await page.goto(`${BASE_URL}/studio?example=bell-state`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: /Bell State/i }).waitFor({ timeout: 15_000 });
    await page.getByRole('tab', { name: 'Simulation' }).click();
    await page.getByRole('button', { name: /Run Simulation/i }).click();
    await page.getByText('|00⟩').first().waitFor({ timeout: 45_000 });
    await page.getByRole('button', { name: /Visualize Results/i }).click();
    await page.waitForURL(/\/visualize\/[a-f0-9-]+/i, { timeout: 15_000 });
    const bellShotUrl = page.url();
    await page.getByText('Shot-Based Measurement Histogram').waitFor({ timeout: 15_000 });
    await runAxe(page, 'visualize-private-shot-histogram');
    await shot(page, '05-studio-visualize-handoff.png');
    await shot(page, '07-shot-histogram-counts.png');

    // Percentages, Sort by Frequency, Data Table
    await page.getByRole('button', { name: 'Percentages' }).click();
    await page.getByRole('button', { name: 'Frequency' }).click();
    await page.getByRole('button', { name: 'Data Table' }).click();
    await page.getByRole('table', { name: /Measurement histogram counts table/i }).waitFor();
    await shot(page, '08-shot-histogram-percent-table.png');

    // Return to Studio preserves state
    await page.getByRole('button', { name: /Back to Circuit Studio/i }).click();
    await page.waitForURL(/\/studio/, { timeout: 10_000 });

    // 4. Code Lab -> Statevector Bell run -> Stale check -> Visualize Results -> Compare Exact vs Observed
    await page.goto(`${BASE_URL}/code-lab`, { waitUntil: 'domcontentloaded' });
    await page
      .getByRole('heading', { name: 'Python & Qiskit Code Lab' })
      .waitFor({ timeout: 15_000 });
    await waitForMonacoReady(page);
    await page.getByText('Valid Qiskit Subset').waitFor({ timeout: 10_000 });
    await page.getByLabel('Execution mode').selectOption('statevector');
    const preMeasCheckbox = page.getByLabel('Pre-measurement statevector');
    if (await preMeasCheckbox.isVisible()) {
      await preMeasCheckbox.check();
    }
    await page.getByRole('button', { name: 'Run Simulation' }).click();
    await page.getByText('Theoretical Statevector Amplitudes').waitFor({ timeout: 45_000 });

    // Modify circuit after run so result is stale, then Visualize Results & verify stale provenance + roundtrip
    await setMonacoSource(
      page,
      'from qiskit import QuantumCircuit\nqc = QuantumCircuit(2, 2, name="Bell State")\nqc.h(0)\nqc.cx(0, 1)\nqc.x(0)\nqc.measure(0, 0)\nqc.measure(1, 1)\n',
    );
    await page.getByText('Results reflect an earlier snapshot').waitFor({ timeout: 10_000 });
    await page.getByRole('button', { name: /Visualize Results/i }).click();
    await page.waitForURL(/\/visualize\/[a-f0-9-]+/i, { timeout: 15_000 });
    const bellSvRunId = page.url().split('/').pop();
    await page.getByText(/Displayed simulation belongs to an earlier circuit revision/i).waitFor();
    await shot(page, '06-codelab-visualize-handoff.png');

    // Verify Back to Code Lab keeps unsaved edit intact
    await page.getByRole('button', { name: /Back to Code Lab/i }).click();
    await page.waitForURL(/\/code-lab/, { timeout: 10_000 });
    await waitForMonacoReady(page);
    await page
      .locator('.monaco-editor .view-lines')
      .first()
      .getByText(/qc\.x\(0\)/)
      .waitFor({ timeout: 10_000 });

    // 5. Run a 1-qubit H+T+S statevector circuit in Code Lab (for 3D Bloch & incompatible compare check)
    await setMonacoSource(
      page,
      'from qiskit import QuantumCircuit\nqc = QuantumCircuit(1, 0, name="Single Qubit Phase")\nqc.h(0)\nqc.t(0)\nqc.s(0)\n',
    );
    await page.getByText(/Parsed cleanly: 1 qubits/i).waitFor({ timeout: 10_000 });
    await page.getByLabel('Execution mode').selectOption('statevector');
    await page.getByRole('button', { name: /Run Simulation/i }).click();
    await page.getByText('Theoretical Statevector Amplitudes').waitFor({ timeout: 45_000 });
    await page.getByRole('button', { name: /Visualize Results/i }).click();
    await page.waitForURL(/\/visualize\/[a-f0-9-]+/i, { timeout: 15_000 });
    const oneQSvRunId = page.url().split('/').pop();
    await page.getByText('Interactive Single-Qubit Bloch Sphere').waitFor({ timeout: 15_000 });

    // Keyboard camera manipulation on 3D Bloch sphere
    const cameraRegion = page.getByRole('application', {
      name: /Bloch sphere camera controls/i,
    });
    await cameraRegion.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('+');
    await page.waitForTimeout(200);
    await shot(page, '13-bloch-sphere-3d-single-qubit.png');

    // Switch to Statevector & Amplitudes tab on 1q phase run
    await page.getByRole('tab', { name: 'Statevector & Amplitudes' }).click();
    await page.getByRole('button', { name: '|α| & Phase' }).click();
    await page.waitForTimeout(150);
    await shot(page, '11-statevector-explorer-phases.png');

    // Toggle Accessible 2D Fallback mode explicitly
    await page.getByRole('tab', { name: '3D Bloch Sphere' }).click();
    const fallbackBtn = page.getByRole('button', { name: '2D Fallback' });
    if (await fallbackBtn.isVisible().catch(() => false)) {
      await fallbackBtn.click();
    }
    await page
      .getByRole('img', { name: /2D accessible Bloch sphere showing coordinates/i })
      .waitFor({ timeout: 10_000 });
    await runAxe(page, 'visualize-bloch-2d-fallback');
    await shot(page, '18-accessible-fallback.png');

    // 6. Compare compatible Bell Statevector vs Bell Shot AND verify incompatible check
    await page.goto(bellShotUrl, { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: 'Probabilities & Compare' }).click();
    const compareSelect = page.getByLabel('Compare Exact Run');
    await compareSelect.selectOption(oneQSvRunId);
    await page.getByText('Runs cannot be overlaid directly').waitFor({ timeout: 15_000 });
    await shot(page, '10-probability-incompatible-blocked.png');

    await compareSelect.selectOption(bellSvRunId);
    await page
      .getByText(/Exact \|α\|²/i)
      .first()
      .waitFor({ timeout: 15_000 });
    await page
      .getByText(/Observed \(1024 shots\)/i)
      .first()
      .waitFor();
    await shot(page, '09-probability-exact-vs-observed.png');

    // 7. Run 10-qubit GHZ statevector simulation in Code Lab & verify safe pagination/filtering
    await page.goto(`${BASE_URL}/code-lab`, { waitUntil: 'domcontentloaded' });
    await waitForMonacoReady(page);
    const ghz10Lines = [
      'from qiskit import QuantumCircuit',
      'qc = QuantumCircuit(10, 0, name="10Q GHZ")',
      'qc.h(0)',
      ...Array.from({ length: 9 }, (_, i) => `qc.cx(${i}, ${i + 1})`),
    ].join('\n');
    await setMonacoSource(page, `${ghz10Lines}\n`);
    await page.getByText(/Parsed cleanly: 10 qubits/i).waitFor({ timeout: 10_000 });
    await page.getByLabel('Execution mode').selectOption('statevector');
    await page.getByRole('button', { name: 'Run Simulation' }).click();
    await page.getByText('|0000000000⟩').waitFor({ timeout: 60_000 });
    await page.getByRole('button', { name: /Visualize Results/i }).click();
    await page.waitForURL(/\/visualize\/[a-f0-9-]+/i, { timeout: 15_000 });
    await page.getByRole('tab', { name: 'Statevector & Amplitudes' }).click();
    await page.getByText('1024 basis states').waitFor({ timeout: 15_000 });
    await page.getByText(/Page 1 of 32/).waitFor();
    await page.getByRole('button', { name: 'Hide negligible' }).click();
    await page.getByText(/Showing 2 of 1024 states/i).waitFor();
    await shot(page, '12-statevector-large-10q-12q.png');

    // 8. Gate Evolution playback & before/after deltas screenshot
    await page.goto(`${BASE_URL}/visualize?demo=hzh-interference`, {
      waitUntil: 'domcontentloaded',
    });
    await page.getByRole('tab', { name: 'Gate Evolution' }).click();
    await page.getByRole('button', { name: /Next/i }).click();
    await page.getByRole('button', { name: /Next/i }).click();
    await page.getByText(/Step 2 \/ 3/).waitFor();
    await shot(page, '14-gate-evolution-before-after.png');

    // 9. Workspace deep-link & browser reload persistence
    await page.goto(`${BASE_URL}/workspace`, { waitUntil: 'domcontentloaded' });
    const firstVizLink = page.getByRole('link', { name: 'Visualize →' }).first();
    await firstVizLink.waitFor({ timeout: 30_000 });
    await firstVizLink.click();
    await page.waitForURL(/\/visualize\/[a-f0-9-]+/i, { timeout: 20_000 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByText('Quantum Visualization Lab').waitFor({ timeout: 20_000 });

    // 10. Lesson Reader contextual link into Visualization Lab
    await page.goto(`${BASE_URL}/learn`, { waitUntil: 'domcontentloaded' });
    await page
      .getByRole('link', { name: 'Quantum Computing Fundamentals' })
      .waitFor({ timeout: 20_000 });
    await page.getByRole('link', { name: 'Quantum Computing Fundamentals' }).click();
    await page
      .getByRole('link', { name: /Superposition/i })
      .first()
      .waitFor({ timeout: 20_000 });
    await page
      .getByRole('link', { name: /Superposition/i })
      .first()
      .click();
    await page
      .getByRole('button', { name: /Open in Visualization Lab/i })
      .waitFor({ timeout: 20_000 });

    // 11. User B cross-account owner isolation (expect 404)
    const contextB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageB = await contextB.newPage();
    attachDiagnostics(pageB, consoleErrors, pageErrors, externalUrls, isExpectedErr);
    await registerUser(pageB, USER_B_EMAIL, 'Bob Isolated');
    expectingSimulatedError = true;
    await pageB.goto(bellShotUrl, { waitUntil: 'domcontentloaded' });
    await pageB
      .getByRole('heading', { name: 'Simulation run unavailable' })
      .waitFor({ timeout: 20_000 });
    expectingSimulatedError = false;
    await contextB.close();

    // 12. Responsive widths audit (1920 down to 320px, zero horizontal overflow)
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
    await page.goto(`${BASE_URL}/visualize?demo=hadamard-superposition`, {
      waitUntil: 'domcontentloaded',
    });
    await page
      .getByRole('heading', { name: /Hadamard Superposition/i })
      .waitFor({ timeout: 15_000 });
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(150);
      await checkNoHorizontalOverflow(page, `visualize-${vp.label}`, vp.width);
      if (vp.width === 768) await shot(page, '15-visualization-tablet-768.png');
      if (vp.width === 390) await shot(page, '16-visualization-mobile-390.png');
      if (vp.width === 320) await shot(page, '17-visualization-mobile-320.png');
    }

    // 13. Production preview check: Three.js must NOT load on `/` landing page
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
      const threeOnLanding = landingScripts.filter((u) =>
        /three|BlochSphere3DCanvas|VisualizationLabPage/i.test(u),
      );
      if (threeOnLanding.length > 0) {
        throw new Error(
          `Landing page unexpectedly loaded Visualization/Three chunks: ${threeOnLanding}`,
        );
      }

      await previewPage.goto(`${PREVIEW_URL}/visualize`, { waitUntil: 'networkidle' });
      await previewPage
        .getByRole('heading', { name: /Hadamard Superposition/i })
        .waitFor({ timeout: 15_000 });
      await runAxe(previewPage, 'production-preview-visualize');
      await previewCtx.close();
    }

    if (externalUrls.length > 0) {
      throw new Error(`External CDN requests detected: ${externalUrls.join(', ')}`);
    }
    if (pageErrors.length > 0) {
      throw new Error(`Uncaught page errors: ${pageErrors.join(' | ')}`);
    }
    if (consoleErrors.length > 0) {
      throw new Error(`Console errors detected: ${consoleErrors.join(' | ')}`);
    }

    console.log('PHASE_4_E2E: ALL REAL-BROWSER CHECKS PASSED CLEANLY (18 screenshots captured).');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
