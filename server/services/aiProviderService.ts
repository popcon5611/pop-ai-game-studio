import crypto from 'node:crypto';
import { previewAiProposal } from '../../src/shared/ai/aiPatchEngine.js';
import {
  AiBudgetPolicy,
  AiChatMessage,
  AiProviderConfig,
  AiProviderKind,
  AiUsageSummary,
  DEFAULT_AI_BUDGET_POLICY,
} from '../../src/shared/ai/gatewayContracts.js';
import type { StudioDatabase } from '../db/sqliteDb.js';
import { HttpError, assertSafeId } from '../security/pathGuard.js';
import type { ProjectService } from './projectService.js';
import type { SecretStoreService } from './secretStoreService.js';

interface ProviderRow {
  id: string;
  kind: AiProviderKind;
  name: string;
  endpoint: string;
  model: string;
  enabled: number;
  context_limit: number;
  output_limit: number;
  temperature: number;
  timeout_ms: number;
  streaming: number;
  supports_tools: number;
  supports_vision: number;
  updated_at: string;
}

const CLOUD_KINDS = new Set<AiProviderKind>(['openai', 'gemini', 'anthropic']);
const LOCAL_KINDS = new Set<AiProviderKind>(['ollama', 'lmstudio']);

const ANTHROPIC_DEFAULT_MODELS = [
  'claude-3-7-sonnet-latest',
  'claude-3-5-haiku-latest',
];

export const SAFE_AI_TOOL_ALLOWLIST = new Set([
  'world_generate',
  'entity_add',
  'module_install',
  'module_manage_content',
  'logic_rule_create',
  'ui_widget_add',
  'image_world_edit',
]);

export interface AiToolCallProposal {
  toolName: string;
  args: Record<string, unknown>;
  reasonTh: string;
}

export function extractToolCallProposal(text: string): AiToolCallProposal | null {
  const blocks = [...text.matchAll(/```json\s*([\s\S]*?)```/gi)].map((m) => m[1]?.trim() || '');
  for (const raw of blocks) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (
        typeof parsed.toolName === 'string' &&
        SAFE_AI_TOOL_ALLOWLIST.has(parsed.toolName) &&
        parsed.args &&
        typeof parsed.args === 'object' &&
        !Array.isArray(parsed.args)
      ) {
        return {
          toolName: parsed.toolName,
          args: parsed.args as Record<string, unknown>,
          reasonTh: typeof parsed.reasonTh === 'string' ? parsed.reasonTh.slice(0, 200) : 'AI เสนอเรียกใช้เครื่องมือนี้',
        };
      }
    } catch {
      // ignore non-matching json block
    }
  }
  return null;
}

