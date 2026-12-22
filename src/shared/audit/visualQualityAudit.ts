import type { GameProject } from '../schema/projectSchema.js';
import { sampleTerrainHeight } from '../world/smartWorldAssembler.js';

export type AuditScoreValue = number | 'NOT_EVALUATED';

export interface AuditCategoryScore {
  score: AuditScoreValue;
  reasonTh: string;
}

export interface AuditHardFailure {
  code: string;
  entityId?: string;
  messageTh: string;
}

export interface AuditIssue {
  severity: 'error' | 'warning' | 'info';
  code: string;
  entityId?: string;
  messageTh: string;
  fixHintTh: string;
  autoFixable: boolean;
}

export interface RuntimeAuditMetrics {
  fps?: number;
  frameTimeMs?: number;
  memoryMb?: number;
  consoleErrors?: number;
}

export interface AuditContextOptions {
  expectedRefImageCount?: number;
  glbMetadataByEntityId?: Record<
    string,
    { skinCount: number; jointCount: number; animationNames: string[]; hasBaseColorTexture: boolean; triangleCount: number }
  >;
}

export interface VisualQualityAuditReport {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  passed: boolean;
  sceneId: string;
  dimension: string;
  entityCount: number;
  placeholderCount: number;
  placeholderRatio: number;
  generatedFromImageCount: number;
  builtinCount: number;
  hardFailures: AuditHardFailure[];
  categories: {
    referenceFidelity: AuditCategoryScore;
    geometryQuality: AuditCategoryScore;
    textureQuality: AuditCategoryScore;
    materialQuality: AuditCategoryScore;
    characterIdentity: AuditCategoryScore;
    animationQuality: AuditCategoryScore;
    sceneComposition: AuditCategoryScore;
    lightingQuality: AuditCategoryScore;
    gameplayFunctionality: AuditCategoryScore;
    performance: AuditCategoryScore;
  };
  issues: AuditIssue[];
  recommendationsTh: string[];
  checkedAt: string;
}

