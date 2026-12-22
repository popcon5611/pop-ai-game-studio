import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { type GlbRigMetadata, inspectGlbBuffer } from './glbInspector.js';
import { resolveLocalToolPaths } from './localToolResolver.js';

export type AssetProvenance =
  | 'GENERATED_FROM_IMAGE'
  | 'RECONSTRUCTED_FROM_MULTIVIEW'
  | 'PROCEDURAL_APPROXIMATION'
  | 'BUILTIN_ASSET'
  | 'PLACEHOLDER'
  | 'MANUAL_IMPORT';

export interface GeneratedGlbAsset {
  ok: boolean;
  glbBuffer: Buffer | null;
  fileName: string;
  provenance: AssetProvenance;
  generator: 'triposr_cuda+blender_cleanup' | 'triposr_cuda' | 'blender_arch' | 'blender_rigged_char' | 'none';
  durationMs: number;
  cached: boolean;
  metadata: GlbRigMetadata | null;
  fallbackUsed: boolean;
  fallbackReason: string | null;
  error?: string;
}

export class AssetGenerationPipelineService {
  private readonly rootDir: string;
  private readonly cacheDir: string;

  constructor(rootDir = process.cwd()) {
    this.rootDir = rootDir;
    this.cacheDir = resolveLocalToolPaths(rootDir).cacheDir;
    fs.mkdirSync(this.cacheDir, { recursive: true });
  }

  private sha256(buf: Buffer | string): string {
    return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
  }

