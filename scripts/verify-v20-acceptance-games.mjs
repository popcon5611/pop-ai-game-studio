import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const rootDir = process.cwd();
const testDataDir = path.join(rootDir, 'test-results', 'v20-acceptance-data');
const outDir = path.join(rootDir, 'data', 'screenshots', 'v20');
const releaseDir = path.join(rootDir, 'data', 'release-v2.0.0');
fs.rmSync(testDataDir, { recursive: true, force: true });
fs.mkdirSync(testDataDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(releaseDir, { recursive: true });
process.env.POP_STUDIO_DATA_DIR = testDataDir;
if (process.env.PLAYWRIGHT_BROWSERS_PATH) { process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH.trim(); }

const { chromium } = await import('playwright-core');
const { startStudioServer } = await import('../dist-server/server/index.js');
const { encodeRgbaToPngBuffer } = await import('../dist-server/server/services/spriteExtractionService.js');

function findBrowser() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error('Edge/Chrome not found');
  return found;
}

function makePngB64(w, h, fn) {
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b, a] = fn(x, y, w, h);
      const i = (y * w + x) * 4;
      rgba[i] = r; rgba[i + 1] = g; rgba[i + 2] = b; rgba[i + 3] = a;
    }
  }
  return `data:image/png;base64,${encodeRgbaToPngBuffer({ width: w, height: h, rgba }).toString('base64')}`;
}

function makeStaticServer(dir) {
  const mimes = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.wav': 'audio/wav',
    '.glb': 'model/gltf-binary',
    '.wasm': 'application/wasm',
  };
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      const target = path.join(dir, urlPath === '/' ? 'index.html' : urlPath);
      if (!target.startsWith(dir) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
        res.writeHead(404); res.end('Not found'); return;
      }
      res.writeHead(200, { 'Content-Type': mimes[path.extname(target).toLowerCase()] || 'application/octet-stream' });
      fs.createReadStream(target).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      resolve({ url: `http://127.0.0.1:${addr.port}`, close: () => new Promise((r) => srv.close(r)) });
    });
  });
}

const mapImg = (r1, g1, b1, r2, g2, b2) =>
  makePngB64(96, 64, (x, y, w, h) => (y < h * 0.35 ? [r1, g1, b1, 255] : [r2, g2, b2, 255]));
const spriteImg = (r, g, b) =>
  makePngB64(48, 48, (x, y, w, h) => {
    const d = Math.hypot(x - w / 2, y - h / 2);
    return d < 16 ? [r, g, b, 255] : [0, 0, 0, 0];
  });

