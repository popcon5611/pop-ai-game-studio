import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  type SceneDefinition,
  type SceneEntity,
  type Terrain3D,
  makeStableId,
} from '../../src/shared/schema/projectSchema.js';
import { sampleTerrainHeightAt } from '../../src/modules/world-studio/worldGenerator.js';
import type { StudioDatabase } from '../db/sqliteDb.js';
import { HttpError, assertSafeId } from '../security/pathGuard.js';
import type { AssetService } from './assetService.js';
import type { BackupService } from './backupService.js';
import { resolveLocalToolPaths } from './localToolResolver.js';
import type { ProjectService } from './projectService.js';

export type World3DObjectType = 'house' | 'tree' | 'rock' | 'wall' | 'bridge' | 'mountain' | 'well' | 'lantern';
export type World3DProvenance =
  | 'GENERATED_FROM_IMAGE'
  | 'PROCEDURAL_APPROXIMATION'
  | 'BUILTIN_FALLBACK'
  | 'USER_IMPORTED';

export interface World3DPlannedObject {
  id: string;
  label: string;
  type: World3DObjectType;
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  scale: { x: number; y: number; z: number };
  collider: boolean;
  walkableDeck?: boolean;
  include: boolean;
  confidence?: number;
  uncertain?: boolean;
  reason?: string;
  wallHex?: string;
  roofHex?: string;
  variant?: 'oak' | 'pine';
  archetype?: 'gabled_cottage' | 'l_shaped_manor' | 'tall_townhouse' | 'round_tower_house';
  style?: 'stone_arch' | 'timber_plank';
  seed?: number;
  detectedInImage?: boolean;
  cropPath?: string | null;
  bankA?: { x: number; y: number; z: number };
  bankB?: { x: number; y: number; z: number };
  source?: string;
}

export interface World3DAnalyzeResult {
  ok: boolean;
  engine: string;
  sourceSize: { width: number; height: number };
  perspective: string;
  perspectiveConfidence: number;
  depthMethod: string;
  depthLimitationNote: string;
  groundPolicy: string;
  coverage: Record<string, number>;
  spatialSummary?: { perspective: string; counts: Record<string, number>; totalObjects: number };
  cleanGroundAlbedoBase64: string;
  previewOverlayBase64: string;
  terrain3d: Terrain3D & { waterLevel: number };
  objects: World3DPlannedObject[];
  spawnPoint: { x: number; y: number; z: number; facingYDeg: number };
  localTools: {
    pythonExe: string | null;
    blenderExe: string | null;
  };
}

export interface World3DBuildInput {
  projectId: string;
  confirmed: boolean;
  allowBuiltinFallback?: boolean;
  sceneName?: string;
  cleanGroundAlbedoBase64: string;
  terrain3d: Terrain3D & { waterLevel?: number };
  objects: World3DPlannedObject[];
  spawnPoint: { x: number; y: number; z: number; facingYDeg?: number };
  depthMethod?: string;
  depthLimitationNote?: string;
}

export interface World3DProvenanceEntry {
  entityId: string;
  name: string;
  type: string;
  modelUrl: string;
  provenance: World3DProvenance;
  fallbackReason?: string;
}

function decodeImageBase64(raw: string): { buf: Buffer; ext: '.png' | '.jpg' | '.webp' } {
  const m = raw.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/is);
  const b64 = m ? m[2] : raw;
  const buf = Buffer.from(b64, 'base64');
  if (buf.length < 16) throw new HttpError(400, 'ข้อมูลรูปภาพไม่ถูกต้องหรือว่างเปล่า');
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { buf, ext: '.png' };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { buf, ext: '.jpg' };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { buf, ext: '.webp' };
  }
  throw new HttpError(400, 'รองรับเฉพาะไฟล์ PNG, JPG และ WEBP');
}

function fileToBase64(p: string): string {
  const buf = fs.readFileSync(p);
  return `data:image/png;base64,${buf.toString('base64')}`;
}

