import type http from 'node:http';
import {
  AiBudgetPolicy,
  AiProviderConfig,
  AgentKind,
  PermissionScope,
  TaskPriority,
  TaskStatus,
} from '../../src/shared/ai/gatewayContracts.js';
import type { McpProtocolHandler, JsonRpcRequest } from '../mcp/mcpProtocol.js';
import { HttpError, readJsonBody } from '../security/pathGuard.js';
import { SAFE_AI_TOOL_ALLOWLIST, type AiProviderService } from '../services/aiProviderService.js';
import type { ConcurrencyLockService } from '../services/concurrencyLockService.js';
import type { GatewayAuthService } from '../services/gatewayAuthService.js';
import type { StudioToolRegistry } from '../services/studioToolRegistry.js';
import type { ImageToWorldService } from '../services/imageToWorldService.js';
import type { UniversalImageService, UniversalImageUploadInput } from '../services/universalImageService.js';
import type { OneClickPipelineService, StartOneClickInput } from '../services/oneClickPipelineService.js';
import type { ProjectService } from '../services/projectService.js';
import type { AutoRefinementService } from '../services/autoRefinementService.js';
import type { NaturalEditService } from '../services/naturalEditService.js';
import type {
  Smart2DExtractedLayer,
  Smart2DObjectRegion,
  Smart2DPerspective,
  Smart2DService,
} from '../services/smart2dService.js';
import type {
  World3DBuildInput,
  World3DReconstructService,
} from '../services/world3dReconstructService.js';
import type {
  Character3DService,
  CharacterGenerateInput,
  CharacterImageInput,
} from '../services/character3dService.js';
import { probeHardwareProfile } from '../services/hardwareProbeService.js';
import { probeAllAssetAdapters } from '../services/assetAdapterService.js';
import { decodeImageBufferToRgba } from '../services/imageDecoderService.js';
import { analyzeImageToUiScreen } from '../../src/shared/ui/imageToUiAnalyzer.js';
import { runVisualQualityAudit } from '../../src/shared/audit/visualQualityAudit.js';
import { getStudioVersion } from '../services/appVersion.js';
import type {
  ColorClassificationRule,
  ImageStyleHint,
  ImageWorldMode,
  SemanticCellClass,
} from '../../src/shared/world/imageToWorldEngine.js';

export interface GatewayRouterDeps {
  port: number;
  host: string;
  authService: GatewayAuthService;
  lockService: ConcurrencyLockService;
  toolRegistry: StudioToolRegistry;
  mcpProtocol: McpProtocolHandler;
  aiService: AiProviderService;
  imageToWorldService: ImageToWorldService;
  universalImageService?: UniversalImageService;
  oneClickPipelineService?: OneClickPipelineService;
  autoRefinementService?: AutoRefinementService;
  naturalEditService?: NaturalEditService;
  projectService?: ProjectService;
  smart2dService?: Smart2DService;
  world3dReconstructService?: World3DReconstructService;
  character3dService?: Character3DService;
}

