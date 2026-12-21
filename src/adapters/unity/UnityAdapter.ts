import type { GameProject } from '../../shared/schema/projectSchema.js';
import type { AdapterValidationIssue, AdapterValidationResult, IPlatformAdapter } from '../types.js';

export const UnityAdapter: IPlatformAdapter = {
  platform: 'unity',
  displayName: 'Unity 6 (C# / Scenes / Prefabs)',
  targetMilestone: 'V0.8',
  isExportImplemented: false,
  capabilities: {
    dimensions: ['2D', '2.5D', '3D'],
    multiplayer: ['singleplayer', 'offline_lan', 'online'],
    maxRecommendedEntities: 5000,
    outputFormat: 'Unity 6 Project Manifest + Scene JSON + C# Stubs',
  },
  validateProjectReadiness(project: GameProject): AdapterValidationResult {
    const issues: AdapterValidationIssue[] = [];
    if (project.scenes.some((s) => !/^[a-zA-Z0-9_-]+$/.test(s.name))) {
      issues.push({
        severity: 'warning',
        code: 'UNITY_SCENE_NAME_CHARS',
        messageTh: 'แนะนำให้ใช้ชื่อ Scene เป็นภาษาอังกฤษ/ตัวเลข เพื่อความเข้ากันได้กับไฟล์ .unity',
        messageEn: 'Recommend ASCII scene names for .unity asset compatibility.',
      });
    }
    issues.push({
      severity: 'info',
      code: 'UNITY_EXPORT_V08',
      messageTh: 'ระบบสร้างโปรเจกต์ Unity 6 จริงกำหนดพัฒนาใน V0.8 (รอบนี้ตรวจสอบ Schema และความพร้อมเท่านั้น)',
      messageEn: 'Actual Unity 6 project generator is scheduled for V0.8.',
    });
    return {
      platform: 'unity',
      readyForSchema: !issues.some((i) => i.severity === 'error'),
      exportImplemented: false,
      targetMilestone: 'V0.8',
      issues,
    };
  },
};
