/**
 * Shared zero-DOM catalog of the 10 built-in POP VFX STUDIO presets.
 * Used by both server/MCP tools (tsconfig.server.json) and React UI / runtimes.
 */
export interface VfxPresetSummary {
  id: string;
  name: string;
  nameTh: string;
  duration: number;
  loop: boolean;
  layerCount: number;
  defaultScale3d: number;
  recommendedBlend: 'additive' | 'normal';
}

export const VFX_PRESET_CATALOG: VfxPresetSummary[] = [
  {
    id: 'preset_fire',
    name: 'Fire',
    nameTh: 'ไฟลุกไหม้',
    duration: 2.4,
    loop: true,
    layerCount: 5,
    defaultScale3d: 2.8,
    recommendedBlend: 'additive',
  },
  {
    id: 'preset_smoke',
    name: 'Smoke',
    nameTh: 'ควัน',
    duration: 3.0,
    loop: true,
    layerCount: 3,
    defaultScale3d: 3.2,
    recommendedBlend: 'normal',
  },
  {
    id: 'preset_explosion',
    name: 'Explosion',
    nameTh: 'ระเบิด',
    duration: 1.5,
    loop: true,
    layerCount: 6,
    defaultScale3d: 4.0,
    recommendedBlend: 'additive',
  },
  {
    id: 'preset_sword_slash',
    name: 'Sword Slash',
    nameTh: 'ฟันดาบ',
    duration: 1.0,
    loop: true,
    layerCount: 4,
    defaultScale3d: 3.0,
    recommendedBlend: 'additive',
  },
  {
    id: 'preset_magic_circle',
    name: 'Magic Circle',
    nameTh: 'วงเวท',
    duration: 3.0,
    loop: true,
    layerCount: 5,
    defaultScale3d: 3.8,
    recommendedBlend: 'additive',
  },
  {
    id: 'preset_lightning_strike',
    name: 'Lightning Strike',
    nameTh: 'สายฟ้าฟาด',
    duration: 1.2,
    loop: true,
    layerCount: 5,
    defaultScale3d: 3.8,
    recommendedBlend: 'additive',
  },
  {
    id: 'preset_ice_burst',
    name: 'Ice Burst',
    nameTh: 'ระเบิดน้ำแข็ง',
    duration: 1.6,
    loop: true,
    layerCount: 4,
    defaultScale3d: 3.2,
    recommendedBlend: 'additive',
  },
  {
    id: 'preset_healing_aura',
    name: 'Healing Aura',
    nameTh: 'ออร่าฮีล',
    duration: 2.8,
    loop: true,
    layerCount: 4,
    defaultScale3d: 3.0,
    recommendedBlend: 'additive',
  },
  {
    id: 'preset_energy_shield',
    name: 'Energy Shield',
    nameTh: 'โล่พลังงาน',
    duration: 2.6,
    loop: true,
    layerCount: 4,
    defaultScale3d: 3.2,
    recommendedBlend: 'additive',
  },
  {
    id: 'preset_portal',
    name: 'Portal',
    nameTh: 'พอร์ทัลมิติ',
    duration: 3.0,
    loop: true,
    layerCount: 4,
    defaultScale3d: 4.4,
    recommendedBlend: 'additive',
  },
];

export function findVfxPresetSummary(idOrName: string): VfxPresetSummary | undefined {
  const key = idOrName.trim().toLowerCase();
  return VFX_PRESET_CATALOG.find(
    (p) =>
      p.id.toLowerCase() === key ||
      p.name.toLowerCase() === key ||
      p.name.toLowerCase().replace(/\s+/g, '_') === key ||
      p.id.replace('preset_', '') === key
  );
}
