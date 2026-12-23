import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { StudioSettings } from '../src/shared/types/api.js';
import type { CreateProjectOptions } from '../src/shared/schema/projectSchema.js';
import { StudioDatabase, resolveStudioPaths } from './db/sqliteDb.js';
import { HttpError, readJsonBody } from './security/pathGuard.js';
import { BackupService } from './services/backupService.js';
import { AssetService, type ImportAssetInput } from './services/assetService.js';
import { ZipImportService } from './services/zipImportService.js';
import { LocalMultiplayerService } from './services/localMultiplayerService.js';
import { probeExportToolchains } from './services/toolchainProbeService.js';
import { ExportService } from './services/exportService.js';
import { ProjectService } from './services/projectService.js';
import { SystemService } from './services/systemService.js';
import { SecretStoreService } from './services/secretStoreService.js';
import { GatewayAuthService } from './services/gatewayAuthService.js';
import { ConcurrencyLockService } from './services/concurrencyLockService.js';
import { VisualInspectionService } from './services/visualInspectionService.js';
import { StudioToolRegistry } from './services/studioToolRegistry.js';
import { McpProtocolHandler } from './mcp/mcpProtocol.js';
import { AiProviderService } from './services/aiProviderService.js';
import { ImageToWorldService } from './services/imageToWorldService.js';
import { UniversalImageService } from './services/universalImageService.js';
import { OneClickPipelineService } from './services/oneClickPipelineService.js';
import { AutoRefinementService } from './services/autoRefinementService.js';
import { NaturalEditService } from './services/naturalEditService.js';
import { Smart2DService } from './services/smart2dService.js';
import { World3DReconstructService } from './services/world3dReconstructService.js';
import { Character3DService } from './services/character3dService.js';
import { handleGatewayRequest } from './routes/gatewayRoutes.js';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wasm': 'application/wasm',
};

