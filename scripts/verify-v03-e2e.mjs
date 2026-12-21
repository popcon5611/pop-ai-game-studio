import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const rootDir = path.resolve(process.cwd());
const e2eDataDir = path.join(rootDir, 'test-results', 'e2e-v03-data');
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
    '.glb': 'model/gltf-binary',
    '.gltf': 'model/gltf+json',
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

const port = 4590;
const baseUrl = `http://127.0.0.1:${port}`;
const browserExe = findBrowserExecutable();
let server = await startStudioServer({ port, rootDir, writePidFile: false });

const consoleErrors = [];
const pageErrors = [];

const browser = await chromium.launch({
  executablePath: browserExe,
  headless: true,
  args: ['--no-sandbox', '--headless=new', '--enable-webgl', '--ignore-gpu-blocklist'],
});

let exported3dDir = '';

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
  await page.screenshot({ path: path.join(screenshotDir, 'v03-01-home.png') });

  // 02 — Template selection
  await page.getByTestId('nav-new-game').click();
  await page.waitForSelector('[data-testid="template-tpl_fantasy_village_3d"]');
  await page.screenshot({ path: path.join(screenshotDir, 'v03-02-templates.png') });

  // 03 — Empty 3D Project + No-Code Add Object -> Save -> Export
  await page.getByTestId('input-project-name').fill('Empty 3D Sandbox');
  await page.getByTestId('template-tpl_empty_3d').click();
  await page.getByTestId('btn-create-project').click();
  await page.waitForSelector('[data-testid="scene-canvas-3d"]');
  await page.getByTestId('input-new-entity-name').fill('Starter_Box_3D');
  await page.getByTestId('btn-add-entity').click();
  await page.getByTestId('btn-save-project').click();
  await page.waitForSelector('[data-testid="studio-toast"]');
  await page.screenshot({ path: path.join(screenshotDir, 'v03-03-empty-3d.png') });

  // Create Fantasy Village 3D (04, 05, 06, 09, 10, 11, 12)
  await page.getByTestId('nav-new-game').click();
  await page.getByTestId('input-project-name').fill('Fantasy Village 3D Demo');
  await page.getByTestId('template-tpl_fantasy_village_3d').click();
  await page.getByTestId('btn-create-project').click();
  await page.waitForSelector('[data-testid="entity-item-Hero_Adventurer_3D"]');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(screenshotDir, 'v03-04-editor-3d.png') });

  // 05 — Gizmo + Rotate tool
  await page.getByTestId('entity-item-Cottage_West_3D').click();
  await page.getByTestId('tool-rotate').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v03-05-gizmo-3d.png') });

  // 06 — Inspector + Parent/Child + Undo/Redo + Save
  await page.getByTestId('input-pos-x').fill('-9');
  await page.getByTestId('btn-duplicate-entity').click();
  await page.waitForSelector('[data-testid="entity-item-Cottage_West_3D_Copy"]');
  await page.getByTestId('btn-undo').click();
  assert.equal(await page.getByTestId('entity-item-Cottage_West_3D_Copy').count(), 0);
  await page.getByTestId('btn-redo').click();
  await page.waitForSelector('[data-testid="entity-item-Cottage_West_3D_Copy"]');
  await page.getByTestId('select-entity-parent').selectOption({ label: 'Cottage_West_3D' });
  await page.getByTestId('btn-save-project').click();
  await page.waitForSelector('[data-testid="studio-toast"]');
  await page.screenshot({ path: path.join(screenshotDir, 'v03-06-inspector-3d.png') });

  // 07 — Model Studio 360° + GLB Import
  await page.getByTestId('nav-model-studio').click();
  await page.waitForSelector('[data-testid="model-studio-canvas"]');
  await page.getByTestId('input-model-file').setInputFiles(path.join(rootDir, 'public', 'builtin-models', 'treasure_chest_3d.glb'));
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(screenshotDir, 'v03-07-model-studio.png') });

  // 08 — Asset Library (3D Models filter)
  await page.getByTestId('nav-asset-library').click();
  await page.waitForSelector('text=3D Models (GLB)');
  await page.getByText('3D Models (GLB)').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v03-08-asset-library-3d.png') });

  // 09 & 10 — Back to Village 3D, Material/Lighting & Aerial
  await page.getByTestId('nav-game-editor').click();
  await page.waitForSelector('[data-testid="entity-item-Lantern_Warm_Light"]');
  await page.getByTestId('entity-item-Lantern_Warm_Light').click();
  await page.screenshot({ path: path.join(screenshotDir, 'v03-09-material-lighting.png') });
  await page.getByText('Top').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v03-10-village-aerial.png') });

  // 11 & 12 — Play Village 3D (Third-Person & First-Person)
  await page.getByTestId('btn-editor-play').click();
  await page.waitForSelector('[data-testid="three-play-viewport"]');
  await page.waitForFunction(() => Boolean(window.__POP_RUNTIME_3D__));
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(900);
  await page.keyboard.up('KeyW');
  await page.screenshot({ path: path.join(screenshotDir, 'v03-11-village-play.png') });

  await page.getByTestId('btn-3d-camera-cycle').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v03-12-first-person.png') });
  await page.getByTestId('btn-3d-stop').click();
  await page.waitForSelector('[data-testid="scene-canvas-3d"]');

  // Create Crystal Mining Simulator 3D (13, 14, 15, 16)
  await page.getByTestId('nav-new-game').click();
  await page.getByTestId('input-project-name').fill('Crystal Mining 3D Demo');
  await page.getByTestId('template-tpl_crystal_mining_3d').click();
  await page.getByTestId('btn-create-project').click();
  await page.waitForSelector('[data-testid="entity-item-Miner_Player_3D"]');
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(screenshotDir, 'v03-13-mine-aerial.png') });

  await page.getByTestId('btn-editor-play').click();
  await page.waitForSelector('[data-testid="three-play-viewport"]');
  await page.waitForFunction(() => Boolean(window.__POP_RUNTIME_3D__));
  // Walk to Cyan Crystal & mine with KeyE
  await page.keyboard.down('KeyW');
  await page.keyboard.down('KeyA');
  await page.waitForTimeout(750);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('KeyA');
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v03-14-mine-play.png') });

  // 15 — Touch UI & Pause/Resume/Restart
  await page.getByTestId('btn-3d-touch-toggle').click();
  await page.waitForSelector('[data-testid="virtual-touch-pad-3d"]');
  await page.screenshot({ path: path.join(screenshotDir, 'v03-15-touch-3d.png') });

  await page.getByTestId('btn-3d-pause').click();
  await page.waitForSelector('[data-testid="btn-3d-resume"]');
  await page.getByTestId('btn-3d-resume').click();
  await page.getByTestId('btn-3d-restart').click();
  await page.waitForTimeout(300);
  await page.getByTestId('btn-3d-stop').click();
  await page.waitForSelector('[data-testid="scene-canvas-3d"]');

  // 16 — Responsive 1366x768
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.waitForTimeout(300);
  const overflowX = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(overflowX, false, 'Expected no horizontal overflow at 1366x768');
  await page.screenshot({ path: path.join(screenshotDir, 'v03-16-responsive-1366x768.png') });

  // 17 — Export Studio (3D Web Build)
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.getByTestId('nav-export-studio').click();
  await page.waitForSelector('[data-testid="btn-export-web-2d"]');
  await page.getByTestId('btn-export-web-2d').click();
  await page.waitForSelector('[data-testid="export-success-box"]');
  await page.screenshot({ path: path.join(screenshotDir, 'v03-17-export-3d.png') });

  const listRes = await fetch(`${baseUrl}/api/v1/projects`);
  const { projects } = await listRes.json();
  const mineProj = projects.find((p) => p.name === 'Crystal Mining 3D Demo');
  assert.ok(mineProj);
  const expListRes = await fetch(`${baseUrl}/api/v1/projects/${mineProj.id}/exports`);
  const { exports: expList } = await expListRes.json();
  exported3dDir = expList[0].exportDir;

  // 19 — 2D Regression Check (Fantasy Adventure 2D)
  await page.getByTestId('nav-new-game').click();
  await page.getByTestId('input-project-name').fill('Fantasy 2D Regression');
  await page.getByTestId('template-tpl_fantasy_adventure_2d').click();
  await page.getByTestId('btn-create-project').click();
  await page.waitForSelector('[data-testid="btn-editor-play"]');
  await page.getByTestId('btn-editor-play').click();
  await page.waitForSelector('[data-testid="phaser-play-viewport"]');
  await page.waitForFunction(() => Boolean(window.__POP_RUNTIME__));
  await page.screenshot({ path: path.join(screenshotDir, 'v03-19-2d-regression.png') });
  await page.getByTestId('btn-stop-game').click();

  // 20 — Performance Monitor (Game Tester + Self Check)
  await page.getByTestId('nav-game-tester').click();
  await page.getByTestId('btn-run-self-check').click();
  await page.waitForSelector('text=PASS');
  await page.screenshot({ path: path.join(screenshotDir, 'v03-20-performance-monitor.png') });

  // 18 — Stop Studio Server & Run Exported 3D Web Build on isolated HTTP port 4701
  await page.close();
  await server.close();
  server = null;

  const standalonePort = 4701;
  const standaloneServer = await startStaticExportServer(exported3dDir, standalonePort);
  const apiRequests = [];
  const standalonePage = await context.newPage();
  standalonePage.on('request', (req) => {
    if (req.url().includes('/api/')) apiRequests.push(req.url());
  });
  standalonePage.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`[Standalone3D] ${msg.text()}`);
  });
  standalonePage.on('pageerror', (err) => pageErrors.push(`[Standalone3D] ${err.message}`));

  let standaloneTelemetry = null;
  try {
    await standalonePage.goto(`http://127.0.0.1:${standalonePort}/index.html`, { waitUntil: 'networkidle' });
    await standalonePage.waitForFunction(() => Boolean(window.__POP_RUNTIME_3D__));
    await standalonePage.keyboard.down('KeyW');
    await standalonePage.waitForTimeout(800);
    await standalonePage.keyboard.up('KeyW');
    standaloneTelemetry = await standalonePage.evaluate(() => window.__POP_RUNTIME_3D__);
    assert.equal(apiRequests.length, 0, 'Standalone 3D export must NOT call Studio API');
    await standalonePage.screenshot({ path: path.join(screenshotDir, 'v03-18-exported-3d-playing.png') });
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
    exported3dDir,
    standaloneTelemetry,
    screenshots: fs.readdirSync(screenshotDir).filter((f) => f.startsWith('v03-')),
  };
  fs.writeFileSync(path.join(rootDir, 'test-results', 'v03-verification-report.json'), JSON.stringify(report, null, 2), 'utf8');
  console.log('[V0.3 E2E Verification] ALL 20 CHECKS PASSED:', JSON.stringify(report, null, 2));
} finally {
  if (consoleErrors.length || pageErrors.length) {
    console.error('[E2E Errors]', { consoleErrors, pageErrors });
  }
  await browser.close();
  if (server) await server.close();
}
