import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const rootDir = path.resolve(process.cwd());
const e2eDataDir = path.join(rootDir, 'test-results', 'e2e-v10-rc-data');
const screenshotDir = path.join(rootDir, 'test-results', 'screenshots', 'v10-rc');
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

const port = 4640;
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
  const pRes = await fetch(`${baseUrl}/api/v1/projects`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'NonCoder First Game', templateId: 'tpl_empty_2d', dimension: '2D' }),
  });
  assert.equal(pRes.status, 201);
  const { project: emptyProj } = await pRes.json();

  // 1920x1080 Non-Coder Empty-to-Export Flow
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await ctx.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('requestfailed', (req) => failedRequests.push(`${req.method()} ${req.url()}`));

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.screenshot({ path: path.join(screenshotDir, 'v10-rc-01-home-1920x1080.png') });

  await page.getByText('NonCoder First Game').first().click();
  await page.waitForTimeout(600);

  // World Studio -> Generate Forest
  await page.locator('.header-tab', { hasText: 'World Studio' }).click();
  await page.waitForSelector('[data-testid="btn-generate-world"]');
  await page.getByTestId('btn-generate-world').click();
  await page.getByTestId('btn-world-save').click();
  await page.waitForTimeout(300);

  // Character Studio -> Add Pet & Spawn
  await page.locator('.header-tab', { hasText: 'Character Studio' }).click();
  await page.waitForSelector('[data-testid="btn-add-character"]');
  await page.getByTestId('input-char-name').fill('คู่หู RC');
  await page.getByTestId('btn-add-character').click();
  await page.getByTestId('btn-spawn-character').click();
  await page.getByTestId('btn-save-characters').click();
  await page.waitForTimeout(300);

  // Visual Logic -> 1-Click Template Rule
  await page.locator('.header-tab', { hasText: 'Visual Logic' }).click();
  await page.waitForSelector('[data-testid="tpl-logic-tpl_coin_collect"]');
  await page.getByTestId('tpl-logic-tpl_coin_collect').click();
  await page.getByTestId('btn-save-logic').click();
  await page.waitForTimeout(300);

  // UI Studio -> Add HUD Widget
  await page.locator('.header-tab', { hasText: 'UI Studio' }).click();
  await page.waitForSelector('[data-testid="btn-add-widget-text"]');
  await page.getByTestId('btn-add-widget-text').click();
  await page.getByTestId('btn-save-ui').click();
  await page.waitForTimeout(300);

  // Game Editor -> 5 consecutive Play/Stop cycles
  await page.locator('.header-tab', { hasText: 'Game Studio' }).click();
  await page.waitForSelector('[data-testid="btn-editor-play"]');
  for (let cycle = 0; cycle < 5; cycle++) {
    await page.getByTestId('btn-editor-play').click();
    await page.waitForTimeout(550);
    await page.getByTestId('btn-editor-stop').click();
    await page.waitForTimeout(250);
  }

  // Export Studio -> Export Non-Coder Empty-start Game
  await page.getByText('Export Studio').first().click();
  await page.waitForSelector('[data-testid="btn-export-web"]');
  await page.getByTestId('btn-export-web').click();
  await page.waitForSelector('[data-testid="export-success-banner"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v10-rc-02-noncoder-empty-export.png') });

  // Verify isolated exported playback on port 4720
  const exportsList = await (await fetch(`${baseUrl}/api/v1/projects/${emptyProj.id}/exports`)).json();
  const latestExportDir = exportsList.exports[0].exportDir;
  const isoSrv = await startStaticExportServer(latestExportDir, 4720);
  try {
    const isoCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const isoPage = await isoCtx.newPage();
    let studioApiCalls = 0;
    isoPage.on('request', (req) => {
      if (req.url().includes('/api/v1/') || req.url().includes(':4640')) studioApiCalls += 1;
    });
    isoPage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    isoPage.on('pageerror', (err) => pageErrors.push(err.message));

    await isoPage.goto('http://127.0.0.1:4720', { waitUntil: 'networkidle' });
    await isoPage.waitForTimeout(1200);
    await isoPage.screenshot({ path: path.join(screenshotDir, 'v10-rc-03-exported-playing-4720.png') });
    assert.equal(studioApiCalls, 0);
    await isoCtx.close();
  } finally {
    isoSrv.close();
  }

  // Audit all 15 screens at 1366x768
  await page.setViewportSize({ width: 1366, height: 768 });
  const navLabels = [
    'หน้าแรก',
    'คลังโปรเจกต์',
    'หน้าสร้างเกมใหม่',
    'Game Editor',
    'World Studio',
    'Model Studio',
    'Character Studio',
    'Asset Library',
    'Game Modules',
    'Visual Logic',
    'UI Studio',
    'AI Studio',
    'Game Tester',
    'Export Studio',
    'Settings',
  ];
  const visitedScreens = [];
  for (const label of navLabels) {
    await page.locator('.left-rail .rail-item', { hasText: label }).first().click();
    await page.waitForTimeout(220);
    visitedScreens.push(label);
  }
  await page.screenshot({ path: path.join(screenshotDir, 'v10-rc-04-settings-1366x768.png') });

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join('; ')}`);

  fs.writeFileSync(
    path.join(rootDir, 'test-results', 'v10-rc-audit-report.json'),
    JSON.stringify(
      {
        version: '1.0.0-rc.1',
        auditedAt: new Date().toISOString(),
        nonCoderFlow: 'PASS',
        playStopCycles: 5,
        isolatedExportPort: 4720,
        visitedScreens,
        consoleErrors: 0,
        pageErrors: 0,
        failedRequests: 0,
      },
      null,
      2
    )
  );

  console.log('V1.0.0-rc.1 AUDIT PASS: Non-Coder Empty-to-Export + 5 Play/Stop + 15 Screens + Isolated Playback with 0 errors.');
} finally {
  await browser.close();
  await server.close();
}
