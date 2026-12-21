import { t } from '../../core/i18n/translations.js';
import { useStudio } from '../../core/state/StudioContext.js';

export function BottomStatusBar() {
  const { activeProject, isDirty, settings, health } = useStudio();
  const isTh = settings.locale === 'th';

  return (
    <footer className="studio-footer">
      <div className="footer-group">
        <span>
          {activeProject ? (
            <>
              <strong>{activeProject.name}</strong> • v{activeProject.version} • Schema v{activeProject.schemaVersion}
            </>
          ) : (
            t(settings.locale, 'noProjectOpen')
          )}
        </span>
        {activeProject && (
          <span style={{ color: isDirty ? 'var(--status-warning)' : 'var(--status-success)' }}>
            {isDirty
              ? t(settings.locale, 'unsavedChanges')
              : `${t(settings.locale, 'saved')}: ${new Date(activeProject.updatedAt).toLocaleTimeString(isTh ? 'th-TH' : 'en-US')}`}
          </span>
        )}
      </div>

      <div className="footer-group">
        <span className={`badge ${health?.status === 'healthy' ? 'badge-success' : 'badge-warning'}`}>
          {health?.status === 'healthy' ? t(settings.locale, 'statusReady') : 'Offline'}
        </span>
        <span>
          {t(settings.locale, 'modeLabel')}:{' '}
          <strong>{settings.editorMode === 'easy' ? 'Easy Mode' : 'Advanced Mode'}</strong>
        </span>
        <span>
          {t(settings.locale, 'ramLabel')}: {health ? `${health.memory.rssMB} MB (Server)` : '--'}
        </span>
      </div>
    </footer>
  );
}