function sendJson(res: http.ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function extractBearer(req: http.IncomingMessage): string | undefined {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return undefined;
  const m = header.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : undefined;
}

function assertUiClientHeader(req: http.IncomingMessage): void {
  if (req.headers['x-studio-client'] !== 'pop-ai-game-studio') {
    throw new HttpError(403, 'ไม่ได้รับอนุญาต: ขาด X-Studio-Client header');
  }
}

export async function handleGatewayRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  pathname: string,
  method: string,
  reqUrl: URL,
  deps: GatewayRouterDeps
): Promise<boolean> {
  // Always validate loopback Origin on any MCP or gateway request
  if (pathname === '/mcp' || pathname.startsWith('/api/v1/gateway/') || pathname.startsWith('/api/v1/ai/')) {
    deps.authService.validateLoopbackOrigin(req);
  }

  // ---- Streamable HTTP MCP Endpoint (/mcp) ----
  if (pathname === '/mcp') {
    const auth = deps.authService.authenticateBearerToken(extractBearer(req));
    if (method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        server: 'pop-ai-game-studio-mcp',
        version: getStudioVersion(),
        transport: 'streamable-http',
        endpoint: `http://${deps.host}:${deps.port}/mcp`,
        agentId: auth.agentId,
        toolCount: deps.toolRegistry.listDefinitions().length,
      });
      return true;
    }
    if (method === 'DELETE') {
      sendJson(res, 200, { ok: true, message: 'MCP session closed' });
      return true;
    }
    if (method === 'POST') {
      const rpc = await readJsonBody<JsonRpcRequest>(req, 4 * 1024 * 1024);
      const reply = await deps.mcpProtocol.handleMessage(rpc, { auth, transport: 'mcp_http' });
      if (!reply) {
        res.writeHead(202, { 'X-Content-Type-Options': 'nosniff' });
        res.end();
        return true;
      }
      sendJson(res, 200, reply);
      return true;
    }
    throw new HttpError(405, `Method ${method} not allowed on /mcp`);
  }

  // ---- External Agent Local API (/api/v1/gateway/tools...) ----
  if (pathname === '/api/v1/gateway/tools' && method === 'GET') {
    const bearer = extractBearer(req);
    if (bearer) deps.authService.authenticateBearerToken(bearer);
    sendJson(res, 200, { tools: deps.toolRegistry.listDefinitions() });
    return true;
  }

  const toolCallMatch = pathname.match(/^\/api\/v1\/gateway\/tools\/([^/]+)\/call$/);
  if (toolCallMatch && method === 'POST') {
    const toolName = decodeURIComponent(toolCallMatch[1]);
    const auth = deps.authService.authenticateBearerToken(extractBearer(req));
    const body = await readJsonBody<{ args?: Record<string, unknown> }>(req, 8 * 1024 * 1024);
    const args = body.args && typeof body.args === 'object' ? body.args : (body as Record<string, unknown>);
    const result = await deps.toolRegistry.invoke(toolName, args, { auth, transport: 'local_api' });
    sendJson(res, result.ok ? 200 : result.errorCode === 'CONFLICT' ? 409 : result.errorCode === 'FORBIDDEN' ? 403 : 400, result);
    return true;
  }

  if (pathname === '/api/v1/gateway/batch' && method === 'POST') {
    const auth = deps.authService.authenticateBearerToken(extractBearer(req));
    const body = await readJsonBody<Record<string, unknown>>(req, 4 * 1024 * 1024);
    const result = await deps.toolRegistry.invoke('batch_execute', body, { auth, transport: 'local_api' });
    sendJson(res, result.ok ? 200 : result.errorCode === 'CONFLICT' ? 409 : result.errorCode === 'FORBIDDEN' ? 403 : 400, result);
    return true;
  }

  // ---- Gateway Management Routes (UI or Admin Token) ----
  if (pathname === '/api/v1/gateway/mcp-status' && method === 'GET') {
    sendJson(res, 200, {
      studioVersion: getStudioVersion(),
      loopbackOnly: true,
      httpMcpUrl: `http://${deps.host}:${deps.port}/mcp`,
      localApiUrl: `http://${deps.host}:${deps.port}/api/v1/gateway`,
      stdioCommand: 'node dist-server/server/mcp/mcpStdioEntry.js',
      toolCount: deps.toolRegistry.listDefinitions().length,
      activeLocks: deps.lockService.listLocks().length,
    });
    return true;
  }

  if (pathname === '/api/v1/gateway/agents') {
    if (method === 'GET') {
      sendJson(res, 200, { agents: deps.authService.listAgents(), tokens: deps.authService.listTokens() });
      return true;
    }
    if (method === 'POST' || method === 'PUT') {
      assertUiClientHeader(req);
      const body = await readJsonBody<{
        id?: string;
        name: string;
        kind: AgentKind;
        scopes?: PermissionScope[];
        allowedProjects?: string[];
        enabled?: boolean;
      }>(req);
      const agent = deps.authService.upsertAgent(body);
      sendJson(res, 200, { agent });
      return true;
    }
  }

  const agentTokenMatch = pathname.match(/^\/api\/v1\/gateway\/agents\/([^/]+)\/tokens$/);
  if (agentTokenMatch && method === 'POST') {
    assertUiClientHeader(req);
    const agentId = decodeURIComponent(agentTokenMatch[1]);
    const body = await readJsonBody<{ label?: string; scopes?: PermissionScope[] }>(req);
    const created = deps.authService.createToken(agentId, body.label ?? 'default', body.scopes);
    sendJson(res, 201, created);
    return true;
  }

  const revokeTokenMatch = pathname.match(/^\/api\/v1\/gateway\/tokens\/([^/]+)$/);
  if (revokeTokenMatch && method === 'DELETE') {
    assertUiClientHeader(req);
    const tokenId = decodeURIComponent(revokeTokenMatch[1]);
    deps.authService.revokeToken(tokenId);
    sendJson(res, 200, { ok: true });
    return true;
  }

  // ---- Locks ----
  if (pathname === '/api/v1/gateway/locks') {
    if (method === 'GET') {
      const projectId = reqUrl.searchParams.get('projectId') || undefined;
      sendJson(res, 200, { locks: deps.lockService.listLocks(projectId) });
      return true;
    }
    if (method === 'POST') {
      assertUiClientHeader(req);
      const body = await readJsonBody<{
        projectId: string;
        agentId: string;
        sceneId?: string;
        entityId?: string;
        reason?: string;
        ttlSeconds?: number;
      }>(req);
      const lock = deps.lockService.acquireLock(body);
      sendJson(res, 201, { lock });
      return true;
    }
  }

  const unlockMatch = pathname.match(/^\/api\/v1\/gateway\/locks\/([^/]+)$/);
  if (unlockMatch && method === 'DELETE') {
    assertUiClientHeader(req);
    const lockKey = decodeURIComponent(unlockMatch[1]);
    const removed = deps.lockService.forceUnlockByKey(lockKey);
    sendJson(res, 200, { ok: removed });
    return true;
  }

  // ---- Task Queue ----
  if (pathname === '/api/v1/gateway/tasks') {
    if (method === 'GET') {
      const projectId = reqUrl.searchParams.get('projectId') || undefined;
      sendJson(res, 200, { tasks: deps.lockService.listTasks(projectId) });
      return true;
    }
    if (method === 'POST') {
      assertUiClientHeader(req);
      const body = await readJsonBody<{
        projectId: string;
        title: string;
        description?: string;
        priority?: TaskPriority;
        dependencies?: string[];
        assignedAgentId?: string | null;
      }>(req);
      const task = deps.lockService.createTask(body);
      sendJson(res, 201, { task });
      return true;
    }
  }

  const taskItemMatch = pathname.match(/^\/api\/v1\/gateway\/tasks\/([^/]+)$/);
  if (taskItemMatch && method === 'PUT') {
    assertUiClientHeader(req);
    const taskId = decodeURIComponent(taskItemMatch[1]);
    const body = await readJsonBody<{
      status?: TaskStatus;
      assignedAgentId?: string | null;
      checkpointId?: string | null;
      handoffNote?: string;
    }>(req);
    sendJson(res, 200, { task: deps.lockService.updateTask(taskId, body) });
    return true;
  }

  const taskActionMatch = pathname.match(/^\/api\/v1\/gateway\/tasks\/([^/]+)\/(handoff|retry|cancel)$/);
  if (taskActionMatch && method === 'POST') {
    assertUiClientHeader(req);
    const taskId = decodeURIComponent(taskActionMatch[1]);
    const action = taskActionMatch[2];
    if (action === 'retry') {
      sendJson(res, 200, { task: deps.lockService.retryTask(taskId) });
      return true;
    }
    if (action === 'cancel') {
      sendJson(res, 200, { task: deps.lockService.cancelTask(taskId) });
      return true;
    }
    const body = await readJsonBody<{ toAgentId: string; checkpointId?: string; handoffNote: string }>(req);
    sendJson(res, 200, { task: deps.lockService.handoffTask({ taskId, ...body }) });
    return true;
  }

  if (pathname === '/api/v1/gateway/audit' && method === 'GET') {
    const limit = Number(reqUrl.searchParams.get('limit') || 60);
    sendJson(res, 200, { logs: deps.authService.listAuditLogs(limit) });
    return true;
  }

  // ---- AI Provider & In-App Chat Routes ----
  if (pathname === '/api/v1/ai/providers' && method === 'GET') {
    sendJson(res, 200, { providers: deps.aiService.listProviders() });
    return true;
  }

  const provUpdateMatch = pathname.match(/^\/api\/v1\/ai\/providers\/([^/]+)$/);
  if (provUpdateMatch && method === 'PUT') {
    assertUiClientHeader(req);
    const providerId = decodeURIComponent(provUpdateMatch[1]);
    const body = await readJsonBody<Partial<AiProviderConfig>>(req);
    sendJson(res, 200, { provider: deps.aiService.updateProvider(providerId, body) });
    return true;
  }

  const provSecretMatch = pathname.match(/^\/api\/v1\/ai\/providers\/([^/]+)\/secret$/);
  if (provSecretMatch) {
    assertUiClientHeader(req);
    const providerId = decodeURIComponent(provSecretMatch[1]);
    if (method === 'PUT') {
      const body = await readJsonBody<{ apiKey: string }>(req);
      deps.aiService.setProviderApiKey(providerId, body.apiKey);
      sendJson(res, 200, { ok: true, hasApiKey: true });
      return true;
    }
    if (method === 'DELETE') {
      const deleted = deps.aiService.deleteProviderApiKey(providerId);
      sendJson(res, 200, { ok: true, deleted });
      return true;
    }
  }

  const provTestMatch = pathname.match(/^\/api\/v1\/ai\/providers\/([^/]+)\/test$/);
  if (provTestMatch && method === 'POST') {
    assertUiClientHeader(req);
    const providerId = decodeURIComponent(provTestMatch[1]);
    sendJson(res, 200, await deps.aiService.testConnection(providerId));
    return true;
  }

  const provModelsMatch = pathname.match(/^\/api\/v1\/ai\/providers\/([^/]+)\/models$/);
  if (provModelsMatch && method === 'GET') {
    const providerId = decodeURIComponent(provModelsMatch[1]);
    const models = await deps.aiService.listModels(providerId);
    sendJson(res, 200, { models });
    return true;
  }

  if (pathname === '/api/v1/ai/budget') {
    if (method === 'GET') {
      sendJson(res, 200, { policy: deps.aiService.getBudgetPolicy() });
      return true;
    }
    if (method === 'PUT') {
      assertUiClientHeader(req);
      const body = await readJsonBody<Partial<AiBudgetPolicy>>(req);
      sendJson(res, 200, { policy: deps.aiService.updateBudgetPolicy(body) });
      return true;
    }
  }

  if (pathname === '/api/v1/ai/usage' && method === 'GET') {
    sendJson(res, 200, { usage: deps.aiService.getUsageSummary() });
    return true;
  }

  if (pathname === '/api/v1/ai/chat') {
    if (method === 'GET') {
      const projectId = reqUrl.searchParams.get('projectId') || '';
      sendJson(res, 200, { messages: deps.aiService.listChatHistory(projectId) });
      return true;
    }
    if (method === 'POST') {
      assertUiClientHeader(req);
      const body = await readJsonBody<{
        projectId: string;
        providerId: string;
        model?: string;
        message: string;
        includeProjectContext?: boolean;
        selectedEntityId?: string | null;
        imageBase64?: string | null;
      }>(req, 6 * 1024 * 1024);
      const result = await deps.aiService.sendChat(body);
      sendJson(res, 200, result);
      return true;
    }
  }

  if (pathname === '/api/v1/ai/chat/cancel' && method === 'POST') {
    assertUiClientHeader(req);
    const body = await readJsonBody<{ projectId: string }>(req);
    sendJson(res, 200, { cancelled: deps.aiService.cancelActiveChat(body.projectId) });
    return true;
  }

  // ---- V1.3 AI SSE Streaming & Explicit-Approval Safe Tool Calling ----
  if (pathname === '/api/v1/ai/chat/stream' && method === 'POST') {
    assertUiClientHeader(req);
    const body = await readJsonBody<{
      projectId: string;
      providerId: string;
      model?: string;
      message: string;
      includeProjectContext?: boolean;
      selectedEntityId?: string | null;
      imageBase64?: string | null;
    }>(req, 6 * 1024 * 1024);

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Content-Type-Options': 'nosniff',
    });

    try {
      const donePayload = await deps.aiService.streamChat(body, (delta) => {
        res.write(`event: delta\ndata: ${JSON.stringify({ delta })}\n\n`);
      });
      res.write(`event: done\ndata: ${JSON.stringify(donePayload)}\n\n`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Streaming failed';
      res.write(`event: error\ndata: ${JSON.stringify({ error: msg })}\n\n`);
    } finally {
      res.end();
    }
    return true;
  }

  if (pathname === '/api/v1/ai/chat/execute-tool' && method === 'POST') {
    assertUiClientHeader(req);
    const body = await readJsonBody<{ projectId: string; toolName: string; args?: Record<string, unknown> }>(req);
    if (!body.toolName || !SAFE_AI_TOOL_ALLOWLIST.has(body.toolName)) {
      throw new HttpError(403, `ไม่อนุญาตให้ AI รันเครื่องมือ "${body.toolName}" ผ่านแชท (เฉพาะ Safe Tool Allowlist เท่านั้น)`);
    }
    const result = await deps.toolRegistry.invoke(
      body.toolName,
      { ...(body.args ?? {}), projectId: body.projectId },
      {
        auth: {
          agentId: 'agent_local_ai',
          agentName: 'Local AI Assistant',
          kind: 'local_ai',
          scopes: ['read', 'edit'],
          allowedProjects: [body.projectId],
          tokenId: 'ui_approved_tool',
        },
        transport: 'ui',
      }
    );
    sendJson(res, result.ok ? 200 : result.errorCode === 'CONFLICT' ? 409 : 400, result);
    return true;
  }

  // ---- V1.2 Image to Playable World Routes ----
  if (pathname === '/api/v1/image-to-world/models' && method === 'GET') {
    sendJson(res, 200, deps.imageToWorldService.getVisionModels());
    return true;
  }

  if (pathname === '/api/v1/image-to-world/analyze' && method === 'POST') {
    assertUiClientHeader(req);
    const body = await readJsonBody<{
      projectId: string;
      assetId?: string;
      imageBase64?: string;
      extraImageBase64s?: string[];
      styleHint?: ImageStyleHint;
      cols?: number;
      rows?: number;
      colorRules?: ColorClassificationRule[];
    }>(req, 20 * 1024 * 1024);
    sendJson(res, 200, await deps.imageToWorldService.analyzeImage(body));
    return true;
  }

  if (pathname === '/api/v1/image-to-world/generate' && method === 'POST') {
    assertUiClientHeader(req);
    const body = await readJsonBody<{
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
    }>(req, 20 * 1024 * 1024);
    sendJson(res, 200, await deps.imageToWorldService.generateWorldFromImage(body));
    return true;
  }

  if (pathname === '/api/v1/image-to-world/expand' && method === 'POST') {
    assertUiClientHeader(req);
    const body = await readJsonBody<{
      projectId: string;
      sceneId?: string;
      directions: Array<'north' | 'south' | 'east' | 'west'>;
      marginPx?: number;
    }>(req);
    sendJson(res, 200, deps.imageToWorldService.expandWorldEdges(body));
    return true;
  }

  if (pathname === '/api/v1/image-to-world/link' && method === 'POST') {
    assertUiClientHeader(req);
    const body = await readJsonBody<{
      projectId: string;
      sourceSceneId: string;
      targetSceneId: string;
      labelTh?: string;
    }>(req);
    sendJson(res, 200, deps.imageToWorldService.linkScenes(body));
    return true;
  }

  // ---- Smart 2D Image-to-Game Routes ----
  if (pathname === '/api/v1/smart2d/capabilities' && method === 'GET') {
    if (!deps.smart2dService) throw new HttpError(501, 'Smart2DService ยังไม่พร้อม');
    sendJson(res, 200, deps.smart2dService.getCapabilities());
    return true;
  }

  if (pathname === '/api/v1/smart2d/analyze' && method === 'POST') {
    assertUiClientHeader(req);
    if (!deps.smart2dService) throw new HttpError(501, 'Smart2DService ยังไม่พร้อม');
    const body = await readJsonBody<{
      imageBase64: string;
      perspectiveOverride?: Smart2DPerspective | null;
    }>(req, 20 * 1024 * 1024);
    sendJson(res, 200, deps.smart2dService.analyzeImage(body));
    return true;
  }

  if (pathname === '/api/v1/smart2d/segment-click' && method === 'POST') {
    assertUiClientHeader(req);
    if (!deps.smart2dService) throw new HttpError(501, 'Smart2DService ยังไม่พร้อม');
    const body = await readJsonBody<{
      imageBase64: string;
      clickX: number;
      clickY: number;
      objectTypeHint?: string;
    }>(req, 20 * 1024 * 1024);
    sendJson(res, 200, deps.smart2dService.segmentClickAndInpaint(body));
    return true;
  }

  if (pathname === '/api/v1/smart2d/build-scene' && method === 'POST') {
    assertUiClientHeader(req);
    if (!deps.smart2dService) throw new HttpError(501, 'Smart2DService ยังไม่พร้อม');
    const body = await readJsonBody<{
      projectId: string;
      confirmed: boolean;
      perspective: Smart2DPerspective;
      width: number;
      height: number;
      originalImageBase64: string;
      currentBgBase64: string;
      objects: Smart2DObjectRegion[];
      extractedLayers: Smart2DExtractedLayer[];
      spawnPoint: { x: number; y: number };
    }>(req, 40 * 1024 * 1024);
    sendJson(res, 200, deps.smart2dService.buildConfirmedScene(body));
    return true;
  }

  // ---- 3D World Reconstruction (CP01) Routes ----
  if (pathname === '/api/v1/world3d/capabilities' && method === 'GET') {
    if (!deps.world3dReconstructService) throw new HttpError(501, 'World3DReconstructService ยังไม่พร้อม');
    sendJson(res, 200, deps.world3dReconstructService.getCapabilities());
    return true;
  }

  if (pathname === '/api/v1/world3d/analyze' && method === 'POST') {
    assertUiClientHeader(req);
    if (!deps.world3dReconstructService) throw new HttpError(501, 'World3DReconstructService ยังไม่พร้อม');
    const body = await readJsonBody<{
      imageBase64?: string;
      imagePath?: string;
      maxHouses?: number;
      maxTrees?: number;
      terrainSize?: number;
      segments?: number;
      waterLevel?: number;
    }>(req, 24 * 1024 * 1024);
    sendJson(res, 200, deps.world3dReconstructService.analyzeMap(body));
    return true;
  }

  if (pathname === '/api/v1/world3d/build' && method === 'POST') {
    assertUiClientHeader(req);
    if (!deps.world3dReconstructService) throw new HttpError(501, 'World3DReconstructService ยังไม่พร้อม');
    const body = await readJsonBody<World3DBuildInput>(req, 40 * 1024 * 1024);
    sendJson(res, 200, deps.world3dReconstructService.build3DSceneFromPlan(body));
    return true;
  }

  // ---- Character3D CP04 Routes ----
  if (pathname === '/api/v1/character3d/capabilities' && method === 'GET') {
    if (!deps.character3dService) throw new HttpError(501, 'Character3DService ยังไม่พร้อม');
    sendJson(res, 200, deps.character3dService.getCapabilities());
    return true;
  }

  if (pathname === '/api/v1/character3d/analyze' && method === 'POST') {
    assertUiClientHeader(req);
    if (!deps.character3dService) throw new HttpError(501, 'Character3DService ยังไม่พร้อม');
    const body = await readJsonBody<{ images: CharacterImageInput[] }>(req, 36 * 1024 * 1024);
    sendJson(res, 200, deps.character3dService.analyzeImages(body));
    return true;
  }

  if (pathname === '/api/v1/character3d/generate' && method === 'POST') {
    assertUiClientHeader(req);
    if (!deps.character3dService) throw new HttpError(501, 'Character3DService ยังไม่พร้อม');
    const body = await readJsonBody<CharacterGenerateInput>(req, 20 * 1024 * 1024);
    sendJson(res, 200, deps.character3dService.generateCharacter(body));
    return true;
  }

  if (pathname === '/api/v1/character3d/set-player' && method === 'POST') {
    assertUiClientHeader(req);
    if (!deps.character3dService) throw new HttpError(501, 'Character3DService ยังไม่พร้อม');
    const body = await readJsonBody<{ projectId: string; modelUrl: string; name?: string }>(req, 1024 * 1024);
    sendJson(res, 200, deps.character3dService.setAsPlayer(body));
    return true;
  }

  // ---- V1.4+ One-Click Image-to-Game Routes ----
  if (pathname === '/api/v1/one-click/classify' && method === 'POST') {
    assertUiClientHeader(req);
    if (!deps.universalImageService) throw new HttpError(501, 'UniversalImageService ยังไม่พร้อม');
    const body = await readJsonBody<{ images: UniversalImageUploadInput[] }>(req, 32 * 1024 * 1024);
    sendJson(res, 200, await deps.universalImageService.analyzeBatchImages(body.images ?? []));
    return true;
  }

  if (pathname === '/api/v1/one-click/create-game' && method === 'POST') {
    assertUiClientHeader(req);
    if (!deps.oneClickPipelineService) throw new HttpError(501, 'OneClickPipelineService ยังไม่พร้อม');
    const body = await readJsonBody<StartOneClickInput>(req, 36 * 1024 * 1024);
    const job = await deps.oneClickPipelineService.startOneClickJob(body);
    sendJson(res, 201, { job });
    return true;
  }

  if (pathname === '/api/v1/one-click/jobs' && method === 'GET') {
    assertUiClientHeader(req);
    if (!deps.oneClickPipelineService) throw new HttpError(501, 'OneClickPipelineService ยังไม่พร้อม');
    sendJson(res, 200, { jobs: deps.oneClickPipelineService.listJobs() });
    return true;
  }

  const ocJobMatch = pathname.match(/^\/api\/v1\/one-click\/jobs\/([^/]+)(?:\/(cancel|pause|resume))?$/);
  if (ocJobMatch && deps.oneClickPipelineService) {
    assertUiClientHeader(req);
    const jobId = decodeURIComponent(ocJobMatch[1]);
    const action = ocJobMatch[2];
    if (!action && method === 'GET') {
      sendJson(res, 200, { job: deps.oneClickPipelineService.getJob(jobId) });
      return true;
    }
    if (method === 'POST' && action === 'cancel') {
      sendJson(res, 200, { job: deps.oneClickPipelineService.cancelJob(jobId) });
      return true;
    }
    if (method === 'POST' && action === 'pause') {
      sendJson(res, 200, { job: deps.oneClickPipelineService.pauseJob(jobId) });
      return true;
    }
    if (method === 'POST' && action === 'resume') {
      sendJson(res, 200, { job: deps.oneClickPipelineService.resumeJob(jobId) });
      return true;
    }
  }

  if (pathname === '/api/v1/one-click/audit' && method === 'POST') {
    assertUiClientHeader(req);
    if (!deps.projectService) throw new HttpError(501, 'ProjectService ยังไม่พร้อม');
    const body = await readJsonBody<{ projectId: string; sceneId?: string }>(req);
    const project = deps.projectService.openProject(body.projectId);
    sendJson(res, 200, { audit: runVisualQualityAudit(project, body.sceneId) });
    return true;
  }

  if (pathname === '/api/v1/system/hardware' && method === 'GET') {
    assertUiClientHeader(req);
    sendJson(res, 200, probeHardwareProfile());
    return true;
  }

  if (pathname === '/api/v1/ai/asset-adapters' && method === 'GET') {
    assertUiClientHeader(req);
    sendJson(res, 200, await probeAllAssetAdapters());
    return true;
  }

  if (pathname === '/api/v1/one-click/refine' && method === 'POST') {
    assertUiClientHeader(req);
    if (!deps.autoRefinementService) throw new HttpError(501, 'AutoRefinementService ยังไม่พร้อม');
    const body = await readJsonBody<{ projectId: string; maxRounds?: number; sceneId?: string }>(req);
    sendJson(res, 200, deps.autoRefinementService.refineProject(body.projectId, { maxRounds: body.maxRounds, sceneId: body.sceneId }));
    return true;
  }

  if (pathname === '/api/v1/one-click/image-to-ui' && method === 'POST') {
    assertUiClientHeader(req);
    const body = await readJsonBody<{ imageBase64: string; screenNameTh?: string; mimeType?: string }>(req, 15 * 1024 * 1024);
    const idx = (body.imageBase64 || '').indexOf('base64,');
    const b64 = idx >= 0 ? body.imageBase64.slice(idx + 7) : body.imageBase64;
    const grid = await decodeImageBufferToRgba(Buffer.from(b64, 'base64'), body.mimeType || 'image/png');
    sendJson(res, 200, analyzeImageToUiScreen(grid, body.screenNameTh));
    return true;
  }

  if (pathname === '/api/v1/ai/natural-edit' && method === 'POST') {
    assertUiClientHeader(req);
    if (!deps.naturalEditService) throw new HttpError(501, 'NaturalEditService ยังไม่พร้อม');
    const body = await readJsonBody<{ projectId: string; instruction: string; sceneId?: string }>(req);
    sendJson(res, 200, deps.naturalEditService.applyNaturalLanguageEdit(body.projectId, body.instruction, body.sceneId));
    return true;
  }

  return false;
}
