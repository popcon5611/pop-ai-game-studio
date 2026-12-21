import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const rootDir = path.resolve(process.cwd());
const e2eDataDir = path.join(rootDir, 'test-results', 'e2e-v04-data');
const screenshotDir = path.join(rootDir, 'test-results', 'screenshots', 'v04');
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

const port = 4610;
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

  // 1. Create a 3D Modular World project via API & open it
  const headers = { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' };
  const p3Res = await fetch(`${baseUrl}/api/v1/projects`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'World 3D E2E', templateId: 'tpl_3d_modular_world', dimension: '3D' }),
  });
  assert.equal(p3Res.status, 201);

  await page.reload({ waitUntil: 'networkidle' });
  await page.getByText('World 3D E2E').first().click();
  await page.waitForTimeout(800);

  // Navigate to World Studio
  await page.locator('.header-tab', { hasText: 'World Studio' }).click();
  await page.waitForSelector('[data-testid="world-easy-mode"]');
  await page.getByTestId('biome-village').click();
  await page.getByTestId('btn-generate-world').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(screenshotDir, 'v04-01-world-easy.png') });

  // 2. 3D Terrain Sculptor & Prop Scatter
  await page.getByTestId('tab-world-painter').click();
  await page.waitForSelector('[data-testid="terrain-3d-editor"]');
  await page.getByTestId('terrain-brush-raise').click();
  const terrainCells = page.locator('[data-testid="terrain-3d-editor"] > div').last().locator('> div');
  await terrainCells.nth(100).click();
  await page.getByTestId('btn-scatter-props').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v04-02-terrain-3d.png') });

  // 3. Open in 3D Game Editor
  await page.getByTestId('btn-open-world-in-editor').click();
  await page.waitForSelector('[data-testid="scene-canvas-3d"]');
  await page.waitForTimeout(1600);
  await page.screenshot({ path: path.join(screenshotDir, 'v04-03-world-3d-editor.png') });

  // 4. Play Mode in 3D World
  await page.getByTestId('btn-editor-play').click();
  await page.waitForTimeout(2200);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(600);
  await page.keyboard.up('KeyW');
  await page.screenshot({ path: path.join(screenshotDir, 'v04-04-world-3d-play.png') });
  await page.getByTestId('btn-editor-stop').click();
  await page.waitForTimeout(500);

  // 5. Create 2D Forest Tilemap Project & Paint Tilemap
  const p2Res = await fetch(`${baseUrl}/api/v1/projects`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'World 2D E2E', templateId: 'tpl_2d_forest_tilemap', dimension: '2D' }),
  });
  assert.equal(p2Res.status, 201);

  await page.reload({ waitUntil: 'networkidle' });
  await page.getByText('World 2D E2E').first().click();
  await page.waitForTimeout(700);
  await page.locator('.header-tab', { hasText: 'World Studio' }).click();
  await page.getByTestId('tab-world-painter').click();
  await page.waitForSelector('[data-testid="tilemap-2d-editor"]');
  const tiles = page.locator('[data-testid="tilemap-2d-editor"] > div').last().locator('> div');
  await tiles.nth(30).click();
  await page.getByTestId('btn-world-save').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(screenshotDir, 'v04-05-tilemap-2d.png') });

  // 6. Open 2D Tilemap in Game Editor & Play
  await page.getByTestId('btn-open-world-in-editor').click();
  await page.waitForTimeout(900);
  await page.getByTestId('btn-editor-play').click();
  await page.waitForTimeout(1600);
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(400);
  await page.keyboard.up('KeyD');
  await page.screenshot({ path: path.join(screenshotDir, 'v04-06-tilemap-2d-play.png') });
  await page.getByTestId('btn-editor-stop').click();
  await page.waitForTimeout(400);

  // 7. Multi-Scene Manager & Portal
  await page.locator('.header-tab', { hasText: 'World Studio' }).click();
  await page.getByTestId('tab-world-scenes').click();
  await page.waitForSelector('[data-testid="world-advanced-mode"]');
  await page.getByTestId('btn-add-scene').click();
  await page.waitForTimeout(300);
  await page.getByText('เลือกแก้ไข').first().click();
  await page.waitForTimeout(200);
  await page.getByTestId('btn-add-scene-portal').click();
  await page.getByTestId('btn-world-save').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(screenshotDir, 'v04-07-multi-scene.png') });

  // 8. Command Search (Ctrl+K) + Plain-Thai Help Drawer
  await page.getByTestId('btn-help-drawer').click();
  await page.waitForSelector('[data-testid="help-guide-drawer"]');
  await page.keyboard.press('Control+k');
  await page.waitForSelector('[data-testid="command-palette-modal"]');
  await page.getByTestId('command-palette-input').fill('World');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v04-08-command-help.png') });

  assert.equal(consoleErrors.length, 0, `Console errors found: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors found: ${pageErrors.join('; ')}`);
  assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join('; ')}`);

  console.log('V0.4 E2E PASS: 8/8 screenshots captured with 0 console errors, 0 page errors.');
} finally {
  await browser.close();
  await server.close();
}
