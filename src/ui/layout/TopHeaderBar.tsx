import { Gamepad2, Globe, GraduationCap, HelpCircle, Power, Search, Sliders } from 'lucide-react';
import { StudioBridge } from '../../core/bridge/StudioBridge.js';
import { t } from '../../core/i18n/translations.js';
import { useStudio } from '../../core/state/StudioContext.js';
import type { ScreenId } from '../../shared/types/contracts.js';

const TOP_TABS: Array<{ id: ScreenId; labelTh: string; labelEn: string }> = [
  { id: 'game-editor', labelTh: 'Game Studio', labelEn: 'Game Studio' },
  { id: 'world-studio', labelTh: 'World Studio', labelEn: 'World Studio' },
  { id: 'model-studio', labelTh: 'Model Studio', labelEn: 'Model Studio' },
  { id: 'character-studio', labelTh: 'Character Studio', labelEn: 'Character Studio' },
  { id: 'vfx-studio', labelTh: 'VFX Studio', labelEn: 'VFX Studio' },
  { id: 'ui-studio', labelTh: 'UI Studio', labelEn: 'UI Studio' },
  { id: 'visual-logic', labelTh: 'Visual Logic', labelEn: 'Visual Logic' },
  { id: 'ai-studio', labelTh: 'AI Studio', labelEn: 'AI Studio' },
];

export function TopHeaderBar({
  onOpenCommandPalette,
  onOpenHelp,
  onOpenTutorial,
}: {
  onOpenCommandPalette?: () => void;
  onOpenHelp?: () => void;
  onOpenTutorial?: () => void;
}) {
  const { screen, setScreen, settings, updateSettings, showToast } = useStudio();
  const isTh = settings.locale === 'th';

  const handleCloseStudio = async () => {
    const ok = window.confirm(
      isTh ? 'ต้องการปิด POP AI GAME STUDIO และบันทึกสถานะฐานข้อมูลใช่หรือไม่?' : 'Close POP AI GAME STUDIO?'
    );
    if (!ok) return;
    try {
      await StudioBridge.shutdown();
      showToast('info', isTh ? 'กำลังปิดโปรแกรม...' : 'Shutting down...');
      window.close();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Shutdown failed');
    }
  };

  return (
    <header className="studio-header">
      <div className="brand-group" style={{ cursor: 'pointer' }} onClick={() => setScreen('home')}>
        <div className="brand-icon">
          <Gamepad2 size={18} color="#FFFFFF" />
        </div>
        <div>
          <div className="brand-name">{t(settings.locale, 'brandTitle')}</div>
          <div className="brand-sub">{t(settings.locale, 'brandSubtitle')}</div>
        </div>
      </div>

      <nav className="header-tabs" aria-label="Studio Quick Tabs">
        {TOP_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`header-tab ${screen === tab.id ? 'active' : ''}`}
            onClick={() => setScreen(tab.id)}
          >
            {isTh ? tab.labelTh : tab.labelEn}
          </button>
        ))}
      </nav>

      <div className="header-actions">
        <button
          type="button"
          className="btn btn-sm"
          data-testid="btn-command-palette"
          onClick={() => onOpenCommandPalette?.()}
          title={isTh ? 'ค้นหาเครื่องมือและคำสั่ง (Ctrl+K)' : 'Search tools & commands (Ctrl+K)'}
        >
          <Search size={14} />
          Ctrl+K
        </button>

        <button
          type="button"
          className="btn btn-sm"
          data-testid="btn-interactive-tutorial"
          onClick={() => onOpenTutorial?.()}
          title={isTh ? 'สอนสร้างเกม 5 ขั้นตอน' : 'Interactive 5-Step Tutorial'}
        >
          <GraduationCap size={14} />
          {isTh ? 'สอนใช้งาน' : 'Tutorial'}
        </button>

        <button
          type="button"
          className="btn btn-sm"
          data-testid="btn-help-drawer"
          onClick={() => onOpenHelp?.()}
          title={isTh ? 'คู่มือช่วยเหลือภาษาไทย' : 'Plain-language Help Guide'}
        >
          <HelpCircle size={14} />
          {isTh ? 'ช่วยเหลือ' : 'Help'}
        </button>

        <button
          type="button"
          className="btn btn-sm"
          data-testid="toggle-editor-mode"
          onClick={() =>
            void updateSettings({
              editorMode: settings.editorMode === 'easy' ? 'advanced' : 'easy',
            })
          }
          title={isTh ? 'สลับ Easy Mode / Advanced Mode' : 'Switch Easy / Advanced Mode'}
        >
          <Sliders size={14} />
          {settings.editorMode === 'easy' ? 'Easy Mode' : 'Advanced Mode'}
        </button>

        <button
          type="button"
          className="btn btn-sm"
          data-testid="toggle-locale"
          onClick={() =>
            void updateSettings({
              locale: settings.locale === 'th' ? 'en' : 'th',
            })
          }
        >
          <Globe size={14} />
          {settings.locale === 'th' ? 'ไทย' : 'EN'}
        </button>

        <button
          type="button"
          className="btn btn-danger btn-sm"
          data-testid="btn-close-studio"
          onClick={() => void handleCloseStudio()}
          title={t(settings.locale, 'closeStudio')}
        >
          <Power size={14} />
        </button>
      </div>
    </header>
  );
}
