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
          nodes: v.nodes.length,
        })),
      ),
    );
    throw new Error(`Axe accessibility failed on ${label} (${criticalOrSerious.length} issues)`);
  }
  console.log(
    `AXE [${label}]: PASS (${results.violations.length} minor/moderate, 0 serious/critical, 0 label-content-name-mismatch)`,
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

async function html5DragPaletteToSvgSlot(page, paletteButtonLocator, targetCol, targetQubit) {
  const paletteBtn = paletteButtonLocator.first();
  const svg = page
    .locator('section[aria-label="Quantum circuit canvas"] div.overflow-x-auto svg')
    .first();
  const btnBox = await paletteBtn.boundingBox();
  const svgBox = await svg.boundingBox();
  if (!btnBox || !svgBox) {
    throw new Error('Missing bounding box for palette drag source or SVG canvas');
  }

  // Approximate center of slot within rendered SVG coordinates scaled to DOM bounding box.
  const viewBoxAttr = (await svg.getAttribute('viewBox')) || '0 0 680 260';
  const [, , vbW, vbH] = viewBoxAttr.split(/\s+/).map(Number);
  const svgTargetX = 92 + 24 + targetCol * 72 + 36;
  const svgTargetY = 42 + targetQubit * 54;
  const clientX = svgBox.x + (svgTargetX / vbW) * svgBox.width;
  const clientY = svgBox.y + (svgTargetY / vbH) * svgBox.height;

  const dataTransfer = await page.evaluateHandle(() => new DataTransfer());
  await paletteBtn.dispatchEvent('dragstart', { dataTransfer });
  await svg.dispatchEvent('dragover', { dataTransfer, clientX, clientY });
  await svg.dispatchEvent('drop', { dataTransfer, clientX, clientY });
  await paletteBtn.dispatchEvent('dragend', { dataTransfer });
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

    // 1. Landing -> Studio + public /studio accessibility audit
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

    // 2. Guest Draft Reproduction A–E: Undo/Redo/Clear/Reset across real browser reload
    // Repro A: Empty -> H -> Undo -> Refresh -> Empty!
    await page.getByRole('button', { name: /Hadamard/i }).click();
    await page.getByRole('button', { name: 'Place H at q0 column 1' }).click();
    await page.getByRole('button', { name: /Operation 1: Hadamard on q0/i }).waitFor();
    await page.getByRole('button', { name: 'Undo edit' }).click();
    await page.getByText(/2q · 2c · 0 ops/i).waitFor();
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByText(/2q · 2c · 0 ops/i).waitFor();
    if ((await page.getByRole('button', { name: /Operation 1:/i }).count()) !== 0) {
      throw new Error('Repro A failed: undone H operation reappeared after reload');
    }

    // Repro B: Empty -> H -> X -> Undo -> Refresh -> only H survives!
    await page.getByRole('button', { name: /Hadamard/i }).click();
    await page.getByRole('button', { name: 'Place H at q0 column 1' }).click();
    await page.getByRole('button', { name: /Pauli-X/i }).click();
    await page.getByRole('button', { name: 'Place X at q0 column 2' }).click();
    await page.getByRole('button', { name: 'Undo edit' }).click();
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /Operation 1: Hadamard on q0/i }).waitFor();
    if ((await page.getByRole('button', { name: /Operation 2:/i }).count()) !== 0) {
      throw new Error('Repro B failed: undone X operation survived reload');
    }

    // Repro C: Empty -> H -> Undo -> Redo -> Refresh -> H!
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    const reproCDlg = page.getByRole('dialog');
    await reproCDlg.waitFor();
    await reproCDlg.getByRole('button', { name: 'Reset circuit' }).click();
    await page.getByRole('button', { name: /Hadamard/i }).click();
    await page.getByRole('button', { name: 'Place H at q0 column 1' }).click();
    await page.getByRole('button', { name: 'Undo edit' }).click();
    await page.getByRole('button', { name: 'Redo edit' }).click();
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /Operation 1: Hadamard on q0/i }).waitFor();

    // Repro E: Edited -> Reset -> Refresh -> Empty!
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    const resetDlg = page.getByRole('dialog');
    await resetDlg.waitFor();
    await resetDlg.getByRole('button', { name: 'Reset circuit' }).click();
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByText(/2q · 2c · 0 ops/i).waitFor();

    // 3. Real Browser Back & Forward Unsaved Navigation Protection (Section 3)
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'Circuit Studio' })
      .click();
    await page.getByRole('heading', { name: 'Untitled Circuit', level: 1 }).waitFor();
    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'Learn' })
      .click();
    await page
      .getByRole('heading', { name: 'Quantum Learning Academy' })
      .waitFor({ timeout: 15000 });
    await page.goBack();
    await page.getByRole('heading', { name: 'Untitled Circuit', level: 1 }).waitFor();

    // Now at /studio with history Back=/ and Forward=/learn; edit circuit -> Back blocked -> Cancel -> Forward blocked -> Cancel -> Back Discard!
    await page.getByRole('button', { name: /Hadamard/i }).click();
    await page.getByRole('button', { name: 'Place H at q0 column 1' }).click();
    await page.getByRole('button', { name: /Operation 1: Hadamard on q0/i }).waitFor();

    await page.goBack();
    const backDlg = page.getByRole('dialog');
    await backDlg.waitFor({ timeout: 10000 });
    await backDlg.getByRole('button', { name: 'Cancel' }).click();
    if (!page.url().endsWith('/studio')) {
      throw new Error(`Expected blocked goBack() Cancel to stay on /studio, got ${page.url()}`);
    }

    await page.goForward();
    const fwdDlg = page.getByRole('dialog');
    await fwdDlg.waitFor({ timeout: 10000 });
    await fwdDlg.getByRole('button', { name: 'Cancel' }).click();
    if (!page.url().endsWith('/studio')) {
      throw new Error(`Expected blocked goForward() Cancel to stay on /studio, got ${page.url()}`);
    }

    await page.goBack();
    const discardBackDlg = page.getByRole('dialog');
    await discardBackDlg.waitFor({ timeout: 10000 });
    await discardBackDlg.getByRole('button', { name: 'Discard & continue' }).click();
    await page.waitForURL(`${BASE_URL}/`, { timeout: 15000 });

    // Confirm discarded guest draft is NOT restored when re-opening /studio.
    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'Circuit Studio' })
      .click();
    await page.getByText(/2q · 2c · 0 ops/i).waitFor();

    // 4. Real Pointer Drag-and-Drop, Move Drag, Outside Cancel, Zoomed Drag & Horizontal Scroll Drag (Section 8)
    await html5DragPaletteToSvgSlot(page, page.getByRole('button', { name: /Hadamard/i }), 0, 0);
    await page.getByRole('button', { name: /Operation 1: Hadamard on q0/i }).waitFor();
    await page.getByRole('button', { name: 'Undo edit' }).click();
    await page.getByText(/2q · 2c · 0 ops/i).waitFor();

    // Invalid drag outside canvas -> zero change, zero history entry
    const hPalette = page.getByRole('button', { name: /Hadamard/i });
    const dtOut = await page.evaluateHandle(() => new DataTransfer());
    await hPalette.dispatchEvent('dragstart', { dataTransfer: dtOut });
    await page
      .locator('h1')
      .dispatchEvent('drop', { dataTransfer: dtOut, clientX: 20, clientY: 20 });
    await hPalette.dispatchEvent('dragend', { dataTransfer: dtOut });
    await page.getByText(/2q · 2c · 0 ops/i).waitFor();

    // Drag H on q0 col 0, drag RX on q1 col 1, then zoom in and drag Y, then pointer-move existing H
    await html5DragPaletteToSvgSlot(page, page.getByRole('button', { name: /Hadamard/i }), 0, 0);
    await page.getByRole('button', { name: /Operation 1: Hadamard on q0/i }).waitFor();
    await html5DragPaletteToSvgSlot(
      page,
      page.getByRole('button', { name: /Rotate-X \(RX\)/i }),
      1,
      1,
    );
    await page.getByRole('button', { name: /Operation 2: RX/i }).waitFor();

    // Pointer move-drag RX from q1 to q0 column 2
    const rxBox = await page.getByRole('button', { name: /Operation 2: RX/i }).boundingBox();
    const svgBoxMove = await page
      .locator('section[aria-label="Quantum circuit canvas"] div.overflow-x-auto svg')
      .first()
      .boundingBox();
    if (!rxBox || !svgBoxMove) throw new Error('Missing RX or SVG bounding box for pointer move');
    await page.mouse.move(rxBox.x + rxBox.width / 2, rxBox.y + rxBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(svgBoxMove.x + 280, svgBoxMove.y + 42, { steps: 6 });
    await page.mouse.up();
    await page.getByRole('button', { name: /Operation 2: RX .* on q0/i }).waitFor();

    // Zoom in and drag Pauli-Y onto q1
    await page.getByRole('button', { name: 'Zoom in canvas' }).click();
    await html5DragPaletteToSvgSlot(page, page.getByRole('button', { name: /Pauli-Y/i }), 2, 1);
    await page.getByRole('button', { name: /Operation 3: Pauli-Y on q1/i }).waitFor();
    await page.getByRole('button', { name: 'Reset zoom to 100%' }).click();

    // Horizontal scroll drag check: add operations to exceed 7 columns, scroll horizontally, and drop Z!
    const paletteAside = page.locator('aside[aria-label="Quantum gate palette"]');
    const canvasViewport = page
      .locator('section[aria-label="Quantum circuit canvas"] div.overflow-x-auto')
      .first();
    for (let k = 0; k < 6; k += 1) {
      await paletteAside.getByRole('button', { name: /Pauli-X/i }).click();
      await page
        .getByRole('button', { name: new RegExp(`Place X at q0 column ${k + 2}`, 'i') })
        .click();
    }
    await canvasViewport.evaluate((el) => {
      el.scrollLeft = Math.max(0, el.scrollWidth - el.clientWidth);
    });
    await html5DragPaletteToSvgSlot(
      page,
      paletteAside.getByRole('button', { name: /Pauli-Z/i }),
      7,
      1,
    );
    await page.getByRole('button', { name: /Pauli-Z on q1/i }).waitFor();

    // Clear cleanly back for main Bell/Rotation/Codegen flow
    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    const clrDlg = page.getByRole('dialog');
    await clrDlg.waitFor();
    await clrDlg.getByRole('button', { name: 'Clear circuit' }).click();
    await page.getByText(/2q · 2c · 0 ops/i).waitFor();

    // 5. Full Bell Builder workflow, keyboard Enter placement, CX duplicate block, Exact High-Precision Rotation!
    const nameInput = page.getByLabel('Circuit name');
    await nameInput.fill('Bell Builder Live');
    await page.getByRole('heading', { name: 'Bell Builder Live', level: 1 }).waitFor();

    await page.getByRole('button', { name: /Hadamard/i }).click();
    await page.getByRole('button', { name: 'Place H at q0 column 1' }).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: /Operation 1: Hadamard on q0/i }).waitFor();

    await page.getByRole('button', { name: /Controlled-NOT \(CNOT\)/i }).click();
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

    // Precision typing tests: 0.5, -0.125, 3.141592653590293, pi/4
    await page.getByRole('button', { name: /Rotate-X \(RX\)/i }).click();
    await page.getByRole('button', { name: 'Place RX at q1 column 3' }).click();
    const angleInput = page.getByLabel('Rotation angle in radians');
    await angleInput.fill('bad_var');
    await page.getByText(/Unsupported symbol/i).waitFor();

    await angleInput.fill('');
    await angleInput.type('3.141592653590293');
    if ((await angleInput.inputValue()) !== '3.141592653590293') {
      throw new Error(
        `Rotation input clobbered high-precision value: ${await angleInput.inputValue()}`,
      );
    }
    await page.getByText(/Interpreted: 3\.141592653590293 rad/i).waitFor();

    // Verify exact float emitted to Qiskit code (NOT math.pi!)
    await page.getByRole('tab', { name: 'Generated Qiskit Code' }).click();
    await page
      .getByLabel('Generated Qiskit Python code')
      .getByText(/qc\.rx\(3\.141592653590293, 1\)/)
      .waitFor({ timeout: 15000 });

    await angleInput.fill('-0.125');
    if ((await angleInput.inputValue()) !== '-0.125') {
      throw new Error('Rotation input clobbered -0.125');
    }
    await angleInput.fill('pi/4');
    await page.getByText(/Interpreted: 0\.7853981633974483 rad/i).waitFor();
    await shot(page, 'rotation-inspector.png');

    // Measurement mapping q0 -> c0
    await page.getByRole('button', { name: /Measurement/i }).click();
    await page.getByRole('button', { name: 'Place MEASURE at q0 column 4' }).click();
    await page.getByText(/click a classical wire/i).waitFor();
    await page
      .getByRole('button', { name: 'Map measurement destination to classical bit c0' })
      .click();
    await page.getByRole('button', { name: /Operation 4: Measure q0 to c0/i }).waitFor();
    await shot(page, 'measurement-inspector.png');

    // Wire cascade guard check + remove/undo/redo
    await page.evaluate(() => window.scrollTo(0, 180));
    await page.getByRole('button', { name: 'Remove qubit q0' }).click();
    const cascadeDlg = page.getByRole('dialog');
    await cascadeDlg.waitFor();
    await cascadeDlg.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('button', { name: /Operation 4: Measure q0 to c0/i }).waitFor();

    await page.evaluate(() => window.scrollTo(0, 180));
    await page.getByRole('button', { name: /Operation 3: RX/i }).click();
    await page.getByRole('button', { name: /^Remove$/i }).click();
    await page.getByRole('button', { name: 'Undo edit' }).click();
    await page.getByRole('button', { name: /Operation 3: RX/i }).waitFor();

    // 6. Measurement Lane Separation Verification: Crossed 3-Qubit + Bell State + GHZ State
    await page.getByLabel('Load starter example').selectOption('explicit-measurement');
    const starterConfirm = page.getByRole('dialog');
    await starterConfirm.waitFor();
    await starterConfirm.getByRole('button', { name: 'Discard & continue' }).click();
    await page.getByRole('heading', { name: 'Crossed Measurement Mapping', level: 1 }).waitFor();
    const crossedLanes = await page.locator('[data-measure-lane]').count();
    if (crossedLanes < 2) {
      throw new Error(
        `Expected separated measurement lanes on crossed circuit, got ${crossedLanes}`,
      );
    }
    await shot(page, 'crossed-measurement-mapping.png');

    await page.getByLabel('Load starter example').selectOption('ghz-state');
    await page.getByRole('heading', { name: 'Three-Qubit GHZ State', level: 1 }).waitFor();
    await shot(page, 'ghz-circuit.png');

    await page.getByLabel('Load starter example').selectOption('bell-state');
    await page.getByRole('heading', { name: 'Bell State', level: 1 }).waitFor();
    const bellLaneCount = await page.locator('[data-measure-lane]').count();
    if (bellLaneCount !== 2) {
      throw new Error(`Expected 2 separated measurement lanes on Bell State, got ${bellLaneCount}`);
    }
    await shot(page, 'bell-circuit.png');

    // Qiskit code & downloads
    await page.getByRole('tab', { name: 'Generated Qiskit Code' }).click();
    await page
      .getByLabel('Generated Qiskit Python code')
      .getByText(/qc\.cx\(0, 1\)/)
      .waitFor({ timeout: 15000 });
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

    // Validation errors diagnostic banner screenshot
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
          meta: { request_id: 'e2e-val-demo', timestamp: '2026-12-30T00:00:00Z' },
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

    // 7. Academy -> Studio bridge + Phase 1 public Cache-Control check + Guest Draft Sign-In Continuity
    const lessonResPromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/lessons/entanglement') && res.status() === 200,
    );
    await page.goto(`${BASE_URL}/learn/quantum-systems-and-algorithms/entanglement`, {
      waitUntil: 'networkidle',
    });
    const lessonRes = await lessonResPromise;
    if (!(lessonRes.headers()['cache-control'] || '').includes('must-revalidate')) {
      throw new Error('Expected must-revalidate Cache-Control on /api/v1/lessons/entanglement');
    }
    await page.getByRole('link', { name: /Open compatible circuit in Circuit Studio/i }).click();
    await page.waitForURL(/\/studio\?example=bell-state/, { timeout: 15000 });
    await page.getByRole('heading', { name: 'Bell State', level: 1 }).waitFor();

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

    // Save -> /studio/circuits/{id}, rev 1, hard reload, 503 draft retention, real 2-tab 409 conflict
    const createResP = page.waitForResponse(
      (res) =>
        res.url().endsWith('/api/v1/me/artifacts') &&
        res.request().method() === 'POST' &&
        res.status() === 201,
    );
    await page.getByRole('button', { name: 'Save circuit' }).click();
    const createRes = await createResP;
    if (!(createRes.headers()['cache-control'] || '').includes('no-store')) {
      throw new Error('Expected Cache-Control: no-store on /me/artifacts POST');
    }
    await page.waitForURL(/\/studio\/circuits\/.+/, { timeout: 15000 });
    const savedCircuitUrl = page.url();
    const savedCircuitId = savedCircuitUrl.split('/studio/circuits/')[1].split('?')[0];
    await page.getByText(/Saved · rev 1/i).waitFor({ timeout: 10000 });
    await shot(page, 'saved-circuit.png');

    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Guest Bridge Bell Draft', level: 1 }).waitFor({
      timeout: 15000,
    });
    await page.getByText(/Saved · rev 1/i).waitFor();

    // Authenticated Back guard -> SPA navigate My Workspace -> Open saved circuit -> edit -> goBack blocked -> Cancel!
    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'My Workspace' })
      .click();
    await page.waitForURL(/\/workspace/, { timeout: 15000 });
    await page.getByRole('link', { name: 'Guest Bridge Bell Draft' }).click();
    await page.waitForURL(/\/studio\/circuits\/.+/, { timeout: 15000 });
    await page.getByRole('heading', { name: 'Guest Bridge Bell Draft', level: 1 }).waitFor({
      timeout: 15000,
    });
    await page.getByText(/Saved · rev 1/i).waitFor({ timeout: 10000 });
    await page.getByLabel('Circuit name').fill('Bell Draft Before Retry');
    await page.goBack();
    const authBackDlg = page.getByRole('dialog');
    await authBackDlg.waitFor();
    await authBackDlg.getByRole('button', { name: 'Cancel' }).click();

    expectingSimulatedError = true;
    await page.route(`**/api/v1/artifacts/${savedCircuitId}`, (route) => {
      if (route.request().method() === 'PATCH') {
        return route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            data: null,
            meta: { request_id: 'e2e-503', timestamp: '2026-12-30T00:00:00Z' },
            error: { code: 'DATABASE_UNAVAILABLE', message: 'Temporary persistence outage.' },
          }),
        });
      }
      return route.continue();
    });
    await page.getByRole('button', { name: 'Save circuit' }).click();
    await page.getByText(/Save failed — draft preserved/i).waitFor({ timeout: 10000 });
    await page.unroute(`**/api/v1/artifacts/${savedCircuitId}`);
    expectingSimulatedError = false;
    await page.getByRole('button', { name: 'Retry save' }).click();
    await page.getByText(/Saved · rev 2/i).waitFor({ timeout: 15000 });

    const tab2 = await context.newPage();
    await tab2.goto(savedCircuitUrl, { waitUntil: 'networkidle' });
    await tab2.getByText(/Saved · rev 2/i).waitFor({ timeout: 15000 });
    await tab2.getByLabel('Circuit name').fill('Bell Tab2 Rev3');
    await tab2
      .getByRole('heading', { name: 'Bell Tab2 Rev3', level: 1 })
      .waitFor({ timeout: 5000 });
    const tab2PatchP = tab2.waitForResponse(
      (res) =>
        res.url().endsWith(`/api/v1/artifacts/${savedCircuitId}`) &&
        res.request().method() === 'PATCH',
      { timeout: 15000 },
    );
    await tab2.getByRole('button', { name: 'Save circuit' }).click();
    const tab2PatchRes = await tab2PatchP;
    const tab2PatchJson = await tab2PatchRes.json().catch(() => null);
    if (tab2PatchRes.status() !== 200 || tab2PatchJson?.data?.name !== 'Bell Tab2 Rev3') {
      throw new Error(
        `Tab2 PATCH unexpected: status=${tab2PatchRes.status()}, body=${JSON.stringify(tab2PatchJson)}`,
      );
    }
    await tab2.getByText(/Saved · rev 3/i).waitFor({ timeout: 15000 });
    await tab2.close();

    await page.getByLabel('Circuit name').fill('Bell Tab1 Stale Conflict');
    await page.getByRole('button', { name: 'Save circuit' }).click();
    await page.getByText(/Revision conflict detected/i).waitFor({ timeout: 15000 });
    const reloadResP = page.waitForResponse(
      (res) =>
        res.url().endsWith(`/api/v1/artifacts/${savedCircuitId}`) &&
        res.request().method() === 'GET',
      { timeout: 25000 },
    );
    await page.getByRole('button', { name: 'Reload latest server circuit' }).click();
    const reloadRes = await reloadResP;
    if (reloadRes.status() !== 200) {
      throw new Error(`Reload latest server circuit GET failed with status ${reloadRes.status()}`);
    }
    const reloadJson = await reloadRes.json().catch(() => null);
    try {
      await page
        .getByRole('heading', { name: 'Bell Tab2 Rev3', level: 1 })
        .waitFor({ timeout: 20000 });
    } catch (err) {
      const h1Text = await page
        .locator('h1')
        .textContent()
        .catch(() => null);
      const bodyPreview = await page
        .locator('main')
        .innerText()
        .then((t) => t.slice(0, 400))
        .catch(() => null);
      throw new Error(
        `Reload heading mismatch (${err instanceof Error ? err.message : String(err)}): reloadPayloadName=${reloadJson?.data?.payload?.name}, reloadArtifactName=${reloadJson?.data?.name}, reloadRev=${reloadJson?.data?.revision}, h1=${JSON.stringify(h1Text)}, main=${JSON.stringify(bodyPreview)}`,
      );
    }
    await page.getByText(/Saved · rev 3/i).waitFor();

    // Workspace CRUD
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

    // Cross-user isolation & Repro F/G (User A logout -> User B login -> zero User A data)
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

    // User A delete + logout -> verify guest storage & Studio have ZERO private circuit data (Repro F & G)
    await page.getByRole('button', { name: 'Delete Bell Workspace Renamed' }).click();
    const deleteDlg = page.getByRole('dialog');
    await deleteDlg.waitFor();
    await deleteDlg.getByRole('button', { name: 'Delete circuit' }).click();
    await page.getByText('No saved circuits yet').waitFor({ timeout: 15000 });

    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.waitForURL(/\/$|\/auth\/login/, { timeout: 15000 });
    await page.goto(`${BASE_URL}/studio`, { waitUntil: 'networkidle' });
    await page.getByText(/2q · 2c · 0 ops/i).waitFor();
    const leakedGuestDraft = await page.evaluate(() =>
      window.localStorage.getItem('quriosity_studio_guest_draft_v1'),
    );
    if (leakedGuestDraft !== null) {
      throw new Error(`Repro F/G failed: guest draft leaked after logout: ${leakedGuestDraft}`);
    }

    // 8. Responsive sweep across ALL 10 viewports (5 desktop + 5 tablet/mobile incl 320x640!) + 200% zoom
    const overflowChecks = [];
    const viewports = [
      { width: 1920, height: 1080, tag: 'desktop-1920-editor.png' },
      { width: 1440, height: 900, tag: null },
      { width: 1366, height: 768, tag: 'laptop-1366-editor.png' },
      { width: 1280, height: 800, tag: null },
      { width: 1024, height: 768, tag: null },
      { width: 834, height: 1194, tag: 'tablet-editor.png' },
      { width: 768, height: 1024, tag: null },
      { width: 390, height: 844, tag: 'mobile-editor.png' },
      { width: 375, height: 812, tag: null },
      { width: 320, height: 640, tag: 'mobile-320-editor.png' },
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

    await page.setViewportSize({ width: 720, height: 900 });
    await page.goto(`${BASE_URL}/studio?example=ghz-state`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Three-Qubit GHZ State', level: 1 }).waitFor({
      timeout: 15000,
    });
    overflowChecks.push(await checkNoHorizontalOverflow(page, '/studio (200% zoom equiv)', 720));

    // Mobile touch placement at BOTH 390x844 and 320x640
    for (const mobileVp of [
      { width: 390, height: 844 },
      { width: 320, height: 640 },
    ]) {
      const touchCtx = await browser.newContext({
        viewport: mobileVp,
        hasTouch: true,
        isMobile: true,
      });
      const touchPage = await touchCtx.newPage();
      await touchPage.goto(`${BASE_URL}/studio`, { waitUntil: 'networkidle' });
      await touchPage.getByRole('button', { name: 'Gate Library' }).tap();
      await touchPage
        .getByRole('dialog')
        .getByRole('button', { name: /Hadamard/i })
        .tap();
      await touchPage.getByRole('button', { name: 'Place H at q0 column 1' }).tap();
      await touchPage.getByRole('button', { name: /Operation 1: Hadamard on q0/i }).waitFor();
      await touchPage.getByRole('button', { name: 'Inspector' }).tap();
      await touchPage.getByRole('dialog', { name: /H Inspector/i }).waitFor();
      await touchCtx.close();
      console.log(`MOBILE TOUCH (${mobileVp.width}x${mobileVp.height}): PASSED`);
    }

    // 9. Preview Performance & Large-Circuit Scalability Benchmarks (8q, 16q, 100/250/500 ops!)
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
      await pPage.waitForTimeout(400);

      const smallMetrics = await pPage.evaluate(() => {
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

      // Measure validation API & large-circuit render responsiveness across 8q/100, 16q/250, 16q/500!
      const benchCases = [
        { label: '8q_100ops', numQubits: 8, numClbits: 8, opCount: 100 },
        { label: '16q_250ops', numQubits: 16, numClbits: 16, opCount: 250 },
        { label: '16q_500ops', numQubits: 16, numClbits: 16, opCount: 500 },
      ];
      const largeBenchmarks = [];
      for (const b of benchCases) {
        // Seed guest draft cleanly via localStorage and reload /studio to measure actual large-circuit render + API validate!
        await pPage.evaluate(({ numQubits, numClbits, opCount, label }) => {
          const ops = [];
          for (let i = 0; i < opCount; i += 1) {
            const q = i % numQubits;
            const gate = i % 5 === 0 ? 'RX' : i % 3 === 0 ? 'CX' : 'H';
            ops.push({
              id: `op-${i + 1}`,
              gate,
              qubits: gate === 'CX' ? [q, (q + 1) % numQubits] : [q],
              clbits: [],
              params: gate === 'RX' ? [0.7853981633974483] : [],
            });
          }
          window.localStorage.setItem(
            'quriosity_studio_guest_draft_v1',
            JSON.stringify({
              savedAt: Date.now(),
              circuit: {
                schema_version: '1.0',
                name: `Bench ${label}`,
                num_qubits: numQubits,
                num_clbits: numClbits,
                operations: ops,
              },
            }),
          );
        }, b);
        const t0 = Date.now();
        await pPage.goto(`${PREVIEW_URL}/studio`, { waitUntil: 'networkidle' });
        await pPage.getByRole('heading', { name: `Bench ${b.label}`, level: 1 }).waitFor({
          timeout: 20000,
        });
        const renderMs = Date.now() - t0;

        // Measure validate roundtrip & canvas horizontal scroll latency
        const valT0 = Date.now();
        await pPage.getByRole('button', { name: 'Validate' }).click();
        await pPage
          .getByText(new RegExp(`${b.numQubits}q · ${b.numClbits}c · ${b.opCount} ops`))
          .waitFor();
        const validateAndDomMs = Date.now() - valT0;

        const svgScrollMetrics = await pPage.evaluate(() => {
          const scroller = document.querySelector(
            'section[aria-label="Quantum circuit canvas"] div.overflow-x-auto',
          );
          const svgNodes = document.querySelectorAll(
            'section[aria-label="Quantum circuit canvas"] div.overflow-x-auto svg > g[role="button"]',
          ).length;
          if (!scroller) return { scrollWidth: 0, svgNodes };
          const s0 = performance.now();
          scroller.scrollLeft = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
          const scrollLatencyMs = Math.round((performance.now() - s0) * 100) / 100;
          return { scrollWidth: scroller.scrollWidth, svgNodes, scrollLatencyMs };
        });

        largeBenchmarks.push({
          ...b,
          renderMs,
          validateAndDomMs,
          ...svgScrollMetrics,
        });
      }

      await pPage.evaluate(() => window.localStorage.removeItem('quriosity_studio_guest_draft_v1'));
      await pCtx.close();
      previewPerf = { smallBell: smallMetrics, largeBenchmarks };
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
