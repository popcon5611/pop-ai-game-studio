import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { makeStableId } from '../../src/shared/schema/projectSchema.js';
import { migrateProjectData } from '../../src/shared/schema/migrations.js';
import type { BackupRecord, BackupVerifyResult, RestoreBackupResult } from '../../src/shared/types/api.js';
import type { StudioDatabase } from '../db/sqliteDb.js';
import { HttpError, assertSafeChildPath, assertSafeId, writeFileAtomicSync } from '../security/pathGuard.js';

interface BackupRow {
  id: string;
  project_id: string;
  label: string;
  kind: 'checkpoint' | 'manual' | 'auto' | 'pre-restore';
  sha256: string;
  size_bytes: number;
  schema_version: number;
  backup_dir: string;
  created_at: string;
}

const MAX_AUTO_BACKUPS_PER_PROJECT = 10;

export class BackupService {
  constructor(private readonly studioDb: StudioDatabase) {}

  listBackups(projectId: string): BackupRecord[] {
    const safeProjectId = assertSafeId(projectId, 'proj_');
    const rows = this.studioDb.db
      .prepare('SELECT * FROM backups WHERE project_id = ? ORDER BY created_at DESC')
      .all(safeProjectId) as unknown as BackupRow[];

    return rows.map((r) => ({
      id: r.id,
      projectId: r.project_id,
      label: r.label,
      kind: r.kind,
      sha256: r.sha256,
      sizeBytes: r.size_bytes,
      schemaVersion: r.schema_version,
      createdAt: r.created_at,
    }));
  }