export class World3DReconstructService {
  constructor(
    private readonly studioDb: StudioDatabase,
    private readonly projectService: ProjectService,
    private readonly assetService: AssetService,
    private readonly backupService: BackupService,
    private readonly rootDir = process.cwd()
  ) {}

  getCapabilities() {
    const tools = resolveLocalToolPaths(this.rootDir);
    const workerPath = path.join(this.rootDir, 'scripts', 'world3d_reconstruct_worker.py');
    const blenderHouseWorker = path.join(this.rootDir, 'scripts', 'blender_building_worker.py');
    return {
      pythonAvailable: Boolean(tools.pythonExe && fs.existsSync(workerPath)),
      blenderAvailable: Boolean(tools.blenderExe && fs.existsSync(blenderHouseWorker)),
      pythonExe: tools.pythonExe,
      blenderExe: tools.blenderExe,
      groundPolicy: 'clean_procedural_from_masks_no_raw_image_paste',
      depthMethod: tools.pythonExe ? 'heuristic_semantic_elevation' : 'node_fallback_flat',
    };
  }

  analyzeMap(input: {
    imageBase64?: string;
    imagePath?: string;
    maxHouses?: number;
    maxTrees?: number;
    terrainSize?: number;
    segments?: number;
    waterLevel?: number;
    allowUnseenFallbacks?: boolean;
  }): World3DAnalyzeResult {
    const tools = resolveLocalToolPaths(this.rootDir);
    const tmpBase = path.join(tools.cacheDir, 'world3d-tmp');
    const runId = crypto.randomUUID().slice(0, 12);
    const workDir = path.join(tmpBase, runId);
    fs.mkdirSync(workDir, { recursive: true });

    let inputPath = '';
    if (input.imageBase64) {
      const { buf, ext } = decodeImageBase64(input.imageBase64);
      inputPath = path.join(workDir, `source${ext}`);
      fs.writeFileSync(inputPath, buf);
    } else if (input.imagePath && fs.existsSync(input.imagePath)) {
      inputPath = path.resolve(input.imagePath);
    } else {
      throw new HttpError(400, 'ต้องระบุ imageBase64 หรือ imagePath ที่เปิดอ่านได้');
    }

    const workerScript = path.join(this.rootDir, 'scripts', 'world3d_reconstruct_worker.py');
    if (!tools.pythonExe || !fs.existsSync(workerScript)) {
      throw new HttpError(
        503,
        'ไม่พบ Python หรือ scripts/world3d_reconstruct_worker.py (ตั้งค่า POP_PYTHON_EXE ได้)'
      );
    }

    const reqPath = path.join(workDir, 'request.json');
    const resPath = path.join(workDir, 'result.json');
    fs.writeFileSync(
      reqPath,
      JSON.stringify({
        cmd: 'analyze',
        imagePath: inputPath,
        outDir: workDir,
        maxHouses: Math.max(1, Math.min(8, Number(input.maxHouses ?? 6))),
        maxTrees: Math.max(0, Math.min(16, Number(input.maxTrees ?? 12))),
        terrainSize: Math.max(24, Math.min(96, Number(input.terrainSize ?? 48))),
        segments: Math.max(16, Math.min(48, Number(input.segments ?? 48))),
        waterLevel: Number(input.waterLevel ?? -0.35),
        allowUnseenFallbacks: Boolean(input.allowUnseenFallbacks ?? false),
      }),
      'utf8'
    );

    execFileSync(tools.pythonExe, [workerScript, '--input', reqPath, '--output', resPath], {
      encoding: 'utf8',
      timeout: 60000,
      windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });

    const raw = JSON.parse(fs.readFileSync(resPath, 'utf8'));
    if (!raw.ok) {
      throw new HttpError(500, `World3D analyze failed: ${raw.error || 'unknown error'}`);
    }

    return {
      ok: true,
      engine: raw.engine,
      sourceSize: raw.sourceSize,
      perspective: raw.perspective,
      perspectiveConfidence: raw.perspectiveConfidence,
      depthMethod: raw.depthMethod,
      depthLimitationNote: raw.depthLimitationNote,
      groundPolicy: raw.groundPolicy,
      coverage: raw.coverage,
      spatialSummary: raw.spatialSummary,
      cleanGroundAlbedoBase64: fileToBase64(raw.cleanGroundAlbedoPath),
      previewOverlayBase64: fileToBase64(raw.previewOverlayPath),
      terrain3d: {
        size: raw.terrain3d.size,
        segments: raw.terrain3d.segments,
        heights: raw.terrain3d.heights,
        baseColor: '#4D7C46',
        peakColor: '#CBD5E1',
        seed: 2026,
        waterLevel: raw.terrain3d.waterLevel,
      },
      objects: raw.objects,
      spawnPoint: raw.spawnPoint,
      localTools: {
        pythonExe: tools.pythonExe,
        blenderExe: tools.blenderExe,
      },
    };
  }

