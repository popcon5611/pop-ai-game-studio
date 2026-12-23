import { getPresetById, ORIGINAL_PRESETS } from './presets/originalPresets.js';
import type { QualityTier, VfxProject } from './schema/vfxProjectSchema.js';
import { VfxRenderer } from './engine/vfxRenderer.js';
import { VfxSimulationEngine } from './engine/vfxSimulationEngine.js';
import { buildThreeBillboardConfig } from './adapters/threeAdapter.js';
import { getPhaserSpawnRecipe } from './adapters/phaserAdapter.js';

export interface BakedVfxAtlas {
  key: string;
  atlasCanvas: HTMLCanvasElement;
  cols: number;
  rows: number;
  cellSize: number;
  frameCount: number;
  fps: number;
  durationSec: number;
  blendMode: 'additive' | 'normal';
}

const bakedAtlasCache = new Map<string, BakedVfxAtlas>();

export function listVfxPresets(): VfxProject[] {
  return ORIGINAL_PRESETS;
}

export function getVfxPresetById(presetId: string): VfxProject {
  const key = presetId.trim().toLowerCase();
  const found = ORIGINAL_PRESETS.find(
    (p) =>
      p.id.toLowerCase() === key ||
      p.name.toLowerCase() === key ||
      p.name.toLowerCase().replace(/\s+/g, '_') === key ||
      p.id.replace('preset_', '') === key
  );
  return getPresetById(found ? found.id : ORIGINAL_PRESETS[0].id);
}

export function createRuntimeVfxProject(
  presetId: string,
  customProjectJson?: string,
  qualityTier: QualityTier = 'medium',
  loopOverride?: boolean
): VfxProject {
  let project: VfxProject;
  if (customProjectJson && customProjectJson.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(customProjectJson) as VfxProject;
      if (parsed && Array.isArray(parsed.layers) && parsed.layers.length > 0) {
        project = structuredClone(parsed);
      } else {
        project = getVfxPresetById(presetId);
      }
    } catch {
      project = getVfxPresetById(presetId);
    }
  } else {
    project = getVfxPresetById(presetId);
  }
  project.qualityTier = qualityTier;
  if (typeof loopOverride === 'boolean') {
    project.loop = loopOverride;
  }
  return project;
}

/**
 * One-time WebGL2 Flipbook Atlas bake (16 frames, 4x4, 512x512).
 * Single temporary WebGL2 context is disposed immediately after baking so:
 * - Zero active WebGL context leaks
 * - Zero per-frame CPU particle simulation or CanvasTexture uploads
 * - Full WebGL2 shaders + bloom parity across 3D, 2D/2.5D & Standalone Web Export
 */
function bakeAtlas(
  cacheKey: string,
  project: VfxProject,
  cols = 4,
  rows = 4,
  cellSize = 128
): BakedVfxAtlas {
  const existing = bakedAtlasCache.get(cacheKey);
  if (existing) return existing;

  const frameCount = cols * rows;
  const padding = 2;
  const innerSize = cellSize - padding * 2;
  const atlasCanvas = document.createElement('canvas');
  atlasCanvas.width = cols * cellSize;
  atlasCanvas.height = rows * cellSize;
  const atlasCtx = atlasCanvas.getContext('2d');
  if (!atlasCtx) {
    throw new Error('2D context unavailable for VFX atlas bake');
  }
  atlasCtx.clearRect(0, 0, atlasCanvas.width, atlasCanvas.height);

  const renderCanvas = document.createElement('canvas');
  renderCanvas.width = innerSize;
  renderCanvas.height = innerSize;
  const renderer = new VfxRenderer(renderCanvas, { maxInstances: 2400 });
  const sim = new VfxSimulationEngine(project, project.qualityTier);
  sim.timeline.playing = true;
  sim.reset(project.seed);

  const duration = Math.max(0.6, project.duration);
  const frameDt = duration / frameCount;
  const fps = frameCount / duration;
  const viewScale = innerSize / 340;

  try {
    if (project.loop) {
      const warmSteps = Math.ceil(0.35 * 60);
      for (let s = 0; s < warmSteps; s++) sim.step(1 / 60);
    } else {
      sim.triggerInitialBurstStep();
    }

    const fixedDt = 1 / 60;
    for (let i = 0; i < frameCount; i++) {
      if (i > 0) {
        let remain = frameDt;
        while (remain > 0.0001) {
          const dt = Math.min(fixedDt, remain);
          sim.step(dt);
          remain -= dt;
        }
      }
      renderer.render(sim, project, viewScale);
      const col = i % cols;
      const row = Math.floor(i / cols);
      atlasCtx.drawImage(
        renderCanvas,
        col * cellSize + padding,
        row * cellSize + padding,
        innerSize,
        innerSize
      );
    }
  } finally {
    renderer.dispose();
  }

  const allAlpha = project.layers.every((l) => l.blendMode === 'alpha');
  const baked: BakedVfxAtlas = {
    key: cacheKey,
    atlasCanvas,
    cols,
    rows,
    cellSize,
    frameCount,
    fps,
    durationSec: duration,
    blendMode: allAlpha ? 'normal' : 'additive',
  };
  bakedAtlasCache.set(cacheKey, baked);
  return baked;
}

