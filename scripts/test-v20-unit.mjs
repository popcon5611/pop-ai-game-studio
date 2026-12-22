import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const rootDir = process.cwd();
const testDataDir = path.join(rootDir, 'test-results', 'v20-unit-data');
fs.rmSync(testDataDir, { recursive: true, force: true });
fs.mkdirSync(testDataDir, { recursive: true });
process.env.POP_STUDIO_DATA_DIR = testDataDir;

const {
  IMAGE_ASSET_CATEGORIES,
  validateImageMagicBytes,
  classifyImageRgba,
  groupMultiViewImages,
} = await import('../dist-server/src/shared/image/universalImageClassifier.js');
const { encodeRgbaToPngBuffer, extractTransparentSprite } = await import(
  '../dist-server/server/services/spriteExtractionService.js'
);
const { analyzeImageToUiScreen } = await import('../dist-server/src/shared/ui/imageToUiAnalyzer.js');
const { runVisualQualityAudit } = await import('../dist-server/src/shared/audit/visualQualityAudit.js');
const { SUPPORTED_GAMEPLAY_GENRES, applyAutoGameplay } = await import(
  '../dist-server/src/shared/gameplay/autoGameplayGenerator.js'
);
const { probeHardwareProfile } = await import('../dist-server/server/services/hardwareProbeService.js');
const { probeAllAssetAdapters } = await import('../dist-server/server/services/assetAdapterService.js');
const { StudioDatabase, resolveStudioPaths } = await import('../dist-server/server/db/sqliteDb.js');
const { BackupService } = await import('../dist-server/server/services/backupService.js');
const { ProjectService } = await import('../dist-server/server/services/projectService.js');
const { AutoRefinementService } = await import('../dist-server/server/services/autoRefinementService.js');
const { NaturalEditService } = await import('../dist-server/server/services/naturalEditService.js');

function makeSolidGrid(w, h, r, g, b, a = 255) {
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = r;
    rgba[i * 4 + 1] = g;
    rgba[i * 4 + 2] = b;
    rgba[i * 4 + 3] = a;
  }
  return { width: w, height: h, rgba };
}

test('V1.4 Universal Image Import: magic bytes, 20 categories & multi-view grouping', () => {
  assert.equal(IMAGE_ASSET_CATEGORIES.length, 20);
  const bad = validateImageMagicBytes(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]));
  assert.equal(bad.valid, false);

  const pngBuf = encodeRgbaToPngBuffer(makeSolidGrid(16, 16, 30, 120, 220, 255));
  const okPng = validateImageMagicBytes(pngBuf);
  assert.equal(okPng.valid, true);
  assert.equal(okPng.mimeType, 'image/png');

  const g = makeSolidGrid(48, 48, 50, 160, 70, 255);
  const c1 = classifyImageRgba(g, 'fantasy_house_front.png', pngBuf.length, 'image/png', 'building');
  const c2 = classifyImageRgba(g, 'fantasy_house_back.png', pngBuf.length, 'image/png', 'building');
  const c3 = classifyImageRgba(g, 'hero_character.png', pngBuf.length, 'image/png', 'character');
  assert.equal(c1.category, 'building');
  assert.equal(c1.viewAngle, 'front');
  assert.equal(c2.viewAngle, 'back');
  assert.equal(c3.category, 'character');

  const groups = groupMultiViewImages([c1, c2, c3]);
  const houseGrp = groups.find((gr) => gr.hasMultiView);
  assert.ok(houseGrp);
  assert.equal(houseGrp.views.length, 2);
});

test('V1.5 Pure-Node PNG encode + transparent sprite extraction', () => {
  const w = 32, h = 32;
  const grid = makeSolidGrid(w, h, 255, 255, 255, 255); // white background
  for (let y = 10; y < 22; y++) {
    for (let x = 10; x < 22; x++) {
      const i = (y * w + x) * 4;
      grid.rgba[i] = 220;
      grid.rgba[i + 1] = 40;
      grid.rgba[i + 2] = 40;
      grid.rgba[i + 3] = 255;
    }
  }
  const res = extractTransparentSprite(grid, 30);
  assert.ok(res.removedBgPixels > 100);
  assert.ok(res.grid.width < w);
  assert.ok(res.grid.height < h);
});

test('V1.6 Image-to-UI creates real editable UI Studio widgets (>=44px buttons)', () => {
  const grid = makeSolidGrid(64, 36, 20, 25, 40, 255);
  const ui = analyzeImageToUiScreen(grid, 'HUD ทดสอบ');
  assert.ok(ui.screen.widgets.length >= 3);
  const btn = ui.screen.widgets.find((w) => w.type === 'button');
  assert.ok(btn && btn.heightPx >= 44);
});

test('V2.0 All 15 gameplay genres, Audit, Auto Refinement & Natural-Language Edit', () => {
  assert.equal(SUPPORTED_GAMEPLAY_GENRES.length, 15);
  const db = new StudioDatabase(resolveStudioPaths(rootDir));
  const backup = new BackupService(db);
  const projects = new ProjectService(db, backup);
  const refiner = new AutoRefinementService(projects, backup);
  const natEdit = new NaturalEditService(projects, backup);

  const created = projects.createProject({
    name: 'V20 Unit Test Game',
    dimension: '2D',
    genre: 'RPG',
    templateId: 'tpl_empty_2d',
  });
  const baseAudit = runVisualQualityAudit(created);
  assert.ok(baseAudit.score >= 0 && baseAudit.score <= 100);

  const refined = refiner.refineProject(created.id, { maxRounds: 2 });
  assert.ok(refined.afterScore >= refined.beforeScore);
  assert.equal(refined.rolledBack, false);

  const edited = natEdit.applyNaturalLanguageEdit(
    created.id,
    'เปลี่ยนเป็นเวลากลางคืน เพิ่มบ้าน 2 หลัง เพิ่มมอนสเตอร์ 2 ตัว ทำภาพให้สวยขึ้น'
  );
  assert.ok(edited.appliedActionsTh.length >= 3);

  const afterEdit = projects.openProject(created.id);
  const gp = applyAutoGameplay(afterEdit, 'racing');
  assert.equal(gp.project.genre, 'racing');
  assert.ok(gp.project.scenes[0].entities.some((e) => e.components.vehicleController));
});

test('V1.5 Hardware Probe & Asset Adapter Probe return honest statuses', async () => {
  const hw = probeHardwareProfile();
  assert.ok(hw.cpuCores >= 1);
  assert.ok(hw.ramTotalGb > 0);
  assert.ok(['low', 'medium', 'high', 'ultra'].includes(hw.recommendedPreset));

  const res = await probeAllAssetAdapters();
  assert.ok(res.adapters.length >= 8, `Expected >= 8 adapters, got ${res.adapters.length}`);
  const blender = res.adapters.find((a) => a.id === 'blender_mcp');
  assert.ok(blender);
  assert.ok(['installed', 'missing_dependencies'].includes(blender.status));
});
