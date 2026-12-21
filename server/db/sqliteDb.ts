import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_AGENT_SCOPES, DEFAULT_AI_BUDGET_POLICY } from '../../src/shared/ai/gatewayContracts.js';
import type { StudioSettings } from '../../src/shared/types/api.js';

export const DEFAULT_STUDIO_SETTINGS: StudioSettings = {
  locale: 'th',
  editorMode: 'easy',
  qualityPreset: 'auto',
  autoSave: true,
  autoBackupOnSave: true,
};

export interface StudioPaths {
  rootDir: string;
  dataDir: string;
  projectsDir: string;
  backupsDir: string;
  stagingDir: string;
  runtimeDir: string;
  dbPath: string;
}

export function resolveStudioPaths(baseDir?: string): StudioPaths {
  const rootDir = path.resolve(baseDir ?? process.cwd());
  const dataDir = path.resolve(process.env.POP_STUDIO_DATA_DIR || path.join(rootDir, 'data'));
  const projectsDir = path.join(dataDir, 'projects');
  const backupsDir = path.join(dataDir, 'backups');
  const stagingDir = path.join(dataDir, 'staging');
  const runtimeDir = path.join(rootDir, '.runtime');
  const dbPath = path.join(dataDir, 'studio.sqlite');

  for (const dir of [dataDir, projectsDir, backupsDir, stagingDir, runtimeDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }

  return { rootDir, dataDir, projectsDir, backupsDir, stagingDir, runtimeDir, dbPath };
}

export class StudioDatabase {
  readonly db: DatabaseSync;
  readonly paths: StudioPaths;
  readonly walMode: string;

  constructor(paths: StudioPaths) {
    this.paths = paths;
    this.db = new DatabaseSync(paths.dbPath);
    const walRow = this.db.prepare('PRAGMA journal_mode = WAL;').get() as { journal_mode?: string } | undefined;
    this.walMode = walRow?.journal_mode ?? 'wal';
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.migrateSchema();
  }

  private migrateSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        dimension TEXT NOT NULL,
        genre TEXT NOT NULL,
        template_id TEXT NOT NULL,
        version TEXT NOT NULL,
        schema_version INTEGER NOT NULL,
        target_platforms_json TEXT NOT NULL,
        thumbnail_color TEXT NOT NULL,
        project_dir TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS backups (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        label TEXT NOT NULL,
        kind TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        schema_version INTEGER NOT NULL,
        backup_dir TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS studio_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS studio_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        level TEXT NOT NULL,
        category TEXT NOT NULL,
        message TEXT NOT NULL,
        details_json TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS gateway_agents (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        kind TEXT NOT NULL,
        scopes_json TEXT NOT NULL,
        allowed_projects_json TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        last_seen_at TEXT,
        last_status TEXT NOT NULL DEFAULT 'not_configured',
        last_error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS gateway_tokens (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        label TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        token_prefix TEXT NOT NULL,
        scopes_json TEXT NOT NULL,
        revoked_at TEXT,
        last_used_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS gateway_audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        agent_id TEXT NOT NULL,
        transport TEXT NOT NULL,
        action TEXT NOT NULL,
        tool_name TEXT,
        project_id TEXT,
        status TEXT NOT NULL,
        detail_redacted TEXT NOT NULL,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS project_locks (
        lock_key TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        scene_id TEXT,
        entity_id TEXT,
        owner_agent_id TEXT NOT NULL,
        reason TEXT NOT NULL DEFAULT '',
        acquired_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agent_tasks (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        priority TEXT NOT NULL DEFAULT 'normal',
        dependencies_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'pending',
        assigned_agent_id TEXT,
        result_json TEXT,
        checkpoint_id TEXT,
        handoff_note TEXT NOT NULL DEFAULT '',
        retry_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_providers (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        name TEXT NOT NULL,
        endpoint TEXT NOT NULL,
        model TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 0,
        context_limit INTEGER NOT NULL DEFAULT 8192,
        output_limit INTEGER NOT NULL DEFAULT 2048,
        temperature REAL NOT NULL DEFAULT 0.4,
        timeout_ms INTEGER NOT NULL DEFAULT 45000,
        streaming INTEGER NOT NULL DEFAULT 0,
        supports_tools INTEGER NOT NULL DEFAULT 1,
        supports_vision INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_chat_messages (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        provider_id TEXT NOT NULL,
        model TEXT NOT NULL,
        proposal_json TEXT,
        attachments_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_usage_ledger (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        provider_id TEXT NOT NULL,
        model TEXT NOT NULL,
        prompt_tokens INTEGER NOT NULL DEFAULT 0,
        completion_tokens INTEGER NOT NULL DEFAULT 0,
        estimated_usd REAL NOT NULL DEFAULT 0,
        cost_status TEXT NOT NULL DEFAULT 'unknown',
        created_at TEXT NOT NULL
      );
    `);

    // Idempotent V1.1 projects.revision column
    const projCols = this.db.prepare('PRAGMA table_info(projects)').all() as Array<{ name: string }>;
    if (!projCols.some((c) => c.name === 'revision')) {
      this.db.exec('ALTER TABLE projects ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;');
    }

    const now = new Date().toISOString();
    const budgetRow = this.db
      .prepare('SELECT value_json FROM studio_settings WHERE key = ?')
      .get('ai_budget_policy') as { value_json: string } | undefined;
    if (!budgetRow) {
      this.db
        .prepare('INSERT INTO studio_settings (key, value_json, updated_at) VALUES (?, ?, ?)')
        .run('ai_budget_policy', JSON.stringify(DEFAULT_AI_BUDGET_POLICY), now);
    }

    // Seed default AI providers (never auto-enable paid cloud providers)
    const defaultProviders = [
      { id: 'prov_ollama', kind: 'ollama', name: 'Ollama (Local AI)', endpoint: 'http://127.0.0.1:11434', model: 'qwen2.5:latest', enabled: 1, contextLimit: 8192, outputLimit: 2048, supportsTools: 1, supportsVision: 0 },
      { id: 'prov_lmstudio', kind: 'lmstudio', name: 'LM Studio (Local AI)', endpoint: 'http://127.0.0.1:1234/v1', model: 'local-model', enabled: 0, contextLimit: 8192, outputLimit: 2048, supportsTools: 1, supportsVision: 0 },
      { id: 'prov_openai', kind: 'openai', name: 'OpenAI API', endpoint: 'https://api.openai.com/v1', model: 'gpt-4.1-mini', enabled: 0, contextLimit: 32768, outputLimit: 4096, supportsTools: 1, supportsVision: 1 },
      { id: 'prov_gemini', kind: 'gemini', name: 'Google Gemini API', endpoint: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.5-flash', enabled: 0, contextLimit: 32768, outputLimit: 4096, supportsTools: 1, supportsVision: 1 },
      { id: 'prov_anthropic', kind: 'anthropic', name: 'Anthropic Claude API', endpoint: 'https://api.anthropic.com/v1', model: 'claude-3-7-sonnet-latest', enabled: 0, contextLimit: 32768, outputLimit: 4096, supportsTools: 1, supportsVision: 1 },
      { id: 'prov_openai_compat', kind: 'openai_compatible', name: 'OpenAI-Compatible API', endpoint: 'http://127.0.0.1:8080/v1', model: 'custom-model', enabled: 0, contextLimit: 8192, outputLimit: 2048, supportsTools: 1, supportsVision: 0 },
      { id: 'prov_custom', kind: 'custom', name: 'Custom Provider', endpoint: 'http://127.0.0.1:8000/v1', model: 'custom-model', enabled: 0, contextLimit: 8192, outputLimit: 2048, supportsTools: 0, supportsVision: 0 },
    ];
    const insertProv = this.db.prepare(
      `INSERT OR IGNORE INTO ai_providers
       (id, kind, name, endpoint, model, enabled, context_limit, output_limit, temperature, timeout_ms, streaming, supports_tools, supports_vision, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0.4, 90000, 0, ?, ?, ?)`
    );
    for (const p of defaultProviders) {
      insertProv.run(p.id, p.kind, p.name, p.endpoint, p.model, p.enabled, p.contextLimit, p.outputLimit, p.supportsTools, p.supportsVision, now);
    }

    // Seed default external agent slots (honest not_configured default status)
    const defaultAgents = [
      { id: 'agent_chatgpt', name: 'ChatGPT (Desktop Commander)', kind: 'chatgpt' },
      { id: 'agent_codex', name: 'Codex MCP Client', kind: 'codex' },
      { id: 'agent_neon', name: 'Antigravity / Neon', kind: 'neon' },
      { id: 'agent_hydrogen', name: 'Hydrogen Worker', kind: 'hydrogen' },
      { id: 'agent_claude', name: 'Claude MCP Client', kind: 'claude' },
      { id: 'agent_local_ai', name: 'Local AI Assistant', kind: 'local_ai' },
    ];
    const insertAgent = this.db.prepare(
      `INSERT OR IGNORE INTO gateway_agents
       (id, name, kind, scopes_json, allowed_projects_json, enabled, last_seen_at, last_status, last_error, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, NULL, 'not_configured', NULL, ?, ?)`
    );
    for (const a of defaultAgents) {
      insertAgent.run(a.id, a.name, a.kind, JSON.stringify(DEFAULT_AGENT_SCOPES), JSON.stringify(['*']), now, now);
    }

    const existing = this.db
      .prepare('SELECT value_json FROM studio_settings WHERE key = ?')
      .get('studio_config') as { value_json: string } | undefined;

    if (!existing) {
      this.db
        .prepare('INSERT INTO studio_settings (key, value_json, updated_at) VALUES (?, ?, ?)')
        .run('studio_config', JSON.stringify(DEFAULT_STUDIO_SETTINGS), new Date().toISOString());
    }
  }

  getSettings(): StudioSettings {
    const row = this.db
      .prepare('SELECT value_json FROM studio_settings WHERE key = ?')
      .get('studio_config') as { value_json: string } | undefined;

    if (!row) return { ...DEFAULT_STUDIO_SETTINGS };
    try {
      return { ...DEFAULT_STUDIO_SETTINGS, ...(JSON.parse(row.value_json) as Partial<StudioSettings>) };
    } catch {
      return { ...DEFAULT_STUDIO_SETTINGS };
    }
  }

  updateSettings(patch: Partial<StudioSettings>): StudioSettings {
    const next: StudioSettings = {
      ...this.getSettings(),
      ...patch,
    };
    this.db
      .prepare(
        `INSERT INTO studio_settings (key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run('studio_config', JSON.stringify(next), new Date().toISOString());
    return next;
  }

  addLog(level: 'info' | 'warn' | 'error', category: string, message: string, details?: unknown): void {
    const detailsJson = details !== undefined ? JSON.stringify(details).slice(0, 4000) : null;
    this.db
      .prepare('INSERT INTO studio_logs (level, category, message, details_json, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(level, category, message.slice(0, 500), detailsJson, new Date().toISOString());
  }

  listLogs(limit = 50) {
    const rows = this.db
      .prepare('SELECT id, level, category, message, details_json, created_at FROM studio_logs ORDER BY id DESC LIMIT ?')
      .all(limit) as Array<{
      id: number;
      level: 'info' | 'warn' | 'error';
      category: string;
      message: string;
      details_json: string | null;
      created_at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      level: r.level,
      category: r.category,
      message: r.message,
      details: r.details_json,
      createdAt: r.created_at,
    }));
  }

  close(): void {
    try {
      this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // ignore on close
    }
    this.db.close();
  }
}
