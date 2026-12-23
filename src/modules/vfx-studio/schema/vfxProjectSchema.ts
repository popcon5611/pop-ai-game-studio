import { z } from 'zod';

export const VFX_SCHEMA_VERSION = '1.1.0' as const;
export const SUPPORTED_VFX_SCHEMA_VERSIONS = ['1.0.0', '1.1.0'] as const;

export const QualityTierSchema = z.enum(['low', 'medium', 'high']);
export type QualityTier = z.infer<typeof QualityTierSchema>;

export const QUALITY_PARTICLE_CAP: Record<QualityTier, number> = {
  low: 600,
  medium: 1500,
  high: 3200,
};

export const ProceduralTextureIdSchema = z.enum([
  'flame_tongue',
  'smoke_billow',
  'spark_streak',
  'shockwave_ring',
  'slash_crescent',
  'magic_circle_outer',
  'magic_circle_inner',
  'arcane_diamond',
  'debris_shard',
  'lightning_bolt',
  'ice_crystal',
  'heal_cross_leaf',
  'hex_shield_cell',
  'portal_vortex',
  'light_pillar',
]);
export type ProceduralTextureId = z.infer<typeof ProceduralTextureIdSchema>;

export const BlendModeSchema = z.enum(['additive', 'screen', 'soft_glow', 'alpha']);
export type BlendMode = z.infer<typeof BlendModeSchema>;

export const ShaderIdSchema = z.enum([
  'standard_particle',
  'flame_dissolve',
  'slash_wipe',
  'rune_glow',
  'lightning_flicker',
  'fresnel_haze',
]);
export type ShaderId = z.infer<typeof ShaderIdSchema>;

export const SHADER_ID_INDEX: Record<ShaderId, number> = {
  standard_particle: 0,
  flame_dissolve: 1,
  slash_wipe: 2,
  rune_glow: 3,
  lightning_flicker: 4,
  fresnel_haze: 5,
};

export const EmitterShapeSchema = z.enum(['point', 'cone', 'ring', 'arc', 'box', 'line', 'spiral']);
export type EmitterShape = z.infer<typeof EmitterShapeSchema>;

export const SimulationSpaceSchema = z.enum(['local', 'world']);
export type SimulationSpace = z.infer<typeof SimulationSpaceSchema>;

export const SizeCurvePresetSchema = z.enum([
  'linear',
  'ease_in',
  'ease_out',
  'ease_in_out',
  'bell',
  'burst_pop',
  'flame_taper',
]);
export type SizeCurvePreset = z.infer<typeof SizeCurvePresetSchema>;

export const AlphaCurvePresetSchema = z.enum(['fade_out', 'bell', 'flash_fade', 'hold_fade', 'pulse']);
export type AlphaCurvePreset = z.infer<typeof AlphaCurvePresetSchema>;

export const VelocityCurvePresetSchema = z.enum(['constant', 'burst_decay', 'accelerate', 'wave']);
export type VelocityCurvePreset = z.infer<typeof VelocityCurvePresetSchema>;

const HexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const ColorStopSchema = z.object({
  t: z.number().min(0).max(1),
  color: HexColorSchema,
});
export type ColorStop = z.infer<typeof ColorStopSchema>;

