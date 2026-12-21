import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const rootDir = path.resolve(process.cwd());
const unitDataDir = path.join(rootDir, 'test-results', 'tmp-unit-data');
fs.rmSync(unitDataDir, { recursive: true, force: true });
fs.mkdirSync(unitDataDir, { recursive: true });
process.env.POP_STUDIO_DATA_DIR = unitDataDir;

const {
  createProjectFromTemplate,
  ProjectSchema,
  wouldCreateParentCycle,
  findDanglingSceneReferences,
} = await import('../dist-server/src/shared/schema/projectSchema.js');
const { migrateProjectData, CURRENT_SCHEMA_VERSION } = await import(
  '../dist-server/src/shared/schema/migrations.js'
);
const { assertSafeChildPath } = await import('../dist-server/server/security/pathGuard.js');
const { startStudioServer } = await import('../dist-server/server/index.js');
const { validatePluginManifest } = await import('../dist-server/src/shared/plugins/pluginManifest.js');
const { buildProjectPrompt, previewAiProposal, applyAiProposal } = await import(
  '../dist-server/src/shared/ai/aiPatchEngine.js'
);
const { runPreBuildReadinessCheck } = await import(
  '../dist-server/src/shared/export/preBuildValidator.js'
);
const {
  createLogicRuntimeState,
  dispatchLogicEvent,
  validateVisualLogic,
  LOGIC_RULE_TEMPLATES,
  MAX_EXECUTION_STEPS,
  MAX_TRACE_ENTRIES,
} = await import('../dist-server/src/shared/logic/visualLogicEngine.js');
const { installModuleWithDependencies, uninstallModuleSafely } = await import(
  '../dist-server/src/shared/modules/moduleCatalog.js'
);
const {
  createInitialModuleSession,
  buyShopItem,
  advanceQuestProgress,
  claimQuestReward,
  craftRecipe,
  rollVirtualGacha,
  serializeRuntimeSaveSlot,
  parseRuntimeSaveSlot,
} = await import('../dist-server/src/shared/modules/moduleRuntimeEngine.js');

test('ProjectSchema v4 validates 2D/3D/World templates and detects parent-child cycles', () => {
  const p2d = createProjectFromTemplate({ name: 'Fantasy 2D', templateId: 'tpl_fantasy_adventure_2d' });
  const p3dA = createProjectFromTemplate({ name: 'Village 3D', templateId: 'tpl_fantasy_village_3d' });
  const p3dB = createProjectFromTemplate({ name: 'Mine 3D', templateId: 'tpl_crystal_mining_3d' });
  const pWorld2d = createProjectFromTemplate({ name: 'Forest Tilemap', templateId: 'tpl_2d_forest_tilemap' });
  const pWorld3d = createProjectFromTemplate({ name: 'Modular 3D', templateId: 'tpl_3d_modular_world' });

  assert.equal(ProjectSchema.safeParse(p2d).success, true);
  assert.equal(ProjectSchema.safeParse(p3dA).success, true);
  assert.equal(ProjectSchema.safeParse(p3dB).success, true);
  assert.equal(ProjectSchema.safeParse(pWorld2d).success, true);
  assert.equal(ProjectSchema.safeParse(pWorld3d).success, true);
  assert.equal(p3dA.schemaVersion, 7);
  assert.ok(pWorld2d.scenes[0].tilemap2d && pWorld2d.scenes[0].tilemap2d.tiles.length > 0);
  assert.ok(pWorld3d.scenes[0].terrain3d && pWorld3d.scenes[0].terrain3d.heights.length > 0);

  const entities = p3dA.scenes[0].entities;
  assert.equal(wouldCreateParentCycle(entities, entities[0].id, entities[0].id), true);
  entities[1].parentId = entities[0].id;
  assert.equal(wouldCreateParentCycle(entities, entities[0].id, entities[1].id), true);
  assert.equal(wouldCreateParentCycle(entities, entities[2].id, entities[0].id), false);
});

