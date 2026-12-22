import crypto from 'node:crypto';
import type { GameDimension, GameProject } from '../../src/shared/schema/projectSchema.js';
import type { BackupService } from './backupService.js';
import type { ProjectService } from './projectService.js';
import type { ExportService } from './exportService.js';
import type { AssetService } from './assetService.js';
import type { UniversalImageService, UniversalImageUploadInput } from './universalImageService.js';
import { AssetGenerationPipelineService, type AssetProvenance } from './assetGenerationPipelineService.js';
import type { StudioDatabase } from '../db/sqliteDb.js';
import {
  type ClassifiedImageRecord,
  type MultiViewGroup,
  groupMultiViewImages,
} from '../../src/shared/image/universalImageClassifier.js';
import {
  type GeneratedAssetOverride,
  type SmartAssemblyOptions,
  assembleGameFromClassifiedImages,
} from '../../src/shared/world/smartWorldAssembler.js';
import {
  type VisualQualityAuditReport,
  runVisualQualityAudit,
} from '../../src/shared/audit/visualQualityAudit.js';
import { HttpError } from '../security/pathGuard.js';

export const ONE_CLICK_STAGE_DEFS: Array<{ key: string; labelTh: string; labelEn: string }> = [
  { key: 'analyze_images', labelTh: 'วิเคราะห์รูปภาพ', labelEn: 'Analyze Images' },
  { key: 'classify_assets', labelTh: 'จัดหมวดหมู่ Asset', labelEn: 'Classify Assets' },
  { key: 'detect_style', labelTh: 'ตรวจจับสไตล์ภาพ', labelEn: 'Detect Game Style' },
  { key: 'detect_dimension', labelTh: 'เลือกมิติเกม (2D/2.5D/3D)', labelEn: 'Detect Game Dimension' },
  { key: 'generate_design', labelTh: 'วางโครงสร้างเกม', labelEn: 'Generate Game Design' },
  { key: 'generate_assets', labelTh: 'เตรียมและนำเข้า Asset', labelEn: 'Generate Assets' },
  { key: 'build_world', labelTh: 'สร้างโลกและภูมิประเทศ', labelEn: 'Build World' },
  { key: 'place_buildings', labelTh: 'จัดวางอาคาร', labelEn: 'Place Buildings' },
  { key: 'place_environment', labelTh: 'จัดวางสิ่งแวดล้อม', labelEn: 'Place Environment' },
  { key: 'generate_characters', labelTh: 'สร้างตัวละคร/NPC/ศัตรู', labelEn: 'Generate Characters' },
  { key: 'setup_animation', labelTh: 'ตั้งค่าอนิเมชัน', labelEn: 'Setup Animation' },
  { key: 'setup_physics', labelTh: 'ตั้งค่าฟิสิกส์', labelEn: 'Setup Physics' },
  { key: 'setup_colliders', labelTh: 'สร้าง Collider', labelEn: 'Setup Colliders' },
  { key: 'setup_navigation', labelTh: 'เตรียมพื้นที่เดินได้', labelEn: 'Setup Navigation' },
  { key: 'setup_camera', labelTh: 'ตั้งค่ากล้อง', labelEn: 'Setup Camera' },
  { key: 'setup_gameplay', labelTh: 'ผูกระบบการเล่น', labelEn: 'Setup Gameplay' },
  { key: 'generate_ui', labelTh: 'สร้าง UI / HUD', labelEn: 'Generate UI' },
  { key: 'setup_audio', labelTh: 'ติดตั้ง BGM & SFX', labelEn: 'Setup Audio' },
  { key: 'setup_lighting', labelTh: 'ปรับแสงและเงา', labelEn: 'Setup Lighting' },
  { key: 'optimize', labelTh: 'ปรับแต่งประสิทธิภาพ', labelEn: 'Optimize' },
  { key: 'playtest_ready', labelTh: 'ตรวจความพร้อม Playtest', labelEn: 'Playtest Check' },
  { key: 'visual_audit', labelTh: 'ตรวจคุณภาพภาพ (Audit)', labelEn: 'Visual Quality Audit' },
  { key: 'preview_ready', labelTh: 'พร้อมทดลองเล่น', labelEn: 'Preview Ready' },
  { key: 'export_web', labelTh: 'ส่งออก Web Build (ทางเลือก)', labelEn: 'Export Web Build' },
];

