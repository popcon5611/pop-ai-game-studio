import type { BackupService } from './backupService.js';
import type { ProjectService } from './projectService.js';
import {
  type VisualQualityAuditReport,
  runVisualQualityAudit,
} from '../../src/shared/audit/visualQualityAudit.js';
import { sampleTerrainHeight } from '../../src/shared/world/smartWorldAssembler.js';
import { makeStableId } from '../../src/shared/schema/projectSchema.js';

export interface AutoRefinementResult {
  projectId: string;
  sceneId: string;
  beforeScore: number;
  afterScore: number;
  delta: number;
  roundsExecuted: number;
  rolledBack: boolean;
  fixesAppliedTh: string[];
  checkpointBackupId: string;
  finalAudit: VisualQualityAuditReport;
}

export class AutoRefinementService {
  constructor(
    private readonly projectService: ProjectService,
    private readonly backupService: BackupService
  ) {}

  refineProject(
    projectId: string,
    options?: { maxRounds?: number; sceneId?: string }
  ): AutoRefinementResult {
    const maxRounds = Math.max(1, Math.min(3, options?.maxRounds ?? 2));
    const original = this.projectService.openProject(projectId);
    const cp = this.backupService.createBackup(projectId, 'Pre-Auto-Refinement Checkpoint', 'checkpoint');
    const targetSceneId = options?.sceneId || original.activeSceneId;

    const beforeAudit = runVisualQualityAudit(original, targetSceneId);
    let working = structuredClone(original);
    let bestScore = beforeAudit.score;
    const fixesAppliedTh: string[] = [];
    let roundsExecuted = 0;
    let rolledBack = false;

    for (let round = 1; round <= maxRounds; round++) {
      const roundAudit = runVisualQualityAudit(working, targetSceneId);
      if (roundAudit.score >= 96 && roundAudit.issues.every((i) => i.severity !== 'error')) break;

      const scene = working.scenes.find((s) => s.id === targetSceneId) ?? working.scenes[0];
      let changed = false;

      // 1. Add missing player spawn
      if (!scene.entities.some((e) => e.kind === 'player' || e.kind === 'player_spawn')) {
        if (scene.dimension === '3D') {
          scene.entities.push({
            id: makeStableId('ent'),
            name: 'Player_Spawn',
            kind: 'player',
            tag: 'Player',
            visible: true,
            locked: false,
            color: '#3B82F6',
            position: { x: 0, y: 1.2, z: 4 },
            rotation: { x: 0, y: 0, z: 0 },
            scale: { x: 1, y: 1.8, z: 1 },
            width: 48,
            height: 48,
            zIndex: 20,
            groupId: null,
            parentId: null,
            components: {
              meshRenderer: { modelUrl: '/builtin-models/hero_adventurer_3d.glb', castShadow: true, receiveShadow: true },
              characterController3d: { moveSpeed: 6.5, runMultiplier: 1.5, jumpForce: 7.5, cameraMode: 'third_person', interactRange: 3.2 },
            },
            properties: { generatedFrom: 'ai_estimated' },
          });
        } else {
          scene.entities.push({
            id: makeStableId('ent'),
            name: 'Player_Spawn',
            kind: 'player',
            tag: 'Player',
            visible: true,
            locked: false,
            color: '#3B82F6',
            position: { x: 240, y: 280, z: 0 },
            rotation: { x: 0, y: 0, z: 0 },
            scale: { x: 1, y: 1, z: 1 },
            width: 48,
            height: 48,
            zIndex: 20,
            groupId: null,
            parentId: null,
            components: {
              spriteRenderer: { textureUrl: '/builtin-assets/fantasy_hero_sheet.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
              collider: { shape: 'box', isTrigger: false },
              physicsBody: { bodyType: 'dynamic', useGravity: false, bounce: 0, drag: 600, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
              playerController: { controlScheme: 'topdown_4way', moveSpeed: 220, runMultiplier: 1.4, jumpForce: 0 },
              cameraFollow: { enabled: true, lerp: 0.15 },
            },
            properties: { generatedFrom: 'ai_estimated' },
          });
        }
        fixesAppliedTh.push(`รอบ ${round}: เพิ่มตัวละครผู้เล่น (Player_Spawn)`);
        changed = true;
      }

      // 2. Ground floating/buried 3D objects & fill missing 2D textures
      for (const ent of scene.entities) {
        if (scene.dimension !== '3D' && ent.kind !== 'trigger_zone' && ent.kind !== 'text' && ent.kind !== 'spawn_point') {
          if (!ent.components.spriteRenderer?.textureUrl) {
            ent.components.spriteRenderer = {
              textureUrl: ent.kind === 'enemy' ? '/builtin-assets/crystal_slime_enemy.png' : '/builtin-assets/crystal_gem_sheet.png',
              tint: '#FFFFFF',
              opacity: 1,
              flipX: false,
              flipY: false,
              tileRepeat: false,
              isSpriteSheet: false,
              frameRate: 8,
            };
            fixesAppliedTh.push(`รอบ ${round}: ใส่ภาพ Sprite มาตรฐานให้ "${ent.name}"`);
            changed = true;
          }
        }
        if (scene.dimension === '3D' && scene.terrain3d && ent.kind !== 'light_3d' && ent.kind !== 'camera_3d' && ent.kind !== 'terrain') {
          const gy = sampleTerrainHeight(scene, ent.position.x, ent.position.z);
          const halfH = Math.max(0.5, ent.scale.y / 2);
          if (ent.position.y - halfH > gy + 4.0 || ent.position.y < gy - 2.0) {
            ent.position.y = Number((gy + halfH).toFixed(2));
            fixesAppliedTh.push(`รอบ ${round}: ปรับตำแหน่ง "${ent.name}" ลงบนพื้นผิว Terrain`);
            changed = true;
          }
        }
      }

      // 3. Enforce mobile touch-target size >= 44px & reduce widget overlap
      for (const scr of working.uiLayout.screens) {
        const vis = scr.widgets.filter((w) => w.visible);
        for (let i = 0; i < vis.length; i++) {
          const w = vis[i];
          if (w.type === 'button' && w.heightPx < 44) {
            w.heightPx = 44;
            fixesAppliedTh.push(`รอบ ${round}: ปรับความสูงปุ่ม "${w.labelTh}" เป็น 44px`);
            changed = true;
          }
          for (let j = i + 1; j < vis.length; j++) {
            const b = vis[j];
            if (Math.abs(w.xPercent - b.xPercent) < 8 && Math.abs(w.yPercent - b.yPercent) < 5) {
              b.yPercent = Math.min(90, b.yPercent + 10);
              fixesAppliedTh.push(`รอบ ${round}: ขยับ "${b.labelTh}" เพื่อไม่ให้ทับ "${w.labelTh}"`);
              changed = true;
            }
          }
        }
      }

      // 4. Enable default lighting/shadows & audio
      if (scene.dimension === '3D' && scene.environment3d && !scene.environment3d.shadowsEnabled) {
        scene.environment3d.shadowsEnabled = true;
        fixesAppliedTh.push(`รอบ ${round}: เปิด Soft Shadows สำหรับฉาก 3D`);
        changed = true;
      }
      if (!scene.audio?.bgmUrl) {
        scene.audio = {
          bgmUrl: scene.dimension === '3D' ? '/builtin-audio/bgm_dungeon_loop.wav' : '/builtin-audio/bgm_village_loop.wav',
          bgmVolume: 0.3,
          bgmLoop: true,
          sfxMap: { collect: '/builtin-audio/sfx_coin.wav', attack: '/builtin-audio/sfx_hit.wav' },
        };
        fixesAppliedTh.push(`รอบ ${round}: เพิ่ม BGM และ SFX พื้นฐาน`);
        changed = true;
      }

      roundsExecuted++;
      const afterRound = runVisualQualityAudit(working, targetSceneId);
      if (afterRound.score < bestScore) {
        this.backupService.restoreBackup(projectId, cp.id);
        rolledBack = true;
        working = this.projectService.openProject(projectId);
        fixesAppliedTh.push(`รอบ ${round}: คะแนนลดลง (${bestScore} → ${afterRound.score}) ทำการ Rollback กลับอัตโนมัติ`);
        break;
      }
      bestScore = afterRound.score;
      if (!changed) break;
    }

    if (!rolledBack) {
      working.updatedAt = new Date().toISOString();
      this.projectService.saveProject(projectId, working, { skipAutoBackup: true });
    }

    const finalAudit = runVisualQualityAudit(working, targetSceneId);
    return {
      projectId,
      sceneId: targetSceneId,
      beforeScore: beforeAudit.score,
      afterScore: finalAudit.score,
      delta: finalAudit.score - beforeAudit.score,
      roundsExecuted,
      rolledBack,
      fixesAppliedTh,
      checkpointBackupId: cp.id,
      finalAudit,
    };
  }
}
