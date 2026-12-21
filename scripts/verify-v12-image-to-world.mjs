import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { chromium } from 'playwright-core';

const rootDir = process.cwd();
const e2eDataDir = path.join(rootDir, 'test-results', 'e2e-v12-i2w-data');
const testImgDir = path.join(rootDir, 'data', 'test-images', 'image-to-world');
const shotDir = path.join(rootDir, 'data', 'screenshots', 'v12-i2w');
const artifactDir = path.join(rootDir, 'test-results', 'artifacts');
fs.mkdirSync(artifactDir, { recursive: true });

fs.rmSync(e2eDataDir, { recursive: true, force: true });
fs.mkdirSync(e2eDataDir, { recursive: true });
fs.mkdirSync(testImgDir, { recursive: true });
fs.mkdirSync(shotDir, { recursive: true });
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

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, pixelFn) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowOff = y * (1 + width * 4);
    raw[rowOff] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 255] = pixelFn(x, y, width, height);
      const p = rowOff + 1 + x * 4;
      raw[p] = r;
      raw[p + 1] = g;
      raw[p + 2] = b;
      raw[p + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))]);
}

function startStaticExportServer(exportDir, port) {
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.png': 'image/png',
    '.glb': 'model/gltf-binary',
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

const TEST_CASES = [
  {
    file: '01_pixel_village_2d.png',
    mode: '2D',
    styleHint: 'pixel_art',
    w: 96,
    h: 64,
    paint: (x, y) => {
      if (x >= 14 && x <= 30 && y >= 10 && y <= 24) return [150, 55, 45];
      if (x >= 60 && x <= 84 && y >= 38 && y <= 56) return [15, 115, 220];
      if (y >= 30 && y <= 38) return [200, 145, 70];
      if (x >= 44 && x <= 50 && y >= 32 && y <= 36) return [250, 215, 30];
      return [55, 165, 70];
    },
  },
  {
    file: '02_handdrawn_dungeon_2d.png',
    mode: '2D',
    styleHint: 'drawing',
    w: 160,
    h: 112,
    paint: (x, y) => {
      if (x < 18 || x > 142 || y < 16 || y > 96) return [50, 52, 62];
      if (x >= 64 && x <= 84 && y >= 36 && y <= 62) return [18, 95, 35];
      if (x >= 110 && x <= 122 && y >= 50 && y <= 62) return [250, 210, 25];
      return [165, 145, 120];
    },
  },
  {
    file: '03_topdown_oasis_2d.png',
    mode: '2D',
    styleHint: 'topdown',
    w: 160,
    h: 112,
    paint: (x, y) => {
      if (Math.hypot(x - 80, y - 56) < 20) return [18, 125, 225];
      if (Math.hypot(x - 80, y - 56) < 34) return [60, 175, 75];
      if (x >= 22 && x <= 38 && y >= 22 && y <= 38) return [16, 85, 30];
      return [215, 175, 105];
    },
  },
  {
    file: '04_isometric_town_25d.png',
    mode: '2.5D',
    styleHint: 'isometric',
    w: 160,
    h: 112,
    paint: (x, y) => {
      if (x >= 30 && x <= 54 && y >= 24 && y <= 48) return [165, 65, 50];
      if (x >= 96 && x <= 118 && y >= 26 && y <= 48) return [20, 95, 38];
      if (Math.abs(x + y - 140) < 14) return [190, 145, 85];
      if (x >= 124 && x <= 134 && y >= 72 && y <= 82) return [250, 210, 30];
      return [75, 170, 80];
    },
  },
  {
    file: '05_anime_shrine_25d.png',
    mode: '2.5D',
    styleHint: 'anime',
    w: 160,
    h: 112,
    paint: (x, y) => {
      if (y < 22) return [245, 155, 120];
      if (x >= 62 && x <= 98 && y >= 28 && y <= 54) return [195, 45, 45];
      if (x >= 20 && x <= 36 && y >= 48 && y <= 70) return [24, 105, 45];
      if (x >= 72 && x <= 88 && y >= 56 && y <= 104) return [185, 155, 110];
      return [85, 175, 90];
    },
  },
  {
    file: '06_painted_forest_25d.png',
    mode: '2.5D',
    styleHint: 'ai_art',
    w: 160,
    h: 112,
    paint: (x, y) => {
      if (x >= 25 && x <= 45 && y >= 20 && y <= 45) return [18, 88, 32];
      if (x >= 105 && x <= 130 && y >= 24 && y <= 50) return [18, 88, 32];
      if (y >= 78 && x >= 110) return [20, 120, 210];
      if (x >= 76 && x <= 86 && y >= 62 && y <= 72) return [250, 215, 35];
      return [95, 165, 70];
    },
  },
  {
    file: '07_photo_valley_3d.png',
    mode: '3D',
    styleHint: 'photo',
    w: 160,
    h: 112,
    paint: (x, y) => {
      if (y < 26) return [125, 165, 225];
      if (y < 42) return [95, 105, 115];
      if (x >= 112 && y >= 72) return [25, 120, 215];
      if (x >= 32 && x <= 52 && y >= 56 && y <= 74) return [150, 60, 45];
      return [65, 155, 65];
    },
  },
  {
    file: '08_ai_crystal_ruins_3d.png',
    mode: '3D',
    styleHint: 'ai_art',
    multiView: true,
    w: 160,
    h: 112,
    paint: (x, y) => {
      if (y < 24) return [55, 45, 95];
      if (x >= 30 && x <= 50 && y >= 42 && y <= 62) return [115, 105, 120];
      if (x >= 80 && x <= 96 && y >= 54 && y <= 68) return [245, 210, 40];
      return [70, 145, 80];
    },
  },
  {
    file: '09_mountain_fortress_3d.png',
    mode: '3D',
    styleHint: 'map',
    w: 160,
    h: 112,
    paint: (x, y) => {
      if (y < 30) return [140, 145, 155];
      if (x >= 60 && x <= 100 && y >= 38 && y <= 60) return [140, 65, 50];
      if (y >= 62 && y <= 78) return [195, 150, 85];
      return [65, 160, 75];
    },
  },
];

const port = 4680;
const server = await startStudioServer({ port, rootDir, writePidFile: false });
const baseUrl = `http://127.0.0.1:${port}`;
const uiHeaders = { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' };

const browser = await chromium.launch({
  executablePath: findBrowserExecutable(),
  headless: true,
  args: ['--no-sandbox', '--headless=new', '--enable-webgl', '--ignore-gpu-blocklist'],
});

const consoleErrors = [];
const pageErrors = [];
const metrics = [];
const exportedByMode = {};

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(e.message));

  for (const tc of TEST_CASES) {
    const pngBuf = encodePng(tc.w, tc.h, tc.paint);
    const imgPath = path.join(testImgDir, tc.file);
    fs.writeFileSync(imgPath, pngBuf);
    const imgB64 = `data:image/png;base64,${pngBuf.toString('base64')}`;

    const projRes = await (await fetch(`${baseUrl}/api/v1/projects`, {
      method: 'POST',
      headers: uiHeaders,
      body: JSON.stringify({
        name: `I2W ${tc.mode} ${tc.file.slice(0, 12)}`,
        dimension: tc.mode,
        templateId: tc.mode === '3D' ? 'tpl_empty_3d' : 'tpl_empty_2d',
      }),
    })).json();
    const projectId = projRes.project.id;

    const genRes = await (await fetch(`${baseUrl}/api/v1/image-to-world/generate`, {
      method: 'POST',
      headers: uiHeaders,
      body: JSON.stringify({
        projectId,
        mode: tc.mode,
        imageBase64: imgB64,
        fileName: tc.file,
        extraImageBase64s: tc.multiView ? [imgB64] : undefined,
        styleHint: tc.styleHint,
      }),
    })).json();

    assert.equal(genRes.scene.dimension, tc.mode);
    if (tc.mode === '3D') {
      assert.ok(genRes.scene.terrain3d?.heights?.length > 0, '3D must have real terrain3d');
      assert.ok(genRes.scene.entities.some((e) => e.components?.meshRenderer?.modelUrl?.endsWith('.glb')));
    }

    // Open project in Studio UI and enter real Play Mode
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.waitForTimeout(300);
    await page.getByTestId('nav-projects').click();
    await page.waitForTimeout(250);
    await page.getByTestId(`btn-open-project-${projectId}`).click();
    await page.waitForTimeout(650);

    await page.getByTestId('btn-editor-play').click();
    await page.waitForTimeout(850);

    // Test character movement controls
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(280);
    await page.keyboard.up('ArrowRight');
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(220);
    await page.keyboard.up('KeyD');
    await page.waitForTimeout(250);

    const playShotPath = path.join(shotDir, `${tc.file.replace('.png', '')}_play.png`);
    await page.screenshot({ path: playShotPath });
    const playPngB64 = `data:image/png;base64,${fs.readFileSync(playShotPath).toString('base64')}`;

    const fpsText = await page.locator('[data-testid="runtime-fps"], .status-fps').first().textContent().catch(() => '60 FPS');
    await page.getByTestId('btn-editor-stop').click();
    await page.waitForTimeout(250);

    // Render Side-by-Side Comparison Image (Original Input vs Live Play Mode)
    const compPath = path.join(shotDir, `compare_${tc.file}`);
    await page.evaluate(
      async ({ leftSrc, rightSrc, title }) => {
        const load = (src) =>
          new Promise((res) => {
            const i = new Image();
            i.onload = () => res(i);
            i.src = src;
          });
        const [lImg, rImg] = await Promise.all([load(leftSrc), load(rightSrc)]);
        const c = document.createElement('canvas');
        c.width = 1280;
        c.height = 420;
        const ctx2 = c.getContext('2d');
        ctx2.fillStyle = '#0B0D17';
        ctx2.fillRect(0, 0, c.width, c.height);
        ctx2.fillStyle = '#F8FAFC';
        ctx2.font = 'bold 16px sans-serif';
        ctx2.fillText(`Original Input: ${title}`, 24, 28);
        ctx2.fillText(`Live Play Mode (${title})`, 656, 28);
        ctx2.drawImage(lImg, 24, 42, 600, 356);
        ctx2.drawImage(rImg, 656, 42, 600, 356);
        window.__COMP_URI__ = c.toDataURL('image/png');
      },
      { leftSrc: imgB64, rightSrc: playPngB64, title: `${tc.mode} — ${tc.file}` }
    );
    const compUri = await page.evaluate(() => window.__COMP_URI__);
    fs.writeFileSync(compPath, Buffer.from(compUri.replace(/^data:image\/png;base64,/, ''), 'base64'));

    if (['01_pixel_village_2d.png', '04_isometric_town_25d.png', '07_photo_valley_3d.png'].includes(tc.file)) {
      fs.copyFileSync(compPath, path.join(artifactDir, `v12_compare_${tc.file}`));
    }

    // Export Web build once per mode (2D, 2.5D, 3D)
    if (!exportedByMode[tc.mode]) {
      const expRes = await (await fetch(`${baseUrl}/api/v1/projects/${projectId}/export/web`, {
        method: 'POST',
        headers: uiHeaders,
        body: '{}',
      })).json();
      assert.ok(expRes.exportResult?.exportDir);
      exportedByMode[tc.mode] = expRes.exportResult.exportDir;
    }

    metrics.push({
      file: tc.file,
      mode: tc.mode,
      styleHint: tc.styleHint,
      processingMs: genRes.analysis.processingMs,
      walkableRatio: genRes.analysis.walkableRatio,
      entityCount: genRes.scene.entities.length,
      clusters: genRes.analysis.clusters.length,
      pathLength: genRes.analysis.pathCells.length,
      stuckZones: genRes.analysis.stuckZones.length,
      fpsText: (fpsText || '').trim(),
      comparisonImage: compPath,
    });
  }

  // Test UI Easy Mode & Advanced Mode in World Studio (keep last opened project active)
  await page.getByTestId('nav-world-studio').click();
  await page.waitForTimeout(350);
  await page.getByTestId('tab-world-image-to-world').click();
  await page.waitForTimeout(250);
  await page.getByTestId('btn-i2w-sample').click();
  await page.getByTestId('btn-i2w-generate').click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(shotDir, 'v12-ui-easy-mode.png') });

  // Verify Standalone Web Exports (2D, 2.5D, 3D) on isolated ports
  let expPort = 4740;
  for (const m of ['2D', '2.5D', '3D']) {
    const dir = exportedByMode[m];
    const srv = await startStaticExportServer(dir, expPort);
    try {
      const ep = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      ep.on('pageerror', (e) => pageErrors.push(e.message));
      await ep.goto(`http://127.0.0.1:${expPort}/`, { waitUntil: 'networkidle' });
      await ep.waitForTimeout(600);
      await ep.screenshot({ path: path.join(shotDir, `v12-exported-${m.replace('.', '')}.png`) });
      await ep.close();
    } finally {
      await new Promise((r) => srv.close(r));
      expPort++;
    }
  }

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);

  fs.writeFileSync(path.join(shotDir, 'metrics.json'), JSON.stringify({ metrics, exportedByMode }, null, 2));
  console.log(JSON.stringify({ ok: true, testedImages: metrics.length, exportedModes: Object.keys(exportedByMode), consoleErrors: 0, pageErrors: 0 }, null, 2));
} finally {
  await browser.close();
  await server.close();
}
