import { useEffect, useState } from 'react';
import { Sliders } from 'lucide-react';
import type { StudioLogEntry } from '../../shared/types/api.js';
import { StudioBridge } from '../../core/bridge/StudioBridge.js';
import { useStudio } from '../../core/state/StudioContext.js';
import { BackupManagerPanel } from '../../modules/backup-restore/BackupManagerPanel.js';
import { BUILTIN_SAFE_EXTENSIONS } from '../../shared/plugins/pluginManifest.js';

export function SettingsView() {
  const { settings, updateSettings, showToast } = useStudio();
  const isTh = settings.locale === 'th';
  const [logs, setLogs] = useState<StudioLogEntry[]>([]);

  useEffect(() => {
    void StudioBridge.listLogs()
      .then(setLogs)
      .catch(() => setLogs([]));
  }, []);

  const handleSettingChange = async (patch: Parameters<typeof updateSettings>[0]) => {
    try {
      await updateSettings(patch);
      showToast('success', isTh ? 'บันทึกการตั้งค่าแล้ว' : 'Settings saved');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to save settings');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '1040px' }}>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Sliders size={18} color="var(--purple-neon)" />
          <h2 style={{ margin: 0, fontSize: '20px' }}>{isTh ? 'ตั้งค่าระบบ (Settings)' : 'Studio Settings'}</h2>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
          <div>
            <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px' }}>
              {isTh ? 'ภาษา (Language)' : 'Language'}
            </label>
            <select
              className="select"
              value={settings.locale}
              onChange={(e) => void handleSettingChange({ locale: e.target.value as 'th' | 'en' })}
            >
              <option value="th">ภาษาไทย (ค่าเริ่มต้น)</option>
              <option value="en">English</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px' }}>
              {isTh ? 'โหมดการทำงาน (Mode)' : 'Workspace Mode'}
            </label>
            <select
              className="select"
              value={settings.editorMode}
              onChange={(e) => void handleSettingChange({ editorMode: e.target.value as 'easy' | 'advanced' })}
            >
              <option value="easy">Easy Mode (No-Code สำหรับผู้เริ่มต้น)</option>
              <option value="advanced">Advanced Mode (แสดง ID และ Transform เต็มรูปแบบ)</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px' }}>
              {isTh ? 'ระดับกราฟิก (GTX 1060 6GB Target)' : 'Quality Preset'}
            </label>
            <select
              className="select"
              value={settings.qualityPreset}
              onChange={(e) =>
                void handleSettingChange({ qualityPreset: e.target.value as 'auto' | 'low' | 'medium' | 'high' })
              }
            >
              <option value="auto">Auto (แนะนำสำหรับ GTX 1060)</option>
              <option value="low">Low (ประหยัด RAM / GPU สูงสุด)</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={settings.autoBackupOnSave}
              onChange={(e) => void handleSettingChange({ autoBackupOnSave: e.target.checked })}
            />
            <span>{isTh ? 'สำรองข้อมูลอัตโนมัติทุกครั้งที่บันทึกโปรเจกต์' : 'Auto-backup on project save'}</span>
          </label>
        </div>
      </div>

      <BackupManagerPanel />

      <div className="card" data-testid="declarative-plugins-panel">
        <div style={{ fontWeight: 700, marginBottom: '6px' }}>
          {isTh ? 'สถาปัตยกรรม Plugin & Extension แบบปลอดภัย (Declarative Only)' : 'Safe Declarative Plugin Architecture'}
        </div>
        <div style={{ fontSize: '12px', color: '#94A3B8', marginBottom: '10px' }}>
          {isTh
            ? 'รองรับส่วนขยายข้อมูลแบบ Declarative (allowArbitraryCode: false) — ไม่อนุญาตให้รันสคริปต์ที่ไม่น่าเชื่อถือโดยอัตโนมัติ'
            : 'Supports declarative data packs only (allowArbitraryCode: false) — untrusted code execution is strictly disabled.'}
        </div>
        <div style={{ display: 'grid', gap: '8px' }}>
          {BUILTIN_SAFE_EXTENSIONS.map((ext) => (
            <div key={ext.id} className="card-elevated" style={{ padding: '8px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px' }}>
              <div>
                <strong>{ext.nameTh}</strong> <span style={{ color: '#22D3EE' }}>v{ext.version}</span>
                <div style={{ color: '#94A3B8', marginTop: '2px' }}>{ext.descriptionTh}</div>
              </div>
              <span className="badge badge-success">Safe (No Code Exec)</span>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <div style={{ fontWeight: 700, marginBottom: '8px' }}>
          {isTh ? 'บันทึกการทำงานและข้อผิดพลาดล่าสุด (System Logs)' : 'Recent System Logs'}
        </div>
        <div style={{ maxHeight: '200px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {logs.length === 0 ? (
            <div style={{ color: 'var(--text-secondary)', fontSize: '12px' }}>No log entries yet.</div>
          ) : (
            logs.slice(0, 15).map((entry) => (
              <div
                key={entry.id}
                className="card-elevated"
                style={{ padding: '6px 10px', fontSize: '12px', display: 'flex', justifyContent: 'space-between', gap: '8px' }}
              >
                <span>
                  <span className={`badge ${entry.level === 'error' ? 'badge-danger' : 'badge-info'}`} style={{ marginRight: '6px' }}>
                    {entry.level}
                  </span>
                  [{entry.category}] {entry.message}
                </span>
                <span style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                  {new Date(entry.createdAt).toLocaleTimeString()}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
