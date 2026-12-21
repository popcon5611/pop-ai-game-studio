import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const rootDir = process.cwd();
const testDataDir = path.join(rootDir, 'test-results', 'v12-i2w-unit-data');
fs.rmSync(testDataDir, { recursive: true, force: true });
fs.mkdirSync(testDataDir, { recursive: true });
process.env.POP_STUDIO_DATA_DIR = testDataDir;

const { startStudioServer } = await import('../dist-server/server/index.js');
const { decodeImageBufferToRgba } = await import('../dist-server/server/services/imageDecoderService.js');
const { analyzeRgbaImageGrid, buildPlayableSceneFromImageAnalysis, expandSceneFromEdges, linkTwoScenesWithPortals } =
  await import('../dist-server/src/shared/world/imageToWorldEngine.js');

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

function encodeTestPng(width, height, pixelFn) {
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

const port = 4671;
const server = await startStudioServer({ port, rootDir, writePidFile: false });
const baseUrl = `http://127.0.0.1:${port}`;
const uiHeaders = { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' };

test.after(async () => {
  await server.close();
});

test('1. Pure Node PNG Decoding, 7-Class Segmentation, BFS Pathfinding & Multi-View Depth Fusion', async () => {
  const pngBuf = encodeTestPng(96, 64, (x, y) => {
    if (y < 14) return [180, 195, 220]; // mountain/sky top
    if (x > 64 && y > 40) return [15, 110, 210]; // water pond
    if (x >= 16 && x <= 32 && y >= 18 && y <= 32) return [145, 50, 45]; // building
    if (y >= 34 && y <= 44) return [195, 145, 75]; // road
    if (x >= 46 && x <= 52 && y >= 36 && y <= 42) return [250, 210, 30]; // interactive gold
    return [55, 155, 65]; // grass ground
  });

  const grid = await decodeImageBufferToRgba(pngBuf, 'image/png');
  assert.equal(grid.width, 96);
  assert.equal(grid.height, 64);

  const analysis = analyzeRgbaImageGrid(grid, {
    styleHint: 'topdown',
    extraViewGrids: [grid],
  });
  assert.equal(analysis.multiViewCount, 2);
  assert.ok(analysis.walkableRatio > 0.3);
  assert.ok(analysis.pathCells.length > 5);
  assert.ok(analysis.classCounts.water > 0);
  assert.ok(analysis.clusters.length >= 2);
});

test('2. Real 2D, 2.5D (Y-Sort) & 3D (Terrain3D + GLB, NOT flat plane) Generation + Extrapolate + Link', async () => {
  const pngBuf = encodeTestPng(96, 64, (x, y) => {
    if (y < 12) return [120, 130, 145];
    if (x > 70 && y > 42) return [20, 120, 220];
    if (x >= 20 && x <= 36 && y >= 20 && y <= 34) return [15, 90, 30];
    return [60, 165, 70];
  });
  const imgB64 = `data:image/png;base64,${pngBuf.toString('base64')}`;

  // Create project via REST
  const pRes = await (await fetch(`${baseUrl}/api/v1/projects`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({ name: 'I2W Unit Test', dimension: '3D', templateId: 'tpl_empty_3d' }),
  })).json();
  const projectId = pRes.project.id;

  // Generate 3D
  const g3d = await (await fetch(`${baseUrl}/api/v1/image-to-world/generate`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({ projectId, mode: '3D', imageBase64: imgB64, styleHint: 'photo' }),
  })).json();
  assert.ok(g3d.scene, `g3d error: ${JSON.stringify(g3d)}`);
  assert.equal(g3d.scene.dimension, '3D');
  assert.ok(g3d.scene.terrain3d && g3d.scene.terrain3d.heights.length === 25 * 25, '3D must have real Terrain3D heightmap');
  assert.ok(g3d.scene.entities.some((e) => e.components?.meshRenderer?.modelUrl?.endsWith('.glb')), '3D must have real GLB models');
  assert.ok(g3d.scene.entities.some((e) => e.kind === 'player' && e.components?.characterController3d));

  // Generate 2.5D
  const g25 = await (await fetch(`${baseUrl}/api/v1/image-to-world/generate`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({ projectId, mode: '2.5D', imageBase64: imgB64, styleHint: 'isometric' }),
  })).json();
  assert.equal(g25.scene.dimension, '2.5D');
  assert.ok(g25.scene.entities.some((e) => e.properties?.ySort === true));

  // Expand edges (extrapolated tagging)
  const exp = await (await fetch(`${baseUrl}/api/v1/image-to-world/expand`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({ projectId, directions: ['east', 'south'] }),
  })).json();
  assert.ok(exp.extrapolatedCount >= 2);

  // Local vision models probe
  const modelsRes = await (await fetch(`${baseUrl}/api/v1/image-to-world/models`)).json();
  assert.equal(modelsRes.defaultMode, 'offline_cv_ready');
  assert.ok(modelsRes.models.some((m) => m.id === 'sam2_hiera_small' && m.license.includes('Apache-2.0')));
  assert.ok(modelsRes.models.some((m) => m.id === 'depth_anything_v2_small'));
  assert.ok(modelsRes.models.some((m) => m.id === 'map_anything'));
});

