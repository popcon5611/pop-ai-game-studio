import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  AssetReference,
  GameProject,
  makeStableId,
} from '../../src/shared/schema/projectSchema.js';
import type { StudioDatabase } from '../db/sqliteDb.js';
import { HttpError, assertSafeChildPath, assertSafeId } from '../security/pathGuard.js';
import type { ProjectService } from './projectService.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_MODEL_BYTES = 15 * 1024 * 1024; // 15 MB

export interface ImportAssetInput {
  name: string;
  fileName: string;
  dataBase64: string;
  category?: AssetReference['category'];
  isSpriteSheet?: boolean;
  frameWidth?: number;
  frameHeight?: number;
  frameCount?: number;
  triangleCount?: number;
  vertexCount?: number;
  source?: string;
  license?: string;
  tags?: string[];
}

function detectAssetType(
  buf: Buffer,
  fileName: string
): { ext: '.png' | '.jpg' | '.webp' | '.glb' | '.gltf' | '.wav'; mimeType: string; category: AssetReference['category'] } | null {
  if (buf.length < 12) return null;

  // PNG
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: '.png', mimeType: 'image/png', category: 'image' };
  }
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: '.jpg', mimeType: 'image/jpeg', category: 'image' };
  }
  // WAV (RIFF....WAVE)
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE') {
    return { ext: '.wav', mimeType: 'audio/wav', category: 'audio' };
  }
  // WEBP
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return { ext: '.webp', mimeType: 'image/webp', category: 'image' };
  }
  // GLB: magic "glTF" (0x67 0x6C 0x54 0x46) + version 2 (uint32 LE === 2)
  if (buf.toString('ascii', 0, 4) === 'glTF' && buf.readUInt32LE(4) === 2) {
    return { ext: '.glb', mimeType: 'model/gltf-binary', category: 'model' };
  }
  // GLTF JSON (validate URIs strictly)
  if (path.extname(fileName).toLowerCase() === '.gltf') {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(buf.toString('utf8')) as Record<string, unknown>;
    } catch {
      return null;
    }
    if (!parsed || typeof parsed !== 'object' || !parsed.asset) return null;
    const validateUriList = (items: unknown) => {
      if (!Array.isArray(items)) return;
      for (const item of items) {
        const uri = (item as { uri?: unknown })?.uri;
        if (typeof uri !== 'string') continue;
        const normalized = uri.trim().toLowerCase();
        if (
          normalized.startsWith('//') ||
          normalized.includes('..') ||
          normalized.includes('\\') ||
          path.isAbsolute(uri) ||
          (/^[a-z][a-z0-9+.-]*:/.test(normalized) && !normalized.startsWith('data:'))
        ) {
          throw new HttpError(400, `GLTF มี URI ภายนอกหรือ Path ไม่ปลอดภัย: ${uri.slice(0, 60)}`);
        }
        if (normalized.startsWith('data:') && !/^data:(application\/octet-stream|application\/gltf-buffer|image\/(png|jpeg|webp));base64,/.test(normalized)) {
          throw new HttpError(400, 'GLTF data URI ประเภทนี้ไม่ได้รับอนุญาต');
        }
      }
    };
    validateUriList(parsed.buffers);
    validateUriList(parsed.images);
    return { ext: '.gltf', mimeType: 'model/gltf+json', category: 'model' };
  }

  return null;
}

function sanitizeBaseName(fileName: string): string {
  const base = path.basename(fileName, path.extname(fileName));
  const clean = base.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48);
  return clean || 'asset';
}

export class AssetService {
  constructor(
    private readonly studioDb: StudioDatabase,
    private readonly projectService: ProjectService
  ) {}

