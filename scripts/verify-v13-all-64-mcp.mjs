import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';

const execFileAsync = promisify(execFile);
const rootDir = process.cwd();
const testDataDir = path.join(rootDir, 'test-results', 'v13-mcp64-data');
const outDir = path.join(rootDir, 'data', 'screenshots', 'v13');
fs.rmSync(testDataDir, { recursive: true, force: true });
fs.mkdirSync(testDataDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });
process.env.POP_STUDIO_DATA_DIR = testDataDir;

const { startStudioServer } = await import('../dist-server/server/index.js');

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
function makeMiniPngB64(w = 48, h = 48) {
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) {
    const off = y * (1 + w * 4);
    raw[off] = 0;
    for (let x = 0; x < w; x++) {
      const p = off + 1 + x * 4;
      if (y < 10) {
        raw[p] = 120; raw[p + 1] = 135; raw[p + 2] = 160; raw[p + 3] = 255;
      } else if (x > 30 && y > 28) {
        raw[p] = 20; raw[p + 1] = 120; raw[p + 2] = 220; raw[p + 3] = 255;
      } else {
        raw[p] = 60; raw[p + 1] = 165; raw[p + 2] = 75; raw[p + 3] = 255;
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString('base64')}`;
}

const port = 4682;
const server = await startStudioServer({ port, rootDir, writePidFile: false });
const baseUrl = `http://127.0.0.1:${port}`;
const uiHeaders = { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' };

const results = [];
const testedSet = new Set();
let failedCount = 0;

try {
  // Mint token for agent_codex + agent_neon + restore-scoped test agent (respects 60 req/min per-agent rate limit & RBAC)
  const tokRes = await (
    await fetch(`${baseUrl}/api/v1/gateway/agents/agent_codex/tokens`, {
      method: 'POST',
      headers: uiHeaders,
      body: '{}',
    })
  ).json();
  const token = tokRes.token;
  assert.ok(token, 'Failed to mint agent_codex token');

  const tokRes2 = await (
    await fetch(`${baseUrl}/api/v1/gateway/agents/agent_neon/tokens`, {
      method: 'POST',
      headers: uiHeaders,
      body: '{}',
    })
  ).json();
  const token2 = tokRes2.token || token;

  await fetch(`${baseUrl}/api/v1/gateway/agents`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({
      id: 'agent_v13_restore_test',
      name: 'V13 Restore Tester',
      kind: 'custom',
      scopes: ['read', 'backup', 'restore'],
      allowedProjects: ['*'],
    }),
  });
  const tokRestoreRes = await (
    await fetch(`${baseUrl}/api/v1/gateway/agents/agent_v13_restore_test/tokens`, {
      method: 'POST',
      headers: uiHeaders,
      body: '{}',
    })
  ).json();
  const tokenRestore = tokRestoreRes.token || token;

  // 1. Verify MCP Streamable HTTP /mcp initialize + tools/list
  const mcpInit = await (
    await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
    })
  ).json();
  assert.equal(mcpInit.result?.serverInfo?.name, 'pop-ai-game-studio-mcp');

  const mcpList = await (
    await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
    })
  ).json();
  const httpTools = mcpList.result?.tools || [];
  assert.ok(httpTools.length >= 64, `Expected >= 64 MCP HTTP tools, got ${httpTools.length}`);
  console.log(`[MCP HTTP] tools/list = ${httpTools.length}`);

  // 2. Verify MCP stdio transport tools/list = 64
  const stdioScript = path.join(rootDir, 'dist-server', 'server', 'mcp', 'mcpStdioEntry.js');
  const stdioInput =
    [
      JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
      JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
    ].join('\n') + '\n';
  const stdioOut = await new Promise((resolve, reject) => {
    const proc = execFile(
      process.execPath,
      ['--no-warnings=ExperimentalWarning', stdioScript],
      {
        env: {
          ...process.env,
          POP_STUDIO_API_URL: baseUrl,
          POP_STUDIO_AGENT_TOKEN: token,
          POP_STUDIO_DATA_DIR: testDataDir,
        },
        timeout: 15000,
      },
      (err, stdout, stderr) => {
        if (err && !stdout) return reject(new Error(`${err.message}\n${stderr}`));
        resolve(stdout);
      }
    );
    proc.stdin.write(stdioInput);
    proc.stdin.end();
  });
  const stdioLines = stdioOut
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      try { return JSON.parse(l); } catch { return null; }
    })
    .filter(Boolean);
  const stdioListResp = stdioLines.find((m) => m.id === 2);
  const stdioToolsCount = stdioListResp?.result?.tools?.length ?? 0;
  assert.ok(stdioToolsCount >= 64, `Expected >= 64 MCP stdio tools, got ${stdioToolsCount}`);
  console.log(`[MCP stdio] tools/list = ${stdioToolsCount}`);

  // Helper to invoke a tool via MCP HTTP /mcp
  async function callTool(name, args = {}, authToken = token) {
    const t0 = Date.now();
    testedSet.add(name);
    const resp = await (
      await fetch(`${baseUrl}/api/v1/gateway/tools/${name}/call`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ args }),
      })
    ).json();
    const ok = resp.ok === true;
    if (!ok) failedCount++;
    results.push({
      tool: name,
      status: ok ? 'PASS' : 'FAIL',
      durationMs: Date.now() - t0,
      error: ok ? undefined : resp.error || JSON.stringify(resp),
    });
    if (!ok) console.log(`  [FAIL] ${name}: ${resp.error || JSON.stringify(resp)}`);
    return resp;
  }

  // Create a 2D project & 3D project to exercise all categories cleanly
  await callTool('studio_status');
  await callTool('studio_version');
  await callTool('studio_capabilities');
  await callTool('project_list');

  const p2d = await callTool('project_create', {
    name: 'MCP64 Test 2D',
    dimension: '2D',
    templateId: 'tpl_v13_sky_runner_2d',
  });
  const proj2dId = p2d.data?.projectId;
  await callTool('studio_active_project');
  await callTool('project_open', { projectId: proj2dId });
  await callTool('project_summary', { projectId: proj2dId });
  await callTool('project_read_section', { projectId: proj2dId, section: 'scenes' });
  const dup = await callTool('project_duplicate', { projectId: proj2dId, newName: 'MCP64 Dup' });
  const bk = await callTool('project_backup', { projectId: proj2dId, label: 'mcp64_backup' });
  const backupId = bk.data?.backup?.id || bk.data?.backupId;
  if (backupId) {
    await callTool('project_restore', { projectId: proj2dId, backupId }, tokenRestore);
  } else {
    await callTool('project_restore', { projectId: proj2dId, backupId: 'missing' }, tokenRestore);
  }

  // Scene & Entity tools
  await callTool('scene_list', { projectId: proj2dId });
  const scCreate = await callTool('scene_create', { projectId: proj2dId, name: 'TestScene_2D', dimension: '2D' });
  const sceneId = scCreate.data?.sceneId || scCreate.data?.scene?.id;
  await callTool('scene_open', { projectId: proj2dId, sceneId });
  await callTool('scene_hierarchy', { projectId: proj2dId, sceneId });

  const entA = await callTool('entity_add', {
    projectId: proj2dId,
    sceneId,
    name: 'Crate_A',
    kind: 'prop',
    position: { x: 200, y: 200, z: 0 },
  });
  const entAId = entA.data?.entityId || entA.data?.entity?.id;
  const entB = await callTool('entity_add', {
    projectId: proj2dId,
    sceneId,
    name: 'Crate_B',
    kind: 'prop',
    position: { x: 260, y: 200, z: 0 },
  });
  const entBId = entB.data?.entityId || entB.data?.entity?.id;

  await callTool('entity_get', { projectId: proj2dId, sceneId, entityId: entAId });
  await callTool('entity_transform', {
    projectId: proj2dId,
    sceneId,
    entityId: entAId,
    position: { x: 220, y: 210, z: 0 },
  });
  const entDup = await callTool('entity_duplicate', { projectId: proj2dId, sceneId, entityId: entAId });
  await callTool('entity_update_component', {
    projectId: proj2dId,
    sceneId,
    entityId: entAId,
    components: { collider: { shape: 'box', isTrigger: false } },
  });
  await callTool('entity_set_parent_or_group', {
    projectId: proj2dId,
    sceneId,
    entityId: entBId,
    parentId: entAId,
  });
  await callTool('entity_update_material_lighting', {
    projectId: proj2dId,
    sceneId,
    entityId: entAId,
    material: { color: '#22D3EE', metalness: 0.2, roughness: 0.5 },
  });
  const dupEntId = entDup.data?.entityId || entDup.data?.entity?.id || entDup.data?.duplicatedId || entDup.data?.newEntityId || entBId;
  await callTool('entity_delete', { projectId: proj2dId, sceneId, entityId: dupEntId });

  // World tools (on a 3D project)
  const p3d = await callTool('project_create', {
    name: 'MCP64 Test 3D',
    dimension: '3D',
    templateId: 'tpl_v13_crystal_citadel_3d',
  }).catch(() => ({ ok: false }));
  const proj3dId = p3d?.data?.projectId || proj2dId;
  await callTool('world_generate', {
    projectId: proj3dId,
    biome: 'forest',
    seed: 1301,
    size: 'small',
    includeVillage: true,
  }, token2);
  await callTool('world_set_environment', {
    projectId: proj3dId,
    timeOfDay: 'sunset',
    weather: 'clear',
    weatherIntensity: 0.2,
  }, token2);
  await callTool('world_check_walkable', { projectId: proj3dId }, token2);

  // Asset tools
  await callTool('asset_search', { query: 'sfx', kind: 'audio' }, token2);
  await callTool('asset_get', { assetId: 'ast_builtin_house' }, token2);
  const miniPng = makeMiniPngB64(48, 48);
  const impAsset = await callTool('asset_import', {
    projectId: proj2dId,
    name: 'MCP64_Icon',
    kind: 'image',
    fileName: 'mcp64_icon.png',
    dataBase64: miniPng,
  }, token2);
  const impAssetId = impAsset.data?.asset?.id || impAsset.data?.assetId || 'ast_builtin_house';
  await callTool('asset_audit', { projectId: proj2dId }, token2);
  await callTool('asset_place_in_scene', {
    projectId: proj2dId,
    sceneId,
    assetId: 'ast_builtin_house',
    name: 'Placed_House_MCP64',
    position: { x: 400, y: 300, z: 0 },
  }, token2);

  // Module tools
  await callTool('module_list', { projectId: proj2dId }, token2);
  await callTool('module_install', { projectId: proj2dId, moduleKey: 'mod_crafting' }, token2);
  await callTool('module_configure', { projectId: proj2dId, moduleKey: 'mod_crafting', config: { allowQuickCraft: true } }, token2);
  await callTool('module_manage_content', {
    projectId: proj2dId,
    contentType: 'item',
    nameTh: 'ยา MCP64',
    data: { price: 15, healHp: 2 },
  }, token2);
  await callTool('module_uninstall', { projectId: proj2dId, moduleKey: 'mod_crafting' }, token2);

  // Visual Logic tools
  await callTool('logic_catalog', {}, token2);
  const rule = await callTool('logic_rule_create', {
    projectId: proj2dId,
    nameTh: 'MCP64 Rule',
    eventType: 'on_collect',
    actionType: 'add_score',
    actionValue: 5,
  }, token2);
  const ruleId = rule.data?.rule?.id || rule.data?.ruleId;
  await callTool('logic_rule_update', {
    projectId: proj2dId,
    ruleId,
    enabled: true,
    nameTh: 'MCP64 Rule Updated',
  }, token2);
  await callTool('logic_validate', { projectId: proj2dId }, token2);
  await callTool('logic_simulate', { projectId: proj2dId, eventType: 'on_collect' }, token2);

  // UI Studio tools
  const scr = await callTool('ui_screen_create', { projectId: proj2dId, nameTh: 'MCP64 HUD', kind: 'hud' }, token2);
  const screenId = scr.data?.screen?.id || scr.data?.screenId;
  const wdg = await callTool('ui_widget_add', {
    projectId: proj2dId,
    screenId,
    type: 'text',
    labelTh: 'Score Label',
    xPercent: 5,
    yPercent: 5,
  }, token2);
  const widgetId = wdg.data?.widget?.id || wdg.data?.widgetId;
  await callTool('ui_widget_update', {
    projectId: proj2dId,
    screenId,
    widgetId,
    labelTh: 'Score Updated',
  }, token2);
  await callTool('ui_mobile_audit', { projectId: proj2dId }, token2);

  // Playtest & Visual Inspection
  await callTool('playtest_run', { projectId: proj2dId, mode: 'smoke' }, token2);
  await callTool('visual_capture', {
    projectId: proj2dId,
    target: 'editor',
    viewport: '1280x720',
  }, token2);

  // Build tools
  await callTool('build_readiness_check', { projectId: proj2dId, target: 'web' }, token2);
  await callTool('build_toolchains', {}, token2);
  await callTool('build_export_web', { projectId: proj2dId }, token2);
  await callTool('build_list_artifacts', { projectId: proj2dId }, token2);

  // Lock & Task tools
  await callTool('lock_acquire', { projectId: proj2dId, scope: 'project', ttlSec: 60 }, token2);
  await callTool('lock_release', { projectId: proj2dId, scope: 'project' }, token2);
  const tasksRes = await callTool('task_list', { projectId: proj2dId }, token2);
  // Create a task via REST so task_update has a real taskId
  const tCreate = await (
    await fetch(`${baseUrl}/api/v1/gateway/tasks`, {
      method: 'POST',
      headers: uiHeaders,
      body: JSON.stringify({
        projectId: proj2dId,
        title: 'MCP64 test task',
        assignedAgentId: 'agent_neon',
        priority: 'normal',
      }),
    })
  ).json();
  const taskId = tCreate.task?.id || tCreate.id || tasksRes.data?.tasks?.[0]?.id;
  await callTool('task_update', {
    taskId,
    status: 'completed',
    resultSummary: 'Verified in MCP64 sweep',
  }, token2);

  // Safe Patch & Batch
  await callTool('ai_safe_patch', {
    projectId: proj2dId,
    apply: false,
    proposalJson: JSON.stringify({
      proposalVersion: 1,
      summaryTh: 'MCP64 preview patch',
      operations: [{ op: 'add_variable', name: 'mcp64Bonus', varType: 'number', initialValue: 5 }],
    }),
  }, token2);
  await callTool('batch_execute', {
    projectId: proj2dId,
    calls: [
      { toolName: 'studio_version', args: {} },
      { toolName: 'project_summary', args: { projectId: proj2dId } },
    ],
  }, token2);

  // Image-to-World (6 tools)
  const iwImp = await callTool('image_world_import', {
    projectId: proj2dId,
    name: 'MCP64_Map',
    fileName: 'mcp64_map.png',
    dataBase64: miniPng,
  }, token2);
  const iwAssetId = iwImp.data?.asset?.id || impAssetId;
  await callTool('image_world_analyze', {
    projectId: proj2dId,
    assetId: iwAssetId,
    styleHint: 'topdown',
  }, token2);
  const iwGen = await callTool('image_world_generate', {
    projectId: proj2dId,
    assetId: iwAssetId,
    mode: '2.5D',
    styleHint: 'isometric',
  }, token2);
  const iwSceneId = iwGen.data?.sceneId;
  await callTool('image_world_edit', {
    projectId: proj2dId,
    action: 'expand_edges',
    directions: ['east'],
  }, token2);
  await callTool('image_world_preview', {
    projectId: proj2dId,
    sceneId: iwSceneId,
  }, token2);
  await callTool('image_world_playtest', {
    projectId: proj2dId,
    sceneId: iwSceneId,
  }, token2);

  // Deduplicate summary by tool name (keeping last status)
  const byTool = new Map();
  for (const r of results) byTool.set(r.tool, r);
  const allHttpNames = httpTools.map((t) => t.name);
  const untested = allHttpNames.filter((n) => !byTool.has(n));
  const passCount = Array.from(byTool.values()).filter((r) => r.status === 'PASS').length;
  const failTools = Array.from(byTool.values()).filter((r) => r.status !== 'PASS');

  const report = {
    timestamp: new Date().toISOString(),
    studioVersion: '1.3.0',
    httpToolCount: httpTools.length,
    stdioToolCount: stdioToolsCount,
    uniqueTestedCount: byTool.size,
    passCount,
    failCount: failTools.length,
    untested,
    failTools,
    results: Array.from(byTool.values()),
    duplicateProjectCreated: Boolean(dup.data?.projectId),
  };

  const reportPath = path.join(outDir, 'mcp-64-report.json');
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');
  console.log(`\n[MCP64 SUMMARY] LEGACY_PASS=${passCount}/64 (total tools=${allHttpNames.length}), FAIL=${failTools.length}, EXTRA_NEW_TOOLS=${untested.length}`);
  console.log(`Report saved to ${reportPath}`);

  if (passCount < 64) {
    console.error(`Expected at least 64 legacy MCP tools to PASS, got ${passCount}`);
    process.exitCode = 1;
  }
  if (failTools.length > 0) {
    console.error('Failed tools:', failTools);
    process.exitCode = 1;
  }
} finally {
  await server.close();
}
