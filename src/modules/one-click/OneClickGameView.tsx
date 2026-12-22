import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  FolderOpen,
  ImagePlus,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { useStudio } from '../../core/state/StudioContext.js';
import type { GameDimension } from '../../shared/schema/projectSchema.js';
import {
  CATEGORY_LABELS_TH,
  IMAGE_ASSET_CATEGORIES,
  type ClassifiedImageRecord,
  type ImageAssetCategory,
  type MultiViewGroup,
} from '../../shared/image/universalImageClassifier.js';

interface StagedImageFile {
  id: string;
  fileName: string;
  dataUrl: string;
  sizeBytes: number;
  category?: ImageAssetCategory;
  classified?: ClassifiedImageRecord;
}

interface OneClickJobState {
  jobId: string;
  projectId: string | null;
  projectName: string;
  status: string;
  progressPercent: number;
  stages: Array<{ index: number; key: string; labelTh: string; status: string; detailTh?: string }>;
  assumptionsTh: string[];
  auditReport: { score: number; grade: string; passed: boolean; recommendationsTh: string[] } | null;
  multiViewGroups: MultiViewGroup[];
  exportArtifactPath: string | null;
  error: string | null;
}

const HEADERS = {
  'Content-Type': 'application/json',
  'X-Studio-Client': 'pop-ai-game-studio',
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('อ่านไฟล์ไม่สำเร็จ'));
    reader.readAsDataURL(file);
  });
}

