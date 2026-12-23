import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  applyAtmosphereToEnvironment3D,
  generateWorldIntoScene,
} from '../../src/modules/world-studio/worldGenerator.js';
import { applyAiProposal, previewAiProposal } from '../../src/shared/ai/aiPatchEngine.js';
import {
  McpToolCallResult,
  McpToolDefinition,
  PermissionScope,
} from '../../src/shared/ai/gatewayContracts.js';
import { BUILTIN_2D_ASSETS } from '../../src/shared/assets/builtinAssets.js';
import { BUILTIN_3D_MODELS } from '../../src/shared/assets/builtinModels3d.js';
import { BUILTIN_AUDIO_ASSETS } from '../../src/shared/assets/builtinAudio.js';
import { runPreBuildReadinessCheck } from '../../src/shared/export/preBuildValidator.js';
import {
  LOGIC_RULE_TEMPLATES,
  createLogicRuntimeState,
  dispatchLogicEvent,
  validateVisualLogic,
} from '../../src/shared/logic/visualLogicEngine.js';
import {
  GAME_MODULE_CATALOG,
  installModuleWithDependencies,
  uninstallModuleSafely,
} from '../../src/shared/modules/moduleCatalog.js';
import {
  EntityKindSchema,
  GameProject,
  LogicActionTypeSchema,
  LogicEventTypeSchema,
  SceneEntity,
  makeStableId,
  wouldCreateParentCycle,
} from '../../src/shared/schema/projectSchema.js';
import type { StudioDatabase } from '../db/sqliteDb.js';
import { HttpError, assertSafeId } from '../security/pathGuard.js';
import type { AssetService } from './assetService.js';
import type { BackupService } from './backupService.js';
import type { ConcurrencyLockService } from './concurrencyLockService.js';
import type { ExportService } from './exportService.js';
import type { AuthenticatedAgentContext, GatewayAuthService } from './gatewayAuthService.js';
import type { ProjectService } from './projectService.js';
import type { SystemService } from './systemService.js';
import { probeExportToolchains } from './toolchainProbeService.js';
import type { VisualInspectionService } from './visualInspectionService.js';
import type { ImageToWorldService } from './imageToWorldService.js';
import type { UniversalImageService } from './universalImageService.js';
import type { OneClickPipelineService } from './oneClickPipelineService.js';
import type { AutoRefinementService } from './autoRefinementService.js';
import type { NaturalEditService } from './naturalEditService.js';
import { probeHardwareProfile } from './hardwareProbeService.js';
import { probeAllAssetAdapters } from './assetAdapterService.js';
import { decodeImageBufferToRgba } from './imageDecoderService.js';
import { analyzeImageToUiScreen } from '../../src/shared/ui/imageToUiAnalyzer.js';
import { SUPPORTED_GAMEPLAY_GENRES, applyAutoGameplay, type SupportedGameplayGenre } from '../../src/shared/gameplay/autoGameplayGenerator.js';
import { runVisualQualityAudit } from '../../src/shared/audit/visualQualityAudit.js';
import { getStudioVersion } from './appVersion.js';
import { VFX_PRESET_CATALOG, findVfxPresetSummary } from '../../src/shared/vfx/vfxPresetCatalog.js';

export interface StudioToolContext {
  auth: AuthenticatedAgentContext;
  transport: 'mcp_stdio' | 'mcp_http' | 'local_api' | 'cli' | 'ui';
}

interface InternalToolEntry {
  def: McpToolDefinition;
  zodSchema: z.ZodType;
  extractProjectId?: (args: Record<string, unknown>) => string | undefined;
  handler: (args: Record<string, unknown>, ctx: StudioToolContext) => Promise<unknown> | unknown;
}

function getActiveScene(project: GameProject, sceneId?: string) {
  const targetId = sceneId || project.activeSceneId;
  const scene = project.scenes.find((s) => s.id === targetId);
  if (!scene) {
    throw new HttpError(404, `ไม่พบฉาก ${targetId} ในโปรเจกต์ ${project.id}`);
  }
  return scene;
}

function saveWithConcurrency(
  deps: {
    lockService: ConcurrencyLockService;
    projectService: ProjectService;
    backupService: BackupService;
  },
  projectId: string,
  agentId: string,
  project: GameProject,
  options?: { expectedRevision?: number; sceneId?: string; entityId?: string; createCheckpointLabel?: string }
): { project: GameProject; revision: number } {
  deps.lockService.assertCanMutate(projectId, agentId, {
    sceneId: options?.sceneId,
    entityId: options?.entityId,
    expectedRevision: options?.expectedRevision,
  });
  if (options?.createCheckpointLabel) {
    deps.backupService.createBackup(projectId, options.createCheckpointLabel, 'checkpoint');
  }
  const saved = deps.projectService.saveProject(projectId, project, {
    expectedRevision: options?.expectedRevision,
    skipAutoBackup: Boolean(options?.createCheckpointLabel),
  });
  const revision = deps.projectService.getProjectRevision(projectId);
  return { project: saved, revision };
}

export class StudioToolRegistry {
  private readonly tools = new Map<string, InternalToolEntry>();

  constructor(
    private readonly deps: {
      studioDb: StudioDatabase;
      projectService: ProjectService;
      backupService: BackupService;
      assetService: AssetService;
      exportService: ExportService;
      systemService: SystemService;
      authService: GatewayAuthService;
      lockService: ConcurrencyLockService;
      visualService: VisualInspectionService;
      imageToWorldService: ImageToWorldService;
      universalImageService?: UniversalImageService;
      oneClickPipelineService?: OneClickPipelineService;
      autoRefinementService?: AutoRefinementService;
      naturalEditService?: NaturalEditService;
    }
  ) {
    this.registerAllTools();
  }

  private register(
    name: string,
    category: string,
    description: string,
    requiredScope: PermissionScope,
    mutating: boolean,
    inputSchema: Record<string, unknown>,
    zodSchema: z.ZodType,
    handler: InternalToolEntry['handler'],
    extractProjectId?: (args: Record<string, unknown>) => string | undefined
  ) {
    this.tools.set(name, {
      def: { name, category, description, requiredScope, mutating, inputSchema },
      zodSchema,
      extractProjectId: extractProjectId ?? ((a) => (typeof a.projectId === 'string' ? a.projectId : undefined)),
      handler,
    });
  }

  listDefinitions(): McpToolDefinition[] {
    return Array.from(this.tools.values()).map((t) => t.def);
  }

