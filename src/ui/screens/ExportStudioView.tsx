import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileCheck2, ShieldCheck, Smartphone, Upload } from 'lucide-react';
import { StudioBridge } from '../../core/bridge/StudioBridge.js';
import { useStudio } from '../../core/state/StudioContext.js';
import { runPreBuildReadinessCheck } from '../../shared/export/preBuildValidator.js';

export function ExportStudioView() {
  const { activeProject, settings, setScreen, showToast } = useStudio();
  const isTh = settings.locale === 'th';

  const [exporting, setExporting] = useState(false);
  const [lastExport, setLastExport] = useState<{
    exportId: string;
    exportDir: string;
    fileCount: number;
    totalBytes: number;
  } | null>(null);
  const [toolchains, setToolchains] = useState<
    Array<{
      platform: string;
      titleTh: string;
      status: 'ready' | 'blocked' | 'pwa_only' | 'optional_contract';
      detectedTools: string[];
      missingTools: string[];
      noteTh: string;
    }>
  >([]);

  useEffect(() => {
    let cancelled = false;
    void StudioBridge.getExportToolchains()
      .then((res) => {
        if (!cancelled) setToolchains(res);
      })
      .catch((err) => {
        if (!cancelled) {
          showToast('error', err instanceof Error ? err.message : 'ไม่สามารถตรวจสอบ Toolchain ได้');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  useEffect(() => {
    setLastExport(null);
  }, [activeProject?.id]);

  const readiness = useMemo(
    () => (activeProject ? runPreBuildReadinessCheck(activeProject) : null),
    [activeProject]
  );

  const handleWebExport = async () => {
    if (!activeProject) return;
    setExporting(true);
    try {
      const res = await StudioBridge.exportWeb2D(activeProject.id);
      setLastExport(res);
      showToast('success', isTh ? `ส่งออก Web Build (${res.exportId}) สำเร็จ!` : `Exported ${res.exportId}`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="card">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
          <div>
            <h2 style={{ margin: '0 0 4px 0', fontSize: '20px' }}>
              {isTh ? 'Build & Export Studio — ตรวจสอบความพร้อมและส่งออกเกม' : 'Build & Export Studio'}
            </h2>
            <div style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>
              {isTh
                ? 'รองรับการส่งออก Standalone Web Build (2D & 3D) พร้อม build-manifest.json (SHA-256) และ NOTICE_LICENSES.txt'
                : 'Standalone Web Build (2D & 3D) with SHA-256 build-manifest.json and NOTICE_LICENSES.txt'}
            </div>
          </div>
          {activeProject && (
            <button
              type="button"
              className="btn btn-primary"
              data-testid="btn-export-web"
              disabled={exporting || (readiness ? !readiness.ready : false)}
              onClick={() => void handleWebExport()}
            >
              <Upload size={15} />
              {exporting ? 'กำลังส่งออก...' : `ส่งออกเกม Web (${activeProject.dimension})`}
            </button>
          )}
        </div>
      </div>

      {!activeProject && (
        <div className="card" style={{ textAlign: 'center', padding: '28px' }}>
          <p style={{ color: '#94A3B8', marginTop: 0 }}>กรุณาเปิดโปรเจกต์ก่อนตรวจสอบความพร้อมและส่งออกเกม</p>
          <button type="button" className="btn btn-primary" onClick={() => setScreen('projects')}>
            เปิดคลังโปรเจกต์
          </button>
        </div>
      )}

      {lastExport && (
        <div
          className="card"
          data-testid="export-success-banner"
          style={{ borderColor: '#22C55E', background: 'rgba(34,197,94,0.1)' }}
        >
          <div style={{ fontWeight: 700, color: '#4ADE80', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircle2 size={16} /> ส่งออก Standalone Web Build สำเร็จ ({lastExport.exportId})
          </div>
          <div style={{ fontSize: '12px', color: '#E2E8F0', marginTop: '6px' }}>
            Files: {lastExport.fileCount} files ({Math.round(lastExport.totalBytes / 1024)} KB) • รวม <code>build-manifest.json</code> (SHA-256) และ <code>NOTICE_LICENSES.txt</code> แล้ว
          </div>
          <div style={{ fontSize: '12px', color: '#94A3B8', marginTop: '4px' }}>
            วิธีเปิดเล่นแยกจาก Studio: เปิดผ่าน Local HTTP Server (เช่น <code>npx serve .</code> ในโฟลเดอร์ที่ส่งออก)
          </div>
        </div>
      )}

      {/* V0.9 Pre-Build Readiness Check */}
      {readiness && (
        <div className="card" data-testid="prebuild-readiness-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
            <strong style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <ShieldCheck size={16} color={readiness.ready ? '#22C55E' : '#EF4444'} />
              ตรวจสอบความพร้อมก่อน Build (Pre-Build Readiness Check)
            </strong>
            <span className={`badge ${readiness.ready ? 'badge-success' : 'badge-danger'}`}>
              {readiness.ready ? 'READY TO BUILD' : `BLOCKED (${readiness.blockers.length})`}
            </span>
          </div>

          {readiness.blockers.length === 0 && readiness.warnings.length === 0 ? (
            <div style={{ fontSize: '13px', color: '#4ADE80' }}>
              ✓ ไม่พบปัญหา Scene, Data Table หรือ Visual Logic พร้อมส่งออกทันที
            </div>
          ) : (
            <div style={{ display: 'grid', gap: '6px', marginBottom: '10px' }}>
              {readiness.blockers.map((b, i) => (
                <div key={`b_${i}`} style={{ fontSize: '12px', color: '#FCA5A5', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <AlertTriangle size={13} /> [BLOCKER] {b.messageTh}
                </div>
              ))}
              {readiness.warnings.map((w, i) => (
                <div key={`w_${i}`} style={{ fontSize: '12px', color: '#FDE68A', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <AlertTriangle size={13} /> [WARNING] {w.messageTh}
                </div>
              ))}
            </div>
          )}

          <div style={{ borderTop: '1px solid #2A335A', paddingTop: '10px', marginTop: '8px' }}>
            <div style={{ fontSize: '12px', color: '#94A3B8', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <FileCheck2 size={13} /> สรุปลิขสิทธิ์ในแพ็กส่งออก (License Summary: {readiness.licenseSummary.length} รายการ)
            </div>
            <div style={{ display: 'grid', gap: '4px', maxHeight: '110px', overflowY: 'auto', fontSize: '12px' }}>
              {readiness.licenseSummary.map((lic, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', color: '#CBD5E1' }}>
                  <span>{lic.name}</span>
                  <span style={{ color: '#22D3EE' }}>{lic.license}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Honest Toolchain & Platform Matrix */}
      <div className="card" data-testid="toolchain-matrix-panel">
        <strong style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '10px' }}>
          <Smartphone size={16} color="#A855F7" /> สถานะ Toolchain จริงบนเครื่อง (Platform Compatibility Matrix)
        </strong>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: '10px' }}>
          {toolchains.map((tc) => (
            <div key={tc.platform} className="card-elevated" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <strong style={{ fontSize: '13px' }}>{tc.titleTh}</strong>
                <span
                  className={`badge ${
                    tc.status === 'ready'
                      ? 'badge-success'
                      : tc.status === 'blocked'
                        ? 'badge-danger'
                        : 'badge-info'
                  }`}
                >
                  {tc.status.toUpperCase()}
                </span>
              </div>
              <div style={{ fontSize: '12px', color: '#94A3B8' }}>{tc.noteTh}</div>
              {tc.missingTools.length > 0 && (
                <div style={{ fontSize: '11px', color: '#FCA5A5' }}>
                  Missing SDK: {tc.missingTools.join(', ')}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
