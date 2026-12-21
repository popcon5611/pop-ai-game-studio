import { Lock, Wrench } from 'lucide-react';
import { STUDIO_SCREENS } from '../../core/registry/moduleRegistry.js';
import { useStudio } from '../../core/state/StudioContext.js';
import type { ScreenId } from '../../shared/types/contracts.js';

export function BlueprintScreenView({ screenId }: { screenId: ScreenId }) {
  const { settings, setScreen } = useStudio();
  const isTh = settings.locale === 'th';
  const meta = STUDIO_SCREENS.find((s) => s.screenId === screenId);

  if (!meta) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '900px' }}>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
          <h2 style={{ margin: 0, fontSize: '20px' }}>{isTh ? meta.titleTh : meta.titleEn}</h2>
          <span className="badge badge-warning" data-testid="planned-milestone-badge">
            <Lock size={12} />
            {isTh ? `รอพัฒนาใน ${meta.milestone} (ยังไม่เปิดใช้งานใน V0.1)` : `Planned for ${meta.milestone} (Disabled in V0.1)`}
          </span>
        </div>

        <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
          {isTh ? meta.descriptionTh : meta.descriptionEn}
        </p>

        <div className="card-elevated" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
          <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
            <Wrench size={14} style={{ verticalAlign: 'middle', marginRight: '6px' }} />
            {isTh
              ? `สถาปัตยกรรมและ Interface ของโมดูล "${meta.key}" ถูกกำหนดไว้ใน src/shared/types/contracts.ts แล้ว เพื่อให้นักพัฒนาในเฟสถัดไปต่อยอดได้ทันที`
              : `Module contract for "${meta.key}" is prepared in src/shared/types/contracts.ts.`}
          </div>
          <button className="btn" disabled>
            {isTh ? `เปิดใช้งาน ${meta.titleEn} (${meta.milestone})` : `Launch (${meta.milestone})`}
          </button>
        </div>

        <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
          <button className="btn btn-primary btn-sm" onClick={() => setScreen('game-editor')}>
            {isTh ? 'กลับไปที่ Game Editor (V0.1)' : 'Return to Game Editor'}
          </button>
          <button className="btn btn-sm" onClick={() => setScreen('projects')}>
            {isTh ? 'ไปที่คลังโปรเจกต์' : 'Project Library'}
          </button>
        </div>
      </div>
    </div>
  );
}