  private runTripoSRAndCleanup(
    imageBuf: Buffer,
    kind: 'bld' | 'chr',
    options?: { mcResolution?: number; targetHeight?: number; maxTris?: number; cacheTag?: string }
  ): GeneratedGlbAsset {
    const t0 = Date.now();
    const mcRes = options?.mcResolution ?? 160;
    const targetHeight = options?.targetHeight ?? (kind === 'bld' ? 4.2 : 1.8);
    const maxTris = options?.maxTris ?? 12000;

    const tools = resolveLocalToolPaths(this.rootDir);
    const triposrPy = tools.triposrPythonExe || '';
    const triposrCkpt = tools.triposrCkpt || '';

    if (!triposrPy || !fs.existsSync(triposrPy)) {
      return {
        ok: false,
        glbBuffer: null,
        fileName: '',
        provenance: 'PLACEHOLDER',
        generator: 'none',
        durationMs: Date.now() - t0,
        cached: false,
        metadata: null,
        fallbackUsed: false,
        fallbackReason: 'TripoSR Python environment not configured (set POP_TRIPOSR_DIR or POP_PYTHON_EXE).',
        error: 'TripoSR Python environment not configured (set POP_TRIPOSR_DIR or POP_PYTHON_EXE).',
      };
    }
    if (!triposrCkpt || !fs.existsSync(triposrCkpt)) {
      return {
        ok: false,
        glbBuffer: null,
        fileName: '',
        provenance: 'PLACEHOLDER',
        generator: 'none',
        durationMs: Date.now() - t0,
        cached: false,
        metadata: null,
        fallbackUsed: false,
        fallbackReason: 'TripoSR checkpoint not configured (set POP_TRIPOSR_DIR or POP_TRIPOSR_CKPT).',
        error: 'TripoSR checkpoint not configured (set POP_TRIPOSR_DIR or POP_TRIPOSR_CKPT).',
      };
    }

    const triposrWorker = path.join(this.rootDir, 'scripts', 'triposr_worker.py');
    const cleanupWorker = path.join(this.rootDir, 'scripts', 'blender_cleanup_glb.py');
    if (!fs.existsSync(triposrWorker)) {
      return {
        ok: false,
        glbBuffer: null,
        fileName: '',
        provenance: 'PLACEHOLDER',
        generator: 'none',
        durationMs: Date.now() - t0,
        cached: false,
        metadata: null,
        fallbackUsed: false,
        fallbackReason: `TripoSR worker script not found at ${triposrWorker}`,
        error: `TripoSR worker script not found at ${triposrWorker}`,
      };
    }

    const tag = options?.cacheTag ? `_${options.cacheTag}` : '';
    const cacheKey = `triposr_${kind}_${this.sha256(imageBuf)}_${mcRes}_${maxTris}${tag}`;
    const rawGlb = path.join(this.cacheDir, `${cacheKey}_raw.glb`);
    const cleanGlb = path.join(this.cacheDir, `${cacheKey}_clean.glb`);
    const blenderExe = tools.blenderExe;
    const hasBlender = Boolean(blenderExe && fs.existsSync(blenderExe) && fs.existsSync(cleanupWorker));

    // Return cached cleaned GLB if present
    if (hasBlender && fs.existsSync(cleanGlb)) {
      const glbBuffer = fs.readFileSync(cleanGlb);
      return {
        ok: true,
        glbBuffer,
        fileName: `${cacheKey}_clean.glb`,
        provenance: 'GENERATED_FROM_IMAGE',
        generator: 'triposr_cuda+blender_cleanup',
        durationMs: Date.now() - t0,
        cached: true,
        metadata: inspectGlbBuffer(glbBuffer),
        fallbackUsed: false,
        fallbackReason: null,
      };
    }

    // Step 1: TripoSR inference (skip if raw cached)
    const inImg = path.join(this.cacheDir, `${cacheKey}_in.png`);
    if (!fs.existsSync(rawGlb)) {
      fs.writeFileSync(inImg, imageBuf);
      try {
        const workerEnv: NodeJS.ProcessEnv = {
          ...process.env,
          HF_HUB_OFFLINE: '1',
          TRANSFORMERS_OFFLINE: '1',
        };
        if (tools.hfHome) workerEnv.HF_HOME = tools.hfHome;
        if (tools.u2netHome) workerEnv.U2NET_HOME = tools.u2netHome;
        if (tools.triposrDir) workerEnv.POP_TRIPOSR_DIR = tools.triposrDir;
        if (tools.triposrCkpt) workerEnv.POP_TRIPOSR_CKPT = tools.triposrCkpt;
        if (tools.triposrConfig) workerEnv.POP_TRIPOSR_CONFIG = tools.triposrConfig;
        execFileSync(triposrPy, [triposrWorker, inImg, rawGlb, String(mcRes)], {
          timeout: 180000,
          windowsHide: true,
          stdio: 'pipe',
          env: workerEnv,
        });
      } catch (err) {
        const stderr = err && typeof err === 'object' && 'stderr' in err ? String((err as { stderr?: Buffer }).stderr || '').slice(-400) : '';
        const msg = err instanceof Error ? err.message : String(err);
        return {
          ok: false,
          glbBuffer: null,
          fileName: '',
          provenance: 'PLACEHOLDER',
          generator: 'none',
          durationMs: Date.now() - t0,
          cached: false,
          metadata: null,
          fallbackUsed: false,
          fallbackReason: `TripoSR worker failed: ${msg}${stderr ? ` | ${stderr.trim()}` : ''}`,
          error: `TripoSR worker failed: ${msg}`,
        };
      } finally {
        if (fs.existsSync(inImg)) fs.unlinkSync(inImg);
      }
    }

    if (!fs.existsSync(rawGlb)) {
      return {
        ok: false,
        glbBuffer: null,
        fileName: '',
        provenance: 'PLACEHOLDER',
        generator: 'none',
        durationMs: Date.now() - t0,
        cached: false,
        metadata: null,
        fallbackUsed: false,
        fallbackReason: 'TripoSR exited without creating output GLB',
        error: 'TripoSR exited without creating output GLB',
      };
    }

    // Step 2: Blender cleanup + decimation + vertex color BSDF wiring
    if (hasBlender && blenderExe) {
      try {
        execFileSync(
          blenderExe,
          ['--background', '--python', cleanupWorker, '--', rawGlb, cleanGlb, String(targetHeight), String(maxTris)],
          {
            timeout: 120000,
            windowsHide: true,
            stdio: 'pipe',
          }
        );
        if (fs.existsSync(cleanGlb)) {
          const glbBuffer = fs.readFileSync(cleanGlb);
          return {
            ok: true,
            glbBuffer,
            fileName: `${cacheKey}_clean.glb`,
            provenance: 'GENERATED_FROM_IMAGE',
            generator: 'triposr_cuda+blender_cleanup',
            durationMs: Date.now() - t0,
            cached: false,
            metadata: inspectGlbBuffer(glbBuffer),
            fallbackUsed: false,
            fallbackReason: null,
          };
        }
      } catch (err) {
        const stderr = err && typeof err === 'object' && 'stderr' in err ? String((err as { stderr?: Buffer }).stderr || '').slice(-400) : '';
        const msg = err instanceof Error ? err.message : String(err);
        // If cleanup failed, still return raw TripoSR GLB with honest reason noted
        const glbBuffer = fs.readFileSync(rawGlb);
        return {
          ok: true,
          glbBuffer,
          fileName: `${cacheKey}_raw.glb`,
          provenance: 'GENERATED_FROM_IMAGE',
          generator: 'triposr_cuda',
          durationMs: Date.now() - t0,
          cached: false,
          metadata: inspectGlbBuffer(glbBuffer),
          fallbackUsed: false,
          fallbackReason: `Blender cleanup skipped (raw TripoSR used): ${msg}${stderr ? ` | ${stderr.trim()}` : ''}`,
        };
      }
    }

    const glbBuffer = fs.readFileSync(rawGlb);
    return {
      ok: true,
      glbBuffer,
      fileName: `${cacheKey}_raw.glb`,
      provenance: 'GENERATED_FROM_IMAGE',
      generator: 'triposr_cuda',
      durationMs: Date.now() - t0,
      cached: false,
      metadata: inspectGlbBuffer(glbBuffer),
      fallbackUsed: false,
      fallbackReason: hasBlender ? null : 'Blender not configured (set POP_BLENDER_EXE or install Blender 4.x; raw TripoSR GLB used)',
    };
  }

