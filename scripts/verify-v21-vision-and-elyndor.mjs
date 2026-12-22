import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const rootDir = process.cwd();
const testDataDir = path.join(rootDir, 'test-results', 'v21-elyndor-data');
const outDir = path.join(rootDir, 'data', 'screenshots', 'v21');
const releaseDir = path.join(rootDir, 'data', 'release-v2.1.0');
const tmpUnseenDir = process.env.POP_UNSEEN_IMG_DIR || path.join(os.tmpdir(), 'pop-v21-unseen-30');
fs.rmSync(testDataDir, { recursive: true, force: true });
fs.rmSync(tmpUnseenDir, { recursive: true, force: true });
fs.mkdirSync(testDataDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(releaseDir, { recursive: true });
fs.mkdirSync(tmpUnseenDir, { recursive: true });
process.env.POP_STUDIO_DATA_DIR = testDataDir;
if (process.env.PLAYWRIGHT_BROWSERS_PATH) { process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH.trim(); }

const { chromium } = await import('playwright-core');
const { encodeRgbaToPngBuffer } = await import('../dist-server/server/services/spriteExtractionService.js');
const { inspectGlbFile } = await import('../dist-server/server/services/glbInspector.js');
const { AssetGenerationPipelineService } = await import('../dist-server/server/services/assetGenerationPipelineService.js');

function findBrowser() {
  const c = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ];
  const f = c.find((p) => fs.existsSync(p));
  if (!f) throw new Error('Browser not found');
  return f;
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

// Procedural unseen image generator (30 unseen images across 5 categories, neutral random filenames)
function makeUnseenImages() {
  const list = [];
  const makeGrid = (w, h, bg = [232, 232, 232, 255]) => {
    const rgba = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      rgba[i * 4] = bg[0]; rgba[i * 4 + 1] = bg[1]; rgba[i * 4 + 2] = bg[2]; rgba[i * 4 + 3] = bg[3];
    }
    return { w, h, rgba };
  };
  const rect = (g, x0, y0, x1, y1, col) => {
    for (let y = Math.max(0, y0); y < Math.min(g.h, y1); y++) {
      for (let x = Math.max(0, x0); x < Math.min(g.w, x1); x++) {
        const i = (y * g.w + x) * 4;
        g.rgba[i] = col[0]; g.rgba[i + 1] = col[1]; g.rgba[i + 2] = col[2]; g.rgba[i + 3] = col[3] ?? 255;
      }
    }
  };

  for (let k = 0; k < 6; k++) {
    // 1. Buildings (pitched roof + solid walls)
    const g = makeGrid(160, 160);
    for (let y = 30; y < 75; y++) {
      const half = Math.round(((y - 30) / 45) * 58) + 8;
      rect(g, 80 - half, y, 80 + half, y + 1, [70 + k * 8, 95, 130, 255]);
    }
    rect(g, 30, 75, 130, 138, [205 - k * 6, 185 - k * 4, 155, 255]);
    rect(g, 68, 102, 92, 138, [95, 58, 30, 255]);
    list.push({ expected: 'building', name: `u_bld_${k}.png`, b64: encodeRgbaToPngBuffer({ width: g.w, height: g.h, rgba: g.rgba }).toString('base64') });

    // 2. Characters (head + torso + arms + split legs)
    const c = makeGrid(160, 180);
    rect(c, 68, 18, 92, 42, [235, 198, 165, 255]); // head
    rect(c, 58, 44, 102, 98, [45 + k * 10, 75, 150, 255]); // torso
    rect(c, 42, 48, 56, 94, [60, 90, 165, 255]); // left arm
    rect(c, 104, 48, 118, 94, [60, 90, 165, 255]); // right arm
    rect(c, 60, 98, 74, 164, [45, 40, 50, 255]); // left leg
    rect(c, 86, 98, 100, 164, [45, 40, 50, 255]); // right leg
    list.push({ expected: 'character', name: `u_chr_${k}.png`, b64: encodeRgbaToPngBuffer({ width: c.w, height: c.h, rgba: c.rgba }).toString('base64') });

    // 3. Trees (green canopy + narrow brown trunk)
    const t = makeGrid(160, 160);
    for (let y = 20; y < 95; y++) {
      for (let x = 25; x < 135; x++) {
        if (Math.hypot((x - 80) / 50, (y - 58) / 36) <= 1.0) {
          const i = (y * t.w + x) * 4;
          t.rgba[i] = 35 + k * 4; t.rgba[i + 1] = 140 + k * 6; t.rgba[i + 2] = 52; t.rgba[i + 3] = 255;
        }
      }
    }
    rect(t, 72, 95, 88, 145, [110, 68, 35, 255]);
    list.push({ expected: 'tree', name: `u_tre_${k}.png`, b64: encodeRgbaToPngBuffer({ width: t.w, height: t.h, rgba: t.rgba }).toString('base64') });

    // 4. Vehicles (wide horizontal body + dark wheels)
    const v = makeGrid(180, 120);
    rect(v, 22, 54, 158, 86, [200 - k * 15, 55 + k * 10, 60, 255]);
    rect(v, 48, 36, 128, 56, [150, 200, 235, 255]);
    rect(v, 36, 80, 60, 100, [25, 25, 30, 255]);
    rect(v, 120, 80, 144, 100, [25, 25, 30, 255]);
    list.push({ expected: 'vehicle', name: `u_veh_${k}.png`, b64: encodeRgbaToPngBuffer({ width: v.w, height: v.h, rgba: v.rgba }).toString('base64') });

    // 5. UI Screens (dark flat panel + crisp horizontal bars/buttons)
    const u = makeGrid(180, 120, [18, 22, 34, 255]);
    for (let r = 0; r < 6; r++) {
      rect(u, 14, 14 + r * 16, 166, 24 + r * 16, [40 + k * 5, 55, 85, 255]);
    }
    list.push({ expected: 'ui', name: `u_ui_${k}.png`, b64: encodeRgbaToPngBuffer({ width: u.w, height: u.h, rgba: u.rgba }).toString('base64') });
  }
  return list.map((it, idx) => ({ ...it, randName: `unseen_${String(idx + 1).padStart(2, '0')}.png` }));
}