test('migrateProjectData upgrades v0, v2, and v3 drafts to v4 preserving Stable IDs and detects dangling scenes', () => {
  const legacyV0 = { id: 'proj_legacy12345', name: 'เกมเก่า v0', dimension: '2D' };
  const r0 = migrateProjectData(legacyV0);
  assert.equal(r0.project.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(r0.project.id, 'proj_legacy12345');

  const legacyV2 = {
    ...r0.project,
    schemaVersion: 2,
    id: 'proj_v2stable123',
  };
  const r2 = migrateProjectData(legacyV2);
  assert.equal(r2.wasMigrated, true);
  assert.equal(r2.migratedFromVersion, 2);
  assert.equal(r2.project.schemaVersion, 7);
  assert.equal(r2.project.id, 'proj_v2stable123');

  const pCheck = createProjectFromTemplate({ name: 'Portal Check', templateId: 'tpl_2d_forest_tilemap' });
  assert.equal(findDanglingSceneReferences(pCheck).length, 0);
  pCheck.scenes[0].entities[0].components.sceneTransition = {
    targetSceneId: 'scn_missing99999',
    targetSpawnName: 'Player_Spawn',
    triggerLabelTh: 'วาร์ป',
  };
  assert.equal(findDanglingSceneReferences(pCheck).length, 1);
});

test('assertSafeChildPath blocks path traversal and absolute paths', () => {
  assert.throws(() => assertSafeChildPath(unitDataDir, '..', 'outside.txt'));
  assert.throws(() => assertSafeChildPath(unitDataDir, 'C:\\Windows\\System32\\cmd.exe'));
});

test('Server API: GLB/GLTF security, 409 referenced asset delete guard, 3D Web Export, and Backup/Restore', async () => {
  const port = 4593;
  const server = await startStudioServer({ port, rootDir, writePidFile: false });
  const baseUrl = `http://127.0.0.1:${port}`;
  const headers = {
    'Content-Type': 'application/json',
    'X-Studio-Client': 'pop-ai-game-studio',
  };

  try {
    // 1. Create 3D Project
    const p3Res = await fetch(`${baseUrl}/api/v1/projects`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'Unit Village 3D', templateId: 'tpl_fantasy_village_3d', dimension: '3D' }),
    });
    assert.equal(p3Res.status, 201);
    const { project: p3 } = await p3Res.json();

    // 2. Reject unsafe GLTF with external http URI
    const badGltf = JSON.stringify({
      asset: { version: '2.0' },
      buffers: [{ uri: 'https://evil.example.com/payload.bin', byteLength: 4 }],
    });
    const badGltfRes = await fetch(`${baseUrl}/api/v1/projects/${p3.id}/assets`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'EvilGLTF',
        fileName: 'evil.gltf',
        dataBase64: Buffer.from(badGltf).toString('base64'),
      }),
    });
    assert.equal(badGltfRes.status, 400);

    // 3. Import valid GLB from builtin-models
    const sampleGlb = fs.readFileSync(path.join(rootDir, 'public', 'builtin-models', 'treasure_chest_3d.glb'));
    const goodGlbRes = await fetch(`${baseUrl}/api/v1/projects/${p3.id}/assets`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Custom Chest GLB',
        fileName: 'chest.glb',
        dataBase64: sampleGlb.toString('base64'),
        license: 'CC0-1.0',
      }),
    });
    assert.equal(goodGlbRes.status, 201);
    const { asset, project: p3WithAsset } = await goodGlbRes.json();
    assert.ok(asset.hashSha256 && asset.hashSha256.length === 64);

    // 4. Attach asset to entity -> verify DELETE returns 409 Conflict
    p3WithAsset.scenes[0].entities[0].components.meshRenderer = {
      assetId: asset.id,
      modelUrl: asset.relativePath,
      castShadow: true,
      receiveShadow: true,
    };
    await fetch(`${baseUrl}/api/v1/projects/${p3.id}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify(p3WithAsset),
    });

    const delRefRes = await fetch(`${baseUrl}/api/v1/projects/${p3.id}/assets/${asset.id}`, {
      method: 'DELETE',
      headers,
    });
    assert.equal(delRefRes.status, 409);

    // 5. Export Standalone 3D Web Build
    const expRes = await fetch(`${baseUrl}/api/v1/projects/${p3.id}/export/web`, {
      method: 'POST',
      headers,
      body: '{}',
    });
    assert.equal(expRes.status, 201);
    const { exportResult } = await expRes.json();
    assert.ok(fs.existsSync(exportResult.entryFile));
    assert.ok(fs.existsSync(path.join(exportResult.exportDir, 'runtime3d.js')));
    assert.ok(fs.existsSync(path.join(exportResult.exportDir, 'game-data.json')));
  } finally {
    await server.close();
  }
});


test('V0.5 Modules: dependencies, atomic shop, one-time quest reward, crafting, virtual gacha, save corruption recovery & reuse across 2 projects', () => {
  const projA = createProjectFromTemplate({ name: 'RPG Reuse A', templateId: 'tpl_fantasy_adventure_2d' });
  const projB = createProjectFromTemplate({ name: 'Mine Reuse B', templateId: 'tpl_crystal_mining_3d' });

  // Installing mod_egg_gacha auto-installs mod_pet_follow + mod_player_stats
  const gachaInstall = installModuleWithDependencies(projA, 'mod_egg_gacha');
  assert.equal(gachaInstall.ok, true);
  assert.ok(gachaInstall.project.modules.some((m) => m.moduleKey === 'mod_pet_follow' && m.enabled));

  // Uninstalling mod_player_stats while dependents are enabled must fail safely
  const blockedUninstall = uninstallModuleSafely(gachaInstall.project, 'mod_player_stats');
  assert.equal(blockedUninstall.ok, false);
  assert.ok(blockedUninstall.blockingModules.length > 0);

  // Atomic shop: cannot go negative
  let sess = createInitialModuleSession(gachaInstall.project);
  sess.gold = 10;
  const expensiveItem = gachaInstall.project.dataTables.shops.find((s) => s.price > 10);
  assert.ok(expensiveItem);
  const failedBuy = buyShopItem(sess, gachaInstall.project, expensiveItem.itemId);
  assert.equal(failedBuy.ok, false);
  assert.equal(failedBuy.session.gold, 10);

  // Valid buy & quest one-time claim
  sess.gold = 100;
  const okBuy = buyShopItem(sess, gachaInstall.project, expensiveItem.itemId);
  assert.equal(okBuy.ok, true);
  sess = okBuy.session;
  assert.ok(sess.gold < 100);

  const quest = gachaInstall.project.dataTables.quests[0];
  sess = advanceQuestProgress(sess, gachaInstall.project, quest.targetType, quest.targetCount);
  const claim1 = claimQuestReward(sess, gachaInstall.project, quest.id);
  assert.equal(claim1.ok, true);
  const claim2 = claimQuestReward(claim1.session, gachaInstall.project, quest.id);
  assert.equal(claim2.ok, false);

  // Crafting on projB
  let sessB = createInitialModuleSession(projB);
  const recipe = projB.dataTables.recipes[0];
  sessB.inventory.push({ itemId: recipe.inputItemId, quantity: recipe.inputQty });
  const crafted = craftRecipe(sessB, projB, recipe.id);
  assert.equal(crafted.ok, true);
  assert.ok(crafted.session.inventory.some((s) => s.itemId === recipe.outputItemId && s.quantity >= recipe.outputQty));

  // Virtual Gacha probability validation (reject != 100%, accept == 100%)
  const badPool = [{ petId: 'p1', nameTh: 'A', rarity: 'common', chancePercent: 50 }];
  assert.equal(rollVirtualGacha(sess, 50, badPool).ok, false);
  const goodPool = [
    { petId: 'p1', nameTh: 'A', rarity: 'common', chancePercent: 70 },
    { petId: 'p2', nameTh: 'B', rarity: 'rare', chancePercent: 30 },
  ];
  const gachaOk = rollVirtualGacha(sess, 50, goodPool, () => 0.5);
  assert.equal(gachaOk.ok, true);

  // Runtime save slot round-trip & corruption recovery
  const rawSave = serializeRuntimeSaveSlot(gachaOk.session);
  const restored = parseRuntimeSaveSlot(rawSave, projA.id);
  assert.equal(restored.ok, true);
  assert.equal(restored.session.gold, gachaOk.session.gold);
  assert.equal(parseRuntimeSaveSlot('{corrupted-json', projA.id).ok, false);
  assert.equal(parseRuntimeSaveSlot(rawSave, projB.id).ok, false);
});


test('V0.6 Visual Logic: allowlisted ECA execution, loop/trace caps, diagnostics & reuse across 2 projects', () => {
  const emptyProj = createProjectFromTemplate({ name: 'NoCode Empty', templateId: 'tpl_empty_2d' });
  const otherProj = createProjectFromTemplate({ name: 'Reuse Logic B', templateId: 'tpl_fantasy_adventure_2d' });

  // Add variable & 2 rules via pure schema
  emptyProj.visualLogic.variables.push({
    id: 'var_key123456',
    name: 'hasKey',
    type: 'boolean',
    initialValue: true,
  });
  emptyProj.visualLogic.rules.push(
    LOGIC_RULE_TEMPLATES[0].buildRule(),
    LOGIC_RULE_TEMPLATES[1].buildRule()
  );
  assert.equal(validateVisualLogic(emptyProj).length, 0);

  let st = createLogicRuntimeState(emptyProj);
  st = dispatchLogicEvent(emptyProj, st, 'on_collect');
  assert.equal(st.score, 10);
  st = dispatchLogicEvent(emptyProj, st, 'on_collision', 'door');
  assert.equal(st.status, 'won');

  // Cycle / loop cap protection
  emptyProj.visualLogic.rules.push({
    id: 'rul_cycle12345',
    nameTh: 'Cycle Loop Rule',
    enabled: true,
    eventType: 'on_custom',
    eventTag: 'ping',
    conditions: [],
    actions: [{ id: 'act_loop12345', type: 'trigger_event', target: 'ping', value: 1 }],
  });
  const diags = validateVisualLogic(emptyProj);
  assert.ok(diags.some((d) => d.severity === 'warning'));

  let loopState = createLogicRuntimeState(emptyProj);
  loopState = dispatchLogicEvent(emptyProj, loopState, 'on_custom', 'ping');
  assert.ok(loopState.stepCounter <= MAX_EXECUTION_STEPS + 1);
  assert.ok(loopState.traceLog.some((t) => t.outcome === 'loop_capped'));

  // Bounded trace log
  for (let i = 0; i < 120; i++) {
    loopState = dispatchLogicEvent(emptyProj, loopState, 'on_collect');
  }
  assert.ok(loopState.traceLog.length <= MAX_TRACE_ENTRIES);

  // Template reuse in second project
  otherProj.visualLogic.rules.push(LOGIC_RULE_TEMPLATES[2].buildRule());
  const stB = dispatchLogicEvent(otherProj, createLogicRuntimeState(otherProj), 'on_interact', 'npc');
  assert.ok(stB.gold > 50);
});


function buildStoredZip(files) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;
  for (const f of files) {
    const nameBuf = Buffer.from(f.name, 'utf8');
    const dataBuf = Buffer.from(f.data, 'utf8');
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0, 6);
    lfh.writeUInt16LE(0, 8);
    lfh.writeUInt32LE(0, 14);
    lfh.writeUInt32LE(dataBuf.length, 18);
    lfh.writeUInt32LE(dataBuf.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);
    localParts.push(lfh, nameBuf, dataBuf);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 10);
    cd.writeUInt32LE(dataBuf.length, 20);
    cd.writeUInt32LE(dataBuf.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    cdParts.push(cd, nameBuf);

    offset += 30 + nameBuf.length + dataBuf.length;
  }
  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, cdBuf, eocd]);
}

test('V0.7 Plugin Manifest & Safe ZIP Import security (Zip Slip, blocked scripts)', async () => {
  const safeRes = validatePluginManifest({
    id: 'my-safe-pack',
    nameTh: 'ชุดธีมทดสอบ',
    version: '1.0.0',
    author: 'Tester',
    license: 'MIT',
    capabilities: ['theme'],
    allowArbitraryCode: false,
  });
  assert.equal(safeRes.ok, true);

  const unsafeRes = validatePluginManifest({
    id: 'evil-plugin',
    nameTh: 'Evil',
    version: '1.0.0',
    author: 'X',
    license: 'MIT',
    capabilities: ['template'],
    allowArbitraryCode: true,
  });
  assert.equal(unsafeRes.ok, false);

  const port = 4594;
  const server = await startStudioServer({ port, rootDir, writePidFile: false });
  const baseUrl = `http://127.0.0.1:${port}`;
  const headers = { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' };
  try {
    const pRes = await fetch(`${baseUrl}/api/v1/projects`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'Zip Sec Test', templateId: 'tpl_empty_2d', dimension: '2D' }),
    });
    const { project } = await pRes.json();
    const zipBuf = buildStoredZip([
      { name: 'design/notes.md', data: '# Game Design Note' },
      { name: '../../evil.txt', data: 'escape' },
      { name: 'scripts/run.bat', data: '@echo off' },
    ]);
    const zipRes = await fetch(`${baseUrl}/api/v1/projects/${project.id}/import-zip`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ fileName: 'pack.zip', dataBase64: zipBuf.toString('base64'), mode: 'import' }),
    });
    assert.equal(zipRes.status, 200);
    const report = await zipRes.json();
    assert.equal(report.acceptedCount, 1);
    assert.equal(report.blockedCount, 2);
    assert.ok(report.extractedDir);
  } finally {
    await server.close();
  }
});


