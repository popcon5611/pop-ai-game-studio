import fs from 'node:fs';
import path from 'node:path';
import {
  CreateProjectOptions,
  GameProject,
  ProjectSchema,
  createProjectFromTemplate,
} from '../../src/shared/schema/projectSchema.js';
import { migrateProjectData } from '../../src/shared/schema/migrations.js';
import type { ProjectSummary } from '../../src/shared/types/api.js';
import type { StudioDatabase } from '../db/sqliteDb.js';
import { HttpError, assertSafeChildPath, assertSafeId, writeFileAtomicSync } from '../security/pathGuard.js';
import type { BackupService } from './backupService.js';

interface ProjectRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  dimension: '2D' | '2.5D' | '3D';
  genre: string;
  template_id: string;
  version: string;
  schema_version: number;
  target_platforms_json: string;
  thumbnail_color: string;
  project_dir: string;
  created_at: string;
  updated_at: string;
}

export class ProjectService {
  constructor(
    private readonly studioDb: StudioDatabase,
    private readonly backupService: BackupService
  ) {}

  listProjects(): ProjectSummary[] {
    const rows = this.studioDb.db
      .prepare('SELECT * FROM projects ORDER BY updated_at DESC')
      .all() as unknown as ProjectRow[];

    return rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      dimension: row.dimension,
      genre: row.genre,
      templateId: row.template_id,
      version: row.version,
      schemaVersion: row.schema_version,
      targetPlatforms: JSON.parse(row.target_platforms_json),
      thumbnailColor: row.thumbnail_color,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  createProject(input: CreateProjectOptions): GameProject {
    if (!input.name || !input.name.trim()) {
      throw new HttpError(400, 'กรุณาระบุชื่อโปรเจกต์เกม');
    }

    const project = createProjectFromTemplate(input);
    const projectDir = assertSafeChildPath(this.studioDb.paths.projectsDir, project.id);

    for (const sub of ['scenes', 'assets', 'exports']) {
      fs.mkdirSync(path.join(projectDir, sub), { recursive: true });
    }

    const projectJsonPath = assertSafeChildPath(projectDir, 'project.json');
    writeFileAtomicSync(projectJsonPath, JSON.stringify(project, null, 2));

    this.upsertProjectRow(project, projectDir);
    this.backupService.createBackup(project.id, 'จุดเริ่มต้นโปรเจกต์ (Initial)', 'checkpoint');
    this.studioDb.addLog('info', 'project', `สร้างโปรเจกต์ใหม่: ${project.name}`, { projectId: project.id });

    return project;
  }

  openProject(projectId: string): GameProject {
    const safeId = assertSafeId(projectId, 'proj_');
    const projectDir = assertSafeChildPath(this.studioDb.paths.projectsDir, safeId);
    const projectJsonPath = assertSafeChildPath(projectDir, 'project.json');

    if (!fs.existsSync(projectJsonPath)) {
      throw new HttpError(404, `ไม่พบโปรเจกต์ ${safeId}`);
    }

    const rawText = fs.readFileSync(projectJsonPath, 'utf8');
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      throw new HttpError(422, 'ไฟล์ project.json เสียหาย (Invalid JSON)');
    }

    const migrated = migrateProjectData(parsedJson);
    if (migrated.project.id !== safeId) {
      throw new HttpError(409, 'ตรวจพบข้อมูล ID ไม่ตรงกับโฟลเดอร์โปรเจกต์');
    }

    if (migrated.wasMigrated) {
      writeFileAtomicSync(projectJsonPath, JSON.stringify(migrated.project, null, 2));
      this.upsertProjectRow(migrated.project, projectDir);
      this.studioDb.addLog('info', 'migration', `อัปเกรด Schema โปรเจกต์ ${safeId} จาก v${migrated.migratedFromVersion} เป็น v${migrated.project.schemaVersion}`);
    }

    return migrated.project;
  }

  getProjectRevision(projectId: string): number {
    const safeId = assertSafeId(projectId, 'proj_');
    const row = this.studioDb.db
      .prepare('SELECT revision FROM projects WHERE id = ?')
      .get(safeId) as { revision?: number } | undefined;
    if (!row) {
      throw new HttpError(404, `ไม่พบโปรเจกต์ ${safeId}`);
    }
    return typeof row.revision === 'number' ? row.revision : 1;
  }

