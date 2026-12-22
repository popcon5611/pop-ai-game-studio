/**
 * POP AI GAME STUDIO V2.2.0 — Consolidated Release Verification
 * Covers: Save/Reopen, Legacy project open, Standalone Web Export (2D/2.5D),
 * and Fresh Windows ZIP install from a brand-new folder on Drive D:.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const rootDir = process.cwd();
const zipPath = path.join(rootDir, 'data', 'release-v2.2.0', 'POP_AI_GAME_STUDIO_v2.2.0_Windows.zip');
const extractRoot = process.env.POP_FRESH_INSTALL_DIR || path.join(os.tmpdir(), 'pop-v220-fresh-install-test');
const outJson = path.join(rootDir, 'data', 'release-v2.2.0', 'v220-verify-report.json');

const report = {
  executedAt: new Date().toISOString(),
  versionExpected: '2.2.0',
  saveReopen: null,
  legacyOpen: null,
  webExport: null,
  freshZipInstall: null,
};

function findBrowser() {
  return [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].find((p) => fs.existsSync(p));
}

// --- Part A: Save / Reopen / Legacy Open / Standalone Web Export ---
const serverMod = await import(pathToFileURL(path.join(rootDir, 'dist-server', 'server', 'index.js')).href);
const handle = await serverMod.startStudioServer({ port: 0, rootDir, writePidFile: false });
const baseUrl = `http://127.0.0.1:${handle.port}`;
try {
  const health = await (await fetch(`${baseUrl}/api/v1/system/health`)).json();
  assert.equal(health.studioVersion, '2.2.0', `Expected studioVersion 2.2.0, got ${health.studioVersion}`);

  // 1. Open existing Smart 2D CP02 project (if present), save, reopen
  const listRes = await (await fetch(`${baseUrl}/api/v1/projects`)).json();
  const projects = listRes.projects || [];
  const smartProjMeta = projects.find((p) => /Smart2D_Iso_CP02|Smart2D_Village/i.test(p.name));
  const targetMeta = smartProjMeta || projects[0];
  assert.ok(targetMeta, 'No project found to test save/reopen');

  const opened = await (await fetch(`${baseUrl}/api/v1/projects/${targetMeta.id}`)).json();
  const origEntCount = opened.project.scenes[0].entities.length;
  const savedRes = await (
    await fetch(`${baseUrl}/api/v1/projects/${targetMeta.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' },
      body: JSON.stringify(opened.project),
    })
  ).json();
  const reopened = await (await fetch(`${baseUrl}/api/v1/projects/${targetMeta.id}`)).json();
  assert.equal(reopened.project.scenes[0].entities.length, origEntCount);
  report.saveReopen = {
    status: 'PASS',
    projectId: targetMeta.id,
    name: targetMeta.name,
    entities: origEntCount,
    savedOk: Boolean(savedRes.project),
  };

  // 2. Open an older/legacy project cleanly (oldest createdAt or starter template)
  const sortedOldest = [...projects].sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  const legacyMeta = sortedOldest[0];
  if (legacyMeta) {
    const legRes = await fetch(`${baseUrl}/api/v1/projects/${legacyMeta.id}`);
    assert.equal(legRes.status, 200);
    const legJson = await legRes.json();
    report.legacyOpen = {
      status: 'PASS',
      projectId: legacyMeta.id,
      name: legacyMeta.name,
      schemaVersion: legJson.project.schemaVersion,
      dimension: legJson.project.dimension,
    };
  }

  // 3. Standalone Web Export for the Smart 2D / target project
  const expRes = await fetch(`${baseUrl}/api/v1/projects/${targetMeta.id}/export/web`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' },
  });
  assert.equal(expRes.status, 201, `Web export failed: ${expRes.status}`);
  const expJson = await expRes.json();
  const expDir = expJson.exportResult.exportDir;
  const hasIndex = fs.existsSync(path.join(expDir, 'index.html'));
  const hasData = fs.existsSync(path.join(expDir, 'game-data.json'));
  const hasRuntime2d = fs.existsSync(path.join(expDir, 'runtime2d.js'));
  assert.ok(hasIndex && hasData, 'Export missing index.html or game-data.json');
  report.webExport = {
    status: 'PASS',
    projectId: targetMeta.id,
    exportDir: expDir,
    hasIndex,
    hasData,
    hasRuntime2d,
  };
} finally {
  await handle.close();
}

// --- Part B: Fresh Windows ZIP Install Test from New Folder ---
assert.ok(fs.existsSync(zipPath), `Release ZIP missing: ${zipPath}`);
fs.rmSync(extractRoot, { recursive: true, force: true });
fs.mkdirSync(extractRoot, { recursive: true });
const t0 = Date.now();
execFileSync(
  'powershell.exe',
  ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', `Expand-Archive -Path '${zipPath}' -DestinationPath '${extractRoot}' -Force`],
  { stdio: 'inherit' }
);
const appDir = path.join(extractRoot, 'POP_AI_GAME_STUDIO_v2.2.0');
assert.ok(fs.existsSync(path.join(appDir, 'SETUP.cmd')), 'SETUP.cmd missing in ZIP');
assert.ok(fs.existsSync(path.join(appDir, 'LAUNCH.cmd')), 'LAUNCH.cmd missing in ZIP');

const setupRes = spawnSync('cmd.exe', ['/c', 'SETUP.cmd'], {
  cwd: appDir,
  env: { ...process.env, npm_config_cache: process.env.npm_config_cache || path.join(extractRoot, '.cache', 'npm') },
  encoding: 'utf8',
  stdio: 'inherit',
  timeout: 180000,
});
assert.equal(setupRes.status, 0, `SETUP.cmd failed: ${setupRes.status}`);

const port = 4598;
const freshUrl = `http://127.0.0.1:${port}`;
const launchRes = spawnSync('cmd.exe', ['/c', 'LAUNCH.cmd', '--no-window'], {
  cwd: appDir,
  env: { ...process.env, POP_STUDIO_PORT: String(port) },
  encoding: 'utf8',
  stdio: 'inherit',
  timeout: 60000,
});
assert.equal(launchRes.status, 0, `LAUNCH.cmd failed: ${launchRes.status}`);

let browser;
const consoleErrors = [];
const pageErrors = [];
try {
  const health = await (await fetch(`${freshUrl}/api/v1/system/health`)).json();
  assert.equal(health.status, 'healthy');
  assert.equal(health.studioVersion, '2.2.0');

  browser = await chromium.launch({
    executablePath: findBrowser(),
    headless: true,
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().toLowerCase().includes('favicon')) consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(freshUrl, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(800);
  await ctx.close();

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);

  report.freshZipInstall = {
    status: 'PASS',
    zipPath,
    port,
    studioVersion: health.studioVersion,
    schemaVersion: health.schemaVersion,
    consoleErrors: 0,
    pageErrors: 0,
    durationMs: Date.now() - t0,
  };
} finally {
  if (browser) await browser.close();
  await fetch(`${freshUrl}/api/v1/system/shutdown`, {
    method: 'POST',
    headers: { 'X-Studio-Client': 'pop-ai-game-studio' },
  }).catch(() => {});
  await new Promise((r) => setTimeout(r, 600));
  fs.rmSync(extractRoot, { recursive: true, force: true });
}

fs.mkdirSync(path.dirname(outJson), { recursive: true });
fs.writeFileSync(outJson, JSON.stringify(report, null, 2), 'utf8');
console.log('[V2.2.0 VERIFY] PASS:', JSON.stringify(report, null, 2));
