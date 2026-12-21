import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const rootDir = path.resolve(process.cwd());
const e2eDataDir = path.join(rootDir, 'test-results', 'e2e-v02-data');
const screenshotDir = path.join(rootDir, 'test-results', 'screenshots');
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

function startStaticExportServer(exportDir, port) {
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
  };
  const srv = http.createServer((req, res) => {
    const reqPath = new URL(req.url || '/', `http://127.0.0.1:${port}`).pathname;
    const rel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
    const filePath = path.join(exportDir, rel);
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });
  return new Promise((resolve) => {
    srv.listen(port, '127.0.0.1', () => resolve(srv));
  });
}

const port = 4589;
const baseUrl = `http://127.0.0.1:${port}`;
const browserExe = findBrowserExecutable();
let server = await startStudioServer({ port, rootDir, writePidFile: false });

const consoleErrors = [];
const pageErrors = [];

const browser = await chromium.launch({
  executablePath: browserExe,
  headless: true,
  args: ['--no-sandbox', '--headless=new'],
});

let exportedDir = '';

try {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  // 01 — Home
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=ยินดีต้อนรับสู่ POP AI GAME STUDIO');
  await page.screenshot({ path: path.join(screenshotDir, 'v02-01-home.png') });

  // 02 — Template Selection
  await page.getByTestId('nav-new-game').click();
  await page.waitForSelector('[data-testid="template-tpl_fantasy_adventure_2d"]');
  await page.screenshot({ path: path.join(screenshotDir, 'v02-02-templates.png') });

  // Verify Empty 2D Project creation
  await page.getByTestId('input-project-name').fill('โปรเจกต์ 2D ว่างทดสอบ');
  await page.getByTestId('template-tpl_empty_2d').click();
  await page.getByTestId('btn-create-project').click();
  await page.waitForSelector('[data-testid="scene-canvas-2d"]');

  // Create Template A — Fantasy Adventure 2D
  await page.getByTestId('nav-new-game').click();
  await page.getByTestId('input-project-name').fill('Fantasy Adventure 2D Demo');
  await page.getByTestId('template-tpl_fantasy_adventure_2d').click();
  await page.getByTestId('btn-create-project').click();
  await page.waitForSelector('[data-testid="entity-item-Fantasy_Hero"]');

  // Test Inspector edits, Duplicate, Undo/Redo, Group, Save
  await page.getByTestId('entity-item-Village_Elder').click();
  await page.getByTestId('input-pos-x').fill('410');
  await page.getByTestId('btn-duplicate-entity').click();
  await page.waitForSelector('[data-testid="entity-item-Village_Elder_Copy"]');
  await page.getByTestId('btn-undo').click();
  assert.equal(await page.getByTestId('entity-item-Village_Elder_Copy').count(), 0);
  await page.getByTestId('btn-redo').click();
  await page.waitForSelector('[data-testid="entity-item-Village_Elder_Copy"]');

  // Select Coin & show Inspector + Components
  await page.getByTestId('entity-item-Gold_Coin_1').click();
  await page.waitForSelector('[data-testid="input-collectible-points"]');
  await page.getByTestId('input-collectible-points').fill('20');
  await page.getByTestId('btn-save-project').click();
  await page.waitForSelector('[data-testid="studio-toast"]');

  // 03 & 04 — 2D Scene Editor & Inspector/Components
  await page.screenshot({ path: path.join(screenshotDir, 'v02-03-scene-editor-2d.png') });
  await page.screenshot({ path: path.join(screenshotDir, 'v02-04-inspector-components.png') });

  // 05 — Asset Library + PNG Upload + Place in Scene
  await page.getByTestId('nav-asset-library').click();
  await page.waitForSelector('[data-testid="asset-card-ast_builtin_house"]');
  await page.getByTestId('input-asset-name').fill('Custom_Moss_Rock');
  await page
    .getByTestId('input-asset-file')
    .setInputFiles(path.join(rootDir, 'public', 'builtin-assets', 'fantasy_rock.png'));
  await page.waitForSelector('text=Custom_Moss_Rock');
  await page.screenshot({ path: path.join(screenshotDir, 'v02-05-asset-library.png') });

  // Return to Fantasy Adventure Editor (06)
  await page.getByTestId('nav-game-editor').click();
  await page.waitForSelector('[data-testid="entity-item-Fantasy_Hero"]');
  await page.screenshot({ path: path.join(screenshotDir, 'v02-06-fantasy-editor.png') });

  // 07 — Play Fantasy Adventure 2D, move hero right to collect coins, Pause/Resume/Restart/Stop
  const origCoinsBeforePlay = await page.getByTestId('entity-item-Gold_Coin_1').count();
  assert.equal(origCoinsBeforePlay, 1);

  await page.getByTestId('btn-editor-play').click();
  await page.waitForSelector('[data-testid="phaser-play-viewport"]');
  await page.waitForFunction(() => Boolean(window.__POP_RUNTIME__));

  // Move right to collect Gold_Coin_1..3
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(1800);
  await page.keyboard.up('ArrowRight');

  const fantasyRuntime = await page.evaluate(() => window.__POP_RUNTIME__);
  assert.ok(fantasyRuntime.state.score >= 20, `Expected score >= 20 after collecting edited coin, got ${fantasyRuntime.state.score}`);
  await page.screenshot({ path: path.join(screenshotDir, 'v02-07-fantasy-playing.png') });

  // Pause -> Resume -> Restart -> Stop
  await page.getByTestId('btn-pause-game').click();
  await page.waitForSelector('[data-testid="btn-resume-game"]');
  await page.getByTestId('btn-resume-game').click();
  await page.waitForSelector('[data-testid="btn-pause-game"]');
  await page.getByTestId('btn-restart-game').click();
  await page.waitForTimeout(300);
  const afterRestart = await page.evaluate(() => window.__POP_RUNTIME__);
  assert.equal(afterRestart.state.score, 0);

  await page.getByTestId('btn-stop-game').click();
  await page.waitForSelector('[data-testid="scene-canvas-2d"]');
  // Verify Play Mode did NOT destroy original coins in Editor
  assert.equal(await page.getByTestId('entity-item-Gold_Coin_1').count(), 1);

  // Create Template B — Crystal Platformer (08 & 09)
  await page.getByTestId('nav-new-game').click();
  await page.getByTestId('input-project-name').fill('Crystal Platformer Demo');
  await page.getByTestId('template-tpl_crystal_platformer_2d').click();
  await page.getByTestId('btn-create-project').click();
  await page.waitForSelector('[data-testid="entity-item-Crystal_Hero"]');
  await page.screenshot({ path: path.join(screenshotDir, 'v02-08-crystal-editor.png') });

  await page.getByTestId('btn-editor-play').click();
  await page.waitForSelector('[data-testid="phaser-play-viewport"]');
  await page.waitForFunction(() => Boolean(window.__POP_RUNTIME__));
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(700);
  await page.keyboard.press('Space');
  await page.waitForTimeout(500);
  await page.keyboard.up('ArrowRight');
  const crystalRuntime = await page.evaluate(() => window.__POP_RUNTIME__);
  assert.ok(crystalRuntime.playerPos.x > 140, 'Expected Crystal Hero to move right');
  await page.screenshot({ path: path.join(screenshotDir, 'v02-09-crystal-playing.png') });
  await page.getByTestId('btn-stop-game').click();

  // 10 — Responsive 1366x768 check
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.waitForTimeout(300);
  const overflowX = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(overflowX, false, 'Expected no horizontal overflow at 1366x768');
  await page.screenshot({ path: path.join(screenshotDir, 'v02-10-responsive-1366x768.png') });

  // Restore 1920x1080 & Export Fantasy Adventure 2D to Standalone Web Build (11)
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.getByTestId('nav-projects').click();
  await page.waitForSelector('text=Fantasy Adventure 2D Demo');
  const listRes = await fetch(`${baseUrl}/api/v1/projects`);
  const { projects } = await listRes.json();
  const fantasyProj = projects.find((p) => p.name === 'Fantasy Adventure 2D Demo');
  assert.ok(fantasyProj);
  await page.getByTestId(`btn-open-project-${fantasyProj.id}`).click();
  await page.waitForSelector('[data-testid="entity-item-Fantasy_Hero"]');

  await page.getByTestId('nav-export-studio').click();
  await page.waitForSelector('[data-testid="btn-export-web-2d"]');
  await page.getByTestId('btn-export-web-2d').click();
  await page.waitForSelector('[data-testid="export-success-box"]');
  await page.screenshot({ path: path.join(screenshotDir, 'v02-11-export-studio.png') });

  const exportsRes = await fetch(`${baseUrl}/api/v1/projects/${fantasyProj.id}/exports`);
  const { exports: exportList } = await exportsRes.json();
  assert.ok(exportList.length > 0);
  exportedDir = exportList[0].exportDir;

  // 12 — Stop Studio Server COMPLETELY and test Standalone Web Export on isolated HTTP Server (port 4699)
  await page.close();
  await server.close();
  server = null;

  const standalonePort = 4699;
  const standaloneServer = await startStaticExportServer(exportedDir, standalonePort);
  const apiRequestsAttempted = [];
  const standalonePage = await context.newPage();
  standalonePage.on('request', (req) => {
    if (req.url().includes('/api/')) apiRequestsAttempted.push(req.url());
  });
  standalonePage.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`[Standalone] ${msg.text()}`);
  });
  standalonePage.on('pageerror', (err) => pageErrors.push(`[Standalone] ${err.message}`));

  try {
    await standalonePage.goto(`http://127.0.0.1:${standalonePort}/index.html`, { waitUntil: 'networkidle' });
    await standalonePage.waitForFunction(() => Boolean(window.__POP_STANDALONE__));
    await standalonePage.keyboard.down('ArrowRight');
    await standalonePage.waitForTimeout(1400);
    await standalonePage.keyboard.up('ArrowRight');
    const standaloneState = await standalonePage.evaluate(() => window.__POP_STANDALONE__);
    assert.ok(standaloneState.score >= 20, `Expected standalone exported game to collect coins, got score=${standaloneState.score}`);
    assert.equal(apiRequestsAttempted.length, 0, 'Standalone exported game must NOT call Studio API');
    await standalonePage.screenshot({ path: path.join(screenshotDir, 'v02-12-exported-web-playing.png') });
  } finally {
    await new Promise((resolve) => standaloneServer.close(() => resolve()));
  }

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);

  const report = {
    timestamp: new Date().toISOString(),
    browserExecutable: browserExe,
    consoleErrorCount: consoleErrors.length,
    pageErrorCount: pageErrors.length,
    exportedDir,
    screenshots: fs.readdirSync(screenshotDir).filter((f) => f.startsWith('v02-')),
  };
  fs.writeFileSync(path.join(rootDir, 'test-results', 'v02-verification-report.json'), JSON.stringify(report, null, 2), 'utf8');
  console.log('[V0.2 E2E Verification] ALL 12 CHECKS PASSED:', JSON.stringify(report, null, 2));
} finally {
  await browser.close();
  if (server) await server.close();
}
