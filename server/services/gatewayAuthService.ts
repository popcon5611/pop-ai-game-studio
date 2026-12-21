import crypto from 'node:crypto';
import type http from 'node:http';
import {
  ALL_PERMISSION_SCOPES,
  AgentKind,
  AgentStatus,
  DEFAULT_AGENT_SCOPES,
  GatewayAgentRecord,
  GatewayAuditLogEntry,
  GatewayTokenMeta,
  PermissionScope,
} from '../../src/shared/ai/gatewayContracts.js';
import type { StudioDatabase } from '../db/sqliteDb.js';
import { HttpError } from '../security/pathGuard.js';
import type { SecretStoreService } from './secretStoreService.js';

export interface AuthenticatedAgentContext {
  agentId: string;
  agentName: string;
  kind: AgentKind;
  scopes: PermissionScope[];
  allowedProjects: string[];
  tokenId: string;
}

interface AgentRow {
  id: string;
  name: string;
  kind: AgentKind;
  scopes_json: string;
  allowed_projects_json: string;
  enabled: number;
  last_seen_at: string | null;
  last_status: string;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

function safeParseArray<T>(json: string, fallback: T[]): T[] {
  try {
    const val = JSON.parse(json);
    return Array.isArray(val) ? (val as T[]) : fallback;
  } catch {
    return fallback;
  }
}

export class GatewayAuthService {
  private readonly rateMap = new Map<string, number[]>();
  private readonly maxRequestsPerMinute = 60;

  constructor(
    private readonly studioDb: StudioDatabase,
    private readonly secretStore: SecretStoreService
  ) {}

  validateLoopbackOrigin(req: http.IncomingMessage): void {
    const origin = req.headers.origin;
    if (!origin) return;
    try {
      const parsed = new URL(origin);
      const isLoopback = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '[::1]';
      if (!isLoopback) {
        throw new HttpError(403, `ไม่อนุญาต Origin ภายนอก (${origin}) — อนุญาตเฉพาะ localhost/127.0.0.1`);
      }
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(403, 'Origin header ไม่ถูกต้อง');
    }
  }

  private checkRateLimit(agentId: string): void {
    const now = Date.now();
    const cutoff = now - 60_000;
    const prev = this.rateMap.get(agentId) ?? [];
    const recent = prev.filter((ts) => ts >= cutoff);
    if (recent.length >= this.maxRequestsPerMinute) {
      throw new HttpError(429, `เกินขีดจำกัดความถี่คำขอสำหรับ Agent ${agentId} (${this.maxRequestsPerMinute} ครั้ง/นาที)`);
    }
    recent.push(now);
    this.rateMap.set(agentId, recent);
  }

  private computeAgentStatus(row: AgentRow, hasActiveToken: boolean, activeLocks: number, activeTasks: number): AgentStatus {
    if (activeLocks > 0) return 'working';
    if (row.last_status === 'error' && row.last_error) return 'error';
    if (row.last_seen_at) {
      const ageMs = Date.now() - Date.parse(row.last_seen_at);
      if (!Number.isNaN(ageMs)) {
        if (ageMs < 5 * 60_000) return 'connected';
        if (ageMs < 30 * 60_000) return activeTasks > 0 ? 'waiting' : 'idle';
        return 'disconnected';
      }
    }
    if (!hasActiveToken) return 'not_configured';
    return activeTasks > 0 ? 'waiting' : 'not_tested';
  }

