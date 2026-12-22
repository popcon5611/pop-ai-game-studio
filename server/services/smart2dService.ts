import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  type SceneDefinition,
  type SceneEntity,
  makeStableId,
} from '../../src/shared/schema/projectSchema.js';
import type { StudioDatabase } from '../db/sqliteDb.js';
import { HttpError, assertSafeId } from '../security/pathGuard.js';
import type { AssetService } from './assetService.js';
import type { BackupService } from './backupService.js';
import type { ProjectService } from './projectService.js';

export type Smart2DPerspective = 'side_view' | 'top_down' | 'isometric';

export interface Smart2DRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Smart2DObjectRegion {
  id: string;
  label: string;
  type: 'tree' | 'house' | 'lamp_post' | 'wall' | 'water' | 'bridge' | 'cliff' | 'road' | 'ground' | 'walkable' | 'prop';
  bbox: Smart2DRect;
  polygon: Array<[number, number]>;
  colliderPolygon?: Array<[number, number]> | null;
  occlusionPolygon?: Array<[number, number]> | null;
  colliderRect: Smart2DRect | null;
  occlusionRect: Smart2DRect | null;
  anchorYRatio: number;
  walkable: boolean;
  confidence?: number;
}

/** Pure-TS scanline rasterizer: converts a polygon into tight non-overlapping horizontal collider strips. */
function rasterizePolygonToStrips(polygon: Array<[number, number]>, stripH = 18): Smart2DRect[] {
  if (polygon.length < 3) return [];
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, y] of polygon) {
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const strips: Smart2DRect[] = [];
  for (let y = Math.floor(minY); y < Math.ceil(maxY); y += stripH) {
    const sy = y + stripH * 0.5;
    const xs: number[] = [];
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const [xi, yi] = polygon[i];
      const [xj, yj] = polygon[j];
      if ((yi > sy) !== (yj > sy)) {
        const ix = xi + ((sy - yi) * (xj - xi)) / (yj - yi);
        xs.push(ix);
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const x0 = Math.round(xs[k]);
      const x1 = Math.round(xs[k + 1]);
      if (x1 - x0 >= 10) {
        strips.push({ x: x0, y, w: x1 - x0, h: Math.min(stripH, Math.ceil(maxY) - y) });
      }
    }
  }
  return strips;
}

export interface Smart2DExtractedLayer {
  id: string;
  label: string;
  type: Smart2DObjectRegion['type'];
  spritePngBase64: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  anchorYRatio: number;
  colliderRelX: number;
  colliderRelY: number;
  colliderRelW: number;
  colliderRelH: number;
  visible?: boolean;
  walkable?: boolean;
}

import { resolveLocalToolPaths } from './localToolResolver.js';

function detectRasterExt(buf: Buffer): '.png' | '.jpg' | '.webp' | null {
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return '.png';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return '.jpg';
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return '.webp';
  }
  return null;
}

function decodeImageDataUri(raw: string): { buf: Buffer; ext: '.png' | '.jpg' | '.webp' } {
  const idx = raw.indexOf('base64,');
  const clean = (idx >= 0 ? raw.slice(idx + 7) : raw).trim();
  const buf = Buffer.from(clean, 'base64');
  if (buf.length < 16 || buf.length > 10 * 1024 * 1024) {
    throw new HttpError(400, 'ขนาดไฟล์ภาพไม่ถูกต้อง (ต้องไม่เกิน 10 MB)');
  }
  const ext = detectRasterExt(buf);
  if (!ext) {
    throw new HttpError(400, 'รองรับเฉพาะไฟล์ภาพ PNG, JPG หรือ WEBP ที่ถูกต้องเท่านั้น');
  }
  return { buf, ext };
}

export class Smart2DService {
  private readonly workerScript: string;
  private readonly tmpRoot: string;

  constructor(
    private readonly studioDb: StudioDatabase,
    private readonly projectService: ProjectService,
    private readonly assetService: AssetService,
    private readonly backupService: BackupService
  ) {
    this.workerScript = path.join(studioDb.paths.rootDir, 'scripts', 'smart2d_worker.py');
    this.tmpRoot = resolveLocalToolPaths(studioDb.paths.rootDir).smart2dTmpDir;
    fs.mkdirSync(this.tmpRoot, { recursive: true });
  }