  private tryGenerateBlenderHouse(
    projectId: string,
    obj: World3DPlannedObject,
    tools: ReturnType<typeof resolveLocalToolPaths>
  ): { relativePath: string; provenance: World3DProvenance; reason: string } | null {
    const scriptPath = path.join(this.rootDir, 'scripts', 'blender_building_worker.py');
    if (!tools.blenderExe || !fs.existsSync(scriptPath)) return null;
    try {
      const tmpDir = path.join(tools.cacheDir, 'world3d-tmp', 'blender-houses');
      fs.mkdirSync(tmpDir, { recursive: true });
      const safeKey = obj.id.replace(/[^a-zA-Z0-9_-]/g, '');
      const specPath = path.join(tmpDir, `${safeKey}_spec.json`);
      const outGlb = path.join(tmpDir, `${safeKey}.glb`);
      fs.writeFileSync(
        specPath,
        JSON.stringify({
          wallHex: obj.wallHex || '#D7C6AC',
          roofHex: obj.roofHex || '#8C4A32',
          floors: 1,
          isShop: false,
        }),
        'utf8'
      );
      execFileSync(
        tools.blenderExe,
        ['--background', '--python', scriptPath, '--', specPath, outGlb],
        {
          encoding: 'utf8',
          timeout: 60000,
          windowsHide: true,
        }
      );
      if (!fs.existsSync(outGlb)) return null;
      const glbBuf = fs.readFileSync(outGlb);
      const imported = this.assetService.importProjectAsset(projectId, {
        name: obj.label || `House_${safeKey}`,
        fileName: `reconstructed_${safeKey}.glb`,
        dataBase64: glbBuf.toString('base64'),
        category: 'model',
        source: 'Blender Procedural Architectural Reconstructor',
        license: 'Project Generated (MIT)',
        tags: ['world3d', 'house', 'PROCEDURAL_APPROXIMATION'],
      });
      return {
        relativePath: imported.asset.relativePath,
        provenance: 'PROCEDURAL_APPROXIMATION',
        reason: 'Generated multi-part 3D house GLB in Blender matched to extracted image palette.',
      };
    } catch (err) {
      this.studioDb.addLog(
        'warn',
        'world3d',
        `Blender house generation failed for ${obj.id}: ${err instanceof Error ? err.message : String(err)}`
      );
      return null;
    }
  }