const TESTS = [
  {
    code: 'TEST_A_2D_Pixel_RPG',
    name: 'TEST A - 2D Pixel RPG',
    mode: 'guided',
    dimension: '2D',
    genre: 'rpg',
    enableInterior: false,
    images: [
      { fileName: 'pixel_rpg_map.png', base64Data: mapImg(30, 60, 40, 45, 140, 65) },
      { fileName: 'hero_pixel_char.png', base64Data: spriteImg(59, 130, 246) },
      { fileName: 'slime_monster.png', base64Data: spriteImg(239, 68, 68) },
      { fileName: 'sword_weapon.png', base64Data: spriteImg(250, 204, 21) },
    ],
    keys: ['ArrowRight', 'KeyD', 'Space'],
  },
  {
    code: 'TEST_B_2D_Platformer',
    name: 'TEST B - 2D Platformer',
    mode: 'guided',
    dimension: '2D',
    genre: 'platformer',
    enableInterior: false,
    images: [
      { fileName: 'platformer_stage.png', base64Data: mapImg(70, 145, 220, 80, 120, 60) },
      { fileName: 'hero_runner.png', base64Data: spriteImg(168, 85, 247) },
      { fileName: 'crystal_item.png', base64Data: spriteImg(56, 189, 248) },
    ],
    keys: ['KeyD', 'Space', 'KeyD'],
  },
  {
    code: 'TEST_C_25D_Fantasy_Village',
    name: 'TEST C - 2.5D Fantasy Village',
    mode: 'guided',
    dimension: '2.5D',
    genre: 'adventure',
    enableInterior: true,
    images: [
      { fileName: 'isometric_village_map.png', base64Data: mapImg(60, 110, 175, 50, 150, 70) },
      { fileName: 'fantasy_house.png', base64Data: spriteImg(180, 83, 9) },
      { fileName: 'npc_merchant.png', base64Data: spriteImg(245, 158, 11) },
    ],
    keys: ['ArrowRight', 'ArrowUp', 'KeyE'],
  },
  {
    code: 'TEST_D_25D_Dungeon',
    name: 'TEST D - 2.5D Dungeon Boss',
    mode: 'guided',
    dimension: '2.5D',
    genre: 'action_rpg',
    enableInterior: false,
    images: [
      { fileName: 'dungeon_iso_map.png', base64Data: mapImg(30, 27, 46, 55, 65, 81) },
      { fileName: 'boss_dragon.png', base64Data: spriteImg(147, 51, 234) },
      { fileName: 'knight_hero.png', base64Data: spriteImg(56, 189, 248) },
    ],
    keys: ['KeyD', 'KeyJ', 'KeyJ'],
  },
  {
    code: 'TEST_E_3D_Fantasy_World',
    name: 'TEST E - 3D Fantasy World',
    mode: 'guided',
    dimension: '3D',
    genre: 'adventure',
    enableInterior: true,
    images: [
      { fileName: 'fantasy_valley_3d.png', base64Data: mapImg(30, 88, 160, 46, 125, 70) },
      { fileName: 'cottage_front.png', base64Data: spriteImg(146, 64, 14) },
      { fileName: 'cottage_back.png', base64Data: spriteImg(146, 64, 14) },
      { fileName: 'pine_tree.png', base64Data: spriteImg(22, 163, 74) },
    ],
    keys: ['KeyW', 'KeyD', 'KeyW'],
  },
  {
    code: 'TEST_F_3D_Modern_City',
    name: 'TEST F - 3D Modern City Vehicle',
    mode: 'guided',
    dimension: '3D',
    genre: 'racing',
    enableInterior: false,
    images: [
      { fileName: 'modern_city_3d_map.png', base64Data: mapImg(30, 58, 95, 51, 65, 85) },
      { fileName: 'sports_car_vehicle.png', base64Data: spriteImg(239, 68, 68) },
      { fileName: 'city_building.png', base64Data: spriteImg(71, 85, 105) },
    ],
    keys: ['KeyE', 'KeyW', 'KeyA'],
  },
  {
    code: 'TEST_G_OneClick_Mixed_AUTO',
    name: 'TEST G - One-Click Mixed AUTO',
    mode: 'auto',
    enableInterior: false,
    images: [
      { fileName: 'photo_01.png', base64Data: mapImg(60, 120, 190, 50, 145, 75) },
      { fileName: 'photo_02.png', base64Data: spriteImg(245, 158, 11) },
      { fileName: 'photo_03.png', base64Data: spriteImg(236, 72, 153) },
    ],
    keys: ['KeyD', 'KeyW', 'Space'],
  },
];

