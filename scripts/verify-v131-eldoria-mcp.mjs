import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const rootDir = process.cwd();
const testDataDir = path.join(rootDir, 'test-results', 'v131-eldoria-data');
const outDir = path.join(rootDir, 'data', 'screenshots', 'v131');
const docsOutDir = path.join(rootDir, 'docs', 'screenshots', 'v131');
fs.rmSync(testDataDir, { recursive: true, force: true });
fs.mkdirSync(testDataDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(docsOutDir, { recursive: true });

function findBrowserExecutable() {
  const found = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].find((p) => fs.existsSync(p));
  if (!found) throw new Error('Edge/Chrome not found');
  return found;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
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

function makeTestWavB64(freq = 330, durationSec = 0.25) {
  const sr = 8000;
  const n = Math.floor(sr * durationSec);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / sr) * 9000), 44 + i * 2);
  return `data:audio/wav;base64,${buf.toString('base64')}`;
}

// Spawn standalone MCP stdio server (NO pre-opened Studio!)
const stdioEntry = path.join(rootDir, 'dist-server', 'server', 'mcp', 'mcpStdioEntry.js');
const mcpProc = spawn(process.execPath, ['--no-warnings=ExperimentalWarning', stdioEntry], {
  env: {
    ...process.env,
    POP_STUDIO_ROOT_DIR: rootDir,
    POP_STUDIO_DATA_DIR: testDataDir,
    POP_STUDIO_STDIO_LOCAL: '1',
    POP_STUDIO_AGENT_ID: 'agent_codex',
    POP_STUDIO_PORT: '49991', // intentionally unused port to prove ephemeral fallback!
  },
  stdio: ['pipe', 'pipe', 'pipe'],
});

let nextId = 1;
const pending = new Map();
let stdoutBuf = '';
mcpProc.stdout.on('data', (chunk) => {
  stdoutBuf += chunk.toString('utf8');
  let nl;
  while ((nl = stdoutBuf.indexOf('\n')) >= 0) {
    const line = stdoutBuf.slice(0, nl).trim();
    stdoutBuf = stdoutBuf.slice(nl + 1);
    if (!line) continue;
    try {
      const msg = JSON.parse(line);
      const p = pending.get(msg.id);
      if (p) {
        pending.delete(msg.id);
        p.resolve(msg);
      }
    } catch {
      // ignore non-json
    }
  }
});
mcpProc.stderr.on('data', (d) => process.stderr.write(`[mcp-stderr] ${d.toString()}`));

let mcpCallCount = 0;
function mcpSend(method, params = {}) {
  const id = nextId++;
  mcpCallCount += 1;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`MCP timeout for ${method} (id=${id})`));
    }, 60000);
    pending.set(id, {
      resolve: (v) => { clearTimeout(timer); resolve(v); },
      reject: (e) => { clearTimeout(timer); reject(e); },
    });
    mcpProc.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
}

async function mcpTool(name, args = {}) {
  const resp = await mcpSend('tools/call', { name, arguments: args });
  assert.ok(!resp.error, `MCP RPC error on ${name}: ${JSON.stringify(resp.error)}`);
  const text = resp.result?.content?.[0]?.text || '{}';
  const parsed = JSON.parse(text);
  assert.equal(parsed.ok, true, `MCP tool ${name} failed: ${JSON.stringify(parsed)}`);
  return parsed.data;
}

const buildStartMs = Date.now();
const metrics = {
  gameName: 'Eldoria: Crown of Crystals 2.5D',
  mcpTransport: 'stdio (no pre-opened Studio)',
  mcpCalls: 0,
  buildTimeMs: 0,
  serverRssMB: 0,
  playthroughSteps: {},
  fpsSamples: [],
  consoleErrors: [],
  pageErrors: [],
};

