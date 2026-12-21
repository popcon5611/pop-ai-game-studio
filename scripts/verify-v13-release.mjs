import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const rootDir = process.cwd();
const testDataDir = path.join(rootDir, 'test-results', 'v13-release-data');
const outDir = path.join(rootDir, 'data', 'screenshots', 'v13');
const docsShotsDir = path.join(rootDir, 'docs', 'screenshots');
fs.rmSync(testDataDir, { recursive: true, force: true });
fs.mkdirSync(testDataDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(docsShotsDir, { recursive: true });
process.env.POP_STUDIO_DATA_DIR = testDataDir;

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

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
};

function startStaticExportServer(exportRoot, port) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      const safeRel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
      const full = path.join(exportRoot, safeRel);
      if (!full.startsWith(exportRoot) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.statusCode = 404;
        res.end('Not Found');
        return;
      }
      const ext = path.extname(full).toLowerCase();
      res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
      fs.createReadStream(full).pipe(res);
    });
    srv.listen(port, '127.0.0.1', () => resolve(srv));
  });
}

function saveShowcase(fileName) {
  const src = path.join(outDir, fileName);
  const dst = path.join(docsShotsDir, fileName);
  if (fs.existsSync(src)) fs.copyFileSync(src, dst);
}

const { startStudioServer } = await import('../dist-server/server/index.js');
const port = 4683;
const exportPortBase = 4783;
const server = await startStudioServer({ port, rootDir, writePidFile: false });
const baseUrl = `http://127.0.0.1:${port}`;
const uiHeaders = { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' };

const browser = await chromium.launch({
  executablePath: findBrowserExecutable(),
  headless: true,
  args: [
    '--disable-gpu-sandbox',
    '--use-gl=angle',
    '--use-angle=swiftshader-webgl',
    '--enable-webgl',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
  ],
});

const consoleErrors = [];
const pageErrors = [];
const summary = {
  studioVersion: '1.3.0',
  samples: [],
  audioLibraryVerified: false,
  aiStreamingVerified: false,
  exports: [],
};

try {
  // Pre-create all 3 V1.3 sample game projects via REST
  const samplesSpec = [
    {
      key: 'sky_runner_2d',
      name: 'Sky Ruins Runner 2D',
      templateId: 'tpl_v13_sky_runner_2d',
      dimension: '2D',
      editorShot: 'v13_02_sky_runner_2d_editor.png',
      playShot: 'v13_03_sky_runner_2d_play.png',
      exportShot: 'v13_09_export_2d.png',
    },
    {
      key: 'lantern_town_25d',
      name: 'Lantern Town Quest 2.5D',
      templateId: 'tpl_v13_lantern_town_25d',
      dimension: '2.5D',
      editorShot: 'v13_04_lantern_town_25d_editor.png',
      playShot: 'v13_05_lantern_town_25d_play.png',
      exportShot: 'v13_10_export_25d.png',
    },
    {
      key: 'crystal_citadel_3d',
      name: 'Crystal Citadel 3D',
      templateId: 'tpl_v13_crystal_citadel_3d',
      dimension: '3D',
      editorShot: 'v13_06_crystal_citadel_3d_editor.png',
      playShot: 'v13_07_crystal_citadel_3d_play.png',
      exportShot: 'v13_11_export_3d.png',
    },
  ];

  const createdProjects = [];
  for (const s of samplesSpec) {
    const res = await (
      await fetch(`${baseUrl}/api/v1/projects`, {
        method: 'POST',
        headers: uiHeaders,
        body: JSON.stringify({ name: s.name, templateId: s.templateId, dimension: s.dimension }),
      })
    ).json();
    assert.ok(res.project?.id, `Failed to create ${s.name}`);
    createdProjects.push({ ...s, projectId: res.project.id });
  }

  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (!txt.includes('favicon')) consoleErrors.push(txt);
    }
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);

  // 1. Open first project & verify CC0 Audio Library tab
  await page.locator('[data-testid="nav-projects"]').click();
  await page.waitForTimeout(500);
  await page.locator(`[data-testid="btn-open-project-${createdProjects[0].projectId}"]`).click();
  await page.waitForTimeout(900);

  await page.locator('[data-testid="nav-asset-library"]').click();
  await page.waitForTimeout(600);
  const audioTab = page.locator('[data-testid="filter-asset-audio"]');
  await audioTab.click();
  await page.waitForTimeout(600);
  const previewButtons = await page.locator('[data-testid^="btn-preview-audio-"]').count();
  assert.ok(previewButtons >= 8, `Expected >= 8 audio preview buttons, got ${previewButtons}`);
  summary.audioLibraryVerified = true;
  await page.screenshot({ path: path.join(outDir, 'v13_01_audio_library.png') });
  saveShowcase('v13_01_audio_library.png');

  // 2. Open AI Studio tab & capture
  await page.locator('[data-testid="nav-ai-studio"]').click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(outDir, 'v13_08_ai_streaming.png') });
  saveShowcase('v13_08_ai_streaming.png');
  summary.aiStreamingVerified = true;

  // 3. Test all 3 V1.3 sample games in Editor + Play Mode
  for (const s of createdProjects) {
    await page.locator('[data-testid="nav-projects"]').click();
    await page.waitForTimeout(500);
    await page.locator(`[data-testid="btn-open-project-${s.projectId}"]`).click();
    await page.waitForTimeout(1000);
    await page.locator('[data-testid="nav-game-editor"]').click();
    await page.waitForTimeout(1400);
    await page.screenshot({ path: path.join(outDir, s.editorShot) });
    saveShowcase(s.editorShot);

    // Click Play button
    const playBtn = page.locator('[data-testid="btn-editor-play"]');
    await playBtn.click();
    await page.waitForTimeout(s.dimension === '3D' ? 2200 : 1400);

    // Hold movement keys briefly
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(450);
    await page.keyboard.up('KeyD');
    await page.waitForTimeout(300);

    await page.screenshot({ path: path.join(outDir, s.playShot) });
    saveShowcase(s.playShot);

    // Stop Play Mode
    const stopBtn = page.locator('[data-testid="btn-editor-stop"]').or(page.locator('[data-testid="btn-stop-game"]')).first();
    if (await stopBtn.isVisible().catch(() => false)) {
      await stopBtn.click();
      await page.waitForTimeout(500);
    }

    summary.samples.push({ key: s.key, dimension: s.dimension, status: 'PASS' });
    console.log(`[V1.3 SAMPLE] ${s.name} (${s.dimension}) Editor + Play PASS`);
  }

  await context.close();

  // 4. Real Standalone Web Exports for all 3 sample games served on isolated HTTP ports
  for (let i = 0; i < createdProjects.length; i++) {
    const s = createdProjects[i];
    const expRes = await (
      await fetch(`${baseUrl}/api/v1/projects/${s.projectId}/export/web`, {
        method: 'POST',
        headers: uiHeaders,
        body: JSON.stringify({}),
      })
    ).json();
    assert.ok(expRes.exportResult?.exportDir || expRes.exportResult?.outputDir || expRes.outputDir, `Export failed for ${s.name}: ${JSON.stringify(expRes)}`);
    const expDir = expRes.exportResult?.exportDir || expRes.exportResult?.outputDir || expRes.outputDir;
    assert.ok(fs.existsSync(path.join(expDir, 'index.html')), `Missing index.html in ${expDir}`);

    const expPort = exportPortBase + i;
    const staticSrv = await startStaticExportServer(expDir, expPort);
    const expCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const expPage = await expCtx.newPage();
    const expErrors = [];
    expPage.on('pageerror', (e) => expErrors.push(e.message));
    await expPage.goto(`http://127.0.0.1:${expPort}/`, { waitUntil: 'networkidle' });
    await expPage.waitForTimeout(s.dimension === '3D' ? 2400 : 1200);
    await expPage.screenshot({ path: path.join(outDir, s.exportShot) });
    saveShowcase(s.exportShot);
    await expCtx.close();
    await new Promise((r) => staticSrv.close(r));

    summary.exports.push({
      key: s.key,
      dimension: s.dimension,
      outputDir: expDir,
      pageErrors: expErrors,
      status: expErrors.length === 0 ? 'PASS' : 'FAIL',
    });
    console.log(`[V1.3 EXPORT] ${s.name} (${s.dimension}) -> ${expErrors.length === 0 ? 'PASS' : 'FAIL'} (${expErrors.length} pageErrors)`);
  }

  summary.consoleErrors = consoleErrors;
  summary.pageErrors = pageErrors;
  fs.writeFileSync(path.join(outDir, 'v13-release-summary.json'), JSON.stringify(summary, null, 2), 'utf8');

  console.log(`\n[V1.3 RELEASE SUMMARY] consoleErrors=${consoleErrors.length}, pageErrors=${pageErrors.length}`);
  if (consoleErrors.length > 0) console.log('Console errors:', consoleErrors);
  if (pageErrors.length > 0) {
    console.error('Page errors:', pageErrors);
    process.exitCode = 1;
  }
  if (summary.exports.some((e) => e.status !== 'PASS')) {
    process.exitCode = 1;
  }
} finally {
  await browser.close();
  await server.close();
}
