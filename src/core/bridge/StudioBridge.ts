import type { AssetReference, CreateProjectOptions, GameProject } from '../../shared/schema/projectSchema.js';
import type {
  ColorClassificationRule,
  ImageStyleHint,
  ImageWorldAnalysisResult,
  ImageWorldMode,
  SemanticCellClass,
} from '../../shared/world/imageToWorldEngine.js';
import type {
  AgentKind,
  AgentTaskRecord,
  AiBudgetPolicy,
  AiChatMessage,
  AiProviderConfig,
  AiUsageSummary,
  GatewayAgentRecord,
  GatewayAuditLogEntry,
  GatewayTokenMeta,
  PermissionScope,
  ProjectLockRecord,
  TaskPriority,
  TaskStatus,
} from '../../shared/ai/gatewayContracts.js';
import type {
  BackupRecord,
  BackupVerifyResult,
  DiagnosticCheck,
  ProjectSummary,
  RestoreBackupResult,
  StudioLogEntry,
  StudioSettings,
  SystemHealthReport,
} from '../../shared/types/api.js';

const STUDIO_HEADERS = {
  'Content-Type': 'application/json',
  'X-Studio-Client': 'pop-ai-game-studio',
};

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...STUDIO_HEADERS,
      ...(init?.headers ?? {}),
    },
  });

  const payload = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(payload.error || `HTTP ${res.status}`);
  }
  return payload;
}

