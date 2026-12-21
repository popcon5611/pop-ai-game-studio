import { z } from 'zod';

export const PermissionScopeSchema = z.enum([
  'read',
  'edit',
  'asset_import',
  'playtest',
  'screenshot',
  'backup',
  'restore',
  'build',
  'admin',
]);
export type PermissionScope = z.infer<typeof PermissionScopeSchema>;

export const ALL_PERMISSION_SCOPES: PermissionScope[] = [
  'read',
  'edit',
  'asset_import',
  'playtest',
  'screenshot',
  'backup',
  'restore',
  'build',
  'admin',
];

export const DEFAULT_AGENT_SCOPES: PermissionScope[] = [
  'read',
  'edit',
  'asset_import',
  'playtest',
  'screenshot',
  'backup',
  'build',
];

export const AgentStatusSchema = z.enum([
  'connected',
  'idle',
  'working',
  'waiting',
  'disconnected',
  'error',
  'not_configured',
  'not_tested',
]);
export type AgentStatus = z.infer<typeof AgentStatusSchema>;

export const AgentKindSchema = z.enum([
  'chatgpt',
  'codex',
  'neon',
  'hydrogen',
  'claude',
  'local_ai',
  'custom',
]);
export type AgentKind = z.infer<typeof AgentKindSchema>;

export interface GatewayAgentRecord {
  id: string;
  name: string;
  kind: AgentKind;
  scopes: PermissionScope[];
  allowedProjects: string[]; // ['*'] or specific proj_* IDs
  enabled: boolean;
  status: AgentStatus;
  hasActiveToken: boolean;
  lastSeenAt: string | null;
  lastError: string | null;
  activeLockCount: number;
  activeTaskCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface GatewayTokenMeta {
  id: string;
  agentId: string;
  label: string;
  tokenPrefix: string;
  scopes: PermissionScope[];
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface GatewayAuditLogEntry {
  id: number;
  agentId: string;
  transport: 'mcp_stdio' | 'mcp_http' | 'local_api' | 'cli' | 'ui';
  action: string;
  toolName: string | null;
  projectId: string | null;
  status: 'ok' | 'denied' | 'conflict' | 'error';
  detailRedacted: string;
  durationMs: number;
  createdAt: string;
}

export interface ProjectLockRecord {
  lockKey: string;
  projectId: string;
  sceneId: string | null;
  entityId: string | null;
  ownerAgentId: string;
  reason: string;
  acquiredAt: string;
  expiresAt: string;
}

export interface ConcurrencyConflictError {
  code: 'LOCK_CONFLICT' | 'REVISION_CONFLICT';
  projectId: string;
  ownerAgentId?: string;
  currentRevision?: number;
  expectedRevision?: number;
  messageTh: string;
}

export const TaskPrioritySchema = z.enum(['low', 'normal', 'high', 'critical']);
export type TaskPriority = z.infer<typeof TaskPrioritySchema>;

export const TaskStatusSchema = z.enum([
  'pending',
  'in_progress',
  'blocked',
  'completed',
  'failed',
  'cancelled',
]);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export interface AgentTaskRecord {
  id: string;
  projectId: string;
  title: string;
  description: string;
  priority: TaskPriority;
  dependencies: string[];
  status: TaskStatus;
  assignedAgentId: string | null;
  result: Record<string, unknown> | null;
  checkpointId: string | null;
  handoffNote: string;
  retryCount: number;
  createdAt: string;
  updatedAt: string;
}

export const AiProviderKindSchema = z.enum([
  'ollama',
  'lmstudio',
  'openai',
  'gemini',
  'anthropic',
  'openai_compatible',
  'custom',
]);
export type AiProviderKind = z.infer<typeof AiProviderKindSchema>;

export interface AiProviderConfig {
  id: string;
  kind: AiProviderKind;
  name: string;
  endpoint: string;
  model: string;
  enabled: boolean;
  hasApiKey: boolean;
  contextLimit: number;
  outputLimit: number;
  temperature: number;
  timeoutMs: number;
  streaming: boolean;
  supportsTools: boolean;
  supportsVision: boolean;
  updatedAt: string;
}

export interface AiBudgetPolicy {
  freeLocalOnly: boolean;
  allowCloudApi: boolean;
  maxDailyRequests: number;
  maxDailyTokens: number;
  maxBudgetUsd: number;
}

export const DEFAULT_AI_BUDGET_POLICY: AiBudgetPolicy = {
  freeLocalOnly: true,
  allowCloudApi: false,
  maxDailyRequests: 200,
  maxDailyTokens: 200000,
  maxBudgetUsd: 0,
};

export interface AiUsageSummary {
  todayRequests: number;
  todayTokens: number;
  todayEstimatedUsd: number;
  totalRequests: number;
  totalTokens: number;
  policy: AiBudgetPolicy;
}

export interface AiChatMessage {
  id: string;
  projectId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  providerId: string;
  model: string;
  proposalJson: string | null;
  attachments: Array<{ kind: 'image' | 'entity' | 'scene'; label: string; summary?: string }>;
  createdAt: string;
}

export interface McpToolDefinition {
  name: string;
  category: string;
  description: string;
  requiredScope: PermissionScope;
  mutating: boolean;
  inputSchema: Record<string, unknown>;
}

export interface McpToolCallResult {
  ok: boolean;
  toolName: string;
  data?: unknown;
  images?: Array<{ mimeType: string; dataBase64: string; path?: string; caption?: string }>;
  error?: string;
  errorCode?: string;
  durationMs: number;
}