  private runWorker<T>(payload: Record<string, unknown>, timeoutMs = 45000): T {
    const tools = resolveLocalToolPaths(this.studioDb.paths.rootDir);
    const pythonExe = tools.pythonExe;
    if (!pythonExe || !fs.existsSync(pythonExe)) {
      throw new HttpError(500, 'ไม่พบ Python environment สำหรับ Smart 2D (ตั้งค่า POP_PYTHON_EXE หรือติดตั้ง Python 3.10+ พร้อม opencv-python)');
    }
    if (!fs.existsSync(this.workerScript)) {
      throw new HttpError(500, `ไม่พบสคริปต์ Smart 2D Worker ที่ ${this.workerScript}`);
    }
    try {
      const stdout = execFileSync(pythonExe, [this.workerScript], {
        input: JSON.stringify(payload),
        encoding: 'utf8',
        timeout: timeoutMs,
        maxBuffer: 28 * 1024 * 1024,
        windowsHide: true,
      });
      const parsed = JSON.parse(stdout) as { ok?: boolean; error?: string } & T;
      if (!parsed.ok) {
        throw new HttpError(422, parsed.error || 'Smart 2D worker failed');
      }
      return parsed;
    } catch (err) {
      if (err instanceof HttpError) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      throw new HttpError(500, `Smart 2D CV Worker Error: ${msg}`);
    }
  }

  getCapabilities() {
    return this.runWorker<Record<string, unknown>>({ cmd: 'capabilities' }, 15000);
  }

  analyzeImage(input: { imageBase64: string; perspectiveOverride?: Smart2DPerspective | null }) {
    const { buf, ext } = decodeImageDataUri(input.imageBase64);
    const tmpFile = path.join(this.tmpRoot, `ana_${crypto.randomUUID()}${ext}`);
    fs.writeFileSync(tmpFile, buf);
    try {
      return this.runWorker<Record<string, unknown>>({
        cmd: 'analyze',
        imagePath: tmpFile,
        perspectiveOverride: input.perspectiveOverride ?? null,
      });
    } finally {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    }
  }

  segmentClickAndInpaint(input: {
    imageBase64: string;
    clickX: number;
    clickY: number;
    objectTypeHint?: string;
  }) {
    const { buf, ext } = decodeImageDataUri(input.imageBase64);
    const tmpFile = path.join(this.tmpRoot, `seg_${crypto.randomUUID()}${ext}`);
    fs.writeFileSync(tmpFile, buf);
    try {
      return this.runWorker<Record<string, unknown>>({
        cmd: 'segment_click',
        imagePath: tmpFile,
        clickX: input.clickX,
        clickY: input.clickY,
        objectTypeHint: input.objectTypeHint ?? 'auto',
      });
    } finally {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    }
  }