  async invoke(
    toolName: string,
    rawArgs: Record<string, unknown>,
    ctx: StudioToolContext
  ): Promise<McpToolCallResult> {
    const start = Date.now();
    const entry = this.tools.get(toolName);
    if (!entry) {
      return {
        ok: false,
        toolName,
        error: `ไม่พบเครื่องมือ ${toolName}`,
        errorCode: 'TOOL_NOT_FOUND',
        durationMs: Date.now() - start,
      };
    }

    const projectId = entry.extractProjectId ? entry.extractProjectId(rawArgs) : undefined;
    try {
      this.deps.authService.assertPermission(ctx.auth, entry.def.requiredScope, projectId);
      const parsed = entry.zodSchema.safeParse(rawArgs ?? {});
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw new HttpError(400, `พารามิเตอร์ไม่ถูกต้อง (${issue?.path.join('.') || 'root'}): ${issue?.message}`);
      }

      const result = await entry.handler(parsed.data as Record<string, unknown>, ctx);
      const durationMs = Date.now() - start;

      this.deps.authService.recordAudit({
        agentId: ctx.auth.agentId,
        transport: ctx.transport,
        action: 'tool_call',
        toolName,
        projectId: projectId ?? null,
        status: 'ok',
        detail: `Tool ${toolName} succeeded`,
        durationMs,
      });

      // Extract image payload if visual capture returned base64
      if (result && typeof result === 'object' && 'dataBase64' in result && (result as { dataBase64?: string }).dataBase64) {
        const cap = result as { dataBase64: string; mimeType: string; filePath: string; width: number; height: number; view: string };
        const { dataBase64, ...rest } = cap;
        return {
          ok: true,
          toolName,
          data: rest,
          images: [{ mimeType: cap.mimeType, dataBase64, path: cap.filePath, caption: `Real ${cap.view} screenshot (${cap.width}x${cap.height})` }],
          durationMs,
        };
      }

      return { ok: true, toolName, data: result, durationMs };
    } catch (err) {
      const durationMs = Date.now() - start;
      const status = err instanceof HttpError ? err.statusCode : 500;
      const msg = err instanceof Error ? err.message : 'Tool execution error';
      const auditStatus = status === 409 ? 'conflict' : status === 401 || status === 403 ? 'denied' : 'error';

      this.deps.authService.recordAudit({
        agentId: ctx.auth.agentId,
        transport: ctx.transport,
        action: 'tool_call',
        toolName,
        projectId: projectId ?? null,
        status: auditStatus,
        detail: msg,
        durationMs,
      });

      return {
        ok: false,
        toolName,
        error: msg,
        errorCode: status === 409 ? 'CONFLICT' : status === 403 ? 'FORBIDDEN' : status === 400 ? 'BAD_ARGS' : 'ERROR',
        durationMs,
      };
    }
  }

  private registerAllTools(): void {
    const emptyObj = { type: 'object', properties: {} };
    const idSchema = z.string().min(3).max(80);
    const revSchema = z.number().int().min(1).optional();

    // 1. STUDIO MANAGEMENT
    this.register('studio_status', 'studio', 'Check Studio health, SQLite WAL mode, memory, disk free space, and active locks.', 'read', false, emptyObj, z.object({}), () => ({
      health: this.deps.systemService.getHealthReport(),
      activeLocks: this.deps.lockService.listLocks().length,
      toolCount: this.tools.size,
    }));

    this.register('studio_version', 'studio', 'Get POP AI GAME STUDIO version and supported schema version.', 'read', false, emptyObj, z.object({}), () => {
      const h = this.deps.systemService.getHealthReport();
      return { studioVersion: h.studioVersion, schemaVersion: h.schemaVersion, capabilitiesVersion: getStudioVersion() };
    });

    this.register('studio_capabilities', 'studio', 'List supported engines, tool categories, and platform export readiness.', 'read', false, emptyObj, z.object({}), () => ({
      engines: ['phaser-3.90-2d', 'threejs-0.187-rapier-3d'],
      transports: ['mcp_stdio', 'mcp_streamable_http', 'local_api_rest', 'windows_cli'],
      platforms: probeExportToolchains(this.deps.studioDb.paths.rootDir),
      categories: ['studio', 'project', 'scene', 'world', 'image_to_world', 'asset', 'modules', 'visual_logic', 'ui', 'playtest', 'visual', 'build', 'collaboration'],
    }));

    this.register('studio_active_project', 'studio', 'Get the most recently updated project and active locks.', 'read', false, emptyObj, z.object({}), (_args, ctx) => {
      const projects = this.deps.projectService.listProjects().filter(
        (p) => ctx.auth.allowedProjects.includes('*') || ctx.auth.allowedProjects.includes(p.id)
      );
      const latest = projects[0] ?? null;
      return {
        latestProject: latest,
        revision: latest ? this.deps.projectService.getProjectRevision(latest.id) : null,
        locks: latest ? this.deps.lockService.listLocks(latest.id) : [],
      };
    });

    // 2. PROJECT MANAGEMENT & TOKEN-SAVING SUMMARIES
    this.register(
      'project_list',
      'project',
      'List available Studio projects with pagination (token-saving).',
      'read',
      false,
      { type: 'object', properties: { offset: { type: 'number' }, limit: { type: 'number' } } },
      z.object({ offset: z.number().int().min(0).default(0), limit: z.number().int().min(1).max(50).default(20) }),
      (args, ctx) => {
        const all = this.deps.projectService.listProjects().filter((p) =>
          ctx.auth.allowedProjects.includes('*') || ctx.auth.allowedProjects.includes(p.id)
        );
        const offset = Number(args.offset ?? 0);
        const limit = Number(args.limit ?? 20);
        const slice = all.slice(offset, offset + limit).map((p) => ({
          ...p,
          revision: this.deps.projectService.getProjectRevision(p.id),
        }));
        return { total: all.length, offset, limit, projects: slice };
      }
    );

    this.register(
      'project_open',
      'project',
      'Open a project by ID and return compact metadata, revision, and active scene info.',
      'read',
      false,
      { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' } } },
      z.object({ projectId: idSchema }),
      (args) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        return {
          projectId: project.id,
          name: project.name,
          dimension: project.dimension,
          activeSceneId: project.activeSceneId,
          revision: this.deps.projectService.getProjectRevision(project.id),
          sceneCount: project.scenes.length,
        };
      }
    );

    this.register(
      'project_create',
      'project',
      'Create a new 2D, 2.5D, or 3D project from a template or empty starter.',
      'edit',
      true,
      {
        type: 'object',
        required: ['name'],
        properties: {
          name: { type: 'string' },
          dimension: { type: 'string', enum: ['2D', '2.5D', '3D'] },
          templateId: { type: 'string' },
          genre: { type: 'string' },
        },
      },
      z.object({
        name: z.string().min(1).max(100),
        dimension: z.enum(['2D', '2.5D', '3D']).default('2D'),
        templateId: z.string().max(80).default('tpl_empty_2d'),
        genre: z.string().max(60).optional(),
      }),
      (args) => {
        const project = this.deps.projectService.createProject({
          name: String(args.name),
          dimension: args.dimension as '2D' | '2.5D' | '3D',
          templateId: String(args.templateId),
          genre: args.genre ? String(args.genre) : undefined,
        });
        return {
          projectId: project.id,
          name: project.name,
          dimension: project.dimension,
          activeSceneId: project.activeSceneId,
          revision: this.deps.projectService.getProjectRevision(project.id),
        };
      }
    );

    this.register(
      'project_summary',
      'project',
      'Get compact token-saving project summary (scenes, entity counts, modules, variables, revision) without full JSON.',
      'read',
      false,
      { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' } } },
      z.object({ projectId: idSchema }),
      (args) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        return {
          id: project.id,
          name: project.name,
          dimension: project.dimension,
          genre: project.genre,
          revision: this.deps.projectService.getProjectRevision(project.id),
          activeSceneId: project.activeSceneId,
          scenes: project.scenes.map((s) => ({
            id: s.id,
            name: s.name,
            dimension: s.dimension,
            entityCount: s.entities.length,
            hasTerrain: Boolean(s.terrain3d),
            hasTilemap: Boolean(s.tilemap2d),
            atmosphere: s.worldAtmosphere,
          })),
          enabledModules: project.modules.filter((m) => m.enabled).map((m) => m.moduleKey),
          counts: {
            assets: project.assets.length,
            characters: project.characters.length,
            items: project.dataTables.items.length,
            quests: project.dataTables.quests.length,
            npcs: project.dataTables.npcs.length,
            pets: project.dataTables.pets.length,
            logicVariables: project.visualLogic.variables.length,
            logicRules: project.visualLogic.rules.length,
            uiScreens: project.uiLayout.screens.length,
          },
          locks: this.deps.lockService.listLocks(project.id),
        };
      }
    );

    this.register(
      'project_read_section',
      'project',
      'Read only a specific section of a project with optional pagination to minimize tokens.',
      'read',
      false,
      {
        type: 'object',
        required: ['projectId', 'section'],
        properties: {
          projectId: { type: 'string' },
          section: { type: 'string', enum: ['scenes', 'entities', 'assets', 'modules', 'dataTables', 'visualLogic', 'uiScreens', 'characters'] },
          sceneId: { type: 'string' },
          offset: { type: 'number' },
          limit: { type: 'number' },
        },
      },
      z.object({
        projectId: idSchema,
        section: z.enum(['scenes', 'entities', 'assets', 'modules', 'dataTables', 'visualLogic', 'uiScreens', 'characters']),
        sceneId: z.string().optional(),
        offset: z.number().int().min(0).default(0),
        limit: z.number().int().min(1).max(100).default(25),
      }),
      (args) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const offset = Number(args.offset ?? 0);
        const limit = Number(args.limit ?? 25);
        const revision = this.deps.projectService.getProjectRevision(project.id);
        switch (args.section) {
          case 'scenes':
            return { revision, scenes: project.scenes.slice(offset, offset + limit).map((s) => ({ id: s.id, name: s.name, dimension: s.dimension, entityCount: s.entities.length })) };
          case 'entities': {
            const scene = getActiveScene(project, args.sceneId ? String(args.sceneId) : undefined);
            return { revision, sceneId: scene.id, total: scene.entities.length, entities: scene.entities.slice(offset, offset + limit) };
          }
          case 'assets':
            return { revision, total: project.assets.length, assets: project.assets.slice(offset, offset + limit) };
          case 'modules':
            return { revision, modules: project.modules };
          case 'dataTables':
            return { revision, dataTables: project.dataTables };
          case 'visualLogic':
            return { revision, visualLogic: project.visualLogic };
          case 'uiScreens':
            return { revision, screens: project.uiLayout.screens };
          case 'characters':
            return { revision, characters: project.characters };
        }
      }
    );

    this.register(
      'project_duplicate',
      'project',
      'Clone an existing project safely into a new project ID.',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'newName'], properties: { projectId: { type: 'string' }, newName: { type: 'string' } } },
      z.object({ projectId: idSchema, newName: z.string().min(1).max(100) }),
      (args) => {
        const src = this.deps.projectService.openProject(String(args.projectId));
        const created = this.deps.projectService.createProject({
          name: String(args.newName),
          dimension: src.dimension,
          templateId: src.templateId,
          genre: src.genre,
        });
        const cloned: GameProject = {
          ...structuredClone(src),
          id: created.id,
          name: created.name,
          slug: created.slug,
          createdAt: created.createdAt,
          updatedAt: new Date().toISOString(),
        };
        const saved = this.deps.projectService.saveProject(created.id, cloned, { skipAutoBackup: true });
        return { projectId: saved.id, name: saved.name, revision: this.deps.projectService.getProjectRevision(saved.id) };
      }
    );

    this.register(
      'project_backup',
      'project',
      'Create a SHA-256 verified backup checkpoint for a project.',
      'backup',
      true,
      { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' }, label: { type: 'string' } } },
      z.object({ projectId: idSchema, label: z.string().max(120).default('AI Gateway Checkpoint') }),
      (args) => ({
        backup: this.deps.backupService.createBackup(String(args.projectId), String(args.label), 'checkpoint'),
      })
    );

    this.register(
      'project_restore',
      'project',
      'Restore a project from a verified backup ID (automatically creates a pre-restore safety backup).',
      'restore',
      true,
      { type: 'object', required: ['projectId', 'backupId'], properties: { projectId: { type: 'string' }, backupId: { type: 'string' } } },
      z.object({ projectId: idSchema, backupId: idSchema }),
      (args, ctx) => {
        this.deps.lockService.assertCanMutate(String(args.projectId), ctx.auth.agentId);
        return {
          restore: this.deps.backupService.restoreBackup(String(args.projectId), String(args.backupId)),
        };
      }
    );

    // 3. SCENE EDITOR TOOLS
    this.register(
      'scene_list',
      'scene',
      'List all scenes in a project.',
      'read',
      false,
      { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' } } },
      z.object({ projectId: idSchema }),
      (args) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        return {
          activeSceneId: project.activeSceneId,
          scenes: project.scenes.map((s) => ({ id: s.id, name: s.name, dimension: s.dimension, entityCount: s.entities.length })),
        };
      }
    );

    this.register(
      'scene_create',
      'scene',
      'Create a new scene inside a project (with optional dimension, world size, gravity, colors, audio) and optionally activate it.',
      'edit',
      true,
      {
        type: 'object',
        required: ['projectId', 'name'],
        properties: {
          projectId: { type: 'string' },
          name: { type: 'string' },
          dimension: { type: 'string', enum: ['2D', '2.5D', '3D'] },
          worldWidth: { type: 'number' },
          worldHeight: { type: 'number' },
          gravity: { type: 'number' },
          backgroundColor: { type: 'string' },
          ambientColor: { type: 'string' },
          gridSize: { type: 'number' },
          audio: { type: 'object' },
          activate: { type: 'boolean' },
          expectedRevision: { type: 'number' },
        },
      },
      z.object({
        projectId: idSchema,
        name: z.string().min(1).max(80),
        dimension: z.enum(['2D', '2.5D', '3D']).optional(),
        worldWidth: z.number().int().min(40).max(8192).default(1600),
        worldHeight: z.number().int().min(40).max(8192).default(1000),
        gravity: z.number().finite().default(0),
        backgroundColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#101628'),
        ambientColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#101628'),
        gridSize: z.number().int().min(1).max(128).default(32),
        audio: z.record(z.string(), z.unknown()).optional(),
        activate: z.boolean().default(true),
        expectedRevision: revSchema,
      }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const sceneId = makeStableId('scn');
        const dim = (args.dimension as GameProject['dimension'] | undefined) ?? project.dimension;
        project.scenes.push({
          id: sceneId,
          name: String(args.name),
          dimension: dim,
          ambientColor: String(args.ambientColor),
          backgroundColor: String(args.backgroundColor),
          worldWidth: Number(args.worldWidth),
          worldHeight: Number(args.worldHeight),
          gridSize: Number(args.gridSize),
          snapToGrid: true,
          showGrid: true,
          gravity: Number(args.gravity),
          ...(dim === '3D'
            ? {
                environment3d: {
                  skyColor: '#1E293B',
                  horizonColor: '#0F172A',
                  fogEnabled: false,
                  fogColor: '#1E293B',
                  fogNear: 28,
                  fogFar: 120,
                  ambientColor: '#CBD5E1',
                  ambientIntensity: 0.7,
                  sunColor: '#FEF3C7',
                  sunIntensity: 1.2,
                  sunPosition: { x: 24, y: 38, z: 18 },
                  shadowsEnabled: true,
                  waterEnabled: false,
                  waterLevel: -0.35,
                },
              }
            : {}),
          ...(args.audio ? { audio: args.audio as GameProject['scenes'][number]['audio'] } : {}),
          worldAtmosphere: { timeOfDay: 'day', weather: 'clear', weatherIntensity: 0 },
          groups: [],
          entities: [],
        });
        if (args.activate) project.activeSceneId = sceneId;
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, project, { expectedRevision: args.expectedRevision as number | undefined });
        return { sceneId, dimension: dim, activeSceneId: saved.project.activeSceneId, revision: saved.revision };
      }
    );

    this.register(
      'scene_open',
      'scene',
      'Switch the active scene in a project.',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'sceneId'], properties: { projectId: { type: 'string' }, sceneId: { type: 'string' }, expectedRevision: { type: 'number' } } },
      z.object({ projectId: idSchema, sceneId: idSchema, expectedRevision: revSchema }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const scene = getActiveScene(project, String(args.sceneId));
        project.activeSceneId = scene.id;
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, project, { expectedRevision: args.expectedRevision as number | undefined });
        return { activeSceneId: saved.project.activeSceneId, revision: saved.revision };
      }
    );

    this.register(
      'scene_hierarchy',
      'scene',
      'Read compact entity hierarchy of a scene (id, name, kind, parentId, position, visible) with pagination.',
      'read',
      false,
      { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' }, sceneId: { type: 'string' }, offset: { type: 'number' }, limit: { type: 'number' } } },
      z.object({ projectId: idSchema, sceneId: z.string().optional(), offset: z.number().int().min(0).default(0), limit: z.number().int().min(1).max(100).default(50) }),
      (args) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const scene = getActiveScene(project, args.sceneId ? String(args.sceneId) : undefined);
        const offset = Number(args.offset ?? 0);
        const limit = Number(args.limit ?? 50);
        return {
          sceneId: scene.id,
          sceneName: scene.name,
          revision: this.deps.projectService.getProjectRevision(project.id),
          totalEntities: scene.entities.length,
          entities: scene.entities.slice(offset, offset + limit).map((e) => ({
            id: e.id,
            name: e.name,
            kind: e.kind,
            tag: e.tag,
            parentId: e.parentId,
            groupId: e.groupId,
            position: e.position,
            visible: e.visible,
          })),
        };
      }
    );

    this.register(
      'entity_get',
      'scene',
      'Read complete data and components of a single entity by ID.',
      'read',
      false,
      { type: 'object', required: ['projectId', 'entityId'], properties: { projectId: { type: 'string' }, sceneId: { type: 'string' }, entityId: { type: 'string' } } },
      z.object({ projectId: idSchema, sceneId: z.string().optional(), entityId: idSchema }),
      (args) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const scene = getActiveScene(project, args.sceneId ? String(args.sceneId) : undefined);
        const entity = scene.entities.find((e) => e.id === args.entityId);
        if (!entity) throw new HttpError(404, `ไม่พบวัตถุ ${args.entityId}`);
        return { sceneId: scene.id, revision: this.deps.projectService.getProjectRevision(project.id), entity };
      }
    );

    this.register(
      'entity_add',
      'scene',
      'Add a new 2D or 3D entity (player, npc, enemy, coin, platform, mesh3d, light, etc.) into a scene.',
      'edit',
      true,
      {
        type: 'object',
        required: ['projectId', 'name', 'kind'],
        properties: {
          projectId: { type: 'string' },
          sceneId: { type: 'string' },
          name: { type: 'string' },
          kind: { type: 'string' },
          position: { type: 'object' },
          scale: { type: 'object' },
          components: { type: 'object' },
          expectedRevision: { type: 'number' },
        },
      },
      z.object({
        projectId: idSchema,
        sceneId: z.string().optional(),
        name: z.string().min(1).max(120),
        kind: EntityKindSchema.default('sprite'),
        tag: z.string().max(60).default('Untagged'),
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#3B82F6'),
        width: z.number().positive().default(48),
        height: z.number().positive().default(48),
        zIndex: z.number().int().optional(),
        visible: z.boolean().default(true),
        locked: z.boolean().default(false),
        parentId: z.string().nullable().default(null),
        groupId: z.string().nullable().default(null),
        position: z.object({ x: z.number().finite(), y: z.number().finite(), z: z.number().finite().default(0) }).default({ x: 320, y: 240, z: 0 }),
        rotation: z.object({ x: z.number().finite().default(0), y: z.number().finite().default(0), z: z.number().finite().default(0) }).default({ x: 0, y: 0, z: 0 }),
        scale: z.object({ x: z.number().finite(), y: z.number().finite(), z: z.number().finite().default(1) }).default({ x: 1, y: 1, z: 1 }),
        components: z.record(z.string(), z.unknown()).optional(),
        properties: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
        expectedRevision: revSchema,
      }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const scene = getActiveScene(project, args.sceneId ? String(args.sceneId) : undefined);
        const entityId = makeStableId('ent');
        const newEntity: SceneEntity = {
          id: entityId,
          name: String(args.name),
          kind: args.kind as SceneEntity['kind'],
          tag: String(args.tag ?? 'Untagged'),
          color: String(args.color ?? '#3B82F6'),
          width: Number(args.width ?? 48),
          height: Number(args.height ?? 48),
          zIndex: typeof args.zIndex === 'number' ? args.zIndex : 10 + scene.entities.length,
          visible: Boolean(args.visible ?? true),
          locked: Boolean(args.locked ?? false),
          parentId: (args.parentId as string | null) ?? null,
          groupId: (args.groupId as string | null) ?? null,
          position: args.position as SceneEntity['position'],
          rotation: (args.rotation ?? { x: 0, y: 0, z: 0 }) as SceneEntity['rotation'],
          scale: args.scale as SceneEntity['scale'],
          components: (args.components ?? {}) as SceneEntity['components'],
          properties: (args.properties ?? {}) as SceneEntity['properties'],
        };
        scene.entities.push(newEntity);
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, project, {
          sceneId: scene.id,
          expectedRevision: args.expectedRevision as number | undefined,
        });
        return { entityId, sceneId: scene.id, revision: saved.revision };
      }
    );

    this.register(
      'entity_transform',
      'scene',
      'Move, rotate, scale, toggle visibility/lock, or change layer order of an entity.',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'entityId'], properties: { projectId: { type: 'string' }, sceneId: { type: 'string' }, entityId: { type: 'string' }, position: { type: 'object' }, rotation: { type: 'object' }, scale: { type: 'object' }, visible: { type: 'boolean' }, expectedRevision: { type: 'number' } } },
      z.object({
        projectId: idSchema,
        sceneId: z.string().optional(),
        entityId: idSchema,
        name: z.string().min(1).max(120).optional(),
        tag: z.string().min(1).max(60).optional(),
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        width: z.number().positive().optional(),
        height: z.number().positive().optional(),
        zIndex: z.number().int().optional(),
        position: z.object({ x: z.number().finite(), y: z.number().finite(), z: z.number().finite() }).optional(),
        rotation: z.object({ x: z.number().finite(), y: z.number().finite(), z: z.number().finite() }).optional(),
        scale: z.object({ x: z.number().finite(), y: z.number().finite(), z: z.number().finite() }).optional(),
        visible: z.boolean().optional(),
        locked: z.boolean().optional(),
        properties: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
        expectedRevision: revSchema,
      }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const scene = getActiveScene(project, args.sceneId ? String(args.sceneId) : undefined);
        const entity = scene.entities.find((e) => e.id === args.entityId);
        if (!entity) throw new HttpError(404, `ไม่พบวัตถุ ${args.entityId}`);
        if (typeof args.name === 'string') entity.name = args.name;
        if (typeof args.tag === 'string') entity.tag = args.tag;
        if (typeof args.color === 'string') entity.color = args.color;
        if (typeof args.width === 'number') entity.width = args.width;
        if (typeof args.height === 'number') entity.height = args.height;
        if (typeof args.zIndex === 'number') entity.zIndex = args.zIndex;
        if (args.position) entity.position = args.position as SceneEntity['position'];
        if (args.rotation) entity.rotation = args.rotation as SceneEntity['rotation'];
        if (args.scale) entity.scale = args.scale as SceneEntity['scale'];
        if (typeof args.visible === 'boolean') entity.visible = args.visible;
        if (typeof args.locked === 'boolean') entity.locked = args.locked;
        if (args.properties) entity.properties = { ...entity.properties, ...(args.properties as SceneEntity['properties']) };
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, project, {
          sceneId: scene.id,
          entityId: entity.id,
          expectedRevision: args.expectedRevision as number | undefined,
        });
        return { entityId: entity.id, position: entity.position, revision: saved.revision };
      }
    );

    this.register(
      'entity_duplicate',
      'scene',
      'Duplicate an entity with optional position offset.',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'entityId'], properties: { projectId: { type: 'string' }, entityId: { type: 'string' }, offsetX: { type: 'number' }, offsetY: { type: 'number' }, expectedRevision: { type: 'number' } } },
      z.object({ projectId: idSchema, sceneId: z.string().optional(), entityId: idSchema, offsetX: z.number().default(32), offsetY: z.number().default(0), expectedRevision: revSchema }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const scene = getActiveScene(project, args.sceneId ? String(args.sceneId) : undefined);
        const source = scene.entities.find((e) => e.id === args.entityId);
        if (!source) throw new HttpError(404, `ไม่พบวัตถุ ${args.entityId}`);
        const copy: SceneEntity = {
          ...structuredClone(source),
          id: makeStableId('ent'),
          name: `${source.name} (Copy)`,
          position: { x: source.position.x + Number(args.offsetX), y: source.position.y + Number(args.offsetY), z: source.position.z },
        };
        scene.entities.push(copy);
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, project, { sceneId: scene.id, expectedRevision: args.expectedRevision as number | undefined });
        return { newEntityId: copy.id, revision: saved.revision };
      }
    );

    this.register(
      'entity_update_component',
      'scene',
      'Merge or attach components (spriteRenderer, physicsBody, collider, playerController, collectible, winCondition, meshRenderer, etc.) on an entity.',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'entityId', 'components'], properties: { projectId: { type: 'string' }, entityId: { type: 'string' }, components: { type: 'object' }, expectedRevision: { type: 'number' } } },
      z.object({ projectId: idSchema, sceneId: z.string().optional(), entityId: idSchema, components: z.record(z.string(), z.unknown()), expectedRevision: revSchema }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const scene = getActiveScene(project, args.sceneId ? String(args.sceneId) : undefined);
        const entity = scene.entities.find((e) => e.id === args.entityId);
        if (!entity) throw new HttpError(404, `ไม่พบวัตถุ ${args.entityId}`);
        entity.components = { ...entity.components, ...(args.components as SceneEntity['components']) };
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, project, { sceneId: scene.id, entityId: entity.id, expectedRevision: args.expectedRevision as number | undefined });
        return { entityId: entity.id, components: entity.components, revision: saved.revision };
      }
    );

    this.register(
      'entity_set_parent_or_group',
      'scene',
      'Set parentId (with cycle prevention) or groupId on an entity.',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'entityId'], properties: { projectId: { type: 'string' }, entityId: { type: 'string' }, parentId: { type: ['string', 'null'] }, groupId: { type: ['string', 'null'] }, expectedRevision: { type: 'number' } } },
      z.object({ projectId: idSchema, sceneId: z.string().optional(), entityId: idSchema, parentId: z.string().nullable().optional(), groupId: z.string().nullable().optional(), expectedRevision: revSchema }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const scene = getActiveScene(project, args.sceneId ? String(args.sceneId) : undefined);
        const entity = scene.entities.find((e) => e.id === args.entityId);
        if (!entity) throw new HttpError(404, `ไม่พบวัตถุ ${args.entityId}`);
        if (args.parentId !== undefined) {
          if (args.parentId && wouldCreateParentCycle(scene.entities, entity.id, String(args.parentId))) {
            throw new HttpError(400, 'ไม่สามารถตั้ง Parent แบบวนซ้ำ (Parent Cycle) ได้');
          }
          entity.parentId = args.parentId ? String(args.parentId) : null;
        }
        if (args.groupId !== undefined) {
          entity.groupId = args.groupId ? String(args.groupId) : null;
        }
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, project, { sceneId: scene.id, entityId: entity.id, expectedRevision: args.expectedRevision as number | undefined });
        return { entityId: entity.id, parentId: entity.parentId, groupId: entity.groupId, revision: saved.revision };
      }
    );

    this.register(
      'entity_update_material_lighting',
      'scene',
      'Update 3D material properties (color, roughness, metalness) or Light properties on an entity.',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'entityId'], properties: { projectId: { type: 'string' }, entityId: { type: 'string' }, color: { type: 'string' }, roughness: { type: 'number' }, metalness: { type: 'number' }, lightIntensity: { type: 'number' }, expectedRevision: { type: 'number' } } },
      z.object({
        projectId: idSchema,
        sceneId: z.string().optional(),
        entityId: idSchema,
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        roughness: z.number().min(0).max(1).optional(),
        metalness: z.number().min(0).max(1).optional(),
        lightIntensity: z.number().min(0).max(20).optional(),
        expectedRevision: revSchema,
      }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const scene = getActiveScene(project, args.sceneId ? String(args.sceneId) : undefined);
        const entity = scene.entities.find((e) => e.id === args.entityId);
        if (!entity) throw new HttpError(404, `ไม่พบวัตถุ ${args.entityId}`);
        if (entity.components.material3d || entity.components.meshRenderer) {
          entity.components.material3d = {
            color: typeof args.color === 'string' ? args.color : (entity.components.material3d?.color ?? '#94A3B8'),
            metalness: typeof args.metalness === 'number' ? args.metalness : (entity.components.material3d?.metalness ?? 0.15),
            roughness: typeof args.roughness === 'number' ? args.roughness : (entity.components.material3d?.roughness ?? 0.65),
            emissive: entity.components.material3d?.emissive ?? '#000000',
            emissiveIntensity: entity.components.material3d?.emissiveIntensity ?? 0,
            opacity: entity.components.material3d?.opacity ?? 1,
          };
        }
        if (entity.components.light3d && typeof args.lightIntensity === 'number') {
          entity.components.light3d.intensity = args.lightIntensity;
          if (args.color) entity.components.light3d.color = String(args.color);
        }
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, project, { sceneId: scene.id, entityId: entity.id, expectedRevision: args.expectedRevision as number | undefined });
        return { entityId: entity.id, revision: saved.revision };
      }
    );

    this.register(
      'entity_delete',
      'scene',
      'Delete an entity from a scene (auto-creates a backup checkpoint first for safety).',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'entityId'], properties: { projectId: { type: 'string' }, sceneId: { type: 'string' }, entityId: { type: 'string' }, expectedRevision: { type: 'number' } } },
      z.object({ projectId: idSchema, sceneId: z.string().optional(), entityId: idSchema, expectedRevision: revSchema }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const scene = getActiveScene(project, args.sceneId ? String(args.sceneId) : undefined);
        const before = scene.entities.length;
        scene.entities = scene.entities.filter((e) => e.id !== args.entityId);
        if (scene.entities.length === before) throw new HttpError(404, `ไม่พบวัตถุ ${args.entityId}`);
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, project, {
          sceneId: scene.id,
          entityId: String(args.entityId),
          expectedRevision: args.expectedRevision as number | undefined,
          createCheckpointLabel: `ก่อนลบวัตถุ ${args.entityId}`,
        });
        return { deletedEntityId: args.entityId, remainingEntities: scene.entities.length, revision: saved.revision };
      }
    );

    // 4. WORLD STUDIO
    this.register(
      'world_generate',
      'world',
      'Generate procedural 2D tilemap or 3D heightmap terrain + biome props (forest, village, dungeon, desert, snow) with seed.',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'biome'], properties: { projectId: { type: 'string' }, sceneId: { type: 'string' }, biome: { type: 'string', enum: ['forest', 'village', 'dungeon', 'desert', 'snow'] }, size: { type: 'string', enum: ['small', 'medium', 'large'] }, seed: { type: 'number' }, timeOfDay: { type: 'string', enum: ['dawn', 'day', 'sunset', 'night'] }, weather: { type: 'string', enum: ['clear', 'rain', 'snow', 'mist'] }, keepExisting: { type: 'boolean' }, expectedRevision: { type: 'number' } } },
      z.object({
        projectId: idSchema,
        sceneId: z.string().optional(),
        biome: z.enum(['forest', 'village', 'dungeon', 'desert', 'snow']).default('village'),
        size: z.enum(['small', 'medium', 'large']).default('small'),
        seed: z.number().int().default(12345),
        dimension: z.enum(['2D', '2.5D', '3D']).optional(),
        bgmUrl: z.string().max(260).optional(),
        timeOfDay: z.enum(['dawn', 'day', 'sunset', 'night']).default('day'),
        weather: z.enum(['clear', 'rain', 'snow', 'mist']).default('clear'),
        keepExisting: z.boolean().default(true),
        expectedRevision: revSchema,
      }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const scene = getActiveScene(project, args.sceneId ? String(args.sceneId) : undefined);
        if (args.dimension) scene.dimension = args.dimension as GameProject['dimension'];
        const updatedScene = generateWorldIntoScene(scene, {
          biome: args.biome as 'forest' | 'village' | 'dungeon' | 'desert' | 'snow',
          size: args.size as 'small' | 'medium' | 'large',
          seed: Number(args.seed),
          atmosphere: {
            timeOfDay: args.timeOfDay as 'dawn' | 'day' | 'sunset' | 'night',
            weather: args.weather as 'clear' | 'rain' | 'snow' | 'mist',
            weatherIntensity: args.weather === 'clear' ? 0 : 0.45,
          },
          keepExisting: Boolean(args.keepExisting),
        });
        if (typeof args.bgmUrl === 'string' && args.bgmUrl) {
          updatedScene.audio = { ...(updatedScene.audio ?? { bgmVolume: 0.35, bgmLoop: true, sfxMap: {} }), bgmUrl: args.bgmUrl };
        }
        project.scenes = project.scenes.map((s) => (s.id === scene.id ? updatedScene : s));
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, project, {
          sceneId: scene.id,
          expectedRevision: args.expectedRevision as number | undefined,
          createCheckpointLabel: `ก่อนสร้างโลก ${args.biome}`,
        });
        return {
          sceneId: scene.id,
          dimension: updatedScene.dimension,
          biome: args.biome,
          seed: args.seed,
          entityCount: updatedScene.entities.length,
          hasTerrain3d: Boolean(updatedScene.terrain3d),
          hasTilemap2d: Boolean(updatedScene.tilemap2d),
          revision: saved.revision,
        };
      }
    );

    this.register(
      'world_set_environment',
      'world',
      'Update scene atmosphere (timeOfDay, weather, weatherIntensity) and 3D lighting/fog.',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'timeOfDay', 'weather'], properties: { projectId: { type: 'string' }, sceneId: { type: 'string' }, timeOfDay: { type: 'string', enum: ['dawn', 'day', 'sunset', 'night'] }, weather: { type: 'string', enum: ['clear', 'rain', 'snow', 'mist'] }, weatherIntensity: { type: 'number' }, expectedRevision: { type: 'number' } } },
      z.object({
        projectId: idSchema,
        sceneId: z.string().optional(),
        timeOfDay: z.enum(['dawn', 'day', 'sunset', 'night']),
        weather: z.enum(['clear', 'rain', 'snow', 'mist']),
        weatherIntensity: z.number().min(0).max(1).default(0.45),
        backgroundColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        ambientColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        worldWidth: z.number().int().min(40).max(8192).optional(),
        worldHeight: z.number().int().min(40).max(8192).optional(),
        gravity: z.number().finite().optional(),
        audio: z.object({
          bgmUrl: z.string().max(260).optional(),
          bgmAssetId: z.string().max(80).optional(),
          bgmVolume: z.number().min(0).max(1).default(0.35),
          bgmLoop: z.boolean().default(true),
          sfxMap: z.record(z.string(), z.string().max(260)).default({}),
        }).optional(),
        expectedRevision: revSchema,
      }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const scene = getActiveScene(project, args.sceneId ? String(args.sceneId) : undefined);
        const atmo = {
          timeOfDay: args.timeOfDay as 'dawn' | 'day' | 'sunset' | 'night',
          weather: args.weather as 'clear' | 'rain' | 'snow' | 'mist',
          weatherIntensity: Number(args.weatherIntensity),
        };
        scene.worldAtmosphere = atmo;
        if (typeof args.backgroundColor === 'string') scene.backgroundColor = args.backgroundColor;
        if (typeof args.ambientColor === 'string') scene.ambientColor = args.ambientColor;
        if (typeof args.worldWidth === 'number') scene.worldWidth = args.worldWidth;
        if (typeof args.worldHeight === 'number') scene.worldHeight = args.worldHeight;
        if (typeof args.gravity === 'number') scene.gravity = args.gravity;
        if (args.audio) {
          const nextAudio = args.audio as NonNullable<GameProject['scenes'][number]['audio']>;
          scene.audio = { ...(scene.audio ?? { bgmVolume: 0.35, bgmLoop: true, sfxMap: {} }), ...nextAudio };
        }
        if (scene.dimension === '3D') {
          scene.environment3d = applyAtmosphereToEnvironment3D(scene.environment3d, atmo);
        }
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, project, { sceneId: scene.id, expectedRevision: args.expectedRevision as number | undefined });
        return { sceneId: scene.id, worldAtmosphere: scene.worldAtmosphere, audio: scene.audio, revision: saved.revision };
      }
    );

    this.register(
      'world_check_walkable',
      'world',
      'Check walkable area and spawn/portal reachability in a scene.',
      'read',
      false,
      { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' }, sceneId: { type: 'string' } } },
      z.object({ projectId: idSchema, sceneId: z.string().optional() }),
      (args) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const scene = getActiveScene(project, args.sceneId ? String(args.sceneId) : undefined);
        const player = scene.entities.find((e) => e.kind === 'player');
        const solidCount = scene.entities.filter((e) => e.components.collider && !e.components.collider.isTrigger).length;
        return {
          sceneId: scene.id,
          dimension: scene.dimension,
          hasPlayer: Boolean(player),
          playerPosition: player?.position ?? null,
          solidObstacleCount: solidCount,
          tilemapWalkableCells: scene.tilemap2d ? scene.tilemap2d.tiles.filter((c) => c !== 'water' && c !== 'empty').length : null,
          terrainSpan: scene.terrain3d ? { size: scene.terrain3d.size, segments: scene.terrain3d.segments } : null,
        };
      }
    );

    // 5. ASSET MANAGEMENT
    this.register(
      'asset_search',
      'asset',
      'Search built-in 2D/3D/Audio assets and project assets by keyword or kind.',
      'read',
      false,
      { type: 'object', properties: { projectId: { type: 'string' }, query: { type: 'string' }, kind: { type: 'string', enum: ['all', '2d', '3d', 'audio'] } } },
      z.object({ projectId: z.string().optional(), query: z.string().default(''), kind: z.enum(['all', '2d', '3d', 'audio']).default('all') }),
      (args) => {
        const q = String(args.query ?? '').toLowerCase();
        const projectAssets = args.projectId ? this.deps.projectService.openProject(String(args.projectId)).assets : [];
        const list2d = args.kind === 'all' || args.kind === '2d' ? BUILTIN_2D_ASSETS : [];
        const list3d = args.kind === 'all' || args.kind === '3d' ? BUILTIN_3D_MODELS : [];
        const listAudio = args.kind === 'all' || args.kind === 'audio' ? BUILTIN_AUDIO_ASSETS : [];
        const combined = [...projectAssets, ...list2d, ...list3d, ...listAudio].filter(
          (a) => !q || a.name.toLowerCase().includes(q) || a.category.toLowerCase().includes(q) || a.tags.some((t) => t.toLowerCase().includes(q))
        );
        return { total: combined.length, assets: combined.slice(0, 60) };
      }
    );

    this.register(
      'asset_get',
      'asset',
      'Get full metadata for a single asset by ID.',
      'read',
      false,
      { type: 'object', required: ['assetId'], properties: { projectId: { type: 'string' }, assetId: { type: 'string' } } },
      z.object({ projectId: z.string().optional(), assetId: z.string().min(2) }),
      (args) => {
        const projectAssets = args.projectId ? this.deps.projectService.openProject(String(args.projectId)).assets : [];
        const asset = [...projectAssets, ...BUILTIN_2D_ASSETS, ...BUILTIN_3D_MODELS, ...BUILTIN_AUDIO_ASSETS].find((a) => a.id === args.assetId);
        if (!asset) throw new HttpError(404, `ไม่พบ Asset ${args.assetId}`);
        return { asset };
      }
    );

    this.register(
      'asset_import',
      'asset',
      'Import a validated 2D image or 3D GLB/GLTF asset into a project with license metadata.',
      'asset_import',
      true,
      { type: 'object', required: ['projectId', 'name', 'category', 'fileName', 'dataBase64'], properties: { projectId: { type: 'string' }, name: { type: 'string' }, category: { type: 'string' }, fileName: { type: 'string' }, dataBase64: { type: 'string' }, license: { type: 'string' }, source: { type: 'string' } } },
      z.object({
        projectId: idSchema,
        name: z.string().min(1).max(100),
        category: z.enum(['model', 'image', 'audio', 'animation', 'prefab']).default('image'),
        kind: z.enum(['model', 'image', 'audio', 'animation', 'prefab']).optional(),
        fileName: z.string().min(3).max(120),
        dataBase64: z.string().min(8),
        isSpriteSheet: z.boolean().optional(),
        frameWidth: z.number().int().positive().optional(),
        frameHeight: z.number().int().positive().optional(),
        frameCount: z.number().int().positive().optional(),
        license: z.string().max(80).default('CC0 / User Owned'),
        source: z.string().max(120).default('MCP Import'),
        tags: z.array(z.string()).max(12).optional(),
      }),
      (args, ctx) => {
        this.deps.lockService.assertCanMutate(String(args.projectId), ctx.auth.agentId);
        return this.deps.assetService.importProjectAsset(String(args.projectId), {
          name: String(args.name),
          category: (args.kind ?? args.category) as 'model' | 'image' | 'audio' | 'animation' | 'prefab',
          fileName: String(args.fileName),
          dataBase64: String(args.dataBase64),
          isSpriteSheet: args.isSpriteSheet as boolean | undefined,
          frameWidth: args.frameWidth as number | undefined,
          frameHeight: args.frameHeight as number | undefined,
          frameCount: args.frameCount as number | undefined,
          license: String(args.license),
          source: String(args.source),
          tags: args.tags as string[] | undefined,
        });
      }
    );

    this.register(
      'asset_audit',
      'asset',
      'Audit all assets in a project for missing licenses, high triangle counts, or missing files.',
      'read',
      false,
      { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' } } },
      z.object({ projectId: idSchema }),
      (args) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const report = runPreBuildReadinessCheck(project);
        return {
          assetCount: project.assets.length,
          licenseSummary: report.licenseSummary,
          issues: [...report.blockers, ...report.warnings],
        };
      }
    );

    this.register(
      'asset_place_in_scene',
      'asset',
      'Place an existing asset (2D sprite or 3D GLB model) into a scene at the given coordinates.',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'assetId', 'name'], properties: { projectId: { type: 'string' }, sceneId: { type: 'string' }, assetId: { type: 'string' }, name: { type: 'string' }, position: { type: 'object' }, expectedRevision: { type: 'number' } } },
      z.object({
        projectId: idSchema,
        sceneId: z.string().optional(),
        assetId: z.string().min(2),
        name: z.string().min(1).max(80),
        position: z.object({ x: z.number().finite(), y: z.number().finite(), z: z.number().finite().default(0) }).default({ x: 0, y: 0, z: 0 }),
        expectedRevision: revSchema,
      }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const scene = getActiveScene(project, args.sceneId ? String(args.sceneId) : undefined);
        const allAssets = [...project.assets, ...BUILTIN_2D_ASSETS, ...BUILTIN_3D_MODELS];
        const asset = allAssets.find((a) => a.id === args.assetId);
        if (!asset) throw new HttpError(404, `ไม่พบ Asset ${args.assetId}`);
        const is3d = asset.category === 'model';
        const entityId = makeStableId('ent');
        scene.entities.push({
          id: entityId,
          name: String(args.name),
          kind: is3d ? 'mesh_3d' : 'sprite',
          tag: asset.category,
          color: '#FFFFFF',
          width: 64,
          height: 64,
          zIndex: 10 + scene.entities.length,
          visible: true,
          locked: false,
          parentId: null,
          groupId: null,
          position: args.position as SceneEntity['position'],
          rotation: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
          components: is3d
            ? {
                meshRenderer: { castShadow: true, receiveShadow: true, modelUrl: asset.relativePath, assetId: asset.id },
                material3d: { color: '#FFFFFF', metalness: 0.1, roughness: 0.7, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
              }
            : {
                spriteRenderer: { textureUrl: asset.relativePath, assetId: asset.id, tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
              },
          properties: {},
        });
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, project, { sceneId: scene.id, expectedRevision: args.expectedRevision as number | undefined });
        return { entityId, assetId: asset.id, revision: saved.revision };
      }
    );

    // 6. GAME MODULES & CONTENT
    this.register(
      'module_list',
      'modules',
      'List all 12 reusable Game Modules and show which are enabled in a project.',
      'read',
      false,
      { type: 'object', properties: { projectId: { type: 'string' } } },
      z.object({ projectId: z.string().optional() }),
      (args) => {
        const installed = args.projectId ? this.deps.projectService.openProject(String(args.projectId)).modules : [];
        return {
          catalog: GAME_MODULE_CATALOG.map((m) => ({
            key: m.key,
            nameTh: m.nameTh,
            category: m.category,
            dependencies: m.dependencies,
            conflicts: m.conflicts,
            installed: installed.some((i) => i.moduleKey === m.key && i.enabled),
          })),
        };
      }
    );

    this.register(
      'module_install',
      'modules',
      'Install a Game Module along with its required dependencies into a project.',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'moduleKey'], properties: { projectId: { type: 'string' }, moduleKey: { type: 'string' }, expectedRevision: { type: 'number' } } },
      z.object({ projectId: idSchema, moduleKey: z.string().min(2), expectedRevision: revSchema }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const res = installModuleWithDependencies(project, String(args.moduleKey));
        if (!res.ok) throw new HttpError(400, res.errorTh || 'ไม่สามารถติดตั้งโมดูลได้');
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, res.project, { expectedRevision: args.expectedRevision as number | undefined });
        return { installedKeys: res.installedKeys, revision: saved.revision };
      }
    );

    this.register(
      'module_uninstall',
      'modules',
      'Safely uninstall a Game Module from a project (checks reverse dependencies).',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'moduleKey'], properties: { projectId: { type: 'string' }, moduleKey: { type: 'string' }, expectedRevision: { type: 'number' } } },
      z.object({ projectId: idSchema, moduleKey: z.string().min(2), expectedRevision: revSchema }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const res = uninstallModuleSafely(project, String(args.moduleKey));
        if (!res.ok) throw new HttpError(409, res.errorTh || 'ไม่สามารถถอนการติดตั้งโมดูลได้');
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, res.project, { expectedRevision: args.expectedRevision as number | undefined });
        return { ok: true, revision: saved.revision };
      }
    );

    this.register(
      'module_configure',
      'modules',
      'Update configuration fields of an installed Game Module.',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'moduleKey', 'config'], properties: { projectId: { type: 'string' }, moduleKey: { type: 'string' }, config: { type: 'object' }, expectedRevision: { type: 'number' } } },
      z.object({ projectId: idSchema, moduleKey: z.string().min(2), config: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])), expectedRevision: revSchema }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const mod = project.modules.find((m) => m.moduleKey === args.moduleKey);
        if (!mod) throw new HttpError(404, `ยังไม่ได้ติดตั้งโมดูล ${args.moduleKey}`);
        mod.config = { ...mod.config, ...(args.config as Record<string, string | number | boolean>) };
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, project, { expectedRevision: args.expectedRevision as number | undefined });
        return { moduleKey: mod.moduleKey, config: mod.config, revision: saved.revision };
      }
    );

    this.register(
      'module_manage_content',
      'modules',
      'Create/add game data content: character, npc, monster, item, shop, quest, or pet.',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'contentType', 'nameTh'], properties: { projectId: { type: 'string' }, contentType: { type: 'string', enum: ['character', 'npc', 'monster', 'item', 'shop', 'quest', 'pet'] }, nameTh: { type: 'string' }, data: { type: 'object' }, expectedRevision: { type: 'number' } } },
      z.object({
        projectId: idSchema,
        contentType: z.enum(['character', 'npc', 'monster', 'item', 'shop', 'quest', 'pet']),
        nameTh: z.string().min(1).max(120),
        data: z.record(z.string(), z.unknown()).default({}),
        expectedRevision: revSchema,
      }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const d = args.data as Record<string, unknown>;
        let createdId = '';
        switch (args.contentType) {
          case 'character':
          case 'monster':
            createdId = makeStableId('chr');
            project.characters.push({
              id: createdId,
              nameTh: String(args.nameTh),
              role: args.contentType === 'monster' ? 'enemy' : 'player',
              dimension: project.dimension,
              visualUrl: '/builtin-assets/fantasy_npc_elder.png',
              colorTint: '#FFFFFF',
              scale: 1,
              moveSpeed: Number(d.moveSpeed ?? 150),
              maxHp: Number(d.maxHp ?? 10),
              behavior: args.contentType === 'monster' ? 'patrol' : 'controlled',
              dialogueTh: String(d.dialogueTh ?? ''),
            });
            break;
          case 'npc':
            createdId = makeStableId('npc');
            project.dataTables.npcs.push({
              id: createdId,
              nameTh: String(args.nameTh),
              role: 'villager',
              greetingTh: String(d.greetingTh ?? d.dialogueTh ?? 'สวัสดีนักผจญภัย!'),
              questId: null,
            });
            break;
          case 'item':
            createdId = makeStableId('itm');
            project.dataTables.items.push({
              id: createdId,
              nameTh: String(args.nameTh),
              category: 'consumable',
              price: Number(d.price ?? 25),
              maxStack: 99,
              healHp: Number(d.healHp ?? 2),
              attackBonus: Number(d.attackBonus ?? 0),
              descriptionTh: String(d.descriptionTh ?? 'ไอเท็มจาก MCP'),
            });
            break;
          case 'shop':
            createdId = makeStableId('shp');
            project.dataTables.shops.push({
              id: createdId,
              itemId: String(d.itemId ?? project.dataTables.items[0]?.id ?? makeStableId('itm')),
              price: Number(d.price ?? 25),
              stock: Number(d.stock ?? -1),
            });
            break;
          case 'quest':
            createdId = makeStableId('qst');
            project.dataTables.quests.push({
              id: createdId,
              titleTh: String(args.nameTh),
              targetType: 'collect',
              targetCount: Number(d.targetCount ?? 3),
              rewardGold: Number(d.rewardGold ?? 50),
              rewardExp: Number(d.rewardExp ?? 25),
              rewardItemId: null,
            });
            break;
          case 'pet':
            createdId = makeStableId('pet');
            project.dataTables.pets.push({
              id: createdId,
              nameTh: String(args.nameTh),
              rarity: 'common',
              bonusCoinsPercent: Number(d.bonusCoinsPercent ?? d.bonusValue ?? 10),
              followSpeed: Number(d.followSpeed ?? 160),
            });
            break;
        }
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, project, { expectedRevision: args.expectedRevision as number | undefined });
        return { contentType: args.contentType, createdId, revision: saved.revision };
      }
    );

    // 7. VISUAL LOGIC
    this.register('logic_catalog', 'visual_logic', 'List allowlisted Visual Logic events, actions, and starter templates.', 'read', false, emptyObj, z.object({}), () => ({
      events: LogicEventTypeSchema.options,
      actions: LogicActionTypeSchema.options,
      templates: LOGIC_RULE_TEMPLATES.map((t) => ({ key: t.key, nameTh: t.nameTh })),
    }));

    this.register(
      'logic_rule_create',
      'visual_logic',
      'Create a safe allowlisted Visual Logic rule (Event -> Action) in a project.',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'nameTh', 'eventType', 'actionType'], properties: { projectId: { type: 'string' }, nameTh: { type: 'string' }, eventType: { type: 'string' }, actionType: { type: 'string' }, actionValue: { type: ['number', 'string', 'boolean'] }, eventTag: { type: 'string' }, expectedRevision: { type: 'number' } } },
      z.object({
        projectId: idSchema,
        nameTh: z.string().min(1).max(140),
        eventType: LogicEventTypeSchema,
        eventTag: z.string().max(60).default(''),
        actionType: LogicActionTypeSchema.optional(),
        actionTarget: z.string().max(120).default(''),
        actionValue: z.union([z.number().finite(), z.string().max(240), z.boolean()]).default(10),
        conditions: z.array(z.object({
          variableName: z.string().min(1).max(60),
          operator: z.enum(['==', '!=', '>=', '<=', '>', '<']).default('>='),
          compareValue: z.union([z.number().finite(), z.boolean(), z.string().max(200)]).default(0),
        })).default([]),
        actions: z.array(z.object({
          type: LogicActionTypeSchema,
          target: z.string().max(120).default(''),
          value: z.union([z.number().finite(), z.boolean(), z.string().max(240)]).default(10),
        })).optional(),
        expectedRevision: revSchema,
      }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const ruleId = makeStableId('rul');
        const rawActions = Array.isArray(args.actions) && args.actions.length > 0
          ? args.actions
          : [{
              type: (args.actionType ?? 'add_score') as GameProject['visualLogic']['rules'][number]['actions'][number]['type'],
              target: String(args.actionTarget ?? ''),
              value: args.actionValue as string | number | boolean,
            }];
        const rawConds = Array.isArray(args.conditions) ? args.conditions : [];
        project.visualLogic.rules.push({
          id: ruleId,
          nameTh: String(args.nameTh),
          enabled: true,
          eventType: args.eventType as GameProject['visualLogic']['rules'][number]['eventType'],
          eventTag: String(args.eventTag ?? ''),
          conditions: rawConds.map((c) => ({ id: makeStableId('cnd'), ...c })) as GameProject['visualLogic']['rules'][number]['conditions'],
          actions: rawActions.map((a) => ({ id: makeStableId('act'), ...a })) as GameProject['visualLogic']['rules'][number]['actions'],
          nodeLayout: { x: 40, y: 40 + project.visualLogic.rules.length * 100 },
        });
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, project, { expectedRevision: args.expectedRevision as number | undefined });
        return { ruleId, totalRules: project.visualLogic.rules.length, revision: saved.revision };
      }
    );

    this.register(
      'logic_rule_update',
      'visual_logic',
      'Update or enable/disable an existing Visual Logic rule by ruleId.',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'ruleId'], properties: { projectId: { type: 'string' }, ruleId: { type: 'string' }, nameTh: { type: 'string' }, enabled: { type: 'boolean' }, actionValue: { type: ['number', 'string', 'boolean'] }, expectedRevision: { type: 'number' } } },
      z.object({
        projectId: idSchema,
        ruleId: idSchema,
        nameTh: z.string().min(1).max(140).optional(),
        enabled: z.boolean().optional(),
        actionValue: z.union([z.number().finite(), z.string().max(200), z.boolean()]).optional(),
        expectedRevision: revSchema,
      }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const rule = project.visualLogic.rules.find((r) => r.id === args.ruleId);
        if (!rule) throw new HttpError(404, `ไม่พบกฎ ${args.ruleId}`);
        if (typeof args.nameTh === 'string') rule.nameTh = args.nameTh;
        if (typeof args.enabled === 'boolean') rule.enabled = args.enabled;
        if (args.actionValue !== undefined && rule.actions[0]) {
          rule.actions[0].value = args.actionValue as string | number | boolean;
        }
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, project, { expectedRevision: args.expectedRevision as number | undefined });
        return { ruleId: rule.id, enabled: rule.enabled, revision: saved.revision };
      }
    );

    this.register(
      'logic_validate',
      'visual_logic',
      'Validate all Visual Logic rules and detect potential cycles or warnings.',
      'read',
      false,
      { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' } } },
      z.object({ projectId: idSchema }),
      (args) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        return { diagnostics: validateVisualLogic(project) };
      }
    );

    this.register(
      'logic_simulate',
      'visual_logic',
      'Run the Visual Logic Event Simulator for an eventType and return trace & resulting state.',
      'playtest',
      false,
      { type: 'object', required: ['projectId', 'eventType'], properties: { projectId: { type: 'string' }, eventType: { type: 'string' }, eventTag: { type: 'string' } } },
      z.object({ projectId: idSchema, eventType: LogicEventTypeSchema, eventTag: z.string().default('') }),
      (args) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const state = createLogicRuntimeState(project);
        const next = dispatchLogicEvent(project, state, args.eventType as GameProject['visualLogic']['rules'][number]['eventType'], String(args.eventTag ?? ''));
        return { score: next.score, hp: next.hp, gold: next.gold, trace: next.traceLog };
      }
    );

    // 8. UI STUDIO
    this.register(
      'ui_screen_create',
      'ui',
      'Create a HUD or menu screen inside UI Studio.',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'nameTh'], properties: { projectId: { type: 'string' }, nameTh: { type: 'string' }, kind: { type: 'string', enum: ['hud', 'main_menu', 'pause', 'result'] }, expectedRevision: { type: 'number' } } },
      z.object({ projectId: idSchema, nameTh: z.string().min(1).max(80), kind: z.enum(['hud', 'main_menu', 'pause', 'result']).default('hud'), expectedRevision: revSchema }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const screenId = makeStableId('uis');
        project.uiLayout.screens.push({ id: screenId, nameTh: String(args.nameTh), kind: args.kind as 'hud', widgets: [] });
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, project, { expectedRevision: args.expectedRevision as number | undefined });
        return { screenId, revision: saved.revision };
      }
    );

    this.register(
      'ui_widget_add',
      'ui',
      'Add a text, button, progress_bar, or panel widget to a UI Studio screen.',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'labelTh'], properties: { projectId: { type: 'string' }, screenId: { type: 'string' }, type: { type: 'string', enum: ['text', 'button', 'progress_bar', 'panel'] }, labelTh: { type: 'string' }, xPercent: { type: 'number' }, yPercent: { type: 'number' }, bindingKey: { type: 'string', enum: ['', 'hp', 'score', 'gold', 'level'] }, expectedRevision: { type: 'number' } } },
      z.object({
        projectId: idSchema,
        screenId: z.string().optional(),
        type: z.enum(['text', 'button', 'progress_bar', 'panel']).default('text'),
        labelTh: z.string().min(1).max(120),
        xPercent: z.number().min(0).max(95).default(4),
        yPercent: z.number().min(0).max(95).default(4),
        widthPx: z.number().int().min(40).max(600).default(180),
        heightPx: z.number().int().min(24).max(300).default(40),
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#F8FAFC'),
        bgColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#121629'),
        bindingKey: z.enum(['', 'hp', 'score', 'gold', 'level', 'scene', 'enemies']).default(''),
        onClickEventTag: z.string().max(60).default(''),
        expectedRevision: revSchema,
      }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        let screen = args.screenId
          ? project.uiLayout.screens.find((s) => s.id === args.screenId)
          : project.uiLayout.screens[0];
        if (!screen) {
          screen = { id: makeStableId('uis'), nameTh: 'HUD หลัก', kind: 'hud', widgets: [] };
          project.uiLayout.screens.push(screen);
        }
        const widgetId = makeStableId('uiw');
        screen.widgets.push({
          id: widgetId,
          type: args.type as 'text',
          labelTh: String(args.labelTh),
          xPercent: Number(args.xPercent),
          yPercent: Number(args.yPercent),
          widthPx: Number(args.widthPx ?? 180),
          heightPx: Number(args.heightPx ?? 40),
          color: String(args.color ?? '#F8FAFC'),
          bgColor: String(args.bgColor ?? '#121629'),
          bindingKey: args.bindingKey as '' | 'hp' | 'score' | 'gold' | 'level' | 'scene' | 'enemies',
          onClickEventTag: String(args.onClickEventTag ?? ''),
          visible: true,
        });
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, project, { expectedRevision: args.expectedRevision as number | undefined });
        return { screenId: screen.id, widgetId, revision: saved.revision };
      }
    );

    this.register(
      'ui_widget_update',
      'ui',
      'Update position, text, color, visibility, or bindingKey of a UI widget.',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'widgetId'], properties: { projectId: { type: 'string' }, widgetId: { type: 'string' }, labelTh: { type: 'string' }, xPercent: { type: 'number' }, yPercent: { type: 'number' }, visible: { type: 'boolean' }, expectedRevision: { type: 'number' } } },
      z.object({
        projectId: idSchema,
        widgetId: idSchema,
        labelTh: z.string().min(1).max(120).optional(),
        xPercent: z.number().min(0).max(95).optional(),
        yPercent: z.number().min(0).max(95).optional(),
        visible: z.boolean().optional(),
        expectedRevision: revSchema,
      }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        let found: GameProject['uiLayout']['screens'][number]['widgets'][number] | undefined;
        for (const s of project.uiLayout.screens) {
          found = s.widgets.find((w) => w.id === args.widgetId);
          if (found) break;
        }
        if (!found) throw new HttpError(404, `ไม่พบ Widget ${args.widgetId}`);
        if (typeof args.labelTh === 'string') found.labelTh = args.labelTh;
        if (typeof args.xPercent === 'number') found.xPercent = args.xPercent;
        if (typeof args.yPercent === 'number') found.yPercent = args.yPercent;
        if (typeof args.visible === 'boolean') found.visible = args.visible;
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, project, { expectedRevision: args.expectedRevision as number | undefined });
        return { widgetId: found.id, revision: saved.revision };
      }
    );

    this.register(
      'ui_mobile_audit',
      'ui',
      'Audit UI screens for mobile touch-target size (>= 36px) and screen bounds.',
      'read',
      false,
      { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' } } },
      z.object({ projectId: idSchema }),
      (args) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const issues: Array<{ screenId: string; widgetId: string; message: string }> = [];
        for (const s of project.uiLayout.screens) {
          for (const w of s.widgets) {
            if (w.type === 'button' && w.heightPx < 36) {
              issues.push({ screenId: s.id, widgetId: w.id, message: `ปุ่ม "${w.labelTh}" สูง ${w.heightPx}px (ควร >= 36px สำหรับมือถือ)` });
            }
          }
        }
        return { screenCount: project.uiLayout.screens.length, mobileFriendly: issues.length === 0, issues };
      }
    );

    // 9. GAME TESTER & VISUAL INSPECTION (REAL PLAYWRIGHT)
    this.register(
      'playtest_run',
      'playtest',
      'Launch real Playwright headless Edge against Studio, enter Play Mode, send inputs, verify FPS/errors/stop isolation, and return telemetry.',
      'playtest',
      false,
      { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' }, durationMs: { type: 'number' }, keys: { type: 'array', items: { type: 'string' } } } },
      z.object({ projectId: idSchema, sceneId: z.string().optional(), durationMs: z.number().int().min(500).max(15000).default(1600), keys: z.array(z.string()).max(12).optional() }),
      async (args) =>
        this.deps.visualService.runAutomatedPlaytest({
          projectId: String(args.projectId),
          sceneId: args.sceneId ? String(args.sceneId) : undefined,
          durationMs: Number(args.durationMs),
          keys: args.keys as string[] | undefined,
        })
    );

    this.register(
      'visual_capture',
      'visual',
      'Capture a real PNG screenshot of the Studio App, Scene Editor, or live Game View via headless Edge (never fake/concept art).',
      'screenshot',
      false,
      { type: 'object', properties: { projectId: { type: 'string' }, view: { type: 'string', enum: ['editor', 'game', 'app'] }, width: { type: 'number' }, height: { type: 'number' }, label: { type: 'string' } } },
      z.object({
        projectId: z.string().optional(),
        sceneId: z.string().optional(),
        view: z.enum(['editor', 'game', 'app']).default('editor'),
        width: z.number().int().min(360).max(1920).default(1280),
        height: z.number().int().min(360).max(1080).default(720),
        label: z.string().max(48).optional(),
        includeBase64: z.boolean().default(true),
      }),
      async (args) =>
        this.deps.visualService.captureRealScreenshot({
          projectId: args.projectId ? String(args.projectId) : undefined,
          sceneId: args.sceneId ? String(args.sceneId) : undefined,
          view: args.view as 'editor' | 'game' | 'app',
          width: Number(args.width),
          height: Number(args.height),
          label: args.label ? String(args.label) : undefined,
          includeBase64: Boolean(args.includeBase64),
        })
    );

    // 10. BUILD STUDIO
    this.register(
      'build_readiness_check',
      'build',
      'Run full pre-build readiness validation (scenes, player, win/goal, assets, licenses).',
      'read',
      false,
      { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' } } },
      z.object({ projectId: idSchema }),
      (args) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        return runPreBuildReadinessCheck(project);
      }
    );

    this.register('build_toolchains', 'build', 'Probe real installed build toolchains on this PC (Web, Windows EXE, Android APK).', 'read', false, emptyObj, z.object({}), () =>
      probeExportToolchains(this.deps.studioDb.paths.rootDir)
    );

    this.register(
      'build_export_web',
      'build',
      'Export standalone Web game (2D or 3D) and verify exported index.html & manifest exist on disk.',
      'build',
      true,
      { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' } } },
      z.object({ projectId: idSchema }),
      (args) => {
        const res = this.deps.exportService.exportStandaloneWeb2D(String(args.projectId));
        const entryHtmlPath = path.isAbsolute(res.entryFile) ? res.entryFile : path.join(res.exportDir, res.entryFile);
        const hasIndex = fs.existsSync(entryHtmlPath);
        if (!hasIndex) throw new HttpError(500, 'ส่งออกไม่สำเร็จ: ไม่พบไฟล์ index.html');
        return { ...res, entryHtmlPath };
      }
    );

    this.register(
      'build_list_artifacts',
      'build',
      'List previous exported build artifacts for a project.',
      'read',
      false,
      { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' } } },
      z.object({ projectId: idSchema }),
      (args) => ({ exports: this.deps.exportService.listExports(String(args.projectId)) })
    );

    // 11. COLLABORATION, LOCKS, SAFE PATCH & BOUNDED BATCH
    this.register(
      'lock_acquire',
      'collaboration',
      'Acquire a project, scene, or entity edit lock to prevent multi-agent overwrite conflicts.',
      'edit',
      true,
      { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' }, sceneId: { type: 'string' }, entityId: { type: 'string' }, reason: { type: 'string' }, ttlSeconds: { type: 'number' } } },
      z.object({ projectId: idSchema, sceneId: z.string().optional(), entityId: z.string().optional(), reason: z.string().max(160).default('Agent editing'), ttlSeconds: z.number().int().min(10).max(1800).default(120) }),
      (args, ctx) =>
        this.deps.lockService.acquireLock({
          projectId: String(args.projectId),
          agentId: ctx.auth.agentId,
          sceneId: args.sceneId ? String(args.sceneId) : null,
          entityId: args.entityId ? String(args.entityId) : null,
          reason: String(args.reason),
          ttlSeconds: Number(args.ttlSeconds),
        })
    );

    this.register(
      'lock_release',
      'collaboration',
      'Release an edit lock held by the current agent.',
      'edit',
      true,
      { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' }, sceneId: { type: 'string' }, entityId: { type: 'string' } } },
      z.object({ projectId: idSchema, sceneId: z.string().optional(), entityId: z.string().optional() }),
      (args, ctx) => ({
        released: this.deps.lockService.releaseLock({
          projectId: String(args.projectId),
          agentId: ctx.auth.agentId,
          sceneId: args.sceneId ? String(args.sceneId) : null,
          entityId: args.entityId ? String(args.entityId) : null,
        }),
      })
    );

    this.register(
      'task_list',
      'collaboration',
      'List tasks in the Agent Collaboration Task Queue.',
      'read',
      false,
      { type: 'object', properties: { projectId: { type: 'string' } } },
      z.object({ projectId: z.string().optional() }),
      (args, ctx) => ({
        tasks: this.deps.lockService
          .listTasks(args.projectId ? String(args.projectId) : undefined)
          .filter((t) => ctx.auth.allowedProjects.includes('*') || ctx.auth.allowedProjects.includes(t.projectId)),
      })
    );

    this.register(
      'task_update',
      'collaboration',
      'Update task status, result, checkpointId, or hand off to another agent.',
      'edit',
      true,
      { type: 'object', required: ['taskId'], properties: { taskId: { type: 'string' }, status: { type: 'string', enum: ['pending', 'in_progress', 'blocked', 'completed', 'failed', 'cancelled'] }, assignedAgentId: { type: 'string' }, checkpointId: { type: 'string' }, handoffNote: { type: 'string' } } },
      z.object({
        taskId: idSchema,
        status: z.enum(['pending', 'in_progress', 'blocked', 'completed', 'failed', 'cancelled']).optional(),
        assignedAgentId: z.string().nullable().optional(),
        checkpointId: z.string().nullable().optional(),
        handoffNote: z.string().max(1000).optional(),
        result: z.record(z.string(), z.unknown()).optional(),
      }),
      (args, ctx) => {
        const existingTask = this.deps.lockService.getTask(String(args.taskId));
        this.deps.authService.assertPermission(ctx.auth, 'edit', existingTask.projectId);
        return this.deps.lockService.updateTask(String(args.taskId), {
          status: args.status as 'pending' | undefined,
          assignedAgentId: args.assignedAgentId as string | null | undefined,
          checkpointId: args.checkpointId as string | null | undefined,
          handoffNote: args.handoffNote as string | undefined,
          result: args.result as Record<string, unknown> | undefined,
        });
      },
      () => undefined
    );

    this.register(
      'ai_safe_patch',
      'collaboration',
      'Validate and optionally apply a Safe JSON Proposal (AiChangeProposalSchema) with diff preview and automatic checkpoint.',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'proposalJson'], properties: { projectId: { type: 'string' }, proposalJson: { type: 'string' }, apply: { type: 'boolean' }, expectedRevision: { type: 'number' } } },
      z.object({ projectId: idSchema, proposalJson: z.string().min(2), apply: z.boolean().default(false), expectedRevision: revSchema }),
      (args, ctx) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        const preview = previewAiProposal(project, String(args.proposalJson));
        if (!preview.ok || !preview.proposal) {
          throw new HttpError(400, preview.errorTh || 'ข้อเสนอไม่ผ่านการตรวจสอบ');
        }
        if (!args.apply) {
          return { previewOnly: true, diffLinesTh: preview.diffLinesTh };
        }
        const applied = applyAiProposal(project, preview.proposal);
        const saved = saveWithConcurrency(this.deps, project.id, ctx.auth.agentId, applied.nextProject, {
          expectedRevision: args.expectedRevision as number | undefined,
          createCheckpointLabel: `ก่อนใช้ AI Safe Patch (${preview.proposal.summaryTh.slice(0, 40)})`,
        });
        return { previewOnly: false, appliedCount: applied.appliedCount, diffLinesTh: preview.diffLinesTh, revision: saved.revision };
      }
    );

    this.register(
      'batch_execute',
      'collaboration',
      'Execute up to 40 tool calls in sequence with a single safety checkpoint and $N.field / $last.field reference chaining.',
      'edit',
      true,
      {
        type: 'object',
        required: ['projectId', 'calls'],
        properties: {
          projectId: { type: 'string' },
          calls: {
            type: 'array',
            items: {
              type: 'object',
              required: ['toolName'],
              properties: { toolName: { type: 'string' }, args: { type: 'object' } },
            },
          },
        },
      },
      z.object({
        projectId: idSchema,
        calls: z
          .array(
            z.object({
              toolName: z.string().refine((n) => n !== 'batch_execute', 'Nested batch_execute is forbidden'),
              args: z.record(z.string(), z.unknown()).default({}),
            })
          )
          .min(1)
          .max(40),
      }),
      async (args, ctx) => {
        const resolveRef = (val: unknown, results: Array<{ data?: unknown }>): unknown => {
          if (typeof val === 'string' && val.startsWith('$')) {
            const m = val.match(/^\$(last|\d+)\.([a-zA-Z0-9_.]+)$/);
            if (m) {
              const idx = m[1] === 'last' ? results.length - 1 : Number(m[1]);
              const target = results[idx]?.data;
              if (target && typeof target === 'object') {
                let cur: unknown = target;
                for (const key of m[2].split('.')) {
                  if (cur && typeof cur === 'object' && key in (cur as Record<string, unknown>)) {
                    cur = (cur as Record<string, unknown>)[key];
                  } else {
                    return val;
                  }
                }
                return cur;
              }
            }
          } else if (Array.isArray(val)) {
            return val.map((item) => resolveRef(item, results));
          } else if (val && typeof val === 'object') {
            const out: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
              out[k] = resolveRef(v, results);
            }
            return out;
          }
          return val;
        };

        const projectId = String(args.projectId);
        this.deps.lockService.assertCanMutate(projectId, ctx.auth.agentId);
        const checkpoint = this.deps.backupService.createBackup(projectId, 'ก่อน Batch Execute จาก Agent', 'checkpoint');
        const results: Array<{ toolName: string; ok: boolean; data?: unknown; error?: string }> = [];
        for (const call of args.calls as Array<{ toolName: string; args: Record<string, unknown> }>) {
          const resolvedArgs = resolveRef(call.args, results) as Record<string, unknown>;
          const mergedArgs = { projectId, ...resolvedArgs };
          const res = await this.invoke(call.toolName, mergedArgs, ctx);
          results.push({ toolName: call.toolName, ok: res.ok, data: res.data, error: res.error });
          if (!res.ok) break;
        }
        return {
          checkpointId: checkpoint.id,
          executed: results.length,
          allOk: results.every((r) => r.ok),
          results,
        };
      }
    );

    // 12. IMAGE TO PLAYABLE WORLD (V1.2)
    this.register(
      'image_world_import',
      'image_to_world',
      'Import a reference image (PNG/JPG/WEBP) into a project as an Image-to-World source asset.',
      'asset_import',
      true,
      {
        type: 'object',
        required: ['projectId', 'name', 'fileName', 'dataBase64'],
        properties: {
          projectId: { type: 'string' },
          name: { type: 'string' },
          fileName: { type: 'string' },
          dataBase64: { type: 'string' },
        },
      },
      z.object({
        projectId: idSchema,
        name: z.string().min(1).max(100),
        fileName: z.string().min(3).max(120),
        dataBase64: z.string().min(16),
      }),
      async (args, ctx) =>
        this.deps.imageToWorldService.importWorldImage({
          projectId: String(args.projectId),
          name: String(args.name),
          fileName: String(args.fileName),
          dataBase64: String(args.dataBase64),
          agentId: ctx.auth.agentId,
        })
    );

    this.register(
      'image_world_analyze',
      'image_to_world',
      'Analyze an image offline (segmentation, depth map, lighting, spawn/goal, BFS pathfinding & stuck-zones).',
      'read',
      false,
      {
        type: 'object',
        required: ['projectId'],
        properties: {
          projectId: { type: 'string' },
          assetId: { type: 'string' },
          imageBase64: { type: 'string' },
          styleHint: { type: 'string' },
        },
      },
      z.object({
        projectId: idSchema,
        assetId: z.string().optional(),
        imageBase64: z.string().optional(),
        extraImageBase64s: z.array(z.string()).max(3).optional(),
        styleHint: z.enum(['auto', 'drawing', 'photo', 'pixel_art', 'anime', 'map', 'topdown', 'isometric', 'ai_art']).default('auto'),
      }),
      async (args) => {
        const { analysis, assetUrl } = await this.deps.imageToWorldService.analyzeImage({
          projectId: String(args.projectId),
          assetId: args.assetId ? String(args.assetId) : undefined,
          imageBase64: args.imageBase64 ? String(args.imageBase64) : undefined,
          extraImageBase64s: args.extraImageBase64s as string[] | undefined,
          styleHint: args.styleHint as 'auto',
        });
        return {
          assetUrl,
          detectedStyle: analysis.detectedStyle,
          lighting: analysis.lighting,
          walkableRatio: analysis.walkableRatio,
          classCounts: analysis.classCounts,
          clusterCount: analysis.clusters.length,
          spawnCell: analysis.spawnCell,
          goalCell: analysis.goalCell,
          pathLength: analysis.pathCells.length,
          stuckZoneCount: analysis.stuckZones.length,
          confidenceScore: analysis.confidenceScore,
          processingMs: analysis.processingMs,
          multiViewCount: analysis.multiViewCount,
        };
      }
    );

    this.register(
      'image_world_generate',
      'image_to_world',
      'Generate a real playable 2D, 2.5D (Y-sorted), or 3D (Terrain3D + GLB) world directly from an image.',
      'edit',
      true,
      {
        type: 'object',
        required: ['projectId', 'mode'],
        properties: {
          projectId: { type: 'string' },
          mode: { type: 'string', enum: ['2D', '2.5D', '3D'] },
          assetId: { type: 'string' },
          imageBase64: { type: 'string' },
          fileName: { type: 'string' },
          styleHint: { type: 'string' },
          expectedRevision: { type: 'number' },
        },
      },
      z.object({
        projectId: idSchema,
        sceneId: z.string().optional(),
        mode: z.enum(['2D', '2.5D', '3D']),
        assetId: z.string().optional(),
        imageBase64: z.string().optional(),
        fileName: z.string().optional(),
        extraImageBase64s: z.array(z.string()).max(3).optional(),
        styleHint: z.enum(['auto', 'drawing', 'photo', 'pixel_art', 'anime', 'map', 'topdown', 'isometric', 'ai_art']).default('auto'),
        expectedRevision: revSchema,
      }),
      async (args, ctx) => {
        const res = await this.deps.imageToWorldService.generateWorldFromImage({
          projectId: String(args.projectId),
          sceneId: args.sceneId ? String(args.sceneId) : undefined,
          mode: args.mode as '2D' | '2.5D' | '3D',
          assetId: args.assetId ? String(args.assetId) : undefined,
          imageBase64: args.imageBase64 ? String(args.imageBase64) : undefined,
          fileName: args.fileName ? String(args.fileName) : undefined,
          extraImageBase64s: args.extraImageBase64s as string[] | undefined,
          styleHint: args.styleHint as 'auto',
          agentId: ctx.auth.agentId,
          expectedRevision: args.expectedRevision as number | undefined,
        });
        return {
          projectId: res.project.id,
          sceneId: res.scene.id,
          dimension: res.scene.dimension,
          entityCount: res.scene.entities.length,
          hasTerrain3d: Boolean(res.scene.terrain3d),
          assetId: res.assetId,
          walkableRatio: res.analysis.walkableRatio,
          processingMs: res.analysis.processingMs,
          revision: res.revision,
        };
      }
    );

    this.register(
      'image_world_edit',
      'image_to_world',
      'Expand a generated world from edges (tagged as ExtrapolatedRegion) or link two scenes with portals.',
      'edit',
      true,
      {
        type: 'object',
        required: ['projectId', 'action'],
        properties: {
          projectId: { type: 'string' },
          action: { type: 'string', enum: ['expand_edges', 'link_scenes'] },
          directions: { type: 'array', items: { type: 'string' } },
          sourceSceneId: { type: 'string' },
          targetSceneId: { type: 'string' },
          expectedRevision: { type: 'number' },
        },
      },
      z.object({
        projectId: idSchema,
        action: z.enum(['expand_edges', 'link_scenes']),
        sceneId: z.string().optional(),
        directions: z.array(z.enum(['north', 'south', 'east', 'west'])).default(['east']),
        marginPx: z.number().int().min(64).max(1024).default(320),
        sourceSceneId: z.string().optional(),
        targetSceneId: z.string().optional(),
        labelTh: z.string().optional(),
        expectedRevision: revSchema,
      }),
      (args, ctx) => {
        if (args.action === 'expand_edges') {
          const res = this.deps.imageToWorldService.expandWorldEdges({
            projectId: String(args.projectId),
            sceneId: args.sceneId ? String(args.sceneId) : undefined,
            directions: args.directions as Array<'north' | 'south' | 'east' | 'west'>,
            marginPx: Number(args.marginPx),
            agentId: ctx.auth.agentId,
            expectedRevision: args.expectedRevision as number | undefined,
          });
          return { sceneId: res.scene.id, extrapolatedCount: res.extrapolatedCount, revision: res.revision };
        }
        if (!args.sourceSceneId || !args.targetSceneId) {
          throw new HttpError(400, 'ต้องระบุ sourceSceneId และ targetSceneId สำหรับ link_scenes');
        }
        const res = this.deps.imageToWorldService.linkScenes({
          projectId: String(args.projectId),
          sourceSceneId: String(args.sourceSceneId),
          targetSceneId: String(args.targetSceneId),
          labelTh: args.labelTh ? String(args.labelTh) : undefined,
          agentId: ctx.auth.agentId,
          expectedRevision: args.expectedRevision as number | undefined,
        });
        return { linked: true, revision: res.revision };
      }
    );

    this.register(
      'image_world_preview',
      'image_to_world',
      'Capture a real visual preview screenshot of the generated world in Editor or Game View.',
      'screenshot',
      false,
      { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' }, view: { type: 'string', enum: ['editor', 'game'] } } },
      z.object({ projectId: idSchema, view: z.enum(['editor', 'game']).default('editor') }),
      async (args) =>
        this.deps.visualService.captureRealScreenshot({
          projectId: String(args.projectId),
          view: args.view as 'editor' | 'game',
          label: 'i2w_preview',
        })
    );

    this.register(
      'image_world_playtest',
      'image_to_world',
      'Run automated Edge Playtest on a generated Image-to-World scene and verify movement, FPS & 0 errors.',
      'playtest',
      false,
      { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' }, durationMs: { type: 'number' } } },
      z.object({ projectId: idSchema, durationMs: z.number().int().min(500).max(12000).default(1600) }),
      async (args) =>
        this.deps.visualService.runAutomatedPlaytest({
          projectId: String(args.projectId),
          durationMs: Number(args.durationMs),
          keys: ['ArrowRight', 'KeyD', 'ArrowDown', 'Space'],
        })
    );

    // ---- V1.4+ High-Level One-Click Workflow Tools ----
    this.register(
      'universal_image_classify',
      'one_click',
      'Validate magic bytes and classify one or more images into 20 game asset categories with multi-view grouping.',
      'read',
      false,
      {
        type: 'object',
        required: ['images'],
        properties: {
          images: {
            type: 'array',
            items: {
              type: 'object',
              required: ['fileName', 'base64Data'],
              properties: {
                fileName: { type: 'string' },
                base64Data: { type: 'string' },
                hintCategory: { type: 'string' },
              },
            },
          },
        },
      },
      z.object({
        images: z.array(
          z.object({
            fileName: z.string().min(1),
            base64Data: z.string().min(1),
            hintCategory: z.string().optional(),
          })
        ).min(1).max(40),
      }),
      async (args) => {
        if (!this.deps.universalImageService) {
          throw new HttpError(501, 'UniversalImageService ยังไม่พร้อมในเซสชันนี้');
        }
        return this.deps.universalImageService.analyzeBatchImages(
          args.images as Array<{ fileName: string; base64Data: string }>
        );
      }
    );

    this.register(
      'one_click_create_game',
      'one_click',
      'Create a playable 2D, 2.5D, or 3D game from one or many reference images via the 24-stage pipeline.',
      'edit',
      true,
      {
        type: 'object',
        required: ['images'],
        properties: {
          projectName: { type: 'string' },
          mode: { type: 'string', enum: ['auto', 'guided', 'advanced'] },
          dimension: { type: 'string', enum: ['2D', '2.5D', '3D'] },
          genre: { type: 'string' },
          enableInterior: { type: 'boolean' },
          exportWeb: { type: 'boolean' },
          images: { type: 'array', items: { type: 'object' } },
        },
      },
      z.object({
        projectName: z.string().min(1).max(100).optional(),
        mode: z.enum(['auto', 'guided', 'advanced']).default('auto'),
        dimension: z.enum(['2D', '2.5D', '3D']).optional(),
        genre: z.string().max(60).optional(),
        enableInterior: z.boolean().optional(),
        exportWeb: z.boolean().optional(),
        images: z.array(
          z.object({
            fileName: z.string().min(1),
            base64Data: z.string().min(1),
            hintCategory: z.string().optional(),
          })
        ).min(1).max(40),
      }),
      async (args) => {
        if (!this.deps.oneClickPipelineService) {
          throw new HttpError(501, 'OneClickPipelineService ยังไม่พร้อมในเซสชันนี้');
        }
        return this.deps.oneClickPipelineService.startOneClickJob(
          args as unknown as Parameters<OneClickPipelineService['startOneClickJob']>[0]
        );
      }
    );

    this.register(
      'one_click_job_status',
      'one_click',
      'Inspect status and 24-stage progress of a One-Click Image-to-Game job.',
      'read',
      false,
      { type: 'object', properties: { jobId: { type: 'string' } } },
      z.object({ jobId: z.string().optional() }),
      (args) => {
        if (!this.deps.oneClickPipelineService) {
          throw new HttpError(501, 'OneClickPipelineService ยังไม่พร้อมในเซสชันนี้');
        }
        if (args.jobId) return this.deps.oneClickPipelineService.getJob(String(args.jobId));
        return { jobs: this.deps.oneClickPipelineService.listJobs() };
      }
    );

    this.register(
      'visual_quality_audit',
      'audit',
      'Run the Visual Quality Audit checking missing textures, floating/buried 3D objects, UI overlap, touch targets & budgets.',
      'read',
      false,
      { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' }, sceneId: { type: 'string' } } },
      z.object({ projectId: idSchema, sceneId: z.string().optional() }),
      (args) => {
        const project = this.deps.projectService.openProject(String(args.projectId));
        return runVisualQualityAudit(project, args.sceneId ? String(args.sceneId) : undefined);
      }
    );

    // ---- V1.5–V2.0 Workflow Tools ----
    this.register(
      'hardware_detect',
      'system',
      'Detect real CPU, RAM, NVIDIA/AMD GPU capabilities and recommend optimal graphics preset & VRAM budget.',
      'read',
      false,
      { type: 'object', properties: {} },
      z.object({}),
      () => probeHardwareProfile()
    );

    this.register(
      'asset_adapter_status',
      'ai_pipeline',
      'Probe real installation and connection status of Ollama, LM Studio, Blender, ComfyUI, Hunyuan3D, MapAnything, UniRig & Poly Haven.',
      'read',
      false,
      { type: 'object', properties: {} },
      z.object({}),
      async () => probeAllAssetAdapters()
    );

    this.register(
      'image_to_ui',
      'ui_studio',
      'Analyze a UI image/screenshot and generate genuine editable UI Studio widgets (not a flat overlay).',
      'edit',
      false,
      { type: 'object', required: ['imageBase64'], properties: { imageBase64: { type: 'string' }, screenNameTh: { type: 'string' } } },
      z.object({ imageBase64: z.string().min(1), screenNameTh: z.string().optional() }),
      async (args) => {
        const raw = String(args.imageBase64);
        const idx = raw.indexOf('base64,');
        const b64 = idx >= 0 ? raw.slice(idx + 7) : raw;
        const grid = await decodeImageBufferToRgba(Buffer.from(b64, 'base64'), 'image/png');
        return analyzeImageToUiScreen(grid, args.screenNameTh ? String(args.screenNameTh) : undefined);
      }
    );

    this.register(
      'auto_refine_project',
      'audit',
      'Run the bounded Auto Refinement Loop (audit -> fix -> re-audit) with checkpoint and auto-rollback.',
      'edit',
      true,
      { type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' }, maxRounds: { type: 'number' }, sceneId: { type: 'string' } } },
      z.object({ projectId: idSchema, maxRounds: z.number().int().min(1).max(3).default(2), sceneId: z.string().optional() }),
      (args) => {
        if (!this.deps.autoRefinementService) throw new HttpError(501, 'AutoRefinementService ยังไม่พร้อม');
        return this.deps.autoRefinementService.refineProject(String(args.projectId), {
          maxRounds: Number(args.maxRounds),
          sceneId: args.sceneId ? String(args.sceneId) : undefined,
        });
      }
    );

    this.register(
      'auto_generate_gameplay',
      'gameplay',
      'Wire real runtime-backed gameplay modules, dataTables & genre components (15 genres supported).',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'genre'], properties: { projectId: { type: 'string' }, genre: { type: 'string', enum: [...SUPPORTED_GAMEPLAY_GENRES] } } },
      z.object({ projectId: idSchema, genre: z.enum(SUPPORTED_GAMEPLAY_GENRES) }),
      (args) => {
        const pid = String(args.projectId);
        const project = this.deps.projectService.openProject(pid);
        const applied = applyAutoGameplay(project, args.genre as SupportedGameplayGenre);
        this.deps.projectService.saveProject(pid, applied.project, { skipAutoBackup: false });
        return {
          projectId: pid,
          genre: args.genre,
          installedModules: applied.installedModules,
          addedItems: applied.addedItems,
          addedQuests: applied.addedQuests,
          notesTh: applied.notesTh,
        };
      }
    );

    this.register(
      'natural_language_edit',
      'ai_pipeline',
      'Apply quick Thai/English natural-language edits (night/sunset/rain, add houses/monsters/trees/cars/boss, speed, easier) with checkpoint.',
      'edit',
      true,
      { type: 'object', required: ['projectId', 'instruction'], properties: { projectId: { type: 'string' }, instruction: { type: 'string' }, sceneId: { type: 'string' } } },
      z.object({ projectId: idSchema, instruction: z.string().min(1).max(300), sceneId: z.string().optional() }),
      (args) => {
        if (!this.deps.naturalEditService) throw new HttpError(501, 'NaturalEditService ยังไม่พร้อม');
        return this.deps.naturalEditService.applyNaturalLanguageEdit(
          String(args.projectId),
          String(args.instruction),
          args.sceneId ? String(args.sceneId) : undefined
        );
      }
    );

    // CP06 POP VFX STUDIO MCP Tools (4 tools — shared across HTTP & stdio)
    this.register(
      'vfx_list_presets',
      'vfx',
      'List all 10 built-in POP VFX STUDIO presets (Fire, Smoke, Explosion, Sword Slash, Magic Circle, Lightning Strike, Ice Burst, Healing Aura, Energy Shield, Portal).',
      'read',
      false,
      { type: 'object', properties: {} },
      z.object({}),
      () => ({
        count: VFX_PRESET_CATALOG.length,
        presets: VFX_PRESET_CATALOG,
      })
    );

    this.register(
      'vfx_add_emitter',
      'vfx',
      'Add a live VFX emitter entity into a scene using one of the 10 built-in presets or custom effect JSON.',
      'edit',
      true,
      {
        type: 'object',
        required: ['projectId', 'name', 'presetId', 'position'],
        properties: {
          projectId: { type: 'string' },
          sceneId: { type: 'string' },
          name: { type: 'string' },
          presetId: { type: 'string' },
          position: { type: 'object' },
          scale: { type: 'number' },
          loop: { type: 'boolean' },
          qualityTier: { type: 'string', enum: ['low', 'medium', 'high'] },
          attachToEntityId: { type: 'string' },
          offsetY: { type: 'number' },
          triggerEvent: { type: 'string' },
        },
      },
      z.object({
        projectId: idSchema,
        sceneId: z.string().optional(),
        name: z.string().min(1).max(120),
        presetId: z.string().min(1).max(100),
        position: z.object({ x: z.number().finite(), y: z.number().finite(), z: z.number().finite().default(0) }),
        scale: z.number().positive().max(25).optional(),
        loop: z.boolean().optional(),
        qualityTier: z.enum(['low', 'medium', 'high']).default('medium'),
        attachToEntityId: z.string().max(80).optional(),
        offsetY: z.number().finite().default(1.2),
        triggerEvent: z.string().max(80).optional(),
      }),
      (args) => {
        const pid = String(args.projectId);
        const project = this.deps.projectService.openProject(pid);
        const scene = getActiveScene(project, args.sceneId ? String(args.sceneId) : undefined);
        const preset = findVfxPresetSummary(String(args.presetId));
        if (!preset) {
          throw new HttpError(400, `ไม่พบ VFX preset: ${String(args.presetId)}`);
        }
        const pos = args.position as { x: number; y: number; z: number };
        const entity: SceneEntity = {
          id: makeStableId('vfx'),
          name: String(args.name),
          kind: 'vfx_emitter',
          tag: 'VFX',
          visible: true,
          locked: false,
          groupId: null,
          parentId: null,
          zIndex: 15,
          width: 64,
          height: 64,
          color: '#A855F7',
          position: { x: pos.x, y: pos.y, z: pos.z ?? 0 },
          rotation: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
          components: {
            vfxEmitter: {
              presetId: preset.id,
              scale: typeof args.scale === 'number' ? args.scale : project.dimension === '3D' ? preset.defaultScale3d : 1.0,
              autoplay: true,
              loop: typeof args.loop === 'boolean' ? args.loop : preset.loop,
              qualityTier: (args.qualityTier as 'low' | 'medium' | 'high') ?? 'medium',
              attachToEntityId: args.attachToEntityId ? String(args.attachToEntityId) : undefined,
              offsetY: typeof args.offsetY === 'number' ? args.offsetY : 1.2,
              triggerEvent: args.triggerEvent ? String(args.triggerEvent) : undefined,
            },
          },
          properties: {
            vfxPresetId: preset.id,
            vfxLabel: preset.nameTh,
          },
        };
        scene.entities.push(entity);
        this.deps.projectService.saveProject(pid, project, { skipAutoBackup: true });
        return { projectId: pid, sceneId: scene.id, entityId: entity.id, presetId: preset.id, entity };
      }
    );

    this.register(
      'vfx_attach_to_entity',
      'vfx',
      'Attach or update a live VFX emitter component on an existing character/object entity.',
      'edit',
      true,
      {
        type: 'object',
        required: ['projectId', 'entityId', 'presetId'],
        properties: {
          projectId: { type: 'string' },
          sceneId: { type: 'string' },
          entityId: { type: 'string' },
          presetId: { type: 'string' },
          scale: { type: 'number' },
          offsetY: { type: 'number' },
          triggerEvent: { type: 'string' },
        },
      },
      z.object({
        projectId: idSchema,
        sceneId: z.string().optional(),
        entityId: z.string().min(1).max(100),
        presetId: z.string().min(1).max(100),
        scale: z.number().positive().max(25).optional(),
        offsetY: z.number().finite().default(1.2),
        triggerEvent: z.string().max(80).optional(),
      }),
      (args) => {
        const pid = String(args.projectId);
        const project = this.deps.projectService.openProject(pid);
        const scene = getActiveScene(project, args.sceneId ? String(args.sceneId) : undefined);
        const entity = scene.entities.find((e) => e.id === args.entityId || e.name === args.entityId);
        if (!entity) throw new HttpError(404, `ไม่พบ Entity: ${String(args.entityId)}`);
        const preset = findVfxPresetSummary(String(args.presetId));
        if (!preset) throw new HttpError(400, `ไม่พบ VFX preset: ${String(args.presetId)}`);
        entity.components.vfxEmitter = {
          presetId: preset.id,
          scale: typeof args.scale === 'number' ? args.scale : project.dimension === '3D' ? preset.defaultScale3d : 1.0,
          autoplay: true,
          loop: preset.loop,
          qualityTier: 'medium',
          attachToEntityId: entity.id,
          offsetY: typeof args.offsetY === 'number' ? args.offsetY : 1.2,
          triggerEvent: args.triggerEvent ? String(args.triggerEvent) : undefined,
        };
        entity.properties = { ...entity.properties, vfxPresetId: preset.id, vfxLabel: preset.nameTh };
        this.deps.projectService.saveProject(pid, project, { skipAutoBackup: true });
        return { projectId: pid, sceneId: scene.id, entityId: entity.id, presetId: preset.id };
      }
    );

    this.register(
      'vfx_save_custom_effect',
      'vfx',
      'Save a custom POP VFX STUDIO Effect JSON definition into project.vfxEffects.',
      'edit',
      true,
      {
        type: 'object',
        required: ['projectId', 'effectId', 'name', 'projectJson'],
        properties: {
          projectId: { type: 'string' },
          effectId: { type: 'string' },
          name: { type: 'string' },
          nameTh: { type: 'string' },
          presetId: { type: 'string' },
          projectJson: { type: 'string' },
        },
      },
      z.object({
        projectId: idSchema,
        effectId: z.string().min(1).max(100),
        name: z.string().min(1).max(120),
        nameTh: z.string().max(120).default(''),
        presetId: z.string().min(1).max(100).default('preset_fire'),
        projectJson: z.string().min(2).max(120000),
      }),
      (args) => {
        const pid = String(args.projectId);
        const parsed = JSON.parse(String(args.projectJson)) as { layers?: unknown[] };
        if (!parsed || !Array.isArray(parsed.layers) || parsed.layers.length === 0) {
          throw new HttpError(400, 'projectJson ต้องมี layers อย่างน้อย 1 เลเยอร์');
        }
        const project = this.deps.projectService.openProject(pid);
        const list = project.vfxEffects ?? [];
        const entry = {
          id: String(args.effectId),
          name: String(args.name),
          nameTh: String(args.nameTh || args.name),
          presetId: String(args.presetId),
          projectJson: String(args.projectJson),
          updatedAt: new Date().toISOString(),
        };
        project.vfxEffects = list.some((x) => x.id === entry.id)
          ? list.map((x) => (x.id === entry.id ? entry : x))
          : [...list, entry];
        this.deps.projectService.saveProject(pid, project, { skipAutoBackup: true });
        return { projectId: pid, effectId: entry.id, totalEffects: project.vfxEffects.length };
      }
    );
  }
}