/**
 * High-performance GPU Flipbook VFX surface.
 * - Three.js 3D: binds `atlasCanvas` ONCE and only updates `texture.offset` (0 CPU redraw, locked 60 FPS!).
 * - Phaser 2D/2.5D: blits 1 cached 128x128 cell onto `this.canvas` only when `frameIndex` advances (~0.05ms).
 */
export class LiveVfxSurface {
  readonly atlas: BakedVfxAtlas;
  readonly canvas: HTMLCanvasElement;
  readonly project: VfxProject;
  readonly blendMode: 'additive' | 'normal';
  readonly durationSec: number;
  private ctx: CanvasRenderingContext2D | null;
  private frameIndex = 0;
  private elapsedSec = 0;
  private loop: boolean;
  private disposed = false;

  constructor(options: {
    presetId: string;
    customProjectJson?: string;
    qualityTier?: QualityTier;
    loop?: boolean;
    resolution?: number;
    warmupSec?: number;
  }) {
    this.project = createRuntimeVfxProject(
      options.presetId,
      options.customProjectJson,
      options.qualityTier ?? 'medium',
      options.loop
    );
    this.loop = typeof options.loop === 'boolean' ? options.loop : this.project.loop;
    const cacheKey = `${this.project.id}|${this.project.qualityTier}|${options.customProjectJson ? options.customProjectJson.length : 'builtin'}`;
    this.atlas = bakeAtlas(cacheKey, this.project, 4, 4, 128);
    this.blendMode = this.atlas.blendMode;
    this.durationSec = this.atlas.durationSec;

    this.canvas = document.createElement('canvas');
    this.canvas.width = this.atlas.cellSize;
    this.canvas.height = this.atlas.cellSize;
    this.ctx = this.canvas.getContext('2d');
    this.blitCurrentFrame();
  }

  getAtlasInfo(): BakedVfxAtlas {
    return this.atlas;
  }

  getCurrentUvOffset(): { x: number; y: number; repeatX: number; repeatY: number } {
    const col = this.frameIndex % this.atlas.cols;
    const row = Math.floor(this.frameIndex / this.atlas.cols);
    const repeatX = 1 / this.atlas.cols;
    const repeatY = 1 / this.atlas.rows;
    return {
      x: col * repeatX,
      y: 1 - (row + 1) * repeatY,
      repeatX,
      repeatY,
    };
  }

  /** Advance frame index only (zero canvas draw / zero texture upload) — ideal for Three.js UV animation! */
  stepFrameIndex(dtSec: number): boolean {
    if (this.disposed) return false;
    this.elapsedSec += Math.min(0.1, Math.max(0, dtSec));
    const rawIdx = Math.floor(this.elapsedSec * this.atlas.fps);
    const nextIdx = this.loop ? rawIdx % this.atlas.frameCount : Math.min(this.atlas.frameCount - 1, rawIdx);
    if (nextIdx === this.frameIndex) return false;
    this.frameIndex = nextIdx;
    return true;
  }

  /** Advance and blit 1 cached cell for Phaser 2D/2.5D CanvasTexture mode. */
  tick(dtSec: number): boolean {
    const changed = this.stepFrameIndex(dtSec);
    if (changed) {
      this.blitCurrentFrame();
    }
    return changed;
  }

  private blitCurrentFrame(): void {
    if (!this.ctx) return;
    const cs = this.atlas.cellSize;
    const col = this.frameIndex % this.atlas.cols;
    const row = Math.floor(this.frameIndex / this.atlas.cols);
    this.ctx.clearRect(0, 0, cs, cs);
    this.ctx.drawImage(this.atlas.atlasCanvas, col * cs, row * cs, cs, cs, 0, 0, cs, cs);
  }

  getThreeBlendInfo() {
    return buildThreeBillboardConfig(this.project, {
      schemaVersion: 1,
      effectId: this.project.id,
      effectName: this.project.name,
      cellSize: this.atlas.cellSize,
      cols: this.atlas.cols,
      rows: this.atlas.rows,
      padding: 2,
      frameCount: this.atlas.frameCount,
      fps: this.atlas.fps,
      duration: this.atlas.durationSec,
      loop: this.loop,
      pivot: { x: 0.5, y: 0.5 },
      frames: [],
    });
  }

  getPhaserInfo() {
    return getPhaserSpawnRecipe(this.project);
  }

  get ageSec(): number {
    return this.elapsedSec;
  }

  dispose(): void {
    this.disposed = true;
    this.ctx = null;
  }
}
