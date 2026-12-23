import type { FlipbookMetadata, VfxProject } from '../schema/vfxProjectSchema.js';

/**
 * Typed adapter contract for future CP05 Phaser 2D / 2.5D integration.
 * No Phaser dependency required in CP01 prototype.
 */
export interface PhaserFlipbookConfig {
  textureKey: string;
  animationKey: string;
  frameWidth: number;
  frameHeight: number;
  padding: number;
  frameRate: number;
  repeat: number;
  originX: number;
  originY: number;
  framesCount: number;
}

export function buildPhaserFlipbookConfig(meta: FlipbookMetadata): PhaserFlipbookConfig {
  return {
    textureKey: `vfx_${meta.effectId}`,
    animationKey: `vfx_play_${meta.effectId}`,
    frameWidth: meta.cellSize,
    frameHeight: meta.cellSize,
    padding: meta.padding,
    frameRate: meta.fps,
    repeat: meta.loop ? -1 : 0,
    originX: meta.pivot.x,
    originY: meta.pivot.y,
    framesCount: meta.frameCount,
  };
}

export function getPhaserSpawnRecipe(project: VfxProject): { id: string; blendMode: string; durationMs: number } {
  const hasAdditive = project.layers.some((l) => l.blendMode === 'additive');
  return {
    id: project.id,
    blendMode: hasAdditive ? 'ADD' : 'NORMAL',
    durationMs: Math.round(project.duration * 1000),
  };
}
