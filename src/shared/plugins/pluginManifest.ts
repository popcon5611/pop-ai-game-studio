import { z } from 'zod';

export const PluginCapabilitySchema = z.enum([
  'template',
  'theme',
  'module_preset',
  'data_pack',
]);
export type PluginCapability = z.infer<typeof PluginCapabilitySchema>;

/**
 * Declarative Plugin & Extension Manifest (User Addition #7).
 * Arbitrary code execution is strictly forbidden (allowArbitraryCode: false).
 */
export const PluginManifestSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-_]{2,60}$/),
  nameTh: z.string().min(1).max(120),
  version: z.string().min(1).max(32),
  author: z.string().min(1).max(80),
  license: z.string().min(1).max(60),
  capabilities: z.array(PluginCapabilitySchema).min(1),
  allowArbitraryCode: z.literal(false),
  descriptionTh: z.string().max(300).default(''),
});
export type PluginManifest = z.infer<typeof PluginManifestSchema>;

export const BUILTIN_SAFE_EXTENSIONS: PluginManifest[] = [
  {
    id: 'pop-starter-fantasy-pack',
    nameTh: 'ชุดเทมเพลตและโมเดลแฟนตาซี (Built-in Pack)',
    version: '1.0.0',
    author: 'POP Studio Core',
    license: 'MIT (templates); CC0-1.0 (built-in art)',
    capabilities: ['template', 'data_pack'],
    allowArbitraryCode: false,
    descriptionTh: 'ชุดภาพ 2D และโมเดล 3D สำเร็จรูปสำหรับสร้างเกมแฟนตาซีแบบออฟไลน์',
  },
  {
    id: 'pop-dark-premium-theme',
    nameTh: 'ธีม Dark Premium Professional',
    version: '1.0.0',
    author: 'POP Studio Core',
    license: 'MIT',
    capabilities: ['theme'],
    allowArbitraryCode: false,
    descriptionTh: 'ชุดสีและตัวอักษรมาตรฐานที่ออกแบบให้สบายตาและอ่านง่ายทั้ง 1366x768 และ 1920x1080',
  },
  {
    id: 'pop-rpg-module-preset',
    nameTh: 'ชุดโมดูล RPG พื้นฐาน (Preset)',
    version: '1.0.0',
    author: 'POP Studio Core',
    license: 'MIT',
    capabilities: ['module_preset'],
    allowArbitraryCode: false,
    descriptionTh: 'การตั้งค่ามาตรฐานสำหรับระบบกระเป๋า ร้านค้า ภารกิจ และเซฟเกม',
  },
];

export function validatePluginManifest(raw: unknown): {
  ok: boolean;
  manifest?: PluginManifest;
  errorTh?: string;
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errorTh: 'Manifest ของ Plugin ไม่ถูกต้อง (ต้องเป็น JSON Object)' };
  }
  const rec = raw as Record<string, unknown>;
  if (rec.allowArbitraryCode !== false) {
    return {
      ok: false,
      errorTh: 'ปฏิเสธ Plugin เพื่อความปลอดภัย: ไม่อนุญาตให้รันโค้ดที่ไม่น่าเชื่อถือโดยอัตโนมัติ (allowArbitraryCode ต้องเป็น false)',
    };
  }
  const parsed = PluginManifestSchema.safeParse(rec);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      errorTh: `Plugin Manifest ไม่ผ่านการตรวจสอบ: ${issue?.path.join('.') ?? 'root'} (${issue?.message ?? 'invalid'})`,
    };
  }
  return { ok: true, manifest: parsed.data };
}
