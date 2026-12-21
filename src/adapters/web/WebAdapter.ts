import type { GameProject } from '../../shared/schema/projectSchema.js';
import type { AdapterValidationIssue, AdapterValidationResult, IPlatformAdapter } from '../types.js';

export const WebAdapter: IPlatformAdapter = {
  platform: 'web',
  displayName: 'Web Game (HTML5 / Phaser 2D & Three.js 3D)',
  targetMilestone: 'V0.3',
  isExportImplemented: true,
  capabilities: {
    dimensions: ['2D', '2.5D', '3D'],
    multiplayer: ['singleplayer', 'offline_lan', 'online'],
    maxRecommendedEntities: 1500,
    outputFormat: 'Standalone Offline HTML5 Bundle (Phaser 3.90 / Three.js + Rapier)',
  },
  validateProjectReadiness(project: GameProject): AdapterValidationResult {
    const issues: AdapterValidationIssue[] = [];
    const activeScene = project.scenes.find((s) => s.id === project.activeSceneId) ?? project.scenes[0];
    const entityCount = project.scenes.reduce((sum, s) => sum + s.entities.length, 0);

    if (!activeScene || activeScene.entities.length === 0) {
      issues.push({
        severity: 'warning',
        code: 'WEB_EMPTY_SCENE',
        messageTh: 'ฉากยังว่างอยู่ — แนะนำให้วางวัตถุและตัวละครก่อนส่งออก',
        messageEn: 'Scene is empty. Add objects and a player before exporting.',
      });
    }

    const hasPlayer = activeScene?.entities.some(
      (e) => e.kind === 'player' || Boolean(e.components.playerController) || Boolean(e.components.characterController3d)
    );
    if (!hasPlayer) {
      issues.push({
        severity: 'warning',
        code: 'WEB_NO_PLAYER',
        messageTh: 'ยังไม่พบตัวละครผู้เล่น (Player) ในฉากนี้ (ผู้เล่นจะไม่สามารถเดินได้)',
        messageEn: 'No Player controller found in active scene.',
      });
    }

    if (entityCount > 1500) {
      issues.push({
        severity: 'warning',
        code: 'WEB_GTX1060_BUDGET',
        messageTh: `พบวัตถุ ${entityCount} ชิ้น (แนะนำ <= 1,500 ชิ้นเพื่อความลื่นไหล)`,
        messageEn: `Found ${entityCount} entities (recommended <= 1,500).`,
      });
    }

    issues.push({
      severity: 'info',
      code: 'WEB_EXPORT_READY',
      messageTh: `พร้อมส่งออกเกม ${project.dimension} เป็น Standalone Web Build (ทำงานแยกจาก Studio Backend 100%)`,
      messageEn: `Ready to export ${project.dimension} Standalone Web Build (zero Studio backend dependency).`,
    });

    return {
      platform: 'web',
      readyForSchema: !issues.some((i) => i.severity === 'error'),
      exportImplemented: project.dimension === '2D' || project.dimension === '3D',
      targetMilestone: 'V0.3',
      issues,
    };
  },
};
