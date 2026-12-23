import type { GameDimension, GameProject, MultiplayerMode, PlatformTarget, SceneEntity } from '../schema/projectSchema.js';
import type { BackupRecord, BackupVerifyResult, DiagnosticCheck, ProjectSummary, RestoreBackupResult, StudioSettings, SystemHealthReport } from './api.js';

export type ScreenId =
  | 'home'
  | 'create-from-images'
  | 'projects'
  | 'new-game'
  | 'game-editor'
  | 'world-studio'
  | 'model-studio'
  | 'character-studio'
  | 'vfx-studio'
  | 'asset-library'
  | 'game-modules'
  | 'visual-logic'
  | 'ui-studio'
  | 'ai-studio'
  | 'game-tester'
  | 'export-studio'
  | 'settings';

export type ModuleMilestoneStatus = 'active' | 'foundation' | 'planned';

export interface SubsystemMetadata {
  key: string;
  screenId: ScreenId;
  titleTh: string;
  titleEn: string;
  status: ModuleMilestoneStatus;
  milestone: string;
  descriptionTh: string;
  descriptionEn: string;
}

// 1. Studio Core
export interface IStudioCore {
  readonly version: string;
  getHealth(): Promise<SystemHealthReport>;
  getSettings(): Promise<StudioSettings>;
  updateSettings(partial: Partial<StudioSettings>): Promise<StudioSettings>;
}

// 2. Project Manager
export interface IProjectManager {
  listProjects(): Promise<ProjectSummary[]>;
  openProject(projectId: string): Promise<GameProject>;
  saveProject(project: GameProject): Promise<GameProject>;
  deleteProject(projectId: string): Promise<void>;
}

// 3. Scene Editor
export interface ISceneEditor {
  readonly supportedDimensions: GameDimension[];
  addEntity(sceneId: string, entity: Omit<SceneEntity, 'id'>): SceneEntity;
  updateEntityTransform(sceneId: string, entityId: string, patch: Partial<Pick<SceneEntity, 'position' | 'rotation' | 'scale'>>): void;
}

// 4. Game Runtime (V0.2 Phaser / V0.3 Three.js / V0.4 Rapier)
export interface IGameRuntime {
  readonly engineName: 'phaser' | 'threejs' | 'rapier-hybrid';
  readonly isImplemented: boolean;
  startPlaytest(project: GameProject, sceneId: string): Promise<void>;
  stopPlaytest(): Promise<void>;
}

// 5. Asset Manager (V0.3+)
export interface IAssetManager {
  readonly isImplemented: boolean;
  listProjectAssets(projectId: string): Promise<GameProject['assets']>;
}

// 6. Module Manager (V0.5)
export interface IGameModuleManager {
  readonly isImplemented: boolean;
  listAvailableModules(): Promise<Array<{ key: string; nameTh: string; nameEn: string; category: string }>>;
}

// 7. Visual Logic (V0.5)
export interface IVisualLogicEngine {
  readonly isImplemented: boolean;
  readonly modes: Array<'eca_easy' | 'node_graph_advanced'>;
}

// 8. UI Editor (V0.6)
export interface IUIEditor {
  readonly isImplemented: boolean;
  readonly supportedViewports: Array<{ width: number; height: number }>;
}

// 9. AI Provider (V0.6 - Offline-first, Pluggable, Optional)
export interface IAIProvider {
  readonly providerId: string;
  readonly requiresNetwork: boolean;
  readonly isConfigured: boolean;
}

// 10. Import / Export (V0.7-V0.8)
export interface IImportExportService {
  readonly isZipImportImplemented: boolean;
  validateArchiveSafety(entryPaths: string[], totalBytes: number): { safe: boolean; reason?: string };
}

// 11. Backup / Restore (V0.1 Active)
export interface IBackupRestoreService {
  listBackups(projectId: string): Promise<BackupRecord[]>;
  createBackup(projectId: string, label: string, kind?: BackupRecord['kind']): Promise<BackupRecord>;
  verifyBackup(projectId: string, backupId: string): Promise<BackupVerifyResult>;
  restoreBackup(projectId: string, backupId: string): Promise<RestoreBackupResult>;
}

// 12. Testing & Diagnostics (V0.1 Foundation Self-Check + V0.2 Playtest)
export interface ITestingDiagnosticsService {
  runFoundationSelfCheck(): Promise<DiagnosticCheck[]>;
}

// 13. Platform Adapter (Strictly separated: Roblox, Unity, Web)
export interface AdapterValidationIssue {
  severity: 'error' | 'warning' | 'info';
  code: string;
  messageTh: string;
  messageEn: string;
}

export interface AdapterValidationResult {
  platform: PlatformTarget;
  readyForSchema: boolean;
  exportImplemented: boolean;
  targetMilestone: string;
  issues: AdapterValidationIssue[];
}

export interface IPlatformAdapter {
  readonly platform: PlatformTarget;
  readonly displayName: string;
  readonly targetMilestone: string;
  readonly isExportImplemented: boolean;
  readonly capabilities: {
    dimensions: GameDimension[];
    multiplayer: MultiplayerMode[];
    maxRecommendedEntities: number;
    outputFormat: string;
  };
  validateProjectReadiness(project: GameProject): AdapterValidationResult;
}

// 14. Declarative Plugin / Extension Manifest Contract (V0.7+ — zero automatic arbitrary script execution)
export interface IStudioPluginManifest {
  readonly id: string;
  readonly version: string;
  readonly displayNameTh: string;
  readonly displayNameEn: string;
  readonly trustLevel: 'builtin' | 'declarative_only';
  readonly permissions: Array<'read_project' | 'add_templates' | 'add_assets'>;
  readonly entrySchemaVersion: number;
}