export function runVisualQualityAudit(
  project: GameProject,
  sceneId?: string,
  runtimeMetrics?: RuntimeAuditMetrics,
  ctx?: AuditContextOptions
): VisualQualityAuditReport {
  const scene = project.scenes.find((s) => s.id === (sceneId || project.activeSceneId)) ?? project.scenes[0];
  const issues: AuditIssue[] = [];
  const hardFailures: AuditHardFailure[] = [];
  const recommendationsTh: string[] = [];

  const entities = scene.entities;
  const hasPlayer = entities.some((e) => e.kind === 'player' || e.kind === 'player_spawn');
  if (!hasPlayer) {
    issues.push({
      severity: 'error',
      code: 'MISSING_PLAYER_SPAWN',
      messageTh: 'ไม่พบตัวละครผู้เล่นหรือจุดเกิด (Player_Spawn) ในฉาก',
      fixHintTh: 'เพิ่มวัตถุประเภท Player พร้อม Controller เพื่อให้เล่นเกมได้',
      autoFixable: true,
    });
  }

  let placeholderCount = 0;
  let generatedFromImageCount = 0;
  let builtinCount = 0;
  let primitiveBoxBuildingCount = 0;
  let missingTextureCount = 0;
  let unriggedHeroDetected = false;
  let riggedHeroVerified = false;
  let animClipCountMax = 0;

  for (const ent of entities) {
    const prov = String(ent.properties.provenance ?? ent.properties.generatedFrom ?? '');
    if (prov === 'PLACEHOLDER' || prov === 'placeholder') {
      placeholderCount++;
    } else if (prov === 'GENERATED_FROM_IMAGE' || prov === 'RECONSTRUCTED_FROM_MULTIVIEW' || prov === 'image') {
      generatedFromImageCount++;
    } else if (prov === 'BUILTIN_ASSET') {
      builtinCount++;
    }

    // Hard Failure: Building using a bare primitive cube with no GLB modelUrl!
    const isBuilding =
      ent.tag.toLowerCase() === 'building' ||
      ent.name.toLowerCase().includes('building') ||
      Boolean(ent.components.buildingMeta);
    if (scene.dimension === '3D' && isBuilding) {
      const mr = ent.components.meshRenderer;
      if (!mr?.modelUrl && (!mr?.primitive || mr.primitive === 'box')) {
        primitiveBoxBuildingCount++;
        placeholderCount++;
        hardFailures.push({
          code: 'PLACEHOLDER_PRIMITIVE_BUILDING',
          entityId: ent.id,
          messageTh: `อาคาร "${ent.name}" เป็นกล่องสี่เหลี่ยมเปล่า (primitive box) ไม่มีโมเดลหลังคา/ประตู/หน้าต่าง`,
        });
        issues.push({
          severity: 'error',
          code: 'PLACEHOLDER_PRIMITIVE_BUILDING',
          entityId: ent.id,
          messageTh: `อาคาร "${ent.name}" เป็นกล่อง Placeholder`,
          fixHintTh: 'สร้างโมเดลอาคารจาก Blender/TripoSR หรือใช้ GLB ที่สมบูรณ์แทนกล่องเปล่า',
          autoFixable: false,
        });
      }
    }

    // Hard Failure: Missing 2D texture
    if (scene.dimension !== '3D' && ent.kind !== 'trigger_zone' && ent.kind !== 'text' && ent.kind !== 'spawn_point') {
      if (!ent.components.spriteRenderer?.textureUrl) {
        missingTextureCount++;
        hardFailures.push({
          code: 'MISSING_TEXTURE',
          entityId: ent.id,
          messageTh: `วัตถุ "${ent.name}" ไม่มีรูปภาพ Sprite`,
        });
        issues.push({
          severity: 'error',
          code: 'MISSING_TEXTURE',
          entityId: ent.id,
          messageTh: `วัตถุ "${ent.name}" ไม่มีรูปภาพ Sprite`,
          fixHintTh: 'กำหนดภาพจากคลัง Asset หรือนำเข้าภาพจริง',
          autoFixable: true,
        });
      }
    }

    // Hard Failure: 3D Player character rig/animation check (real GLB metadata when supplied)
    if (scene.dimension === '3D' && ent.kind === 'player' && ctx?.glbMetadataByEntityId?.[ent.id]) {
      const meta = ctx.glbMetadataByEntityId[ent.id];
      animClipCountMax = Math.max(animClipCountMax, meta.animationNames.length);
      if (meta.skinCount === 0 || meta.animationNames.length === 0) {
        unriggedHeroDetected = true;
        hardFailures.push({
          code: 'UNRIGGED_OR_STATIC_3D_CHARACTER',
          entityId: ent.id,
          messageTh: `ตัวละคร "${ent.name}" ไม่มีโครงกระดูกหรือคลิปอนิเมชันจริง (skins=${meta.skinCount}, animations=${meta.animationNames.length})`,
        });
      } else {
        riggedHeroVerified = true;
      }
    }

    // 3D floating/buried check
    if (scene.dimension === '3D' && scene.terrain3d && ent.kind !== 'light_3d' && ent.kind !== 'camera_3d' && ent.kind !== 'terrain') {
      const groundY = sampleTerrainHeight(scene, ent.position.x, ent.position.z);
      const halfH = Math.max(0.25, ent.scale.y / 2);
      if (ent.position.y - halfH > groundY + 4.0) {
        issues.push({
          severity: 'warning',
          code: 'FLOATING_3D_OBJECT',
          entityId: ent.id,
          messageTh: `วัตถุ 3D "${ent.name}" ลอยสูงจากพื้นเกินไป`,
          fixHintTh: 'ปรับตำแหน่งลงพื้นอัตโนมัติ',
          autoFixable: true,
        });
      } else if (ent.position.y < groundY - 2.5) {
        issues.push({
          severity: 'warning',
          code: 'BURIED_3D_OBJECT',
          entityId: ent.id,
          messageTh: `วัตถุ 3D "${ent.name}" จมอยู่ใต้พื้นดิน`,
          fixHintTh: 'ยกตำแหน่ง Y ขึ้นให้พอดีผิว Terrain',
          autoFixable: true,
        });
      }
    }
  }

  // Hard failure when reference images were supplied yet zero assets were generated from image
  if ((ctx?.expectedRefImageCount ?? 0) > 0 && generatedFromImageCount === 0) {
    hardFailures.push({
      code: 'ALL_BUILTIN_WHEN_REF_IMAGES_GIVEN',
      messageTh: `ผู้ใช้ส่งภาพอ้างอิง ${ctx!.expectedRefImageCount} ภาพ แต่ไม่มี Asset ที่สร้างจากภาพจริงเลย`,
    });
  }

  // UI overlap / mobile touch targets
  for (const scr of project.uiLayout.screens) {
    const visible = scr.widgets.filter((w) => w.visible);
    for (let i = 0; i < visible.length; i++) {
      const w = visible[i];
      if (w.type === 'button' && w.heightPx < 44) {
        issues.push({
          severity: 'warning',
          code: 'SMALL_TOUCH_TARGET',
          messageTh: `ปุ่ม UI "${w.labelTh}" สูงเพียง ${w.heightPx}px (แนะนำ ≥ 44px)`,
          fixHintTh: 'ปรับความสูงปุ่มเป็น 44px ขึ้นไป',
          autoFixable: true,
        });
      }
    }
  }

  // Honest 10-category scoring (never fake 100/100 when data is absent or placeholder detected!)
  const placeholderRatio = entities.length ? Number((placeholderCount / entities.length).toFixed(2)) : 0;
  const hasRealMapTex = Boolean(scene.terrain3d?.albedoTextureUrl);

  const categories: VisualQualityAuditReport['categories'] = {
    referenceFidelity:
      generatedFromImageCount > 0 || hasRealMapTex
        ? { score: Math.min(92, 65 + generatedFromImageCount * 10 + (hasRealMapTex ? 12 : 0)), reasonTh: 'มี Asset/Terrain ที่อ้างอิงจากเนื้อหาภาพจริง' }
        : { score: 'NOT_EVALUATED', reasonTh: 'ยังไม่มีการตรวจเปรียบเทียบภาพจริงกับผลลัพธ์' },
    geometryQuality:
      primitiveBoxBuildingCount > 0
        ? { score: 25, reasonTh: `พบอาคารกล่องเปล่า (primitive box) ${primitiveBoxBuildingCount} หลัง` }
        : { score: 78, reasonTh: 'ไม่พบกล่องเปล่าแทนอาคาร' },
    textureQuality:
      missingTextureCount > 0
        ? { score: 30, reasonTh: `พบวัตถุไม่มี Texture ${missingTextureCount} ชิ้น` }
        : hasRealMapTex || scene.dimension !== '3D'
        ? { score: 82, reasonTh: 'Texture พร้อมใช้งาน' }
        : { score: 62, reasonTh: 'ใช้ vertex color / material สีพื้นเป็นหลัก' },
    materialQuality:
      primitiveBoxBuildingCount > 0
        ? { score: 35, reasonTh: 'วัสดุกล่องเปล่าไม่มีรายละเอียด PBR' }
        : { score: scene.dimension === '3D' ? 76 : 75, reasonTh: 'ใช้ PBR Standard Material / Sprite Tint' },
    characterIdentity:
      unriggedHeroDetected
        ? { score: 35, reasonTh: 'ตัวละครไม่มีโครงกระดูกหรือใช้ fallback ที่ไม่ผ่านการตรวจ' }
        : generatedFromImageCount > 0
        ? { score: 74, reasonTh: 'ระบุสีและสัดส่วนตัวละครตามข้อมูลภาพ' }
        : { score: 'NOT_EVALUATED', reasonTh: 'ยังไม่ได้ตรวจเทียบเอกลักษณ์ตัวละครกับภาพต้นฉบับ' },
    animationQuality:
      riggedHeroVerified
        ? { score: Math.min(95, 55 + animClipCountMax * 6), reasonTh: `ตรวจพบ Rigged Skeleton และ ${animClipCountMax} คลิปอนิเมชันจริง` }
        : unriggedHeroDetected
        ? { score: 15, reasonTh: 'ไม่พบ Skeleton / Animation Clip ใน GLB' }
        : { score: 'NOT_EVALUATED', reasonTh: 'ยังไม่ได้ส่งข้อมูล GLB Metadata ของตัวละครเพื่อตรวจ Rig' },
    sceneComposition: {
      score: hasPlayer ? Math.max(55, 86 - issues.filter((i) => i.code === 'FLOATING_3D_OBJECT').length * 8) : 25,
      reasonTh: hasPlayer ? 'มีจุดเกิดผู้เล่นและองค์ประกอบฉากครบ' : 'ขาดจุดเกิดผู้เล่น',
    },
    lightingQuality: {
      score: scene.dimension === '3D' ? (scene.environment3d?.shadowsEnabled ? 84 : 58) : 78,
      reasonTh: scene.dimension === '3D' ? (scene.environment3d?.shadowsEnabled ? 'เปิด Soft Shadows และ Hemisphere/Sun Light' : 'ยังไม่ได้เปิดเงา') : 'รองรับ Tint Overlay กลางวัน/กลางคืน',
    },
    gameplayFunctionality: {
      score: hasPlayer ? (project.modules.length > 0 ? 85 : 70) : 20,
      reasonTh: hasPlayer ? `มีระบบผู้เล่นและ ${project.modules.length} Game Modules` : 'ไม่มีผู้เล่นในฉาก',
    },
    performance: runtimeMetrics?.fps
      ? {
          score: runtimeMetrics.fps >= 45 ? 92 : runtimeMetrics.fps >= 25 ? 78 : 52,
          reasonTh: `วัดได้ ${runtimeMetrics.fps} FPS (ระบุแหล่ง GPU/SwiftShader แยกต่างหาก)`,
        }
      : { score: 'NOT_EVALUATED', reasonTh: 'ยังไม่มีข้อมูล Runtime FPS สำหรับฉากนี้' },
  };

  const numericScores = Object.values(categories)
    .map((c) => c.score)
    .filter((v): v is number => typeof v === 'number');
  let score = numericScores.length
    ? Math.round(numericScores.reduce((a, b) => a + b, 0) / numericScores.length)
    : 50;

  if (runtimeMetrics?.consoleErrors && runtimeMetrics.consoleErrors > 0) {
    score = Math.max(0, score - Math.min(30, runtimeMetrics.consoleErrors * 10));
    hardFailures.push({
      code: 'RUNTIME_CONSOLE_ERRORS',
      messageTh: `พบ Console Error ${runtimeMetrics.consoleErrors} รายการขณะเล่น`,
    });
  }

  // Hard failure gate: NEVER award high score or pass if any hard failure exists!
  if (hardFailures.length > 0) {
    score = Math.min(score, 45);
  }

  const grade: VisualQualityAuditReport['grade'] =
    score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 68 ? 'C' : score >= 50 ? 'D' : 'F';

  if (primitiveBoxBuildingCount > 0) {
    recommendationsTh.push('แทนที่กล่องอาคารเปล่าด้วยโมเดลจาก Blender/TripoSR ที่มีหลังคา ประตู หน้าต่าง และ Texture');
  }
  if (unriggedHeroDetected) {
    recommendationsTh.push('ใช้โมเดลตัวละครที่มี Armature Skinning และ Animation Clips อย่างน้อย Idle/Walk/Run/Attack');
  }
  if (generatedFromImageCount === 0 && !hasRealMapTex) {
    recommendationsTh.push('นำเข้าภาพแผนที่/อาคาร/ตัวละครผ่าน Local Vision & TripoSR/Blender Pipeline เพื่อสร้างจากภาพจริง');
  }

  return {
    score,
    grade,
    passed: hardFailures.length === 0 && score >= 65,
    sceneId: scene.id,
    dimension: scene.dimension,
    entityCount: entities.length,
    placeholderCount,
    placeholderRatio,
    generatedFromImageCount,
    builtinCount,
    hardFailures,
    categories,
    issues,
    recommendationsTh,
    checkedAt: new Date().toISOString(),
  };
}
