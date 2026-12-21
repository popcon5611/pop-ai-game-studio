import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { GameProject } from '../../shared/schema/projectSchema.js';
import type { ProjectSummary, StudioSettings, SystemHealthReport } from '../../shared/types/api.js';
import type { ScreenId } from '../../shared/types/contracts.js';
import { StudioBridge } from '../bridge/StudioBridge.js';
import { formatFriendlyThaiError } from '../errors/errorGuidance.js';

interface ToastMessage {
  id: string;
  kind: 'success' | 'error' | 'info';
  text: string;
}

interface StudioContextValue {
  screen: ScreenId;
  setScreen: (screen: ScreenId) => void;
  settings: StudioSettings;
  updateSettings: (patch: Partial<StudioSettings>) => Promise<void>;
  projects: ProjectSummary[];
  refreshProjects: () => Promise<void>;
  activeProject: GameProject | null;
  setActiveProject: (project: GameProject | null) => void;
  isDirty: boolean;
  isSaving: boolean;
  openProjectById: (projectId: string, navigateToEditor?: boolean) => Promise<void>;
  updateActiveProject: (updater: (prev: GameProject) => GameProject) => void;
  saveActiveProject: () => Promise<void>;
  deleteProjectById: (projectId: string) => Promise<void>;
  health: SystemHealthReport | null;
  refreshHealth: () => Promise<void>;
  toast: ToastMessage | null;
  showToast: (kind: ToastMessage['kind'], text: string) => void;
  clearToast: () => void;
}

const DEFAULT_SETTINGS: StudioSettings = {
  locale: 'th',
  editorMode: 'easy',
  qualityPreset: 'auto',
  autoSave: true,
  autoBackupOnSave: true,
};

const StudioContext = createContext<StudioContextValue | null>(null);

export function StudioProvider({ children }: { children: React.ReactNode }) {
  const [screen, setScreen] = useState<ScreenId>('home');
  const [settings, setSettings] = useState<StudioSettings>(DEFAULT_SETTINGS);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [activeProject, setActiveProjectState] = useState<GameProject | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [health, setHealth] = useState<SystemHealthReport | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback((kind: ToastMessage['kind'], text: string) => {
    setToast({ id: String(Date.now()), kind, text });
  }, []);

  const clearToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const refreshHealth = useCallback(async () => {
    try {
      const report = await StudioBridge.getHealth();
      setHealth(report);
    } catch {
      // handled gracefully in status bar
    }
  }, []);

  const refreshProjects = useCallback(async () => {
    const list = await StudioBridge.listProjects();
    setProjects(list);
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const [loadedSettings, loadedProjects, loadedHealth] = await Promise.all([
          StudioBridge.getSettings(),
          StudioBridge.listProjects(),
          StudioBridge.getHealth(),
        ]);
        setSettings(loadedSettings);
        setProjects(loadedProjects);
        setHealth(loadedHealth);
      } catch (err) {
        const guided = formatFriendlyThaiError(err);
        showToast('error', `${guided.titleTh} — แนะนำ: ${guided.fixStepsTh[0] ?? ''}`);
      }
    })();

    const healthTimer = setInterval(() => {
      void refreshHealth();
    }, 10000);
    return () => clearInterval(healthTimer);
  }, [refreshHealth, showToast]);

  const updateSettings = useCallback(
    async (patch: Partial<StudioSettings>) => {
      const updated = await StudioBridge.updateSettings(patch);
      setSettings(updated);
    },
    []
  );

  const setActiveProject = useCallback((project: GameProject | null) => {
    setActiveProjectState(project);
    setIsDirty(false);
  }, []);

  const openProjectById = useCallback(
    async (projectId: string, navigateToEditor = true) => {
      const loaded = await StudioBridge.openProject(projectId);
      setActiveProjectState(loaded);
      setIsDirty(false);
      if (navigateToEditor) {
        setScreen('game-editor');
      }
    },
    []
  );

  const updateActiveProject = useCallback((updater: (prev: GameProject) => GameProject) => {
    setActiveProjectState((prev) => {
      if (!prev) return prev;
      return updater(prev);
    });
    setIsDirty(true);
  }, []);

  const saveActiveProject = useCallback(async () => {
    if (!activeProject) return;
    setIsSaving(true);
    try {
      const saved = await StudioBridge.saveProject(activeProject);
      setActiveProjectState(saved);
      setIsDirty(false);
      await Promise.all([refreshProjects(), refreshHealth()]);
      showToast('success', settings.locale === 'th' ? `บันทึกโปรเจกต์ "${saved.name}" สำเร็จ` : `Saved "${saved.name}"`);
    } catch (err) {
      const guided = formatFriendlyThaiError(err);
      showToast('error', `${guided.titleTh} — แนะนำ: ${guided.fixStepsTh[0] ?? ''}`);
    } finally {
      setIsSaving(false);
    }
  }, [activeProject, refreshHealth, refreshProjects, settings.locale, showToast]);

  const deleteProjectById = useCallback(
    async (projectId: string) => {
      await StudioBridge.deleteProject(projectId);
      if (activeProject?.id === projectId) {
        setActiveProjectState(null);
        setIsDirty(false);
      }
      await Promise.all([refreshProjects(), refreshHealth()]);
      showToast('info', settings.locale === 'th' ? 'ลบโปรเจกต์เรียบร้อยแล้ว' : 'Project deleted');
    },
    [activeProject?.id, refreshHealth, refreshProjects, settings.locale, showToast]
  );

  return (
    <StudioContext.Provider
      value={{
        screen,
        setScreen,
        settings,
        updateSettings,
        projects,
        refreshProjects,
        activeProject,
        setActiveProject,
        isDirty,
        isSaving,
        openProjectById,
        updateActiveProject,
        saveActiveProject,
        deleteProjectById,
        health,
        refreshHealth,
        toast,
        showToast,
        clearToast,
      }}
    >
      {children}
    </StudioContext.Provider>
  );
}

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio must be used inside StudioProvider');
  return ctx;
}
