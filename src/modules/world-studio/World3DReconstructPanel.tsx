import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Eye, Globe, Layers, Play, Upload } from 'lucide-react';
import { useStudio } from '../../core/state/StudioContext.js';

interface PlannedObject {
  id: string;
  label: string;
  type: 'house' | 'tree' | 'rock' | 'wall' | 'bridge' | 'mountain' | 'well' | 'lantern';
  detectedInImage?: boolean;
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  scale: { x: number; y: number; z: number };
  collider: boolean;
  walkableDeck?: boolean;
  include: boolean;
  confidence?: number;
  uncertain?: boolean;
  reason?: string;
  wallHex?: string;
  roofHex?: string;
  variant?: 'oak' | 'pine';
  source?: string;
}

interface AnalyzeResponse {
  ok: boolean;
  engine: string;
  perspective: string;
  perspectiveConfidence: number;
  depthMethod: string;
  depthLimitationNote: string;
  groundPolicy: string;
  coverage: Record<string, number>;
  spatialSummary?: { perspective: string; counts: Record<string, number>; totalObjects: number };
  cleanGroundAlbedoBase64: string;
  previewOverlayBase64: string;
  terrain3d: {
    size: number;
    segments: number;
    heights: number[];
    baseColor: string;
    peakColor: string;
    seed: number;
    waterLevel: number;
  };
  objects: PlannedObject[];
  spawnPoint: { x: number; y: number; z: number; facingYDeg: number };
  localTools: { pythonExe: string | null; blenderExe: string | null };
}