const server = await startStudioServer({ port: 0, rootDir, writePidFile: false });
const baseUrl = `http://127.0.0.1:${server.port}`;
const headers = { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' };

const browser = await chromium.launch({
  executablePath: findBrowser(),
  headless: true,
  args: [
    '--no-sandbox',
    '--disable-gpu-sandbox',
    '--use-gl=angle',
    '--use-angle=swiftshader-webgl',
    '--enable-webgl',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
  ],
});

const report = {
  version: '2.0.0',
  rendererNote: 'Headless Edge SwiftShader (Software WebGL) — NOT GTX 1060 6GB hardware FPS',
  recordedAt: new Date().toISOString(),
  tests: [],
  videoPath: null,
};

try {
  // Capture Studio One-Click screen + record short real demo video
  const recContext = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: releaseDir, size: { width: 1280, height: 720 } },
  });
  const studioPage = await recContext.newPage();
  await studioPage.goto(baseUrl, { waitUntil: 'networkidle' });
  await studioPage.waitForSelector('[data-testid="home-btn-one-click"]', { timeout: 10000 });
  await studioPage.screenshot({ path: path.join(outDir, '00_studio_home_v20.png') });
  await studioPage.click('[data-testid="home-btn-one-click"]');
  await studioPage.waitForSelector('[data-testid="oneclick-dropzone"]', { timeout: 10000 });
  await studioPage.screenshot({ path: path.join(outDir, '01_one_click_creator_v20.png') });

  for (const t of TESTS) {
    const t0 = Date.now();
    const createRes = await fetch(`${baseUrl}/api/v1/one-click/create-game`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        projectName: t.name,
        mode: t.mode,
        dimension: t.dimension,
        genre: t.genre,
        enableInterior: t.enableInterior,
        exportWeb: true,
        images: t.images,
      }),
    });
    const createData = await createRes.json();
    assert.equal(createRes.status, 201, `${t.code} create-game failed: ${JSON.stringify(createData)}`);
    const job = createData.job;
    assert.equal(job.status, 'completed');
    assert.ok(job.projectId);
    assert.ok(job.exportArtifactPath && fs.existsSync(job.exportArtifactPath));

    // Auto-refine check
    const refineRes = await fetch(`${baseUrl}/api/v1/one-click/refine`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ projectId: job.projectId, maxRounds: 2 }),
    });
    const refineData = await refineRes.json();
    assert.equal(refineRes.status, 200);

    // Play exported standalone Web Build in isolated server
    const expSrv = await makeStaticServer(job.exportArtifactPath);
    const consoleErrors = [];
    const pageErrors = [];
    const gamePage = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    gamePage.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    gamePage.on('pageerror', (e) => pageErrors.push(e.message));
    await gamePage.goto(expSrv.url, { waitUntil: 'networkidle' });
    await gamePage.waitForTimeout(1800);

    for (const k of t.keys) {
      await gamePage.keyboard.down(k);
      await gamePage.waitForTimeout(350);
      await gamePage.keyboard.up(k);
    }
    await gamePage.waitForTimeout(500);
    const shotPath = path.join(outDir, `${t.code}.png`);
    await gamePage.screenshot({ path: shotPath });
    const tel = await gamePage.evaluate(() => window.__POP_RUNTIME__ ?? null);
    await gamePage.close();
    await expSrv.close();

    // Also briefly show exported game inside recorded demo video for TEST_A and TEST_F
    if (t.code === 'TEST_A_2D_Pixel_RPG' || t.code === 'TEST_F_3D_Modern_City') {
      const demoSrv = await makeStaticServer(job.exportArtifactPath);
      await studioPage.goto(demoSrv.url, { waitUntil: 'networkidle' });
      await studioPage.waitForTimeout(1500);
      await studioPage.keyboard.down('KeyD');
      await studioPage.waitForTimeout(500);
      await studioPage.keyboard.up('KeyD');
      await demoSrv.close();
    }

    const row = {
      code: t.code,
      name: t.name,
      dimension: job.auditReport?.dimension ?? t.dimension ?? 'auto',
      status: consoleErrors.length === 0 && pageErrors.length === 0 ? 'PASS' : 'FAIL',
      buildMs: Date.now() - t0,
      beforeAuditScore: job.auditReport?.score ?? 0,
      afterRefineScore: refineData.afterScore ?? 0,
      fpsSwiftShader: tel?.fps ?? null,
      consoleErrors,
      pageErrors,
      screenshot: shotPath,
      exportDir: job.exportArtifactPath,
    };
    report.tests.push(row);
    console.log(`[${row.status}] ${t.code} | dim=${row.dimension} | audit=${row.beforeAuditScore}->${row.afterRefineScore} | fps=${row.fpsSwiftShader ?? 'n/a'} | errs=${consoleErrors.length}/${pageErrors.length}`);
  }

  const vid = studioPage.video();
  await recContext.close();
  if (vid) {
    const rawVid = await vid.path();
    const targetVid = path.join(releaseDir, 'POP_AI_GAME_STUDIO_v2.0.0_demo.webm');
    if (fs.existsSync(targetVid)) fs.unlinkSync(targetVid);
    fs.renameSync(rawVid, targetVid);
    report.videoPath = targetVid;
    console.log(`[VIDEO OK] ${targetVid}`);
  }
} finally {
  await browser.close();
  await server.close();
}

const reportPath = path.join(rootDir, 'test-results', 'v20-acceptance-report.json');
fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');
const failed = report.tests.filter((t) => t.status !== 'PASS');
console.log(`\n[V2.0 ACCEPTANCE] PASS=${report.tests.length - failed.length}/${report.tests.length}, FAIL=${failed.length}`);
if (failed.length > 0) process.exit(1);
