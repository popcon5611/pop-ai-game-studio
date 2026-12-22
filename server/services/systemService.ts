import fs from 'node:fs';
import path from 'node:path';
import { CURRENT_SCHEMA_VERSION, migrateProjectData } from '../../src/shared/schema/migrations.js';
import type { DiagnosticCheck, SystemHealthReport } from '../../src/shared/types/api.js';
import type { StudioDatabase } from '../db/sqliteDb.js';
import { getStudioVersion } from './appVersion.js';

export class SystemService {
  private readonly startTimeMs = Date.now();

  constructor(private readonly studioDb: StudioDatabase) {}

  getDiskStats(): { drive: string; freeGB: number | null; totalGB: number | null } {
    const driveRoot = path.parse(this.studioDb.paths.dataDir).root || process.cwd();
    try {
      const stat = fs.statfsSync(this.studioDb.paths.dataDir);
      const totalBytes = Number(stat.blocks) * Number(stat.bsize);
      const freeBytes = Number(stat.bavail) * Number(stat.bsize);
      return {
        drive: driveRoot,
        freeGB: Number((freeBytes / 1024 ** 3).toFixed(2)),
        totalGB: Number((totalBytes / 1024 ** 3).toFixed(2)),
      };
    } catch {
      return { drive: driveRoot, freeGB: null, totalGB: null };
    }
  }

  getHealthReport(): SystemHealthReport {
    const mem = process.memoryUsage();
    const cpu = process.cpuUsage();
    const disk = this.getDiskStats();

    const projectCountRow = this.studioDb.db.prepare('SELECT COUNT(*) as c FROM projects').get() as { c: number };
    const backupCountRow = this.studioDb.db.prepare('SELECT COUNT(*) as c FROM backups').get() as { c: number };

    return {
      status: 'healthy',
      studioVersion: getStudioVersion(this.studioDb.paths.rootDir),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      pid: process.pid,
      uptimeSec: Math.round((Date.now() - this.startTimeMs) / 1000),
      memory: {
        rssMB: Number((mem.rss / 1024 ** 2).toFixed(1)),
        heapUsedMB: Number((mem.heapUsed / 1024 ** 2).toFixed(1)),
        heapTotalMB: Number((mem.heapTotal / 1024 ** 2).toFixed(1)),
      },
      cpuUsage: {
        userMs: Math.round(cpu.user / 1000),
        systemMs: Math.round(cpu.system / 1000),
      },
      disk,
      sqlite: {
        walMode: this.studioDb.walMode,
        projectCount: projectCountRow.c,
        backupCount: backupCountRow.c,
      },
      timestamp: new Date().toISOString(),
    };
  }

  runSelfCheck(): DiagnosticCheck[] {
    const checks: DiagnosticCheck[] = [];

    // 1. SQLite Read/Write check
    const t0 = performance.now();
    try {
      const row = this.studioDb.db.prepare('SELECT 1 as ok').get() as { ok: number };
      checks.push({
        id: 'chk_sqlite',
        nameTh: 'ฐานข้อมูล SQLite (WAL Mode)',
        nameEn: 'SQLite Database (WAL Mode)',
        status: row.ok === 1 ? 'PASS' : 'FAIL',
        detail: `WAL=${this.studioDb.walMode} ใช้งานได้ปกติ`,
        durationMs: Number((performance.now() - t0).toFixed(2)),
      });
    } catch (err) {
      checks.push({
        id: 'chk_sqlite',
        nameTh: 'ฐานข้อมูล SQLite (WAL Mode)',
        nameEn: 'SQLite Database (WAL Mode)',
        status: 'FAIL',
        detail: err instanceof Error ? err.message : 'SQLite failed',
        durationMs: Number((performance.now() - t0).toFixed(2)),
      });
    }

    // 2. Drive D Storage check
    const t1 = performance.now();
    const disk = this.getDiskStats();
    checks.push({
      id: 'chk_disk',
      nameTh: 'พื้นที่จัดเก็บข้อมูลบน Drive D:',
      nameEn: 'Drive D: Local Storage Space',
      status: disk.freeGB !== null && disk.freeGB >= 1 ? 'PASS' : 'FAIL',
      detail: `พื้นที่ว่าง ${disk.freeGB ?? '?'} GB / ${disk.totalGB ?? '?'} GB (${disk.drive})`,
      durationMs: Number((performance.now() - t1).toFixed(2)),
    });

    // 3. Schema Migration Engine check
    const t2 = performance.now();
    try {
      const migrated = migrateProjectData({ name: 'SelfCheck_V0_Draft', dimension: '2D' });
      checks.push({
        id: 'chk_migration',
        nameTh: 'ระบบตรวจสอบและอัปเกรด Project Schema',
        nameEn: 'Project Schema & Migration Engine',
        status: migrated.project.schemaVersion === CURRENT_SCHEMA_VERSION ? 'PASS' : 'FAIL',
        detail: `อัปเกรด v0 -> v${migrated.project.schemaVersion} และสร้าง Stable ID (${migrated.project.id}) สำเร็จ`,
        durationMs: Number((performance.now() - t2).toFixed(2)),
      });
    } catch (err) {
      checks.push({
        id: 'chk_migration',
        nameTh: 'ระบบตรวจสอบและอัปเกรด Project Schema',
        nameEn: 'Project Schema & Migration Engine',
        status: 'FAIL',
        detail: err instanceof Error ? err.message : 'Migration failed',
        durationMs: Number((performance.now() - t2).toFixed(2)),
      });
    }

    return checks;
  }
}