export type OneClickJobStatus = 'queued' | 'running' | 'paused' | 'completed' | 'cancelled' | 'failed';

export interface OneClickStageState {
  index: number;
  key: string;
  labelTh: string;
  labelEn: string;
  status: 'pending' | 'running' | 'done' | 'skipped' | 'failed';
  detailTh?: string;
}

export interface AssetGenerationLogEntry {
  fileName: string;
  category: string;
  ok: boolean;
  modelUrl: string | null;
  provenance: AssetProvenance;
  generator: string;
  durationMs: number;
  cached: boolean;
  tris: number | null;
  verts: number | null;
  fallbackUsed: boolean;
  fallbackReason: string | null;
  error?: string;
}

export interface OneClickJobRecord {
  jobId: string;
  projectId: string | null;
  projectName: string;
  mode: 'auto' | 'guided' | 'advanced';
  status: OneClickJobStatus;
  currentStageIndex: number;
  progressPercent: number;
  stages: OneClickStageState[];
  classifiedImages: ClassifiedImageRecord[];
  multiViewGroups: MultiViewGroup[];
  assumptionsTh: string[];
  warningsTh: string[];
  assetGenerationLog: AssetGenerationLogEntry[];
  auditReport: VisualQualityAuditReport | null;
  checkpointBackupId: string | null;
  createdInteriorSceneId: string | null;
  exportArtifactPath: string | null;
  summary: Record<string, number> | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StartOneClickInput {
  projectName?: string;
  projectId?: string;
  images: UniversalImageUploadInput[];
  mode?: 'auto' | 'guided' | 'advanced';
  dimension?: GameDimension;
  genre?: string;
  cameraMode?: SmartAssemblyOptions['cameraMode'];
  graphicsPreset?: SmartAssemblyOptions['graphicsPreset'];
  enableInterior?: boolean;
  exportWeb?: boolean;
}

export class OneClickPipelineService {
  private readonly jobs = new Map<string, OneClickJobRecord>();
  private readonly assetGenPipeline: AssetGenerationPipelineService;

  constructor(
    private readonly studioDb: StudioDatabase,
    private readonly projectService: ProjectService,
    private readonly backupService: BackupService,
    private readonly exportService: ExportService,
    private readonly universalImageService: UniversalImageService,
    private readonly assetService?: AssetService
  ) {
    this.assetGenPipeline = new AssetGenerationPipelineService(studioDb.paths.rootDir);
  }

