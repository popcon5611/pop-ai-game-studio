import {
  findDanglingSceneReferences,
  GameProject,
  validateProjectDataTables,
} from '../schema/projectSchema.js';
import { validateVisualLogic } from '../logic/visualLogicEngine.js';

export interface PreBuildIssue {
  category: 'scene' | 'data_table' | 'visual_logic' | 'gameplay';
  severity: 'blocker' | 'warning';
  messageTh: string;
}

export interface LicenseSummaryItem {
  name: string;
  source: string;
  license: string;
}

export interface PreBuildReadinessReport {
  ready: boolean;
  blockers: PreBuildIssue[];
  warnings: PreBuildIssue[];
  licenseSummary: LicenseSummaryItem[];
}

export function runPreBuildReadinessCheck(project: GameProject): PreBuildReadinessReport {
  const blockers: PreBuildIssue[] = [];
  const warnings: PreBuildIssue[] = [];

  for (const ref of findDanglingSceneReferences(project)) {
    blockers.push({
      category: 'scene',
      severity: 'blocker',
      messageTh: ref.reasonTh,
    });
  }

  for (const tbl of validateProjectDataTables(project)) {
    blockers.push({
      category: 'data_table',
      severity: 'blocker',
      messageTh: tbl.reasonTh,
    });
  }

  for (const diag of validateVisualLogic(project)) {
    if (diag.severity === 'error') {
      blockers.push({ category: 'visual_logic', severity: 'blocker', messageTh: diag.messageTh });
    } else {
      warnings.push({ category: 'visual_logic', severity: 'warning', messageTh: diag.messageTh });
    }
  }

  const activeScene =
    project.scenes.find((s) => s.id === project.activeSceneId) ?? project.scenes[0];
  if (!activeScene) {
    blockers.push({
      category: 'scene',
      severity: 'blocker',
      messageTh: 'ไม่พบฉากใดๆ ในโปรเจกต์ (ต้องมีอย่างน้อย 1 ฉาก)',
    });
  } else {
    if (activeScene.entities.length === 0) {
      warnings.push({
        category: 'gameplay',
        severity: 'warning',
        messageTh: `ฉาก "${activeScene.name}" ยังว่างอยู่ — แนะนำให้วางวัตถุก่อนส่งออก`,
      });
    }
    if (!activeScene.entities.some((e) => e.kind === 'player' || e.components.playerController || e.components.characterController3d)) {
      warnings.push({
        category: 'gameplay',
        severity: 'warning',
        messageTh: 'ยังไม่มีตัวละครผู้เล่น (Player) ในฉากหลัก',
      });
    }
  }

  const licenseSummary: LicenseSummaryItem[] = [
    { name: 'POP AI GAME STUDIO Runtime (Phaser 3 / Three.js / Rapier)', source: 'Built-in MIT/Apache-2.0', license: 'MIT / Apache-2.0' },
    { name: 'Built-in 2D/3D Starter Assets', source: 'POP Studio Built-in Original', license: 'CC0-1.0' },
    ...project.assets.map((a) => ({
      name: a.name,
      source: a.source,
      license: a.license,
    })),
  ];

  return {
    ready: blockers.length === 0,
    blockers,
    warnings,
    licenseSummary,
  };
}
