import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const rootDir = path.resolve(process.cwd());
const e2eDataDir = path.join(rootDir, 'test-results', 'e2e-v05-data');
const screenshotDir = path.join(rootDir, 'test-results', 'screenshots', 'v05');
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

const port = 4615;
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

  const headers = { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' };
  const p2Res = await fetch(`${baseUrl}/api/v1/projects`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'RPG 2D V05', templateId: 'tpl_fantasy_adventure_2d', dimension: '2D' }),
  });
  assert.equal(p2Res.status, 201);

  const p3Res = await fetch(`${baseUrl}/api/v1/projects`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'Mine 3D V05', templateId: 'tpl_crystal_mining_3d', dimension: '3D' }),
  });
  assert.equal(p3Res.status, 201);

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.getByText('RPG 2D V05').first().click();
  await page.waitForTimeout(700);

  // 1. Game Modules Library
  await page.getByText('Game Modules').first().click();
  await page.waitForSelector('[data-testid="tab-modules-library"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v05-01-module-library.png') });

  // 2. Install mod_egg_gacha & inspect config
  await page.getByTestId('btn-install-mod_egg_gacha').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v05-02-module-config.png') });

  // 3. Data Tables: add custom item & save
  await page.getByTestId('tab-modules-tables').click();
  await page.waitForSelector('[data-testid="data-tables-editor"]');
  await page.getByTestId('input-new-item-name').fill('ดาบคริสตัล V05');
  await page.getByTestId('btn-add-item').click();
  await page.getByTestId('btn-save-modules').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(screenshotDir, 'v05-03-data-tables.png') });

  // 4. Live Module Playground
  await page.getByTestId('tab-modules-playground').click();
  await page.waitForSelector('[data-testid="module-playground"]');
  await page.locator('[data-testid^="pg-buy-"]').first().click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v05-04-module-playground.png') });

  // 5. 2D RPG HUD in Play Mode
  await page.locator('.header-tab', { hasText: 'Game Studio' }).click();
  await page.waitForSelector('[data-testid="btn-editor-play"]');
  await page.getByTestId('btn-editor-play').click();
  await page.waitForSelector('[data-testid="btn-toggle-rpg-hud"]');
  await page.getByTestId('btn-toggle-rpg-hud').click();
  await page.waitForSelector('[data-testid="runtime-rpg-hud-drawer"]');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(screenshotDir, 'v05-05-2d-rpg-hud-play.png') });
  await page.getByTestId('btn-editor-stop').click();
  await page.waitForTimeout(400);

  // 6. Switch to 3D Mine project & open RPG HUD in 3D Play Mode
  await page.getByText('หน้าแรก').first().click();
  await page.waitForTimeout(400);
  await page.getByText('Mine 3D V05').first().click();
  await page.waitForTimeout(900);
  await page.getByTestId('btn-editor-play').click();
  await page.waitForSelector('[data-testid="btn-toggle-rpg-hud"]');
  await page.getByTestId('btn-toggle-rpg-hud').click();
  await page.waitForTimeout(1600);
  await page.screenshot({ path: path.join(screenshotDir, 'v05-06-3d-mine-hud-play.png') });
  await page.getByTestId('btn-editor-stop').click();
  await page.waitForTimeout(400);

  // 7. Second project Game Modules isolation check
  await page.getByText('Game Modules').first().click();
  await page.waitForSelector('[data-testid="tab-modules-library"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v05-07-second-project-reuse.png') });

  // 8. Plain-Thai Error Guidance triggered cleanly
  await page.getByTestId('btn-uninstall-mod_player_stats').click();
  await page.waitForSelector('[data-testid="plain-thai-error-guidance"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v05-08-error-guidance.png') });

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join('; ')}`);

  console.log('V0.5 E2E PASS: 8/8 screenshots captured with 0 console errors, 0 page errors.');
} finally {
  await browser.close();
  await server.close();
}