function extractJsonProposalBlock(text: string): string | null {
  const fenced = text.match(/```json\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) return fenced[1].trim();
  const trimmed = text.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) return trimmed;
  return null;
}

export class AiProviderService {
  private readonly activeControllers = new Map<string, AbortController>();

  constructor(
    private readonly studioDb: StudioDatabase,
    private readonly secretStore: SecretStoreService,
    private readonly projectService: ProjectService
  ) {}

  private secretKey(providerId: string): string {
    return `ai_provider_${providerId}`;
  }

  private mapProviderRow(r: ProviderRow): AiProviderConfig {
    return {
      id: r.id,
      kind: r.kind,
      name: r.name,
      endpoint: r.endpoint,
      model: r.model,
      enabled: r.enabled === 1,
      hasApiKey: this.secretStore.hasSecret(this.secretKey(r.id)),
      contextLimit: r.context_limit,
      outputLimit: r.output_limit,
      temperature: r.temperature,
      timeoutMs: r.timeout_ms,
      streaming: r.streaming === 1,
      supportsTools: r.supports_tools === 1,
      supportsVision: r.supports_vision === 1,
      updatedAt: r.updated_at,
    };
  }

  listProviders(): AiProviderConfig[] {
    const rows = this.studioDb.db.prepare('SELECT * FROM ai_providers ORDER BY id ASC').all() as unknown as ProviderRow[];
    return rows.map((r) => this.mapProviderRow(r));
  }

  getProvider(providerId: string): AiProviderConfig {
    const row = this.studioDb.db.prepare('SELECT * FROM ai_providers WHERE id = ?').get(providerId) as ProviderRow | undefined;
    if (!row) throw new HttpError(404, `ไม่พบ AI Provider ${providerId}`);
    return this.mapProviderRow(row);
  }

  updateProvider(providerId: string, patch: Partial<Omit<AiProviderConfig, 'id' | 'kind' | 'hasApiKey' | 'updatedAt'>>): AiProviderConfig {
    const current = this.getProvider(providerId);
    const endpoint = typeof patch.endpoint === 'string' && patch.endpoint.trim() ? patch.endpoint.trim().replace(/\/+$/, '') : current.endpoint;
    if (!/^https?:\/\/.+/.test(endpoint)) {
      throw new HttpError(400, 'Endpoint ต้องขึ้นต้นด้วย http:// หรือ https://');
    }
    const now = new Date().toISOString();
    this.studioDb.db
      .prepare(
        `UPDATE ai_providers
         SET name = ?, endpoint = ?, model = ?, enabled = ?, context_limit = ?, output_limit = ?, temperature = ?, timeout_ms = ?, streaming = ?, supports_tools = ?, supports_vision = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        (patch.name ?? current.name).slice(0, 80),
        endpoint,
        (patch.model ?? current.model).slice(0, 120),
        (patch.enabled ?? current.enabled) ? 1 : 0,
        Math.min(Math.max(patch.contextLimit ?? current.contextLimit, 512), 262144),
        Math.min(Math.max(patch.outputLimit ?? current.outputLimit, 128), 32768),
        Math.min(Math.max(patch.temperature ?? current.temperature, 0), 2),
        Math.min(Math.max(patch.timeoutMs ?? current.timeoutMs, 3000), 180000),
        (patch.streaming ?? current.streaming) ? 1 : 0,
        (patch.supportsTools ?? current.supportsTools) ? 1 : 0,
        (patch.supportsVision ?? current.supportsVision) ? 1 : 0,
        now,
        providerId
      );
    return this.getProvider(providerId);
  }

  setProviderApiKey(providerId: string, apiKey: string): void {
    this.getProvider(providerId);
    this.secretStore.setSecret(this.secretKey(providerId), apiKey);
  }

  deleteProviderApiKey(providerId: string): boolean {
    this.getProvider(providerId);
    return this.secretStore.deleteSecret(this.secretKey(providerId));
  }

  getBudgetPolicy(): AiBudgetPolicy {
    const row = this.studioDb.db
      .prepare('SELECT value_json FROM studio_settings WHERE key = ?')
      .get('ai_budget_policy') as { value_json: string } | undefined;
    if (!row) return { ...DEFAULT_AI_BUDGET_POLICY };
    try {
      return { ...DEFAULT_AI_BUDGET_POLICY, ...(JSON.parse(row.value_json) as Partial<AiBudgetPolicy>) };
    } catch {
      return { ...DEFAULT_AI_BUDGET_POLICY };
    }
  }

  updateBudgetPolicy(patch: Partial<AiBudgetPolicy>): AiBudgetPolicy {
    const next: AiBudgetPolicy = { ...this.getBudgetPolicy(), ...patch };
    this.studioDb.db
      .prepare(
        `INSERT INTO studio_settings (key, value_json, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run('ai_budget_policy', JSON.stringify(next), new Date().toISOString());
    return next;
  }

  getUsageSummary(): AiUsageSummary {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const todayRow = this.studioDb.db
      .prepare(
        `SELECT COUNT(*) AS reqs, COALESCE(SUM(prompt_tokens + completion_tokens), 0) AS toks, COALESCE(SUM(estimated_usd), 0) AS usd
         FROM ai_usage_ledger WHERE created_at LIKE ?`
      )
      .get(`${todayPrefix}%`) as { reqs: number; toks: number; usd: number };
    const totalRow = this.studioDb.db
      .prepare('SELECT COUNT(*) AS reqs, COALESCE(SUM(prompt_tokens + completion_tokens), 0) AS toks FROM ai_usage_ledger')
      .get() as { reqs: number; toks: number };

    return {
      todayRequests: todayRow?.reqs ?? 0,
      todayTokens: todayRow?.toks ?? 0,
      todayEstimatedUsd: Number((todayRow?.usd ?? 0).toFixed(6)),
      totalRequests: totalRow?.reqs ?? 0,
      totalTokens: totalRow?.toks ?? 0,
      policy: this.getBudgetPolicy(),
    };
  }

  private assertProviderAllowed(provider: AiProviderConfig): void {
    if (!provider.enabled) {
      throw new HttpError(403, `Provider "${provider.name}" ยังไม่เปิดใช้งาน`);
    }
    const policy = this.getBudgetPolicy();
    if (CLOUD_KINDS.has(provider.kind)) {
      if (policy.freeLocalOnly || !policy.allowCloudApi) {
        throw new HttpError(
          403,
          `ถูกบล็อกโดยนโยบายประหยัดค่าใช้จ่าย (Free/Local Only): ปิดโหมด Free/Local และเปิด Allow Cloud API ก่อนเรียก ${provider.name}`
        );
      }
      if (!this.secretStore.hasSecret(this.secretKey(provider.id))) {
        throw new HttpError(400, `ยังไม่ได้ตั้งค่า API Key สำหรับ ${provider.name} (NOT_CONFIGURED)`);
      }
    }
    const usage = this.getUsageSummary();
    if (usage.todayRequests >= policy.maxDailyRequests) {
      throw new HttpError(429, `ถึงขีดจำกัดคำขอรายวันแล้ว (${usage.todayRequests}/${policy.maxDailyRequests})`);
    }
    if (usage.todayTokens >= policy.maxDailyTokens) {
      throw new HttpError(429, `ถึงขีดจำกัด Token รายวันแล้ว (${usage.todayTokens}/${policy.maxDailyTokens})`);
    }
    if (CLOUD_KINDS.has(provider.kind) && policy.maxBudgetUsd > 0 && usage.todayEstimatedUsd >= policy.maxBudgetUsd) {
      throw new HttpError(429, `ถึงงบประมาณรายวัน (\$${policy.maxBudgetUsd}) แล้ว`);
    }
  }

  async testConnection(providerId: string): Promise<{
    ok: boolean;
    status: 'connected' | 'offline' | 'not_configured' | 'auth_error' | 'error';
    models: string[];
    latencyMs: number;
    messageTh: string;
  }> {
    const provider = this.getProvider(providerId);
    const start = Date.now();

    if (CLOUD_KINDS.has(provider.kind) && !this.secretStore.hasSecret(this.secretKey(provider.id))) {
      return {
        ok: false,
        status: 'not_configured',
        models: [],
        latencyMs: 0,
        messageTh: `ยังไม่ได้ตั้งค่า API Key สำหรับ ${provider.name}`,
      };
    }

    try {
      const models = await this.listModels(providerId);
      return {
        ok: true,
        status: 'connected',
        models,
        latencyMs: Date.now() - start,
        messageTh: `เชื่อมต่อ ${provider.name} สำเร็จ (${models.length} โมเดล)`,
      };
    } catch (err) {
      const msg = this.secretStore.redactSecrets(err instanceof Error ? err.message : String(err));
      const isAuth = msg.includes('401') || msg.includes('403') || msg.toLowerCase().includes('api key');
      const isOffline = msg.includes('ECONNREFUSED') || msg.includes('fetch failed') || msg.includes('AbortError');
      return {
        ok: false,
        status: isAuth ? 'auth_error' : isOffline ? 'offline' : 'error',
        models: [],
        latencyMs: Date.now() - start,
        messageTh: isOffline
          ? `ไม่สามารถเชื่อมต่อ ${provider.name} (${provider.endpoint}) — กรุณาเปิด Local AI Server ก่อน`
          : `เชื่อมต่อ ${provider.name} ไม่สำเร็จ: ${msg}`,
      };
    }
  }

  async listModels(providerId: string): Promise<string[]> {
    const provider = this.getProvider(providerId);
    const apiKey = this.secretStore.getSecret(this.secretKey(provider.id));
    const signal = AbortSignal.timeout(Math.min(provider.timeoutMs, 10000));

    if (provider.kind === 'ollama') {
      const res = await fetch(`${provider.endpoint}/api/tags`, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { models?: Array<{ name: string }> };
      return (json.models ?? []).map((m) => m.name);
    }

    if (provider.kind === 'gemini') {
      if (!apiKey) throw new HttpError(400, 'NOT_CONFIGURED: ไม่มี Gemini API Key');
      const res = await fetch(`${provider.endpoint}/models?key=${encodeURIComponent(apiKey)}`, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { models?: Array<{ name: string }> };
      return (json.models ?? []).map((m) => m.name.replace(/^models\//, '')).slice(0, 40);
    }

    if (provider.kind === 'anthropic') {
      return ANTHROPIC_DEFAULT_MODELS;
    }

    // lmstudio, openai, openai_compatible, custom
    const headers: Record<string, string> = {};
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const res = await fetch(`${provider.endpoint}/models`, { headers, signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as { data?: Array<{ id: string }> };
    return (json.data ?? []).map((m) => m.id).slice(0, 50);
  }

  listChatHistory(projectId: string): AiChatMessage[] {
    const safeProjectId = assertSafeId(projectId, 'proj_');
    const rows = this.studioDb.db
      .prepare('SELECT * FROM ai_chat_messages WHERE project_id = ? ORDER BY created_at ASC LIMIT 80')
      .all(safeProjectId) as Array<{
      id: string;
      project_id: string;
      role: 'user' | 'assistant' | 'system';
      content: string;
      provider_id: string;
      model: string;
      proposal_json: string | null;
      attachments_json: string;
      created_at: string;
    }>;

    return rows.map((r) => {
      let attachments: AiChatMessage['attachments'] = [];
      try {
        attachments = JSON.parse(r.attachments_json) as AiChatMessage['attachments'];
      } catch {
        attachments = [];
      }
      return {
        id: r.id,
        projectId: r.project_id,
        role: r.role,
        content: r.content,
        providerId: r.provider_id,
        model: r.model,
        proposalJson: r.proposal_json,
        attachments,
        createdAt: r.created_at,
      };
    });
  }

  cancelActiveChat(projectId: string): boolean {
    const controller = this.activeControllers.get(projectId);
    if (!controller) return false;
    controller.abort('Cancelled by user');
    this.activeControllers.delete(projectId);
    return true;
  }

  async sendChat(input: {
    projectId: string;
    providerId: string;
    model?: string;
    message: string;
    includeProjectContext?: boolean;
    selectedEntityId?: string | null;
    imageBase64?: string | null;
  }): Promise<{
    userMessage: AiChatMessage;
    assistantMessage: AiChatMessage;
    proposalPreview: ReturnType<typeof previewAiProposal> | null;
  }> {
    const safeProjectId = assertSafeId(input.projectId, 'proj_');
    const project = this.projectService.openProject(safeProjectId);
    const provider = this.getProvider(input.providerId);
    this.assertProviderAllowed(provider);

    const model = (input.model?.trim() || provider.model).slice(0, 120);
    if (!model) throw new HttpError(400, 'กรุณาระบุชื่อโมเดล');

    const userText = input.message.trim();
    if (!userText) throw new HttpError(400, 'กรุณาพิมพ์ข้อความคำสั่ง');

    // Cancel any previous in-flight request for this project
    this.cancelActiveChat(safeProjectId);
    const controller = new AbortController();
    this.activeControllers.set(safeProjectId, controller);
    const timeoutHandle = setTimeout(() => controller.abort('Request timeout'), provider.timeoutMs);

    const attachments: AiChatMessage['attachments'] = [];
    let contextBlock = '';
    if (input.includeProjectContext !== false) {
      const activeScene = project.scenes.find((s) => s.id === project.activeSceneId);
      const selectedEntity = input.selectedEntityId
        ? activeScene?.entities.find((e) => e.id === input.selectedEntityId)
        : null;
      contextBlock = [
        `[Studio Context] Project="${project.name}" (${project.dimension}, Genre=${project.genre})`,
        `ActiveScene="${activeScene?.name ?? 'Main'}" (${activeScene?.entities.length ?? 0} entities)`,
        selectedEntity ? `SelectedEntity=${selectedEntity.name} (${selectedEntity.kind}) at (${selectedEntity.position.x}, ${selectedEntity.position.y}, ${selectedEntity.position.z})` : '',
        'Reply concisely in Thai. If proposing safe project edits, include one ```json block matching AiChangeProposalSchema (proposalVersion: 1, operations: add_variable | add_logic_rule | add_item | add_quest | update_atmosphere). NEVER output shell commands or JS.',
      ]
        .filter(Boolean)
        .join('\n');
      attachments.push({ kind: 'scene', label: activeScene?.name ?? 'Scene', summary: `${activeScene?.entities.length ?? 0} วัตถุ` });
      if (selectedEntity) {
        attachments.push({ kind: 'entity', label: selectedEntity.name });
      }
    }
    if (input.imageBase64) {
      attachments.push({ kind: 'image', label: 'ภาพอ้างอิง' });
    }

    const userMsgId = `msg_${crypto.randomBytes(6).toString('hex')}`;
    const nowUser = new Date().toISOString();
    this.studioDb.db
      .prepare(
        `INSERT INTO ai_chat_messages (id, project_id, role, content, provider_id, model, proposal_json, attachments_json, created_at)
         VALUES (?, ?, 'user', ?, ?, ?, NULL, ?, ?)`
      )
      .run(userMsgId, safeProjectId, userText, provider.id, model, JSON.stringify(attachments), nowUser);

    try {
      const reply = await this.invokeProviderAdapter(provider, model, contextBlock, userText, input.imageBase64 ?? null, controller.signal);
      const rawProposal = extractJsonProposalBlock(reply.text);
      const proposalPreview = rawProposal ? previewAiProposal(project, rawProposal) : null;
      const validProposalJson = proposalPreview?.ok ? rawProposal : null;

      const assistantMsgId = `msg_${crypto.randomBytes(6).toString('hex')}`;
      const nowAsst = new Date().toISOString();
      this.studioDb.db
        .prepare(
          `INSERT INTO ai_chat_messages (id, project_id, role, content, provider_id, model, proposal_json, attachments_json, created_at)
           VALUES (?, ?, 'assistant', ?, ?, ?, ?, '[]', ?)`
        )
        .run(assistantMsgId, safeProjectId, reply.text, provider.id, model, validProposalJson, nowAsst);

      const isLocal = LOCAL_KINDS.has(provider.kind);
      this.studioDb.db
        .prepare(
          `INSERT INTO ai_usage_ledger (provider_id, model, prompt_tokens, completion_tokens, estimated_usd, cost_status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          provider.id,
          model,
          reply.promptTokens,
          reply.completionTokens,
          isLocal ? 0 : reply.estimatedUsd,
          isLocal ? 'free_local' : 'unknown',
          nowAsst
        );

      return {
        userMessage: {
          id: userMsgId,
          projectId: safeProjectId,
          role: 'user',
          content: userText,
          providerId: provider.id,
          model,
          proposalJson: null,
          attachments,
          createdAt: nowUser,
        },
        assistantMessage: {
          id: assistantMsgId,
          projectId: safeProjectId,
          role: 'assistant',
          content: reply.text,
          providerId: provider.id,
          model,
          proposalJson: validProposalJson,
          attachments: [],
          createdAt: nowAsst,
        },
        proposalPreview,
      };
    } catch (err) {
      const safeErr = this.secretStore.redactSecrets(err instanceof Error ? err.message : String(err));
      if (controller.signal.aborted) {
        throw new HttpError(408, `ยกเลิกหรือหมดเวลาคำขอ AI (${String(controller.signal.reason || 'aborted')})`);
      }
      if (err instanceof HttpError) throw err;
      throw new HttpError(502, `AI Provider ตอบกลับไม่สำเร็จ: ${safeErr}`);
    } finally {
      clearTimeout(timeoutHandle);
      this.activeControllers.delete(safeProjectId);
    }
  }

  async streamChat(
    input: {
      projectId: string;
      providerId: string;
      model?: string;
      message: string;
      includeProjectContext?: boolean;
      selectedEntityId?: string | null;
      imageBase64?: string | null;
    },
    onDelta: (chunk: string) => void
  ): Promise<{
    userMessage: AiChatMessage;
    assistantMessage: AiChatMessage;
    proposalPreview: ReturnType<typeof previewAiProposal> | null;
    proposedToolCall: AiToolCallProposal | null;
  }> {
    const safeProjectId = assertSafeId(input.projectId, 'proj_');
    const project = this.projectService.openProject(safeProjectId);
    const provider = this.getProvider(input.providerId);
    this.assertProviderAllowed(provider);

    const model = (input.model?.trim() || provider.model).slice(0, 120);
    if (!model) throw new HttpError(400, 'กรุณาระบุชื่อโมเดล');

    const userText = input.message.trim();
    if (!userText) throw new HttpError(400, 'กรุณาพิมพ์ข้อความคำสั่ง');

    this.cancelActiveChat(safeProjectId);
    const controller = new AbortController();
    this.activeControllers.set(safeProjectId, controller);
    const timeoutHandle = setTimeout(() => controller.abort('Request timeout'), provider.timeoutMs);

    const attachments: AiChatMessage['attachments'] = [];
    let contextBlock = '';
    if (input.includeProjectContext !== false) {
      const activeScene = project.scenes.find((s) => s.id === project.activeSceneId);
      contextBlock = [
        `[Studio Context] Project="${project.name}" (${project.dimension}, Genre=${project.genre})`,
        `ActiveScene="${activeScene?.name ?? 'Main'}" (${activeScene?.entities.length ?? 0} entities)`,
        'Reply concisely in Thai. If proposing a safe Studio tool call, output a ```json block with {"toolName":"<allowed>","args":{...},"reasonTh":"..."} (allowed: world_generate, entity_add, module_install, module_manage_content, logic_rule_create, ui_widget_add, image_world_edit). NEVER output shell commands or JS.',
      ].join('\n');
      attachments.push({ kind: 'scene', label: activeScene?.name ?? 'Scene', summary: `${activeScene?.entities.length ?? 0} วัตถุ` });
    }

    const userMsgId = `msg_${crypto.randomBytes(6).toString('hex')}`;
    const nowUser = new Date().toISOString();
    this.studioDb.db
      .prepare(
        `INSERT INTO ai_chat_messages (id, project_id, role, content, provider_id, model, proposal_json, attachments_json, created_at)
         VALUES (?, ?, 'user', ?, ?, ?, NULL, ?, ?)`
      )
      .run(userMsgId, safeProjectId, userText, provider.id, model, JSON.stringify(attachments), nowUser);

    let fullText = '';
    let promptTokens = 0;
    let completionTokens = 0;

    try {
      if (provider.kind === 'ollama') {
        const res = await fetch(`${provider.endpoint}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            stream: true,
            options: { temperature: provider.temperature, num_ctx: provider.contextLimit, num_predict: provider.outputLimit },
            messages: [...(contextBlock ? [{ role: 'system', content: contextBlock }] : []), { role: 'user', content: userText }],
          }),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          throw new HttpError(res.status === 404 ? 404 : 502, `Ollama HTTP ${res.status}`);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            try {
              const obj = JSON.parse(trimmed) as { message?: { content?: string }; prompt_eval_count?: number; eval_count?: number };
              if (obj.message?.content) {
                fullText += obj.message.content;
                onDelta(obj.message.content);
              }
              if (typeof obj.prompt_eval_count === 'number') promptTokens = obj.prompt_eval_count;
              if (typeof obj.eval_count === 'number') completionTokens = obj.eval_count;
            } catch {
              // skip partial NDJSON line
            }
          }
        }
      } else {
        const reply = await this.invokeProviderAdapter(provider, model, contextBlock, userText, input.imageBase64 ?? null, controller.signal);
        fullText = reply.text;
        promptTokens = reply.promptTokens;
        completionTokens = reply.completionTokens;
        if (fullText) onDelta(fullText);
      }

      const rawProposal = extractJsonProposalBlock(fullText);
      const proposalPreview = rawProposal ? previewAiProposal(project, rawProposal) : null;
      const validProposalJson = proposalPreview?.ok ? rawProposal : null;
      const proposedToolCall = extractToolCallProposal(fullText);

      const assistantMsgId = `msg_${crypto.randomBytes(6).toString('hex')}`;
      const nowAsst = new Date().toISOString();
      this.studioDb.db
        .prepare(
          `INSERT INTO ai_chat_messages (id, project_id, role, content, provider_id, model, proposal_json, attachments_json, created_at)
           VALUES (?, ?, 'assistant', ?, ?, ?, ?, '[]', ?)`
        )
        .run(assistantMsgId, safeProjectId, fullText, provider.id, model, validProposalJson, nowAsst);

      const isLocal = LOCAL_KINDS.has(provider.kind);
      this.studioDb.db
        .prepare(
          `INSERT INTO ai_usage_ledger (provider_id, model, prompt_tokens, completion_tokens, estimated_usd, cost_status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(provider.id, model, promptTokens, completionTokens, 0, isLocal ? 'free_local' : 'unknown', nowAsst);

      return {
        userMessage: {
          id: userMsgId,
          projectId: safeProjectId,
          role: 'user',
          content: userText,
          providerId: provider.id,
          model,
          proposalJson: null,
          attachments,
          createdAt: nowUser,
        },
        assistantMessage: {
          id: assistantMsgId,
          projectId: safeProjectId,
          role: 'assistant',
          content: fullText,
          providerId: provider.id,
          model,
          proposalJson: validProposalJson,
          attachments: [],
          createdAt: nowAsst,
        },
        proposalPreview,
        proposedToolCall,
      };
    } catch (err) {
      const safeErr = this.secretStore.redactSecrets(err instanceof Error ? err.message : String(err));
      if (controller.signal.aborted) {
        throw new HttpError(408, `ยกเลิกหรือหมดเวลาคำขอ AI (${String(controller.signal.reason || 'aborted')})`);
      }
      if (err instanceof HttpError) throw err;
      throw new HttpError(502, `AI Provider ตอบกลับไม่สำเร็จ: ${safeErr}`);
    } finally {
      clearTimeout(timeoutHandle);
      this.activeControllers.delete(safeProjectId);
    }
  }

  private async invokeProviderAdapter(
    provider: AiProviderConfig,
    model: string,
    systemPrompt: string,
    userMessage: string,
    imageBase64: string | null,
    signal: AbortSignal
  ): Promise<{ text: string; promptTokens: number; completionTokens: number; estimatedUsd: number }> {
    const apiKey = this.secretStore.getSecret(this.secretKey(provider.id));

    if (provider.kind === 'ollama') {
      const userMsg: Record<string, unknown> = { role: 'user', content: userMessage };
      if (imageBase64 && provider.supportsVision) {
        userMsg.images = [imageBase64.replace(/^data:image\/\w+;base64,/, '')];
      }
      const res = await fetch(`${provider.endpoint}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          stream: false,
          options: {
            temperature: provider.temperature,
            num_ctx: provider.contextLimit,
            num_predict: provider.outputLimit,
          },
          messages: [
            ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
            userMsg,
          ],
        }),
        signal,
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new HttpError(res.status === 404 ? 404 : 502, `Ollama HTTP ${res.status}: ${body.slice(0, 200)}`);
      }
      const json = (await res.json()) as {
        message?: { content?: string };
        prompt_eval_count?: number;
        eval_count?: number;
      };
      return {
        text: json.message?.content ?? '',
        promptTokens: json.prompt_eval_count ?? 0,
        completionTokens: json.eval_count ?? 0,
        estimatedUsd: 0,
      };
    }

    if (provider.kind === 'gemini') {
      if (!apiKey) throw new HttpError(400, 'ไม่มี Gemini API Key');
      const parts: Array<Record<string, unknown>> = [{ text: systemPrompt ? `${systemPrompt}\n\n${userMessage}` : userMessage }];
      if (imageBase64 && provider.supportsVision) {
        const cleanB64 = imageBase64.replace(/^data:image\/\w+;base64,/, '');
        parts.push({ inline_data: { mime_type: 'image/png', data: cleanB64 } });
      }
      const res = await fetch(`${provider.endpoint}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: { temperature: provider.temperature, maxOutputTokens: provider.outputLimit },
        }),
        signal,
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new HttpError(res.status === 401 || res.status === 403 ? 401 : res.status === 429 ? 429 : 502, `Gemini HTTP ${res.status}: ${body.slice(0, 200)}`);
      }
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
      };
      const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
      return {
        text,
        promptTokens: json.usageMetadata?.promptTokenCount ?? 0,
        completionTokens: json.usageMetadata?.candidatesTokenCount ?? 0,
        estimatedUsd: 0,
      };
    }

    if (provider.kind === 'anthropic') {
      if (!apiKey) throw new HttpError(400, 'ไม่มี Anthropic API Key');
      const res = await fetch(`${provider.endpoint}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: provider.outputLimit,
          temperature: provider.temperature,
          system: systemPrompt || undefined,
          messages: [{ role: 'user', content: userMessage }],
        }),
        signal,
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new HttpError(res.status === 401 ? 401 : res.status === 429 ? 429 : 502, `Anthropic HTTP ${res.status}: ${body.slice(0, 200)}`);
      }
      const json = (await res.json()) as {
        content?: Array<{ text?: string }>;
        usage?: { input_tokens?: number; output_tokens?: number };
      };
      return {
        text: json.content?.map((c) => c.text ?? '').join('') ?? '',
        promptTokens: json.usage?.input_tokens ?? 0,
        completionTokens: json.usage?.output_tokens ?? 0,
        estimatedUsd: 0,
      };
    }

    // lmstudio, openai, openai_compatible, custom
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const res = await fetch(`${provider.endpoint}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        temperature: provider.temperature,
        max_tokens: provider.outputLimit,
        messages: [
          ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
          { role: 'user', content: userMessage },
        ],
      }),
      signal,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new HttpError(res.status === 401 ? 401 : res.status === 429 ? 429 : 502, `Provider HTTP ${res.status}: ${body.slice(0, 200)}`);
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    return {
      text: json.choices?.[0]?.message?.content ?? '',
      promptTokens: json.usage?.prompt_tokens ?? 0,
      completionTokens: json.usage?.completion_tokens ?? 0,
      estimatedUsd: 0,
    };
  }
}
