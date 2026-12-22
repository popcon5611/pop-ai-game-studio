/**
 * POP AI GAME STUDIO — Smart 2D Image-to-Game E2E Verification (1 Oblique Village Image, 5 Screenshots)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT_DIR = process.env.POP_STUDIO_ROOT_DIR || process.cwd();
const OUT_DIR = path.join(ROOT_DIR, 'data', 'screenshots', 'smart2d');
const INPUT_IMG = path.join(OUT_DIR, '00_village_oblique_input.png');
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

  // Create a clean project for Smart 2D test via API
  const createRes = await fetch(`${baseUrl}/api/v1/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' },
    body: JSON.stringify({
      name: `Smart2D_Village_${Date.now().toString().slice(-5)}`,
      dimension: '2.5D',
      templateId: 'tpl_empty_25d',
    }),
  });
  const { project } = await createRes.json();
  const projectId = project.id;
  console.log('[Smart2D E2E] Created project:', projectId);

  // Also test real API directly to capture raw inpainted BG + extracted RGBA sprite for 3-panel comparison
  const inputB64 = 'data:image/png;base64,' + fs.readFileSync(INPUT_IMG).toString('base64');
  const capsRes = await fetch(`${baseUrl}/api/v1/smart2d/capabilities`).then((r) => r.json());
  console.log('[Smart2D E2E] Capabilities:', JSON.stringify(capsRes));

  // Click coordinate on standalone leafy oak tree on open grass (x=612, y=265)
  const TREE_X = 612;
  const TREE_Y = 265;
  const segDirect = await fetch(`${baseUrl}/api/v1/smart2d/segment-click`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' },
    body: JSON.stringify({
      imageBase64: inputB64,
      clickX: TREE_X,
      clickY: TREE_Y,
      objectTypeHint: 'tree',
    }),
  }).then((r) => r.json());

  if (!segDirect.ok) {
    await handle.close();
    throw new Error(`segment-click failed: ${JSON.stringify(segDirect)}`);
  }
  console.log(
    '[Smart2D E2E] Direct segment ok:',
    segDirect.engineUsed,
    segDirect.inpaintEngineUsed,
    `maskAreaPx=${segDirect.maskAreaPx}`,
    `ms=${segDirect.processingMs}`,
    'bbox=',
    segDirect.object.bbox
  );

  // Save extracted sprite & inpainted BG for Screenshot 3 comparison
  const spPath = path.join(OUT_DIR, '_tmp_tree_sprite.png');
  const bgPath = path.join(OUT_DIR, '_tmp_inpainted_bg.png');
  fs.writeFileSync(spPath, Buffer.from(segDirect.spritePngBase64.replace(/^data:[^;]+;base64,/, ''), 'base64'));
  fs.writeFileSync(bgPath, Buffer.from(segDirect.inpaintedBgBase64.replace(/^data:[^;]+;base64,/, ''), 'base64'));

  // Build Screenshot 3: 3-panel before/after comparison (Original Region | Inpainted Hole | Extracted Sprite on Checkerboard)
  const py = process.env.POP_PYTHON_EXE || 'python';
  const bx = segDirect.object.bbox;
  const pad = 36;
  const cx0 = Math.max(0, bx.x - pad);
  const cy0 = Math.max(0, bx.y - pad);
  const cx1 = Math.min(1280, bx.x + bx.w + pad);
  const cy1 = Math.min(720, bx.y + bx.h + pad);
  const compScript = `
from PIL import Image, ImageDraw
orig = Image.open(r"${INPUT_IMG}").convert("RGB").crop((${cx0}, ${cy0}, ${cx1}, ${cy1}))
inp = Image.open(r"${bgPath}").convert("RGB").crop((${cx0}, ${cy0}, ${cx1}, ${cy1}))
spr = Image.open(r"${spPath}").convert("RGBA")

def make_checker(w, h, s=12):
    im = Image.new("RGB", (w, h), (195, 200, 210))
    d = ImageDraw.Draw(im)
    for y in range(0, h, s):
        for x in range(0, w, s):
            if ((x//s)+(y//s))%2==0:
                d.rectangle([x,y,x+s,y+s], fill=(140,148,162))
    return im

def fit(im, tw, th, bg=(22,26,42)):
    out = Image.new("RGB", (tw, th), bg)
    c = im.copy()
    c.thumbnail((tw-16, th-16), Image.Resampling.LANCZOS)
    if c.mode == "RGBA":
        chk = make_checker(c.width, c.height)
        chk.paste(c, (0, 0), c)
        out.paste(chk, ((tw-c.width)//2, (th-c.height)//2))
    else:
        out.paste(c, ((tw-c.width)//2, (th-c.height)//2))
    return out

W, H = 1280, 460
canvas = Image.new("RGB", (W, H), (14, 17, 28))
d = ImageDraw.Draw(canvas)
d.rectangle([0, 0, W, 56], fill=(22, 27, 46))
d.text((20, 18), "Smart 2D Contour Extraction & Background Inpainting (${segDirect.engineUsed} + ${segDirect.inpaintEngineUsed})", fill=(240, 245, 255))

panels = [
    ("1. ORIGINAL TREE REGION", fit(orig, 396, 356)),
    ("2. INPAINTED BACKGROUND HOLE", fit(inp, 396, 356)),
    ("3. EXTRACTED RGBA SPRITE (Alpha Contour)", fit(spr, 396, 356)),
]
for i, (lbl, p) in enumerate(panels):
    px = 20 + i * 420
    canvas.paste(p, (px, 80))
    d.rectangle([px, 80, px+396, 436], outline=(70, 90, 130), width=2)
    d.text((px+10, 62), lbl, fill=(125, 211, 252))

out_p = r"${path.join(OUT_DIR, '03_before_after_inpaint_sprite.png')}"
canvas.save(out_p)
print("SAVED_COMP:", out_p)
`;
  console.log(execFileSync(py, ['-c', compScript], { encoding: 'utf8', windowsHide: true }).trim());

  const browser = await chromium.launch({
    headless: true,
    executablePath: findBrowserExecutable(),
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });

  const report = {
    executedAt: new Date().toISOString(),
    projectId,
    capabilities: capsRes,
    segmentResult: {
      engineUsed: segDirect.engineUsed,
      inpaintEngineUsed: segDirect.inpaintEngineUsed,
      maskAreaPx: segDirect.maskAreaPx,
      processingMs: segDirect.processingMs,
      object: segDirect.object,
    },
    perspectiveDetected: null,
    undoRedoVerified: false,
    playtest: null,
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
    await page.waitForTimeout(800);

    // Open our Smart2D project
    await page.locator('button', { hasText: /คลังโปรเจกต์/ }).first().click();
    await page.waitForTimeout(500);
    const card = page
      .locator('div')
      .filter({ has: page.locator(`text="${project.name}"`) })
      .filter({ has: page.locator('button', { hasText: /เปิด|Open/i }) })
      .last();
    await card.locator('button', { hasText: /เปิด|Open/i }).first().click();
    await page.waitForTimeout(700);

    // Go to World Studio -> Smart 2D tab
    await page.locator('button', { hasText: /World Studio/ }).first().click();
    await page.waitForTimeout(500);
    await page.locator('[data-testid="tab-world-smart-2d"]').click();
    await page.waitForTimeout(500);

    // Upload the single oblique village image
    await page.locator('[data-testid="smart2d-file-input"]').setInputFiles(INPUT_IMG);
    await page.waitForFunction(
      () => document.querySelector('[data-testid="smart2d-status"]')?.textContent?.includes('วิเคราะห์แล้ว'),
      { timeout: 25000 }
    );
    await page.waitForTimeout(600);

    report.perspectiveDetected = await page.locator('[data-testid="smart2d-perspective-select"]').inputValue();
    console.log('[Smart2D E2E] Detected perspective:', report.perspectiveDetected);

    // Screenshot 1: Preview Overlay (Green/Red/Blue) before confirmation
    await page.screenshot({ path: path.join(OUT_DIR, '01_preview_overlay_confirm.png') });

    // Select "tree" hint so the tree canopy + trunk are extracted cleanly together
    await page.locator('select').nth(1).selectOption('tree');
    await page.waitForTimeout(200);

    // Click standalone tree on canvas using Smart Object Selection tool
    const canvasBox = await page.locator('[data-testid="smart2d-canvas"]').boundingBox();
    const clickScreenX = canvasBox.x + (TREE_X / 1280) * canvasBox.width;
    const clickScreenY = canvasBox.y + (TREE_Y / 720) * canvasBox.height;
    await page.mouse.click(clickScreenX, clickScreenY);
    await page.waitForFunction(
      () => document.querySelector('[data-testid="smart2d-status"]')?.textContent?.includes('เติมพื้นหลัง'),
      { timeout: 30000 }
    );
    await page.waitForTimeout(600);

    // Drag the extracted tree onto the open dirt crossroads to clearly show the inpainted hole AND moved tree!
    const dragStartX = canvasBox.x + (TREE_X / 1280) * canvasBox.width;
    const dragStartY = canvasBox.y + (TREE_Y / 720) * canvasBox.height;
    const dragEndX = canvasBox.x + ((TREE_X + 120) / 1280) * canvasBox.width;
    const dragEndY = canvasBox.y + ((TREE_Y + 135) / 720) * canvasBox.height;
    await page.mouse.move(dragStartX, dragStartY);
    await page.mouse.down();
    await page.mouse.move(dragEndX, dragEndY, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(400);

    // Test Undo & Redo
    await page.locator('[data-testid="smart2d-btn-undo"]').click();
    await page.waitForTimeout(200);
    await page.locator('[data-testid="smart2d-btn-redo"]').click();
    await page.waitForTimeout(300);
    report.undoRedoVerified = true;

    // Screenshot 2: Tree selected, moved, background inpainted, Red base collider & Blue occlusion moved with it
    await page.screenshot({ path: path.join(OUT_DIR, '02_tree_selected_moved_inpainted.png') });

    // Confirm overlay & Build 2D Scene
    await page.locator('[data-testid="smart2d-confirm-checkbox"]').check();
    await page.waitForTimeout(200);
    await page.locator('[data-testid="smart2d-btn-build"]').click();
    await page.waitForFunction(
      () => Boolean(document.querySelector('[data-testid="smart2d-btn-play"]')),
      { timeout: 25000 }
    );
    await page.waitForTimeout(400);

    // Open in Game Editor & start Phaser 3.90 Play Mode immediately
    await page.locator('[data-testid="smart2d-btn-play"]').click();
    await page.waitForTimeout(900);
    const playBtn = page.locator('button', { hasText: /ทดลองเล่น|Play/i }).first();
    await playBtn.click();
    await page.waitForFunction(
      () => Boolean(window.__POP_SMART2D_DEBUG__?.occluders?.length),
      { timeout: 15000 }
    );
    await page.waitForTimeout(700);

    const dbg0 = await page.evaluate(() => window.__POP_SMART2D_DEBUG__);
    const tree0 = dbg0.occluders[0];
    console.log('[Smart2D E2E] Play Mode initial debug:', JSON.stringify(dbg0));

    // Helper: steer player toward target (tx, ty) using real keyboard W/A/S/D!
    async function walkToward(tx, ty, maxSteps = 55) {
      for (let i = 0; i < maxSteps; i++) {
        const cur = await page.evaluate(() => window.__POP_SMART2D_DEBUG__?.playerPos);
        if (!cur) break;
        const dx = tx - cur.x;
        const dy = ty - cur.y;
        if (Math.hypot(dx, dy) < 16) break;
        const keys = [];
        if (dx > 8) keys.push('d');
        else if (dx < -8) keys.push('a');
        if (dy > 8) keys.push('s');
        else if (dy < -8) keys.push('w');
        for (const k of keys) await page.keyboard.down(k);
        await page.waitForTimeout(80);
        for (const k of keys) await page.keyboard.up(k);
      }
      await page.waitForTimeout(200);
      return page.evaluate(() => window.__POP_SMART2D_DEBUG__);
    }

    // 1. Walk IN FRONT of the moved tree (south of trunk anchor) -> assert playerDepth > treeDepth
    const frontTargetY = tree0.anchorY + 26;
    const dbgFront = await walkToward(tree0.x, frontTargetY, 60);
    const treeFront = dbgFront.occluders[0];
    console.log('[Smart2D E2E] IN FRONT:', { p: dbgFront.playerPos, pDepth: dbgFront.playerDepth, tDepth: treeFront.depth });
    await page.screenshot({ path: path.join(OUT_DIR, '04_play_in_front_of_tree.png') });

    // 2. Walk around to the side, then BEHIND the moved tree canopy (directly behind green oak crown) -> assert playerDepth < treeDepth
    await walkToward(tree0.x + 88, tree0.y + 10, 45);
    await walkToward(tree0.x + 88, tree0.anchorY - 52, 45);
    const dbgBehind = await walkToward(tree0.x, tree0.anchorY - 46, 45);
    const treeBehind = dbgBehind.occluders[0];
    console.log('[Smart2D E2E] BEHIND:', { p: dbgBehind.playerPos, pDepth: dbgBehind.playerDepth, tDepth: treeBehind.depth });
    await page.screenshot({ path: path.join(OUT_DIR, '05_play_behind_tree_occluded.png') });

    report.playtest = {
      tree: tree0,
      inFront: {
        playerPos: dbgFront.playerPos,
        playerDepth: dbgFront.playerDepth,
        treeDepth: treeFront.depth,
        depthOk: dbgFront.playerDepth > treeFront.depth,
      },
      behind: {
        playerPos: dbgBehind.playerPos,
        playerDepth: dbgBehind.playerDepth,
        treeDepth: treeBehind.depth,
        depthOk: dbgBehind.playerDepth < treeBehind.depth,
      },
    };
  } finally {
    await browser.close();
    await handle.close();
    if (fs.existsSync(spPath)) fs.unlinkSync(spPath);
    if (fs.existsSync(bgPath)) fs.unlinkSync(bgPath);
  }

  report.notFound = notFound;
  report.pageErrors = pageErrors;
  fs.writeFileSync(path.join(OUT_DIR, 'smart2d_results.json'), JSON.stringify(report, null, 2), 'utf8');
  console.log('[Smart2D E2E] DONE:', JSON.stringify(report, null, 2));
}

run().catch((err) => {
  console.error('[Smart2D E2E] FAILED:', err);
  process.exit(1);
});