  saveProject(
    projectId: string,
    payload: unknown,
    options?: { expectedRevision?: number; skipAutoBackup?: boolean }
  ): GameProject {
    const safeId = assertSafeId(projectId, 'proj_');
    const projectDir = assertSafeChildPath(this.studioDb.paths.projectsDir, safeId);
    const projectJsonPath = assertSafeChildPath(projectDir, 'project.json');

    if (!fs.existsSync(projectJsonPath)) {
      throw new HttpError(404, `ไม่พบโปรเจกต์ ${safeId} สำหรับบันทึก`);
    }

    if (options?.expectedRevision !== undefined) {
      const currentRevision = this.getProjectRevision(safeId);
      if (currentRevision !== options.expectedRevision) {
        throw new HttpError(
          409,
          `ขัดแย้งของเวอร์ชันข้อมูล (Revision Conflict): คาดหวัง rev ${options.expectedRevision} แต่ปัจจุบันเป็น rev ${currentRevision}`
        );
      }
    }

    const candidate = {
      ...(payload as Record<string, unknown>),
      id: safeId,
      updatedAt: new Date().toISOString(),
    };

    const parsed = ProjectSchema.safeParse(candidate);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new HttpError(400, `ข้อมูลโปรเจกต์ไม่ผ่านการตรวจสอบ: ${issue?.path.join('.')} - ${issue?.message}`);
    }

    const validated = parsed.data;
    writeFileAtomicSync(projectJsonPath, JSON.stringify(validated, null, 2));
    this.upsertProjectRow(validated, projectDir, true);

    const settings = this.studioDb.getSettings();
    if (settings.autoBackupOnSave && !options?.skipAutoBackup) {
      this.backupService.createBackup(safeId, `สำรองอัตโนมัติ (${new Date().toLocaleTimeString('th-TH')})`, 'auto');
    }

    this.studioDb.addLog('info', 'project', `บันทึกโปรเจกต์: ${validated.name}`, { projectId: safeId });
    return validated;
  }

  deleteProject(projectId: string): void {
    const safeId = assertSafeId(projectId, 'proj_');
    const projectDir = assertSafeChildPath(this.studioDb.paths.projectsDir, safeId);
    const backupProjectDir = assertSafeChildPath(this.studioDb.paths.backupsDir, safeId);

    this.studioDb.db.exec('BEGIN');
    try {
      this.studioDb.db.prepare('DELETE FROM backups WHERE project_id = ?').run(safeId);
      const res = this.studioDb.db.prepare('DELETE FROM projects WHERE id = ?').run(safeId);
      if (res.changes === 0) {
        throw new HttpError(404, `ไม่พบโปรเจกต์ ${safeId}`);
      }
      this.studioDb.db.exec('COMMIT');
    } catch (err) {
      this.studioDb.db.exec('ROLLBACK');
      throw err;
    }

    if (fs.existsSync(projectDir)) {
      fs.rmSync(projectDir, { recursive: true, force: true });
    }
    if (fs.existsSync(backupProjectDir)) {
      fs.rmSync(backupProjectDir, { recursive: true, force: true });
    }

    this.studioDb.addLog('warn', 'project', `ลบโปรเจกต์ ${safeId}`);
  }

  upsertProjectRow(project: GameProject, projectDir: string, incrementRevision = false): void {
    this.studioDb.db
      .prepare(
        `INSERT INTO projects (
          id, slug, name, description, dimension, genre, template_id, version,
          schema_version, target_platforms_json, thumbnail_color, project_dir, created_at, updated_at, revision
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        ON CONFLICT(id) DO UPDATE SET
          slug = excluded.slug,
          name = excluded.name,
          description = excluded.description,
          dimension = excluded.dimension,
          genre = excluded.genre,
          template_id = excluded.template_id,
          version = excluded.version,
          schema_version = excluded.schema_version,
          target_platforms_json = excluded.target_platforms_json,
          thumbnail_color = excluded.thumbnail_color,
          project_dir = excluded.project_dir,
          updated_at = excluded.updated_at,
          revision = CASE WHEN ? = 1 THEN projects.revision + 1 ELSE projects.revision END`
      )
      .run(
        project.id,
        project.slug,
        project.name,
        project.description,
        project.dimension,
        project.genre,
        project.templateId,
        project.version,
        project.schemaVersion,
        JSON.stringify(project.settings.targetPlatforms),
        project.thumbnailColor,
        projectDir,
        project.createdAt,
        project.updatedAt,
        incrementRevision ? 1 : 0
      );
  }
}