export function World3DReconstructPanel() {
  const { activeProject, setActiveProject, setScreen, showToast } = useStudio();
  const [lang, setLang] = useState<'th' | 'en'>('th');
  const [imageBase64, setImageBase64] = useState('');
  const [maxHouses, setMaxHouses] = useState(5);
  const [maxTrees, setMaxTrees] = useState(10);
  const [busy, setBusy] = useState(false);
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [objects, setObjects] = useState<PlannedObject[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [allowFallback, setAllowFallback] = useState(true);
  const [generated, setGenerated] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const th = lang === 'th';
  const step = exportStatus ? 6 : generated ? 4 : analysis ? 3 : imageBase64 ? 2 : 1;

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageBase64(reader.result);
        setAnalysis(null);
        setConfirmed(false);
        setGenerated(false);
        setExportStatus(null);
        setErrorMsg(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyze = async () => {
    if (!imageBase64) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/v1/world3d/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' },
        body: JSON.stringify({ imageBase64, maxHouses, maxTrees, allowUnseenFallbacks: false }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Analyze failed');
      setAnalysis(data);
      setObjects(data.objects || []);
      setSelectedId(data.objects?.[0]?.id ?? null);
      setConfirmed(false);
      setGenerated(false);
      showToast('success', th ? 'วิเคราะห์ตำแหน่งวัตถุและสร้าง Preview สำเร็จ' : 'Spatial analysis complete');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
      showToast('error', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleBuild = async () => {
    if (!activeProject || !analysis || !confirmed) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/v1/world3d/build', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' },
        body: JSON.stringify({
          projectId: activeProject.id,
          confirmed: true,
          allowBuiltinFallback: allowFallback,
          cleanGroundAlbedoBase64: analysis.cleanGroundAlbedoBase64,
          terrain3d: analysis.terrain3d,
          objects,
          spawnPoint: analysis.spawnPoint,
          depthMethod: analysis.depthMethod,
          depthLimitationNote: analysis.depthLimitationNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Build failed');
      if (data.project) setActiveProject(data.project);
      setGenerated(true);
      showToast('success', th ? 'สร้างโลก 3D เสร็จแล้ว! กด Play เพื่อลองเล่นหรือ Export ได้เลย' : '3D World built!');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
      showToast('error', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async () => {
    if (!activeProject) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/projects/${activeProject.id}/export/web`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' },
        body: JSON.stringify({ title: activeProject.name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Export failed');
      setExportStatus(data.exportResult?.outputDir || 'OK');
      showToast('success', th ? 'ส่งออกเกม Web สำเร็จ!' : 'Web Export complete!');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const updateObj = (id: string, patch: Partial<PlannedObject>) => {
    setObjects((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)));
  };

  const handleOverlayClick = (e: React.MouseEvent<HTMLImageElement>) => {
    if (!selectedId || !analysis) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const u = Math.max(0.05, Math.min(0.95, (e.clientX - rect.left) / rect.width));
    const v = Math.max(0.05, Math.min(0.95, (e.clientY - rect.top) / rect.height));
    const ts = analysis.terrain3d.size || 48;
    const x = Number(((u - 0.5) * ts).toFixed(2));
    const z = Number(((v - 0.5) * ts).toFixed(2));
    setObjects((prev) => prev.map((o) => (o.id === selectedId ? { ...o, position: { ...o.position, x, z } } : o)));
  };

  const steps = th
    ? ['1. นำเข้าภาพ', '2. วิเคราะห์', '3. ตรวจสอบและแก้', '4. สร้างโลก 3D', '5. เล่น', '6. ส่งออก']
    : ['1. Import', '2. Analyze', '3. Preview & Edit', '4. Generate', '5. Play', '6. Export'];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* One-Click Progress Bar + TH/EN Toggle */}
      <div className="card" style={{ padding: 12, display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {steps.map((s, idx) => (
            <span
              key={s}
              style={{
                padding: '3px 10px',
                borderRadius: 999,
                fontSize: 11,
                fontWeight: step >= idx + 1 ? 600 : 400,
                background: step >= idx + 1 ? '#1D4ED8' : '#1E293B',
                color: step >= idx + 1 ? '#F8FAFC' : '#94A3B8',
              }}
            >
              {s}
            </span>
          ))}
        </div>
        <button type="button" className="btn btn-sm" onClick={() => setLang(th ? 'en' : 'th')}>
          <Globe size={13} /> {th ? 'EN' : 'TH'}
        </button>
      </div>

      {/* Step 1-2 Controls */}
      <div className="card" style={{ padding: 14, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
          <Upload size={15} /> {th ? 'เลือกรูปแผนที่ / หมู่บ้าน' : 'Import Map Image'}
          <input type="file" accept="image/png,image/jpeg,image/webp" style={{ display: 'none' }} onChange={(e) => handleFile(e.target.files?.[0])} />
        </label>
        <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
          {th ? 'บ้านสูงสุด:' : 'Max Houses:'}
          <input type="number" min={1} max={8} value={maxHouses} onChange={(e) => setMaxHouses(Number(e.target.value) || 4)} style={{ width: 48 }} />
        </label>
        <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
          {th ? 'ต้นไม้สูงสุด:' : 'Max Trees:'}
          <input type="number" min={0} max={16} value={maxTrees} onChange={(e) => setMaxTrees(Number(e.target.value) || 8)} style={{ width: 48 }} />
        </label>
        <button className="btn btn-primary" disabled={!imageBase64 || busy} onClick={() => void handleAnalyze()} data-testid="btn-world3d-analyze">
          <Eye size={15} /> {busy ? (th ? 'กำลังวิเคราะห์...' : 'Analyzing...') : (th ? 'วิเคราะห์และสร้าง Preview' : 'Analyze & Preview')}
        </button>
      </div>

      {errorMsg && (
        <div className="card" style={{ padding: 12, borderColor: '#EF4444', color: '#FCA5A5', fontSize: 13 }}>
          <AlertTriangle size={14} style={{ marginRight: 6 }} /> {errorMsg}
        </div>
      )}

      {analysis && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="card" style={{ padding: 12 }}>
              <div style={{ fontSize: 12, marginBottom: 6, fontWeight: 600 }}>
                {th ? 'Semantic Overlay (คลิกบนภาพเพื่อย้ายวัตถุที่เลือก)' : 'Semantic Overlay (click to move selected object)'} · {analysis.perspective} ({Math.round(analysis.perspectiveConfidence * 100)}%)
              </div>
              <img
                src={analysis.previewOverlayBase64}
                alt="Semantic Overlay"
                onClick={handleOverlayClick}
                style={{ width: '100%', borderRadius: 6, border: '1px solid #334155', cursor: 'crosshair' }}
              />
            </div>
            <div className="card" style={{ padding: 12 }}>
              <div style={{ fontSize: 12, marginBottom: 6, fontWeight: 600 }}>
                {th ? 'Clean Ground Albedo (ไร้ภาพดิบ/บ้าน/เงาติดพื้น)' : 'Clean Ground Albedo (no raw image pasted)'}
              </div>
              <img src={analysis.cleanGroundAlbedoBase64} alt="Clean Ground Albedo" style={{ width: '100%', borderRadius: 6, border: '1px solid #334155' }} />
            </div>
          </div>

          <div className="card" style={{ padding: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Layers size={15} /> {th ? `วัตถุที่ตรวจพบจริงในภาพ (${objects.length} ชิ้น)` : `Detected Objects (${objects.length})`}
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '1px solid #334155' }}>
                    <th>#</th>
                    <th>{th ? 'รวม' : 'Use'}</th>
                    <th>{th ? 'ชื่อ' : 'Label'}</th>
                    <th>{th ? 'ประเภท' : 'Type'}</th>
                    <th>{th ? 'ความมั่นใจ' : 'Conf.'}</th>
                    <th>X</th>
                    <th>Z</th>
                    <th>Rot Y</th>
                    <th>Scale</th>
                    <th>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {objects.map((o, idx) => (
                    <tr
                      key={o.id}
                      onClick={() => setSelectedId(o.id)}
                      style={{
                        borderBottom: '1px solid #1E293B',
                        background: selectedId === o.id ? '#1E3A8A44' : 'transparent',
                        cursor: 'pointer',
                      }}
                    >
                      <td>{idx + 1}</td>
                      <td><input type="checkbox" checked={o.include} onChange={(e) => updateObj(o.id, { include: e.target.checked })} /></td>
                      <td>{o.label}</td>
                      <td>
                        <select
                          value={o.type}
                          onChange={(e) => updateObj(o.id, { type: e.target.value as PlannedObject['type'], uncertain: false })}
                          style={{ background: '#0F172A', color: '#F8FAFC', border: '1px solid #334155', borderRadius: 4, fontSize: 11, padding: '1px 4px' }}
                        >
                          <option value="house">house</option>
                          <option value="tree">tree</option>
                          <option value="wall">wall</option>
                          <option value="bridge">bridge</option>
                          <option value="rock">rock</option>
                        </select>
                      </td>
                      <td>
                        <span style={{
                          padding: '2px 6px',
                          borderRadius: 4,
                          fontSize: 10,
                          background: o.uncertain ? '#92400E' : '#1E3A5F',
                          color: o.uncertain ? '#FDE68A' : '#BAE6FD',
                        }} title={o.reason || ''}>
                          {Math.round((o.confidence ?? 0.75) * 100)}%{o.uncertain ? (th ? ' ไม่แน่ใจ' : ' ?') : ''}
                        </span>
                      </td>
                      <td>
                        <input type="number" step={0.5} value={o.position.x} style={{ width: 56 }}
                          onChange={(e) => updateObj(o.id, { position: { ...o.position, x: Number(e.target.value) } })} />
                      </td>
                      <td>
                        <input type="number" step={0.5} value={o.position.z} style={{ width: 56 }}
                          onChange={(e) => updateObj(o.id, { position: { ...o.position, z: Number(e.target.value) } })} />
                      </td>
                      <td>
                        <input type="number" step={5} value={o.rotation.y} style={{ width: 54 }}
                          onChange={(e) => updateObj(o.id, { rotation: { ...o.rotation, y: Number(e.target.value) } })} />
                      </td>
                      <td>
                        <input type="number" step={0.05} value={o.scale.x} style={{ width: 54 }}
                          onChange={(e) => {
                            const s = Math.max(0.4, Number(e.target.value) || 1);
                            updateObj(o.id, { scale: { x: s, y: s, z: s } });
                          }} />
                      </td>
                      <td>
                        <span style={{ padding: '2px 6px', borderRadius: 4, fontSize: 10, background: o.detectedInImage !== false ? '#065F46' : '#78350F' }}>
                          {o.detectedInImage !== false ? 'DETECTED_IN_IMAGE' : 'FALLBACK'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card" style={{ padding: 14, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" checked={allowFallback} onChange={(e) => setAllowFallback(e.target.checked)} />
                {th ? 'อนุญาต Built-in GLB fallback หากไม่มี Blender (แสดงป้ายแจ้งชัดเจน)' : 'Allow built-in GLB fallback if Blender unavailable'}
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} data-testid="chk-world3d-confirm" />
                <CheckCircle2 size={14} color="#22C55E" /> {th ? 'ฉันตรวจสอบตำแหน่งวัตถุใน Preview แล้ว ยืนยันสร้างโลก 3D' : 'I reviewed the overlay and confirm building the 3D world'}
              </label>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-primary" disabled={!confirmed || busy} onClick={() => void handleBuild()} data-testid="btn-world3d-build">
                <Layers size={15} /> {busy ? (th ? 'กำลังสร้าง...' : 'Building...') : (th ? 'สร้างโลก 3D' : 'Generate World')}
              </button>
              {generated && (
                <>
                  <button className="btn btn-primary" onClick={() => setScreen('game-editor')}>
                    <Play size={15} /> {th ? 'เปิดเล่น (Play)' : 'Open & Play'}
                  </button>
                  <button className="btn" disabled={busy} onClick={() => void handleExport()}>
                    <Download size={15} /> {th ? 'ส่งออก Web' : 'Export Web'}
                  </button>
                </>
              )}
            </div>
          </div>
          {exportStatus && (
            <div className="card" style={{ padding: 10, fontSize: 12, color: '#86EFAC' }}>
              {th ? 'ส่งออกสำเร็จ:' : 'Exported:'} <code>{exportStatus}</code>
            </div>
          )}
        </>
      )}
    </div>
  );
}
