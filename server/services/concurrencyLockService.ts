import crypto from 'node:crypto';
import {
  AgentTaskRecord,
  ProjectLockRecord,
  TaskPriority,
  TaskStatus,
} from '../../src/shared/ai/gatewayContracts.js';
import type { StudioDatabase } from '../db/sqliteDb.js';
import { HttpError, assertSafeId } from '../security/pathGuard.js';
import type { ProjectService } from './projectService.js';

interface LockRow {
  lock_key: string;
  project_id: string;
  scene_id: string | null;
  entity_id: string | null;
  owner_agent_id: string;
  reason: string;
  acquired_at: string;
  expires_at: string;
}

interface TaskRow {
  id: string;
  project_id: string;
  title: string;
  description: string;
  priority: TaskPriority;
  dependencies_json: string;
  status: TaskStatus;
  assigned_agent_id: string | null;
  result_json: string | null;
  checkpoint_id: string | null;
  handoff_note: string;
  retry_count: number;
  created_at: string;
  updated_at: string;
}

function makeLockKey(projectId: string, sceneId?: string | null, entityId?: string | null): string {
  if (entityId) return `entity:${projectId}:${sceneId || 'any'}:${entityId}`;
  if (sceneId) return `scene:${projectId}:${sceneId}`;
  return `project:${projectId}`;
}

function mapLockRow(row: LockRow): ProjectLockRecord {
  return {
    lockKey: row.lock_key,
    projectId: row.project_id,
    sceneId: row.scene_id,
    entityId: row.entity_id,
    ownerAgentId: row.owner_agent_id,
    reason: row.reason,
    acquiredAt: row.acquired_at,
    expiresAt: row.expires_at,
  };
}

