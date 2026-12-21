import fs from 'node:fs';
import path from 'node:path';
import {
  ColorClassificationRule,
  ImageStyleHint,
  ImageWorldAnalysisResult,
  ImageWorldMode,
  RgbaImageGrid,
  SemanticCellClass,
  analyzeRgbaImageGrid,
  applyManualGridEdit,
  buildPlayableSceneFromImageAnalysis,
  expandSceneFromEdges,
  linkTwoScenesWithPortals,
} from '../../src/shared/world/imageToWorldEngine.js';
import type { StudioDatabase } from '../db/sqliteDb.js';
import { HttpError, assertSafeId } from '../security/pathGuard.js';
import type { AssetService } from './assetService.js';
import type { BackupService } from './backupService.js';
import type { ConcurrencyLockService } from './concurrencyLockService.js';
import { decodeImageBufferToRgba } from './imageDecoderService.js';
import { probeLocalVisionModels } from './localVisionModelProbe.js';
import type { ProjectService } from './projectService.js';

const MAX_RAW_IMAGE_BYTES = 5 * 1024 * 1024;

function detectSafeRasterMime(buf: Buffer): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function decodeValidatedBase64Image(rawBase64: string): { buf: Buffer; mimeType: 'image/png' | 'image/jpeg' | 'image/webp' } {
  const clean = rawBase64.replace(/^data:[^;]+;base64,/, '');
  const buf = Buffer.from(clean, 'base64');
  if (buf.length < 16 || buf.length > MAX_RAW_IMAGE_BYTES) {
    throw new HttpError(400, 'ขนาดไฟล์ภาพไม่ถูกต้อง (ต้องอยู่ระหว่าง 16 bytes - 5 MB)');
  }
  const mimeType = detectSafeRasterMime(buf);
  if (!mimeType) {
    throw new HttpError(400, 'รองรับเฉพาะไฟล์ภาพ PNG, JPEG หรือ WEBP ที่ถูกต้องเท่านั้น');
  }
  return { buf, mimeType };
}

export class ImageToWorldService {
  constructor(
    private readonly studioDb: StudioDatabase,
    private readonly projectService: ProjectService,
    private readonly assetService: AssetService,
    private readonly backupService: BackupService,
    private readonly lockService: ConcurrencyLockService
  ) {}

  getVisionModels() {
    return probeLocalVisionModels();
  }

  private async loadRgbaFromProjectAssetOrBase64(input: {
    projectId: string;
    assetId?: string;
    imageBase64?: string;
  }): Promise<{ grid: RgbaImageGrid; assetUrl: string }> {
    const safeProjectId = assertSafeId(input.projectId, 'proj_');
    if (input.assetId) {
      const proj = this.projectService.openProject(safeProjectId);
      const asset = proj.assets.find((a) => a.id === input.assetId);
      if (!asset) throw new HttpError(404, `ไม่พบ Asset ภาพ ${input.assetId}`);
      const { buffer, mimeType } = this.assetService.readProjectAssetFile(safeProjectId, path.basename(asset.relativePath));
      const grid = await decodeImageBufferToRgba(buffer, mimeType);
      return { grid, assetUrl: asset.relativePath };
    }

    if (input.imageBase64) {
      const { buf, mimeType } = decodeValidatedBase64Image(input.imageBase64);
      const grid = await decodeImageBufferToRgba(buf, mimeType);
      return { grid, assetUrl: '' };
    }

    throw new HttpError(400, 'กรุณาระบุ assetId หรือ imageBase64 ของภาพต้นฉบับ');
  }

  async importWorldImage(input: {
    projectId: string;
    name: string;
    fileName: string;
    dataBase64: string;
    agentId?: string;
  }) {
    const safeProjectId = assertSafeId(input.projectId, 'proj_');
    this.lockService.assertCanMutate(safeProjectId, input.agentId || 'ui_studio');
    return this.assetService.importProjectAsset(safeProjectId, {
      name: input.name,
      category: 'image',
      fileName: input.fileName,
      dataBase64: input.dataBase64,
      license: 'User Provided / Image-to-World Source',
      source: 'Image to Playable World',
    });
  }

  async analyzeImage(input: {
    projectId: string;
    assetId?: string;
    imageBase64?: string;
    extraImageBase64s?: string[];
    styleHint?: ImageStyleHint;
    cols?: number;
    rows?: number;
    colorRules?: ColorClassificationRule[];
  }): Promise<{ analysis: ImageWorldAnalysisResult; assetUrl: string }> {
    const { grid, assetUrl } = await this.loadRgbaFromProjectAssetOrBase64(input);
    const extraViewGrids: RgbaImageGrid[] = [];
    if (Array.isArray(input.extraImageBase64s)) {
      for (const extra of input.extraImageBase64s.slice(0, 3)) {
        const { buf, mimeType } = decodeValidatedBase64Image(extra);
        extraViewGrids.push(await decodeImageBufferToRgba(buf, mimeType));
      }
    }

    const analysis = analyzeRgbaImageGrid(grid, {
      cols: input.cols,
      rows: input.rows,
      styleHint: input.styleHint,
      extraViewGrids,
      colorRules: input.colorRules,
    });
    return { analysis, assetUrl };
  }