  generateCharacterGlbFromImage(
    imageBuf: Buffer,
    _palette?: { hairHex?: string; outfitHex?: string; bootsHex?: string },
    options?: { useTripoSR?: boolean; mcResolution?: number; targetHeight?: number; maxTris?: number }
  ): GeneratedGlbAsset {
    const useTripo = options?.useTripoSR !== false;
    if (useTripo) {
      const res = this.runTripoSRAndCleanup(imageBuf, 'chr', {
        mcResolution: options?.mcResolution ?? 160,
        targetHeight: options?.targetHeight ?? 1.8,
        maxTris: options?.maxTris ?? 12000,
      });
      if (res.ok) return res;
      return {
        ...res,
        fallbackUsed: false,
      };
    }
    return this.generateRiggedCharacterGlbFromImage(_palette ?? {});
  }

  generateBuildingGlbFromImage(
    imageBuf: Buffer,
    palette: { roofHex?: string; wallHex?: string; floors?: number; isShop?: boolean },
    options?: { useTripoSR?: boolean; mcResolution?: number; targetHeight?: number; maxTris?: number; allowProceduralFallback?: boolean }
  ): GeneratedGlbAsset {
    const t0 = Date.now();
    const useTripo = options?.useTripoSR !== false;

    if (useTripo) {
      const res = this.runTripoSRAndCleanup(imageBuf, 'bld', {
        mcResolution: options?.mcResolution ?? 160,
        targetHeight: options?.targetHeight ?? 4.2,
        maxTris: options?.maxTris ?? 12000,
      });
      if (res.ok) return res;
      if (!options?.allowProceduralFallback) {
        return res;
      }
      // Explicit procedural fallback only when caller opts in — always report fallbackUsed + reason!
      const fallback = this.generateProceduralBuildingGlb(palette, t0);
      return {
        ...fallback,
        fallbackUsed: true,
        fallbackReason: res.fallbackReason ?? res.error ?? 'TripoSR unavailable',
      };
    }

    return this.generateProceduralBuildingGlb(palette, t0);
  }