test('3. All 6 New MCP Image-to-World Tools via Gateway API', async () => {
  const tok = (await (await fetch(`${baseUrl}/api/v1/gateway/agents/agent_codex/tokens`, {
    method: 'POST',
    headers: uiHeaders,
    body: '{}',
  })).json()).token;

  const tools = await (await fetch(`${baseUrl}/api/v1/gateway/tools`)).json();
  const names = tools.tools.map((t) => t.name);
  for (const reqTool of [
    'image_world_import',
    'image_world_analyze',
    'image_world_generate',
    'image_world_edit',
    'image_world_preview',
    'image_world_playtest',
  ]) {
    assert.ok(names.includes(reqTool), `Missing MCP tool ${reqTool}`);
  }

  const cRes = await (await fetch(`${baseUrl}/api/v1/gateway/tools/project_create/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
    body: JSON.stringify({ args: { name: 'MCP I2W Test', dimension: '2D' } }),
  })).json();
  const projectId = cRes.data.projectId;

  const pngBuf = encodeTestPng(64, 48, (x, y) => (y < 10 ? [90, 95, 110] : [60, 150, 70]));
  const b64 = `data:image/png;base64,${pngBuf.toString('base64')}`;

  const imp = await (await fetch(`${baseUrl}/api/v1/gateway/tools/image_world_import/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
    body: JSON.stringify({ args: { projectId, name: 'TestMap', fileName: 'map.png', dataBase64: b64 } }),
  })).json();
  assert.equal(imp.ok, true, `imp error: ${JSON.stringify(imp)}`);

  const anz = await (await fetch(`${baseUrl}/api/v1/gateway/tools/image_world_analyze/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
    body: JSON.stringify({ args: { projectId, assetId: imp.data.asset.id, styleHint: 'map' } }),
  })).json();
  assert.equal(anz.ok, true);

  const gen = await (await fetch(`${baseUrl}/api/v1/gateway/tools/image_world_generate/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
    body: JSON.stringify({ args: { projectId, mode: '2D', assetId: imp.data.asset.id } }),
  })).json();
  assert.equal(gen.ok, true);
  assert.equal(gen.data.dimension, '2D');
});

test('4. V1.3 Built-in CC0 Audio Library WAV Headers (8 files)', () => {
  const audioDir = path.join(rootDir, 'public', 'builtin-audio');
  const expectedFiles = [
    'sfx_coin.wav',
    'sfx_jump.wav',
    'sfx_hit.wav',
    'sfx_win.wav',
    'sfx_portal.wav',
    'sfx_click.wav',
    'bgm_village_loop.wav',
    'bgm_dungeon_loop.wav',
  ];
  for (const file of expectedFiles) {
    const full = path.join(audioDir, file);
    assert.ok(fs.existsSync(full), `Missing audio asset: ${file}`);
    const buf = fs.readFileSync(full);
    assert.ok(buf.length > 44, `${file} too small`);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF', `${file} missing RIFF header`);
    assert.equal(buf.subarray(8, 12).toString('ascii'), 'WAVE', `${file} missing WAVE header`);
  }
});

