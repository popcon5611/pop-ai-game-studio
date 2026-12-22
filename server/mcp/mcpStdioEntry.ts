import readline from 'node:readline';
import {
  ALL_PERMISSION_SCOPES,
  DEFAULT_AGENT_SCOPES,
} from '../../src/shared/ai/gatewayContracts.js';
import { StudioDatabase, resolveStudioPaths } from '../db/sqliteDb.js';
import { AssetService } from '../services/assetService.js';
import { BackupService } from '../services/backupService.js';
import { ConcurrencyLockService } from '../services/concurrencyLockService.js';
import { ExportService } from '../services/exportService.js';
import { AuthenticatedAgentContext, GatewayAuthService } from '../services/gatewayAuthService.js';
import { ProjectService } from '../services/projectService.js';
import { SecretStoreService } from '../services/secretStoreService.js';
import { StudioToolRegistry } from '../services/studioToolRegistry.js';
import { SystemService } from '../services/systemService.js';
import { VisualInspectionService } from '../services/visualInspectionService.js';
import { ImageToWorldService } from '../services/imageToWorldService.js';
import { UniversalImageService } from '../services/universalImageService.js';
import { OneClickPipelineService } from '../services/oneClickPipelineService.js';
import { AutoRefinementService } from '../services/autoRefinementService.js';
import { NaturalEditService } from '../services/naturalEditService.js';
import { McpProtocolHandler, type JsonRpcRequest } from './mcpProtocol.js';

async function resolveLoopbackOrEphemeralUrl(rootDir: string): Promise<{ baseUrl: string; cleanup?: () => Promise<void> }> {
  const explicitUrl = process.env.POP_STUDIO_API_URL?.trim().replace(/\/+$/, '');
  const defaultPort = Number(process.env.POP_STUDIO_PORT || 4577);
  const candidates = [explicitUrl, `http://127.0.0.1:${defaultPort}`].filter((u): u is string => Boolean(u));
  for (const candidate of candidates) {
    try {
      const res = await fetch(`${candidate}/api/v1/system/health`, { signal: AbortSignal.timeout(1200) });
      if (res.ok) return { baseUrl: candidate };
    } catch {
      // try next candidate or spawn ephemeral loopback instance
    }
  }
  const { startStudioServer } = await import('../index.js');
  const handle = await startStudioServer({ port: 0, rootDir, writePidFile: false });
  return {
    baseUrl: `http://127.0.0.1:${handle.port}`,
    cleanup: () => handle.close(),
  };
}

function resolveStdioAuthContext(authService: GatewayAuthService, studioDb: StudioDatabase): AuthenticatedAgentContext {
  const envToken = process.env.POP_STUDIO_AGENT_TOKEN?.trim();
  if (envToken) {
    return authService.authenticateBearerToken(envToken);
  }
  if (process.env.POP_STUDIO_STDIO_LOCAL === '1') {
    const agentId = (process.env.POP_STUDIO_AGENT_ID || 'agent_codex').trim();
    const agent = authService.listAgents().find((a) => a.id === agentId) ??
      authService.upsertAgent({ id: agentId, name: `Local MCP (${agentId})`, kind: 'custom', scopes: DEFAULT_AGENT_SCOPES });
    if (!agent.enabled) {
      throw new Error(`Agent ${agent.id} ถูกปิดการใช้งาน`);
    }
    const now = new Date().toISOString();
    studioDb.db
      .prepare("UPDATE gateway_agents SET last_seen_at = ?, last_status = 'connected', last_error = NULL, updated_at = ? WHERE id = ?")
      .run(now, now, agent.id);
    return {
      agentId: agent.id,
      agentName: agent.name,
      kind: agent.kind,
      scopes: agent.scopes.filter((s) => ALL_PERMISSION_SCOPES.includes(s)),
      allowedProjects: agent.allowedProjects,
      tokenId: 'stdio_local',
    };
  }
  throw new Error('Missing POP_STUDIO_AGENT_TOKEN (or POP_STUDIO_STDIO_LOCAL=1 for local stdio desktop client)');
}

async function main() {
  const rootDir = process.env.POP_STUDIO_ROOT_DIR || process.cwd();
  const paths = resolveStudioPaths(rootDir);
  const studioDb = new StudioDatabase(paths);
  const backupService = new BackupService(studioDb);
  const projectService = new ProjectService(studioDb, backupService);
  const assetService = new AssetService(studioDb, projectService);
  const exportService = new ExportService(studioDb, projectService);
  const systemService = new SystemService(studioDb);
  const secretStore = new SecretStoreService(paths.dataDir);
  const authService = new GatewayAuthService(studioDb, secretStore);
  const lockService = new ConcurrencyLockService(studioDb, projectService);
  const visualService = new VisualInspectionService(studioDb, projectService, () =>
    resolveLoopbackOrEphemeralUrl(paths.rootDir)
  );
  const imageToWorldService = new ImageToWorldService(
    studioDb,
    projectService,
    assetService,
    backupService,
    lockService
  );
  const universalImageService = new UniversalImageService(projectService, assetService);
  const oneClickPipelineService = new OneClickPipelineService(
    studioDb,
    projectService,
    backupService,
    exportService,
    universalImageService,
    assetService
  );
  const autoRefinementService = new AutoRefinementService(projectService, backupService);
  const naturalEditService = new NaturalEditService(projectService, backupService);
  const toolRegistry = new StudioToolRegistry({
    studioDb,
    projectService,
    backupService,
    assetService,
    exportService,
    systemService,
    authService,
    lockService,
    visualService,
    imageToWorldService,
    universalImageService,
    oneClickPipelineService,
    autoRefinementService,
    naturalEditService,
  });

  const auth = resolveStdioAuthContext(authService, studioDb);
  const protocol = new McpProtocolHandler(toolRegistry, projectService);

  process.stderr.write(`[POP AI GAME STUDIO MCP] stdio ready for ${auth.agentId} (${toolRegistry.listDefinitions().length} tools)\n`);

  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    void (async () => {
      try {
        const req = JSON.parse(trimmed) as JsonRpcRequest;
        const resp = await protocol.handleMessage(req, { auth, transport: 'mcp_stdio' });
        if (resp) {
          process.stdout.write(`${JSON.stringify(resp)}\n`);
        }
      } catch (err) {
        const errResp = {
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: err instanceof Error ? err.message : 'Parse error' },
        };
        process.stdout.write(`${JSON.stringify(errResp)}\n`);
      }
    })();
  });

  const shutdown = () => {
    studioDb.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  process.stderr.write(`[POP AI GAME STUDIO MCP] Fatal: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