  createBackup(
    projectId: string,
    label: string,
    kind: BackupRecord['kind'] = 'manual'
  ): BackupRecord {
    const safeProjectId = assertSafeId(projectId, 'proj_');
    const projectDir = assertSafeChildPath(this.studioDb.paths.projectsDir, safeProjectId);
    const sourceJsonPath = assertSafeChildPath(projectDir, 'project.json');

    if (!fs.existsSync(sourceJsonPath)) {
      throw new HttpError(404, `ไม่พบโปรเจกต์ ${safeProjectId} สำหรับสำรองข้อมูล`);
    }

    const content = fs.readFileSync(sourceJsonPath, 'utf8');
    const parsed = migrateProjectData(JSON.parse(content));
    const sha256 = crypto.createHash('sha256').update(content, 'utf8').digest('hex');
    const sizeBytes = Buffer.byteLength(content, 'utf8');
    const backupId = makeStableId('bkp');
    const createdAt = new Date().toISOString();

    const backupDir = assertSafeChildPath(this.studioDb.paths.backupsDir, safeProjectId, backupId);
    fs.mkdirSync(backupDir, { recursive: true });

    writeFileAtomicSync(assertSafeChildPath(backupDir, 'project.json'), content);
    writeFileAtomicSync(
      assertSafeChildPath(backupDir, 'manifest.json'),
      JSON.stringify(
        {
          backupId,
          projectId: safeProjectId,
          label: label.trim() || 'จุดสำรองข้อมูล',
          kind,
          sha256,
          sizeBytes,
          schemaVersion: parsed.project.schemaVersion,
          createdAt,
        },
        null,
        2
      )
    );

    this.studioDb.db
      .prepare(
        `INSERT INTO backups (id, project_id, label, kind, sha256, size_bytes, schema_version, backup_dir, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        backupId,
        safeProjectId,
        label.trim() || 'จุดสำรองข้อมูล',
        kind,
        sha256,
        sizeBytes,
        parsed.project.schemaVersion,
        backupDir,
        createdAt
      );

    if (kind === 'auto') {
      this.rotateAutoBackups(safeProjectId);
    }

    this.studioDb.addLog('info', 'backup', `สร้างจุดสำรองข้อมูล (${kind}): ${label}`, {
      projectId: safeProjectId,
      backupId,
    });

    return {
      id: backupId,
      projectId: safeProjectId,
      label: label.trim() || 'จุดสำรองข้อมูล',
      kind,
      sha256,
      sizeBytes,
      schemaVersion: parsed.project.schemaVersion,
      createdAt,
    };
  }

  verifyBackup(projectId: string, backupId: string): BackupVerifyResult {
    const safeProjectId = assertSafeId(projectId, 'proj_');
    const safeBackupId = assertSafeId(backupId, 'bkp_');

    const row = this.studioDb.db
      .prepare('SELECT * FROM backups WHERE id = ? AND project_id = ?')
      .get(safeBackupId, safeProjectId) as unknown as BackupRow | undefined;

    if (!row) {
      throw new HttpError(404, `ไม่พบชุดสำรองข้อมูล ${safeBackupId}`);
    }

    const backupDir = assertSafeChildPath(this.studioDb.paths.backupsDir, safeProjectId, safeBackupId);
    const backupJsonPath = assertSafeChildPath(backupDir, 'project.json');
    if (!fs.existsSync(backupJsonPath)) {
      return {
        backupId: safeBackupId,
        projectId: safeProjectId,
        valid: false,
        expectedSha256: row.sha256,
        actualSha256: 'MISSING',
        schemaVersion: row.schema_version,
        error: 'ไม่พบไฟล์ project.json ในชุดสำรองข้อมูล',
      };
    }

    const content = fs.readFileSync(backupJsonPath, 'utf8');
    const actualSha256 = crypto.createHash('sha256').update(content, 'utf8').digest('hex');

    if (actualSha256 !== row.sha256) {
      return {
        backupId: safeBackupId,
        projectId: safeProjectId,
        valid: false,
        expectedSha256: row.sha256,
        actualSha256,
        schemaVersion: row.schema_version,
        error: 'Checksum SHA-256 ไม่ตรงกัน (ไฟล์อาจถูกแก้ไขหรือเสียหาย)',
      };
    }

    try {
      const migrated = migrateProjectData(JSON.parse(content));
      if (migrated.project.id !== safeProjectId) {
        throw new Error('ID โปรเจกต์ในไฟล์สำรองไม่ตรงกับโปรเจกต์เป้าหมาย');
      }
      return {
        backupId: safeBackupId,
        projectId: safeProjectId,
        valid: true,
        expectedSha256: row.sha256,
        actualSha256,
        schemaVersion: migrated.project.schemaVersion,
      };
    } catch (err) {
      return {
        backupId: safeBackupId,
        projectId: safeProjectId,
        valid: false,
        expectedSha256: row.sha256,
        actualSha256,
        schemaVersion: row.schema_version,
        error: err instanceof Error ? err.message : 'Schema validation failed',
      };
    }
  }

  restoreBackup(projectId: string, backupId: string): RestoreBackupResult {
    const safeProjectId = assertSafeId(projectId, 'proj_');
    const safeBackupId = assertSafeId(backupId, 'bkp_');

    // Step 1: Verify checksum & schema before staging
    const verify = this.verifyBackup(safeProjectId, safeBackupId);
    if (!verify.valid) {
      throw new HttpError(422, `ไม่สามารถกู้คืนข้อมูลได้: ${verify.error ?? 'Backup เสียหาย'}`);
    }

    const backupJsonPath = assertSafeChildPath(
      this.studioDb.paths.backupsDir,
      safeProjectId,
      safeBackupId,
      'project.json'
    );

    // Step 2: Copy & validate inside isolated staging area first
    const stageDir = assertSafeChildPath(
      this.studioDb.paths.stagingDir,
      `restore_${crypto.randomUUID().slice(0, 12)}`
    );
    fs.mkdirSync(stageDir, { recursive: true });

    try {
      const stagedFile = assertSafeChildPath(stageDir, 'project.json');
      const rawContent = fs.readFileSync(backupJsonPath, 'utf8');
      writeFileAtomicSync(stagedFile, rawContent);

      const stagedContent = fs.readFileSync(stagedFile, 'utf8');
      const migrated = migrateProjectData(JSON.parse(stagedContent));
      if (migrated.project.id !== safeProjectId) {
        throw new HttpError(409, 'ID โปรเจกต์ไม่ตรงกันใน Staging');
      }

      // Step 3: Create automatic pre-restore safety backup of current live state
      const preRestore = this.createBackup(
        safeProjectId,
        `สำรองอัตโนมัติก่อนกู้คืน (${safeBackupId})`,
        'pre-restore'
      );

      // Step 4: Atomically replace live project.json and sync SQLite metadata
      const liveProjectDir = assertSafeChildPath(this.studioDb.paths.projectsDir, safeProjectId);
      const liveProjectJson = assertSafeChildPath(liveProjectDir, 'project.json');
      const updatedProject = {
        ...migrated.project,
        updatedAt: new Date().toISOString(),
      };
      writeFileAtomicSync(liveProjectJson, JSON.stringify(updatedProject, null, 2));

      this.studioDb.db
        .prepare(
          `UPDATE projects SET
            name = ?, description = ?, dimension = ?, genre = ?, version = ?,
            schema_version = ?, target_platforms_json = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          updatedProject.name,
          updatedProject.description,
          updatedProject.dimension,
          updatedProject.genre,
          updatedProject.version,
          updatedProject.schemaVersion,
          JSON.stringify(updatedProject.settings.targetPlatforms),
          updatedProject.updatedAt,
          safeProjectId
        );

      this.studioDb.addLog('info', 'backup', `กู้คืนข้อมูลโปรเจกต์ ${safeProjectId} จาก ${safeBackupId}`, {
        preRestoreBackupId: preRestore.id,
      });

      return {
        projectId: safeProjectId,
        restoredBackupId: safeBackupId,
        preRestoreBackupId: preRestore.id,
        projectName: updatedProject.name,
        updatedAt: updatedProject.updatedAt,
      };
    } finally {
      fs.rmSync(stageDir, { recursive: true, force: true });
    }
  }

  private rotateAutoBackups(projectId: string): void {
    const autoRows = this.studioDb.db
      .prepare("SELECT id, backup_dir FROM backups WHERE project_id = ? AND kind = 'auto' ORDER BY created_at DESC")
      .all(projectId) as unknown as Array<{ id: string; backup_dir: string }>;

    if (autoRows.length <= MAX_AUTO_BACKUPS_PER_PROJECT) return;

    const toDelete = autoRows.slice(MAX_AUTO_BACKUPS_PER_PROJECT);
    for (const row of toDelete) {
      this.studioDb.db.prepare('DELETE FROM backups WHERE id = ?').run(row.id);
      if (row.backup_dir && fs.existsSync(row.backup_dir)) {
        fs.rmSync(row.backup_dir, { recursive: true, force: true });
      }
    }
  }
}
