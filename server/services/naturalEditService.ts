import type { BackupService } from './backupService.js';
import type { ProjectService } from './projectService.js';
import { makeStableId } from '../../src/shared/schema/projectSchema.js';
import { runVisualQualityAudit } from '../../src/shared/audit/visualQualityAudit.js';
import { buildBuildingEntityFromImage, buildCharacterEntityFromImage, buildObjectEntityFromImage } from '../../src/shared/assets/imageToAssetBuilder.js';

export interface NaturalEditResult {
  projectId: string;
  sceneId: string;
  instruction: string;
  appliedActionsTh: string[];
  checkpointBackupId: string;
  revision: number;
  auditScore: number;
}

function parseCount(text: string, fallback = 1): number {
  const m = text.match(/(\d{1,2})/);
  return m ? Math.max(1, Math.min(10, Number(m[1]))) : fallback;
}

export class NaturalEditService {
  constructor(
    private readonly projectService: ProjectService,
    private readonly backupService: BackupService
  ) {}

  applyNaturalLanguageEdit(
    projectId: string,
    instruction: string,
    sceneId?: string
  ): NaturalEditResult {
    const clean = instruction.trim();
    const lower = clean.toLowerCase();
    const project = this.projectService.openProject(projectId);
    const cp = this.backupService.createBackup(projectId, `Pre-Edit: ${clean.slice(0, 40)}`, 'checkpoint');
    const scene = project.scenes.find((s) => s.id === (sceneId || project.activeSceneId)) ?? project.scenes[0];
    const appliedActionsTh: string[] = [];

    // Time of day / weather
    if (/กลางคืน|night|มืด/.test(lower)) {
      scene.worldAtmosphere = { ...(scene.worldAtmosphere ?? { weather: 'clear', weatherIntensity: 0.5 }), timeOfDay: 'night' };
      if (scene.environment3d) {
        scene.environment3d.skyColor = '#0F172A';
        scene.environment3d.ambientIntensity = 0.35;
        scene.environment3d.sunIntensity = 0.45;
      }
      appliedActionsTh.push('เปลี่ยนบรรยากาศเป็นเวลากลางคืน');
    } else if (/ตอนเย็น|sunset|พระอาทิตย์ตก/.test(lower)) {
      scene.worldAtmosphere = { ...(scene.worldAtmosphere ?? { weather: 'clear', weatherIntensity: 0.5 }), timeOfDay: 'sunset' };
      if (scene.environment3d) {
        scene.environment3d.skyColor = '#7C2D12';
        scene.environment3d.sunColor = '#FB923C';
      }
      appliedActionsTh.push('เปลี่ยนบรรยากาศเป็นตอนเย็น (Sunset)');
    } else if (/ตอนเช้า|กลางวัน|day|dawn/.test(lower)) {
      scene.worldAtmosphere = { ...(scene.worldAtmosphere ?? { weather: 'clear', weatherIntensity: 0.5 }), timeOfDay: 'day' };
      if (scene.environment3d) {
        scene.environment3d.skyColor = '#1E3A5F';
        scene.environment3d.ambientIntensity = 0.72;
        scene.environment3d.sunIntensity = 1.4;
      }
      appliedActionsTh.push('เปลี่ยนบรรยากาศเป็นกลางวัน');
    }

    if (/ฝน|rain/.test(lower)) {
      scene.worldAtmosphere = { ...(scene.worldAtmosphere ?? { timeOfDay: 'day' }), weather: 'rain', weatherIntensity: 0.65 };
      appliedActionsTh.push('เปิดเอฟเฟกต์ฝนตก');
    } else if (/หิมะ|snow/.test(lower)) {
      scene.worldAtmosphere = { ...(scene.worldAtmosphere ?? { timeOfDay: 'day' }), weather: 'snow', weatherIntensity: 0.6 };
      appliedActionsTh.push('เปิดเอฟเฟกต์หิมะตก');
    }

    // Visual quality boost
    if (/สวยขึ้น|กราฟิก|ultra|high quality|visual/.test(lower)) {
      project.settings.graphicsPreset = 'high';
      scene.visualQuality = {
        lightingEnabled: true,
        shadowsEnabled: true,
        particlesEnabled: true,
        parallaxEnabled: true,
        waterShimmer: true,
        cameraShake: true,
        pixelPerfect: scene.visualQuality?.pixelPerfect ?? false,
        toneMapping: 'aces',
        bloomStrength: 0.35,
        fogDensity: 0.3,
        dayNightSpeed: 0,
      };
      if (scene.environment3d) scene.environment3d.shadowsEnabled = true;
      appliedActionsTh.push('ยกระดับคุณภาพกราฟิกเป็น High (ACES Tone Mapping + Soft Shadows + Particles)');
    }

    // Spawn entities
    if (/บ้าน|อาคาร|house|building/.test(lower)) {
      const n = parseCount(lower, 1);
      for (let i = 0; i < n; i++) {
        scene.entities.push(
          buildBuildingEntityFromImage({
            name: `House_Added_${i + 1}`,
            dimension: scene.dimension,
            position: scene.dimension === '3D' ? { x: -10 + i * 8, y: 2, z: -10 } : { x: 420 + i * 160, y: 220, z: 0 },
          })
        );
      }
      appliedActionsTh.push(`เพิ่มอาคาร/บ้านจำนวน ${n} หลัง`);
    }

    if (/มอน|ศัตรู|monster|enemy/.test(lower)) {
      const n = parseCount(lower, 2);
      for (let i = 0; i < n; i++) {
        scene.entities.push(
          buildCharacterEntityFromImage({
            name: `Monster_${i + 1}`,
            role: 'enemy',
            dimension: scene.dimension,
            position: scene.dimension === '3D' ? { x: 6 + i * 3, y: 1.2, z: -4 } : { x: 560 + i * 80, y: 360, z: 0 },
          })
        );
      }
      appliedActionsTh.push(`เพิ่มมอนสเตอร์จำนวน ${n} ตัว`);
    }

    if (/ต้นไม้|tree/.test(lower)) {
      const n = parseCount(lower, 3);
      for (let i = 0; i < n; i++) {
        scene.entities.push(
          buildObjectEntityFromImage({
            name: `Tree_Added_${i + 1}`,
            objectType: 'tree',
            dimension: scene.dimension,
            position: scene.dimension === '3D' ? { x: -14 + i * 6, y: 1.4, z: 8 } : { x: 180 + i * 110, y: 180, z: 0 },
          })
        );
      }
      appliedActionsTh.push(`เพิ่มต้นไม้จำนวน ${n} ต้น`);
    }

    if (/รถ|car|vehicle/.test(lower)) {
      scene.entities.push(
        buildObjectEntityFromImage({
          name: 'Car_Added',
          objectType: 'vehicle',
          dimension: scene.dimension,
          position: scene.dimension === '3D' ? { x: 0, y: 0.8, z: 4 } : { x: 340, y: 420, z: 0 },
        })
      );
      appliedActionsTh.push('เพิ่มยานพาหนะ (รถ) ที่ขับได้');
    }

    if (/บอส|boss/.test(lower)) {
      scene.entities.push(
        buildCharacterEntityFromImage({
          name: 'Boss_Added',
          role: 'boss',
          dimension: scene.dimension,
          position: scene.dimension === '3D' ? { x: 0, y: 1.8, z: -14 } : { x: 880, y: 360, z: 0 },
        })
      );
      appliedActionsTh.push('เพิ่มบอสประจำฉาก');
    }

    // Speed tuning
    if (/เดินเร็วขึ้น|faster|speed/.test(lower)) {
      const player = scene.entities.find((e) => e.kind === 'player');
      if (player?.components.playerController) {
        player.components.playerController.moveSpeed = Math.round(player.components.playerController.moveSpeed * 1.25);
        appliedActionsTh.push(`เพิ่มความเร็วตัวละครเป็น ${player.components.playerController.moveSpeed}`);
      } else if (player?.components.characterController3d) {
        player.components.characterController3d.moveSpeed = Number((player.components.characterController3d.moveSpeed * 1.25).toFixed(1));
        appliedActionsTh.push(`เพิ่มความเร็วตัวละคร 3D เป็น ${player.components.characterController3d.moveSpeed}`);
      }
    }

    // Easier difficulty
    if (/ง่ายขึ้น|ลดความยาก|easier/.test(lower)) {
      const player = scene.entities.find((e) => e.kind === 'player');
      if (player?.components.health) {
        player.components.health.max += 3;
        player.components.health.current = player.components.health.max;
      }
      appliedActionsTh.push('เพิ่ม HP ผู้เล่น +3 เพื่อให้เล่นง่ายขึ้น');
    }

    // Shop module hint
    if (/ร้านค้า|shop/.test(lower)) {
      if (!project.modules.some((m) => m.moduleKey === 'shop')) {
        project.modules.push({ id: makeStableId('mod'), moduleKey: 'shop', enabled: true, config: {} });
      }
      appliedActionsTh.push('เปิดใช้งานระบบร้านค้า (Shop)');
    }

    if (appliedActionsTh.length === 0) {
      appliedActionsTh.push('ไม่พบคำสั่งที่ตรงกับคีย์เวิร์ด (ลอง: "เปลี่ยนเป็นเวลากลางคืน", "เพิ่มบ้าน 2 หลัง", "เพิ่มมอนสเตอร์ 3 ตัว", "ทำตัวละครเดินเร็วขึ้น", "ทำภาพให้สวยขึ้น")');
    }

    project.updatedAt = new Date().toISOString();
    const saved = this.projectService.saveProject(projectId, project, { skipAutoBackup: true });
    const revision = this.projectService.getProjectRevision(projectId);
    const audit = runVisualQualityAudit(saved, scene.id);

    return {
      projectId,
      sceneId: scene.id,
      instruction: clean,
      appliedActionsTh,
      checkpointBackupId: cp.id,
      revision,
      auditScore: audit.score,
    };
  }
}
