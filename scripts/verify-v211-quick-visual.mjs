/**
 * POP AI GAME STUDIO V2.1.1 — Focused Verification via MCP stdio ONLY
 * Tests ONLY the 3 original ELYNDOR images strictly through dist-server/server/mcp/mcpStdioEntry.js
 * (NO direct worker calls!), captures real WebGL renders of the resulting projects, and builds a
 * side-by-side Contact Sheet with Asset Provenance, triangle count, and processing time.
 */
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT_DIR = process.env.POP_STUDIO_ROOT_DIR || process.cwd();
const REF_DIR = process.env.POP_ELYNDOR_REF_DIR || path.join(ROOT_DIR, 'data', 'test-images');
const OUT_DIR = path.join(ROOT_DIR, 'data', 'screenshots', 'v211');
fs.mkdirSync(OUT_DIR, { recursive: true });

const HOUSE_IMG = path.join(REF_DIR, 'buildings', 'house_45deg.jpg');
const HERO_IMG = path.join(REF_DIR, 'characters', 'hero_male_front.jpg');
const MAP_IMG = path.join(REF_DIR, 'maps', 'elyndor_world_map_topdown.jpg');

function b64Of(filePath) {
  return fs.readFileSync(filePath).toString('base64');
}

function findBrowserExecutable() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function createMcpStdioClient() {
  const entry = path.join(ROOT_DIR, 'dist-server', 'server', 'mcp', 'mcpStdioEntry.js');
  const child = spawn(process.execPath, ['--no-warnings=ExperimentalWarning', entry], {
    cwd: ROOT_DIR,
    env: {
      ...process.env,
      POP_STUDIO_STDIO_LOCAL: '1',
      POP_STUDIO_AGENT_ID: 'agent_codex',
      POP_STUDIO_ROOT_DIR: ROOT_DIR,
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const pending = new Map();
  let nextId = 1;
  let stderrBuf = '';

  child.stderr.on('data', (chunk) => {
    stderrBuf += String(chunk);
  });

  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      return;
    }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else resolve(msg.result);
    }
  });

  const rpc = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });

  const callTool = async (name, args = {}) => {
    const t0 = Date.now();
    const res = await rpc('tools/call', { name, arguments: args });
    const elapsedMs = Date.now() - t0;
    const textItem = res?.content?.find((c) => c.type === 'text');
    let parsed = textItem?.text ? textItem.text : res;
    if (typeof parsed === 'string') {
      try {
        parsed = JSON.parse(parsed);
      } catch {
        // leave as string
      }
    }
    const unwrapped = parsed && typeof parsed === 'object' && 'data' in parsed && 'toolName' in parsed ? parsed.data : parsed;
    return { ok: !res?.isError, raw: res, envelope: parsed, data: unwrapped, elapsedMs };
  };

  return {
    init: () => rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'verify-v211', version: '2.1.1' } }),
    callTool,
    close: () => {
      try {
        child.kill();
      } catch {
        // ignore
      }
    },
    getStderr: () => stderrBuf,
  };
}

async function captureProjectView(page, baseUrl, projectId, outPng, cameraOpts = {}) {
  const notFound = [];
  const pageErrors = [];
  const onResp = (r) => {
    if (r.status() === 404) notFound.push(r.url());
  };
  const onErr = (e) => pageErrors.push(e.message);
  page.on('response', onResp);
  page.on('pageerror', onErr);

  await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(800);

  // Open project directly via UI API or Project Library
  await page.evaluate(async ({ pid }) => {
    window.localStorage.setItem('pop_studio_last_project_id', pid);
  }, { pid: projectId });

  // Use the studio's own API to confirm the project exists and navigate via clicking its card
  const projName = await page.evaluate(async ({ pid }) => {
    const r = await fetch(`/api/v1/projects/${pid}`);
    const j = await r.json();
    return j?.project?.name ?? '';
  }, { pid: projectId });

  await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(800);

  // Switch to Projects Library tab
  await page.locator('button', { hasText: /คลังโปรเจกต์/ }).first().click();
  await page.waitForTimeout(700);

  // Click the exact project card matching projName (using Playwright locator for precision)
  const card = page.locator('div').filter({ has: page.locator(`text="${projName}"`) }).filter({ has: page.locator('button', { hasText: /เปิด|Open/i }) }).last();
  await card.locator('button', { hasText: /เปิด|Open/i }).first().click();
  await page.waitForTimeout(4000);

  // Confirm the active project name in editor actually matches
  const activeText = await page.locator('body').innerText();
  const matched = activeText.includes(projName);
  console.log(`[Capture] ${projName} matched in UI: ${matched}`);

  // Focus camera nicely on the generated asset using Hierarchy + Focus (F) button
  if (cameraOpts.mode === 'building_close' || cameraOpts.mode === 'character_close') {
    const entName = cameraOpts.entityName;
    if (entName) {
      const entBtn = page.locator('button', { hasText: entName }).first();
      if (await entBtn.count()) {
        await entBtn.click();
        await page.waitForTimeout(300);
      }
    }
    const focusBtn = page.locator('button', { hasText: /Focus/i }).first();
    if (await focusBtn.count()) {
      await focusBtn.click();
      await page.waitForTimeout(500);
    }
    // Zoom in gently and angle slightly to 3/4 view
    await page.mouse.move(640, 380);
    await page.mouse.wheel(0, cameraOpts.mode === 'character_close' ? -600 : -450);
    await page.waitForTimeout(700);
  } else if (cameraOpts.mode === 'map_topdown') {
    await page.mouse.move(640, 380);
    await page.mouse.down();
    await page.mouse.move(640, 540, { steps: 10 });
    await page.mouse.up();
    await page.mouse.wheel(0, 450);
    await page.waitForTimeout(900);
  }

  await page.screenshot({ path: outPng });
  page.off('response', onResp);
  page.off('pageerror', onErr);

  return { outPng, notFound, pageErrors, projName };
}