export function OneClickGameView() {
  const { openProjectById, setScreen, showToast } = useStudio();
  const [images, setImages] = useState<StagedImageFile[]>([]);
  const [mode, setMode] = useState<'auto' | 'guided' | 'advanced'>('auto');
  const [projectName, setProjectName] = useState('เกมจากรูปภาพของฉัน');
  const [dimension, setDimension] = useState<GameDimension | ''>('');
  const [genre, setGenre] = useState('');
  const [graphicsPreset, setGraphicsPreset] = useState<'auto' | 'low' | 'medium' | 'high' | 'ultra'>('auto');
  const [enableInterior, setEnableInterior] = useState(false);
  const [exportWeb, setExportWeb] = useState(false);
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<OneClickJobState | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const classifyFiles = useCallback(async (newFiles: File[]) => {
    const valid = newFiles.filter((f) => /\.(png|jpe?g|webp)$/i.test(f.name) || f.type.startsWith('image/'));
    if (valid.length === 0) {
      showToast('error', 'กรุณาเลือกไฟล์รูปภาพ PNG, JPG หรือ WebP');
      return;
    }
    const staged: StagedImageFile[] = [];
    for (const f of valid.slice(0, 20)) {
      const dataUrl = await readFileAsDataUrl(f);
      staged.push({
        id: `stg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        fileName: f.name,
        dataUrl,
        sizeBytes: f.size,
      });
    }
    setImages((prev) => [...prev, ...staged]);

    try {
      const res = await fetch('/api/v1/one-click/classify', {
        method: 'POST',
        headers: HEADERS,
        body: JSON.stringify({
          images: staged.map((s) => ({ fileName: s.fileName, base64Data: s.dataUrl })),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { items: ClassifiedImageRecord[] };
        setImages((prev) =>
          prev.map((img) => {
            const found = data.items.find((d) => d.fileName === img.fileName && !img.classified);
            return found ? { ...img, classified: found, category: found.category } : img;
          })
        );
      }
    } catch {
      // Allow manual override even if auto-classify fails
    }
  }, [showToast]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files: File[] = [];
      for (const item of Array.from(e.clipboardData?.items ?? [])) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length > 0) {
        void classifyFiles(files);
        showToast('info', `วางรูปภาพจาก Clipboard แล้ว ${files.length} รูป`);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [classifyFiles, showToast]);

  const handleCreateGame = async () => {
    if (images.length === 0) {
      showToast('error', 'กรุณาลากหรือเลือกรูปภาพอย่างน้อย 1 รูปก่อนกดสร้างเกม');
      return;
    }
    setBusy(true);
    setJob(null);
    try {
      const res = await fetch('/api/v1/one-click/create-game', {
        method: 'POST',
        headers: HEADERS,
        body: JSON.stringify({
          projectName,
          mode,
          dimension: mode === 'guided' && dimension ? dimension : undefined,
          genre: mode === 'guided' && genre ? genre : undefined,
          graphicsPreset,
          enableInterior,
          exportWeb,
          images: images.map((img) => ({
            fileName: img.fileName,
            base64Data: img.dataUrl,
            hintCategory: img.category,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'สร้างเกมไม่สำเร็จ');
      setJob(data.job as OneClickJobState);
      showToast('success', `สร้างเกม "${projectName}" สำเร็จแล้ว!`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', paddingBottom: '32px' }}>
      <div
        className="card"
        style={{
          background:
            'linear-gradient(135deg, rgba(168, 85, 247, 0.22), rgba(14, 165, 233, 0.14)), var(--bg-surface)',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
      >
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="badge badge-info">V2.0 One-Click Image-to-Game</span>
          <span className="badge badge-success">Local-first • ไม่บังคับใช้ AI เสียเงิน</span>
        </div>
        <h1 style={{ margin: 0, fontSize: '24px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Wand2 size={24} color="var(--purple-neon)" />
          สร้างเกมจากรูปภาพ (Create Game from Images)
        </h1>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '13px' }}>
          โยนรูปแผนที่ บ้าน ตัวละคร มอนสเตอร์ อาวุธ รถ หรือ UI เข้ามา — ระบบวิเคราะห์ จัดหมวดหมู่ 20 ประเภท สร้างโลก ตัวละคร ฟิสิกส์ UI และเสียงให้อัตโนมัติ พร้อมทดลองเล่นและ Export Web ทันที
        </p>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '4px' }}>
          {(['auto', 'guided', 'advanced'] as const).map((m) => (
            <button
              key={m}
              type="button"
              data-testid={`oneclick-mode-${m}`}
              className={`btn btn-sm ${mode === m ? 'btn-primary' : ''}`}
              onClick={() => setMode(m)}
            >
              {m === 'auto' ? 'AUTO MODE (คลิกเดียวจบ)' : m === 'guided' ? 'GUIDED MODE (เลือกเองได้)' : 'ADVANCED MODE'}
            </button>
          ))}
        </div>
      </div>

      {/* Universal Dropzone */}
      <div
        className="card"
        data-testid="oneclick-dropzone"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          void classifyFiles(Array.from(e.dataTransfer.files));
        }}
        style={{
          border: `2px dashed ${isDragging ? 'var(--purple-neon)' : 'var(--border-subtle)'}`,
          background: isDragging ? 'rgba(168,85,247,0.08)' : 'var(--bg-surface)',
          textAlign: 'center',
          padding: '28px 16px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '10px',
        }}
      >
        <ImagePlus size={36} color="var(--purple-neon)" />
        <div style={{ fontWeight: 700, fontSize: '15px' }}>
          ลากและวางรูปภาพหลายรูปที่นี่ (หรือกด Ctrl+V วางจาก Clipboard)
        </div>
        <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
          รองรับ PNG, JPG, WebP, Transparent PNG, Sprite Sheet, Multi-view (front/back/left/right/top/45°)
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '4px' }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => fileInputRef.current?.click()}>
            <Upload size={14} /> เลือกรูปภาพ
          </button>
          <button type="button" className="btn btn-sm" onClick={() => folderInputRef.current?.click()}>
            <FolderOpen size={14} /> นำเข้าทั้งโฟลเดอร์
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files) void classifyFiles(Array.from(e.target.files));
              e.target.value = '';
            }}
          />
          <input
            ref={folderInputRef}
            type="file"
            multiple
            hidden
            {...({ webkitdirectory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
            onChange={(e) => {
              if (e.target.files) void classifyFiles(Array.from(e.target.files));
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {/* Staged Image Grid */}
      {images.length > 0 && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
            <strong>รูปภาพที่เลือก ({images.length} รูป)</strong>
            <button type="button" className="btn btn-sm" onClick={() => setImages([])}>
              ล้างทั้งหมด
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '10px' }}>
            {images.map((img) => (
              <div key={img.id} className="card-elevated" style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ position: 'relative', height: '110px', background: '#0b0d17', borderRadius: '6px', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <img src={img.dataUrl} alt={img.fileName} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
                  <button
                    type="button"
                    aria-label="ลบรูป"
                    onClick={() => setImages((prev) => prev.filter((x) => x.id !== img.id))}
                    style={{ position: 'absolute', top: '4px', right: '4px', background: 'rgba(15,23,42,0.85)', border: 'none', color: '#fff', borderRadius: '999px', width: '22px', height: '22px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <X size={12} />
                  </button>
                </div>
                <div style={{ fontSize: '12px', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {img.fileName}
                </div>
                {img.classified && (
                  <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', fontSize: '10px' }}>
                    <span className="badge badge-info">{Math.round(img.classified.confidence * 100)}%</span>
                    <span className="badge">{img.classified.style}</span>
                    {img.classified.viewAngle !== 'single' && (
                      <span className="badge badge-success">{img.classified.viewAngle}</span>
                    )}
                  </div>
                )}
                <select
                  className="input"
                  value={img.category ?? img.classified?.category ?? 'world_map'}
                  onChange={(e) => {
                    const next = e.target.value as ImageAssetCategory;
                    setImages((prev) => prev.map((x) => (x.id === img.id ? { ...x, category: next } : x)));
                  }}
                  style={{ fontSize: '11px', padding: '4px 6px' }}
                >
                  {IMAGE_ASSET_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABELS_TH[c]}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Config & Action */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px' }}>
            ชื่อเกม
            <input
              className="input"
              data-testid="oneclick-project-name"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
            />
          </label>
          {mode === 'guided' && (
            <>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px' }}>
                มิติเกม (2D / 2.5D / 3D)
                <select className="input" value={dimension} onChange={(e) => setDimension(e.target.value as GameDimension | '')}>
                  <option value="">เลือกอัตโนมัติ</option>
                  <option value="2D">2D (Top-down / Platformer)</option>
                  <option value="2.5D">2.5D (Isometric / Depth)</option>
                  <option value="3D">3D (Three.js + Rapier)</option>
                </select>
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px' }}>
                แนวเกม (Genre)
                <input className="input" placeholder="RPG / Platformer / Racing / Dungeon..." value={genre} onChange={(e) => setGenre(e.target.value)} />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px' }}>
                คุณภาพกราฟิก (Preset)
                <select className="input" value={graphicsPreset} onChange={(e) => setGraphicsPreset(e.target.value as typeof graphicsPreset)}>
                  <option value="auto">อัตโนมัติ (ตามสเปกเครื่อง)</option>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="ultra">Ultra</option>
                </select>
              </label>
            </>
          )}
        </div>

        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', fontSize: '12px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
            <input type="checkbox" checked={enableInterior} onChange={(e) => setEnableInterior(e.target.checked)} />
            สร้างฉากภายในอาคาร (Interior) พร้อมประตูเข้า-ออก
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
            <input type="checkbox" checked={exportWeb} onChange={(e) => setExportWeb(e.target.checked)} />
            ส่งออก Web Build อัตโนมัติเมื่อสร้างเสร็จ
          </label>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary"
            data-testid="oneclick-btn-generate"
            disabled={busy || images.length === 0}
            onClick={() => void handleCreateGame()}
          >
            {busy ? <RefreshCw size={16} /> : <Sparkles size={16} />}
            {busy ? 'กำลังสร้างเกม 24 ขั้นตอน...' : 'สร้างเกมทันที (One-Click Create)'}
          </button>
          {mode === 'advanced' && (
            <button type="button" className="btn" onClick={() => setScreen('game-editor')}>
              เปิด Editor เต็มรูปแบบ
            </button>
          )}
        </div>
      </div>

      {/* Live 24-Stage Progress & Audit Result */}
      {job && (
        <div className="card" data-testid="oneclick-job-result" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <strong style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CheckCircle2 size={18} color={job.status === 'completed' ? 'var(--status-success)' : 'var(--blue-primary)'} />
              สถานะ: {job.status.toUpperCase()} ({job.progressPercent}%)
            </strong>
            {job.auditReport && (
              <span className="badge badge-success" style={{ fontSize: '12px' }}>
                <ShieldCheck size={12} style={{ marginRight: '4px' }} />
                Audit Score: {job.auditReport.score}/100 (Grade {job.auditReport.grade})
              </span>
            )}
          </div>

          <div style={{ height: '8px', borderRadius: '999px', background: '#0b0d17', overflow: 'hidden' }}>
            <div style={{ width: `${job.progressPercent}%`, height: '100%', background: 'linear-gradient(90deg, #a855f7, #38bdf8)' }} />
          </div>

          {job.assumptionsTh.length > 0 && (
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', background: 'rgba(56,189,248,0.08)', padding: '10px', borderRadius: '8px' }}>
              <strong style={{ color: 'var(--text-primary)' }}>สมมติฐานที่ระบบเลือกให้อัตโนมัติ:</strong>
              <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                {job.assumptionsTh.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))', gap: '6px', fontSize: '11px' }}>
            {job.stages.map((s) => (
              <div
                key={s.key}
                style={{
                  padding: '6px 8px',
                  borderRadius: '6px',
                  background: s.status === 'done' ? 'rgba(34,197,94,0.12)' : 'rgba(148,163,184,0.08)',
                  color: s.status === 'done' ? '#86efac' : 'var(--text-secondary)',
                }}
              >
                {s.index}. {s.labelTh}
              </div>
            ))}
          </div>

          {job.projectId && (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                data-testid="oneclick-open-editor"
                onClick={() => void openProjectById(job.projectId!, true)}
              >
                <Play size={14} /> เปิดใน Game Editor / ทดลองเล่น
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setScreen('export-studio')}>
                เปิดหน้า Export Studio
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
