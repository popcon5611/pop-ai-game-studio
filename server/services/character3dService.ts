import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  type CharacterDef,
  makeStableId,
} from '../../src/shared/schema/projectSchema.js';
import type { StudioDatabase } from '../db/sqliteDb.js';
import { HttpError, assertSafeId } from '../security/pathGuard.js';
import type { AssetService } from './assetService.js';
import type { BackupService } from './backupService.js';
import { resolveLocalToolPaths } from './localToolResolver.js';
import type { ProjectService } from './projectService.js';

export type CharacterAngle = 'front' | 'back' | 'left_side' | 'right_side' | 'three_quarter';
export type CharacterProvenance =
  | 'GENERATED_FROM_IMAGE'
  | 'PROCEDURAL_APPROXIMATION'
  | 'BUILTIN_FALLBACK';

export interface CharacterImageInput {
  id: string;
  fileName: string;
  imageBase64?: string;
  imagePath?: string;
  angleOverride?: CharacterAngle | null;
}

export interface CharacterAnalyzedImage {
  id: string;
  fileName: string;
  detectedAngle: CharacterAngle;
  finalAngle: CharacterAngle;
  confidence: number;
  bgRemovalMethod: string;
  maskCoverage: number;
  cutoutBase64: string;
  cutoutPath: string;
  palette: {
    hairHex: string;
    outfitHex: string;
    bootsHex: string;
    skinHex: string;
  };
}

export interface CharacterAnalyzeResult {
  ok: boolean;
  sessionId: string;
  images: CharacterAnalyzedImage[];
  primaryFrontId: string;
  palette: { hairHex: string; outfitHex: string; bootsHex: string; skinHex: string };
  capabilities: ReturnType<Character3DService['getCapabilities']>;
}

export interface CharacterGenerateInput {
  projectId: string;
  sessionId: string;
  name: string;
  confirmed: boolean;
  allowBuiltinFallback?: boolean;
  preferredMode?: 'triposr' | 'procedural';
  images: Array<{
    id: string;
    angle: CharacterAngle;
    cutoutPath: string;
  }>;
  palette?: { hairHex: string; outfitHex: string; bootsHex: string };
  mcResolution?: number;
  maxTris?: number;
}

function decodeImageBase64(raw: string): { buf: Buffer; ext: '.png' | '.jpg' | '.webp' } {
  const m = raw.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/is);
  const b64 = m ? m[2] : raw;
  const buf = Buffer.from(b64, 'base64');
  if (buf.length < 16) throw new HttpError(400, 'ข้อมูลภาพตัวละครไม่ถูกต้อง');
  if (buf[0] === 0x89 && buf[1] === 0x50) return { buf, ext: '.png' };
  if (buf[0] === 0xff && buf[1] === 0xd8) return { buf, ext: '.jpg' };
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF') return { buf, ext: '.webp' };
  throw new HttpError(400, 'รองรับเฉพาะไฟล์ PNG, JPG และ WEBP');
}

function fileToDataUriPng(filePath: string): string {
  return `data:image/png;base64,${fs.readFileSync(filePath).toString('base64')}`;
}

export class Character3DService {
  constructor(
    private readonly studioDb: StudioDatabase,
    private readonly projectService: ProjectService,
    private readonly assetService: AssetService,
    private readonly backupService: BackupService,
    private readonly rootDir = process.cwd()
  ) {}

  getCapabilities() {
    const tools = resolveLocalToolPaths(this.rootDir);
    const preprocessScript = path.join(this.rootDir, 'scripts', 'character3d_preprocess_worker.py');
    const triposrScript = path.join(this.rootDir, 'scripts', 'triposr_worker.py');
    const autorigScript = path.join(this.rootDir, 'scripts', 'blender_character_autorig_worker.py');
    const procRigScript = path.join(this.rootDir, 'scripts', 'blender_character_rig_worker.py');
    return {
      pythonAvailable: Boolean(tools.pythonExe && fs.existsSync(preprocessScript)),
      triposrAvailable: Boolean(
        tools.triposrPythonExe &&
          tools.triposrCkpt &&
          tools.triposrConfig &&
          fs.existsSync(triposrScript)
      ),
      blenderAvailable: Boolean(tools.blenderExe && fs.existsSync(autorigScript)),
      proceduralFallbackAvailable: Boolean(tools.blenderExe && fs.existsSync(procRigScript)),
      pythonExe: tools.pythonExe,
      blenderExe: tools.blenderExe,
      triposrDir: tools.triposrDir,
    };
  }

