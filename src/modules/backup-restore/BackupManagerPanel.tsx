import { useCallback, useEffect, useState } from 'react';
import { Archive, CheckCircle2, RotateCcw, ShieldCheck } from 'lucide-react';
import type { BackupRecord } from '../../shared/types/api.js';
import { StudioBridge } from '../../core/bridge/StudioBridge.js';
import { useStudio } from '../../core/state/StudioContext.js';

export function BackupManagerPanel() {
  const { activeProject, projects, settings, openProjectById, refreshProjects, refreshHealth, showToast } = useStudio();
  const isTh = settings.locale === 'th';

  const [selectedProjectId, setSelectedProjectId] = useState<string>(activeProject?.id ?? projects[0]?.id ?? '');
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!selectedProjectId && (activeProject?.id || projects[0]?.id)) {
      setSelectedProjectId(activeProject?.id ?? projects[0]?.id ?? '');
    }
  }, [activeProject?.id, projects, selectedProjectId]);

  const loadBackups = useCallback(async () => {
    if (!selectedProjectId) {
      setBackups([]);
      return;
    }
    try {
      const list = await StudioBridge.listBackups(selectedProjectId);
      setBackups(list);
    } catch {
      setBackups([]);
    }
  }, [selectedProjectId]);

  useEffect(() => {
    void loadBackups();
  }, [loadBackups]);

  const handleCreateBackup = async () => {
    if (!selectedProjectId) return;
    setBusy(true);
    try {
      await StudioBridge.createBackup(
        selectedProjectId,
        label.trim() || (isTh ? 'จุดสำรองด้วยตนเอง' : 'Manual Backup')
      );
      setLabel('');
      await Promise.all([loadBackups(), refreshHealth()]);
      showToast('success', isTh ? 'สร้างชุดสำรองข้อมูลพร้อม SHA-256 สำเร็จ' : 'Backup created');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'สำรองข้อมูลไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (backupId: string) => {
    if (!selectedProjectId) return;
    setBusy(true);
    try {
      const res = await StudioBridge.verifyBackup(selectedProjectId, backupId);
      showToast(
        res.valid ? 'success' : 'error',
        res.valid
          ? isTh
            ? `ตรวจสอบผ่าน (SHA-256 ตรงกัน: ${res.actualSha256.slice(0, 12)}...)`
            : `Verified OK (${res.actualSha256.slice(0, 12)}...)`
          : res.error || 'Backup invalid'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (backupId: string) => {
    if (!selectedProjectId) return;
    setBusy(true);
    try {
      const res = await StudioBridge.restoreBackup(selectedProjectId, backupId);
      await Promise.all([loadBackups(), refreshProjects(), refreshHealth()]);
      if (activeProject?.id === selectedProjectId) {
        await openProjectById(selectedProjectId, false);
      }
      showToast(
        'success',
        isTh
          ? `กู้คืน "${res.projectName}" สำเร็จ (สร้างจุดสำรองก่อนกู้คืน ${res.preRestoreBackupId})`
          : `Restored "${res.projectName}" safely`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'กู้คืนข้อมูลไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Archive size={18} color="var(--blue-neon)" />
          <strong>{isTh ? 'ระบบสำรองและกู้คืนข้อมูล (Backup & Staged Restore)' : 'Backup & Restore'}</strong>
        </div>
        <select
          className="select"
          style={{ width: '260px' }}
          data-testid="select-backup-project"
          value={selectedProjectId}
          onChange={(e) => setSelectedProjectId(e.target.value)}
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.dimension})
            </option>
          ))}
        </select>
      </div>

      {!selectedProjectId ? (
        <div style={{ color: 'var(--text-secondary)' }}>
          {isTh ? 'ยังไม่มีโปรเจกต์ให้สำรองข้อมูล' : 'No projects available for backup.'}
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input
              className="input"
              style={{ flex: '1 1 240px' }}
              data-testid="input-backup-label"
              placeholder={isTh ? 'ตั้งชื่อจุดสำรอง เช่น Checkpoint ก่อนแก้ไข' : 'Backup label...'}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
            <button
              className="btn btn-primary"
              data-testid="btn-create-backup"
              disabled={busy}
              onClick={() => void handleCreateBackup()}
            >
              <ShieldCheck size={15} />
              {isTh ? 'สร้างจุดสำรองตอนนี้' : 'Create Backup Now'}
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {backups.map((b) => (
              <div
                key={b.id}
                className="card-elevated"
                data-testid={`backup-row-${b.id}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  flexWrap: 'wrap',
                  padding: '10px 12px',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <strong>{b.label}</strong>
                    <span className="badge">{b.kind}</span>
                    <span className="badge badge-info">v{b.schemaVersion}</span>
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                    {b.id} • SHA256: {b.sha256.slice(0, 12)}... • {b.sizeBytes} bytes
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    className="btn btn-sm"
                    data-testid={`btn-verify-backup-${b.id}`}
                    disabled={busy}
                    onClick={() => void handleVerify(b.id)}
                  >
                    <CheckCircle2 size={14} />
                    {isTh ? 'ตรวจไฟล์' : 'Verify'}
                  </button>
                  <button
                    className="btn btn-primary btn-sm"
                    data-testid={`btn-restore-backup-${b.id}`}
                    disabled={busy}
                    onClick={() => void handleRestore(b.id)}
                  >
                    <RotateCcw size={14} />
                    {isTh ? 'กู้คืน' : 'Restore'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
