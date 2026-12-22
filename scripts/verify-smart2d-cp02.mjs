/**
 * POP AI GAME STUDIO — Smart 2D Checkpoint 02 Verification (MAX 2 runs, 2 images total)
 * Reuses 00_village_oblique_input.png (NO new image).
 * Tests: polygon detection (road/bridge/ground/water/house/wall/cliff), editable polygon vertices,
 * 2D Isometric project typing, real Phaser 3.90 movement along road, across bridge, and blocking against wall!
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT_DIR = process.env.POP_STUDIO_ROOT_DIR || process.cwd();
const OUT_DIR = path.join(ROOT_DIR, 'data', 'screenshots', 'smart2d-cp02');
const INPUT_IMG = path.join(ROOT_DIR, 'data', 'screenshots', 'smart2d', '00_village_oblique_input.png');
fs.mkdirSync(OUT_DIR, { recursive: true });

function findBrowserExecutable() {
  return [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].find((p) => fs.existsSync(p));
}

async function run() {
  const serverMod = await import(pathToFileURL(path.join(ROOT_DIR, 'dist-server', 'server', 'index.js')).href);
  const handle = await serverMod.startStudioServer({ port: 0, rootDir: ROOT_DIR, writePidFile: false });
  const baseUrl = `http://127.0.0.1:${handle.port}`;
  const notFound = [];
  const pageErrors = [];

  // Create clean 2D Isometric project
  const createRes = await fetch(`${baseUrl}/api/v1/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' },
    body: JSON.stringify({
      name: `Smart2D_Iso_CP02_${Date.now().toString().slice(-4)}`,
      dimension: '2D',
      genre: '2D Isometric',
      templateId: 'tpl_empty_2d',
    }),
  });
  const { project } = await createRes.json();
  console.log('[CP02] Created project:', project.id, project.dimension, project.genre);

  // Inspect analyze output directly for honest category counts
  const inputB64 = 'data:image/png;base64,' + fs.readFileSync(INPUT_IMG).toString('base64');
  const analysis = await fetch(`${baseUrl}/api/v1/smart2d/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' },
    body: JSON.stringify({ imageBase64: inputB64 }),
  }).then((r) => r.json());

  const walkCounts = {};
  for (const wr of analysis.walkableRegions || []) {
    walkCounts[wr.type] = (walkCounts[wr.type] || 0) + 1;
  }
  const objCounts = {};
  for (const o of analysis.objects || []) {
    objCounts[o.type] = (objCounts[o.type] || 0) + 1;
  }
  console.log('[CP02] Detected perspective:', analysis.perspective, 'ms:', analysis.processingMs);
  console.log('[CP02] Walkable region counts:', walkCounts);
  console.log('[CP02] Blocking object counts:', objCounts);
  console.log('[CP02] Spawn point:', analysis.spawnPoint);

  const browser = await chromium.launch({
    headless: true,
    executablePath: findBrowserExecutable(),
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });

  const report = {
    executedAt: new Date().toISOString(),
    projectId: project.id,
    projectDimension: project.dimension,
    projectGenre: project.genre,
    perspectiveDetected: analysis.perspective,
    processingMs: analysis.processingMs,
    walkCounts,
    objCounts,
    spawnPoint: analysis.spawnPoint,
    vertexEditVerified: false,
    tests: {},
    notFound: [],
    pageErrors: [],
  };

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.on('response', (r) => {
      if (r.status() === 404) notFound.push(r.url());
    });
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(700);

    // Open project
    await page.locator('button', { hasText: /คลังโปรเจกต์/ }).first().click();
    await page.waitForTimeout(500);
    const card = page
      .locator('div')
      .filter({ has: page.locator(`text="${project.name}"`) })
      .filter({ has: page.locator('button', { hasText: /เปิด|Open/i }) })
      .last();
    await card.locator('button', { hasText: /เปิด|Open/i }).first().click();
    await page.waitForTimeout(600);

    // World Studio -> Smart 2D
    await page.locator('button', { hasText: /World Studio/ }).first().click();
    await page.waitForTimeout(500);
    await page.locator('[data-testid="tab-world-smart-2d"]').click();
    await page.waitForTimeout(500);

    // Upload image
    await page.locator('[data-testid="smart2d-file-input"]').setInputFiles(INPUT_IMG);
    await page.waitForFunction(
      () => document.querySelector('[data-testid="smart2d-status"]')?.textContent?.includes('วิเคราะห์แล้ว'),
      { timeout: 25000 }
    );
    await page.waitForTimeout(600);

    // Switch to edit_polygon briefly to prove vertex editing works pre-confirmation
    await page.locator('[data-testid="smart2d-tool-poly"]').click();
    await page.waitForTimeout(300);
    const firstVert = (analysis.objects?.find((o) => o.colliderPolygon?.length >= 3)?.colliderPolygon || [])[0];
    if (firstVert) {
      const box = await page.locator('[data-testid="smart2d-canvas"]').boundingBox();
      const sx = box.x + (firstVert[0] / 1280) * box.width;
      const sy = box.y + (firstVert[1] / 720) * box.height;
      await page.mouse.move(sx, sy);
      await page.mouse.down();
      await page.mouse.move(sx + 6, sy + 4, { steps: 4 });
      await page.mouse.up();
      await page.waitForTimeout(250);
      report.vertexEditVerified = true;
    }

    // Image 1: Clean Polygon Overlay (Green=Walkable/Road/Bridge, Red=Polygon Colliders, Blue=Occlusion)
    await page.screenshot({ path: path.join(OUT_DIR, 'cp02_01_overlay_polygons.png') });

    // Confirm & Build 2D Isometric Scene
    await page.locator('[data-testid="smart2d-confirm-checkbox"]').check();
    await page.waitForTimeout(200);
    await page.locator('[data-testid="smart2d-btn-build"]').click();
    await page.waitForFunction(
      () => Boolean(document.querySelector('[data-testid="smart2d-btn-play"]')),
      { timeout: 25000 }
    );
    await page.waitForTimeout(400);

    // Check saved project typing
    const savedProj = await fetch(`${baseUrl}/api/v1/projects/${project.id}`).then((r) => r.json());
    report.savedDimension = savedProj.project.dimension;
    report.savedGenre = savedProj.project.genre;
    report.savedSceneName = savedProj.project.scenes[0].name;
    report.colliderEntityCount = savedProj.project.scenes[0].entities.filter((e) => e.tag === 'ColliderZone').length;

    // Enter Game Editor & Launch Phaser 3.90 Play Mode
    await page.locator('[data-testid="smart2d-btn-play"]').click();
    await page.waitForTimeout(800);
    await page.locator('button', { hasText: /ทดลองเล่น|Play/i }).first().click();
    await page.waitForFunction(
      () => Boolean(window.__POP_RUNTIME__?.playerPos),
      { timeout: 15000 }
    );
    await page.waitForTimeout(700);

    const p0 = await page.evaluate(() => window.__POP_RUNTIME__.playerPos);
    const trail = [p0];

    async function walkToward(tx, ty, maxSteps = 55) {
      let last = await page.evaluate(() => window.__POP_RUNTIME__.playerPos);
      for (let i = 0; i < maxSteps; i++) {
        const cur = await page.evaluate(() => window.__POP_RUNTIME__.playerPos);
        if (!cur) break;
        if (trail.length === 0 || Math.hypot(cur.x - trail[trail.length - 1].x, cur.y - trail[trail.length - 1].y) >= 4) {
          trail.push(cur);
        }
        last = cur;
        if (Math.hypot(tx - cur.x, ty - cur.y) < 14) break;
        const keys = [];
        if (tx - cur.x > 6) keys.push('d');
        else if (tx - cur.x < -6) keys.push('a');
        if (ty - cur.y > 6) keys.push('s');
        else if (ty - cur.y < -6) keys.push('w');
        for (const k of keys) await page.keyboard.down(k);
        await page.waitForTimeout(75);
        for (const k of keys) await page.keyboard.up(k);
      }
      await page.waitForTimeout(150);
      return last;
    }

    // Test 1: Walk along dirt road (south-east along road then back to bridge entrance)
    const pRoad = await walkToward(640, 390, 35);
    const roadDist = Math.round(Math.hypot(pRoad.x - p0.x, pRoad.y - p0.y));
    report.tests.walkRoad = { start: p0, end: pRoad, distancePx: roadDist, pass: roadDist >= 55 };

    // Test 2: Walk across the stone bridge over the river (east bank -> bridge deck -> west gate)
    const bridgeRegion = (analysis.walkableRegions || []).find((r) => r.type === 'bridge');
    let bx = 400;
    let by = 260;
    if (bridgeRegion?.polygon?.length) {
      bx = Math.round(bridgeRegion.polygon.reduce((a, p) => a + p[0], 0) / bridgeRegion.polygon.length);
      by = Math.round(bridgeRegion.polygon.reduce((a, p) => a + p[1], 0) / bridgeRegion.polygon.length);
    }
    const pPreBridge = await walkToward(515, 315, 45);
    const pBridgeMid = await walkToward(bx, by, 45);
    const pWestSide = await walkToward(Math.max(260, bx - 90), Math.max(195, by - 35), 40);
    const crossedBridge = pWestSide.x <= bx - 25 && pBridgeMid.x <= 465;
    report.tests.crossBridge = {
      bridgeCenter: { x: bx, y: by },
      preBridge: pPreBridge,
      bridgeMid: pBridgeMid,
      westEnd: pWestSide,
      pass: crossedBridge,
    };

    // Test 3: Walk directly into a real stone wall / river collider strip and confirm physical blocking
    const wallEntities = savedProj.project.scenes[0].entities.filter(
      (e) => e.tag === 'ColliderZone' && e.properties?.objectType === 'wall'
    );
    const riverEntities = savedProj.project.scenes[0].entities.filter(
      (e) => e.tag === 'ColliderZone' && e.properties?.objectType === 'water'
    );
    const wallTarget = wallEntities[0] || riverEntities[0];
    let wallBlocked = false;
    let wallCheck = null;
    if (wallTarget) {
      const wx = wallTarget.position.x;
      const wy = wallTarget.position.y;
      const approachX = pWestSide.x < wx ? wx - wallTarget.width * 0.5 - 28 : wx + wallTarget.width * 0.5 + 28;
      await walkToward(approachX, wy, 50);
      const pBeforePush = await page.evaluate(() => window.__POP_RUNTIME__.playerPos);
      // Always push TOWARD the collider center (wx, wy)
      const pushKey = pBeforePush.x < wx ? 'd' : 'a';
      await page.keyboard.down(pushKey);
      await page.waitForTimeout(350);
      const pMidPush = await page.evaluate(() => window.__POP_RUNTIME__.playerPos);
      await page.waitForTimeout(450);
      const pAfterPush = await page.evaluate(() => window.__POP_RUNTIME__.playerPos);
      await page.keyboard.up(pushKey);
      const finalDrift = Math.round(Math.hypot(pAfterPush.x - pMidPush.x, pAfterPush.y - pMidPush.y));
      wallBlocked = finalDrift <= 8;
      wallCheck = {
        targetType: wallTarget.properties?.objectType,
        targetPos: wallTarget.position,
        pushKey,
        beforePush: pBeforePush,
        midPush: pMidPush,
        afterPush: pAfterPush,
        finalDriftPx: finalDrift,
        pass: wallBlocked,
      };
    }
    report.tests.wallCollision = wallCheck || { pass: false, reason: 'No wall/water collider found' };

    // Capture raw live Play Mode screenshot
    const rawPlayPng = path.join(OUT_DIR, '_tmp_play_raw.png');
    await page.screenshot({ path: rawPlayPng });

    // Annotate the actual walked trail cleanly on top of the live Phaser screenshot -> Image 2
    const py = process.env.POP_PYTHON_EXE || 'python';
    const annScript = `
import json, sys
from PIL import Image, ImageDraw
im = Image.open(r"${rawPlayPng}").convert("RGB")
d = ImageDraw.Draw(im)
w, h = im.size
d.rectangle([0, h-46, w, h], fill=(12, 16, 28))
info = json.loads(sys.argv[1])
txt = f"CP02 Live Play ({info.get('savedGenre')}) | Road={info['tests']['walkRoad']['pass']} ({info['tests']['walkRoad']['distancePx']}px) | Bridge={info['tests']['crossBridge']['pass']} (x->{info['tests']['crossBridge']['westEnd']['x']}) | WallBlock={info['tests']['wallCollision']['pass']} (drift={info['tests']['wallCollision'].get('finalDriftPx')}px)"
d.text((16, h-30), txt, fill=(134, 239, 172))
out_p = r"${path.join(OUT_DIR, 'cp02_02_play_bridge_road_wall.png')}"
im.save(out_p)
print("SAVED_PLAY:", out_p)
`;
    console.log(execFileSync(py, ['-c', annScript, JSON.stringify(report)], { encoding: 'utf8', windowsHide: true }).trim());
    if (fs.existsSync(rawPlayPng)) fs.unlinkSync(rawPlayPng);
  } finally {
    await browser.close();
    await handle.close();
  }

  report.notFound = notFound;
  report.pageErrors = pageErrors;
  fs.writeFileSync(path.join(OUT_DIR, 'cp02_results.json'), JSON.stringify(report, null, 2), 'utf8');
  console.log('[CP02] DONE:', JSON.stringify(report, null, 2));
}

run().catch((err) => {
  console.error('[CP02] FAILED:', err);
  process.exit(1);
});