  importProjectAsset(
    projectId: string,
    input: ImportAssetInput
  ): { asset: AssetReference; project: GameProject } {
    const safeProjectId = assertSafeId(projectId, 'proj_');
    if (!input.dataBase64 || typeof input.dataBase64 !== 'string') {
      throw new HttpError(400, 'ไม่พบข้อมูลไฟล์');
    }

    const stripped = input.dataBase64.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(stripped, 'base64');
    if (buffer.length === 0) {
      throw new HttpError(400, 'ไฟล์ว่างเปล่า');
    }

    const detected = detectAssetType(buffer, input.fileName || 'asset.bin');
    if (!detected) {
      throw new HttpError(400, 'รองรับเฉพาะไฟล์ภาพ (PNG, JPG, WEBP), เสียง (WAV) และโมเดล 3D (GLB, GLTF) ที่ถูกต้องเท่านั้น');
    }

    const maxAllowed =
      detected.category === 'model'
        ? MAX_MODEL_BYTES
        : detected.category === 'audio'
          ? MAX_AUDIO_BYTES
          : MAX_IMAGE_BYTES;
    if (buffer.length > maxAllowed) {
      throw new HttpError(413, `ขนาดไฟล์เกินขีดจำกัด (${Math.round(maxAllowed / 1024 / 1024)} MB)`);
    }

    const hashSha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const assetId = makeStableId('ast');
    const safeFileName = `${sanitizeBaseName(input.fileName)}_${assetId.slice(-6)}${detected.ext}`;
    const assetsDir = assertSafeChildPath(this.studioDb.paths.projectsDir, safeProjectId, 'assets');
    fs.mkdirSync(assetsDir, { recursive: true });
    const targetPath = assertSafeChildPath(assetsDir, safeFileName);

    const tmpPath = `${targetPath}.tmp.${crypto.randomUUID()}`;
    fs.writeFileSync(tmpPath, buffer);
    fs.renameSync(tmpPath, targetPath);

    const project = this.projectService.openProject(safeProjectId);
    const asset: AssetReference = {
      id: assetId,
      name: (input.name || sanitizeBaseName(input.fileName)).trim().slice(0, 120),
      category: input.category ?? (input.isSpriteSheet ? 'animation' : detected.category),
      relativePath: `/api/v1/projects/${safeProjectId}/assets/${safeFileName}`,
      mimeType: detected.mimeType,
      isSpriteSheet: Boolean(input.isSpriteSheet),
      frameWidth: input.isSpriteSheet ? Math.max(8, Number(input.frameWidth) || 32) : undefined,
      frameHeight: input.isSpriteSheet ? Math.max(8, Number(input.frameHeight) || 32) : undefined,
      frameCount: input.isSpriteSheet ? Math.max(1, Number(input.frameCount) || 4) : 1,
      hashSha256,
      triangleCount: input.triangleCount,
      vertexCount: input.vertexCount,
      source: (input.source ?? 'User Import').trim().slice(0, 120) || 'User Import',
      license: (input.license ?? 'User Owned / Custom').trim().slice(0, 120) || 'User Owned',
      tags: Array.isArray(input.tags)
        ? input.tags.slice(0, 12)
        : detected.category === 'model'
          ? ['custom', '3d', 'model']
          : detected.category === 'audio'
            ? ['custom', 'audio', 'wav']
            : ['custom', '2d'],
    };

    const updated = this.projectService.saveProject(safeProjectId, {
      ...project,
      assets: [...project.assets, asset],
    });

    this.studioDb.addLog('info', 'asset', `นำเข้า Asset "${asset.name}" (${detected.mimeType})`, {
      projectId: safeProjectId,
      assetId: asset.id,
    });

    return { asset, project: updated };
  }

