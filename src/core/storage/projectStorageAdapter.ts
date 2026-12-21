import { GameProject, ProjectSchema } from '../../shared/schema/projectSchema.js';
import { migrateProjectData } from '../../shared/schema/migrations.js';

export interface StoredProjectMeta {
  id: string;
  name: string;
  dimension: string;
  updatedAt: string;
  revision: number;
}

export interface ProjectStorageAdapter {
  mode: 'desktop_local' | 'mobile_offline';
  listProjects(): Promise<StoredProjectMeta[]>;
  loadProject(projectId: string): Promise<GameProject | null>;
  saveProject(project: GameProject): Promise<{ saved: GameProject; revision: number }>;
}

const INDEX_KEY = 'pop_mobile_offline_projects_index';
const ITEM_PREFIX = 'pop_mobile_offline_project_';

/**
 * Mobile / Tablet Offline Device Storage Adapter (localStorage-backed).
 * Works completely offline without requiring PC 127.0.0.1:4577.
 */
export class OfflineDeviceStorageAdapter implements ProjectStorageAdapter {
  readonly mode = 'mobile_offline' as const;

  async listProjects(): Promise<StoredProjectMeta[]> {
    const raw = localStorage.getItem(INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error('ดัชนีโปรเจกต์ออฟไลน์เสียหาย (ไม่ใช่ Array)');
    }
    return parsed.filter(
      (item): item is StoredProjectMeta =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.name === 'string'
    );
  }

  async loadProject(projectId: string): Promise<GameProject | null> {
    try {
      const raw = localStorage.getItem(`${ITEM_PREFIX}${projectId}`);
      if (!raw) return null;
      const migrated = migrateProjectData(JSON.parse(raw));
      return migrated.project;
    } catch {
      return null;
    }
  }

  async saveProject(project: GameProject): Promise<{ saved: GameProject; revision: number }> {
    const validated = ProjectSchema.parse({
      ...project,
      updatedAt: new Date().toISOString(),
    });
    const list = await this.listProjects();
    const existing = list.find((m) => m.id === validated.id);
    const nextRev = (existing?.revision ?? 0) + 1;

    try {
      localStorage.setItem(`${ITEM_PREFIX}${validated.id}`, JSON.stringify(validated));
      localStorage.setItem(INDEX_KEY, JSON.stringify(nextList));
    } catch {
      throw new Error('พื้นที่จัดเก็บในเบราว์เซอร์เต็ม (QuotaExceeded) กรุณาลบโปรเจกต์เก่าหรือส่งออกไฟล์เก็บไว้');
    }
    return { saved: validated, revision: nextRev };
  }

  async deleteProject(projectId: string): Promise<void> {
    localStorage.removeItem(`${ITEM_PREFIX}${projectId}`);
    const list = await this.listProjects();
    localStorage.setItem(INDEX_KEY, JSON.stringify(list.filter((m) => m.id !== projectId)));
  }

  exportProjectPackageJson(project: GameProject): string {
    return JSON.stringify({ format: 'popproj-v1', project }, null, 2);
  }

  importProjectPackageJson(rawJson: string): {
    ok: boolean;
    project?: GameProject;
    errorTh?: string;
  } {
    try {
      const parsed = JSON.parse(rawJson) as { format?: string; project?: unknown };
      const payload = parsed?.format === 'popproj-v1' && parsed.project ? parsed.project : parsed;
      const res = migrateProjectData(payload);
      return { ok: true, project: res.project };
    } catch (err) {
      return {
        ok: false,
        errorTh: err instanceof Error ? err.message : 'นำเข้าไฟล์ .popproj.json ไม่สำเร็จ',
      };
    }
  }
}
