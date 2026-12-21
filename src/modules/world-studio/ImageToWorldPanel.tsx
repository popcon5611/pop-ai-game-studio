import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Compass,
  Cpu,
  Expand,
  Image as ImageIcon,
  Layers,
  Link2,
  Paintbrush,
  Play,
  Sparkles,
  Upload,
} from 'lucide-react';
import { StudioBridge } from '../../core/bridge/StudioBridge.js';
import { useStudio } from '../../core/state/StudioContext.js';
import type {
  ColorClassificationRule,
  ImageStyleHint,
  ImageWorldAnalysisResult,
  ImageWorldMode,
  SemanticCellClass,
} from '../../shared/world/imageToWorldEngine.js';

const STYLE_OPTIONS: Array<{ value: ImageStyleHint; labelTh: string }> = [
  { value: 'auto', labelTh: 'ตรวจจับอัตโนมัติ (Auto)' },
  { value: 'drawing', labelTh: 'ภาพวาด (Drawing)' },
  { value: 'photo', labelTh: 'ภาพถ่าย (Photo)' },
  { value: 'pixel_art', labelTh: 'Pixel Art' },
  { value: 'anime', labelTh: 'ภาพ Anime' },
  { value: 'map', labelTh: 'ภาพแผนที่ (Map)' },
  { value: 'topdown', labelTh: 'ภาพมุมสูง (Top-Down)' },
  { value: 'isometric', labelTh: 'ภาพ Isometric' },
  { value: 'ai_art', labelTh: 'ภาพจาก AI' },
];

