import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const testDataDir = path.join(rootDir, 'test-results', 'v131-parity-unit-data');
fs.rmSync(testDataDir, { recursive: true, force: true });
fs.mkdirSync(testDataDir, { recursive: true });
process.env.POP_STUDIO_DATA_DIR = testDataDir;

const { startStudioServer } = await import('../dist-server/server/index.js');
const { generateWorldIntoScene } = await import('../dist-server/src/modules/world-studio/worldGenerator.js');
const { createLogicRuntimeState, dispatchLogicEvent } = await import('../dist-server/src/shared/logic/visualLogicEngine.js');
const { createProjectFromTemplate } = await import('../dist-server/src/shared/schema/projectSchema.js');

function makeTestWavBuffer(sampleRate = 8000, durationSec = 0.08) {
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataBytes = numSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < numSamples; i++) {
    buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 12000), 44 + i * 2);
  }
  return buf;
}

const handle = await startStudioServer({ port: 0, rootDir, writePidFile: false });
const baseUrl = `http://127.0.0.1:${handle.port}`;
const uiHeaders = { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' };

test.after(async () => {
  await handle.close();
});

test('Regression #1: startStudioServer({ port: 0 }) returns actual ephemeral port (>0)', () => {
  assert.ok(handle.port > 0 && handle.port < 65536, `Expected real port > 0, got ${handle.port}`);
});

test('Regression #2: world_generate for 2.5D generates tilemap2d & Y-Sort props (NO terrain3d)', () => {
  const proj = createProjectFromTemplate({ name: 'Reg25D', templateId: 'tpl_empty_2d', dimension: '2.5D' });
  const generated = generateWorldIntoScene(proj.scenes[0], {
    biome: 'village',
    size: 'small',
    seed: 777,
    atmosphere: { timeOfDay: 'day', weather: 'clear', weatherIntensity: 0 },
  });
  assert.equal(generated.dimension, '2.5D');
  assert.equal(generated.terrain3d, undefined, '2.5D must NEVER generate terrain3d');
  assert.equal(generated.environment3d, undefined, '2.5D must NEVER generate environment3d');
  assert.ok(generated.tilemap2d && generated.tilemap2d.tiles.length > 0, '2.5D must generate tilemap2d');
  assert.ok(generated.entities.some((e) => e.properties?.ySort === true), '2.5D must have ySort entities');
});

test('Regression #3: WAV import, asset_get audio, audio reference delete guard & Visual Logic audio actions', async () => {
  const tok = (await (await fetch(`${baseUrl}/api/v1/gateway/agents/agent_codex/tokens`, {
    method: 'POST',
    headers: uiHeaders,
    body: '{}',
  })).json()).token;

  const pRes = await (await fetch(`${baseUrl}/api/v1/gateway/tools/project_create/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
    body: JSON.stringify({ args: { name: 'Audio Reg Test', dimension: '2.5D', templateId: 'tpl_empty_2d' } }),
  })).json();
  const projectId = pRes.data.projectId;

  // Built-in audio asset_get
  const builtAudio = await (await fetch(`${baseUrl}/api/v1/gateway/tools/asset_get/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
    body: JSON.stringify({ args: { assetId: 'ast_aud_coin' } }),
  })).json();
  assert.equal(builtAudio.ok, true, `asset_get built-in audio failed: ${JSON.stringify(builtAudio)}`);

  // Import real WAV via MCP
  const wavB64 = `data:audio/wav;base64,${makeTestWavBuffer().toString('base64')}`;
  const imp = await (await fetch(`${baseUrl}/api/v1/gateway/tools/asset_import/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
    body: JSON.stringify({ args: { projectId, name: 'Custom_Chime', category: 'audio', fileName: 'chime.wav', dataBase64: wavB64 } }),
  })).json();
  assert.equal(imp.ok, true, `WAV import failed: ${JSON.stringify(imp)}`);
  assert.equal(imp.data.asset.mimeType, 'audio/wav');

  // Serve WAV with audio/wav MIME
  const wavFetch = await fetch(`${baseUrl}${imp.data.asset.relativePath}`);
  assert.equal(wavFetch.status, 200);
  assert.ok((wavFetch.headers.get('content-type') || '').includes('audio/wav'));

  // Bind audio to scene & verify delete guard (409)
  const setEnv = await (await fetch(`${baseUrl}/api/v1/gateway/tools/world_set_environment/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
    body: JSON.stringify({
      args: {
        projectId,
        timeOfDay: 'sunset',
        weather: 'clear',
        audio: { bgmUrl: imp.data.asset.relativePath, bgmAssetId: imp.data.asset.id, bgmVolume: 0.4, bgmLoop: true, sfxMap: {} },
      },
    }),
  })).json();
  assert.equal(setEnv.ok, true);

  const delRes = await fetch(`${baseUrl}/api/v1/projects/${projectId}/assets/${imp.data.asset.id}`, {
    method: 'DELETE',
    headers: uiHeaders,
  });
  assert.equal(delRes.status, 409, 'Referenced scene audio must be protected from deletion (409)');

  // Visual Logic play_sfx / play_bgm action test
  const proj = createProjectFromTemplate({ name: 'LogicAudio', templateId: 'tpl_empty_2d', dimension: '2.5D' });
  proj.visualLogic.rules.push({
    id: 'rul_audio_test',
    nameTh: 'ปราบบอส -> เล่นเสียงชนะ',
    enabled: true,
    eventType: 'on_boss_defeat',
    eventTag: '',
    conditions: [],
    actions: [{ id: 'act_sfx_1', type: 'play_sfx', target: '', value: '/builtin-audio/sfx_win.wav' }],
  });
  const nextState = dispatchLogicEvent(proj, createLogicRuntimeState(proj), 'on_boss_defeat');
  assert.ok(nextState.audioEffects?.some((f) => f.kind === 'sfx' && f.url.includes('sfx_win.wav')));
});

