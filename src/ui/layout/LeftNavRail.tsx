import {
  Blocks,
  Bot,
  Box,
  Cpu,
  FolderKanban,
  Globe2,
  Home,
  Images,
  Layers,
  LayoutTemplate,
  PlayCircle,
  PlusSquare,
  Settings,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  Wand2,
} from 'lucide-react';
import { STUDIO_SCREENS } from '../../core/registry/moduleRegistry.js';
import { useStudio } from '../../core/state/StudioContext.js';
import type { ScreenId } from '../../shared/types/contracts.js';

function getScreenIcon(id: ScreenId) {
  switch (id) {
    case 'home':
      return <Home size={15} />;
    case 'create-from-images':
      return <Wand2 size={15} />;
    case 'projects':
      return <FolderKanban size={15} />;
    case 'new-game':
      return <PlusSquare size={15} />;
    case 'game-editor':
      return <Layers size={15} />;
    case 'world-studio':
      return <Globe2 size={15} />;
    case 'model-studio':
      return <Box size={15} />;
    case 'character-studio':
      return <Users size={15} />;
    case 'vfx-studio':
      return <Sparkles size={15} />;
    case 'asset-library':
      return <Images size={15} />;
    case 'game-modules':
      return <Blocks size={15} />;
    case 'visual-logic':
      return <Cpu size={15} />;
    case 'ui-studio':
      return <LayoutTemplate size={15} />;
    case 'ai-studio':
      return <Bot size={15} />;
    case 'game-tester':
      return <PlayCircle size={15} />;
    case 'export-studio':
      return <Upload size={15} />;
    case 'settings':
      return <Settings size={15} />;
  }
}

export function LeftNavRail() {
  const { screen, setScreen, settings, health } = useStudio();
  const isTh = settings.locale === 'th';

  return (
    <aside className="left-rail">
      <div className="rail-nav" role="navigation" aria-label="Main Navigation">
        {STUDIO_SCREENS.map((item) => {
          const isCurrent = screen === item.screenId;
          return (
            <button
              key={item.screenId}
              type="button"
              data-testid={`nav-${item.screenId}`}
              className={`rail-item ${isCurrent ? 'active' : ''}`}
              onClick={() => setScreen(item.screenId)}
            >
              <span className="rail-item-left">
                {getScreenIcon(item.screenId)}
                <span className="rail-item-label">{isTh ? item.titleTh : item.titleEn}</span>
              </span>
              <span className={`milestone-dot ${item.status}`}>{item.milestone.split(' ')[0]}</span>
            </button>
          );
        })}
      </div>

      <div className="local-first-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, color: 'var(--status-success)' }}>
          <ShieldCheck size={14} />
          <span>Local-first</span>
        </div>
        <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '4px' }}>
          {isTh ? 'ทำงานออฟไลน์ได้ • ไม่บังคับใช้ AI' : 'Works offline • No AI required'}
        </div>
        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '6px' }}>
          {isTh ? 'พื้นที่ Drive D:' : 'Drive D: Free'}:{' '}
          <strong style={{ color: 'var(--text-primary)' }}>
            {health?.disk.freeGB ?? '--'} GB
          </strong>{' '}
          / {health?.disk.totalGB ?? '--'} GB
        </div>
      </div>
    </aside>
  );
}
