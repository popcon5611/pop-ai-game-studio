import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const rootDir = path.resolve(process.cwd());
const e2eDataDir = path.join(rootDir, 'test-results', 'e2e-v09-data');
const screenshotDir = path.join(rootDir, 'test-results', 'screenshots', 'v09');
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
    '.txt': 'text/plain; charset=utf-8',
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
  return new Promise((resolve) => srv.listen(port, '127.0.0.1', () => resolve(srv)));
}

const port = 4635;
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
  const headers = { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' };
  const p2Res = await fetch(`${baseUrl}/api/v1/projects`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'V09 Export 2D', templateId: 'tpl_fantasy_adventure_2d', dimension: '2D' }),
  });
  const { project: proj2d } = await p2Res.json();

  const p3Res = await fetch(`${baseUrl}/api/v1/projects`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'V09 Export 3D', templateId: 'tpl_fantasy_village_3d', dimension: '3D' }),
  });
  const { project: proj3d } = await p3Res.json();

  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('requestfailed', (req) => failedRequests.push(`${req.method()} ${req.url()}`));

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.getByText('V09 Export 2D').first().click();
  await page.waitForTimeout(600);

  // 1. Pre-Build Readiness Check
  await page.getByText('Export Studio').first().click();
  await page.waitForSelector('[data-testid="prebuild-readiness-panel"]');
  await page.waitForSelector('[data-testid="toolchain-matrix-panel"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v09-01-prebuild-check.png') });

  // 2. Honest Toolchain Matrix
  await page.getByTestId('toolchain-matrix-panel').scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(screenshotDir, 'v09-02-toolchain-matrix.png') });

  // 3. Export 2D Build + Manifest
  await page.getByTestId('btn-export-web').scrollIntoViewIfNeeded();
  await page.getByTestId('btn-export-web').click();
  await page.waitForSelector('[data-testid="export-success-banner"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v09-03-web-export-2d-manifest.png') });

  // 6. Fixed Mobile Portrait 360x800 (.left-rail cleanly hidden)
  await page.setViewportSize({ width: 360, height: 800 });
  await page.waitForSelector('[data-testid="mobile-bottom-nav"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v09-06-mobile-fixed-360x800.png') });

  // Export both 2D & 3D via API and test on isolated static HTTP ports 4710 & 4711
  const exp2d = await (
    await fetch(`${baseUrl}/api/v1/projects/${proj2d.id}/export/web`, { method: 'POST', headers, body: '{}' })
  ).json();
  const exp3d = await (
    await fetch(`${baseUrl}/api/v1/projects/${proj3d.id}/export/web`, { method: 'POST', headers, body: '{}' })
  ).json();

  const srv2d = await startStaticExportServer(exp2d.exportResult.exportDir, 4710);
  const srv3d = await startStaticExportServer(exp3d.exportResult.exportDir, 4711);

  try {
    const isoCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const isoPage = await isoCtx.newPage();
    let studioApiCalls = 0;
    isoPage.on('request', (req) => {
      if (req.url().includes('/api/v1/') || req.url().includes(':4635')) studioApiCalls += 1;
    });
    isoPage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    isoPage.on('pageerror', (err) => pageErrors.push(err.message));

    // 4. Isolated 2D Export Playback
    await isoPage.goto('http://127.0.0.1:4710', { waitUntil: 'networkidle' });
    await isoPage.waitForTimeout(1200);
    await isoPage.screenshot({ path: path.join(screenshotDir, 'v09-04-exported-2d-isolated.png') });

    // 5. Isolated 3D Export Playback
    await isoPage.goto('http://127.0.0.1:4711', { waitUntil: 'networkidle' });
    await isoPage.waitForTimeout(1800);
    await isoPage.screenshot({ path: path.join(screenshotDir, 'v09-05-exported-3d-isolated.png') });

    assert.equal(studioApiCalls, 0, 'Exported build must not call Studio backend API');
    await isoCtx.close();
  } finally {
    srv2d.close();
    srv3d.close();
  }

  // Write real measured performance baseline
  const distAssetsDir = path.join(rootDir, 'dist', 'assets');
  const assetSizesKb = fs.existsSync(distAssetsDir)
    ? fs.readdirSync(distAssetsDir).map((name) => ({
        file: name,
        kb: Number((fs.statSync(path.join(distAssetsDir, name)).size / 1024).toFixed(1)),
      }))
    : [];

  fs.writeFileSync(
    path.join(rootDir, 'test-results', 'v09-performance-baseline.json'),
    JSON.stringify(
      {
        measuredAt: new Date().toISOString(),
        export2dBytes: exp2d.exportResult.totalBytes,
        export3dBytes: exp3d.exportResult.totalBytes,
        distChunksKb: assetSizesKb,
      },
      null,
      2
    )
  );

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join('; ')}`);

  console.log('V0.9 E2E PASS: 6/6 screenshots + isolated 2D/3D export playback verified with 0 errors.');
} finally {
  await browser.close();
  await server.close();
}