  buildConfirmedScene(input: {
    projectId: string;
    confirmed: boolean;
    perspective: Smart2DPerspective;
    width: number;
    height: number;
    originalImageBase64: string;
    currentBgBase64: string;
    objects: Smart2DObjectRegion[];
    extractedLayers: Smart2DExtractedLayer[];
    spawnPoint: { x: number; y: number };
  }) {
    if (input.confirmed !== true) {
      throw new HttpError(400, 'ต้องยืนยันกรอบพื้นที่เดินได้ / Collider / Occlusion ก่อนสร้างฉาก (confirmed=true)');
    }
    const safeProjectId = assertSafeId(input.projectId, 'proj_');
    const project = this.projectService.openProject(safeProjectId);
    const targetScene =
      project.scenes.find((s) => s.id === project.activeSceneId) ?? project.scenes[0];
    if (!targetScene) {
      throw new HttpError(404, 'ไม่พบฉากในโปรเจกต์');
    }

    this.backupService.createBackup(safeProjectId, 'ก่อนสร้างฉาก Smart 2D', 'checkpoint');

    const importedAssets: string[] = [];
    const stamp = Date.now().toString().slice(-6);

    // 1. Always preserve the original unmodified image in project assets
    const origAsset = this.assetService.importProjectAsset(safeProjectId, {
      name: `Smart2D_Original_${stamp}`,
      fileName: `smart2d_original_${stamp}.png`,
      dataBase64: input.originalImageBase64,
      category: 'image',
      source: 'Smart 2D Original Backup',
      license: 'User Provided',
      tags: ['smart2d', 'original'],
    });
    importedAssets.push(origAsset.asset.relativePath);

    // 2. Import the working (inpainted) background image
    const bgAsset = this.assetService.importProjectAsset(safeProjectId, {
      name: `Smart2D_Background_${stamp}`,
      fileName: `smart2d_bg_inpainted_${stamp}.png`,
      dataBase64: input.currentBgBase64,
      category: 'image',
      source: 'Smart 2D Inpainted Background',
      license: 'User Provided / Local Inpainted',
      tags: ['smart2d', 'background', 'inpainted'],
    });
    importedAssets.push(bgAsset.asset.relativePath);

    const w = Math.max(320, Math.round(input.width || 1280));
    const h = Math.max(240, Math.round(input.height || 720));
    const isSide = input.perspective === 'side_view';
    const dim = '2D' as const;
    const genreLabel =
      input.perspective === 'isometric'
        ? '2D Isometric'
        : input.perspective === 'top_down'
        ? '2D Top-down'
        : '2D Side View';

    const entities: SceneEntity[] = [];

    // Background layer (zIndex: 0)
    entities.push({
      id: makeStableId('ent'),
      name: 'Smart2D_Background',
      kind: 'background',
      tag: 'Background',
      visible: true,
      locked: true,
      color: '#1E293B',
      position: { x: Math.round(w / 2), y: Math.round(h / 2), z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      width: w,
      height: h,
      zIndex: 0,
      groupId: null,
      parentId: null,
      components: {
        spriteRenderer: {
          textureUrl: bgAsset.asset.relativePath,
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: false,
          isSpriteSheet: false,
          frameRate: 8,
        },
      },
      properties: {
        smart2dBg: true,
        originalAssetUrl: origAsset.asset.relativePath,
        provenance: 'EXTRACTED_FROM_IMAGE',
      },
    });

    // 3. Independent extracted transparent RGBA sprite layers (Y-sorted + base-only colliders)
    for (const layer of input.extractedLayers) {
      if (layer.visible === false) continue;
      const spAsset = this.assetService.importProjectAsset(safeProjectId, {
        name: layer.label || `Smart2D_Layer_${layer.id}`,
        fileName: `smart2d_${layer.type}_${layer.id.replace(/[^a-zA-Z0-9_-]/g, '')}.png`,
        dataBase64: layer.spritePngBase64,
        category: 'image',
        source: 'Smart 2D Contour Extraction',
        license: 'User Provided / Extracted Sprite',
        tags: ['smart2d', 'layer', layer.type, 'EXTRACTED_FROM_IMAGE'],
      });
      importedAssets.push(spAsset.asset.relativePath);

      const cx = Math.round(layer.x + layer.width / 2);
      const cy = Math.round(layer.y + layer.height / 2);
      const isBlocking = !layer.walkable;

      entities.push({
        id: makeStableId('ent'),
        name: `Layer_${layer.label.replace(/\s+/g, '_')}`,
        kind: 'prop',
        tag: 'DepthOccluder',
        visible: true,
        locked: false,
        color: '#22C55E',
        position: { x: cx, y: cy, z: 0 },
        rotation: { x: 0, y: 0, z: Number(layer.rotation || 0) },
        scale: { x: Number(layer.scaleX || 1), y: Number(layer.scaleY || 1), z: 1 },
        width: Math.max(16, Math.round(layer.width)),
        height: Math.max(16, Math.round(layer.height)),
        zIndex: 100,
        groupId: null,
        parentId: null,
        components: {
          spriteRenderer: {
            textureUrl: spAsset.asset.relativePath,
            tint: '#FFFFFF',
            opacity: 1,
            flipX: false,
            flipY: false,
            tileRepeat: false,
            isSpriteSheet: false,
            frameRate: 8,
          },
          ...(isBlocking
            ? {
                collider: {
                  shape: 'box',
                  isTrigger: false,
                  width: Math.max(12, Math.round(layer.width * (layer.colliderRelW || 0.36))),
                  height: Math.max(12, Math.round(layer.height * (layer.colliderRelH || 0.24))),
                },
                physicsBody: {
                  bodyType: 'static',
                  useGravity: false,
                  bounce: 0,
                  drag: 0,
                  collideWorldBounds: true,
                  patrolDistance: 0,
                  patrolSpeed: 0,
                },
              }
            : {}),
        },
        properties: {
          ySort: true,
          smart2dLayer: true,
          objectType: layer.type,
          anchorYRatio: Number(layer.anchorYRatio ?? 0.9),
          colliderRelX: Number(layer.colliderRelX ?? 0.32),
          colliderRelY: Number(layer.colliderRelY ?? 0.76),
          colliderRelW: Number(layer.colliderRelW ?? 0.36),
          colliderRelH: Number(layer.colliderRelH ?? 0.24),
          provenance: 'EXTRACTED_FROM_IMAGE',
        },
      });
    }

    // 4. Tight polygon-rasterized static colliders for remaining confirmed blocking regions
    for (const obj of input.objects) {
      if (obj.walkable) continue;
      const poly = obj.colliderPolygon && obj.colliderPolygon.length >= 3 ? obj.colliderPolygon : null;
      const strips = poly
        ? rasterizePolygonToStrips(poly, 18)
        : obj.colliderRect
        ? [obj.colliderRect]
        : [];
      for (let si = 0; si < strips.length; si++) {
        const r = strips[si];
        if (r.w < 10 || r.h < 8) continue;
        entities.push({
          id: makeStableId('ent'),
          name: `Col_${obj.type}_${obj.id}_${si}`,
          kind: 'tile',
          tag: 'ColliderZone',
          visible: true,
          locked: false,
          color: '#EF4444',
          position: { x: Math.round(r.x + r.w / 2), y: Math.round(r.y + r.h / 2), z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
          width: Math.max(10, Math.round(r.w)),
          height: Math.max(8, Math.round(r.h)),
          zIndex: 5,
          groupId: null,
          parentId: null,
          components: {
            collider: { shape: 'box', isTrigger: false },
            physicsBody: {
              bodyType: 'static',
              useGravity: false,
              bounce: 0,
              drag: 0,
              collideWorldBounds: true,
              patrolDistance: 0,
              patrolSpeed: 0,
            },
          },
          properties: {
            smart2dCollider: true,
            objectType: obj.type,
            fromPolygon: Boolean(poly),
          },
        });
      }
    }

    // 5. Player Controller entity at confirmed walkable spawn point
    const spX = Math.max(40, Math.min(w - 40, Math.round(input.spawnPoint?.x ?? w * 0.5)));
    const spY = Math.max(40, Math.min(h - 40, Math.round(input.spawnPoint?.y ?? h * 0.6)));
    entities.push({
      id: makeStableId('ent'),
      name: 'Player_Spawn',
      kind: 'player',
      tag: 'Player',
      visible: true,
      locked: false,
      color: '#38BDF8',
      position: { x: spX, y: spY, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      width: 48,
      height: 56,
      zIndex: 120,
      groupId: null,
      parentId: null,
      components: {
        spriteRenderer: {
          textureUrl: '/builtin-assets/fantasy_hero_sheet.png',
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: false,
          isSpriteSheet: true,
          frameWidth: 64,
          frameHeight: 64,
          frameRate: 8,
        },
        collider: { shape: 'box', isTrigger: false },
        physicsBody: {
          bodyType: 'dynamic',
          useGravity: isSide,
          bounce: 0,
          drag: isSide ? 0 : 700,
          collideWorldBounds: true,
          patrolDistance: 0,
          patrolSpeed: 0,
        },
        playerController: {
          controlScheme: isSide ? 'platformer_side' : 'topdown_4way',
          moveSpeed: 210,
          runMultiplier: 1.45,
          jumpForce: isSide ? 470 : 0,
        },
        cameraFollow: { enabled: true, lerp: 0.18 },
        health: { current: 5, max: 5, invulnerableMs: 800 },
        score: { initialScore: 0, labelTh: 'คะแนน' },
      },
      properties: {
        ySort: true,
        anchorYRatio: 0.96,
        feetColliderRatio: 0.32,
        smart2dPlayer: true,
      },
    });

    const builtScene: SceneDefinition = {
      ...targetScene,
      name:
        input.perspective === 'isometric'
          ? 'Smart2D_Isometric'
          : input.perspective === 'top_down'
          ? 'Smart2D_TopDown'
          : 'Smart2D_SideView',
      dimension: dim,
      worldWidth: w,
      worldHeight: h,
      gravity: isSide ? 900 : 0,
      tilemap2d: undefined,
      entities,
      backgroundColor: '#0F172A',
    };

    const latestProj = this.projectService.openProject(safeProjectId);
    latestProj.dimension = dim;
    latestProj.genre = genreLabel;
    latestProj.scenes = latestProj.scenes.map((s) => (s.id === builtScene.id ? builtScene : s));
    latestProj.activeSceneId = builtScene.id;
    const saved = this.projectService.saveProject(safeProjectId, latestProj, { skipAutoBackup: true });

    this.studioDb.addLog(
      'info',
      'smart2d',
      `สร้างฉาก Smart 2D (${input.perspective}) สำเร็จ: ${input.extractedLayers.length} Layer โปร่งใส, ${entities.length} วัตถุ`,
      { projectId: safeProjectId, perspective: input.perspective }
    );

    return {
      project: saved,
      scene: builtScene,
      importedAssets,
      originalAssetUrl: origAsset.asset.relativePath,
      inpaintedBgUrl: bgAsset.asset.relativePath,
    };
  }
}