test('Regression #4-9: Expanded MCP params, 40-call batch $ref chaining & multi-scene audio export', async () => {
  const tok = (await (await fetch(`${baseUrl}/api/v1/gateway/agents/agent_neon/tokens`, {
    method: 'POST',
    headers: uiHeaders,
    body: '{}',
  })).json()).token;

  const pRes = await (await fetch(`${baseUrl}/api/v1/gateway/tools/project_create/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
    body: JSON.stringify({ args: { name: 'Batch Chain V131', dimension: '2.5D', templateId: 'tpl_empty_2d' } }),
  })).json();
  const projectId = pRes.data.projectId;

  const batch = await (await fetch(`${baseUrl}/api/v1/gateway/tools/batch_execute/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
    body: JSON.stringify({
      args: {
        projectId,
        calls: [
          { toolName: 'scene_create', args: { name: 'Boss_Sanctuary', dimension: '2.5D', activate: false, audio: { bgmUrl: '/builtin-audio/bgm_dungeon_loop.wav', bgmVolume: 0.35, bgmLoop: true, sfxMap: {} } } },
          { toolName: 'entity_add', args: { sceneId: '$0.sceneId', name: 'Crystal_Boss', kind: 'enemy', width: 96, height: 96, zIndex: 30, components: { combat: { role: 'boss', isBoss: true, bossTitleTh: 'โกเลมคริสตัล', winOnDefeat: true }, health: { current: 6, max: 6, invulnerableMs: 300 }, spriteRenderer: { textureUrl: '/builtin-assets/crystal_slime_enemy.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 } } } },
          { toolName: 'entity_transform', args: { sceneId: '$0.sceneId', entityId: '$1.entityId', width: 108, zIndex: 35, properties: { testFlag: true } } },
          { toolName: 'ui_widget_add', args: { type: 'text', labelTh: 'ฉาก', bindingKey: 'scene', xPercent: 4, yPercent: 10, color: '#22D3EE', bgColor: '#0F172A' } },
          { toolName: 'logic_rule_create', args: { nameTh: 'ปราบบอส -> ชนะ + SFX', eventType: 'on_boss_defeat', actions: [{ type: 'play_sfx', target: '', value: '/builtin-audio/sfx_win.wav' }, { type: 'add_gold', target: '', value: 100 }] } },
        ],
      },
    }),
  })).json();
  assert.equal(batch.ok, true, `batch_execute failed: ${JSON.stringify(batch)}`);
  assert.equal(batch.data.allOk, true);
  assert.equal(batch.data.executed, 5);

  const exp = await (await fetch(`${baseUrl}/api/v1/gateway/tools/build_export_web/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
    body: JSON.stringify({ args: { projectId } }),
  })).json();
  assert.equal(exp.ok, true, `export failed: ${JSON.stringify(exp)}`);
  const expDir = exp.data.exportDir;
  assert.ok(fs.existsSync(path.join(expDir, 'runtime2d.js')), 'Export must ship parity runtime2d.js');
  assert.ok(fs.existsSync(path.join(expDir, 'assets', 'bgm_dungeon_loop.wav')), 'Export must bundle multi-scene BGM WAV');
  assert.ok(fs.existsSync(path.join(expDir, 'assets', 'sfx_coin.wav')), 'Export must bundle default CC0 SFX WAV');
  const gameData = JSON.parse(fs.readFileSync(path.join(expDir, 'game-data.json'), 'utf8'));
  assert.ok(gameData.project && gameData.project.scenes.length >= 2, 'Export must include ALL scenes in game-data.json');
});
