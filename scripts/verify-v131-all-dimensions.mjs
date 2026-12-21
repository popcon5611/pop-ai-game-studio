import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const rootDir = process.cwd();
const testDataDir = path.join(rootDir, 'test-results', 'v131-dims-data');
const outDir = path.join(rootDir, 'data', 'screenshots', 'v131');
fs.rmSync(testDataDir, { recursive: true, force: true });
fs.mkdirSync(testDataDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });
process.env.POP_STUDIO_DATA_DIR = testDataDir;

function findBrowserExecutable() {
  const found = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].find((p) => fs.existsSync(p));
  if (!found) throw new Error('Edge/Chrome not found');
  return found;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.wav': 'audio/wav',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
};

function startStatic(dir, port) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const p = (req.url || '/').split('?')[0];
      const rel = p === '/' ? 'index.html' : p.replace(/^\/+/, '');
      const full = path.join(dir, rel);
      if (!full.startsWith(dir) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      res.setHeader('Content-Type', MIME[path.extname(full).toLowerCase()] || 'application/octet-stream');
      fs.createReadStream(full).pipe(res);
    });
    srv.listen(port, '127.0.0.1', () => resolve(srv));
  });
}

const { startStudioServer } = await import('../dist-server/server/index.js');
const handle = await startStudioServer({ port: 0, rootDir, writePidFile: false });
const baseUrl = `http://127.0.0.1:${handle.port}`;
const uiHeaders = { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' };

const browser = await chromium.launch({
  executablePath: findBrowserExecutable(),
  headless: true,
  args: ['--no-sandbox', '--disable-gpu-sandbox', '--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

const report = [];
try {
  const cases = [
    { dim: '2D', tpl: 'tpl_v13_sky_runner_2d', name: 'Parity Check 2D', shot: 'parity_2d_export.png' },
    { dim: '2.5D', tpl: 'tpl_v13_lantern_town_25d', name: 'Parity Check 2.5D', shot: 'parity_25d_export.png' },
    { dim: '3D', tpl: 'tpl_v13_crystal_citadel_3d', name: 'Parity Check 3D', shot: 'parity_3d_export.png' },
  ];

  for (let i = 0; i < cases.length; i++) {
    const c = cases[i];
    const pRes = await (await fetch(`${baseUrl}/api/v1/projects`, {
      method: 'POST',
      headers: uiHeaders,
      body: JSON.stringify({ name: c.name, templateId: c.tpl, dimension: c.dim }),
    })).json();
    const projectId = pRes.project.id;
    const expRes = await (await fetch(`${baseUrl}/api/v1/projects/${projectId}/export/web`, {
      method: 'POST',
      headers: uiHeaders,
      body: '{}',
    })).json();
    const expDir = expRes.exportResult.exportDir;

    const srv = await startStatic(expDir, 0);
    const expPort = srv.address().port;
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && !m.text().toLowerCase().includes('favicon')) consoleErrors.push(m.text());
    });

    await page.goto(`http://127.0.0.1:${expPort}/`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(c.dim === '3D' ? 2200 : 1100);

    // Verify RPG Parity Drawer opens & shows bag/shop/quest/logic/save
    const rpgBtn = page.getByTestId('btn-toggle-rpg-hud');
    assert.ok(await rpgBtn.isVisible(), `${c.dim} export missing RPG HUD toggle button`);
    await rpgBtn.click();
    await page.waitForTimeout(300);
    const drawerVisible = await page.getByTestId('runtime-rpg-hud-drawer').isVisible();
    assert.equal(drawerVisible, true, `${c.dim} export RPG drawer failed to open`);

    const snap = await page.evaluate(() => window.__POP_STANDALONE__);
    assert.ok(snap && snap.rpgDrawerOpen === true, `${c.dim} missing __POP_STANDALONE__ parity telemetry`);
    await page.screenshot({ path: path.join(outDir, c.shot) });

    await ctx.close();
    await new Promise((r) => srv.close(r));

    report.push({
      dimension: c.dim,
      exportDir: expDir,
      rpgDrawerParity: drawerVisible,
      fps: snap.fps,
      activeSceneName: snap.activeSceneName,
      consoleErrors,
      pageErrors,
      status: pageErrors.length === 0 && consoleErrors.length === 0 ? 'PASS' : 'FAIL',
    });
    console.log(`[PARITY ${c.dim}] FPS=${snap.fps}, drawer=${drawerVisible}, errors=${pageErrors.length + consoleErrors.length}`);
  }

  fs.writeFileSync(path.join(outDir, 'all-dimensions-parity.json'), JSON.stringify(report, null, 2));
  assert.ok(report.every((r) => r.status === 'PASS'), 'One or more dimension parity checks failed');
} finally {
  await browser.close();
  await handle.close();
}
