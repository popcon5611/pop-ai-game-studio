import type { GameDimension, PlatformTarget } from '../schema/projectSchema.js';

export type StudioLocale = 'th' | 'en';
export type EditorMode = 'easy' | 'advanced';
export type QualityPreset = 'auto' | 'low' | 'medium' | 'high';

export interface StudioSettings {
  locale: StudioLocale;
  editorMode: EditorMode;
  qualityPreset: QualityPreset;
  autoSave: boolean;
  autoBackupOnSave: boolean;
}

export interface ProjectSummary {
  id: string;
  slug: string;
  name: string;
  description: string;
  dimension: GameDimension;
  genre: string;
  templateId: string;
  version: string;
  schemaVersion: number;
  targetPlatforms: PlatformTarget[];
  thumbnailColor: string;
  createdAt: string;
  updatedAt: string;
}

export interface BackupRecord {
  id: string;
  projectId: string;
  label: string;
  kind: 'checkpoint' | 'manual' | 'auto' | 'pre-restore';
  sha256: string;
  sizeBytes: number;
  schemaVersion: number;
  createdAt: string;
}

export interface BackupVerifyResult {
  backupId: string;
  projectId: string;
  valid: boolean;
  expectedSha256: string;
  actualSha256: string;
  schemaVersion: number;
  error?: string;
}

export interface RestoreBackupResult {
  projectId: string;
  restoredBackupId: string;
  preRestoreBackupId: string;
  projectName: string;
  updatedAt: string;
}

export interface DiagnosticCheck {
  id: string;
  nameTh: string;
  nameEn: string;
  status: 'PASS' | 'FAIL' | 'NOT_TESTED';
  detail: string;
  durationMs: number;
}

export interface SystemHealthReport {
  status: 'healthy' | 'degraded';
  studioVersion: string;
  schemaVersion: number;
  pid: number;
  uptimeSec: number;
  memory: {
    rssMB: number;
    heapUsedMB: number;
    heapTotalMB: number;
  };
  cpuUsage: {
    userMs: number;
    systemMs: number;
  };
  disk: {
    drive: string;
    freeGB: number | null;
    totalGB: number | null;
  };
  sqlite: {
    walMode: string;
    projectCount: number;
    backupCount: number;
  };
  timestamp: string;
}

export interface StudioLogEntry {
  id: number;
  level: 'info' | 'warn' | 'error';
  category: string;
  message: string;
  details: string | null;
  createdAt: string;
}