  async generateWorldFromImage(input: {
    projectId: string;
    sceneId?: string;
    mode: ImageWorldMode;
    assetId?: string;
    imageBase64?: string;
    fileName?: string;
    extraImageBase64s?: string[];
    styleHint?: ImageStyleHint;
    colorRules?: ColorClassificationRule[];
    manualEdits?: Array<{ col: number; row: number; walkable?: boolean; cls?: SemanticCellClass; depthDelta?: number }>;
    agentId?: string;
    expectedRevision?: number;
  }) {
    const safeProjectId = assertSafeId(input.projectId, 'proj_');
    this.lockService.assertCanMutate(safeProjectId, input.agentId || 'ui_studio', {
      sceneId: input.sceneId,
      expectedRevision: input.expectedRevision,
    });

    let resolvedAssetId = input.assetId;
    let sourceImageUrl = '';
    if (!resolvedAssetId && input.imageBase64) {
      const imported = await this.importWorldImage({
        projectId: safeProjectId,
        name: `WorldSource_${Date.now()}`,
        fileName: input.fileName || 'world-source.png',
        dataBase64: input.imageBase64,
      });
      resolvedAssetId = imported.asset.id;
      sourceImageUrl = imported.asset.relativePath;
    }

    const { analysis: rawAnalysis, assetUrl } = await this.analyzeImage({
      projectId: safeProjectId,
      assetId: resolvedAssetId,
      imageBase64: resolvedAssetId ? undefined : input.imageBase64,
      extraImageBase64s: input.extraImageBase64s,
      styleHint: input.styleHint,
      colorRules: input.colorRules,
    });
    if (!sourceImageUrl) sourceImageUrl = assetUrl;

    const analysis =
      input.manualEdits && input.manualEdits.length > 0
        ? applyManualGridEdit(rawAnalysis, input.manualEdits)
        : rawAnalysis;

    const project = this.projectService.openProject(safeProjectId);
    const targetScene =
      project.scenes.find((s) => s.id === (input.sceneId || project.activeSceneId)) ?? project.scenes[0];
    if (!targetScene) {
      throw new HttpError(404, 'ไม่พบฉากสำหรับสร้างโลกจากภาพ');
    }

    this.backupService.createBackup(safeProjectId, `ก่อนสร้างโลกจากภาพ (${input.mode})`, 'checkpoint');

    const builtScene = buildPlayableSceneFromImageAnalysis(targetScene, analysis, {
      mode: input.mode,
      sourceImageUrl,
    });

    project.dimension = input.mode;
    project.scenes = project.scenes.map((s) => (s.id === builtScene.id ? builtScene : s));
    project.activeSceneId = builtScene.id;

    const saved = this.projectService.saveProject(safeProjectId, project, {
      expectedRevision: input.expectedRevision,
      skipAutoBackup: true,
    });
    const revision = this.projectService.getProjectRevision(safeProjectId);

    this.studioDb.addLog('info', 'image-to-world', `สร้างโลก ${input.mode} จากภาพสำเร็จ (${builtScene.entities.length} วัตถุ)`, {
      projectId: safeProjectId,
      mode: input.mode,
      walkableRatio: analysis.walkableRatio,
    });

    return {
      project: saved,
      scene: builtScene,
      analysis,
      assetId: resolvedAssetId ?? null,
      sourceImageUrl,
      revision,
    };
  }

  expandWorldEdges(input: {
    projectId: string;
    sceneId?: string;
    directions: Array<'north' | 'south' | 'east' | 'west'>;
    marginPx?: number;
    agentId?: string;
    expectedRevision?: number;
  }) {
    const safeProjectId = assertSafeId(input.projectId, 'proj_');
    this.lockService.assertCanMutate(safeProjectId, input.agentId || 'ui_studio', {
      sceneId: input.sceneId,
      expectedRevision: input.expectedRevision,
    });
    const project = this.projectService.openProject(safeProjectId);
    const scene = project.scenes.find((s) => s.id === (input.sceneId || project.activeSceneId)) ?? project.scenes[0];
    if (!scene) throw new HttpError(404, 'ไม่พบฉาก');

    const expanded = expandSceneFromEdges(scene, input.directions, input.marginPx ?? 320);
    project.scenes = project.scenes.map((s) => (s.id === expanded.id ? expanded : s));
    const saved = this.projectService.saveProject(safeProjectId, project, {
      expectedRevision: input.expectedRevision,
    });
    return {
      scene: expanded,
      extrapolatedCount: expanded.entities.filter((e) => e.properties?.extrapolated === true).length,
      revision: this.projectService.getProjectRevision(safeProjectId),
      project: saved,
    };
  }

  linkScenes(input: {
    projectId: string;
    sourceSceneId: string;
    targetSceneId: string;
    labelTh?: string;
    agentId?: string;
    expectedRevision?: number;
  }) {
    const safeProjectId = assertSafeId(input.projectId, 'proj_');
    this.lockService.assertCanMutate(safeProjectId, input.agentId || 'ui_studio', { expectedRevision: input.expectedRevision });
    const project = this.projectService.openProject(safeProjectId);
    const linked = linkTwoScenesWithPortals(project, input.sourceSceneId, input.targetSceneId, input.labelTh);
    const saved = this.projectService.saveProject(safeProjectId, linked, {
      expectedRevision: input.expectedRevision,
    });
    return {
      project: saved,
      revision: this.projectService.getProjectRevision(safeProjectId),
    };
  }
}