function mapTaskRow(row: TaskRow): AgentTaskRecord {
  let deps: string[] = [];
  let result: Record<string, unknown> | null = null;
  try {
    const parsed = JSON.parse(row.dependencies_json);
    if (Array.isArray(parsed)) deps = parsed as string[];
  } catch {
    deps = [];
  }
  if (row.result_json) {
    try {
      result = JSON.parse(row.result_json) as Record<string, unknown>;
    } catch {
      result = null;
    }
  }
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    description: row.description,
    priority: row.priority,
    dependencies: deps,
    status: row.status,
    assignedAgentId: row.assigned_agent_id,
    result,
    checkpointId: row.checkpoint_id,
    handoffNote: row.handoff_note,
    retryCount: row.retry_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class ConcurrencyLockService {
  constructor(
    private readonly studioDb: StudioDatabase,
    private readonly projectService: ProjectService
  ) {}

  purgeExpiredLocks(): void {
    this.studioDb.db
      .prepare('DELETE FROM project_locks WHERE expires_at <= ?')
      .run(new Date().toISOString());
  }

  listLocks(projectId?: string): ProjectLockRecord[] {
    this.purgeExpiredLocks();
    const rows = (projectId
      ? this.studioDb.db
          .prepare('SELECT * FROM project_locks WHERE project_id = ? ORDER BY acquired_at DESC')
          .all(projectId)
      : this.studioDb.db.prepare('SELECT * FROM project_locks ORDER BY acquired_at DESC').all()) as unknown as LockRow[];
    return rows.map(mapLockRow);
  }

  acquireLock(input: {
    projectId: string;
    agentId: string;
    sceneId?: string | null;
    entityId?: string | null;
    reason?: string;
    ttlSeconds?: number;
  }): ProjectLockRecord {
    const safeProjectId = assertSafeId(input.projectId, 'proj_');
    this.purgeExpiredLocks();

    const ttlMs = Math.min(Math.max(input.ttlSeconds ?? 120, 10), 1800) * 1000;
    const now = new Date();
    const expires = new Date(now.getTime() + ttlMs);
    const lockKey = makeLockKey(safeProjectId, input.sceneId, input.entityId);

    const activeLocks = this.listLocks(safeProjectId);
    for (const existing of activeLocks) {
      if (existing.ownerAgentId === input.agentId) continue;
      // Conflict if whole project is locked, or same scene locked, or same entity locked
      const projectConflict = !existing.sceneId && !existing.entityId;
      const requestingProjectLock = !input.sceneId && !input.entityId;
      const sceneConflict = Boolean(existing.sceneId && input.sceneId && existing.sceneId === input.sceneId && !existing.entityId);
      const exactKeyConflict = existing.lockKey === lockKey;
      if (projectConflict || requestingProjectLock || sceneConflict || exactKeyConflict) {
        throw new HttpError(
          409,
          `ขัดแย้งการล็อก (LOCK_CONFLICT): ${existing.lockKey} ถูกล็อกโดย ${existing.ownerAgentId} จนถึง ${existing.expiresAt}`
        );
      }
    }

    this.studioDb.db
      .prepare(
        `INSERT INTO project_locks
         (lock_key, project_id, scene_id, entity_id, owner_agent_id, reason, acquired_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(lock_key) DO UPDATE SET
           owner_agent_id = excluded.owner_agent_id,
           reason = excluded.reason,
           acquired_at = excluded.acquired_at,
           expires_at = excluded.expires_at`
      )
      .run(
        lockKey,
        safeProjectId,
        input.sceneId ?? null,
        input.entityId ?? null,
        input.agentId,
        (input.reason ?? 'Agent edit lock').slice(0, 200),
        now.toISOString(),
        expires.toISOString()
      );

    return {
      lockKey,
      projectId: safeProjectId,
      sceneId: input.sceneId ?? null,
      entityId: input.entityId ?? null,
      ownerAgentId: input.agentId,
      reason: (input.reason ?? 'Agent edit lock').slice(0, 200),
      acquiredAt: now.toISOString(),
      expiresAt: expires.toISOString(),
    };
  }

  releaseLock(input: {
    projectId: string;
    agentId: string;
    sceneId?: string | null;
    entityId?: string | null;
    force?: boolean;
  }): boolean {
    const safeProjectId = assertSafeId(input.projectId, 'proj_');
    const lockKey = makeLockKey(safeProjectId, input.sceneId, input.entityId);
    const res = input.force
      ? this.studioDb.db.prepare('DELETE FROM project_locks WHERE lock_key = ?').run(lockKey)
      : this.studioDb.db
          .prepare('DELETE FROM project_locks WHERE lock_key = ? AND owner_agent_id = ?')
          .run(lockKey, input.agentId);
    return Number(res.changes) > 0;
  }

  forceUnlockByKey(lockKey: string): boolean {
    const res = this.studioDb.db.prepare('DELETE FROM project_locks WHERE lock_key = ?').run(lockKey);
    return Number(res.changes) > 0;
  }

  assertCanMutate(
    projectId: string,
    agentId: string,
    options?: { sceneId?: string | null; entityId?: string | null; expectedRevision?: number }
  ): number {
    const safeProjectId = assertSafeId(projectId, 'proj_');
    const activeLocks = this.listLocks(safeProjectId);
    for (const lock of activeLocks) {
      if (lock.ownerAgentId === agentId) continue;
      const wholeProjectLocked = !lock.sceneId && !lock.entityId;
      const sameSceneLocked = Boolean(lock.sceneId && options?.sceneId && lock.sceneId === options.sceneId && !lock.entityId);
      const sameEntityLocked = Boolean(lock.entityId && options?.entityId && lock.entityId === options.entityId);
      if (wholeProjectLocked || sameSceneLocked || sameEntityLocked) {
        throw new HttpError(
          409,
          `ปฏิเสธการเขียนทับ (LOCK_CONFLICT): โปรเจกต์/ฉาก/วัตถุนี้ถูกล็อกโดย ${lock.ownerAgentId}`
        );
      }
    }

    const currentRevision = this.projectService.getProjectRevision(safeProjectId);
    if (options?.expectedRevision !== undefined && options.expectedRevision !== currentRevision) {
      throw new HttpError(
        409,
        `ปฏิเสธการเขียนทับ (REVISION_CONFLICT): คาดหวัง revision ${options.expectedRevision} แต่ปัจจุบันคือ ${currentRevision}`
      );
    }
    return currentRevision;
  }

  // ---- Task Queue & Handoff ----

  listTasks(projectId?: string): AgentTaskRecord[] {
    const rows = (projectId
      ? this.studioDb.db
          .prepare('SELECT * FROM agent_tasks WHERE project_id = ? ORDER BY created_at DESC')
          .all(projectId)
      : this.studioDb.db.prepare('SELECT * FROM agent_tasks ORDER BY created_at DESC').all()) as unknown as TaskRow[];
    return rows.map(mapTaskRow);
  }

  getTask(taskId: string): AgentTaskRecord {
    const row = this.studioDb.db.prepare('SELECT * FROM agent_tasks WHERE id = ?').get(taskId) as TaskRow | undefined;
    if (!row) {
      throw new HttpError(404, `ไม่พบงาน ${taskId}`);
    }
    return mapTaskRow(row);
  }

  createTask(input: {
    projectId: string;
    title: string;
    description?: string;
    priority?: TaskPriority;
    dependencies?: string[];
    assignedAgentId?: string | null;
  }): AgentTaskRecord {
    const safeProjectId = assertSafeId(input.projectId, 'proj_');
    const id = `tsk_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    this.studioDb.db
      .prepare(
        `INSERT INTO agent_tasks
         (id, project_id, title, description, priority, dependencies_json, status, assigned_agent_id, result_json, checkpoint_id, handoff_note, retry_count, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, NULL, NULL, '', 0, ?, ?)`
      )
      .run(
        id,
        safeProjectId,
        input.title.trim().slice(0, 140),
        (input.description ?? '').slice(0, 1500),
        input.priority ?? 'normal',
        JSON.stringify(Array.isArray(input.dependencies) ? input.dependencies : []),
        input.assignedAgentId ?? null,
        now,
        now
      );
    return this.getTask(id);
  }

  updateTask(
    taskId: string,
    patch: {
      status?: TaskStatus;
      assignedAgentId?: string | null;
      result?: Record<string, unknown> | null;
      checkpointId?: string | null;
      handoffNote?: string;
    }
  ): AgentTaskRecord {
    const current = this.getTask(taskId);
    if (patch.status === 'in_progress' && current.dependencies.length > 0) {
      for (const depId of current.dependencies) {
        const dep = this.getTask(depId);
        if (dep.status !== 'completed') {
          throw new HttpError(409, `งาน ${taskId} ยังเริ่มไม่ได้ เพราะงานต้นทาง ${depId} ยังไม่เสร็จ (${dep.status})`);
        }
      }
    }

    const now = new Date().toISOString();
    this.studioDb.db
      .prepare(
        `UPDATE agent_tasks
         SET status = ?, assigned_agent_id = ?, result_json = ?, checkpoint_id = ?, handoff_note = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        patch.status ?? current.status,
        patch.assignedAgentId !== undefined ? patch.assignedAgentId : current.assignedAgentId,
        patch.result !== undefined ? (patch.result ? JSON.stringify(patch.result) : null) : current.result ? JSON.stringify(current.result) : null,
        patch.checkpointId !== undefined ? patch.checkpointId : current.checkpointId,
        patch.handoffNote !== undefined ? patch.handoffNote.slice(0, 1000) : current.handoffNote,
        now,
        taskId
      );
    return this.getTask(taskId);
  }

  handoffTask(input: {
    taskId: string;
    toAgentId: string;
    checkpointId?: string | null;
    handoffNote: string;
  }): AgentTaskRecord {
    return this.updateTask(input.taskId, {
      status: 'pending',
      assignedAgentId: input.toAgentId,
      checkpointId: input.checkpointId ?? null,
      handoffNote: input.handoffNote,
    });
  }

  retryTask(taskId: string): AgentTaskRecord {
    const current = this.getTask(taskId);
    const now = new Date().toISOString();
    this.studioDb.db
      .prepare("UPDATE agent_tasks SET status = 'pending', retry_count = ?, updated_at = ? WHERE id = ?")
      .run(current.retryCount + 1, now, taskId);
    return this.getTask(taskId);
  }

  cancelTask(taskId: string): AgentTaskRecord {
    return this.updateTask(taskId, { status: 'cancelled' });
  }
}