  reuseAssetAcrossProjects(
    targetProjectId: string,
    sourceProjectId: string,
    sourceAssetId: string
  ): { asset: AssetReference; project: GameProject } {
    const safeTargetId = assertSafeId(targetProjectId, 'proj_');
    const safeSourceId = assertSafeId(sourceProjectId, 'proj_');
    const safeAssetId = assertSafeId(sourceAssetId, 'ast_');

    const sourceProj = this.projectService.openProject(safeSourceId);
    const sourceAsset = sourceProj.assets.find((a) => a.id === safeAssetId);
    if (!sourceAsset) {
      throw new HttpError(404, `ไม่พบ Asset ${safeAssetId} ในโปรเจกต์ต้นทาง`);
    }

    const srcFileName = path.basename(sourceAsset.relativePath);
    const srcFilePath = assertSafeChildPath(this.studioDb.paths.projectsDir, safeSourceId, 'assets', srcFileName);
    if (!fs.existsSync(srcFilePath)) {
      throw new HttpError(404, 'ไม่พบไฟล์ Asset ต้นทางบนดิสก์');
    }

    const buffer = fs.readFileSync(srcFilePath);
    return this.importProjectAsset(safeTargetId, {
      name: sourceAsset.name,
      fileName: srcFileName,
      dataBase64: buffer.toString('base64'),
      category: sourceAsset.category,
      isSpriteSheet: sourceAsset.isSpriteSheet,
      frameWidth: sourceAsset.frameWidth,
      frameHeight: sourceAsset.frameHeight,
      frameCount: sourceAsset.frameCount,
      triangleCount: sourceAsset.triangleCount,
      vertexCount: sourceAsset.vertexCount,
      source: `Reused from ${sourceProj.name}`,
      license: sourceAsset.license,
      tags: sourceAsset.tags,
    });
  }

  readProjectAssetFile(projectId: string, fileName: string): { buffer: Buffer; mimeType: string } {
    const safeProjectId = assertSafeId(projectId, 'proj_');
    const cleanFile = path.basename(fileName);
    if (!cleanFile || cleanFile === '.' || cleanFile === '..') {
      throw new HttpError(400, 'ชื่อไฟล์ Asset ไม่ถูกต้อง');
    }
    const assetPath = assertSafeChildPath(this.studioDb.paths.projectsDir, safeProjectId, 'assets', cleanFile);
    if (!fs.existsSync(assetPath) || !fs.statSync(assetPath).isFile()) {
      throw new HttpError(404, `ไม่พบไฟล์ Asset: ${cleanFile}`);
    }
    const ext = path.extname(cleanFile).toLowerCase();
    const mimeType =
      ext === '.png'
        ? 'image/png'
        : ext === '.jpg' || ext === '.jpeg'
        ? 'image/jpeg'
        : ext === '.webp'
        ? 'image/webp'
        : ext === '.glb'
        ? 'model/gltf-binary'
        : ext === '.gltf'
        ? 'model/gltf+json'
        : ext === '.wav'
        ? 'audio/wav'
        : 'application/octet-stream';

    return { buffer: fs.readFileSync(assetPath), mimeType };
  }

  deleteProjectAsset(projectId: string, assetId: string): GameProject {
    const safeProjectId = assertSafeId(projectId, 'proj_');
    const safeAssetId = assertSafeId(assetId, 'ast_');
    const project = this.projectService.openProject(safeProjectId);
    const target = project.assets.find((a) => a.id === safeAssetId);
    if (!target) {
      throw new HttpError(404, `ไม่พบ Asset ${safeAssetId}`);
    }

    // Dependency protection: prevent deleting referenced assets (including scene audio)
    const isReferenced = project.scenes.some(
      (sc) =>
        sc.audio?.bgmAssetId === safeAssetId ||
        sc.audio?.bgmUrl === target.relativePath ||
        Object.values(sc.audio?.sfxMap ?? {}).includes(target.relativePath) ||
        sc.entities.some(
          (e) =>
            e.components.spriteRenderer?.assetId === safeAssetId ||
            e.components.spriteRenderer?.textureUrl === target.relativePath ||
            e.components.meshRenderer?.assetId === safeAssetId ||
            e.components.meshRenderer?.modelUrl === target.relativePath ||
            e.components.material3d?.textureUrl === target.relativePath
        )
    );
    if (isReferenced) {
      throw new HttpError(409, `ไม่สามารถลบ Asset "${target.name}" ได้ เนื่องจากกำลังถูกใช้งานอยู่ในฉาก`);
    }

    const fileName = path.basename(target.relativePath);
    const assetPath = assertSafeChildPath(this.studioDb.paths.projectsDir, safeProjectId, 'assets', fileName);
    if (fs.existsSync(assetPath)) {
      fs.unlinkSync(assetPath);
    }

    return this.projectService.saveProject(safeProjectId, {
      ...project,
      assets: project.assets.filter((a) => a.id !== safeAssetId),
    });
  }
}