  private generateProceduralBuildingGlb(
    palette: { roofHex?: string; wallHex?: string; floors?: number; isShop?: boolean },
    t0: number
  ): GeneratedGlbAsset {
    const spec = {
      roofHex: palette.roofHex || '#4A6482',
      wallHex: palette.wallHex || '#D8C7AE',
      floors: palette.floors ?? 1,
      isShop: Boolean(palette.isShop),
    };
    const cacheKey = `bld_${this.sha256(JSON.stringify(spec))}`;
    const outGlb = path.join(this.cacheDir, `${cacheKey}.glb`);
    if (fs.existsSync(outGlb)) {
      const glbBuffer = fs.readFileSync(outGlb);
      return {
        ok: true,
        glbBuffer,
        fileName: `${cacheKey}.glb`,
        provenance: 'PROCEDURAL_APPROXIMATION',
        generator: 'blender_arch',
        durationMs: Date.now() - t0,
        cached: true,
        metadata: inspectGlbBuffer(glbBuffer),
        fallbackUsed: false,
        fallbackReason: null,
      };
    }
    const specFile = path.join(this.cacheDir, `${cacheKey}.json`);
    const worker = path.join(this.rootDir, 'scripts', 'blender_building_worker.py');
    const blenderExe = resolveLocalToolPaths(this.rootDir).blenderExe;
    if (!blenderExe) {
      return {
        ok: false,
        glbBuffer: null,
        fileName: '',
        provenance: 'PLACEHOLDER',
        generator: 'none',
        durationMs: Date.now() - t0,
        cached: false,
        metadata: null,
        fallbackUsed: false,
        fallbackReason: 'Blender not configured (set POP_BLENDER_EXE).',
        error: 'Blender not configured (set POP_BLENDER_EXE).',
      };
    }
    fs.writeFileSync(specFile, JSON.stringify(spec), 'utf8');
    try {
      execFileSync(blenderExe, ['--background', '--python', worker, '--', specFile, outGlb], {
        timeout: 60000,
        windowsHide: true,
        stdio: 'pipe',
      });
    } finally {
      if (fs.existsSync(specFile)) fs.unlinkSync(specFile);
    }
    const glbBuffer = fs.readFileSync(outGlb);
    return {
      ok: true,
      glbBuffer,
      fileName: `${cacheKey}.glb`,
      provenance: 'PROCEDURAL_APPROXIMATION',
      generator: 'blender_arch',
      durationMs: Date.now() - t0,
      cached: false,
      metadata: inspectGlbBuffer(glbBuffer),
      fallbackUsed: false,
      fallbackReason: null,
    };
  }

  generateRiggedCharacterGlbFromImage(palette: {
    hairHex?: string;
    outfitHex?: string;
    bootsHex?: string;
  }): GeneratedGlbAsset {
    const t0 = Date.now();
    const spec = {
      hairHex: palette.hairHex || '#C8BBAF',
      outfitHex: palette.outfitHex || '#2B4A8A',
      bootsHex: palette.bootsHex || '#5E4A41',
    };
    const cacheKey = `chr_${this.sha256(JSON.stringify(spec))}`;
    const outGlb = path.join(this.cacheDir, `${cacheKey}.glb`);
    if (fs.existsSync(outGlb)) {
      const glbBuffer = fs.readFileSync(outGlb);
      return {
        ok: true,
        glbBuffer,
        fileName: `${cacheKey}.glb`,
        provenance: 'PROCEDURAL_APPROXIMATION',
        generator: 'blender_rigged_char',
        durationMs: Date.now() - t0,
        cached: true,
        metadata: inspectGlbBuffer(glbBuffer),
        fallbackUsed: false,
        fallbackReason: null,
      };
    }
    const specFile = path.join(this.cacheDir, `${cacheKey}.json`);
    const worker = path.join(this.rootDir, 'scripts', 'blender_character_rig_worker.py');
    const blenderExe = resolveLocalToolPaths(this.rootDir).blenderExe;
    if (!blenderExe) {
      return {
        ok: false,
        glbBuffer: null,
        fileName: '',
        provenance: 'PLACEHOLDER',
        generator: 'none',
        durationMs: Date.now() - t0,
        cached: false,
        metadata: null,
        fallbackUsed: false,
        fallbackReason: 'Blender not configured (set POP_BLENDER_EXE).',
        error: 'Blender not configured (set POP_BLENDER_EXE).',
      };
    }
    fs.writeFileSync(specFile, JSON.stringify(spec), 'utf8');
    try {
      execFileSync(blenderExe, ['--background', '--python', worker, '--', specFile, outGlb], {
        timeout: 60000,
        windowsHide: true,
        stdio: 'pipe',
      });
    } finally {
      if (fs.existsSync(specFile)) fs.unlinkSync(specFile);
    }
    const glbBuffer = fs.readFileSync(outGlb);
    return {
      ok: true,
      glbBuffer,
      fileName: `${cacheKey}.glb`,
      provenance: 'PROCEDURAL_APPROXIMATION',
      generator: 'blender_rigged_char',
      durationMs: Date.now() - t0,
      cached: false,
      metadata: inspectGlbBuffer(glbBuffer),
      fallbackUsed: false,
      fallbackReason: null,
    };
  }
}