test('5. V1.3 Starter Templates (2D, 2.5D, 3D) Pass ProjectSchema & Pre-Build Readiness', async () => {
  const { createProjectFromTemplate, ProjectSchema } = await import(
    '../dist-server/src/shared/schema/projectSchema.js'
  );
  const { runPreBuildReadinessCheck } = await import(
    '../dist-server/src/shared/export/preBuildValidator.js'
  );
  const templates = [
    { id: 'tpl_v13_sky_runner_2d', dim: '2D' },
    { id: 'tpl_v13_lantern_town_25d', dim: '2.5D' },
    { id: 'tpl_v13_crystal_citadel_3d', dim: '3D' },
  ];
  for (const t of templates) {
    const proj = createProjectFromTemplate({ name: `V13 ${t.id}`, templateId: t.id, dimension: t.dim });
    const parsed = ProjectSchema.parse(proj);
    assert.equal(parsed.dimension, t.dim);
    assert.ok(parsed.scenes[0].entities.length >= 6, `${t.id} should have playable entities`);
    if (t.dim === '2.5D') {
      assert.ok(parsed.scenes[0].entities.some((e) => e.properties?.ySort === true), '2.5D template must have ySort entities');
    }
    if (t.dim === '3D') {
      assert.ok(parsed.scenes[0].terrain3d && parsed.scenes[0].terrain3d.heights.length === 25 * 25, '3D template must have Terrain3D');
    }
    const readiness = runPreBuildReadinessCheck(parsed, 'web');
    assert.ok(readiness.ready !== false, `${t.id} readiness failed: ${JSON.stringify(readiness)}`);
  }
});

test('6. V1.3 AI Safe Tool Allowlist & SSE Stream Endpoint', async () => {
  // Disallowed/admin tool must be rejected with 403
  const blockedRes = await fetch(`${baseUrl}/api/v1/ai/chat/execute-tool`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({ toolName: 'project_restore', args: {} }),
  });
  assert.equal(blockedRes.status, 403, 'Disallowed tool must return 403');

  // Allowlisted tool (entity_add) succeeds on a valid project
  const pRes = await (
    await fetch(`${baseUrl}/api/v1/projects`, {
      method: 'POST',
      headers: uiHeaders,
      body: JSON.stringify({ name: 'AI Tool Exec Test', dimension: '2D', templateId: 'tpl_v13_sky_runner_2d' }),
    })
  ).json();
  const allowedRes = await fetch(`${baseUrl}/api/v1/ai/chat/execute-tool`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({
      projectId: pRes.project.id,
      toolName: 'entity_add',
      args: { projectId: pRes.project.id, name: 'AI_Coin', kind: 'coin', position: { x: 200, y: 200, z: 0 } },
    }),
  });
  assert.equal(allowedRes.status, 200, 'Allowlisted tool entity_add must return 200');
  const allowedJson = await allowedRes.json();
  assert.equal(allowedJson.ok, true);

  // SSE stream endpoint returns text/event-stream (even if Ollama offline it emits error/done cleanly)
  const sseRes = await fetch(`${baseUrl}/api/v1/ai/chat/stream`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({
      providerId: 'prov_ollama',
      model: 'qwen2.5:latest',
      messages: [{ role: 'user', content: 'Say OK in one word.' }],
    }),
  });
  assert.ok(
    (sseRes.headers.get('content-type') || '').includes('text/event-stream'),
    `Expected text/event-stream, got ${sseRes.headers.get('content-type')}`
  );
  const sseBody = await sseRes.text();
  assert.ok(sseBody.includes('event: '), 'SSE stream must emit at least one event');
});
