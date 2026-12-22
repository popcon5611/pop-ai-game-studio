import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const rootDir = process.cwd();
const testDataDir = path.join(rootDir, 'test-results', 'v131-demo-video-data');
const tempVideoDir = process.env.POP_VIDEO_TMP_DIR || path.join(os.tmpdir(), 'pop-v131-video-tmp');
const releaseDir = path.join(rootDir, 'data', 'release-v1.3.1');
fs.rmSync(testDataDir, { recursive: true, force: true });
fs.rmSync(tempVideoDir, { recursive: true, force: true });
fs.mkdirSync(testDataDir, { recursive: true });
fs.mkdirSync(tempVideoDir, { recursive: true });
fs.mkdirSync(releaseDir, { recursive: true });
process.env.POP_STUDIO_DATA_DIR = testDataDir;

const edge = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].find((p) => fs.existsSync(p));
assert.ok(edge, 'Edge/Chrome not found');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.wav': 'audio/wav',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
};

function startStatic(dir) {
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
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

const { startStudioServer } = await import('../dist-server/server/index.js');
const handle = await startStudioServer({ port: 0, rootDir, writePidFile: false });
const baseUrl = `http://127.0.0.1:${handle.port}`;
const uiHeaders = { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' };

const browser = await chromium.launch({
  executablePath: edge,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu-sandbox', '--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

try {
  // Create sample 2.5D & 3D projects for the demo tour
  const p25 = (await (await fetch(`${baseUrl}/api/v1/projects`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({ name: 'Lantern Town Quest 2.5D', templateId: 'tpl_v13_lantern_town_25d', dimension: '2.5D' }),
  })).json()).project;
  const p3d = (await (await fetch(`${baseUrl}/api/v1/projects`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({ name: 'Crystal Citadel 3D', templateId: 'tpl_v13_crystal_citadel_3d', dimension: '3D' }),
  })).json()).project;
  const exp25 = (await (await fetch(`${baseUrl}/api/v1/projects/${p25.id}/export/web`, {
    method: 'POST',
    headers: uiHeaders,
    body: '{}',
  })).json()).exportResult.exportDir;

  const staticSrv = await startStatic(exp25);
  const expUrl = `http://127.0.0.1:${staticSrv.address().port}/`;

  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: tempVideoDir, size: { width: 1280, height: 720 } },
  });
  const page = await ctx.newPage();

  // 1. Studio Home
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);

  // 2. Projects -> Open 2.5D Isometric Editor
  await page.locator('[data-testid="nav-projects"]').click();
  await page.waitForTimeout(1000);
  await page.locator(`[data-testid="btn-open-project-${p25.id}"]`).click();
  await page.waitForTimeout(1000);
  await page.locator('[data-testid="nav-game-editor"]').click();
  await page.waitForTimeout(1800);

  // 3. CC0 Audio Library
  await page.locator('[data-testid="nav-asset-library"]').click();
  await page.waitForTimeout(900);
  await page.locator('[data-testid="filter-asset-audio"]').click();
  await page.waitForTimeout(1400);

  // 4. Open 3D Play Mode briefly
  await page.locator('[data-testid="nav-projects"]').click();
  await page.waitForTimeout(700);
  await page.locator(`[data-testid="btn-open-project-${p3d.id}"]`).click();
  await page.waitForTimeout(800);
  await page.locator('[data-testid="nav-game-editor"]').click();
  await page.waitForTimeout(1400);
  await page.locator('[data-testid="btn-editor-play"]').click();
  await page.waitForTimeout(2500);
  await page.locator('[data-testid="btn-editor-stop"]').click();
  await page.waitForTimeout(700);

  // 5. Standalone Exported 2.5D Game Playthrough with RPG Parity Drawer
  await page.goto(expUrl, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1400);
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(900);
  await page.keyboard.up('KeyD');
  await page.getByTestId('btn-toggle-rpg-hud').click();
  await page.waitForTimeout(1600);

  const videoObj = page.video();
  await ctx.close();
  await new Promise((r) => staticSrv.close(r));

  const srcVideo = await videoObj.path();
  const destVideo = path.join(releaseDir, 'POP_AI_GAME_STUDIO_v1.3.1_demo.webm');
  fs.copyFileSync(srcVideo, destVideo);
  const buf = fs.readFileSync(destVideo);
  assert.ok(buf.length > 100 * 1024, `Demo video unexpectedly small: ${buf.length} bytes`);
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  console.log(`[DEMO VIDEO OK] ${destVideo} (${(buf.length / (1024 * 1024)).toFixed(2)} MB, SHA256=${sha})`);
} finally {
  await browser.close();
  await handle.close();
  fs.rmSync(tempVideoDir, { recursive: true, force: true });
}