try {
  await mcpSend('initialize', {});
  const listResp = await mcpSend('tools/list', {});
  assert.ok((listResp.result?.tools?.length ?? 0) >= 64, 'Expected >= 64 MCP tools via stdio');

  // 1. Create empty 2.5D project strictly via MCP
  const created = await mcpTool('project_create', {
    name: 'Eldoria Crown of Crystals 2.5D',
    dimension: '2.5D',
    templateId: 'tpl_empty_2d',
  });
  const projectId = created.projectId;
  const villageSceneId = created.project?.activeSceneId ?? (await mcpTool('scene_list', { projectId })).activeSceneId;

  // 2. Import custom WAV BGM/SFX & inspect built-in audio via asset_get
  const builtCoin = await mcpTool('asset_get', { assetId: 'ast_aud_coin' });
  assert.ok(builtCoin.asset.relativePath.endsWith('sfx_coin.wav'));
  const customChime = await mcpTool('asset_import', {
    projectId,
    name: 'Eldoria_Crystal_Chime',
    category: 'audio',
    fileName: 'eldoria_chime.wav',
    dataBase64: makeTestWavB64(523.25, 0.2),
  });

  // 3. Build entire Eldoria 2.5D world (Village + Boss Sanctuary + Combat + Boss + NPC + Shop + Quest + Logic + HUD + Audio) via ONE batch_execute call!
  const batchRes = await mcpTool('batch_execute', {
    projectId,
    calls: [
      { toolName: 'world_generate', args: { sceneId: villageSceneId, biome: 'village', size: 'small', seed: 2026, dimension: '2.5D', keepExisting: false, bgmUrl: '/builtin-audio/bgm_village_loop.wav' } },
      { toolName: 'world_set_environment', args: { sceneId: villageSceneId, timeOfDay: 'day', weather: 'clear', worldWidth: 1280, worldHeight: 720, audio: { bgmUrl: '/builtin-audio/bgm_village_loop.wav', bgmVolume: 0.3, bgmLoop: true, sfxMap: { coin: customChime.asset.relativePath } } } },
      { toolName: 'scene_create', args: { name: 'Boss_Sanctuary', dimension: '2.5D', worldWidth: 1280, worldHeight: 720, gravity: 0, backgroundColor: '#1E1B4B', activate: false, audio: { bgmUrl: '/builtin-audio/bgm_dungeon_loop.wav', bgmVolume: 0.35, bgmLoop: true, sfxMap: {} } } },
      // Install RPG modules
      { toolName: 'module_install', args: { moduleKey: 'mod_player_stats' } },
      { toolName: 'module_install', args: { moduleKey: 'mod_inventory' } },
      { toolName: 'module_install', args: { moduleKey: 'mod_currency_shop' } },
      { toolName: 'module_install', args: { moduleKey: 'mod_quest_system' } },
      { toolName: 'module_install', args: { moduleKey: 'mod_save_slots' } },
      // Content tables
      { toolName: 'module_manage_content', args: { contentType: 'item', nameTh: 'ดาบคริสตัล', data: { category: 'equipment', price: 30, attackBonus: 3 } } },
      { toolName: 'module_manage_content', args: { contentType: 'shop', nameTh: 'ดาบคริสตัล', data: { itemId: '$8.createdId', price: 30, stock: -1 } } },
      { toolName: 'module_manage_content', args: { contentType: 'quest', nameTh: 'ปราบก็อบลินในหมู่บ้าน', data: { targetType: 'defeat', targetCount: 1, rewardGold: 50, rewardExp: 40 } } },
      // Clear Village actors cleanly at exact positions for reliable playthrough
      { toolName: 'entity_add', args: { sceneId: villageSceneId, name: 'Eldoria_Elder_NPC', kind: 'npc', tag: 'NPC', width: 52, height: 60, zIndex: 25, position: { x: 270, y: 312, z: 0 }, properties: { ySort: true }, components: { spriteRenderer: { textureUrl: '/builtin-assets/fantasy_npc_elder.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 }, npcDialogue: { speakerNameTh: 'ผู้เฒ่าเอลดอเรีย', role: 'quest_giver', linesTh: ['ยินดีต้อนรับสู่ Eldoria!', 'จงปราบก็อบลินและเข้าสู่ประตูคริสตัลเพื่อปราบบอส!'], questId: '$10.createdId', openShop: true, interactRange: 130 } } } },
      { toolName: 'entity_add', args: { sceneId: villageSceneId, name: 'Village_Goblin', kind: 'enemy', tag: 'Enemy', width: 54, height: 50, zIndex: 25, position: { x: 380, y: 312, z: 0 }, properties: { ySort: true }, components: { spriteRenderer: { textureUrl: '/builtin-assets/crystal_slime_enemy.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 }, health: { current: 2, max: 2, invulnerableMs: 250 }, combat: { role: 'enemy', attackDamage: 1, attackRange: 80, attackCooldownMs: 500, isBoss: false, dropPoints: 40, dropGold: 25, dropItemId: '$8.createdId' } } } },
      { toolName: 'entity_add', args: { sceneId: villageSceneId, name: 'Dungeon_Portal', kind: 'trigger_zone', tag: 'Portal', width: 76, height: 84, zIndex: 22, position: { x: 520, y: 312, z: 0 }, components: { spriteRenderer: { textureUrl: '/builtin-assets/fantasy_portal.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 }, collider: { shape: 'box', isTrigger: true }, sceneTransition: { targetSceneId: '$2.sceneId', targetSpawnName: 'Boss_Spawn', triggerLabelTh: 'เข้าสู่ห้องบอส Crystal Sanctuary' } } } },
      // Boss Sanctuary Entities
      { toolName: 'entity_add', args: { sceneId: '$2.sceneId', name: 'Boss_Spawn', kind: 'spawn_point', tag: 'Spawn', position: { x: 260, y: 360, z: 0 } } },
      { toolName: 'entity_add', args: { sceneId: '$2.sceneId', name: 'Hero_Boss_Scene', kind: 'player', tag: 'Player', width: 52, height: 56, zIndex: 30, position: { x: 260, y: 360, z: 0 }, properties: { ySort: true }, components: { spriteRenderer: { textureUrl: '/builtin-assets/fantasy_hero_sheet.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: true, frameWidth: 48, frameHeight: 48, frameRate: 8 }, collider: { shape: 'box', isTrigger: false }, physicsBody: { bodyType: 'dynamic', useGravity: false, bounce: 0, drag: 300, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 }, playerController: { controlScheme: 'topdown_4way', moveSpeed: 260, runMultiplier: 1.4, jumpForce: 0 }, cameraFollow: { enabled: true, lerp: 0.14 }, health: { current: 8, max: 8, invulnerableMs: 600 }, combat: { role: 'player', attackDamage: 3, attackRange: 130, attackCooldownMs: 220, isBoss: false, dropPoints: 0, dropGold: 0 } } } },
      { toolName: 'entity_add', args: { sceneId: '$2.sceneId', name: 'Crystal_Golem_Boss', kind: 'enemy', tag: 'Boss', width: 96, height: 96, zIndex: 32, position: { x: 355, y: 360, z: 0 }, properties: { ySort: true }, components: { spriteRenderer: { textureUrl: '/builtin-assets/crystal_slime_enemy.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 }, health: { current: 6, max: 6, invulnerableMs: 200 }, combat: { role: 'boss', isBoss: true, bossTitleTh: 'ราชาโกเลมคริสตัล', attackDamage: 1, attackRange: 90, attackCooldownMs: 600, dropPoints: 300, dropGold: 150, winOnDefeat: true, winMessageTh: 'พิชิตราชาโกเลมคริสตัลและชิงมงกุฎแห่ง Eldoria สำเร็จ!' } } } },
      // UI Studio Custom Widgets
      { toolName: 'ui_widget_add', args: { type: 'text', labelTh: 'ฉาก', bindingKey: 'scene', xPercent: 2, yPercent: 12, color: '#22D3EE', bgColor: '#121629' } },
      { toolName: 'ui_widget_add', args: { type: 'text', labelTh: 'ศัตรูที่ปราบ', bindingKey: 'enemies', xPercent: 2, yPercent: 20, color: '#FACC15', bgColor: '#121629' } },
      // Visual Logic Rules
      { toolName: 'logic_rule_create', args: { nameTh: 'ปราบศัตรู -> +20 ทอง + เสียง', eventType: 'on_enemy_defeat', actions: [{ type: 'add_gold', target: '', value: 20 }, { type: 'show_message', target: '', value: 'ปราบมอนสเตอร์สำเร็จ!' }] } },
      { toolName: 'logic_rule_create', args: { nameTh: 'ปราบบอส -> ชัยชนะแห่ง Eldoria', eventType: 'on_boss_defeat', actions: [{ type: 'play_sfx', target: '', value: '/builtin-audio/sfx_win.wav' }, { type: 'show_message', target: '', value: 'Crown of Crystals Obtained!' }] } },
    ],
  });
  assert.equal(batchRes.allOk, true, `Eldoria batch failed: ${JSON.stringify(batchRes)}`);

  // Position Village player right next to Elder/Goblin/Portal cleanly
  const villageEnts = (await mcpTool('scene_hierarchy', { projectId, sceneId: villageSceneId })).entities;
  const playerEnt = villageEnts.find((e) => e.kind === 'player');
  assert.ok(playerEnt, 'Village player missing');
  await mcpTool('entity_transform', { projectId, sceneId: villageSceneId, entityId: playerEnt.id, position: { x: 200, y: 312, z: 0 } });
  await mcpTool('entity_update_component', {
    projectId,
    sceneId: villageSceneId,
    entityId: playerEnt.id,
    components: { combat: { role: 'player', attackDamage: 2, attackRange: 120, attackCooldownMs: 220, isBoss: false, dropPoints: 0, dropGold: 0 } },
  });

  // 4. Standalone MCP stdio visual_capture & playtest_run (NO pre-opened Studio!)
  const capRes = await mcpTool('visual_capture', { projectId, sceneId: villageSceneId, view: 'editor', includeBase64: false, label: 'eldoria_editor' });
  assert.ok(fs.existsSync(capRes.filePath), 'Standalone stdio visual_capture did not create PNG');
  metrics.playthroughSteps.standaloneStdioVisualCapture = 'PASS';

  const ptRes = await mcpTool('playtest_run', { projectId, sceneId: villageSceneId, durationMs: 1200, keys: ['KeyD'] });
  assert.equal(ptRes.passed, true, `Standalone stdio playtest_run failed: ${JSON.stringify(ptRes)}`);
  metrics.playthroughSteps.standaloneStdioPlaytest = 'PASS';

  // 5. Readiness Check & Export Web Build via MCP
  const ready = await mcpTool('build_readiness_check', { projectId });
  assert.equal(ready.ready, true, `Eldoria not build-ready: ${JSON.stringify(ready)}`);
  const exported = await mcpTool('build_export_web', { projectId });
  const exportDir = exported.exportDir;

  metrics.buildTimeMs = Date.now() - buildStartMs;
  metrics.mcpCalls = mcpCallCount;
  metrics.serverRssMB = Number((process.memoryUsage().rss / 1024 / 1024).toFixed(1));
  console.log(`[ELDORIA MCP] Built & exported in ${metrics.buildTimeMs}ms using ${metrics.mcpCalls} MCP calls!`);

  // 6. Isolated Static HTTP Server Playthrough (ZERO Studio API!)
  const staticSrv = await startStatic(exportDir);
  const expPort = staticSrv.address().port;
  const browser = await chromium.launch({
    executablePath: findBrowserExecutable(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu-sandbox', '--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });

  const saveShot = (name) => {
    const p = path.join(outDir, name);
    return p;
  };
  const copyDoc = (name) => {
    fs.copyFileSync(path.join(outDir, name), path.join(docsOutDir, name));
  };

  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error' && !m.text().toLowerCase().includes('favicon')) metrics.consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => metrics.pageErrors.push(e.message));

    await page.goto(`http://127.0.0.1:${expPort}/`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);

    // Step A: Village start (BGM + HUD + Custom Widgets)
    let snap = await page.evaluate(() => window.__POP_STANDALONE__);
    metrics.fpsSamples.push(snap.fps);
    assert.ok(snap.audioState?.lastBgmUrl?.includes('bgm_village_loop.wav'), 'Village BGM should start automatically');
    await page.screenshot({ path: saveShot('eldoria_01_village_start.png') });
    copyDoc('eldoria_01_village_start.png');
    metrics.playthroughSteps.villageStartAndBgm = 'PASS';

    // Step B: Walk to Elder NPC & press E -> Dialogue Modal
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(260);
    await page.keyboard.up('KeyD');
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(450);
    const dlgVisible = await page.getByTestId('npc-dialogue-modal').isVisible();
    assert.equal(dlgVisible, true, 'Elder NPC Dialogue Modal did not open on E');
    await page.screenshot({ path: saveShot('eldoria_02_npc_dialogue.png') });
    copyDoc('eldoria_02_npc_dialogue.png');
    metrics.playthroughSteps.npcDialogue = 'PASS';

    // Step C: Open Shop from Dialogue -> Buy -> Inventory -> Save Slot 1
    await page.locator('#dlg-shop').click();
    await page.waitForTimeout(300);
    await page.locator('[data-buy-item]').first().click();
    await page.waitForTimeout(250);
    await page.locator('[data-rpg-tab="bag"]').click();
    await page.waitForTimeout(200);
    await page.screenshot({ path: saveShot('eldoria_03_shop_inventory_save.png') });
    copyDoc('eldoria_03_shop_inventory_save.png');
    await page.locator('[data-rpg-tab="save"]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-save-slot="1"]').click();
    await page.waitForTimeout(150);
    await page.locator('#rpg-close').click();
    snap = await page.evaluate(() => window.__POP_STANDALONE__);
    assert.ok(snap.inventoryCount >= 1, 'Expected bought item in inventory');
    metrics.playthroughSteps.shopInventorySave = 'PASS';

    // Step D: Walk right to Village Goblin & Attack (J) -> Enemy Defeat + Drop
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(480);
    await page.keyboard.up('KeyD');
    for (let i = 0; i < 4; i++) {
      await page.keyboard.down('KeyJ');
      await page.waitForTimeout(180);
      await page.keyboard.up('KeyJ');
      await page.waitForTimeout(180);
    }
    snap = await page.evaluate(() => window.__POP_STANDALONE__);
    metrics.fpsSamples.push(snap.fps);
    assert.ok(snap.defeatedEnemies >= 1, `Expected Village Goblin defeated, got ${snap.defeatedEnemies}`);
    await page.screenshot({ path: saveShot('eldoria_04_combat_enemy_drop.png') });
    copyDoc('eldoria_04_combat_enemy_drop.png');
    metrics.playthroughSteps.combatAndDrop = 'PASS';

    // Step E: Enter Dungeon Portal -> Transition to Boss Sanctuary (BGM switches!)
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(1400);
    await page.keyboard.up('KeyD');
    await page.waitForTimeout(800);
    snap = await page.evaluate(() => window.__POP_STANDALONE__);
    metrics.fpsSamples.push(snap.fps);
    assert.equal(snap.activeSceneName, 'Boss_Sanctuary', `Expected transition to Boss_Sanctuary, got ${snap.activeSceneName}`);
    assert.ok(snap.audioState?.lastBgmUrl?.includes('bgm_dungeon_loop.wav'), 'Dungeon BGM should play in Boss_Sanctuary');
    assert.ok(snap.bossMaxHp > 0, 'Boss HP bar must appear in Boss_Sanctuary');
    await page.screenshot({ path: saveShot('eldoria_05_portal_boss_scene.png') });
    copyDoc('eldoria_05_portal_boss_scene.png');
    metrics.playthroughSteps.multiScenePortalAndBgmSwitch = 'PASS';

    // Step F: Fight & defeat Crystal Golem Boss -> Victory Screen!
    for (let i = 0; i < 6; i++) {
      await page.keyboard.down('KeyJ');
      await page.waitForTimeout(180);
      await page.keyboard.up('KeyJ');
      await page.waitForTimeout(180);
      snap = await page.evaluate(() => window.__POP_STANDALONE__);
      if (snap.status === 'won') break;
    }
    assert.equal(snap.status, 'won', `Expected Victory after defeating boss, got status=${snap.status}, bossHp=${snap.bossHp}`);
    await page.screenshot({ path: saveShot('eldoria_06_boss_victory.png') });
    copyDoc('eldoria_06_boss_victory.png');
    metrics.playthroughSteps.bossVictory = 'PASS';
    metrics.finalSnapshot = snap;

    await ctx.close();
  } finally {
    await browser.close();
    await new Promise((r) => staticSrv.close(r));
  }

  fs.writeFileSync(path.join(outDir, 'eldoria-e2e-report.json'), JSON.stringify(metrics, null, 2));
  assert.equal(metrics.consoleErrors.length, 0, `Console errors: ${metrics.consoleErrors.join('; ')}`);
  assert.equal(metrics.pageErrors.length, 0, `Page errors: ${metrics.pageErrors.join('; ')}`);
  console.log('[ELDORIA E2E] FULL PLAYTHROUGH PASS (0 errors)!');
} finally {
  mcpProc.kill();
}
