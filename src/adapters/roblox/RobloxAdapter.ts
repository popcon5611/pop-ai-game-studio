import type { GameProject } from '../../shared/schema/projectSchema.js';
import type { AdapterValidationIssue, AdapterValidationResult, IPlatformAdapter } from '../types.js';

export const RobloxAdapter: IPlatformAdapter = {
  platform: 'roblox',
  displayName: 'Roblox Studio (Rojo / Luau)',
  targetMilestone: 'V0.8',
  isExportImplemented: false,
  capabilities: {
    dimensions: ['3D', '2.5D'],
    multiplayer: ['singleplayer', 'online'],
    maxRecommendedEntities: 2500,
    outputFormat: 'Rojo project.json + Luau Server/Client Scripts',
  },
  validateProjectReadiness(project: GameProject): AdapterValidationResult {
    const issues: AdapterValidationIssue[] = [];
    if (project.dimension === '2D') {
      issues.push({
        severity: 'warning',
        code: 'ROBLOX_2D_SCREEN_GUI',
        messageTh: 'โปรเจกต์ 2D บน Roblox จะถูกแปลงเป็น ScreenGui หรือมุมกล้อง Ortho 2.5D ใน V0.8',
        messageEn: '2D projects on Roblox map to ScreenGui or Ortho 2.5D camera in V0.8.',
      });
    }
    const entityCount = project.scenes.reduce((sum, s) => sum + s.entities.length, 0);
    if (entityCount > 2500) {
      issues.push({
        severity: 'warning',
        code: 'ROBLOX_HIGH_INSTANCE_COUNT',
        messageTh: `พบวัตถุ ${entityCount} ชิ้น (แนะนำ <= 2,500 ชิ้นเพื่อความลื่นไหลบนมือถือ)`,
        messageEn: `Found ${entityCount} entities (recommended <= 2,500 for mobile performance).`,
      });
    }
    issues.push({
      severity: 'info',
      code: 'ROBLOX_EXPORT_V08',
      messageTh: 'ระบบส่งออกไฟล์ Rojo / Luau จริงกำหนดพัฒนาใน V0.8 (รอบนี้ตรวจสอบ Schema และความพร้อมเท่านั้น)',
      messageEn: 'Actual Rojo / Luau export is scheduled for V0.8 (Foundation checks schema readiness only).',
    });
    return {
      platform: 'roblox',
      readyForSchema: !issues.some((i) => i.severity === 'error'),
      exportImplemented: false,
      targetMilestone: 'V0.8',
      issues,
    };
  },
};
