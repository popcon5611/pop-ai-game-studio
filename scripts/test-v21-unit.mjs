import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const rootDir = process.cwd();
const testDataDir = path.join(rootDir, 'test-results', 'v21-unit-data');
fs.rmSync(testDataDir, { recursive: true, force: true });
fs.mkdirSync(testDataDir, { recursive: true });
process.env.POP_STUDIO_DATA_DIR = testDataDir;

const { getStudioVersion } = await import('../dist-server/server/services/appVersion.js');
const { inspectGlbFile } = await import('../dist-server/server/services/glbInspector.js');
const { runVisualQualityAudit } = await import('../dist-server/src/shared/audit/visualQualityAudit.js');
const { generateWorldIntoScene } = await import('../dist-server/src/modules/world-studio/worldGenerator.js');
const { StudioDatabase, resolveStudioPaths } = await import('../dist-server/server/db/sqliteDb.js');
const { BackupService } = await import('../dist-server/server/services/backupService.js');
const { ProjectService } = await import('../dist-server/server/services/projectService.js');

test('BUG-001: getStudioVersion matches package.json', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  assert.equal(getStudioVersion(rootDir), pkg.version);
});

test('BUG-005: built-in hero_adventurer_3d.glb has real 17-bone skin and 7 animations', () => {
  const heroPath = path.join(rootDir, 'public', 'builtin-models', 'hero_adventurer_3d.glb');
  const meta = inspectGlbFile(heroPath);
  assert.equal(meta.valid, true);
  assert.equal(meta.skinCount, 1);
  assert.equal(meta.jointCount, 17);
  for (const clip of ['Idle', 'Walk', 'Run', 'Jump', 'Attack', 'Hit', 'Death']) {
    assert.ok(meta.animationNames.includes(clip), `Missing clip ${clip} in ${meta.animationNames}`);
  }
});

test('BUG-008: worldGenerator does NOT duplicate player when one already exists', () => {
  const db = new StudioDatabase(resolveStudioPaths(rootDir));
  const backup = new BackupService(db);
  const projects = new ProjectService(db, backup);
  const p = projects.createProject({ name: 'NoDupPlayer', dimension: '3D', genre: 'RPG', templateId: 'tpl_empty_3d' });
  p.scenes[0].entities.push({
    id: 'ent_custom_player',
    name: 'Custom_Hero',
    kind: 'player',
    tag: 'Player',
    visible: true,
    locked: false,
    color: '#3B82F6',
    position: { x: 0, y: 1, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    width: 1,
    height: 1,
    zIndex: 20,
    groupId: null,
    parentId: null,
    components: { characterController3d: { moveSpeed: 6, runMultiplier: 1.5, jumpForce: 7, cameraMode: 'third_person', interactRange: 3 } },
    properties: {},
  });
  const res = generateWorldIntoScene(p.scenes[0], {
    biome: 'village',
    size: 'small',
    seed: 42,
    atmosphere: { timeOfDay: 'day', weather: 'clear', weatherIntensity: 0.5 },
  });
  const players = res.entities.filter((e) => e.kind === 'player');
  assert.equal(players.length, 1, `Expected 1 player, got ${players.length}`);
});

test('BUG-004 Negative Cases: VisualQualityAudit catches gray-cube building, unrigged hero, missing texture & all-builtin', () => {
  const db = new StudioDatabase(resolveStudioPaths(rootDir));
  const backup = new BackupService(db);
  const projects = new ProjectService(db, backup);

  // Case A: Gray cube building
  const pBox = projects.createProject({ name: 'NegBox', dimension: '3D', genre: 'RPG', templateId: 'tpl_empty_3d' });
  pBox.scenes[0].entities.push({
    id: 'ent_bad_bld',
    name: 'Building_house',
    kind: 'mesh_3d',
    tag: 'Building',
    visible: true,
    locked: false,
    color: '#888888',
    position: { x: 0, y: 2, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 4, y: 4, z: 4 },
    width: 1,
    height: 1,
    zIndex: 10,
    groupId: null,
    parentId: null,
    components: { meshRenderer: { primitive: 'box', castShadow: true, receiveShadow: true } },
    properties: {},
  });
  const aBox = runVisualQualityAudit(pBox);
  assert.equal(aBox.passed, false);
  assert.ok(aBox.score <= 45);
  assert.ok(aBox.hardFailures.some((f) => f.code === 'PLACEHOLDER_PRIMITIVE_BUILDING'));

  // Case B: Unrigged static 3D character
  const pHero = projects.createProject({ name: 'NegHero', dimension: '3D', genre: 'RPG', templateId: 'tpl_empty_3d' });
  pHero.scenes[0].entities.push({
    id: 'ent_static_hero',
    name: 'Static_Hero',
    kind: 'player',
    tag: 'Player',
    visible: true,
    locked: false,
    color: '#3B82F6',
    position: { x: 0, y: 1, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    width: 1,
    height: 1,
    zIndex: 20,
    groupId: null,
    parentId: null,
    components: { meshRenderer: { modelUrl: '/builtin-models/hero_adventurer_3d.glb', castShadow: true, receiveShadow: true } },
    properties: {},
  });
  const aHero = runVisualQualityAudit(pHero, pHero.activeSceneId, undefined, {
    glbMetadataByEntityId: {
      ent_static_hero: { skinCount: 0, jointCount: 0, animationNames: [], hasBaseColorTexture: false, triangleCount: 100 },
    },
  });
  assert.equal(aHero.passed, false);
  assert.ok(aHero.hardFailures.some((f) => f.code === 'UNRIGGED_OR_STATIC_3D_CHARACTER'));
  assert.equal(aHero.categories.animationQuality.score, 15);

  // Case C: Reference images given, zero generated assets
  const aBuiltin = runVisualQualityAudit(pHero, pHero.activeSceneId, undefined, { expectedRefImageCount: 5 });
  assert.equal(aBuiltin.passed, false);
  assert.ok(aBuiltin.hardFailures.some((f) => f.code === 'ALL_BUILTIN_WHEN_REF_IMAGES_GIVEN'));
});
