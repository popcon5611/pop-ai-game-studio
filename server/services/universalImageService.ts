import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AssetService } from './assetService.js';
import type { ProjectService } from './projectService.js';
import { decodeImageBufferToRgba } from './imageDecoderService.js';
import { HttpError } from '../security/pathGuard.js';
import {
  type ClassifiedImageRecord,
  type ImageAssetCategory,
  type MultiViewAngle,
  type MultiViewGroup,
  classifyImageRgba,
  groupMultiViewImages,
  validateImageMagicBytes,
} from '../../src/shared/image/universalImageClassifier.js';

export interface UniversalImageUploadInput {
  fileName: string;
  base64Data: string;
  hintCategory?: ImageAssetCategory;
}

export interface UniversalImageBatchResult {
  items: ClassifiedImageRecord[];
  groups: MultiViewGroup[];
  rejected: Array<{ fileName: string; reason: string }>;
  visionEngine: 'python_cv_local' | 'ts_heuristic_fallback';
}

interface PythonVisionItem {
  path: string;
  width?: number;
  height?: number;
  hasTransparency?: boolean;
  isIsolated?: boolean;
  isAsset?: boolean;
  isGameplayReference?: boolean;
  category?: ImageAssetCategory;
  confidence?: number;
  style?: ClassifiedImageRecord['style'];
  recommendedDimension?: ClassifiedImageRecord['recommendedDimension'];
  viewAngle?: MultiViewAngle;
  groupKey?: string;
  dominantColors?: string[];
  edgeDensity?: number;
  bgRatio?: number;
  reasons?: string[];
  palette?: Record<string, string>;
  error?: string;
}

import { resolveLocalToolPaths } from './localToolResolver.js';

function stripDataUriPrefix(raw: string): Buffer {
  const idx = raw.indexOf('base64,');
  const b64 = idx >= 0 ? raw.slice(idx + 7) : raw;
  return Buffer.from(b64.trim(), 'base64');
}