// Launch MCP stdio client (verifying BUG-002 live!)
const stdioScript = path.join(rootDir, 'dist-server', 'server', 'mcp', 'mcpStdioEntry.js');
const proc = execFile(
  process.execPath,
  ['--no-warnings=ExperimentalWarning', stdioScript],
  {
    env: {
      ...process.env,
      POP_STUDIO_DATA_DIR: testDataDir,
      POP_STUDIO_ROOT_DIR: rootDir,
      POP_STUDIO_STDIO_LOCAL: '1',
      POP_STUDIO_AGENT_ID: 'agent_codex',
    },
    timeout: 180000,
    maxBuffer: 24 * 1024 * 1024,
  }
);
let buf = '';
let nextId = 1;
const pending = new Map();
proc.stdout.on('data', (chunk) => {
  buf += chunk.toString('utf8');
  let nl;
  while ((nl = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, nl).trim();
    buf = buf.slice(nl + 1);
    if (!line) continue;
    try {
      const msg = JSON.parse(line);
      if (msg.id && pending.has(msg.id)) {
        const { resolve } = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    } catch { /* ignore */ }
  }
});
const rpc = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timeout: ${method}`)); }, 120000);
    pending.set(id, { resolve: (m) => { clearTimeout(timer); resolve(m); } });
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
const callTool = async (name, args = {}) => {
  const resp = await rpc('tools/call', { name, arguments: args });
  assert.ok(!resp.error, `${name}: ${JSON.stringify(resp.error)}`);
  const text = resp.result?.content?.[0]?.text;
  const parsed = text ? JSON.parse(text) : resp.result;
  assert.ok(!resp.result?.isError, `${name} error: ${JSON.stringify(parsed)}`);
  return parsed?.data ?? parsed;
};

const report = {
  version: '2.1.0',
  rendererNote: 'Headless Edge SwiftShader (Software WebGL) — NOT GTX 1060 6GB hardware FPS',
  elyndor11Accuracy: null,
  unseen30Accuracy: null,
  tripoSrHouse: null,
  riggedHeroGlb: null,
  blenderHouseGlb: null,
  oneClickElyndor: null,
};

try {
  await rpc('initialize', {});

  // 1. Vision Benchmark A: 11 REAL ELYNDOR images with randomized neutral filenames
  const expectedMap = {
    'sample_01.jpg': 'world_map',
    'sample_02.jpg': 'building',
    'sample_03.jpg': 'building',
    'sample_04.jpg': 'building',
    'sample_05.jpg': 'building',
    'sample_06.jpg': 'building',
    'sample_07.jpg': 'character',
    'sample_08.jpg': 'character',
    'sample_09.jpg': 'character',
    'sample_10.jpg': 'game_screenshot',
    'sample_11.jpg': 'game_screenshot',
  };
  const elynFiles = Object.keys(expectedMap).map((name, i) => {
    const refBase = process.env.POP_ELYNDOR_REF_DIR || path.join(process.cwd(), 'data', 'test-images');
    const src = path.join(refBase, 'unlabeled', name);
    const full = fs.existsSync(src)
      ? src
      : (() => {
          const stack = [process.env.POP_ELYNDOR_REF_DIR || path.join(process.cwd(), 'data', 'test-images')];
          while (stack.length) {
            const cur = stack.pop();
            for (const e of fs.readdirSync(cur, { withFileTypes: true })) {
              const fp = path.join(cur, e.name);
              if (e.isDirectory()) stack.push(fp);
              else if (e.name === name) return fp;
            }
          }
          throw new Error(`Missing ${name}`);
        })();
    return {
      orig: name,
      expected: expectedMap[name],
      fileName: `rnd_${String(i + 1).padStart(2, '0')}.jpg`,
      base64Data: `data:image/jpeg;base64,${fs.readFileSync(full).toString('base64')}`,
    };
  });

  const clsElyn = await callTool('universal_image_classify', {
    images: elynFiles.map((f) => ({ fileName: f.fileName, base64Data: f.base64Data })),
  });
  let elynOk = 0;
  for (let i = 0; i < elynFiles.length; i++) {
    const pred = clsElyn.items[i]?.category;
    const ok = pred === elynFiles[i].expected;
    if (ok) elynOk++;
  }
  report.elyndor11Accuracy = { correct: elynOk, total: elynFiles.length, pct: Math.round((elynOk / elynFiles.length) * 100), engine: clsElyn.visionEngine };
  console.log(`[VISION ELYNDOR-11] ${elynOk}/${elynFiles.length} (${report.elyndor11Accuracy.pct}%) engine=${clsElyn.visionEngine}`);
  assert.ok(elynOk >= 10, `Expected >= 10/11 on randomized ELYNDOR images, got ${elynOk}/11`);

  // 2. Vision Benchmark B: 30 Unseen Procedural Images with random filenames
  const unseen = makeUnseenImages();
  const clsUnseen = await callTool('universal_image_classify', {
    images: unseen.map((u) => ({ fileName: u.randName, base64Data: `data:image/png;base64,${u.b64}` })),
  });
  let uOk = 0;
  const uMiss = [];
  for (let i = 0; i < unseen.length; i++) {
    const pred = clsUnseen.items[i]?.category;
    if (pred === unseen[i].expected) uOk++;
    else uMiss.push({ name: unseen[i].name, expected: unseen[i].expected, pred });
  }
  report.unseen30Accuracy = { correct: uOk, total: unseen.length, pct: Math.round((uOk / unseen.length) * 100), misses: uMiss };
  console.log(`[VISION UNSEEN-30] ${uOk}/${unseen.length} (${report.unseen30Accuracy.pct}%)`, uMiss.length ? JSON.stringify(uMiss) : '');

  // 3. Verify Real Generated Assets (TripoSR CUDA + Blender Building + Blender 17-bone 7-anim Hero)
  const tripoGlbPath = process.env.POP_TRIPOSR_SAMPLE_GLB || path.join(os.tmpdir(), 'triposr_elyndor_house.glb');
  if (fs.existsSync(tripoGlbPath)) {
    report.tripoSrHouse = { path: tripoGlbPath, bytes: fs.statSync(tripoGlbPath).size, ...inspectGlbFile(tripoGlbPath) };
  }
  const gen = new AssetGenerationPipelineService(rootDir);
  const bldGen = gen.generateBuildingGlbFromImage(Buffer.from('elyndor'), { roofHex: '#4A6482', wallHex: '#D8C7AE', floors: 1, isShop: false });
  report.blenderHouseGlb = { fileName: bldGen.fileName, provenance: bldGen.provenance, durationMs: bldGen.durationMs, ...bldGen.metadata };
  const heroPath = path.join(rootDir, 'public', 'builtin-models', 'hero_adventurer_3d.glb');
  report.riggedHeroGlb = inspectGlbFile(heroPath);
  console.log(`[ASSETS] TripoSR tris=${report.tripoSrHouse?.triangleCount ?? 0} | BlenderHouse meshes=${report.blenderHouseGlb.meshCount} | Hero skins=${report.riggedHeroGlb.skinCount} joints=${report.riggedHeroGlb.jointCount} anims=${report.riggedHeroGlb.animationNames.length}`);

  // 4. Full One-Click AUTO MODE Retest via MCP stdio on the 11 randomized ELYNDOR images
  const job = await callTool('one_click_create_game', {
    projectName: 'ELYNDOR V2.1 One-Click AUTO',
    mode: 'auto',
    exportWeb: true,
    images: elynFiles.map((f) => ({ fileName: f.fileName, base64Data: f.base64Data })),
  });
  assert.equal(job.status, 'completed');
  assert.ok(job.exportArtifactPath && fs.existsSync(job.exportArtifactPath));

  // Verify exported game in headless Edge + record demo video + screenshot
  const expSrv = await makeStaticServer(job.exportArtifactPath);
  const browser = await chromium.launch({
    executablePath: findBrowser(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu-sandbox', '--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const consoleErrors = [];
  const pageErrors = [];
  try {
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      recordVideo: { dir: releaseDir, size: { width: 1280, height: 720 } },
    });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => pageErrors.push(e.message));
    await page.goto(expSrv.url, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: path.join(outDir, 'v21_elyndor_exported_play.png') });
    for (const k of ['KeyW', 'KeyD', 'KeyJ']) {
      await page.keyboard.down(k);
      await page.waitForTimeout(650);
      await page.keyboard.up(k);
    }
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(outDir, 'v21_elyndor_exported_action.png') });
    const vid = page.video();
    await ctx.close();
    if (vid) {
      const target = path.join(releaseDir, 'POP_AI_GAME_STUDIO_v2.1.0_elyndor_demo.webm');
      if (fs.existsSync(target)) fs.unlinkSync(target);
      fs.renameSync(await vid.path(), target);
      report.demoVideo = target;
    }
  } finally {
    await browser.close();
    await expSrv.close();
  }

  report.oneClickElyndor = {
    projectId: job.projectId,
    dimension: job.auditReport?.dimension,
    auditScore: job.auditReport?.score,
    auditPassed: job.auditReport?.passed,
    hardFailures: job.auditReport?.hardFailures ?? [],
    summary: job.summary,
    consoleErrors,
    pageErrors,
    exportDir: job.exportArtifactPath,
  };
  console.log(`[ONE-CLICK ELYNDOR] dim=${report.oneClickElyndor.dimension} audit=${report.oneClickElyndor.auditScore} errs=${consoleErrors.length}/${pageErrors.length}`);
  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
} finally {
  proc.kill();
}

fs.writeFileSync(path.join(rootDir, 'test-results', 'v21-elyndor-report.json'), JSON.stringify(report, null, 2), 'utf8');
console.log('[V2.1 VERIFY ELYNDOR DONE]');