export const StudioBridge = {
  getHealth(): Promise<SystemHealthReport> {
    return requestJson<SystemHealthReport>('/api/v1/system/health');
  },

  async runSelfCheck(): Promise<DiagnosticCheck[]> {
    const res = await requestJson<{ checks: DiagnosticCheck[] }>('/api/v1/system/self-check', {
      method: 'POST',
      body: '{}',
    });
    return res.checks;
  },

  shutdown(): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>('/api/v1/system/shutdown', {
      method: 'POST',
      body: '{}',
    });
  },

  getSettings(): Promise<StudioSettings> {
    return requestJson<StudioSettings>('/api/v1/settings');
  },

  updateSettings(patch: Partial<StudioSettings>): Promise<StudioSettings> {
    return requestJson<StudioSettings>('/api/v1/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  },

  async listLogs(): Promise<StudioLogEntry[]> {
    const res = await requestJson<{ logs: StudioLogEntry[] }>('/api/v1/logs');
    return res.logs;
  },

  reportLog(level: 'info' | 'warn' | 'error', category: string, message: string, details?: unknown): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>('/api/v1/logs', {
      method: 'POST',
      body: JSON.stringify({ level, category, message, details }),
    });
  },

  async listProjects(): Promise<ProjectSummary[]> {
    const res = await requestJson<{ projects: ProjectSummary[] }>('/api/v1/projects');
    return res.projects;
  },

  async createProject(options: CreateProjectOptions): Promise<GameProject> {
    const res = await requestJson<{ project: GameProject }>('/api/v1/projects', {
      method: 'POST',
      body: JSON.stringify(options),
    });
    return res.project;
  },

  async openProject(projectId: string): Promise<GameProject> {
    const res = await requestJson<{ project: GameProject }>(`/api/v1/projects/${encodeURIComponent(projectId)}`);
    return res.project;
  },

  async saveProject(project: GameProject): Promise<GameProject> {
    const res = await requestJson<{ project: GameProject }>(`/api/v1/projects/${encodeURIComponent(project.id)}`, {
      method: 'PUT',
      body: JSON.stringify(project),
    });
    return res.project;
  },

  async deleteProject(projectId: string): Promise<void> {
    await requestJson<{ ok: boolean }>(`/api/v1/projects/${encodeURIComponent(projectId)}`, {
      method: 'DELETE',
    });
  },

  async listBackups(projectId: string): Promise<BackupRecord[]> {
    const res = await requestJson<{ backups: BackupRecord[] }>(`/api/v1/projects/${encodeURIComponent(projectId)}/backups`);
    return res.backups;
  },

  async createBackup(projectId: string, label: string): Promise<BackupRecord> {
    const res = await requestJson<{ backup: BackupRecord }>(`/api/v1/projects/${encodeURIComponent(projectId)}/backups`, {
      method: 'POST',
      body: JSON.stringify({ label, kind: 'manual' }),
    });
    return res.backup;
  },

  async verifyBackup(projectId: string, backupId: string): Promise<BackupVerifyResult> {
    const res = await requestJson<{ verification: BackupVerifyResult }>(
      `/api/v1/projects/${encodeURIComponent(projectId)}/backups/${encodeURIComponent(backupId)}/verify`,
      { method: 'POST', body: '{}' }
    );
    return res.verification;
  },

  async restoreBackup(projectId: string, backupId: string): Promise<RestoreBackupResult> {
    const res = await requestJson<{ restore: RestoreBackupResult }>(
      `/api/v1/projects/${encodeURIComponent(projectId)}/backups/${encodeURIComponent(backupId)}/restore`,
      { method: 'POST', body: '{}' }
    );
    return res.restore;
  },

  async importProjectAsset(
    projectId: string,
    payload: {
      name: string;
      fileName: string;
      dataBase64: string;
      category?: AssetReference['category'];
      isSpriteSheet?: boolean;
      frameWidth?: number;
      frameHeight?: number;
      frameCount?: number;
      triangleCount?: number;
      vertexCount?: number;
      source?: string;
      license?: string;
      tags?: string[];
    }
  ): Promise<{ asset: AssetReference; project: GameProject }> {
    return requestJson<{ asset: AssetReference; project: GameProject }>(
      `/api/v1/projects/${encodeURIComponent(projectId)}/assets`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  async reuseAsset(
    targetProjectId: string,
    sourceProjectId: string,
    sourceAssetId: string
  ): Promise<{ asset: AssetReference; project: GameProject }> {
    return requestJson<{ asset: AssetReference; project: GameProject }>(
      `/api/v1/projects/${encodeURIComponent(targetProjectId)}/assets/reuse`,
      { method: 'POST', body: JSON.stringify({ sourceProjectId, sourceAssetId }) }
    );
  },

  async deleteProjectAsset(projectId: string, assetId: string): Promise<GameProject> {
    const res = await requestJson<{ project: GameProject }>(
      `/api/v1/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(assetId)}`,
      { method: 'DELETE' }
    );
    return res.project;
  },

  async exportWeb2D(projectId: string): Promise<{
    exportId: string;
    projectId: string;
    exportDir: string;
    entryFile: string;
    fileCount: number;
    totalBytes: number;
    createdAt: string;
  }> {
    const res = await requestJson<{
      exportResult: {
        exportId: string;
        projectId: string;
        exportDir: string;
        entryFile: string;
        fileCount: number;
        totalBytes: number;
        createdAt: string;
      };
    }>(`/api/v1/projects/${encodeURIComponent(projectId)}/export/web`, { method: 'POST', body: '{}' });
    return res.exportResult;
  },

  async listExports(projectId: string): Promise<Array<{ exportId: string; exportDir: string; createdAt: string }>> {
    const res = await requestJson<{
      exports: Array<{ exportId: string; exportDir: string; createdAt: string }>;
    }>(`/api/v1/projects/${encodeURIComponent(projectId)}/exports`);
    return res.exports;
  },

  async importZipDesignPack(
    projectId: string,
    payload: { fileName: string; dataBase64: string; mode: 'preview' | 'import' }
  ): Promise<{
    mode: 'preview' | 'import';
    totalEntries: number;
    acceptedCount: number;
    blockedCount: number;
    entries: Array<{ entryPath: string; category: string; uncompressedSize: number; accepted: boolean; reasonTh: string }>;
    savedArchivePath?: string;
    extractedDir?: string;
    noteTh: string;
  }> {
    return requestJson(`/api/v1/projects/${encodeURIComponent(projectId)}/import-zip`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async mpCreateRoom(displayName: string) {
    return requestJson<{
      snapshot: {
        roomId: string;
        roomCode: string;
        expiresAt: string;
        players: Array<{ playerId: string; displayName: string; x: number; y: number; score: number; color: string }>;
        coins: Array<{ coinId: string; x: number; y: number; collectedBy: string | null }>;
      };
      playerId: string;
      token: string;
    }>('/api/v1/multiplayer/rooms', {
      method: 'POST',
      body: JSON.stringify({ displayName }),
    });
  },

  async mpJoinRoom(roomCode: string, displayName: string) {
    return requestJson<{
      snapshot: {
        roomId: string;
        roomCode: string;
        expiresAt: string;
        players: Array<{ playerId: string; displayName: string; x: number; y: number; score: number; color: string }>;
        coins: Array<{ coinId: string; x: number; y: number; collectedBy: string | null }>;
      };
      playerId: string;
      token: string;
    }>('/api/v1/multiplayer/rooms/join', {
      method: 'POST',
      body: JSON.stringify({ roomCode, displayName }),
    });
  },

  async mpSubmitInput(roomId: string, token: string, input: { dx?: number; dy?: number; collectCoinId?: string }) {
    const res = await requestJson<{
      snapshot: {
        roomId: string;
        roomCode: string;
        expiresAt: string;
        players: Array<{ playerId: string; displayName: string; x: number; y: number; score: number; color: string }>;
        coins: Array<{ coinId: string; x: number; y: number; collectedBy: string | null }>;
      };
    }>(`/api/v1/multiplayer/rooms/${encodeURIComponent(roomId)}/input`, {
      method: 'POST',
      body: JSON.stringify({ token, ...input }),
    });
    return res.snapshot;
  },

  async mpGetState(roomId: string, token: string) {
    const res = await requestJson<{
      snapshot: {
        roomId: string;
        roomCode: string;
        expiresAt: string;
        players: Array<{ playerId: string; displayName: string; x: number; y: number; score: number; color: string }>;
        coins: Array<{ coinId: string; x: number; y: number; collectedBy: string | null }>;
      };
    }>(`/api/v1/multiplayer/rooms/${encodeURIComponent(roomId)}/state`, {
      headers: { 'X-Multiplayer-Token': token },
    });
    return res.snapshot;
  },

  async mpCloseRoom(roomId: string, token: string) {
    return requestJson<{ ok: boolean }>(`/api/v1/multiplayer/rooms/${encodeURIComponent(roomId)}`, {
      method: 'DELETE',
      body: JSON.stringify({ token }),
    });
  },

  async getExportToolchains() {
    const res = await requestJson<{
      toolchains: Array<{
        platform: string;
        titleTh: string;
        status: 'ready' | 'blocked' | 'pwa_only' | 'optional_contract';
        detectedTools: string[];
        missingTools: string[];
        noteTh: string;
      }>;
    }>('/api/v1/export/toolchains');
    return res.toolchains;
  },

  // ---- V1.1 AI Providers, Chat & Budget ----
  async getAiProviders(): Promise<AiProviderConfig[]> {
    const res = await requestJson<{ providers: AiProviderConfig[] }>('/api/v1/ai/providers');
    return res.providers;
  },

  async updateAiProvider(providerId: string, patch: Partial<AiProviderConfig>): Promise<AiProviderConfig> {
    const res = await requestJson<{ provider: AiProviderConfig }>(`/api/v1/ai/providers/${encodeURIComponent(providerId)}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    return res.provider;
  },

  async setAiProviderSecret(providerId: string, apiKey: string): Promise<void> {
    await requestJson(`/api/v1/ai/providers/${encodeURIComponent(providerId)}/secret`, {
      method: 'PUT',
      body: JSON.stringify({ apiKey }),
    });
  },

  async deleteAiProviderSecret(providerId: string): Promise<void> {
    await requestJson(`/api/v1/ai/providers/${encodeURIComponent(providerId)}/secret`, {
      method: 'DELETE',
    });
  },

  async testAiProvider(providerId: string): Promise<{
    ok: boolean;
    status: 'connected' | 'offline' | 'not_configured' | 'auth_error' | 'error';
    models: string[];
    latencyMs: number;
    messageTh: string;
  }> {
    return requestJson(`/api/v1/ai/providers/${encodeURIComponent(providerId)}/test`, {
      method: 'POST',
      body: '{}',
    });
  },

  async listAiProviderModels(providerId: string): Promise<string[]> {
    const res = await requestJson<{ models: string[] }>(`/api/v1/ai/providers/${encodeURIComponent(providerId)}/models`);
    return res.models;
  },

  async getAiBudget(): Promise<AiBudgetPolicy> {
    const res = await requestJson<{ policy: AiBudgetPolicy }>('/api/v1/ai/budget');
    return res.policy;
  },

  async updateAiBudget(patch: Partial<AiBudgetPolicy>): Promise<AiBudgetPolicy> {
    const res = await requestJson<{ policy: AiBudgetPolicy }>('/api/v1/ai/budget', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    return res.policy;
  },

  async getAiUsage(): Promise<AiUsageSummary> {
    const res = await requestJson<{ usage: AiUsageSummary }>('/api/v1/ai/usage');
    return res.usage;
  },

  async getAiChatHistory(projectId: string): Promise<AiChatMessage[]> {
    const res = await requestJson<{ messages: AiChatMessage[] }>(`/api/v1/ai/chat?projectId=${encodeURIComponent(projectId)}`);
    return res.messages;
  },

  async sendAiChat(payload: {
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
    proposalPreview: { ok: boolean; diffLinesTh: string[]; errorTh?: string; proposal?: unknown } | null;
  }> {
    return requestJson('/api/v1/ai/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async cancelAiChat(projectId: string): Promise<{ cancelled: boolean }> {
    return requestJson('/api/v1/ai/chat/cancel', {
      method: 'POST',
      body: JSON.stringify({ projectId }),
    });
  },

  async streamAiChat(
    payload: {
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
    proposalPreview: { ok: boolean; diffLinesTh: string[]; errorTh?: string; proposal?: unknown } | null;
    proposedToolCall: { toolName: string; args: Record<string, unknown>; reasonTh: string } | null;
  }> {
    const res = await fetch('/api/v1/ai/chat/stream', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Studio-Client': 'pop-ai-game-studio',
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok || !res.body) {
      throw new Error(`Streaming failed: HTTP ${res.status}`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalPayload: {
      userMessage: AiChatMessage;
      assistantMessage: AiChatMessage;
      proposalPreview: { ok: boolean; diffLinesTh: string[]; errorTh?: string; proposal?: unknown } | null;
      proposedToolCall: { toolName: string; args: Record<string, unknown>; reasonTh: string } | null;
    } | null = null;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() ?? '';
      for (const blk of blocks) {
        const eventMatch = blk.match(/^event:\s*(\w+)/m);
        const dataMatch = blk.match(/^data:\s*(.+)$/m);
        if (!eventMatch || !dataMatch) continue;
        const ev = eventMatch[1];
        const parsed = JSON.parse(dataMatch[1]) as Record<string, unknown>;
        if (ev === 'delta' && typeof parsed.delta === 'string') {
          onDelta(parsed.delta);
        } else if (ev === 'done') {
          finalPayload = parsed as typeof finalPayload;
        } else if (ev === 'error') {
          throw new Error(typeof parsed.error === 'string' ? parsed.error : 'AI streaming error');
        }
      }
    }
    if (!finalPayload) {
      throw new Error('ไม่ได้รับผลลัพธ์สุดท้ายจาก AI stream');
    }
    return finalPayload;
  },

  async executeApprovedAiTool(
    projectId: string,
    toolName: string,
    args: Record<string, unknown>
  ): Promise<{ ok: boolean; toolName: string; data?: unknown; error?: string }> {
    return requestJson('/api/v1/ai/chat/execute-tool', {
      method: 'POST',
      body: JSON.stringify({ projectId, toolName, args }),
    });
  },

  // ---- V1.1 MCP Gateway, Agents, Locks & Tasks ----
  async getGatewayMcpStatus(): Promise<{
    studioVersion: string;
    loopbackOnly: boolean;
    httpMcpUrl: string;
    localApiUrl: string;
    stdioCommand: string;
    toolCount: number;
    activeLocks: number;
  }> {
    return requestJson('/api/v1/gateway/mcp-status');
  },

  async listGatewayAgents(): Promise<{ agents: GatewayAgentRecord[]; tokens: GatewayTokenMeta[] }> {
    return requestJson('/api/v1/gateway/agents');
  },

  async upsertGatewayAgent(payload: {
    id?: string;
    name: string;
    kind: AgentKind;
    scopes?: PermissionScope[];
    allowedProjects?: string[];
    enabled?: boolean;
  }): Promise<GatewayAgentRecord> {
    const res = await requestJson<{ agent: GatewayAgentRecord }>('/api/v1/gateway/agents', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.agent;
  },

  async createAgentToken(agentId: string, label?: string, scopes?: PermissionScope[]): Promise<{ token: string; meta: GatewayTokenMeta }> {
    return requestJson(`/api/v1/gateway/agents/${encodeURIComponent(agentId)}/tokens`, {
      method: 'POST',
      body: JSON.stringify({ label, scopes }),
    });
  },

  async revokeAgentToken(tokenId: string): Promise<void> {
    await requestJson(`/api/v1/gateway/tokens/${encodeURIComponent(tokenId)}`, {
      method: 'DELETE',
    });
  },

  async listLocks(projectId?: string): Promise<ProjectLockRecord[]> {
    const q = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
    const res = await requestJson<{ locks: ProjectLockRecord[] }>(`/api/v1/gateway/locks${q}`);
    return res.locks;
  },

  async acquireLock(payload: { projectId: string; agentId: string; sceneId?: string; entityId?: string; reason?: string; ttlSeconds?: number }): Promise<ProjectLockRecord> {
    const res = await requestJson<{ lock: ProjectLockRecord }>('/api/v1/gateway/locks', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.lock;
  },

  async forceUnlock(lockKey: string): Promise<void> {
    await requestJson(`/api/v1/gateway/locks/${encodeURIComponent(lockKey)}`, { method: 'DELETE' });
  },

  async listTasks(projectId?: string): Promise<AgentTaskRecord[]> {
    const q = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
    const res = await requestJson<{ tasks: AgentTaskRecord[] }>(`/api/v1/gateway/tasks${q}`);
    return res.tasks;
  },

  async createTask(payload: {
    projectId: string;
    title: string;
    description?: string;
    priority?: TaskPriority;
    dependencies?: string[];
    assignedAgentId?: string | null;
  }): Promise<AgentTaskRecord> {
    const res = await requestJson<{ task: AgentTaskRecord }>('/api/v1/gateway/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.task;
  },

  async updateTask(
    taskId: string,
    patch: { status?: TaskStatus; assignedAgentId?: string | null; checkpointId?: string | null; handoffNote?: string }
  ): Promise<AgentTaskRecord> {
    const res = await requestJson<{ task: AgentTaskRecord }>(`/api/v1/gateway/tasks/${encodeURIComponent(taskId)}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    return res.task;
  },

  async handoffTask(taskId: string, payload: { toAgentId: string; checkpointId?: string; handoffNote: string }): Promise<AgentTaskRecord> {
    const res = await requestJson<{ task: AgentTaskRecord }>(`/api/v1/gateway/tasks/${encodeURIComponent(taskId)}/handoff`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.task;
  },

  async retryTask(taskId: string): Promise<AgentTaskRecord> {
    const res = await requestJson<{ task: AgentTaskRecord }>(`/api/v1/gateway/tasks/${encodeURIComponent(taskId)}/retry`, {
      method: 'POST',
      body: '{}',
    });
    return res.task;
  },

  async cancelTask(taskId: string): Promise<AgentTaskRecord> {
    const res = await requestJson<{ task: AgentTaskRecord }>(`/api/v1/gateway/tasks/${encodeURIComponent(taskId)}/cancel`, {
      method: 'POST',
      body: '{}',
    });
    return res.task;
  },

  async listGatewayAudit(limit = 60): Promise<GatewayAuditLogEntry[]> {
    const res = await requestJson<{ logs: GatewayAuditLogEntry[] }>(`/api/v1/gateway/audit?limit=${limit}`);
    return res.logs;
  },

  // ---- V1.2 Image to Playable World ----
  async getVisionModels(): Promise<{
    gpuDetected: string;
    pythonAvailable: boolean;
    defaultMode: string;
    models: Array<{
      id: string;
      name: string;
      role: string;
      license: string;
      status: string;
      computeTarget: string;
      vramEstimateGb: number;
      noteTh: string;
    }>;
  }> {
    return requestJson('/api/v1/image-to-world/models');
  },

  async analyzeImageToWorld(payload: {
    projectId: string;
    assetId?: string;
    imageBase64?: string;
    extraImageBase64s?: string[];
    styleHint?: ImageStyleHint;
    cols?: number;
    rows?: number;
    colorRules?: ColorClassificationRule[];
  }): Promise<{ analysis: ImageWorldAnalysisResult; assetUrl: string }> {
    return requestJson('/api/v1/image-to-world/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async generateImageToWorld(payload: {
    projectId: string;
    sceneId?: string;
    mode: ImageWorldMode;
    assetId?: string;
    imageBase64?: string;
    fileName?: string;
    extraImageBase64s?: string[];
    styleHint?: ImageStyleHint;
    colorRules?: ColorClassificationRule[];
    manualEdits?: Array<{ col: number; row: number; walkable?: boolean; cls?: SemanticCellClass; depthDelta?: number }>;
  }): Promise<{
    project: GameProject;
    scene: GameProject['scenes'][number];
    analysis: ImageWorldAnalysisResult;
    assetId: string | null;
    sourceImageUrl: string;
    revision: number;
  }> {
    return requestJson('/api/v1/image-to-world/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async expandImageWorld(payload: {
    projectId: string;
    sceneId?: string;
    directions: Array<'north' | 'south' | 'east' | 'west'>;
    marginPx?: number;
  }): Promise<{ scene: GameProject['scenes'][number]; extrapolatedCount: number; revision: number; project: GameProject }> {
    return requestJson('/api/v1/image-to-world/expand', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async linkWorldMaps(payload: {
    projectId: string;
    sourceSceneId: string;
    targetSceneId: string;
    labelTh?: string;
  }): Promise<{ project: GameProject; revision: number }> {
    return requestJson('/api/v1/image-to-world/link', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // ---- Smart 2D Image-to-Game ----
  async getSmart2DCapabilities(): Promise<{
    ok: boolean;
    gpu: string;
    cuda: boolean;
    activeSegmentEngine: string;
    activeInpaintEngine: string;
    tools: Array<{ id: string; name: string; status: string; noteTh: string }>;
  }> {
    return requestJson('/api/v1/smart2d/capabilities');
  },

  async analyzeSmart2D(payload: {
    imageBase64: string;
    perspectiveOverride?: 'side_view' | 'top_down' | 'isometric' | null;
  }): Promise<{
    ok: boolean;
    width: number;
    height: number;
    perspective: 'side_view' | 'top_down' | 'isometric';
    perspectiveDetection: {
      detectedPerspective: 'side_view' | 'top_down' | 'isometric';
      confidence: number;
      reasonTh: string;
    };
    walkablePolygons: Array<Array<[number, number]>>;
    walkableRegions?: Array<{
      id: string;
      label: string;
      type: 'road' | 'bridge' | 'ground';
      polygon: Array<[number, number]>;
    }>;
    objects: Array<{
      id: string;
      label: string;
      type: 'tree' | 'house' | 'lamp_post' | 'wall' | 'water' | 'bridge' | 'cliff' | 'road' | 'ground' | 'walkable' | 'prop';
      bbox: { x: number; y: number; w: number; h: number };
      polygon: Array<[number, number]>;
      colliderPolygon?: Array<[number, number]> | null;
      occlusionPolygon?: Array<[number, number]> | null;
      colliderRect: { x: number; y: number; w: number; h: number } | null;
      occlusionRect: { x: number; y: number; w: number; h: number } | null;
      anchorYRatio: number;
      walkable: boolean;
      confidence?: number;
    }>;
    spawnPoint: { x: number; y: number };
    engineUsed: string;
    processingMs: number;
  }> {
    return requestJson('/api/v1/smart2d/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async segmentSmart2DClick(payload: {
    imageBase64: string;
    clickX: number;
    clickY: number;
    objectTypeHint?: string;
  }): Promise<{
    ok: boolean;
    engineUsed: string;
    inpaintEngineUsed: string;
    maskAreaPx: number;
    processingMs: number;
    object: {
      id: string;
      label: string;
      type: 'tree' | 'house' | 'lamp_post' | 'wall' | 'water' | 'road' | 'ground' | 'walkable' | 'prop';
      bbox: { x: number; y: number; w: number; h: number };
      polygon: Array<[number, number]>;
      colliderRect: { x: number; y: number; w: number; h: number } | null;
      occlusionRect: { x: number; y: number; w: number; h: number } | null;
      anchorYRatio: number;
      walkable: boolean;
      colliderRelX: number;
      colliderRelY: number;
      colliderRelW: number;
      colliderRelH: number;
      provenance: string;
    };
    spritePngBase64: string;
    inpaintedBgBase64: string;
  }> {
    return requestJson('/api/v1/smart2d/segment-click', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async buildSmart2DScene(payload: {
    projectId: string;
    confirmed: boolean;
    perspective: 'side_view' | 'top_down' | 'isometric';
    width: number;
    height: number;
    originalImageBase64: string;
    currentBgBase64: string;
    objects: Array<{
      id: string;
      label: string;
      type: string;
      bbox: { x: number; y: number; w: number; h: number };
      polygon: Array<[number, number]>;
      colliderPolygon?: Array<[number, number]> | null;
      occlusionPolygon?: Array<[number, number]> | null;
      colliderRect: { x: number; y: number; w: number; h: number } | null;
      occlusionRect: { x: number; y: number; w: number; h: number } | null;
      anchorYRatio: number;
      walkable: boolean;
    }>;
    extractedLayers: Array<{
      id: string;
      label: string;
      type: string;
      spritePngBase64: string;
      x: number;
      y: number;
      width: number;
      height: number;
      rotation: number;
      scaleX: number;
      scaleY: number;
      anchorYRatio: number;
      colliderRelX: number;
      colliderRelY: number;
      colliderRelW: number;
      colliderRelH: number;
      visible?: boolean;
      walkable?: boolean;
    }>;
    spawnPoint: { x: number; y: number };
  }): Promise<{
    project: GameProject;
    scene: GameProject['scenes'][number];
    importedAssets: string[];
    originalAssetUrl: string;
    inpaintedBgUrl: string;
  }> {
    return requestJson('/api/v1/smart2d/build-scene', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
