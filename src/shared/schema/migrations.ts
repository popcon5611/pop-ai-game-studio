import {
  GameProject,
  ProjectSchema,
  makeStableId,
} from './projectSchema.js';

export const CURRENT_SCHEMA_VERSION = 7;

export interface MigrationResult {
  project: GameProject;
  migratedFromVersion: number;
  wasMigrated: boolean;
}

/**
 * Validates and migrates raw project JSON up to CURRENT_SCHEMA_VERSION (v7).
 * Supports chained migration: v0 -> v1 -> v2 -> v3 -> v4 -> v5 -> v6 -> v7 while preserving all Stable IDs.
 */
export function migrateProjectData(raw: unknown): MigrationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('ข้อมูลโปรเจกต์ไม่ถูกต้อง (ต้องเป็น JSON Object)');
  }

  const record = { ...(raw as Record<string, unknown>) };
  const rawVersion = typeof record.schemaVersion === 'number' ? record.schemaVersion : 0;

  if (!Number.isInteger(rawVersion) || rawVersion < 0) {
    throw new Error('เวอร์ชัน Schema ของโปรเจกต์ไม่ถูกต้อง');
  }

  if (rawVersion > CURRENT_SCHEMA_VERSION) {
    throw new Error(
      `ไม่สามารถเปิดโปรเจกต์เวอร์ชัน Schema v${rawVersion} ได้ (รองรับสูงสุด v${CURRENT_SCHEMA_VERSION})`
    );
  }

  let wasMigrated = false;

  // Step 1: v0 -> v1
  if (rawVersion === 0) {
    wasMigrated = true;
    const now = new Date().toISOString();
    const dimension =
      record.dimension === '2D' || record.dimension === '2.5D' || record.dimension === '3D'
        ? record.dimension
        : '2D';

    const scenes =
      Array.isArray(record.scenes) && record.scenes.length > 0
        ? record.scenes
        : [
            {
              id: makeStableId('scn'),
              name: 'MainScene',
              dimension,
              ambientColor: '#121629',
              gravity: 0,
              entities: [],
            },
          ];

    const firstSceneId =
      typeof (scenes[0] as Record<string, unknown>).id === 'string'
        ? ((scenes[0] as Record<string, unknown>).id as string)
        : makeStableId('scn');

    record.schemaVersion = 1;
    record.id = typeof record.id === 'string' ? record.id : makeStableId('proj');
    record.slug = typeof record.slug === 'string' ? record.slug : 'migrated-project';
    record.name = typeof record.name === 'string' && record.name.trim() ? record.name : 'โปรเจกต์ที่กู้คืน';
    record.description = typeof record.description === 'string' ? record.description : '';
    record.dimension = dimension;
    record.genre = typeof record.genre === 'string' ? record.genre : 'Adventure';
    record.templateId = typeof record.templateId === 'string' ? record.templateId : 'tpl_empty_2d';
    record.version = typeof record.version === 'string' ? record.version : '0.1.0';
    record.thumbnailColor = typeof record.thumbnailColor === 'string' ? record.thumbnailColor : '#A855F7';
    record.createdAt = typeof record.createdAt === 'string' ? record.createdAt : now;
    record.updatedAt = typeof record.updatedAt === 'string' ? record.updatedAt : now;
    record.activeSceneId = typeof record.activeSceneId === 'string' ? record.activeSceneId : firstSceneId;
    record.scenes = scenes;
    record.assets = Array.isArray(record.assets) ? record.assets : [];
    record.modules = Array.isArray(record.modules) ? record.modules : [];
    record.settings =
      record.settings && typeof record.settings === 'object'
        ? record.settings
        : {
            defaultLocale: 'th',
            preferredEditorMode: 'easy',
            multiplayerMode: 'singleplayer',
            targetPlatforms: ['web'],
            targetResolution: { width: 1280, height: 720 },
            qualityTier: 'auto',
          };
  }

  // Step 2: v1 -> v2
  let currentVer = typeof record.schemaVersion === 'number' ? record.schemaVersion : 1;
  if (currentVer < 2) {
    wasMigrated = true;
    record.schemaVersion = 2;
    currentVer = 2;

    if (Array.isArray(record.scenes)) {
      record.scenes = record.scenes.map((rawScene) => {
        const s = (rawScene ?? {}) as Record<string, unknown>;
        const entities = Array.isArray(s.entities)
          ? s.entities.map((rawEnt, idx) => {
              const e = (rawEnt ?? {}) as Record<string, unknown>;
              return {
                ...e,
                width: typeof e.width === 'number' ? e.width : 48,
                height: typeof e.height === 'number' ? e.height : 48,
                zIndex: typeof e.zIndex === 'number' ? e.zIndex : idx + 10,
                groupId: typeof e.groupId === 'string' ? e.groupId : null,
                components: e.components && typeof e.components === 'object' ? e.components : {},
              };
            })
          : [];

        return {
          ...s,
          backgroundColor:
            typeof s.backgroundColor === 'string'
              ? s.backgroundColor
              : typeof s.ambientColor === 'string'
              ? s.ambientColor
              : '#121629',
          worldWidth: typeof s.worldWidth === 'number' ? s.worldWidth : 1280,
          worldHeight: typeof s.worldHeight === 'number' ? s.worldHeight : 720,
          gridSize: typeof s.gridSize === 'number' ? s.gridSize : 32,
          snapToGrid: typeof s.snapToGrid === 'boolean' ? s.snapToGrid : true,
          showGrid: typeof s.showGrid === 'boolean' ? s.showGrid : true,
          groups: Array.isArray(s.groups) ? s.groups : [],
          entities,
        };
      });
    }

    if (Array.isArray(record.assets)) {
      record.assets = record.assets.map((rawAsset) => {
        const a = (rawAsset ?? {}) as Record<string, unknown>;
        return {
          ...a,
          mimeType: typeof a.mimeType === 'string' ? a.mimeType : 'image/png',
          isSpriteSheet: typeof a.isSpriteSheet === 'boolean' ? a.isSpriteSheet : false,
          frameCount: typeof a.frameCount === 'number' ? a.frameCount : 1,
          source: typeof a.source === 'string' ? a.source : 'User Import',
          license: typeof a.license === 'string' ? a.license : 'User / CC0',
          tags: Array.isArray(a.tags) ? a.tags : [],
        };
      });
    }
  }

  // Step 3: v2 -> v3
  if (currentVer < 3) {
    wasMigrated = true;
    record.schemaVersion = 3;

    if (Array.isArray(record.scenes)) {
      record.scenes = record.scenes.map((rawScene) => {
        const s = (rawScene ?? {}) as Record<string, unknown>;
        const entities = Array.isArray(s.entities)
          ? s.entities.map((rawEnt) => {
              const e = (rawEnt ?? {}) as Record<string, unknown>;
              return {
                ...e,
                parentId: typeof e.parentId === 'string' ? e.parentId : null,
              };
            })
          : [];

        return {
          ...s,
          environment3d:
            s.dimension === '3D' && !s.environment3d
              ? {
                  skyColor: '#1E293B',
                  horizonColor: '#0F172A',
                  fogEnabled: true,
                  fogColor: '#1E293B',
                  fogNear: 28,
                  fogFar: 110,
                  ambientColor: '#CBD5E1',
                  ambientIntensity: 0.7,
                  sunColor: '#FEF3C7',
                  sunIntensity: 1.4,
                  sunPosition: { x: 20, y: 30, z: 15 },
                  shadowsEnabled: true,
                  waterEnabled: false,
                  waterLevel: -0.3,
                }
              : s.environment3d,
          entities,
        };
      });
    }
  }

  // Step 4: v3 -> v4 (World & Level Studio: startSceneId, worldAtmosphere)
  if ((record.schemaVersion as number) === 3) {
    wasMigrated = true;
    record.schemaVersion = 4;
    if (typeof record.startSceneId !== 'string' && typeof record.activeSceneId === 'string') {
      record.startSceneId = record.activeSceneId;
    }
    if (Array.isArray(record.scenes)) {
      record.scenes = record.scenes.map((rawScene) => {
        const s = (rawScene ?? {}) as Record<string, unknown>;
        return {
          ...s,
          worldAtmosphere: s.worldAtmosphere ?? {
            timeOfDay: 'day',
            weather: 'clear',
            weatherIntensity: 0.4,
          },
        };
      });
    }
  }

  // Step 5: v4 -> v5 (Reusable Game Modules & Data Tables)
  if ((record.schemaVersion as number) === 4) {
    wasMigrated = true;
    record.schemaVersion = 5;
    if (!record.dataTables || typeof record.dataTables !== 'object' || Array.isArray(record.dataTables)) {
      record.dataTables = { items: [], shops: [], quests: [], npcs: [], pets: [], recipes: [] };
    }
  }

  // Step 6: v5 -> v6 (Visual Logic Studio: variables & ECA/node rules)
  if ((record.schemaVersion as number) === 5) {
    wasMigrated = true;
    record.schemaVersion = 6;
    if (!record.visualLogic || typeof record.visualLogic !== 'object' || Array.isArray(record.visualLogic)) {
      record.visualLogic = { variables: [], rules: [] };
    }
  }

  // Step 7: v6 -> v7 (UI Studio & Character/NPC/Pet Studio)
  if ((record.schemaVersion as number) === 6) {
    wasMigrated = true;
    record.schemaVersion = 7;
    if (!record.uiLayout || typeof record.uiLayout !== 'object' || Array.isArray(record.uiLayout)) {
      record.uiLayout = { screens: [] };
    }
    if (!Array.isArray(record.characters)) {
      record.characters = [];
    }
  }

  const parsed = ProjectSchema.safeParse(record);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const pathLabel = firstIssue ? firstIssue.path.join('.') : 'root';
    throw new Error(`Project Schema Validation ไม่ผ่านที่ ${pathLabel}: ${firstIssue?.message ?? 'Invalid data'}`);
  }

  return {
    project: parsed.data,
    migratedFromVersion: rawVersion,
    wasMigrated,
  };
}
