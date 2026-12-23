import React, { Suspense, lazy, useEffect, useState } from 'react';
import { StudioBridge } from './core/bridge/StudioBridge.js';
import { StudioProvider, useStudio } from './core/state/StudioContext.js';
import { GameEditorView } from './modules/scene-editor/GameEditorView.js';
import { AssetLibraryView } from './modules/asset-manager/AssetLibraryView.js';
import { NewGameView } from './modules/project-manager/NewGameView.js';
import { ProjectLibraryView } from './modules/project-manager/ProjectLibraryView.js';
import { GameTesterView } from './modules/testing/GameTesterView.js';

const ModelStudioView = lazy(() =>
  import('./modules/model-studio/ModelStudioView.js').then((m) => ({ default: m.ModelStudioView }))
);
const WorldStudioView = lazy(() =>
  import('./modules/world-studio/WorldStudioView.js').then((m) => ({ default: m.WorldStudioView }))
);
const GameModulesView = lazy(() =>
  import('./modules/game-modules/GameModulesView.js').then((m) => ({ default: m.GameModulesView }))
);
const VisualLogicView = lazy(() =>
  import('./modules/visual-logic/VisualLogicView.js').then((m) => ({ default: m.VisualLogicView }))
);
const UiStudioView = lazy(() =>
  import('./modules/ui-studio/UiStudioView.js').then((m) => ({ default: m.UiStudioView }))
);
const CharacterStudioView = lazy(() =>
  import('./modules/character-studio/CharacterStudioView.js').then((m) => ({ default: m.CharacterStudioView }))
);
const VfxStudioView = lazy(() =>
  import('./modules/vfx-studio/VfxStudioView.js').then((m) => ({ default: m.VfxStudioView }))
);
const AiStudioView = lazy(() =>
  import('./modules/ai-studio/AiStudioView.js').then((m) => ({ default: m.AiStudioView }))
);
const OneClickGameView = lazy(() =>
  import('./modules/one-click/OneClickGameView.js').then((m) => ({ default: m.OneClickGameView }))
);
import { BottomStatusBar } from './ui/layout/BottomStatusBar.js';
import { LeftNavRail } from './ui/layout/LeftNavRail.js';
import { TopHeaderBar } from './ui/layout/TopHeaderBar.js';
import { CommandPaletteModal } from './ui/layout/CommandPaletteModal.js';
import { HelpGuideDrawer } from './ui/layout/HelpGuideDrawer.js';
import { InteractiveTutorialModal } from './ui/layout/InteractiveTutorialModal.js';
import { MobileBottomNav } from './ui/layout/MobileBottomNav.js';
import { BlueprintScreenView } from './ui/screens/BlueprintScreenView.js';
import { ExportStudioView } from './ui/screens/ExportStudioView.js';
import { HomeView } from './ui/screens/HomeView.js';
import { SettingsView } from './ui/screens/SettingsView.js';

class StudioErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(error: Error) {
    void StudioBridge.reportLog('error', 'ui-boundary', error.message, { stack: error.stack }).catch(() => {});
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '40px', color: '#f8fafc', background: '#0b0d17', height: '100vh' }}>
          <h2>เกิดข้อผิดพลาดในหน้าต่างโปรแกรม (UI Error Recovery)</h2>
          <p style={{ color: '#94a3b8' }}>{this.state.message}</p>
          <button className="btn btn-primary" onClick={() => window.location.reload()}>
            โหลดหน้าต่างใหม่
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function StudioWorkspace() {
  const { screen, activeProject, saveActiveProject, toast, clearToast } = useStudio();
  const [commandOpen, setCommandOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (activeProject) {
          void saveActiveProject();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeProject, saveActiveProject]);

  const renderScreen = () => {
    switch (screen) {
      case 'home':
        return <HomeView />;
      case 'create-from-images':
        return (
          <Suspense fallback={<div className="card">กำลังโหลด One-Click Image-to-Game...</div>}>
            <OneClickGameView />
          </Suspense>
        );
      case 'projects':
        return <ProjectLibraryView />;
      case 'new-game':
        return <NewGameView />;
      case 'game-editor':
        return <GameEditorView />;
      case 'world-studio':
        return (
          <Suspense fallback={<div className="card">กำลังโหลด World Studio...</div>}>
            <WorldStudioView />
          </Suspense>
        );
      case 'model-studio':
        return (
          <Suspense fallback={<div className="card">กำลังโหลด Model Studio (Three.js)...</div>}>
            <ModelStudioView />
          </Suspense>
        );
      case 'game-modules':
        return (
          <Suspense fallback={<div className="card">กำลังโหลด Game Modules...</div>}>
            <GameModulesView />
          </Suspense>
        );
      case 'ui-studio':
        return (
          <Suspense fallback={<div className="card">กำลังโหลด UI Studio...</div>}>
            <UiStudioView />
          </Suspense>
        );
      case 'character-studio':
        return (
          <Suspense fallback={<div className="card">กำลังโหลด Character Studio...</div>}>
            <CharacterStudioView />
          </Suspense>
        );
      case 'vfx-studio':
        return (
          <Suspense fallback={<div className="card">กำลังโหลด POP VFX STUDIO...</div>}>
            <VfxStudioView />
          </Suspense>
        );
      case 'visual-logic':
        return (
          <Suspense fallback={<div className="card">กำลังโหลด Visual Logic Studio...</div>}>
            <VisualLogicView />
          </Suspense>
        );
      case 'ai-studio':
        return (
          <Suspense fallback={<div className="card">กำลังโหลด AI Studio...</div>}>
            <AiStudioView />
          </Suspense>
        );
      case 'asset-library':
        return <AssetLibraryView />;
      case 'game-tester':
        return <GameTesterView />;
      case 'export-studio':
        return <ExportStudioView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <BlueprintScreenView screenId={screen} />;
    }
  };

  return (
    <div className="studio-shell">
      <TopHeaderBar
        onOpenCommandPalette={() => setCommandOpen(true)}
        onOpenHelp={() => setHelpOpen(true)}
        onOpenTutorial={() => setTutorialOpen(true)}
      />
      <div className="studio-body">
        <LeftNavRail />
        <main className="studio-main">{renderScreen()}</main>
      </div>
      <BottomStatusBar />
      <MobileBottomNav />
      <CommandPaletteModal
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        onOpenHelp={() => setHelpOpen(true)}
      />
      <HelpGuideDrawer open={helpOpen} onClose={() => setHelpOpen(false)} />
      <InteractiveTutorialModal open={tutorialOpen} onClose={() => setTutorialOpen(false)} />

      {toast && (
        <div
          className="toast-banner"
          data-testid="studio-toast"
          style={{
            borderColor:
              toast.kind === 'error'
                ? 'var(--status-danger)'
                : toast.kind === 'success'
                ? 'var(--status-success)'
                : 'var(--blue-primary)',
          }}
        >
          <span style={{ flex: 1 }}>{toast.text}</span>
          <button className="btn btn-sm" onClick={clearToast}>
            OK
          </button>
        </div>
      )}
    </div>
  );
}

export function App() {
  return (
    <StudioErrorBoundary>
      <StudioProvider>
        <StudioWorkspace />
      </StudioProvider>
    </StudioErrorBoundary>
  );
}

export default App;