export const VfxLayerSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  nameTh: z.string().min(1),
  enabled: z.boolean().default(true),
  textureId: ProceduralTextureIdSchema,
  blendMode: BlendModeSchema,
  shaderId: ShaderIdSchema.default('standard_particle'),
  emitterShape: EmitterShapeSchema,
  space: SimulationSpaceSchema.default('local'),
  offsetX: z.number().default(0),
  offsetY: z.number().default(0),
  radius: z.number().min(0).max(500).default(0),
  arcSweepDeg: z.number().min(1).max(360).default(120),
  boxWidth: z.number().min(0).max(600).default(40),
  boxHeight: z.number().min(0).max(600).default(20),
  emissionRate: z.number().min(0).max(800),
  burstCount: z.number().int().min(0).max(600).default(0),
  burstTime: z.number().min(0).max(30).default(0),
  lifetimeMin: z.number().min(0.05).max(15),
  lifetimeMax: z.number().min(0.05).max(15),
  speedMin: z.number().min(0).max(1200),
  speedMax: z.number().min(0).max(1200),
  tangentialSpeed: z.number().min(-800).max(800).default(0),
  radialAttract: z.number().min(-500).max(500).default(0),
  directionDeg: z.number().min(-360).max(360).default(-90),
  spreadDeg: z.number().min(0).max(360).default(30),
  gravityX: z.number().min(-1200).max(1200).default(0),
  gravityY: z.number().min(-1200).max(1200).default(0),
  windX: z.number().min(-600).max(600).default(0),
  windY: z.number().min(-600).max(600).default(0),
  acceleration: z.number().min(-800).max(800).default(0),
  drag: z.number().min(0).max(10).default(0),
  turbulenceStrength: z.number().min(0).max(600).default(0),
  turbulenceScale: z.number().min(0.1).max(10).default(1.0),
  curlNoiseStrength: z.number().min(0).max(400).default(0),
  startSize: z.number().min(1).max(512),
  endSize: z.number().min(0).max(512),
  sizeCurve: SizeCurvePresetSchema.default('linear'),
  alphaCurve: AlphaCurvePresetSchema.default('fade_out'),
  velocityCurve: VelocityCurvePresetSchema.default('constant'),
  startRotationDeg: z.number().min(-360).max(360).default(0),
  rotationJitterDeg: z.number().min(0).max(360).default(0),
  angularVelocityMin: z.number().min(-720).max(720).default(0),
  angularVelocityMax: z.number().min(-720).max(720).default(0),
  alignToVelocity: z.boolean().default(false),
  startColor: HexColorSchema,
  midColor: HexColorSchema,
  endColor: HexColorSchema,
  colorStops: z.array(ColorStopSchema).optional(),
  startAlpha: z.number().min(0).max(1).default(1),
  peakAlpha: z.number().min(0).max(1).default(1),
  endAlpha: z.number().min(0).max(1).default(0),
  glow: z.number().min(0).max(3).default(0.4),
  trailLength: z.number().int().min(0).max(16).default(0),
  trailWidthScale: z.number().min(0.1).max(2.0).default(0.5),
  delay: z.number().min(0).max(15).default(0),
  duration: z.number().min(0.1).max(30).default(2.0),
  loop: z.boolean().default(true),
  sizeAspectY: z.number().min(0.15).max(6).default(1),
  zOrder: z.number().int().default(0),
});
export type VfxLayer = z.infer<typeof VfxLayerSchema>;

export const VfxProjectSchema = z.object({
  schemaVersion: z.enum(SUPPORTED_VFX_SCHEMA_VERSIONS).default(VFX_SCHEMA_VERSION),
  id: z.string().min(1),
  name: z.string().min(1),
  nameTh: z.string().min(1),
  category: z.enum(['elemental', 'combat', 'magic', 'support', 'gameplay', 'custom']).default('custom'),
  descriptionTh: z.string().default(''),
  descriptionEn: z.string().default(''),
  duration: z.number().min(0.2).max(30).default(2.0),
  loop: z.boolean().default(true),
  seed: z.number().int().default(202602),
  qualityTier: QualityTierSchema.default('medium'),
  previewPeakTime: z.number().min(0).max(30).default(0.45),
  bloomIntensity: z.number().min(0).max(1.5).default(0.42),
  bloomThreshold: z.number().min(0.2).max(1.0).default(0.58),
  distortionStrength: z.number().min(0).max(1.0).default(0),
  provenance: z.object({
    author: z.string().default('POP AI GAME STUDIO (Original Procedural)'),
    license: z.string().default('MIT / Project Original'),
    source: z.string().default('procedural-no-external-assets'),
  }).default({
    author: 'POP AI GAME STUDIO (Original Procedural)',
    license: 'MIT / Project Original',
    source: 'procedural-no-external-assets',
  }),
  layers: z.array(VfxLayerSchema).min(1),
});
export type VfxProject = z.infer<typeof VfxProjectSchema>;

export const FlipbookExportOptionsSchema = z.object({
  frameCount: z.union([z.literal(16), z.literal(36), z.literal(64)]).default(16),
  cellSize: z.union([z.literal(128), z.literal(256), z.literal(512)]).default(128),
  padding: z.number().int().min(0).max(16).default(2),
  fps: z.number().positive().max(120).default(16),
  duration: z.number().min(0.1).max(15).default(1.0),
  syncMode: z.enum(['by_fps', 'by_duration']).default('by_duration'),
  includeInitialBurstStep: z.boolean().default(true),
  loop: z.boolean().default(false),
  pivotX: z.number().min(0).max(1).default(0.5),
  pivotY: z.number().min(0).max(1).default(0.5),
  supersample: z.union([z.literal(1), z.literal(2)]).default(1),
  warmupTime: z.number().min(0).max(5).default(0),
});
export type FlipbookExportOptions = z.infer<typeof FlipbookExportOptionsSchema>;

export const FlipbookFrameSchema = z.object({
  index: z.number().int().min(0),
  time: z.number(),
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  w: z.number().int().min(1),
  h: z.number().int().min(1),
  u0: z.number().min(0).max(1),
  v0: z.number().min(0).max(1),
  u1: z.number().min(0).max(1),
  v1: z.number().min(0).max(1),
});