  listJobs(): OneClickJobRecord[] {
    return Array.from(this.jobs.values()).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  getJob(jobId: string): OneClickJobRecord {
    const job = this.jobs.get(jobId);
    if (!job) throw new HttpError(404, `ไม่พบ Job ${jobId}`);
    return job;
  }

  cancelJob(jobId: string): OneClickJobRecord {
    const job = this.getJob(jobId);
    if (job.status === 'running' || job.status === 'paused' || job.status === 'queued') {
      job.status = 'cancelled';
      job.updatedAt = new Date().toISOString();
    }
    return job;
  }

  pauseJob(jobId: string): OneClickJobRecord {
    const job = this.getJob(jobId);
    if (job.status === 'running') {
      job.status = 'paused';
      job.updatedAt = new Date().toISOString();
    }
    return job;
  }

  resumeJob(jobId: string): OneClickJobRecord {
    const job = this.getJob(jobId);
    if (job.status === 'paused') {
      job.status = 'running';
      job.updatedAt = new Date().toISOString();
    }
    return job;
  }

  async startOneClickJob(input: StartOneClickInput): Promise<OneClickJobRecord> {
    if (!input.images || input.images.length === 0) {
      throw new HttpError(400, 'กรุณาอัปโหลดรูปภาพอย่างน้อย 1 รูป');
    }

    const jobId = `job_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
    const now = new Date().toISOString();
    const mode = input.mode ?? 'auto';
    const projectName = (input.projectName || 'One-Click Image Game').trim().slice(0, 100);

    const job: OneClickJobRecord = {
      jobId,
      projectId: input.projectId ?? null,
      projectName,
      mode,
      status: 'running',
      currentStageIndex: 0,
      progressPercent: 0,
      stages: ONE_CLICK_STAGE_DEFS.map((d, i) => ({
        index: i + 1,
        key: d.key,
        labelTh: d.labelTh,
        labelEn: d.labelEn,
        status: 'pending',
      })),
      classifiedImages: [],
      multiViewGroups: [],
      assumptionsTh: [],
      warningsTh: [],
      assetGenerationLog: [],
      auditReport: null,
      checkpointBackupId: null,
      createdInteriorSceneId: null,
      exportArtifactPath: null,
      summary: null,
      error: null,
      createdAt: now,
      updatedAt: now,
    };
    this.jobs.set(jobId, job);

    const markStage = (idx0: number, status: OneClickStageState['status'], detailTh?: string) => {
      const s = job.stages[idx0];
      if (s) {
        s.status = status;
        if (detailTh) s.detailTh = detailTh;
      }
      job.currentStageIndex = idx0 + 1;
      const doneCount = job.stages.filter((x) => x.status === 'done' || x.status === 'skipped').length;
      job.progressPercent = Math.round((doneCount / job.stages.length) * 100);
      job.updatedAt = new Date().toISOString();
    };

    try {
      // Stage 1-4: Analyze, classify, detect style & dimension
      markStage(0, 'running');
      const preview = await this.universalImageService.analyzeBatchImages(input.images);
      if (preview.items.length === 0) {
        throw new HttpError(400, 'ไม่มีรูปภาพที่ผ่านการตรวจสอบ Magic Bytes และขนาดไฟล์');
      }
      markStage(0, 'done', `วิเคราะห์สำเร็จ ${preview.items.length} รูป`);
      markStage(1, 'done', `จัดกลุ่มได้ ${preview.groups.length} กลุ่ม`);
      markStage(2, 'done', `สไตล์หลัก: ${preview.items[0].style}`);

      const dimCounts: Record<GameDimension, number> = { '2D': 0, '2.5D': 0, '3D': 0 };
      for (const item of preview.items) dimCounts[item.recommendedDimension] += 1;
      const autoDim: GameDimension =
        input.dimension ??
        (dimCounts['3D'] > dimCounts['2.5D'] && dimCounts['3D'] >= dimCounts['2D']
          ? '3D'
          : dimCounts['2.5D'] > dimCounts['2D']
          ? '2.5D'
          : '2D');
      markStage(3, 'done', `มิติเกม: ${autoDim}`);

      // Stage 5: Create or open project + checkpoint
      let project: GameProject;
      if (input.projectId) {
        project = this.projectService.openProject(input.projectId);
        const cp = this.backupService.createBackup(project.id, `One-Click Checkpoint ${jobId}`, 'checkpoint');
        job.checkpointBackupId = cp.id;
      } else {
        const emptyTpl =
          autoDim === '3D' ? 'tpl_empty_3d' : autoDim === '2.5D' ? 'tpl_empty_25d' : 'tpl_empty_2d';
        project = this.projectService.createProject({
          name: projectName,
          dimension: autoDim,
          genre: input.genre || 'Adventure',
          templateId: emptyTpl,
        });
        job.projectId = project.id;
        const cp = this.backupService.createBackup(project.id, `One-Click Initial ${jobId}`, 'checkpoint');
        job.checkpointBackupId = cp.id;
      }
      markStage(4, 'done', `โปรเจกต์ ${project.id}`);

      // Stage 6: Import classified images as real project assets
      const imported = await this.universalImageService.importAndClassifyIntoProject(
        project.id,
        input.images
      );
      job.classifiedImages = imported.items;
      job.multiViewGroups = groupMultiViewImages(imported.items);

      // Stage 6B (V2.1.1): Generate real 3D GLB models via TripoSR CUDA + Blender cleanup
      // for uploaded building & character images when building a 3D game.
      const generatedAssets: Record<string, GeneratedAssetOverride> = {};
      if (autoDim === '3D' && this.assetService) {
        const toGenerate = imported.items.filter(
          (item) => item.category === 'building' || item.category === 'character'
        );
        for (const item of toGenerate) {
          const matchedInput =
            input.images.find((inp) => (inp.fileName || 'image.png') === item.fileName) ??
            input.images[0];
          const rawB64 = matchedInput?.base64Data ?? '';
          const idx = rawB64.indexOf('base64,');
          const imgBuf = Buffer.from((idx >= 0 ? rawB64.slice(idx + 7) : rawB64).trim(), 'base64');

          const genResult =
            item.category === 'building'
              ? this.assetGenPipeline.generateBuildingGlbFromImage(
                  imgBuf,
                  {
                    roofHex: item.dominantColors[1] ?? '#4A6482',
                    wallHex: item.dominantColors[0] ?? '#D8C7AE',
                    floors: 1,
                  },
                  { useTripoSR: true, mcResolution: 160, targetHeight: 4.2, maxTris: 12000, allowProceduralFallback: false }
                )
              : this.assetGenPipeline.generateCharacterGlbFromImage(
                  imgBuf,
                  {
                    outfitHex: item.dominantColors[0] ?? '#2B4A8A',
                  },
                  { useTripoSR: true, mcResolution: 160, targetHeight: 1.8, maxTris: 12000 }
                );

          if (genResult.ok && genResult.glbBuffer) {
            const importedGlb = this.assetService.importProjectAsset(project.id, {
              name: `${item.category}_${item.fileName}`,
              fileName: genResult.fileName,
              dataBase64: genResult.glbBuffer.toString('base64'),
              category: 'model',
              triangleCount: genResult.metadata?.triangleCount ?? undefined,
              vertexCount: genResult.metadata?.vertexCount ?? undefined,
              source: genResult.generator,
              license: 'Generated from User Image (Local TripoSR)',
              tags: [item.category, genResult.provenance, 'triposr', 'v2.1.1'],
            });
            const override: GeneratedAssetOverride = {
              modelUrl: importedGlb.asset.relativePath,
              assetId: importedGlb.asset.id,
              provenance: genResult.provenance,
              generator: genResult.generator,
              durationMs: genResult.durationMs,
              cached: genResult.cached,
              triangleCount: genResult.metadata?.triangleCount ?? null,
              vertexCount: genResult.metadata?.vertexCount ?? null,
              isBlenderNormalized: genResult.generator === 'triposr_cuda+blender_cleanup',
              fallbackUsed: genResult.fallbackUsed,
              fallbackReason: genResult.fallbackReason,
            };
            generatedAssets[item.fileName] = override;
            job.assetGenerationLog.push({
              fileName: item.fileName,
              category: item.category,
              ok: true,
              modelUrl: importedGlb.asset.relativePath,
              provenance: genResult.provenance,
              generator: genResult.generator,
              durationMs: genResult.durationMs,
              cached: genResult.cached,
              tris: genResult.metadata?.triangleCount ?? null,
              verts: genResult.metadata?.vertexCount ?? null,
              fallbackUsed: genResult.fallbackUsed,
              fallbackReason: genResult.fallbackReason,
            });
            if (genResult.fallbackReason) {
              job.warningsTh.push(`${item.fileName}: ${genResult.fallbackReason}`);
            }
          } else {
            const reason = genResult.fallbackReason ?? genResult.error ?? 'Unknown generation failure';
            job.assetGenerationLog.push({
              fileName: item.fileName,
              category: item.category,
              ok: false,
              modelUrl: null,
              provenance: 'BUILTIN_ASSET',
              generator: genResult.generator,
              durationMs: genResult.durationMs,
              cached: false,
              tris: null,
              verts: null,
              fallbackUsed: true,
              fallbackReason: reason,
              error: genResult.error,
            });
            job.warningsTh.push(
              `ไม่สามารถสร้างโมเดล 3D จาก "${item.fileName}" ได้ (ใช้ Built-in ชั่วคราว): ${reason}`
            );
          }
        }
      } else if (autoDim === '3D' && !this.assetService) {
        job.warningsTh.push('ไม่ได้เชื่อมต่อ AssetService เข้ากับ OneClickPipelineService จึงไม่สามารถบันทึกโมเดล TripoSR GLB ได้');
      }

      const genOkCount = job.assetGenerationLog.filter((l) => l.ok).length;
      const genFailCount = job.assetGenerationLog.filter((l) => !l.ok).length;
      markStage(
        5,
        'done',
        genOkCount > 0 || genFailCount > 0
          ? `นำเข้าภาพ ${imported.items.length} ไฟล์ · สร้างโมเดล 3D จริง ${genOkCount} ชิ้น${genFailCount > 0 ? ` (ล้มเหลว ${genFailCount})` : ''}`
          : `นำเข้า Asset จริง ${imported.items.length} ไฟล์`
      );

      // Stage 7-20: Assemble playable world, buildings, characters, colliders, UI, audio, lighting
      project = this.projectService.openProject(project.id);
      const assembled = assembleGameFromClassifiedImages(
        project,
        job.classifiedImages,
        job.multiViewGroups,
        {
          mode,
          dimension: autoDim,
          genre: input.genre,
          cameraMode: input.cameraMode,
          graphicsPreset: input.graphicsPreset,
          enableInterior: input.enableInterior,
          generatedAssets,
        }
      );

      job.assumptionsTh = assembled.assumptionsTh;
      if (assembled.warningsTh?.length) {
        job.warningsTh.push(...assembled.warningsTh);
      }
      job.createdInteriorSceneId = assembled.createdInteriorSceneId;
      job.summary = assembled.summary;
      if (input.graphicsPreset && input.graphicsPreset !== 'auto') {
        assembled.project.settings.qualityTier =
          input.graphicsPreset === 'ultra' ? 'high' : input.graphicsPreset;
      }

      const saved = this.projectService.saveProject(project.id, assembled.project, {
        skipAutoBackup: true,
      });

      for (let s = 6; s <= 19; s++) {
        markStage(s, 'done');
      }

      // Stage 21-22: Playtest readiness & Visual Quality Audit
      const audit = runVisualQualityAudit(saved, saved.activeSceneId);
      job.auditReport = audit;
      markStage(20, 'done', `พร้อมเปิดเล่นใน Runtime (${saved.dimension})`);
      markStage(21, 'done', `คะแนนคุณภาพ ${audit.score}/100 (Grade ${audit.grade})`);
      markStage(22, 'done', 'พร้อมเปิดดู Preview และแก้ไขต่อ');

      // Stage 24: Optional Standalone Web Export
      if (input.exportWeb) {
        markStage(23, 'running');
        const exp = this.exportService.exportStandaloneWeb2D(saved.id);
        job.exportArtifactPath = exp.exportDir;
        markStage(23, 'done', `ส่งออก Web Build สำเร็จ: ${exp.exportDir}`);
      } else {
        markStage(23, 'skipped', 'ข้ามขั้น Export (กดส่งออกเองภายหลังได้)');
      }

      job.status = 'completed';
      job.progressPercent = 100;
      job.updatedAt = new Date().toISOString();
      this.studioDb.addLog('info', 'one-click', `One-Click สร้างเกม "${projectName}" สำเร็จ (${autoDim}, Audit ${audit.score}/100)`, {
        jobId,
        projectId: saved.id,
        imageCount: imported.items.length,
      });
      return job;
    } catch (err) {
      job.status = 'failed';
      job.error = err instanceof Error ? err.message : String(err);
      job.updatedAt = new Date().toISOString();
      this.studioDb.addLog('error', 'one-click', `One-Click ล้มเหลว: ${job.error}`, { jobId });
      throw err;
    }
  }
}