  analyzeImages(input: { images: CharacterImageInput[] }): CharacterAnalyzeResult {
    if (!input.images || input.images.length === 0) {
      throw new HttpError(400, 'ต้องอัปโหลดภาพตัวละครอย่างน้อย 1 ภาพ');
    }
    const tools = resolveLocalToolPaths(this.rootDir);
    const workerPath = path.join(this.rootDir, 'scripts', 'character3d_preprocess_worker.py');
    if (!tools.pythonExe || !fs.existsSync(workerPath)) {
      throw new HttpError(503, 'ไม่พบ Python หรือ character3d_preprocess_worker.py (ตั้งค่า POP_PYTHON_EXE)');
    }

    const sessionId = crypto.randomUUID().slice(0, 12);
    const workDir = path.join(tools.cacheDir, 'character3d-tmp', sessionId);
    fs.mkdirSync(workDir, { recursive: true });

    const reqImages = input.images.slice(0, 6).map((im, idx) => {
      const safeId = (im.id || `img_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '');
      let imgPath = '';
      if (im.imageBase64) {
        const { buf, ext } = decodeImageBase64(im.imageBase64);
        imgPath = path.join(workDir, `src_${safeId}${ext}`);
        fs.writeFileSync(imgPath, buf);
      } else if (im.imagePath && fs.existsSync(im.imagePath)) {
        imgPath = path.resolve(im.imagePath);
      } else {
        throw new HttpError(400, `ไม่พบข้อมูลภาพสำหรับ ${im.fileName || safeId}`);
      }
      return {
        id: safeId,
        fileName: im.fileName || path.basename(imgPath),
        imagePath: imgPath,
        angleOverride: im.angleOverride || null,
      };
    });

    const reqFile = path.join(workDir, 'preprocess_req.json');
    const resFile = path.join(workDir, 'preprocess_res.json');
    fs.writeFileSync(reqFile, JSON.stringify({ outDir: workDir, images: reqImages }), 'utf8');

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PYTHONIOENCODING: 'utf-8',
      HF_HUB_OFFLINE: '1',
      TRANSFORMERS_OFFLINE: '1',
    };
    if (tools.triposrDir) env.POP_TRIPOSR_DIR = tools.triposrDir;
    if (tools.u2netHome) {
      const subU2 = path.join(tools.u2netHome, 'models', 'u2net');
      env.U2NET_HOME = fs.existsSync(path.join(subU2, 'u2net.onnx')) ? subU2 : tools.u2netHome;
    }

    execFileSync(tools.pythonExe, [workerPath, '--input', reqFile, '--output', resFile], {
      encoding: 'utf8',
      timeout: 60000,
      windowsHide: true,
      env,
    });

    const raw = JSON.parse(fs.readFileSync(resFile, 'utf8'));
    if (!raw.ok) throw new HttpError(500, 'Character preprocess failed');

    const analyzed: CharacterAnalyzedImage[] = (raw.images || []).map((r: any) => ({
      id: r.id,
      fileName: r.fileName,
      detectedAngle: r.detectedAngle,
      finalAngle: r.finalAngle,
      confidence: r.confidence,
      bgRemovalMethod: r.bgRemovalMethod,
      maskCoverage: r.maskCoverage,
      cutoutBase64: fileToDataUriPng(r.cutoutPath),
      cutoutPath: r.cutoutPath,
      palette: r.palette,
    }));

    return {
      ok: true,
      sessionId,
      images: analyzed,
      primaryFrontId: raw.primaryFrontId,
      palette: raw.palette,
      capabilities: this.getCapabilities(),
    };
  }

  generateCharacter(input: CharacterGenerateInput) {
    if (!input.confirmed) {
      throw new HttpError(400, 'กรุณายืนยัน Preview ภาพตัดพื้นหลังก่อนสร้างตัวละคร 3D');
    }
    const safeProjectId = assertSafeId(input.projectId, 'proj');
    const tools = resolveLocalToolPaths(this.rootDir);
    const caps = this.getCapabilities();
    const allowFallback = Boolean(input.allowBuiltinFallback);
    const preferredMode = input.preferredMode || 'triposr';

    const workDir = path.join(tools.cacheDir, 'character3d-tmp', input.sessionId.replace(/[^a-zA-Z0-9_-]/g, ''));
    fs.mkdirSync(workDir, { recursive: true });

    const frontImg = input.images.find((i) => i.angle === 'front') || input.images[0];
    const backImg = input.images.find((i) => i.angle === 'back');
    const sideImg =
      input.images.find((i) => i.angle === 'left_side') ||
      input.images.find((i) => i.angle === 'right_side') ||
      input.images.find((i) => i.angle === 'three_quarter');

    if (!frontImg || !fs.existsSync(frontImg.cutoutPath)) {
      throw new HttpError(400, 'ไม่พบไฟล์ภาพตัดพื้นหลังด้านหน้าสำหรับสร้างตัวละคร');
    }

    const warnings: string[] = [];
    let finalGlbPath = '';
    let provenance: CharacterProvenance = 'GENERATED_FROM_IMAGE';
    let metrics: Record<string, unknown> = {};
    let generationMethod = '';

    // 1. Primary path: TripoSR (real image-to-3D) -> Blender UV bake + 17-bone auto-rig + 5 animations
    if (preferredMode === 'triposr' && caps.triposrAvailable && caps.blenderAvailable) {
      const rawGlb = path.join(workDir, 'triposr_raw.glb');
      const riggedGlb = path.join(workDir, 'hero_rigged.glb');
      const texPng = path.join(workDir, 'hero_baked_1024.png');
      const reportJson = path.join(workDir, 'autorig_report.json');
      const tripoScript = path.join(this.rootDir, 'scripts', 'triposr_worker.py');
      const autorigScript = path.join(this.rootDir, 'scripts', 'blender_character_autorig_worker.py');

      const tripoEnv: NodeJS.ProcessEnv = {
        ...process.env,
        PYTHONIOENCODING: 'utf-8',
        HF_HUB_OFFLINE: '1',
        TRANSFORMERS_OFFLINE: '1',
      };
      if (tools.triposrDir) tripoEnv.POP_TRIPOSR_DIR = tools.triposrDir;
      if (tools.triposrCkpt) tripoEnv.POP_TRIPOSR_CKPT = tools.triposrCkpt;
      if (tools.triposrConfig) tripoEnv.POP_TRIPOSR_CONFIG = tools.triposrConfig;
      if (tools.hfHome) tripoEnv.HF_HOME = tools.hfHome;
      if (tools.u2netHome) tripoEnv.U2NET_HOME = tools.u2netHome;

      const mcRes = Math.max(128, Math.min(224, Number(input.mcResolution ?? 192)));
      try {
        const tTripo = Date.now();
        execFileSync(
          tools.triposrPythonExe!,
          [tripoScript, frontImg.cutoutPath, rawGlb, String(mcRes)],
          { encoding: 'utf8', timeout: 180000, windowsHide: true, env: tripoEnv }
        );
        const tripoMs = Date.now() - tTripo;

        const specPath = path.join(workDir, 'autorig_spec.json');
        fs.writeFileSync(
          specPath,
          JSON.stringify({
            inGlb: rawGlb,
            outGlb: riggedGlb,
            reportPath: reportJson,
            texturePath: texPng,
            frontCutoutPath: frontImg.cutoutPath,
            backCutoutPath: backImg?.cutoutPath || null,
            sideCutoutPath: sideImg?.cutoutPath || null,
            targetHeight: 1.78,
            maxTris: Math.max(2500, Math.min(18000, Number(input.maxTris ?? 10000))),
          }),
          'utf8'
        );

        const tRig = Date.now();
        execFileSync(
          tools.blenderExe!,
          ['--background', '--python', autorigScript, '--', specPath],
          { encoding: 'utf8', timeout: 120000, windowsHide: true }
        );
        const rigMs = Date.now() - tRig;

        if (!fs.existsSync(riggedGlb)) {
          throw new Error('Blender autorig did not emit GLB');
        }
        finalGlbPath = riggedGlb;
        provenance = 'GENERATED_FROM_IMAGE';
        generationMethod = 'triposr_plus_blender_uv_autorig';
        metrics = fs.existsSync(reportJson) ? JSON.parse(fs.readFileSync(reportJson, 'utf8')) : {};
        metrics.tripoMs = tripoMs;
        metrics.autorigMs = rigMs;
        metrics.mcResolution = mcRes;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        warnings.push(`TripoSR/AutoRig failed: ${msg}`);
      }
    } else if (preferredMode === 'triposr') {
      warnings.push(
        `Local TripoSR/Blender pipeline unavailable (triposr=${caps.triposrAvailable}, blender=${caps.blenderAvailable}).`
      );
    }

    // 2. Optional explicit procedural fallback (NEVER silent!)
    if (!finalGlbPath && caps.proceduralFallbackAvailable && (preferredMode === 'procedural' || allowFallback)) {
      const procScript = path.join(this.rootDir, 'scripts', 'blender_character_rig_worker.py');
      const specPath = path.join(workDir, 'proc_spec.json');
      const procGlb = path.join(workDir, 'hero_procedural.glb');
      fs.writeFileSync(
        specPath,
        JSON.stringify({
          hairHex: input.palette?.hairHex || '#D6CFC5',
          outfitHex: input.palette?.outfitHex || '#2447A6',
          bootsHex: input.palette?.bootsHex || '#5A3B28',
        }),
        'utf8'
      );
      execFileSync(
        tools.blenderExe!,
        ['--background', '--python', procScript, '--', specPath, procGlb],
        { encoding: 'utf8', timeout: 60000, windowsHide: true }
      );
      if (fs.existsSync(procGlb)) {
        finalGlbPath = procGlb;
        provenance = 'PROCEDURAL_APPROXIMATION';
        generationMethod = 'blender_procedural_humanoid';
        metrics = {
          hasUV: false,
          hasBakedTexture: false,
          boneCount: 17,
          rigMethod: 'hard_bone_weights',
          rigStatus: 'CLEAN',
          animations: ['Idle', 'Walk', 'Run', 'Jump', 'Attack', 'Hit', 'Death'],
        };
      }
    }

    if (!finalGlbPath) {
      if (!allowFallback) {
        throw new HttpError(
          503,
          `ไม่สามารถสร้างตัวละครจากภาพได้ (${warnings.join(' | ')}) — ปิด BUILTIN_FALLBACK ไว้จึงไม่ใช้ Built-in Hero แทนโดยพลการ`
        );
      }
      const builtinUrl = '/builtin-models/hero_adventurer_3d.glb';
      return {
        ok: true,
        provenance: 'BUILTIN_FALLBACK' as CharacterProvenance,
        generationMethod: 'builtin_hero_opt_in',
        assetUrl: builtinUrl,
        warnings,
        metrics: { rigStatus: 'BUILTIN', animations: ['Idle', 'Walk', 'Run', 'Jump', 'Attack'] },
      };
    }

    try {
      this.backupService.createBackup(safeProjectId, 'pre-character3d-generate');
    } catch {
      // non-fatal
    }

    const glbBuf = fs.readFileSync(finalGlbPath);
    const safeSlug = (input.name || 'hero_3d').toLowerCase().replace(/[^a-z0-9_-]+/g, '_').slice(0, 32) || 'hero_3d';
    const imported = this.assetService.importProjectAsset(safeProjectId, {
      name: input.name || 'Hero 3D Generated',
      fileName: `char3d_${safeSlug}.glb`,
      dataBase64: glbBuf.toString('base64'),
      category: 'model',
      source: generationMethod,
      license: 'Project Generated (MIT)',
      tags: ['character3d', 'hero', provenance],
    });

    const project = this.projectService.openProject(safeProjectId);
    const newChar: CharacterDef = {
      id: makeStableId('chr'),
      nameTh: (input.name || 'ตัวละคร 3D').slice(0, 120),
      role: 'player',
      dimension: '3D',
      visualUrl: imported.asset.relativePath,
      colorTint: '#FFFFFF',
      scale: 1,
      moveSpeed: 6.5,
      maxHp: 100,
      behavior: 'idle',
      dialogueTh: `สร้างด้วย ${provenance}`,
    };
    project.characters = [...(project.characters || []), newChar];
    const saved = this.projectService.saveProject(safeProjectId, project, { skipAutoBackup: true });

    this.studioDb.addLog(
      'info',
      'character3d',
      `สร้างตัวละคร 3D สำเร็จ (${provenance}): ${imported.asset.relativePath}`,
      { projectId: safeProjectId, method: generationMethod }
    );

    return {
      ok: true,
      project: saved,
      character: newChar,
      assetUrl: imported.asset.relativePath,
      fileBytes: glbBuf.length,
      provenance,
      generationMethod,
      metrics,
      warnings,
    };
  }

  setAsPlayer(input: { projectId: string; modelUrl: string; name?: string }) {
    const safeProjectId = assertSafeId(input.projectId, 'proj');
    const project = this.projectService.openProject(safeProjectId);
    const scene = project.scenes.find((s) => s.id === project.activeSceneId) ?? project.scenes[0];
    if (!scene || scene.dimension !== '3D') {
      throw new HttpError(400, 'ฉากที่เปิดอยู่ต้องเป็นฉาก 3D');
    }
    const player = scene.entities.find((e) => e.kind === 'player');
    if (!player) {
      throw new HttpError(404, 'ไม่พบ Player entity ในฉาก 3D ปัจจุบัน');
    }
    player.components.meshRenderer = {
      ...(player.components.meshRenderer || { castShadow: true, receiveShadow: true }),
      modelUrl: input.modelUrl,
      castShadow: true,
      receiveShadow: true,
    };
    player.components.material3d = {
      color: '#FFFFFF',
      metalness: 0.06,
      roughness: 0.65,
      emissive: '#000000',
      emissiveIntensity: 0,
      opacity: 1,
    };
    if (input.name) player.name = input.name.slice(0, 80);
    player.properties = {
      ...(player.properties || {}),
      customPlayerModelUrl: input.modelUrl,
      provenance: 'GENERATED_FROM_IMAGE',
    };

    const saved = this.projectService.saveProject(safeProjectId, project, { skipAutoBackup: true });
    return { ok: true, project: saved, playerEntityId: player.id, modelUrl: input.modelUrl };
  }
}