async function run() {
  const mcp = createMcpStdioClient();
  const report = {
    executedAt: new Date().toISOString(),
    studioVersion: null,
    transport: 'mcp_stdio (mcpStdioEntry.js)',
    directWorkerCallsUsed: false,
    building: null,
    character: null,
    world: null,
    captures: {},
    contactSheet: path.join(OUT_DIR, 'contact_sheet_v211_pipeline.png'),
  };

  try {
    await mcp.init();
    const ver = await mcp.callTool('studio_version');
    report.studioVersion = ver.data?.studioVersion ?? ver.data?.version ?? ver.data;
    console.log('[V2.1.1] Studio version via MCP:', JSON.stringify(report.studioVersion));

    const stamp = Date.now().toString().slice(-5);

    // 1. Building: house_45deg.jpg via MCP one_click_create_game
    console.log('[V2.1.1] Testing 1/3: house_45deg.jpg via MCP one_click_create_game (3D)...');
    const bldRes = await mcp.callTool('one_click_create_game', {
      projectName: `V211_House_${stamp}`,
      mode: 'auto',
      dimension: '3D',
      images: [{ fileName: 'house_45deg.jpg', base64Data: b64Of(HOUSE_IMG), hintCategory: 'building' }],
    });
    const bldJob = bldRes.data;
    const bldEntity = bldJob?.projectId
      ? (() => {
          const p = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'data', 'projects', bldJob.projectId, 'project.json'), 'utf8'));
          return p?.scenes?.[0]?.entities?.find((e) => e.tag === 'Building') ?? null;
        })()
      : null;
    report.building = {
      ok: bldRes.ok,
      elapsedMs: bldRes.elapsedMs,
      projectId: bldJob?.projectId ?? null,
      status: bldJob?.status ?? null,
      warningsTh: bldJob?.warningsTh ?? [],
      assetGenerationLog: bldJob?.assetGenerationLog ?? [],
      buildingEntity: bldEntity
        ? {
            name: bldEntity.name,
            modelUrl: bldEntity.components?.meshRenderer?.modelUrl ?? null,
            scale: bldEntity.scale,
            position: bldEntity.position,
            provenance: bldEntity.properties?.provenance ?? null,
            generator: bldEntity.properties?.generator ?? null,
            triangleCount: bldEntity.properties?.triangleCount ?? null,
            fallbackUsed: bldEntity.properties?.fallbackUsed ?? false,
            fallbackReason: bldEntity.properties?.fallbackReason ?? null,
          }
        : null,
      auditScore: bldJob?.auditReport?.score ?? null,
    };
    console.log('[V2.1.1] Building result:', JSON.stringify(report.building, null, 2));

    // 2. Character: hero_male_front.jpg via MCP one_click_create_game
    console.log('[V2.1.1] Testing 2/3: hero_male_front.jpg via MCP one_click_create_game (3D)...');
    const chrRes = await mcp.callTool('one_click_create_game', {
      projectName: `V211_Hero_${stamp}`,
      mode: 'auto',
      dimension: '3D',
      images: [{ fileName: 'hero_male_front.jpg', base64Data: b64Of(HERO_IMG), hintCategory: 'character' }],
    });
    const chrJob = chrRes.data;
    const chrEntity = chrJob?.projectId
      ? (() => {
          const p = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'data', 'projects', chrJob.projectId, 'project.json'), 'utf8'));
          return p?.scenes?.[0]?.entities?.find((e) => e.tag === 'Player') ?? null;
        })()
      : null;
    report.character = {
      ok: chrRes.ok,
      elapsedMs: chrRes.elapsedMs,
      projectId: chrJob?.projectId ?? null,
      status: chrJob?.status ?? null,
      warningsTh: chrJob?.warningsTh ?? [],
      assetGenerationLog: chrJob?.assetGenerationLog ?? [],
      playerEntity: chrEntity
        ? {
            name: chrEntity.name,
            modelUrl: chrEntity.components?.meshRenderer?.modelUrl ?? null,
            scale: chrEntity.scale,
            position: chrEntity.position,
            provenance: chrEntity.properties?.provenance ?? null,
            generator: chrEntity.properties?.generator ?? null,
            triangleCount: chrEntity.properties?.triangleCount ?? null,
            fallbackUsed: chrEntity.properties?.fallbackUsed ?? false,
            fallbackReason: chrEntity.properties?.fallbackReason ?? null,
          }
        : null,
      auditScore: chrJob?.auditReport?.score ?? null,
    };
    console.log('[V2.1.1] Character result:', JSON.stringify(report.character, null, 2));

    // 3. Map: elyndor_world_map_topdown.jpg via MCP project_create + image_world_generate (3D)
    console.log('[V2.1.1] Testing 3/3: elyndor_world_map_topdown.jpg via MCP image_world_generate (3D)...');
    const mapProjCreate = await mcp.callTool('project_create', {
      name: `V211_Map_${stamp}`,
      dimension: '3D',
      templateId: 'tpl_empty_3d',
    });
    const mapProjectId = mapProjCreate.data?.projectId ?? mapProjCreate.data?.project?.id ?? mapProjCreate.data?.id;
    console.log('[V2.1.1] Created map project:', mapProjectId);
    const mapRes = await mcp.callTool('image_world_generate', {
      projectId: mapProjectId,
      mode: '3D',
      fileName: 'elyndor_world_map_topdown.jpg',
      imageBase64: b64Of(MAP_IMG),
      styleHint: 'topdown',
    });
    if (!mapRes.ok) {
      console.log('[V2.1.1] image_world_generate error:', JSON.stringify(mapRes.envelope ?? mapRes.data));
    }
    const mapProjDisk = mapProjectId && fs.existsSync(path.join(ROOT_DIR, 'data', 'projects', mapProjectId, 'project.json'))
      ? JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'data', 'projects', mapProjectId, 'project.json'), 'utf8'))
      : null;
    const mapScene = mapProjDisk?.scenes?.[0] ?? mapRes.data?.scene ?? mapRes.data?.project?.scenes?.[0];
    report.world = {
      ok: mapRes.ok,
      elapsedMs: mapRes.elapsedMs,
      projectId: mapProjectId,
      hasTerrain3d: Boolean(mapScene?.terrain3d),
      terrainTextureUrl: mapScene?.terrain3d?.albedoTextureUrl ?? null,
      sourceImageUrl: mapRes.data?.sourceImageUrl ?? null,
      entityCount: mapScene?.entities?.length ?? 0,
      terrainSize: mapScene?.terrain3d?.size ?? null,
      terrainSegments: mapScene?.terrain3d?.segments ?? null,
    };
    console.log('[V2.1.1] World result:', JSON.stringify(report.world, null, 2));
  } finally {
    mcp.close();
  }

  // Capture real WebGL renders of all 3 generated projects using ephemeral Studio server
  const serverMod = await import(pathToFileURL(path.join(ROOT_DIR, 'dist-server', 'server', 'index.js')).href);
  const handle = await serverMod.startStudioServer({ port: 0, rootDir: ROOT_DIR, writePidFile: false });
  const baseUrl = `http://127.0.0.1:${handle.port}`;
  const executablePath = findBrowserExecutable();
  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: [
      '--no-sandbox',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
    ],
  });

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 760 } });
    const page = await context.newPage();

    if (report.building?.projectId) {
      report.captures.building = await captureProjectView(
        page,
        baseUrl,
        report.building.projectId,
        path.join(OUT_DIR, '01_building_v211.png'),
        { mode: 'building_close', entityName: report.building.buildingEntity?.name ?? 'Building_building_grp_1' }
      );
    }
    if (report.character?.projectId) {
      report.captures.character = await captureProjectView(
        page,
        baseUrl,
        report.character.projectId,
        path.join(OUT_DIR, '02_character_v211.png'),
        { mode: 'character_close', entityName: report.character.playerEntity?.name ?? 'Player_Spawn' }
      );
    }
    if (report.world?.projectId) {
      report.captures.world = await captureProjectView(
        page,
        baseUrl,
        report.world.projectId,
        path.join(OUT_DIR, '03_world_v211.png'),
        { mode: 'map_topdown' }
      );
    }
  } finally {
    await browser.close();
    await handle.close();
  }

  // Build side-by-side Contact Sheet with PIL
  const py = process.env.POP_PYTHON_EXE || 'python';
  const sheetScript = `
import json, sys
from PIL import Image, ImageDraw, ImageFont

report = json.loads(sys.argv[1])
rows = [
    ("1. Building (house_45deg.jpg)", "${HOUSE_IMG.replace(/\\/g, '\\\\')}", report["captures"].get("building", {}).get("outPng"), report.get("building", {})),
    ("2. Character (hero_male_front.jpg)", "${HERO_IMG.replace(/\\/g, '\\\\')}", report["captures"].get("character", {}).get("outPng"), report.get("character", {})),
    ("3. Map 3D (elyndor_world_map_topdown.jpg)", "${MAP_IMG.replace(/\\/g, '\\\\')}", report["captures"].get("world", {}).get("outPng"), report.get("world", {})),
]

W, H = 1480, 1220
canvas = Image.new("RGB", (W, H), (14, 17, 28))
draw = ImageDraw.Draw(canvas)
draw.rectangle([0, 0, W, 68], fill=(22, 27, 46))
draw.text((24, 16), f"POP AI GAME STUDIO V2.1.1 — MCP One-Click Real Pipeline Contact Sheet (v{report.get('studioVersion')})", fill=(240, 245, 255))
draw.text((24, 42), "Transport: mcpStdioEntry.js (NO direct worker calls) | TripoSR CUDA + Blender 5.2.5 cleanup | Terrain3D albedo texture", fill=(148, 163, 184))

def fit(path, tw, th):
    try:
        im = Image.open(path).convert("RGB")
        im.thumbnail((tw, th), Image.Resampling.LANCZOS)
        bg = Image.new("RGB", (tw, th), (24, 28, 42))
        bg.paste(im, ((tw - im.width)//2, (th - im.height)//2))
        return bg
    except Exception as e:
        bg = Image.new("RGB", (tw, th), (60, 20, 24))
        ImageDraw.Draw(bg).text((20, 20), f"Missing: {e}", fill=(255, 200, 200))
        return bg

y = 88
for title, ref_p, res_p, info in rows:
    draw.rectangle([20, y, W-20, y+356], fill=(20, 24, 38), outline=(56, 70, 108), width=2)
    draw.text((34, y+10), title, fill=(125, 211, 252))
    # metadata
    if "buildingEntity" in info:
        be = info.get("buildingEntity") or {}
        meta = f"Provenance: {be.get('provenance')} | Generator: {be.get('generator')} | Tris: {be.get('triangleCount')} | Time: {info.get('elapsedMs')}ms | Fallback: {be.get('fallbackUsed')}"
    elif "playerEntity" in info:
        pe = info.get("playerEntity") or {}
        meta = f"Provenance: {pe.get('provenance')} | Generator: {pe.get('generator')} | Tris: {pe.get('triangleCount')} | Time: {info.get('elapsedMs')}ms | Fallback: {pe.get('fallbackUsed')}"
    else:
        meta = f"Terrain3D: {info.get('hasTerrain3d')} | AlbedoTexture: {bool(info.get('terrainTextureUrl'))} | Entities: {info.get('entityCount')} | Time: {info.get('elapsedMs')}ms"
    draw.text((34, y+32), meta, fill=(226, 232, 240))
    ref_im = fit(ref_p, 460, 286)
    res_im = fit(res_p or "", 920, 286)
    canvas.paste(ref_im, (34, y+56))
    canvas.paste(res_im, (520, y+56))
    draw.text((38, y+60), "REFERENCE", fill=(250, 204, 21))
    draw.text((526, y+60), "V2.1.1 MCP RESULT", fill=(74, 222, 128))
    y += 374

out_path = report["contactSheet"]
canvas.save(out_path)
print("SAVED_SHEET:", out_path)
`;
  const pyOut = execFileSync(py, ['-c', sheetScript, JSON.stringify(report)], { encoding: 'utf8', windowsHide: true });
  console.log(pyOut.trim());

  const resultsPath = path.join(OUT_DIR, 'results_v211.json');
  fs.writeFileSync(resultsPath, JSON.stringify(report, null, 2), 'utf8');
  console.log('[V2.1.1] Saved results JSON:', resultsPath);
}

run().catch((err) => {
  console.error('[V2.1.1] FAILED:', err);
  process.exit(1);
});
