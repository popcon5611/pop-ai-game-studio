import type { FlipbookMetadata, VfxProject } from '../schema/vfxProjectSchema.js';

/**
 * Typed adapter contract for future CP05 Three.js 3D integration.
 * No Three.js dependency required in CP01 prototype.
 */
export interface ThreeBillboardVfxConfig {
  effectId: string;
  cols: number;
  rows: number;
  totalFrames: number;
  fps: number;
  loop: boolean;
  blending: 'AdditiveBlending' | 'NormalBlending';
  depthWrite: false;
  pivot: [number, number];
}

export function buildThreeBillboardConfig(
  project: VfxProject,
  meta: FlipbookMetadata
): ThreeBillboardVfxConfig {
  const allAlpha = project.layers.every((l) => l.blendMode === 'alpha');
  return {
    effectId: project.id,
    cols: meta.cols,
    rows: meta.rows,
    totalFrames: meta.frameCount,
    fps: meta.fps,
    loop: meta.loop,
    blending: allAlpha ? 'NormalBlending' : 'AdditiveBlending',
    depthWrite: false,
    pivot: [meta.pivot.x, meta.pivot.y],
  };
}
