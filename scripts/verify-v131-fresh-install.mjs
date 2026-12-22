import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const rootDir = process.cwd();
const zipPath = path.join(rootDir, 'data', 'release-v1.3.1', 'POP_AI_GAME_STUDIO_v1.3.1_Windows.zip');
const extractRoot = process.env.POP_FRESH_INSTALL_DIR || path.join(os.tmpdir(), 'pop-v131-fresh-install-test');
const outDir = path.join(rootDir, 'data', 'screenshots', 'v131');
const docsOutDir = path.join(rootDir, 'docs', 'screenshots', 'v131');
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(docsOutDir, { recursive: true });

assert.ok(fs.existsSync(zipPath), `Release ZIP missing: ${zipPath}`);
fs.rmSync(extractRoot, { recursive: true, force: true });
fs.mkdirSync(extractRoot, { recursive: true });

const t0 = Date.now();
console.log('[FRESH INSTALL] Extracting ZIP...');
execFileSync(
  'powershell.exe',
  [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-Command',
    `Expand-Archive -Path '${zipPath}' -DestinationPath '${extractRoot}' -Force`,
  ],
  { stdio: 'inherit' }
);

const appDir = path.join(extractRoot, 'POP_AI_GAME_STUDIO_v1.3.1');
assert.ok(fs.existsSync(path.join(appDir, 'SETUP.cmd')), 'SETUP.cmd missing in ZIP');
assert.ok(fs.existsSync(path.join(appDir, 'LAUNCH.cmd')), 'LAUNCH.cmd missing in ZIP');

console.log('[FRESH INSTALL] Running SETUP.cmd...');
const setupRes = spawnSync('cmd.exe', ['/c', 'SETUP.cmd'], {
  cwd: appDir,
  env: { ...process.env, npm_config_cache: process.env.npm_config_cache || path.join(extractRoot, '.cache', 'npm') },
  encoding: 'utf8',
  stdio: 'inherit',
  timeout: 180000,
});
assert.equal(setupRes.status, 0, `SETUP.cmd failed with status ${setupRes.status}`);

const port = 4599;
const baseUrl = `http://127.0.0.1:${port}`;
console.log(`[FRESH INSTALL] Running LAUNCH.cmd --no-window on port ${port}...`);
const launchRes = spawnSync('cmd.exe', ['/c', 'LAUNCH.cmd', '--no-window'], {
  cwd: appDir,
  env: { ...process.env, POP_STUDIO_PORT: String(port) },
  encoding: 'utf8',
  stdio: 'inherit',
  timeout: 60000,
});
assert.equal(launchRes.status, 0, `LAUNCH.cmd failed with status ${launchRes.status}`);

let browser;
const report = {
  zipPath,
  extractDir: appDir,
  port,
  setupStatus: 'PASS',
  launchStatus: 'PASS',
  health: null,
  consoleErrors: [],
  pageErrors: [],
  durationMs: 0,
};

try {
  const health = await (await fetch(`${baseUrl}/api/v1/system/health`)).json();
  assert.equal(health.status, 'healthy');
  assert.equal(health.studioVersion, '1.3.1');
  report.health = { status: health.status, studioVersion: health.studioVersion, schemaVersion: health.schemaVersion, rssMB: health.memory?.rssMB };

  const edge = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].find((p) => fs.existsSync(p));
  assert.ok(edge, 'Edge/Chrome not found');

  browser = await chromium.launch({
    executablePath: edge,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu-sandbox', '--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().toLowerCase().includes('favicon')) report.consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => report.pageErrors.push(e.message));
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(outDir, 'fresh_install_startup.png') });
  fs.copyFileSync(path.join(outDir, 'fresh_install_startup.png'), path.join(docsOutDir, 'fresh_install_startup.png'));
  await ctx.close();

  assert.equal(report.consoleErrors.length, 0, `Console errors: ${report.consoleErrors.join('; ')}`);
  assert.equal(report.pageErrors.length, 0, `Page errors: ${report.pageErrors.join('; ')}`);
} finally {
  if (browser) await browser.close();
  await fetch(`${baseUrl}/api/v1/system/shutdown`, {
    method: 'POST',
    headers: { 'X-Studio-Client': 'pop-ai-game-studio' },
  }).catch(() => {});
  await new Promise((r) => setTimeout(r, 600));
  report.durationMs = Date.now() - t0;
  fs.writeFileSync(path.join(outDir, 'fresh-install-report.json'), JSON.stringify(report, null, 2));
  fs.rmSync(extractRoot, { recursive: true, force: true });
}

console.log(`[FRESH INSTALL] PASS in ${report.durationMs}ms!`, report.health);