export const FlipbookMetadataSchema = z.object({
  format: z.literal('pop-vfx-flipbook'),
  schemaVersion: z.enum(SUPPORTED_VFX_SCHEMA_VERSIONS),
  effectId: z.string(),
  effectName: z.string(),
  atlasWidth: z.number().int().positive(),
  atlasHeight: z.number().int().positive(),
  cols: z.number().int().positive(),
  rows: z.number().int().positive(),
  cellSize: z.number().int().positive(),
  padding: z.number().int().min(0),
  frameCount: z.number().int().positive(),
  fps: z.number().positive(),
  duration: z.number().positive(),
  frameDt: z.number().positive(),
  syncMode: z.enum(['by_fps', 'by_duration']),
  includeInitialBurstStep: z.boolean(),
  loop: z.boolean(),
  pivot: z.object({ x: z.number(), y: z.number() }),
  supersample: z.number().int().min(1),
  exportDurationMs: z.number().min(0),
  provenance: z.string(),
  frames: z.array(FlipbookFrameSchema),
});
export type FlipbookMetadata = z.infer<typeof FlipbookMetadataSchema>;

export function parseVfxProjectJson(jsonText: string): VfxProject {
  const parsed: unknown = JSON.parse(jsonText);
  return VfxProjectSchema.parse(parsed);
}

export function serializeVfxProjectJson(project: VfxProject): string {
  const validated = VfxProjectSchema.parse({
    ...project,
    schemaVersion: VFX_SCHEMA_VERSION,
  });
  return JSON.stringify(validated, null, 2);
}

export function hexToRgbNormalized(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = Number.parseInt(clean, 16);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return [r, g, b];
}

/**
 * Returns interpolation progress k in [0, 1] from startSize (k=0) to endSize (k=1).
 * Curves shape the rate of transition WITHOUT swapping startSize and endSize.
 */
export function evaluateSizeCurve(u: number, preset: SizeCurvePreset): number {
  const t = Math.max(0, Math.min(1, u));
  switch (preset) {
    case 'ease_in':
      return Math.pow(t, 2.2);
    case 'ease_out':
      return 1 - Math.pow(1 - t, 2.2);
    case 'ease_in_out':
      return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    case 'bell':
      return Math.sin(t * Math.PI);
    case 'burst_pop':
      return t < 0.2 ? 0.1 * (t / 0.2) : 0.1 + 0.9 * Math.pow((t - 0.2) / 0.8, 1.4);
    case 'flame_taper':
      return t < 0.25 ? 0.05 * (t / 0.25) : 0.05 + 0.95 * Math.pow((t - 0.25) / 0.75, 1.35);
    case 'linear':
    default:
      return t;
  }
}

export function evaluateAlphaCurve(
  u: number,
  preset: AlphaCurvePreset,
  startAlpha: number,
  peakAlpha: number,
  endAlpha: number
): number {
  const t = Math.max(0, Math.min(1, u));
  switch (preset) {
    case 'bell':
      return t < 0.5
        ? startAlpha + (peakAlpha - startAlpha) * Math.sin(t * Math.PI)
        : endAlpha + (peakAlpha - endAlpha) * Math.sin(t * Math.PI);
    case 'flash_fade':
      return t < 0.12
        ? startAlpha + (peakAlpha - startAlpha) * (t / 0.12)
        : peakAlpha + (endAlpha - peakAlpha) * Math.pow((t - 0.12) / 0.88, 1.45);
    case 'hold_fade':
      return t < 0.68
        ? startAlpha + (peakAlpha - startAlpha) * Math.min(1, t / 0.18)
        : peakAlpha + (endAlpha - peakAlpha) * ((t - 0.68) / 0.32);
    case 'pulse':
      return (startAlpha + (peakAlpha - startAlpha) * (0.65 + 0.35 * Math.sin(t * Math.PI * 4))) * (1 - t * 0.25) + endAlpha * t * 0.25;
    case 'fade_out':
    default:
      if (t < 0.35) return startAlpha + (peakAlpha - startAlpha) * (t / 0.35);
      return peakAlpha + (endAlpha - peakAlpha) * ((t - 0.35) / 0.65);
  }
}

export function evaluateVelocityFactor(u: number, preset: VelocityCurvePreset): number {
  const t = Math.max(0, Math.min(1, u));
  switch (preset) {
    case 'burst_decay':
      return Math.pow(1 - t, 1.8) + 0.18;
    case 'accelerate':
      return 0.45 + t * 1.15;
    case 'wave':
      return 0.75 + 0.35 * Math.sin(t * Math.PI * 3);
    case 'constant':
    default:
      return 1.0;
  }
}
