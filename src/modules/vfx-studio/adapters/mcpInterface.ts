import type { FlipbookExportOptions, VfxLayer, VfxProject } from '../schema/vfxProjectSchema.js';

/**
 * Planned MCP Tool interface for CP06 (ChatGPT / Codex / Neon integration).
 * Defined cleanly now so future AI agents can control POP VFX STUDIO without rewriting the core.
 */
export type VfxMcpToolName =
  | 'vfx_create_project'
  | 'vfx_load_preset'
  | 'vfx_add_layer'
  | 'vfx_update_layer'
  | 'vfx_export_flipbook'
  | 'vfx_preview_capture'
  | 'vfx_attach_to_entity';

export interface VfxMcpToolContract {
  vfx_create_project: { name: string; duration?: number; loop?: boolean; seed?: number };
  vfx_load_preset: { presetId: string };
  vfx_add_layer: { layer: Partial<VfxLayer> };
  vfx_update_layer: { layerId: string; patch: Partial<VfxLayer> };
  vfx_export_flipbook: { project: VfxProject; options: FlipbookExportOptions };
  vfx_preview_capture: { timeSec: number };
  vfx_attach_to_entity: { entityId: string; effectId: string; triggerEvent?: string };
}