  listAgents(): GatewayAgentRecord[] {
    const rows = this.studioDb.db
      .prepare('SELECT * FROM gateway_agents ORDER BY created_at ASC')
      .all() as unknown as AgentRow[];
    const nowIso = new Date().toISOString();

    return rows.map((row) => {
      const tokenRow = this.studioDb.db
        .prepare('SELECT COUNT(*) AS cnt FROM gateway_tokens WHERE agent_id = ? AND revoked_at IS NULL')
        .get(row.id) as { cnt: number };
      const lockRow = this.studioDb.db
        .prepare('SELECT COUNT(*) AS cnt FROM project_locks WHERE owner_agent_id = ? AND expires_at > ?')
        .get(row.id, nowIso) as { cnt: number };
      const taskRow = this.studioDb.db
        .prepare("SELECT COUNT(*) AS cnt FROM agent_tasks WHERE assigned_agent_id = ? AND status IN ('pending', 'in_progress')")
        .get(row.id) as { cnt: number };

      const hasActiveToken = (tokenRow?.cnt ?? 0) > 0;
      const activeLockCount = lockRow?.cnt ?? 0;
      const activeTaskCount = taskRow?.cnt ?? 0;
      return {
        id: row.id,
        name: row.name,
        kind: row.kind,
        scopes: safeParseArray<PermissionScope>(row.scopes_json, DEFAULT_AGENT_SCOPES),
        allowedProjects: safeParseArray<string>(row.allowed_projects_json, ['*']),
        enabled: row.enabled === 1,
        status: this.computeAgentStatus(row, hasActiveToken, activeLockCount, activeTaskCount),
        hasActiveToken,
        lastSeenAt: row.last_seen_at,
        lastError: row.last_error,
        activeLockCount,
        activeTaskCount,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    });
  }

  getAgent(agentId: string): GatewayAgentRecord {
    const found = this.listAgents().find((a) => a.id === agentId);
    if (!found) {
      throw new HttpError(404, `ไม่พบ Agent: ${agentId}`);
    }
    return found;
  }

  upsertAgent(input: {
    id?: string;
    name: string;
    kind: AgentKind;
    scopes?: PermissionScope[];
    allowedProjects?: string[];
    enabled?: boolean;
  }): GatewayAgentRecord {
    const id = input.id?.trim() || `agent_${crypto.randomBytes(4).toString('hex')}`;
    if (!/^[a-zA-Z0-9_-]{3,48}$/.test(id)) {
      throw new HttpError(400, 'รหัส Agent ไม่ถูกต้อง');
    }
    const scopes = (input.scopes ?? DEFAULT_AGENT_SCOPES).filter((s) => ALL_PERMISSION_SCOPES.includes(s));
    const allowedProjects =
      Array.isArray(input.allowedProjects) && input.allowedProjects.length > 0 ? input.allowedProjects : ['*'];
    const now = new Date().toISOString();
    const enabled = input.enabled === false ? 0 : 1;

    this.studioDb.db
      .prepare(
        `INSERT INTO gateway_agents
         (id, name, kind, scopes_json, allowed_projects_json, enabled, last_seen_at, last_status, last_error, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, 'not_configured', NULL, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           kind = excluded.kind,
           scopes_json = excluded.scopes_json,
           allowed_projects_json = excluded.allowed_projects_json,
           enabled = excluded.enabled,
           updated_at = excluded.updated_at`
      )
      .run(id, input.name.trim().slice(0, 80), input.kind, JSON.stringify(scopes), JSON.stringify(allowedProjects), enabled, now, now);

    return this.getAgent(id);
  }

  createToken(
    agentId: string,
    label = 'default',
    scopesOverride?: PermissionScope[]
  ): { token: string; meta: GatewayTokenMeta } {
    const agent = this.getAgent(agentId);
    const scopes = (scopesOverride && scopesOverride.length > 0 ? scopesOverride : agent.scopes).filter((s) =>
      agent.scopes.includes(s)
    );
    const rawToken = `pop_ag_${crypto.randomBytes(16).toString('hex')}`;
    const tokenHash = sha256Hex(rawToken);
    const tokenPrefix = rawToken.slice(0, 14);
    const tokenId = `tok_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();

    this.studioDb.db
      .prepare(
        `INSERT INTO gateway_tokens (id, agent_id, label, token_hash, token_prefix, scopes_json, revoked_at, last_used_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?)`
      )
      .run(tokenId, agentId, label.slice(0, 60), tokenHash, tokenPrefix, JSON.stringify(scopes), now);

    this.studioDb.db
      .prepare("UPDATE gateway_agents SET last_status = CASE WHEN last_seen_at IS NULL THEN 'not_tested' ELSE last_status END, updated_at = ? WHERE id = ?")
      .run(now, agentId);

    this.recordAudit({
      agentId,
      transport: 'ui',
      action: 'token_create',
      status: 'ok',
      detail: `Created token ${tokenPrefix}... (${label})`,
    });

    return {
      token: rawToken,
      meta: {
        id: tokenId,
        agentId,
        label,
        tokenPrefix,
        scopes,
        revokedAt: null,
        lastUsedAt: null,
        createdAt: now,
      },
    };
  }

  listTokens(agentId?: string): GatewayTokenMeta[] {
    const sql = agentId
      ? 'SELECT * FROM gateway_tokens WHERE agent_id = ? ORDER BY created_at DESC'
      : 'SELECT * FROM gateway_tokens ORDER BY created_at DESC';
    const rows = (agentId
      ? this.studioDb.db.prepare(sql).all(agentId)
      : this.studioDb.db.prepare(sql).all()) as Array<{
      id: string;
      agent_id: string;
      label: string;
      token_prefix: string;
      scopes_json: string;
      revoked_at: string | null;
      last_used_at: string | null;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      agentId: r.agent_id,
      label: r.label,
      tokenPrefix: r.token_prefix,
      scopes: safeParseArray<PermissionScope>(r.scopes_json, []),
      revokedAt: r.revoked_at,
      lastUsedAt: r.last_used_at,
      createdAt: r.created_at,
    }));
  }

  revokeToken(tokenId: string): void {
    const now = new Date().toISOString();
    const res = this.studioDb.db
      .prepare('UPDATE gateway_tokens SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')
      .run(now, tokenId);
    if (res.changes === 0) {
      throw new HttpError(404, `ไม่พบ Token ${tokenId} หรือถูกเพิกถอนแล้ว`);
    }
    this.recordAudit({
      agentId: 'admin',
      transport: 'ui',
      action: 'token_revoke',
      status: 'ok',
      detail: `Revoked token ${tokenId}`,
    });
  }

  authenticateBearerToken(rawToken: string | undefined): AuthenticatedAgentContext {
    if (!rawToken || !rawToken.startsWith('pop_ag_')) {
      throw new HttpError(401, 'ไม่ได้รับอนุญาต: ต้องระบุ Bearer Token ที่ถูกต้อง (pop_ag_*)');
    }
    const tokenHash = sha256Hex(rawToken.trim());
    const row = this.studioDb.db
      .prepare(
        `SELECT t.id AS token_id, t.scopes_json AS token_scopes, t.revoked_at,
                a.id AS agent_id, a.name AS agent_name, a.kind AS agent_kind,
                a.scopes_json AS agent_scopes, a.allowed_projects_json, a.enabled
         FROM gateway_tokens t
         JOIN gateway_agents a ON a.id = t.agent_id
         WHERE t.token_hash = ?`
      )
      .get(tokenHash) as
      | {
          token_id: string;
          token_scopes: string;
          revoked_at: string | null;
          agent_id: string;
          agent_name: string;
          agent_kind: AgentKind;
          agent_scopes: string;
          allowed_projects_json: string;
          enabled: number;
        }
      | undefined;

    if (!row) {
      throw new HttpError(401, 'Token ไม่ถูกต้อง');
    }
    if (row.revoked_at) {
      throw new HttpError(401, 'Token ถูกเพิกถอนสิทธิ์แล้ว');
    }
    if (row.enabled !== 1) {
      throw new HttpError(403, `Agent ${row.agent_id} ถูกปิดการใช้งานชั่วคราว`);
    }

    this.checkRateLimit(row.agent_id);

    const tokenScopes = safeParseArray<PermissionScope>(row.token_scopes, []);
    const agentScopes = safeParseArray<PermissionScope>(row.agent_scopes, []);
    const effectiveScopes = tokenScopes.filter((s) => agentScopes.includes(s));
    const allowedProjects = safeParseArray<string>(row.allowed_projects_json, ['*']);

    const now = new Date().toISOString();
    this.studioDb.db.prepare('UPDATE gateway_tokens SET last_used_at = ? WHERE id = ?').run(now, row.token_id);
    this.studioDb.db
      .prepare("UPDATE gateway_agents SET last_seen_at = ?, last_status = 'connected', last_error = NULL, updated_at = ? WHERE id = ?")
      .run(now, now, row.agent_id);

    return {
      agentId: row.agent_id,
      agentName: row.agent_name,
      kind: row.agent_kind,
      scopes: effectiveScopes,
      allowedProjects,
      tokenId: row.token_id,
    };
  }

  assertPermission(ctx: AuthenticatedAgentContext, requiredScope: PermissionScope, projectId?: string): void {
    if (!ctx.scopes.includes(requiredScope) && !ctx.scopes.includes('admin')) {
      throw new HttpError(403, `Agent ${ctx.agentId} ไม่มีสิทธิ์ "${requiredScope}"`);
    }
    if (projectId && !ctx.allowedProjects.includes('*') && !ctx.allowedProjects.includes(projectId)) {
      throw new HttpError(403, `Agent ${ctx.agentId} ไม่มีสิทธิ์เข้าถึงโปรเจกต์ ${projectId}`);
    }
  }

  markAgentError(agentId: string, errorMessage: string): void {
    const safeMsg = this.secretStore.redactSecrets(errorMessage).slice(0, 300);
    this.studioDb.db
      .prepare("UPDATE gateway_agents SET last_status = 'error', last_error = ?, updated_at = ? WHERE id = ?")
      .run(safeMsg, new Date().toISOString(), agentId);
  }

  recordAudit(entry: {
    agentId: string;
    transport: GatewayAuditLogEntry['transport'];
    action: string;
    toolName?: string | null;
    projectId?: string | null;
    status: GatewayAuditLogEntry['status'];
    detail: string;
    durationMs?: number;
  }): void {
    const redacted = this.secretStore.redactSecrets(entry.detail).slice(0, 1000);
    this.studioDb.db
      .prepare(
        `INSERT INTO gateway_audit_logs
         (agent_id, transport, action, tool_name, project_id, status, detail_redacted, duration_ms, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        entry.agentId,
        entry.transport,
        entry.action,
        entry.toolName ?? null,
        entry.projectId ?? null,
        entry.status,
        redacted,
        Math.max(0, Math.round(entry.durationMs ?? 0)),
        new Date().toISOString()
      );
  }

  listAuditLogs(limit = 60): GatewayAuditLogEntry[] {
    const rows = this.studioDb.db
      .prepare('SELECT * FROM gateway_audit_logs ORDER BY id DESC LIMIT ?')
      .all(Math.min(Math.max(1, limit), 200)) as Array<{
      id: number;
      agent_id: string;
      transport: GatewayAuditLogEntry['transport'];
      action: string;
      tool_name: string | null;
      project_id: string | null;
      status: GatewayAuditLogEntry['status'];
      detail_redacted: string;
      duration_ms: number;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      agentId: r.agent_id,
      transport: r.transport,
      action: r.action,
      toolName: r.tool_name,
      projectId: r.project_id,
      status: r.status,
      detailRedacted: r.detail_redacted,
      durationMs: r.duration_ms,
      createdAt: r.created_at,
    }));
  }
}