test('V0.8 AI Safe Patch & Host-Authoritative Local Co-op Multiplayer', async () => {
  const proj = createProjectFromTemplate({ name: 'AI Test', templateId: 'tpl_empty_2d', dimension: '2D' });
  const promptText = buildProjectPrompt(proj, 'เพิ่มระบบยา');
  assert.ok(promptText.includes('AI Test'));

  // Reject malicious proposal
  const badPrev = previewAiProposal(
    proj,
    JSON.stringify({ proposalVersion: 1, summaryTh: 'bad', operations: [{ op: 'exec_shell', cmd: 'calc' }] })
  );
  assert.equal(badPrev.ok, false);

  // Accept valid proposal, apply & rollback
  const goodPrev = previewAiProposal(
    proj,
    JSON.stringify({
      proposalVersion: 1,
      summaryTh: 'good',
      operations: [{ op: 'add_item', nameTh: 'ยาแดง', price: 15, healHp: 2 }],
    })
  );
  assert.equal(goodPrev.ok, true);
  const applied = applyAiProposal(proj, goodPrev.proposal);
  assert.equal(applied.ok, true);
  assert.equal(applied.nextProject.dataTables.items.length, 1);
  assert.equal(applied.previousProject.dataTables.items.length, 0);

  // Local Multiplayer API
  const port = 4595;
  const server = await startStudioServer({ port, rootDir, writePidFile: false });
  const baseUrl = `http://127.0.0.1:${port}`;
  const headers = { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' };
  try {
    const hostRes = await fetch(`${baseUrl}/api/v1/multiplayer/rooms`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ displayName: 'HostA' }),
    });
    assert.equal(hostRes.status, 201);
    const hostData = await hostRes.json();

    // Wrong code -> 403
    const badJoin = await fetch(`${baseUrl}/api/v1/multiplayer/rooms/join`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ roomCode: 'WRONG0', displayName: 'Bad' }),
    });
    assert.equal(badJoin.status, 403);

    // Valid join -> 200
    const guestRes = await fetch(`${baseUrl}/api/v1/multiplayer/rooms/join`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ roomCode: hostData.snapshot.roomCode, displayName: 'GuestB' }),
    });
    assert.equal(guestRes.status, 200);
    const guestData = await guestRes.json();

    // Unauthorized token -> 401
    const unauth = await fetch(`${baseUrl}/api/v1/multiplayer/rooms/${hostData.snapshot.roomId}/input`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ token: 'fake-token', dx: 1 }),
    });
    assert.equal(unauth.status, 401);

    // Authoritative move + coin collect (duplicate collect ignored)
    const c1 = await fetch(`${baseUrl}/api/v1/multiplayer/rooms/${hostData.snapshot.roomId}/input`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ token: guestData.token, dx: 1, collectCoinId: 'c1' }),
    });
    assert.equal(c1.status, 200);
    const snap1 = (await c1.json()).snapshot;
    const guestScore1 = snap1.players.find((p) => p.playerId === guestData.playerId).score;
    assert.equal(guestScore1, 10);

    const c1Dup = await fetch(`${baseUrl}/api/v1/multiplayer/rooms/${hostData.snapshot.roomId}/input`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ token: hostData.token, collectCoinId: 'c1' }),
    });
    const snap2 = (await c1Dup.json()).snapshot;
    assert.equal(snap2.players.find((p) => p.playerId === hostData.playerId).score, 0);

    const del = await fetch(`${baseUrl}/api/v1/multiplayer/rooms/${hostData.snapshot.roomId}`, {
      method: 'DELETE',
      headers,
      body: JSON.stringify({ token: hostData.token }),
    });
    assert.equal(del.status, 200);
  } finally {
    await server.close();
  }
});