  private generateStylizedAssetBatch(
    projectId: string,
    objects: World3DPlannedObject[],
    tools: ReturnType<typeof resolveLocalToolPaths>
  ): Map<string, { relativePath: string; provenance: World3DProvenance; reason: string }> {
    const outMap = new Map<string, { relativePath: string; provenance: World3DProvenance; reason: string }>();
    const scriptPath = path.join(this.rootDir, 'scripts', 'blender_world3d_assets_worker.py');
    if (!tools.blenderExe || !fs.existsSync(scriptPath)) return outMap;

    const tmpDir = path.join(tools.cacheDir, 'world3d-tmp', 'blender-batch-cp03');
    fs.mkdirSync(tmpDir, { recursive: true });

    const manifestItems: Array<Record<string, unknown>> = [];
    const pendingKeyByObjId = new Map<string, string>();
    const keyToOut = new Map<string, { outGlb: string; label: string; reason: string; tags: string[] }>();

    for (const obj of objects) {
      if (obj.include === false) continue;
      if (obj.type === 'house') {
        const arch = obj.archetype || 'gabled_cottage';
        const seed = Number(obj.seed ?? 101);
        const key = `house_${obj.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
        const outGlb = path.join(tmpDir, `${key}.glb`);
        manifestItems.push({
          kind: 'house',
          archetype: arch,
          seed,
          wallHex: obj.wallHex || '#E4D5BC',
          roofHex: obj.roofHex || '#8C4A32',
          outGlb,
        });
        keyToOut.set(key, {
          outGlb,
          label: obj.label || `House_${arch}`,
          reason: `Blender stylized procedural ${arch} (seed ${seed}) matched to extracted palette.`,
          tags: ['world3d', 'house', arch, 'PROCEDURAL_APPROXIMATION'],
        });
        pendingKeyByObjId.set(obj.id, key);
      } else if (obj.type === 'tree') {
        const variant = obj.variant === 'pine' ? 'pine' : 'oak';
        const seed = Number(obj.seed ?? 101);
        const key = `tree_${variant}_${seed}`;
        if (!keyToOut.has(key)) {
          const outGlb = path.join(tmpDir, `${key}.glb`);
          manifestItems.push({ kind: 'tree', variant, seed, outGlb });
          keyToOut.set(key, {
            outGlb,
            label: `Stylized_${variant}_${seed}`,
            reason: `Blender seeded stylized ${variant} tree (multi-branch/frond, seed ${seed}).`,
            tags: ['world3d', 'tree', variant, 'PROCEDURAL_APPROXIMATION'],
          });
        }
        pendingKeyByObjId.set(obj.id, key);
      } else if (obj.type === 'bridge') {
        const style = obj.style === 'timber_plank' ? 'timber_plank' : 'stone_arch';
        const key = `bridge_${style}`;
        if (!keyToOut.has(key)) {
          const outGlb = path.join(tmpDir, `${key}.glb`);
          manifestItems.push({ kind: 'bridge', style, outGlb });
          keyToOut.set(key, {
            outGlb,
            label: `Stylized_Bridge_${style}`,
            reason: `Blender stylized ${style} bridge with approach ramps and lanterns.`,
            tags: ['world3d', 'bridge', style, 'PROCEDURAL_APPROXIMATION'],
          });
        }
        pendingKeyByObjId.set(obj.id, key);
      } else if (obj.type === 'wall') {
        const key = 'wall_stone_rampart';
        if (!keyToOut.has(key)) {
          const outGlb = path.join(tmpDir, `${key}.glb`);
          manifestItems.push({ kind: 'wall', length: 5.2, height: 2.8, outGlb });
          keyToOut.set(key, {
            outGlb,
            label: 'Stylized_Stone_Wall',
            reason: 'Blender merged stone rampart wall segment.',
            tags: ['world3d', 'wall', 'PROCEDURAL_APPROXIMATION'],
          });
        }
        pendingKeyByObjId.set(obj.id, key);
      }
    }

    if (manifestItems.length === 0) return outMap;

    try {
      const manifestPath = path.join(tmpDir, `manifest_${crypto.randomUUID().slice(0, 8)}.json`);
      fs.writeFileSync(manifestPath, JSON.stringify({ items: manifestItems }), 'utf8');
      execFileSync(
        tools.blenderExe,
        ['--background', '--python', scriptPath, '--', manifestPath],
        { encoding: 'utf8', timeout: 60000, windowsHide: true }
      );

      const importedByKey = new Map<string, string>();
      for (const [key, meta] of keyToOut.entries()) {
        if (!fs.existsSync(meta.outGlb)) continue;
        const glbBuf = fs.readFileSync(meta.outGlb);
        const imported = this.assetService.importProjectAsset(projectId, {
          name: meta.label,
          fileName: `reconstructed_${key}.glb`,
          dataBase64: glbBuf.toString('base64'),
          category: 'model',
          source: 'Blender Stylized World3D Generator (CP03)',
          license: 'Project Generated (MIT)',
          tags: meta.tags,
        });
        importedByKey.set(key, imported.asset.relativePath);
      }

      for (const [objId, key] of pendingKeyByObjId.entries()) {
        const rel = importedByKey.get(key);
        const meta = keyToOut.get(key);
        if (rel && meta) {
          outMap.set(objId, {
            relativePath: rel,
            provenance: 'PROCEDURAL_APPROXIMATION',
            reason: meta.reason,
          });
        }
      }
    } catch (err) {
      this.studioDb.addLog(
        'warn',
        'world3d',
        `Blender CP03 batch generation failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
    return outMap;
  }

  build3DSceneFromPlan(input: World3DBuildInput): {
    project: ReturnType<ProjectService['openProject']>;
    scene: SceneDefinition;
    cleanGroundAlbedoUrl: string;
    provenanceManifest: World3DProvenanceEntry[];
    warnings: string[];
  } {
    if (!input.confirmed) {
      throw new HttpError(400, 'กรุณายืนยัน Preview Overlay ก่อนสร้างฉาก 3D');
    }
    const safeProjectId = assertSafeId(input.projectId, 'proj');
    const allowFallback = input.allowBuiltinFallback ?? true;
    const tools = resolveLocalToolPaths(this.rootDir);

    const project = this.projectService.openProject(safeProjectId);
    const targetScene =
      project.scenes.find((s) => s.id === project.activeSceneId) ?? project.scenes[0];
    if (!targetScene) {
      throw new HttpError(404, 'ไม่พบฉากในโปรเจกต์');
    }

    try {
      this.backupService.createBackup(safeProjectId, 'pre-world3d-reconstruct');
    } catch {
      // non-fatal backup notice
    }

    // 1. Save CLEAN procedural ground albedo PNG as project asset (NO raw map paste!)
    const { buf: groundBuf } = decodeImageBase64(input.cleanGroundAlbedoBase64);
    const groundImport = this.assetService.importProjectAsset(safeProjectId, {
      name: 'Clean_Ground_Albedo',
      fileName: 'world3d_clean_ground_albedo.png',
      dataBase64: groundBuf.toString('base64'),
      category: 'image',
      source: 'World3D Clean Ground Synthesizer',
      license: 'Project Generated (MIT)',
      tags: ['world3d', 'terrain', 'clean_ground'],
    });
    const cleanGroundUrl = groundImport.asset.relativePath;

    const waterLevel = Number(input.terrain3d.waterLevel ?? -0.35);
    const terrain3d: Terrain3D = {
      size: Number(input.terrain3d.size || 48),
      segments: Number(input.terrain3d.segments || 32),
      heights: input.terrain3d.heights,
      baseColor: input.terrain3d.baseColor || '#4D7C46',
      peakColor: input.terrain3d.peakColor || '#CBD5E1',
      seed: Number(input.terrain3d.seed ?? 2026),
      albedoTextureUrl: cleanGroundUrl,
    };

    const entities: SceneEntity[] = [];
    const provenanceManifest: World3DProvenanceEntry[] = [];
    const warnings: string[] = [];

    // 1b. Single-invocation batched Blender stylized asset generation (houses, seeded trees, bridge)
    const batchAssets = this.generateStylizedAssetBatch(safeProjectId, input.objects, tools);

    // 2. Build independent, editable, grounded 3D objects
    for (const obj of input.objects) {
      if (obj.include === false) continue;

      const groundY = sampleTerrainHeightAt(terrain3d, obj.position.x, obj.position.z);
      let modelUrl = '';
      let provenance: World3DProvenance = 'BUILTIN_FALLBACK';
      let fallbackReason: string | undefined;
      let yPos = groundY;
      let tag = 'World3DReconstructed';

      const batchEntry = batchAssets.get(obj.id);
      if (obj.type === 'house') {
        if (batchEntry) {
          modelUrl = batchEntry.relativePath;
          provenance = batchEntry.provenance;
          fallbackReason = batchEntry.reason;
        } else {
          const blenderRes = this.tryGenerateBlenderHouse(safeProjectId, obj, tools);
          if (blenderRes) {
            modelUrl = blenderRes.relativePath;
            provenance = blenderRes.provenance;
            fallbackReason = blenderRes.reason;
          } else if (allowFallback) {
            modelUrl = '/builtin-models/fantasy_cottage.glb';
            provenance = 'BUILTIN_FALLBACK';
            fallbackReason = 'Blender unavailable or failed; using built-in fantasy_cottage.glb with user opt-in.';
            warnings.push(`${obj.label}: ${fallbackReason}`);
          } else {
            throw new HttpError(
              503,
              `ไม่สามารถสร้างโมเดลบ้าน ${obj.label} ด้วย Blender และไม่อนุญาต BUILTIN_FALLBACK`
            );
          }
        }
        // Slight sink so stone foundation plinth always kisses uneven terrain cleanly
        yPos = groundY - 0.12;
      } else if (obj.type === 'tree') {
        if (batchEntry) {
          modelUrl = batchEntry.relativePath;
          provenance = batchEntry.provenance;
          fallbackReason = batchEntry.reason;
        } else {
          modelUrl =
            obj.variant === 'pine'
              ? '/builtin-models/pine_tree_3d.glb'
              : '/builtin-models/oak_tree_3d.glb';
          provenance = 'BUILTIN_FALLBACK';
          fallbackReason = 'Blender unavailable; using built-in stylized tree GLB.';
        }
        yPos = groundY - 0.08;
      } else if (obj.type === 'bridge') {
        if (batchEntry) {
          modelUrl = batchEntry.relativePath;
          provenance = batchEntry.provenance;
          fallbackReason = batchEntry.reason;
        } else {
          modelUrl = '/builtin-models/arch_bridge_3d.glb';
          provenance = 'BUILTIN_FALLBACK';
          fallbackReason = 'Blender unavailable; using built-in arch_bridge_3d.glb with walkable deck collider.';
        }
        tag = 'walkable_deck';
        yPos = Math.max(groundY, waterLevel + 0.10);
      } else if (obj.type === 'wall') {
        if (batchEntry) {
          modelUrl = batchEntry.relativePath;
          provenance = batchEntry.provenance;
          fallbackReason = batchEntry.reason;
        } else {
          modelUrl = '/builtin-models/wooden_fence_3d.glb';
          provenance = 'BUILTIN_FALLBACK';
          fallbackReason = 'Blender unavailable; using built-in wooden_fence_3d.glb.';
        }
        yPos = groundY - 0.08;
      } else if (obj.type === 'rock') {
        modelUrl = '/builtin-models/mossy_boulder_3d.glb';
        provenance = 'BUILTIN_FALLBACK';
        fallbackReason = 'Using built-in mossy_boulder_3d.glb.';
        yPos = groundY - 0.05;
      } else if (obj.type === 'mountain') {
        modelUrl = '/builtin-models/mountain_peak_3d.glb';
        provenance = 'BUILTIN_FALLBACK';
        fallbackReason = 'Using built-in mountain_peak_3d.glb framing northern ridge.';
        yPos = groundY - 0.5;
      } else if (obj.type === 'well') {
        modelUrl = '/builtin-models/stone_well_3d.glb';
        provenance = 'BUILTIN_FALLBACK';
        fallbackReason = 'Using built-in stone_well_3d.glb roadside accent.';
        yPos = groundY - 0.05;
      } else if (obj.type === 'lantern') {
        modelUrl = '/builtin-models/street_lantern_3d.glb';
        provenance = 'BUILTIN_FALLBACK';
        fallbackReason = 'Using built-in street_lantern_3d.glb roadside accent.';
        yPos = groundY - 0.04;
      } else if (obj.type === 'wall') {
        if (batchEntry) {
          modelUrl = batchEntry.relativePath;
          provenance = batchEntry.provenance;
          fallbackReason = batchEntry.reason;
        } else {
          modelUrl = '/builtin-models/wooden_fence_3d.glb';
          provenance = 'BUILTIN_FALLBACK';
          fallbackReason = 'Blender unavailable; using built-in wooden_fence_3d.glb.';
        }
        yPos = groundY - 0.08;
      } else {
        modelUrl = '/builtin-models/wooden_fence_3d.glb';
        provenance = 'BUILTIN_FALLBACK';
        fallbackReason = 'Using built-in wooden_fence_3d.glb.';
        yPos = groundY - 0.02;
      }

      const entityId = makeStableId('ent');
      const isBridge = obj.type === 'bridge';
      entities.push({
        id: entityId,
        name: obj.label || `Obj_${obj.type}`,
        kind: 'mesh_3d',
        tag,
        visible: true,
        locked: false,
        color: isBridge ? '#94A3B8' : '#E2E8F0',
        position: {
          x: Number(obj.position.x.toFixed(2)),
          y: Number(yPos.toFixed(3)),
          z: Number(obj.position.z.toFixed(2)),
        },
        rotation: {
          x: Number((obj.rotation?.x ?? 0).toFixed(1)),
          y: Number((obj.rotation?.y ?? 0).toFixed(1)),
          z: Number((obj.rotation?.z ?? 0).toFixed(1)),
        },
        scale: {
          x: Number((obj.scale?.x ?? 1).toFixed(2)),
          y: Number((obj.scale?.y ?? 1).toFixed(2)),
          z: Number((obj.scale?.z ?? 1).toFixed(2)),
        },
        width: 1,
        height: 1,
        zIndex: 0,
        groupId: null,
        parentId: null,
        components: {
          meshRenderer: {
            primitive: 'box',
            modelUrl,
            castShadow: true,
            receiveShadow: true,
          },
          material3d: {
            color: '#FFFFFF',
            roughness: 0.72,
            metalness: 0.06,
            emissive: '#000000',
            emissiveIntensity: 0,
            opacity: 1,
          },
          ...(obj.collider !== false
            ? {
                collider3d: {
                  shape: 'box',
                  isTrigger: false,
                  size: isBridge
                    ? { x: 3.6, y: 0.35, z: 7.2 }
                    : obj.type === 'house'
                      ? { x: 3.9, y: 3.2, z: 3.4 }
                      : obj.type === 'tree'
                        ? { x: 0.9, y: 2.8, z: 0.9 }
                        : { x: 1.6, y: 1.2, z: 1.6 },
                  radius: 0.6,
                  height: 1.0,
                },
                rigidbody3d: {
                  bodyType: 'static',
                  mass: 1,
                  useGravity: false,
                  friction: 0.85,
                  restitution: 0.0,
                  lockRotations: true,
                },
              }
            : {}),
        },
        properties: {
          world3dReconstructed: true,
          objectType: obj.type,
          provenance,
          fallbackReason: fallbackReason ?? '',
          walkableDeck: Boolean(isBridge),
          detectedInImage: Boolean(obj.detectedInImage ?? true),
          ...(isBridge && obj.bankA ? { bankAJson: JSON.stringify(obj.bankA) } : {}),
          ...(isBridge && obj.bankB ? { bankBJson: JSON.stringify(obj.bankB) } : {}),
        },
      });

      provenanceManifest.push({
        entityId,
        name: obj.label || `Obj_${obj.type}`,
        type: obj.type,
        modelUrl,
        provenance,
        fallbackReason,
      });
    }

    // 3. Spawn playable 3D character facing bridge/village
    const sx = Number(input.spawnPoint.x ?? 0);
    const sz = Number(input.spawnPoint.z ?? 6);
    const sGround = sampleTerrainHeightAt(terrain3d, sx, sz);
    const playerId = makeStableId('ent');
    entities.push({
      id: playerId,
      name: 'Player_Hero',
      kind: 'player',
      tag: 'Player',
      visible: true,
      locked: false,
      color: '#38BDF8',
      position: { x: Number(sx.toFixed(2)), y: Number((Math.max(sGround, 0) + 0.9).toFixed(3)), z: Number(sz.toFixed(2)) },
      rotation: { x: 0, y: Number((input.spawnPoint.facingYDeg ?? 0).toFixed(1)), z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      width: 1,
      height: 1,
      zIndex: 10,
      groupId: null,
      parentId: null,
      components: {
        meshRenderer: {
          primitive: 'cylinder',
          modelUrl: '/builtin-models/hero_adventurer_3d.glb',
          castShadow: true,
          receiveShadow: true,
        },
        material3d: {
          color: '#38BDF8',
          roughness: 0.5,
          metalness: 0.1,
          emissive: '#000000',
          emissiveIntensity: 0,
          opacity: 1,
        },
        collider3d: {
          shape: 'capsule',
          isTrigger: false,
          size: { x: 0.5, y: 1.6, z: 0.5 },
          radius: 0.38,
          height: 1.6,
        },
        rigidbody3d: {
          bodyType: 'dynamic',
          mass: 1,
          useGravity: true,
          friction: 0.5,
          restitution: 0.0,
          lockRotations: true,
        },
        characterController3d: {
          moveSpeed: 6.5,
          runMultiplier: 1.4,
          jumpForce: 7.5,
          cameraMode: 'third_person',
          interactRange: 3.5,
        },
        health: { current: 100, max: 100, invulnerableMs: 600 },
      },
      properties: {
        provenance: 'BUILTIN_FALLBACK',
        fallbackReason: 'Built-in playable hero_adventurer_3d.glb character.',
      },
    });

    const builtScene: SceneDefinition = {
      ...targetScene,
      name: input.sceneName || 'World3D_Reconstructed_CP01',
      dimension: '3D',
      gravity: -9.81,
      showGrid: false,
      backgroundColor: '#84CEF6',
      tilemap2d: undefined,
      terrain3d,
      environment3d: {
        skyColor: '#84CEF6',
        horizonColor: '#D4EEFC',
        fogEnabled: true,
        fogColor: '#CDE8FA',
        fogNear: 34,
        fogFar: 112,
        ambientColor: '#DDE8F5',
        ambientIntensity: 0.40,
        sunColor: '#FFF0CF',
        sunIntensity: 1.75,
        sunPosition: { x: 26, y: 30, z: 16 },
        shadowsEnabled: true,
        waterEnabled: true,
        waterLevel,
      },
      visualQuality: {
        lightingEnabled: true,
        shadowsEnabled: true,
        particlesEnabled: true,
        parallaxEnabled: false,
        waterShimmer: true,
        cameraShake: false,
        pixelPerfect: false,
        toneMapping: 'aces',
        bloomStrength: 0.15,
        fogDensity: 0.01,
        dayNightSpeed: 0,
      },
      entities,
    };

    const latest = this.projectService.openProject(safeProjectId);
    latest.dimension = '3D';
    latest.scenes = latest.scenes.map((s) => (s.id === builtScene.id ? builtScene : s));
    latest.activeSceneId = builtScene.id;
    const saved = this.projectService.saveProject(safeProjectId, latest, { skipAutoBackup: true });

    this.studioDb.addLog(
      'info',
      'world3d',
      `สร้างฉาก 3D Reconstruction สำเร็จ: ${entities.length} วัตถุ, ground=${cleanGroundUrl}`,
      { projectId: safeProjectId, depthMethod: input.depthMethod }
    );

    return {
      project: saved,
      scene: builtScene,
      cleanGroundAlbedoUrl: cleanGroundUrl,
      provenanceManifest,
      warnings,
    };
  }
}
