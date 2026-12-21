import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const rootDir = path.resolve(process.cwd());
const e2eDataDir = path.join(rootDir, 'test-results', 'e2e-v06-data');
const screenshotDir = path.join(rootDir, 'test-results', 'screenshots', 'v06');
fs.rmSync(e2eDataDir, { recursive: true, force: true });
fs.mkdirSync(e2eDataDir, { recursive: true });
fs.mkdirSync(screenshotDir, { recursive: true });
process.env.POP_STUDIO_DATA_DIR = e2eDataDir;

const { startStudioServer } = await import('../dist-server/server/index.js');

function findBrowserExecutable() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error('Edge/Chrome not found');
  return found;
}

const port = 4620;
const server = await startStudioServer({ port, rootDir, writePidFile: false });
const baseUrl = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({
  executablePath: findBrowserExecutable(),
  headless: true,
  args: ['--no-sandbox', '--headless=new', '--enable-webgl', '--ignore-gpu-blocklist'],
});

const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];

try {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('requestfailed', (req) => failedRequests.push(`${req.method()} ${req.url()}`));

  await page.goto(baseUrl, { waitUntil: 'networkidle' });

  // Create Empty 2D project purely via API/Wizard and build No-Code mini-game
  const headers = { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' };
  const emptyRes = await fetch(`${baseUrl}/api/v1/projects`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'NoCode Empty MiniGame', templateId: 'tpl_empty_2d', dimension: '2D' }),
  });
  assert.equal(emptyRes.status, 201);

  await page.reload({ waitUntil: 'networkidle' });
  await page.getByText('NoCode Empty MiniGame').first().click();
  await page.waitForTimeout(700);

  // 1. Open Visual Logic Easy Mode & install templates + add custom rule
  await page.locator('.header-tab', { hasText: 'Visual Logic' }).click();
  await page.waitForSelector('[data-testid="tab-logic-easy"]');
  await page.getByTestId('tpl-logic-tpl_coin_collect').click();
  await page.getByTestId('input-rule-name').fill('กดโต้ตอบ -> เพิ่ม 25 เหรียญ');
  await page.getByTestId('btn-add-rule').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v06-01-easy-eca.png') });

  // 2. Variable Manager
  await page.getByTestId('input-var-name').fill('magicPower');
  await page.getByTestId('btn-add-var').click();
  await page.getByTestId('btn-save-logic').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(screenshotDir, 'v06-02-variables-validation.png') });

  // 3. Advanced Node Graph
  await page.getByTestId('tab-logic-graph').click();
  await page.waitForSelector('[data-testid="node-graph-canvas"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v06-03-node-graph.png') });

  // 4. Event Simulator
  await page.getByTestId('tab-logic-simulator').click();
  await page.waitForSelector('[data-testid="event-simulator-panel"]');
  await page.getByTestId('sim-fire-on_collect').click();
  await page.getByTestId('sim-fire-on_collect').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v06-04-event-simulator.png') });

  // 5. Validation warning when referencing missing scene or variable
  await page.getByTestId('tab-logic-easy').click();
  await page.getByTestId('tpl-logic-tpl_door_key').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v06-05-loop-guard-validation.png') });

  // 6. Save & Reload Empty project and test Play Mode + Logic HUD
  await page.getByTestId('btn-save-logic').click();
  await page.waitForTimeout(400);
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByText('NoCode Empty MiniGame').first().click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(screenshotDir, 'v06-07-empty-project-nocode.png') });

  await page.getByTestId('btn-editor-play').click();
  await page.waitForSelector('[data-testid="btn-toggle-rpg-hud"]');
  await page.getByTestId('btn-toggle-rpg-hud').click();
  await page.waitForSelector('[data-testid="hud-tab-logic"]');
  await page.getByTestId('hud-tab-logic').click();
  await page.waitForSelector('[data-testid="hud-logic-panel"]');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(screenshotDir, 'v06-06-2d-play-logic.png') });
  await page.getByTestId('btn-editor-stop').click();
  await page.waitForTimeout(400);

  // 8. Export Empty-start No-Code mini-game to Standalone Web Build
  await page.getByText('Export Studio').first().click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: /ส่งออกเกม Web/i }).click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(screenshotDir, 'v06-08-empty-to-export.png') });

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join('; ')}`);

  console.log('V0.6 E2E PASS: 8/8 screenshots captured with 0 console errors, 0 page errors.');
} finally {
  await browser.close();
  await server.close();
}