export function ImageToWorldPanel() {
  const { activeProject, updateActiveProject, setScreen, settings, showToast } = useStudio();
  const isEasy = settings.editorMode === 'easy';
  const [showAdvanced, setShowAdvanced] = useState(!isEasy);

  const [mode, setMode] = useState<ImageWorldMode>('2D');
  const [styleHint, setStyleHint] = useState<ImageStyleHint>('auto');
  const [imageBase64, setImageBase64] = useState<string>('');
  const [fileName, setFileName] = useState<string>('world-source.png');
  const [extraImages, setExtraImages] = useState<string[]>([]);

  const [analysis, setAnalysis] = useState<ImageWorldAnalysisResult | null>(null);
  const [manualEdits, setManualEdits] = useState<
    Array<{ col: number; row: number; walkable?: boolean; cls?: SemanticCellClass; depthDelta?: number }>
  >([]);
  const [paintTool, setPaintTool] = useState<'none' | 'walkable' | 'collision' | 'raise' | 'lower'>('none');
  const [showOverlay, setShowOverlay] = useState(true);
  const [busy, setBusy] = useState(false);

  // Offline color-key rule
  const [colorHex, setColorHex] = useState('#2563EB');
  const [colorClass, setColorClass] = useState<SemanticCellClass>('water');
  const [colorTolerance, setColorTolerance] = useState(55);
  const [colorRules, setColorRules] = useState<ColorClassificationRule[]>([]);

  // Expand & Link
  const [expandDirs, setExpandDirs] = useState<Array<'north' | 'south' | 'east' | 'west'>>(['east']);
  const [linkTargetSceneId, setLinkTargetSceneId] = useState('');

  // Local vision models
  const [visionModels, setVisionModels] = useState<{
    gpuDetected: string;
    models: Array<{ id: string; name: string; license: string; status: string; noteTh: string }>;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    void StudioBridge.getVisionModels().then(setVisionModels).catch(() => {});
  }, []);

  useEffect(() => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#090C18';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const drawOverlay = () => {
      if (!analysis || !showOverlay) return;
      const cw = canvas.width / analysis.cols;
      const ch = canvas.height / analysis.rows;
      for (let r = 0; r < analysis.rows; r++) {
        for (let c = 0; c < analysis.cols; c++) {
          const idx = r * analysis.cols + c;
          const cls = analysis.classes[idx];
          const walk = analysis.walkable[idx];
          if (!walk) {
            ctx.fillStyle = cls === 'water' ? 'rgba(14,165,233,0.42)' : 'rgba(239,68,68,0.42)';
            ctx.fillRect(c * cw, r * ch, cw, ch);
          } else if (cls === 'interactive') {
            ctx.fillStyle = 'rgba(250,204,21,0.45)';
            ctx.fillRect(c * cw, r * ch, cw, ch);
          } else {
            ctx.fillStyle = 'rgba(34,197,94,0.16)';
            ctx.fillRect(c * cw, r * ch, cw, ch);
          }
        }
      }

      // Pathfinding route
      if (analysis.pathCells.length > 1) {
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        analysis.pathCells.forEach((p, idx) => {
          const px = (p.col + 0.5) * cw;
          const py = (p.row + 0.5) * ch;
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      }

      // Spawn & Goal markers
      ctx.fillStyle = '#22D3EE';
      ctx.beginPath();
      ctx.arc((analysis.spawnCell.col + 0.5) * cw, (analysis.spawnCell.row + 0.5) * ch, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#A855F7';
      ctx.beginPath();
      ctx.arc((analysis.goalCell.col + 0.5) * cw, (analysis.goalCell.row + 0.5) * ch, 7, 0, Math.PI * 2);
      ctx.fill();
    };

    if (imageBase64) {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        drawOverlay();
      };
      img.src = imageBase64;
    } else {
      drawOverlay();
    }
  }, [imageBase64, analysis, showOverlay]);

  if (!activeProject) return null;

  function loadFile(file: File) {
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageBase64(reader.result);
        setAnalysis(null);
        setManualEdits([]);
      }
    };
    reader.readAsDataURL(file);
  }

  function loadSampleVillageImage() {
    const off = document.createElement('canvas');
    off.width = 192;
    off.height = 128;
    const ctx = off.getContext('2d')!;
    ctx.fillStyle = '#2E7D32';
    ctx.fillRect(0, 0, 192, 128);
    // Road
    ctx.fillStyle = '#D97706';
    ctx.fillRect(16, 62, 160, 22);
    // Water pond
    ctx.fillStyle = '#0284C7';
    ctx.fillRect(130, 88, 52, 34);
    // Building
    ctx.fillStyle = '#7C2D12';
    ctx.fillRect(34, 18, 36, 30);
    // Trees
    ctx.fillStyle = '#14532D';
    ctx.fillRect(96, 16, 22, 24);
    ctx.fillRect(140, 20, 24, 24);
    // Gold crystal
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(90, 68, 10, 10);
    setFileName('sample_village_map.png');
    setImageBase64(off.toDataURL('image/png'));
    setAnalysis(null);
    setManualEdits([]);
  }

  async function handleAnalyzeOnly() {
    if (!activeProject || !imageBase64 || busy) return;
    setBusy(true);
    try {
      const res = await StudioBridge.analyzeImageToWorld({
        projectId: activeProject.id,
        imageBase64,
        extraImageBase64s: extraImages,
        styleHint,
        colorRules,
      });
      setAnalysis(res.analysis);
      showToast('success', `วิเคราะห์ภาพสำเร็จ (${res.analysis.processingMs} ms) — เดินได้ ${Math.round(res.analysis.walkableRatio * 100)}%`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'วิเคราะห์ภาพไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateWorld() {
    if (!activeProject || !imageBase64 || busy) return;
    setBusy(true);
    try {
      const res = await StudioBridge.generateImageToWorld({
        projectId: activeProject.id,
        mode,
        imageBase64,
        fileName,
        extraImageBase64s: extraImages,
        styleHint,
        colorRules,
        manualEdits,
      });
      setAnalysis(res.analysis);
      updateActiveProject(() => res.project);
      showToast('success', `สร้างโลก ${mode} จากภาพสำเร็จ! (${res.scene.entities.length} วัตถุ)`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'สร้างแผนที่ไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  function handleCanvasClick(e: React.MouseEvent<HTMLCanvasElement>) {
    if (!analysis || paintTool === 'none' || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const col = Math.floor(((e.clientX - rect.left) / rect.width) * analysis.cols);
    const row = Math.floor(((e.clientY - rect.top) / rect.height) * analysis.rows);
    if (col < 0 || col >= analysis.cols || row < 0 || row >= analysis.rows) return;

    const edit =
      paintTool === 'walkable'
        ? { col, row, walkable: true, cls: 'road' as SemanticCellClass }
        : paintTool === 'collision'
          ? { col, row, walkable: false, cls: 'building' as SemanticCellClass }
          : paintTool === 'raise'
            ? { col, row, depthDelta: 0.15 }
            : { col, row, depthDelta: -0.15 };

    setManualEdits((prev) => [...prev, edit]);
    const idx = row * analysis.cols + col;
    setAnalysis((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      if (edit.cls) next.classes[idx] = edit.cls;
      if (typeof edit.walkable === 'boolean') next.walkable[idx] = edit.walkable;
      if (typeof edit.depthDelta === 'number') {
        next.depthMap[idx] = Math.max(0.02, Math.min(1, next.depthMap[idx] + edit.depthDelta));
      }
      return next;
    });
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }} data-testid="image-to-world-panel">
      {/* Header */}
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={18} color="#A855F7" /> Image to Playable World (ลากภาพเดียว &rarr; แผนที่เล่นได้จริง)
          </h3>
          <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 4 }}>
            รองรับภาพวาด ภาพถ่าย Pixel Art Anime แผนที่ มุมสูง Isometric และภาพจาก AI · ทำงานออฟไลน์ได้ 100%
          </div>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          data-testid="btn-i2w-toggle-advanced"
          onClick={() => setShowAdvanced((v) => !v)}
        >
          {showAdvanced ? 'สลับเป็น Easy Mode' : 'เปิดเครื่องมือ Advanced'}
        </button>
      </div>

      {/* Main Easy Mode Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
        {/* Left: Upload & Options */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div
            data-testid="i2w-dropzone"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) loadFile(f);
            }}
            style={{
              border: '2px dashed #3B4675',
              borderRadius: 10,
              padding: 16,
              textAlign: 'center',
              background: '#090C18',
            }}
          >
            <Upload size={22} color="#38BDF8" style={{ marginBottom: 6 }} />
            <div style={{ fontSize: 13, fontWeight: 600 }}>1. ลากภาพเข้าที่นี่ หรือเลือกไฟล์ (PNG / JPG / WEBP)</div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 10, flexWrap: 'wrap' }}>
              <label className="btn btn-primary btn-sm" style={{ cursor: 'pointer' }}>
                <ImageIcon size={13} /> เลือกภาพ
                <input
                  type="file"
                  data-testid="input-i2w-file"
                  accept="image/png,image/jpeg,image/webp"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) loadFile(f);
                  }}
                />
              </label>
              <button type="button" className="btn btn-sm" data-testid="btn-i2w-sample" onClick={loadSampleVillageImage}>
                ใช้ภาพตัวอย่างหมู่บ้าน
              </button>
            </div>
            {imageBase64 && (
              <div style={{ fontSize: 11, color: '#4ADE80', marginTop: 6 }}>
                พร้อมใช้งาน: {fileName} {extraImages.length > 0 ? `(+${extraImages.length} มุมเพิ่มเติม)` : ''}
              </div>
            )}
          </div>

          {/* Step 2: Mode Selector */}
          <div>
            <div style={{ fontSize: 12, color: '#94A3B8', marginBottom: 6 }}>2. เลือกมิติของโลกที่ต้องการสร้าง</div>
            <div style={{ display: 'flex', gap: 8 }}>
              {(['2D', '2.5D', '3D'] as ImageWorldMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`btn btn-sm ${mode === m ? 'btn-primary' : ''}`}
                  data-testid={`btn-i2w-mode-${m}`}
                  onClick={() => setMode(m)}
                  style={{ flex: 1 }}
                >
                  {m} {m === '2D' ? '(รักษาภาพเดิม)' : m === '2.5D' ? '(Y-Sort ลึก)' : '(Terrain 3D จริง)'}
                </button>
              ))}
            </div>
          </div>

          {/* Style Hint */}
          <div>
            <div style={{ fontSize: 12, color: '#94A3B8', marginBottom: 4 }}>สไตล์ภาพต้นฉบับ</div>
            <select
              className="input"
              value={styleHint}
              onChange={(e) => setStyleHint(e.target.value as ImageStyleHint)}
              style={{ width: '100%' }}
            >
              {STYLE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.labelTh}
                </option>
              ))}
            </select>
          </div>

          {/* Multi-View Optional */}
          {mode === '3D' && (
            <div>
              <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                + เพิ่มภาพมุมอื่นสำหรับ 3D (ไม่บังคับ, สูงสุด 3 ภาพ)
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []).slice(0, 3);
                    Promise.all(
                      files.map(
                        (f) =>
                          new Promise<string>((resolve) => {
                            const r = new FileReader();
                            r.onload = () => resolve(typeof r.result === 'string' ? r.result : '');
                            r.readAsDataURL(f);
                          })
                      )
                    ).then((list) => setExtraImages(list.filter(Boolean)));
                  }}
                />
              </label>
            </div>
          )}

          {/* Step 3 & 5: Generate & Play */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!imageBase64 || busy}
              onClick={() => void handleAnalyzeOnly()}
            >
              วิเคราะห์ Preview
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              data-testid="btn-i2w-generate"
              disabled={!imageBase64 || busy}
              onClick={() => void handleGenerateWorld()}
            >
              <Sparkles size={14} /> {busy ? 'กำลังสร้าง...' : '3. สร้างแผนที่อัตโนมัติ'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              data-testid="btn-i2w-play"
              onClick={() => setScreen('game-editor')}
            >
              <Play size={14} /> 5. เปิด Editor / กด Play
            </button>
          </div>
        </div>

        {/* Right: Visual Preview Canvas */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <strong>4. ภาพ Preview พื้นที่เดิน, Collision &amp; เส้นทาง (Pathfinding)</strong>
            <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
              <input type="checkbox" checked={showOverlay} onChange={(e) => setShowOverlay(e.target.checked)} />
              แสดงเลเยอร์วิเคราะห์
            </label>
          </div>
          <canvas
            ref={canvasRef}
            width={480}
            height={300}
            onClick={handleCanvasClick}
            style={{
              width: '100%',
              height: 'auto',
              borderRadius: 8,
              border: '1px solid #2A335A',
              cursor: paintTool !== 'none' ? 'crosshair' : 'default',
            }}
          />
          {analysis && (
            <div style={{ marginTop: 10, fontSize: 12, display: 'flex', flexDirection: 'column', gap: 6 }} data-testid="i2w-analysis-stats">
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, color: '#CBD5E1' }}>
                <span>เวลาประมวลผล: <strong>{analysis.processingMs} ms</strong></span>
                <span>พื้นที่เดินได้: <strong>{Math.round(analysis.walkableRatio * 100)}%</strong></span>
                <span>วัตถุที่แยกได้: <strong>{analysis.clusters.length}</strong></span>
                <span>แสงที่ตรวจพบ: <strong>{analysis.lighting.timeOfDay} / {analysis.lighting.weather}</strong></span>
              </div>
              {analysis.stuckZones.length > 0 && (
                <div style={{ color: '#FBBF24', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <AlertTriangle size={14} /> พบพื้นที่ปิดล้อมอาจเดินติดได้ {analysis.stuckZones.length} จุด (แก้ได้ใน Advanced Mode)
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Advanced Mode Tools */}
      {showAdvanced && (
        <div className="card" data-testid="i2w-advanced-section" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h4 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Layers size={16} color="#38BDF8" /> เครื่องมือ Advanced Mode (แก้ Collision / ความสูง / ขยายขอบ / เชื่อมหลายแผนที่)
          </h4>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: '#94A3B8' }}>แปรงแก้บน Preview:</span>
            {(['none', 'walkable', 'collision', 'raise', 'lower'] as const).map((t) => (
              <button
                key={t}
                type="button"
                className={`btn btn-sm ${paintTool === t ? 'btn-primary' : ''}`}
                onClick={() => setPaintTool(t)}
              >
                <Paintbrush size={12} />{' '}
                {t === 'none' ? 'ปิดแปรง' : t === 'walkable' ? 'วาดทางเดิน' : t === 'collision' ? 'วาด Collision' : t === 'raise' ? 'ยกความสูง' : 'ลดความสูง'}
              </button>
            ))}
          </div>

          {/* Offline Non-AI Color Selector */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', fontSize: 12 }}>
            <span>เลือกพื้นที่ตามสี (ไม่ใช้ AI):</span>
            <input type="color" value={colorHex} onChange={(e) => setColorHex(e.target.value)} />
            <select className="input" value={colorClass} onChange={(e) => setColorClass(e.target.value as SemanticCellClass)}>
              <option value="ground">พื้นดิน (เดินได้)</option>
              <option value="road">ถนน (เดินได้)</option>
              <option value="water">น้ำ (ชน)</option>
              <option value="tree">ต้นไม้ (ชน)</option>
              <option value="building">อาคาร (ชน)</option>
              <option value="mountain">ภูเขา (ชน)</option>
              <option value="interactive">วัตถุโต้ตอบ</option>
            </select>
            <input
              type="number"
              className="input"
              value={colorTolerance}
              onChange={(e) => setColorTolerance(Number(e.target.value))}
              style={{ width: 70 }}
            />
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setColorRules((prev) => [...prev, { hexColor: colorHex, targetClass: colorClass, tolerance: colorTolerance }]);
                showToast('info', `เพิ่มกฎสี ${colorHex} -> ${colorClass} แล้ว`);
              }}
            >
              เพิ่มกฎสี ({colorRules.length})
            </button>
          </div>

          {/* Expand Edges & Link Multi-Map */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', fontSize: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Expand size={14} color="#A855F7" /> ขยายขอบแผนที่ (ประมาณการ):
              {(['north', 'south', 'east', 'west'] as const).map((d) => (
                <label key={d} style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                  <input
                    type="checkbox"
                    checked={expandDirs.includes(d)}
                    onChange={(e) =>
                      setExpandDirs((prev) => (e.target.checked ? [...prev, d] : prev.filter((x) => x !== d)))
                    }
                  />
                  {d}
                </label>
              ))}
              <button
                type="button"
                className="btn btn-sm"
                data-testid="btn-i2w-expand"
                onClick={() => {
                  void StudioBridge.expandImageWorld({ projectId: activeProject.id, directions: expandDirs }).then((res) => {
                    updateActiveProject(() => res.project);
                    showToast('success', `ขยายขอบแผนที่แล้ว (+${res.extrapolatedCount} พื้นที่ประมาณการ)`);
                  });
                }}
              >
                ขยายแผนที่
              </button>
            </div>

            {activeProject.scenes.length > 1 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Link2 size={14} color="#38BDF8" /> เชื่อมกับฉาก:
                <select
                  className="input"
                  value={linkTargetSceneId}
                  onChange={(e) => setLinkTargetSceneId(e.target.value)}
                >
                  <option value="">เลือกฉากปลายทาง</option>
                  {activeProject.scenes
                    .filter((s) => s.id !== activeProject.activeSceneId)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!linkTargetSceneId}
                  onClick={() => {
                    void StudioBridge.linkWorldMaps({
                      projectId: activeProject.id,
                      sourceSceneId: activeProject.activeSceneId,
                      targetSceneId: linkTargetSceneId,
                    }).then((res) => {
                      updateActiveProject(() => res.project);
                      showToast('success', 'สร้างประตูเชื่อมแผนที่แล้ว');
                    });
                  }}
                >
                  สร้างประตูเชื่อม
                </button>
              </div>
            )}
          </div>

          {/* Local Processing & ML Model Status */}
          {visionModels && (
            <div style={{ padding: 10, borderRadius: 8, background: '#090C18', border: '1px solid #2A335A', fontSize: 12 }}>
              <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                <Cpu size={14} color="#22C55E" /> Local Processing Status: {visionModels.gpuDetected}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 6 }}>
                {visionModels.models.map((m) => (
                  <div key={m.id} style={{ padding: 6, borderRadius: 6, border: '1px solid #1E293B' }}>
                    <div>
                      <strong>{m.name}</strong>{' '}
                      <span style={{ color: m.status === 'ready' ? '#4ADE80' : '#94A3B8' }}>
                        ({m.status === 'ready' ? 'Ready' : 'Not Installed'})
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: '#94A3B8' }}>License: {m.license} · {m.noteTh}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