function tryRunPythonVision(
  buffers: Array<{ fileName: string; buf: Buffer; mimeType: string; hintCategory?: ImageAssetCategory }>,
  scriptPath: string
): PythonVisionItem[] | null {
  const tools = resolveLocalToolPaths();
  if (!tools.pythonExe || !fs.existsSync(tools.pythonExe) || !fs.existsSync(scriptPath)) return null;
  const cacheRoot = process.env.POP_STUDIO_CACHE_DIR?.trim() || os.tmpdir();
  const tmpDir = path.join(cacheRoot, `pop-vision-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  try {
    const filePaths: string[] = [];
    for (let i = 0; i < buffers.length; i++) {
      const ext = buffers[i].mimeType === 'image/jpeg' ? '.jpg' : buffers[i].mimeType === 'image/webp' ? '.webp' : '.png';
      // Intentionally random neutral temp filename so Python vision worker NEVER sees original filename!
      const p = path.join(tmpDir, `img_${String(i).padStart(3, '0')}${ext}`);
      fs.writeFileSync(p, buffers[i].buf);
      filePaths.push(p);
    }
    const stdout = execFileSync(tools.pythonExe, [scriptPath], {
      input: JSON.stringify({ paths: filePaths }),
      encoding: 'utf8',
      timeout: 30000,
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
    });
    const parsed = JSON.parse(stdout) as { ok?: boolean; items?: PythonVisionItem[] };
    return parsed?.ok && Array.isArray(parsed.items) ? parsed.items : null;
  } catch {
    return null;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export class UniversalImageService {
  constructor(
    private readonly projectService: ProjectService,
    private readonly assetService: AssetService
  ) {}

  async analyzeSingleImage(input: UniversalImageUploadInput): Promise<ClassifiedImageRecord> {
    const batch = await this.analyzeBatchImages([input]);
    if (batch.items.length === 0) {
      throw new HttpError(400, batch.rejected[0]?.reason ?? 'ไฟล์ภาพไม่ถูกต้อง');
    }
    return batch.items[0];
  }

  async analyzeBatchImages(inputs: UniversalImageUploadInput[]): Promise<UniversalImageBatchResult> {
    const items: ClassifiedImageRecord[] = [];
    const rejected: Array<{ fileName: string; reason: string }> = [];
    const validEntries: Array<{ fileName: string; buf: Buffer; mimeType: string; hintCategory?: ImageAssetCategory }> = [];

    for (const input of inputs.slice(0, 40)) {
      if (!input.base64Data || typeof input.base64Data !== 'string') {
        rejected.push({ fileName: input.fileName || 'unknown', reason: 'ไม่มีข้อมูล base64' });
        continue;
      }
      const buf = stripDataUriPrefix(input.base64Data);
      const check = validateImageMagicBytes(buf);
      if (!check.valid || !check.mimeType) {
        rejected.push({ fileName: input.fileName || 'unknown', reason: check.error ?? 'ไฟล์ภาพไม่ถูกต้อง' });
        continue;
      }
      validEntries.push({
        fileName: input.fileName || 'image.png',
        buf,
        mimeType: check.mimeType,
        hintCategory: input.hintCategory,
      });
    }

    if (validEntries.length === 0) {
      return { items, groups: [], rejected, visionEngine: 'ts_heuristic_fallback' };
    }

    // Prefer real local content-based Python CV analyzer (no filename cues!)
    const scriptPath = path.resolve(process.cwd(), 'scripts', 'vision_analyze.py');
    const pyResults = tryRunPythonVision(validEntries, scriptPath);
    if (pyResults && pyResults.length === validEntries.length) {
      for (let i = 0; i < validEntries.length; i++) {
        const entry = validEntries[i];
        const py = pyResults[i];
        if (!py || py.error || !py.category) {
          const grid = await decodeImageBufferToRgba(entry.buf, entry.mimeType);
          items.push(classifyImageRgba(grid, entry.fileName, entry.buf.length, entry.mimeType, entry.hintCategory));
          continue;
        }
        const cat = entry.hintCategory ?? py.category;
        items.push({
          id: `img_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
          fileName: entry.fileName,
          mimeType: entry.mimeType,
          width: py.width ?? 0,
          height: py.height ?? 0,
          sizeBytes: entry.buf.length,
          category: cat,
          confidence: entry.hintCategory ? 1 : Number((py.confidence ?? 0.7).toFixed(2)),
          userOverridden: Boolean(entry.hintCategory),
          topCandidates: [
            {
              category: cat,
              confidence: entry.hintCategory ? 1 : Number((py.confidence ?? 0.7).toFixed(2)),
              reasonTh: (py.reasons && py.reasons[0]) || 'วิเคราะห์จากเนื้อหาภาพจริง (Local CV)',
            },
          ],
          style: py.style ?? 'realistic',
          recommendedDimension: py.recommendedDimension ?? '3D',
          viewAngle: py.viewAngle ?? 'single',
          groupKey: py.groupKey ?? `grp_${i + 1}`,
          hasTransparency: Boolean(py.hasTransparency),
          alphaRatio: py.hasTransparency ? Number((py.bgRatio ?? 0.5).toFixed(3)) : 0,
          edgeDensity: Number((py.edgeDensity ?? 0).toFixed(3)),
          uniqueColorSample: 128,
          dominantColors: py.dominantColors?.length ? py.dominantColors : ['#64748B'],
          assumptionsTh: py.reasons ?? [],
        });
      }
      return {
        items,
        groups: groupMultiViewImages(items),
        rejected,
        visionEngine: 'python_cv_local',
      };
    }

    // Pure-TS fallback when Python is absent
    for (const entry of validEntries) {
      try {
        const grid = await decodeImageBufferToRgba(entry.buf, entry.mimeType);
        items.push(classifyImageRgba(grid, entry.fileName, entry.buf.length, entry.mimeType, entry.hintCategory));
      } catch (err) {
        rejected.push({ fileName: entry.fileName, reason: err instanceof Error ? err.message : String(err) });
      }
    }

    return {
      items,
      groups: groupMultiViewImages(items),
      rejected,
      visionEngine: 'ts_heuristic_fallback',
    };
  }

  async importAndClassifyIntoProject(
    projectId: string,
    inputs: UniversalImageUploadInput[]
  ): Promise<UniversalImageBatchResult> {
    const analyzed = await this.analyzeBatchImages(inputs);
    const items: ClassifiedImageRecord[] = [];
    const rejected = [...analyzed.rejected];

    for (let i = 0; i < analyzed.items.length; i++) {
      const classified = analyzed.items[i];
      const matchInput = inputs.find((inp) => (inp.fileName || 'image.png') === classified.fileName) ?? inputs[i];
      try {
        const rawBuf = stripDataUriPrefix(matchInput.base64Data);
        const imported = this.assetService.importProjectAsset(projectId, {
          name: classified.fileName,
          fileName: classified.fileName,
          dataBase64: rawBuf.toString('base64'),
          category: 'image',
          source: 'Universal Image Import',
          license: 'User Uploaded',
          tags: [classified.category, classified.style, classified.viewAngle, `grp:${classified.groupKey}`],
        });
        classified.assetId = imported.asset.id;
        const storedFile = imported.asset.relativePath.replace(/\\/g, '/').split('/').pop() || imported.asset.id;
        classified.relativePath = `/api/v1/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(storedFile)}`;
        items.push(classified);
      } catch (err) {
        rejected.push({
          fileName: classified.fileName,
          reason: err instanceof Error ? err.message : String(err),
        });
      }
    }

    if (items.length > 0) {
      const p = this.projectService.openProject(projectId);
      p.updatedAt = new Date().toISOString();
      this.projectService.saveProject(projectId, p, { skipAutoBackup: true });
    }

    return {
      items,
      groups: groupMultiViewImages(items),
      rejected,
      visionEngine: analyzed.visionEngine,
    };
  }
}