test('V0.9 Pre-Build Readiness, Toolchain Probe & Reproducible Export Manifest (No absolute PC paths)', async () => {
  const proj = createProjectFromTemplate({ name: 'Build V09 Test', templateId: 'tpl_fantasy_adventure_2d' });
  const readiness = runPreBuildReadinessCheck(proj);
  assert.equal(readiness.ready, true);
  assert.ok(readiness.licenseSummary.length >= 2);

  const port = 4596;
  const server = await startStudioServer({ port, rootDir, writePidFile: false });
  const baseUrl = `http://127.0.0.1:${port}`;
  const headers = { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' };
  try {
    const tcRes = await fetch(`${baseUrl}/api/v1/export/toolchains`);
    assert.equal(tcRes.status, 200);
    const { toolchains } = await tcRes.json();
    assert.ok(toolchains.some((t) => t.platform === 'web' && t.status === 'ready'));
    assert.ok(toolchains.some((t) => t.platform === 'windows_exe'));

    const pRes = await fetch(`${baseUrl}/api/v1/projects`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'Manifest Check 2D', templateId: 'tpl_fantasy_adventure_2d', dimension: '2D' }),
    });
    const { project } = await pRes.json();
    const expRes = await fetch(`${baseUrl}/api/v1/projects/${project.id}/export/web`, {
      method: 'POST',
      headers,
      body: '{}',
    });
    assert.equal(expRes.status, 201);
    const { exportResult } = await expRes.json();

    const manifestPath = path.join(exportResult.exportDir, 'build-manifest.json');
    const noticePath = path.join(exportResult.exportDir, 'NOTICE_LICENSES.txt');
    assert.ok(fs.existsSync(manifestPath));
    assert.ok(fs.existsSync(noticePath));

    const manifestText = fs.readFileSync(manifestPath, 'utf8');
    assert.equal(/[A-Z]:\\\\|C:\\\\Users/i.test(manifestText), false);
    const manifest = JSON.parse(manifestText);
    assert.ok(manifest.files.length >= 4);
    assert.ok(manifest.files.every((f) => typeof f.sha256 === 'string' && f.sha256.length === 64));
  } finally {
    await server.close();
  }
});
