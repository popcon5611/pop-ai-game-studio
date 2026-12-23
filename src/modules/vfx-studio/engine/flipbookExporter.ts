import {
  VFX_SCHEMA_VERSION,
  type FlipbookExportOptions,
  type FlipbookMetadata,
  type VfxProject,
} from '../schema/vfxProjectSchema.js';
import { VfxRenderer } from './vfxRenderer.js';
import { VfxSimulationEngine } from './vfxSimulationEngine.js';

export interface FlipbookExportResult {
  pngDataUrl: string;
  metadata: FlipbookMetadata;
  metadataJson: string;
}

/**
 * Computes consistent fps, duration, and frameDt so frame playback in any engine
 * matches the exact sampled timestamps (CP01 Fix A4).
 */
export function resolveFlipbookTiming(options: Pick<FlipbookExportOptions, 'frameCount' | 'fps' | 'duration' | 'syncMode'>): {
  fps: number;
  duration: number;
  frameDt: number;
} {
  if (options.syncMode === 'by_fps') {
    const fps = Number(options.fps.toFixed(4));
    const frameDt = 1 / fps;
    const duration = Number((options.frameCount * frameDt).toFixed(4));
    return { fps, duration, frameDt };
  }
  const duration = Number(options.duration.toFixed(4));
  const frameDt = duration / options.frameCount;
  const fps = Number((options.frameCount / duration).toFixed(4));
  return { fps, duration, frameDt };
}

export function exportFlipbookAtlas(
  project: VfxProject,
  options: FlipbookExportOptions
): FlipbookExportResult {
  const t0 = performance.now();
  const timing = resolveFlipbookTiming(options);
  const cols = Math.round(Math.sqrt(options.frameCount));
  const rows = Math.ceil(options.frameCount / cols);
  const cellSize = options.cellSize;
  const padding = options.padding;
  const innerSize = Math.max(16, cellSize - padding * 2);
  const atlasWidth = cols * cellSize;
  const atlasHeight = rows * cellSize;
  const renderSize = innerSize * options.supersample;

  const offscreen = document.createElement('canvas');
  offscreen.width = renderSize;
  offscreen.height = renderSize;
  const renderer = new VfxRenderer(offscreen, 3600);

  const atlasCanvas = document.createElement('canvas');
  atlasCanvas.width = atlasWidth;
  atlasCanvas.height = atlasHeight;
  const atlasCtx = atlasCanvas.getContext('2d');
  if (!atlasCtx) throw new Error('2D context unavailable for flipbook atlas composition');
  atlasCtx.clearRect(0, 0, atlasWidth, atlasHeight);

  const sim = new VfxSimulationEngine({ ...project, loop: options.loop });
  sim.timeline.playing = true;
  sim.reset(project.seed);

  if (options.warmupTime > 0) {
    const warmSteps = Math.ceil(options.warmupTime * 60);
    for (let s = 0; s < warmSteps; s++) sim.step(1 / 60);
  } else if (options.includeInitialBurstStep) {
    // CP01 Fix A3: populate frame 0 of burst effects without distorting frameDt!
    sim.triggerInitialBurstStep();
  }

  const fixedDt = 1 / 60;
  const viewScale = renderSize / 340;

  const frames: FlipbookMetadata['frames'] = [];
  for (let i = 0; i < options.frameCount; i++) {
    const targetTime = options.warmupTime + i * timing.frameDt;
    if (i > 0) {
      const stepCount = Math.max(1, Math.round(timing.frameDt / fixedDt));
      const subDt = timing.frameDt / stepCount;
      for (let s = 0; s < stepCount; s++) {
        sim.step(subDt);
      }
    }

    renderer.render(sim, true, viewScale);

    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = col * cellSize + padding;
    const y = row * cellSize + padding;

    atlasCtx.drawImage(offscreen, x, y, innerSize, innerSize);

    frames.push({
      index: i,
      time: Number(targetTime.toFixed(4)),
      x,
      y,
      w: innerSize,
      h: innerSize,
      u0: Number((x / atlasWidth).toFixed(6)),
      v0: Number((y / atlasHeight).toFixed(6)),
      u1: Number(((x + innerSize) / atlasWidth).toFixed(6)),
      v1: Number(((y + innerSize) / atlasHeight).toFixed(6)),
    });
  }

  renderer.dispose();
  const exportDurationMs = Math.round(performance.now() - t0);
  const metadata: FlipbookMetadata = {
    format: 'pop-vfx-flipbook',
    schemaVersion: VFX_SCHEMA_VERSION,
    effectId: project.id,
    effectName: project.name,
    atlasWidth,
    atlasHeight,
    cols,
    rows,
    cellSize,
    padding,
    frameCount: options.frameCount,
    fps: timing.fps,
    duration: timing.duration,
    frameDt: Number(timing.frameDt.toFixed(6)),
    syncMode: options.syncMode,
    includeInitialBurstStep: options.includeInitialBurstStep,
    loop: options.loop,
    pivot: { x: options.pivotX, y: options.pivotY },
    supersample: options.supersample,
    exportDurationMs,
    provenance: 'POP VFX STUDIO Original Procedural Flipbook',
    frames,
  };

  return {
    pngDataUrl: atlasCanvas.toDataURL('image/png'),
    metadata,
    metadataJson: JSON.stringify(metadata, null, 2),
  };
}