function sendJson(res: http.ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

export interface StudioServerHandle {
  port: number;
  host: string;
  close: () => Promise<void>;
}

export async function startStudioServer(options?: {
  port?: number;
  rootDir?: string;
  writePidFile?: boolean;
}): Promise<StudioServerHandle> {
  const host = '127.0.0.1';
  const port = options?.port ?? Number(process.env.POP_STUDIO_PORT || 4577);
  const paths = resolveStudioPaths(options?.rootDir);
  const studioDb = new StudioDatabase(paths);
  const backupService = new BackupService(studioDb);
  const projectService = new ProjectService(studioDb, backupService);
  const assetService = new AssetService(studioDb, projectService);
  const zipImportService = new ZipImportService(studioDb, projectService);
  const mpService = new LocalMultiplayerService();
  const exportService = new ExportService(studioDb, projectService);
  const systemService = new SystemService(studioDb);
  const secretStore = new SecretStoreService(paths.dataDir);
  const authService = new GatewayAuthService(studioDb, secretStore);
  const lockService = new ConcurrencyLockService(studioDb, projectService);
  const aiService = new AiProviderService(studioDb, secretStore, projectService);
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
  const smart2dService = new Smart2DService(studioDb, projectService, assetService, backupService);
  const world3dReconstructService = new World3DReconstructService(
    studioDb,
    projectService,
    assetService,
    backupService,
    paths.rootDir
  );
  const character3dService = new Character3DService(
    studioDb,
    projectService,
    assetService,
    backupService,
    paths.rootDir
  );
  let actualPort = port;
  const visualService = new VisualInspectionService(studioDb, projectService, async () => ({
    baseUrl: `http://${host}:${actualPort}`,
  }));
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
  const mcpProtocol = new McpProtocolHandler(toolRegistry, projectService);
  const distDir = path.join(paths.rootDir, 'dist');
  const runtimeFile = path.join(paths.runtimeDir, 'studio-runtime.json');

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${host}:${actualPort}`);
    const pathname = reqUrl.pathname;
    const method = (req.method || 'GET').toUpperCase();

    try {
      if (
        pathname === '/mcp' ||
        pathname.startsWith('/api/v1/gateway/') ||
        pathname.startsWith('/api/v1/ai/') ||
        pathname.startsWith('/api/v1/image-to-world/') ||
        pathname.startsWith('/api/v1/one-click/') ||
        pathname.startsWith('/api/v1/smart2d/') ||
        pathname.startsWith('/api/v1/world3d/') ||
        pathname.startsWith('/api/v1/character3d/') ||
        pathname === '/api/v1/system/hardware'
      ) {
        const handled = await handleGatewayRequest(req, res, pathname, method, reqUrl, {
          port: actualPort,
          host,
          authService,
          lockService,
          toolRegistry,
          mcpProtocol,
          aiService,
          imageToWorldService,
          universalImageService,
          oneClickPipelineService,
          autoRefinementService,
          naturalEditService,
          projectService,
          smart2dService,
          world3dReconstructService,
          character3dService,
        });
        if (handled) return;
      }

      if (pathname.startsWith('/api/')) {
        // CSRF / Local-Origin Guard on state-changing requests
        if (method !== 'GET' && method !== 'HEAD') {
          const clientHeader = req.headers['x-studio-client'];
          if (clientHeader !== 'pop-ai-game-studio') {
            throw new HttpError(403, 'ไม่ได้รับอนุญาต: ขาด X-Studio-Client header');
          }
        }

        // System routes
        if (method === 'GET' && pathname === '/api/v1/system/health') {
          return sendJson(res, 200, systemService.getHealthReport());
        }
        if (method === 'POST' && pathname === '/api/v1/system/self-check') {
          return sendJson(res, 200, { checks: systemService.runSelfCheck() });
        }
        if (method === 'POST' && pathname === '/api/v1/system/shutdown') {
          sendJson(res, 200, { ok: true, message: 'Shutting down POP AI GAME STUDIO' });
          setTimeout(() => {
            void shutdown();
          }, 50);
          return;
        }

        // Settings routes
        if (method === 'GET' && pathname === '/api/v1/settings') {
          return sendJson(res, 200, studioDb.getSettings());
        }
        if (method === 'PUT' && pathname === '/api/v1/settings') {
          const body = await readJsonBody<Partial<StudioSettings>>(req);
          return sendJson(res, 200, studioDb.updateSettings(body));
        }

        // Logs routes
        if (method === 'GET' && pathname === '/api/v1/logs') {
          return sendJson(res, 200, { logs: studioDb.listLogs(50) });
        }
        if (method === 'POST' && pathname === '/api/v1/logs') {
          const body = await readJsonBody<{ level?: 'info' | 'warn' | 'error'; category?: string; message?: string; details?: unknown }>(req);
          studioDb.addLog(body.level ?? 'info', body.category ?? 'ui', body.message ?? 'UI Event', body.details);
          return sendJson(res, 201, { ok: true });
        }

        // Projects routes
        if (method === 'GET' && pathname === '/api/v1/projects') {
          return sendJson(res, 200, { projects: projectService.listProjects() });
        }
        if (method === 'POST' && pathname === '/api/v1/projects') {
          const body = await readJsonBody<CreateProjectOptions>(req);
          const project = projectService.createProject(body);
          return sendJson(res, 201, { project });
        }

        const projectMatch = pathname.match(/^\/api\/v1\/projects\/([^/]+)$/);
        if (projectMatch) {
          const projectId = decodeURIComponent(projectMatch[1]);
          if (method === 'GET') {
            return sendJson(res, 200, { project: projectService.openProject(projectId) });
          }
          if (method === 'PUT') {
            const body = await readJsonBody<unknown>(req);
            return sendJson(res, 200, { project: projectService.saveProject(projectId, body) });
          }
          if (method === 'DELETE') {
            projectService.deleteProject(projectId);
            return sendJson(res, 200, { ok: true });
          }
        }

        // Backups routes
        const backupListMatch = pathname.match(/^\/api\/v1\/projects\/([^/]+)\/backups$/);
        if (backupListMatch) {
          const projectId = decodeURIComponent(backupListMatch[1]);
          if (method === 'GET') {
            return sendJson(res, 200, { backups: backupService.listBackups(projectId) });
          }
          if (method === 'POST') {
            const body = await readJsonBody<{ label?: string; kind?: 'checkpoint' | 'manual' | 'auto' }>(req);
            const backup = backupService.createBackup(projectId, body.label ?? 'จุดสำรองด้วยตนเอง', body.kind ?? 'manual');
            return sendJson(res, 201, { backup });
          }
        }

        const backupActionMatch = pathname.match(/^\/api\/v1\/projects\/([^/]+)\/backups\/([^/]+)\/(verify|restore)$/);
        if (backupActionMatch && method === 'POST') {
          const projectId = decodeURIComponent(backupActionMatch[1]);
          const backupId = decodeURIComponent(backupActionMatch[2]);
          const action = backupActionMatch[3];
          if (action === 'verify') {
            return sendJson(res, 200, { verification: backupService.verifyBackup(projectId, backupId) });
          }
          if (action === 'restore') {
            return sendJson(res, 200, { restore: backupService.restoreBackup(projectId, backupId) });
          }
        }

        // Assets routes
        const assetListMatch = pathname.match(/^\/api\/v1\/projects\/([^/]+)\/assets$/);
        if (assetListMatch && method === 'POST') {
          const projectId = decodeURIComponent(assetListMatch[1]);
          const body = await readJsonBody<ImportAssetInput>(req, 22 * 1024 * 1024);
          return sendJson(res, 201, assetService.importProjectAsset(projectId, body));
        }

        const assetReuseMatch = pathname.match(/^\/api\/v1\/projects\/([^/]+)\/assets\/reuse$/);
        if (assetReuseMatch && method === 'POST') {
          const projectId = decodeURIComponent(assetReuseMatch[1]);
          const body = await readJsonBody<{ sourceProjectId: string; sourceAssetId: string }>(req);
          return sendJson(res, 201, assetService.reuseAssetAcrossProjects(projectId, body.sourceProjectId, body.sourceAssetId));
        }

        const assetItemMatch = pathname.match(/^\/api\/v1\/projects\/([^/]+)\/assets\/([^/]+)$/);
        if (assetItemMatch) {
          const projectId = decodeURIComponent(assetItemMatch[1]);
          const param = decodeURIComponent(assetItemMatch[2]);
          if (method === 'GET') {
            const { buffer, mimeType } = assetService.readProjectAssetFile(projectId, param);
            res.writeHead(200, {
              'Content-Type': mimeType,
              'X-Content-Type-Options': 'nosniff',
              'Cache-Control': 'public, max-age=300',
            });
            res.end(buffer);
            return;
          }
          if (method === 'DELETE') {
            return sendJson(res, 200, { project: assetService.deleteProjectAsset(projectId, param) });
          }
        }

        const zipMatch = pathname.match(/^\/api\/v1\/projects\/([^/]+)\/import-zip$/);
        if (zipMatch && method === 'POST') {
          const projectId = decodeURIComponent(zipMatch[1]);
          const body = await readJsonBody<{ fileName: string; dataBase64: string; mode: 'preview' | 'import' }>(
            req,
            34 * 1024 * 1024
          );
          return sendJson(res, 200, zipImportService.processZipImport(projectId, body));
        }

        // V0.8 Host-Authoritative Local Co-op Multiplayer routes (loopback only)
        if (pathname === '/api/v1/multiplayer/rooms' && method === 'POST') {
          const body = await readJsonBody<{ displayName?: string }>(req);
          return sendJson(res, 201, mpService.createRoom(body.displayName ?? 'Host'));
        }
        if (pathname === '/api/v1/multiplayer/rooms/join' && method === 'POST') {
          const body = await readJsonBody<{ roomCode: string; displayName?: string }>(req);
          return sendJson(res, 200, mpService.joinRoom(body.roomCode, body.displayName ?? 'Guest'));
        }
        const mpInputMatch = pathname.match(/^\/api\/v1\/multiplayer\/rooms\/([^/]+)\/input$/);
        if (mpInputMatch && method === 'POST') {
          const roomId = decodeURIComponent(mpInputMatch[1]);
          const body = await readJsonBody<{ token: string; dx?: number; dy?: number; collectCoinId?: string }>(req);
          return sendJson(res, 200, { snapshot: mpService.submitInput(roomId, body.token, body) });
        }
        const mpStateMatch = pathname.match(/^\/api\/v1\/multiplayer\/rooms\/([^/]+)\/state$/);
        if (mpStateMatch && method === 'GET') {
          const roomId = decodeURIComponent(mpStateMatch[1]);
          const token = String(req.headers['x-multiplayer-token'] || reqUrl.searchParams.get('token') || '');
          return sendJson(res, 200, { snapshot: mpService.getRoomState(roomId, token) });
        }
        const mpDeleteMatch = pathname.match(/^\/api\/v1\/multiplayer\/rooms\/([^/]+)$/);
        if (mpDeleteMatch && method === 'DELETE') {
          const roomId = decodeURIComponent(mpDeleteMatch[1]);
          const body = await readJsonBody<{ token: string }>(req);
          return sendJson(res, 200, mpService.closeRoom(roomId, body.token));
        }

        // Export routes
        if (pathname === '/api/v1/export/toolchains' && method === 'GET') {
          return sendJson(res, 200, { toolchains: probeExportToolchains(studioDb.paths.rootDir) });
        }
        const exportWebMatch = pathname.match(/^\/api\/v1\/projects\/([^/]+)\/export\/web$/);
        if (exportWebMatch && method === 'POST') {
          const projectId = decodeURIComponent(exportWebMatch[1]);
          return sendJson(res, 201, { exportResult: exportService.exportStandaloneWeb2D(projectId) });
        }

        const exportListMatch = pathname.match(/^\/api\/v1\/projects\/([^/]+)\/exports$/);
        if (exportListMatch && method === 'GET') {
          const projectId = decodeURIComponent(exportListMatch[1]);
          return sendJson(res, 200, { exports: exportService.listExports(projectId) });
        }

        throw new HttpError(404, `ไม่พบ API endpoint: ${method} ${pathname}`);
      }

      // Static frontend serving from dist/
      const cleanRel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const candidatePath = path.resolve(distDir, cleanRel);
      const distPrefix = distDir.endsWith(path.sep) ? distDir : distDir + path.sep;
      const targetFile =
        candidatePath.startsWith(distPrefix) && fs.existsSync(candidatePath) && fs.statSync(candidatePath).isFile()
          ? candidatePath
          : path.join(distDir, 'index.html');

      if (!fs.existsSync(targetFile)) {
        res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Frontend build not found. Run: npm.cmd run build');
        return;
      }

      const ext = path.extname(targetFile).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy':
          "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' data: blob:;",
      });
      fs.createReadStream(targetFile).pipe(res);
    } catch (err) {
      if (err instanceof HttpError) {
        return sendJson(res, err.statusCode, { error: err.message });
      }
      const msg = err instanceof Error ? err.message : 'Internal server error';
      studioDb.addLog('error', 'server', msg);
      return sendJson(res, 500, { error: msg });
    }
  });

  let closed = false;
  const shutdown = async () => {
    if (closed) return;
    closed = true;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    studioDb.close();
    if (options?.writePidFile !== false && fs.existsSync(runtimeFile)) {
      try {
        const current = JSON.parse(fs.readFileSync(runtimeFile, 'utf8')) as { serverPid?: number };
        if (current.serverPid === process.pid) {
          fs.unlinkSync(runtimeFile);
        }
      } catch {
        // ignore
      }
    }
  };

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        actualPort = addr.port;
      }
      resolve();
    });
  });

  if (options?.writePidFile !== false) {
    const existing = fs.existsSync(runtimeFile)
      ? (() => {
          try {
            return JSON.parse(fs.readFileSync(runtimeFile, 'utf8')) as Record<string, unknown>;
          } catch {
            return {};
          }
        })()
      : {};
    fs.writeFileSync(
      runtimeFile,
      JSON.stringify({ ...existing, serverPid: process.pid, port: actualPort, startedAt: new Date().toISOString() }, null, 2),
      'utf8'
    );
  }

  return { port: actualPort, host, close: shutdown };
}

// Run directly when executed as main entry point
const isMain = process.argv[1] && path.resolve(process.argv[1]).endsWith(`${path.sep}index.js`);
if (isMain) {
  startStudioServer()
    .then((handle) => {
      console.log(`[POP AI GAME STUDIO] Local server listening at http://${handle.host}:${handle.port}`);
      const onSignal = () => {
        void handle.close().then(() => process.exit(0));
      };
      process.on('SIGINT', onSignal);
      process.on('SIGTERM', onSignal);
    })
    .catch((err) => {
      console.error('[POP AI GAME STUDIO] Failed to start server:', err);
      process.exit(1);
    });
}
