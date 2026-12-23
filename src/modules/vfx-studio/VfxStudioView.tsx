import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Layers,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { StudioBridge } from '../../core/bridge/StudioBridge.js';
import { useStudio } from '../../core/state/StudioContext.js';
import { makeStableId, type SceneEntity } from '../../shared/schema/projectSchema.js';
import { ORIGINAL_PRESETS, getPresetById } from './presets/originalPresets.js';
import {
  VFX_SCHEMA_VERSION,
  type BlendMode,
  type QualityTier,
  type SizeCurvePreset,
  type VfxLayer,
  type VfxProject,
} from './schema/vfxProjectSchema.js';
import { exportFlipbookAtlas } from './engine/flipbookExporter.js';
import { VfxRenderer } from './engine/vfxRenderer.js';
import { VfxSimulationEngine } from './engine/vfxSimulationEngine.js';

const BLEND_OPTIONS: BlendMode[] = ['additive', 'soft_glow', 'screen', 'alpha'];
const SIZE_CURVE_OPTIONS: SizeCurvePreset[] = [
  'linear',
  'ease_in',
  'ease_out',
  'ease_in_out',
  'burst_pop',
  'flame_taper',
  'bell',
];

function downloadDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.click();
}

function downloadJson(text: string, filename: string): void {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function VfxStudioView() {
  const { settings, activeProject, setActiveProject, showToast, setScreen } = useStudio();
  const isTh = settings.locale === 'th';

  const [vfxProject, setVfxProject] = useState<VfxProject>(() => getPresetById(ORIGINAL_PRESETS[0].id));
  const [selectedLayerId, setSelectedLayerId] = useState<string>(() => ORIGINAL_PRESETS[0].layers[0]?.id ?? '');
  const [playing, setPlaying] = useState(true);
  const [checkerBg, setCheckerBg] = useState(false);
  const [qualityTier, setQualityTier] = useState<QualityTier>('medium');
  const [stats, setStats] = useState({ fps: 60, activeParticles: 0, timeSec: 0, backend: 'webgl2' as string });
  const [lastExportInfo, setLastExportInfo] = useState<string>('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<VfxSimulationEngine | null>(null);
  const rendererRef = useRef<VfxRenderer | null>(null);
  const projectRef = useRef<VfxProject>(vfxProject);
  const playingRef = useRef(playing);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  projectRef.current = vfxProject;
  playingRef.current = playing;

  const activeLayer = useMemo(
    () => vfxProject.layers.find((l) => l.id === selectedLayerId) ?? vfxProject.layers[0],
    [vfxProject.layers, selectedLayerId]
  );

  // Initialize WebGL2 renderer (Canvas2D fallback) once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new VfxSimulationEngine(projectRef.current, qualityTier);
    engine.timeline.playing = true;
    engine.triggerInitialBurstStep();
    const renderer = new VfxRenderer(canvas, { maxInstances: 3600 });
    engineRef.current = engine;
    rendererRef.current = renderer;
    const info = renderer.getGpuInfo();

    let rafId = 0;
    let lastTs = performance.now();
    let fpsAccum = 0;
    let fpsFrames = 0;
    let lastStatTs = lastTs;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      if (playingRef.current) {
        engine.step(dt);
      }
      renderer.render(engine, projectRef.current, canvas.width / 380);
      fpsAccum += dt;
      fpsFrames += 1;
      if (now - lastStatTs >= 250) {
        const fps = fpsAccum > 0 ? Math.round(fpsFrames / fpsAccum) : 60;
        setStats({
          fps,
          activeParticles: engine.activeParticles,
          timeSec: Number(engine.timeline.time.toFixed(2)),
          backend: info.backend,
        });
        fpsAccum = 0;
        fpsFrames = 0;
        lastStatTs = now;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      renderer.dispose();
      rendererRef.current = null;
      engineRef.current = null;
    };
  }, []);

  // Sync updated project or quality tier cleanly into live engine
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.updateProject({ ...vfxProject, qualityTier });
  }, [vfxProject, qualityTier]);

  const handleSelectPreset = (presetId: string) => {
    const next = getPresetById(presetId);
    next.qualityTier = qualityTier;
    setVfxProject(next);
    setSelectedLayerId(next.layers[0]?.id ?? '');
    if (engineRef.current) {
      engineRef.current.updateProject(next);
      engineRef.current.reset(next.seed);
      engineRef.current.triggerInitialBurstStep();
    }
    setPlaying(true);
    showToast('info', isTh ? `โหลดเอฟเฟกต์: ${next.nameTh}` : `Loaded preset: ${next.name}`);
  };

  const handleReplay = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.reset(vfxProject.seed);
    engine.triggerInitialBurstStep();
    setPlaying(true);
  };

  const patchLayer = (layerId: string, patch: Partial<VfxLayer>) => {
    setVfxProject((prev) => ({
      ...prev,
      layers: prev.layers.map((l) => (l.id === layerId ? { ...l, ...patch } : l)),
    }));
  };

  const handleAddLayer = () => {
    const base = activeLayer ?? ORIGINAL_PRESETS[0].layers[0];
    const newId = `layer_${Math.random().toString(36).slice(2, 8)}`;
    const nextLayer: VfxLayer = {
      ...structuredClone(base),
      id: newId,
      name: `Layer ${vfxProject.layers.length + 1}`,
      nameTh: `เลเยอร์ ${vfxProject.layers.length + 1}`,
      enabled: true,
      zOrder: vfxProject.layers.length,
    };
    setVfxProject((prev) => ({ ...prev, layers: [...prev.layers, nextLayer] }));
    setSelectedLayerId(newId);
  };

  const handleDuplicateLayer = (layer: VfxLayer) => {
    const newId = `layer_${Math.random().toString(36).slice(2, 8)}`;
    const copy: VfxLayer = {
      ...structuredClone(layer),
      id: newId,
      name: `${layer.name} Copy`,
      nameTh: `${layer.nameTh} (สำเนา)`,
      zOrder: vfxProject.layers.length,
    };
    setVfxProject((prev) => ({ ...prev, layers: [...prev.layers, copy] }));
    setSelectedLayerId(newId);
  };

  const handleDeleteLayer = (layerId: string) => {
    if (vfxProject.layers.length <= 1) {
      showToast('warning', isTh ? 'ต้องมีอย่างน้อย 1 เลเยอร์' : 'At least 1 layer is required');
      return;
    }
    setVfxProject((prev) => {
      const remaining = prev.layers.filter((l) => l.id !== layerId);
      if (selectedLayerId === layerId) {
        setSelectedLayerId(remaining[0]?.id ?? '');
      }
      return { ...prev, layers: remaining };
    });
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    downloadDataUrl(dataUrl, `${vfxProject.id}_frame.png`);
    setLastExportInfo(isTh ? `ส่งออก PNG โปร่งใสสำเร็จ (${canvas.width}×${canvas.height})` : `Exported transparent PNG (${canvas.width}×${canvas.height})`);
    showToast('success', isTh ? 'ส่งออกภาพ PNG โปร่งใสแล้ว' : 'Transparent PNG exported');
  };

  const handleExportFlipbook = () => {
    try {
      const result = exportFlipbookAtlas(vfxProject, {
        frameCount: 16,
        cellSize: 128,
        padding: 2,
        fps: Math.max(8, Math.round(16 / Math.max(0.5, vfxProject.duration))),
        duration: vfxProject.duration,
        loop: vfxProject.loop,
        syncMode: 'by_duration',
        warmupTime: 0,
        supersample: 1,
        includeInitialBurstStep: true,
      });
      downloadDataUrl(result.pngDataUrl, `${vfxProject.id}_atlas_16f.png`);
      downloadJson(result.metadataJson, `${vfxProject.id}_atlas_16f.json`);
      setLastExportInfo(
        isTh
          ? `ส่งออก Flipbook 16 เฟรม (${result.metadata.cols * result.metadata.cellSize}×${result.metadata.rows * result.metadata.cellSize}px, ${result.metadata.fps} FPS)`
          : `Exported 16f Flipbook (${result.metadata.cols * result.metadata.cellSize}×${result.metadata.rows * result.metadata.cellSize}px, ${result.metadata.fps} FPS)`
      );
      showToast('success', isTh ? 'ส่งออก Flipbook PNG + JSON แล้ว' : 'Flipbook PNG + JSON exported');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Flipbook export failed');
    }
  };

  const handleSaveJson = () => {
    downloadJson(JSON.stringify(vfxProject, null, 2), `${vfxProject.id}.vfx.json`);
    showToast('success', isTh ? 'บันทึกไฟล์ Effect JSON แล้ว' : 'Effect JSON downloaded');
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as VfxProject;
      if (!parsed || !Array.isArray(parsed.layers) || parsed.layers.length === 0) {
        throw new Error(isTh ? 'รูปแบบไฟล์ VFX JSON ไม่ถูกต้อง' : 'Invalid VFX JSON format');
      }
      setVfxProject(parsed);
      setSelectedLayerId(parsed.layers[0].id);
      showToast('success', isTh ? `นำเข้าเอฟเฟกต์: ${parsed.nameTh || parsed.name}` : `Imported: ${parsed.name}`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Import failed');
    }
  };

  const handleSaveToProject = async () => {
    if (!activeProject) {
      showToast('warning', isTh ? 'กรุณาเปิดโปรเจกต์เกมก่อนบันทึกเอฟเฟกต์' : 'Open a game project first');
      return;
    }
    const effectId = vfxProject.id.startsWith('preset_') ? `${vfxProject.id}_custom` : vfxProject.id;
    const entry = {
      id: effectId,
      name: vfxProject.name,
      nameTh: vfxProject.nameTh,
      presetId: vfxProject.id,
      projectJson: JSON.stringify(vfxProject),
      updatedAt: new Date().toISOString(),
    };
    const existing = activeProject.vfxEffects ?? [];
    const nextList = existing.some((x) => x.id === effectId)
      ? existing.map((x) => (x.id === effectId ? entry : x))
      : [...existing, entry];
    const updated = { ...activeProject, vfxEffects: nextList };
    const saved = await StudioBridge.saveProject(updated);
    setActiveProject(saved);
    showToast('success', isTh ? 'บันทึกเอฟเฟกต์เข้าสู่โปรเจกต์แล้ว' : 'Saved VFX effect to project');
  };

  const handlePlaceInActiveScene = async () => {
    if (!activeProject) {
      showToast('warning', isTh ? 'กรุณาเปิดโปรเจกต์เกมก่อนวางเอฟเฟกต์ลงฉาก' : 'Open a game project first');
      return;
    }
    const sceneId = activeProject.activeSceneId || activeProject.scenes[0]?.id;
    const is3d = activeProject.dimension === '3D';
    const entity: SceneEntity = {
      id: makeStableId('vfx'),
      name: `VFX_${vfxProject.name.replace(/\s+/g, '_')}`,
      kind: 'vfx_emitter',
      tag: 'VFX',
      visible: true,
      locked: false,
      groupId: null,
      parentId: null,
      zIndex: 15,
      width: 64,
      height: 64,
      color: '#A855F7',
      position: is3d ? { x: 0, y: 1.5, z: 0 } : { x: 320, y: 240, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      components: {
        vfxEmitter: {
          presetId: vfxProject.id,
          customProjectJson: JSON.stringify(vfxProject),
          scale: is3d ? 3.2 : 1.0,
          autoplay: true,
          loop: vfxProject.loop,
          qualityTier,
          offsetY: 1.2,
        },
      },
      properties: {
        vfxPresetId: vfxProject.id,
        vfxLabel: vfxProject.nameTh,
      },
    };
    const nextProject = {
      ...activeProject,
      scenes: activeProject.scenes.map((s) =>
        s.id === sceneId ? { ...s, entities: [...s.entities, entity] } : s
      ),
    };
    const saved = await StudioBridge.saveProject(nextProject);
    setActiveProject(saved);
    showToast(
      'success',
      isTh
        ? `วางเอฟเฟกต์ ${vfxProject.nameTh} ลงในฉากแล้ว!`
        : `Placed ${vfxProject.name} in active scene!`
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', height: '100%', padding: '12px', overflow: 'auto' }}>
      {/* Header Bar */}
      <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', padding: '10px 14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Sparkles size={20} color="#A855F7" />
          <div>
            <div style={{ fontWeight: 700, fontSize: '15px' }}>
              {isTh ? 'POP VFX STUDIO — เครื่องมือสร้างเอฟเฟกต์เกม' : 'POP VFX STUDIO — Particle & Shader Effect Editor'}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
              {isTh
                ? `Schema v${VFX_SCHEMA_VERSION} • 10 พรีเซตต้นฉบับ • ส่งออก PNG/Flipbook • รองรับ Phaser 2D/2.5D & Three.js 3D`
                : `Schema v${VFX_SCHEMA_VERSION} • 10 Original Presets • PNG/Flipbook Export • Phaser 2D/2.5D & Three.js 3D`}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          <button type="button" className="btn btn-sm" onClick={() => fileInputRef.current?.click()}>
            <Upload size={14} /> {isTh ? 'นำเข้า JSON' : 'Import JSON'}
          </button>
          <input ref={fileInputRef} type="file" accept=".json" style={{ display: 'none' }} onChange={handleImportJson} />
          <button type="button" className="btn btn-sm" onClick={handleSaveJson}>
            <Save size={14} /> {isTh ? 'บันทึก JSON' : 'Save JSON'}
          </button>
          <button type="button" className="btn btn-sm" onClick={handleExportPng}>
            <Download size={14} /> PNG
          </button>
          <button type="button" className="btn btn-sm" onClick={handleExportFlipbook}>
            <Download size={14} /> {isTh ? 'ส่งออก Flipbook' : 'Export Flipbook'}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void handleSaveToProject()}>
            <FolderOpen size={14} /> {isTh ? 'บันทึกเข้าโปรเจกต์' : 'Save to Project'}
          </button>
          <button type="button" className="btn btn-primary btn-sm" data-testid="vfx-place-in-scene" onClick={() => void handlePlaceInActiveScene()}>
            <Plus size={14} /> {isTh ? 'วางลงฉากปัจจุบัน' : 'Place in Active Scene'}
          </button>
        </div>
      </div>

      {/* Main 3-Column Workspace */}
      <div style={{ display: 'grid', gridTemplateColumns: '195px minmax(360px, 1fr) 255px', gap: '10px', flex: 1, minHeight: '500px' }}>
        {/* Left: Preset Library (All 10 Presets) */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px', overflowY: 'auto' }}>
          <div style={{ fontWeight: 700, fontSize: '13px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span>{isTh ? 'คลังพรีเซต (10 แบบ)' : 'Preset Library (10)'}</span>
            <span className="badge">{ORIGINAL_PRESETS.length}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {ORIGINAL_PRESETS.map((preset) => {
              const selected = vfxProject.id === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`vfx-preset-${preset.id}`}
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`btn btn-sm ${selected ? 'btn-primary' : ''}`}
                  style={{ justifyContent: 'space-between', textAlign: 'left', padding: '7px 10px' }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {isTh ? preset.nameTh : preset.name}
                  </span>
                  <span style={{ fontSize: '10px', opacity: 0.8 }}>{preset.layers.length}L</span>
                </button>
              );
            })}
          </div>

          <hr style={{ border: 'none', borderTop: '1px solid var(--border-color)', margin: '4px 0' }} />
          <div style={{ fontWeight: 700, fontSize: '12px' }}>{isTh ? 'เลเยอร์ (Multi-Layer)' : 'Layers (Multi-Layer)'}</div>
          <div style={{ display: 'flex', gap: '4px' }}>
            <button type="button" className="btn btn-sm" style={{ flex: 1 }} onClick={handleAddLayer}>
              <Plus size={12} /> {isTh ? 'เพิ่ม' : 'Add'}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => activeLayer && handleDuplicateLayer(activeLayer)} title="Duplicate">
              <Copy size={12} />
            </button>
            <button type="button" className="btn btn-sm" onClick={() => activeLayer && handleDeleteLayer(activeLayer.id)} title="Delete">
              <Trash2 size={12} />
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {vfxProject.layers.map((layer) => (
              <div
                key={layer.id}
                onClick={() => setSelectedLayerId(layer.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '4px',
                  padding: '5px 8px',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontSize: '12px',
                  background: layer.id === activeLayer?.id ? 'rgba(168,85,247,0.22)' : 'rgba(255,255,255,0.03)',
                  border: `1px solid ${layer.id === activeLayer?.id ? '#A855F7' : 'var(--border-color)'}`,
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <Layers size={12} />
                  {isTh ? layer.nameTh : layer.name}
                </span>
                <button
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    patchLayer(layer.id, { enabled: !layer.enabled });
                  }}
                  style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', padding: '2px' }}
                >
                  {layer.enabled ? <Eye size={13} /> : <EyeOff size={13} />}
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Center: Live WebGL2 Preview */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '12px', alignItems: 'center' }}>
          <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
              <button type="button" className="btn btn-sm" onClick={() => setPlaying((p) => !p)}>
                {playing ? <Pause size={14} /> : <Play size={14} />}
                {playing ? (isTh ? 'หยุด' : 'Pause') : (isTh ? 'เล่น' : 'Play')}
              </button>
              <button type="button" className="btn btn-sm" onClick={handleReplay}>
                <RotateCcw size={14} /> {isTh ? 'เล่นซ้ำ' : 'Replay'}
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setCheckerBg((c) => !c)}>
                {isTh ? (checkerBg ? 'พื้นดำ' : 'พื้นโปร่งใส') : (checkerBg ? 'Dark BG' : 'Checker BG')}
              </button>
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', fontSize: '11px', color: 'var(--text-secondary)' }}>
              <span>{stats.backend.toUpperCase()}</span>
              <span>• {stats.fps} FPS</span>
              <span>• {stats.activeParticles} {isTh ? 'อนุภาค' : 'ptcl'}</span>
              <span>• {stats.timeSec}s</span>
              <select
                value={qualityTier}
                onChange={(e) => setQualityTier(e.target.value as QualityTier)}
                style={{ background: '#1A1F37', color: '#F8FAFC', border: '1px solid #2A335A', borderRadius: '6px', padding: '2px 6px', fontSize: '11px' }}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
          </div>

          <div
            style={{
              width: '100%',
              flex: 1,
              display: 'grid',
              placeItems: 'center',
              borderRadius: '10px',
              border: '1px solid var(--border-color)',
              overflow: 'hidden',
              background: checkerBg
                ? 'repeating-conic-gradient(#1f2438 0% 25%, #2b324e 0% 50%) 50% / 24px 24px'
                : 'radial-gradient(circle at center, #14192e 0%, #090b12 100%)',
            }}
          >
            <canvas
              ref={canvasRef}
              width={480}
              height={480}
              data-testid="vfx-live-canvas"
              style={{ width: 'min(380px, 100%)', height: 'auto', maxHeight: '380px' }}
            />
          </div>

          <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', color: 'var(--text-secondary)' }}>
            <span>
              {isTh ? 'เอฟเฟกต์ปัจจุบัน:' : 'Active Effect:'}{' '}
              <strong style={{ color: '#F8FAFC' }}>{isTh ? vfxProject.nameTh : vfxProject.name}</strong>
              {lastExportInfo ? ` — ${lastExportInfo}` : ''}
            </span>
            <button type="button" className="btn btn-sm" onClick={() => setScreen('game-editor')}>
              {isTh ? 'ไปที่ Game Editor' : 'Open Game Editor'}
            </button>
          </div>
        </div>

        {/* Right: Particle Inspector Controls */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px', overflowY: 'auto' }}>
          <div style={{ fontWeight: 700, fontSize: '13px' }}>
            {isTh ? 'ตั้งค่าอนุภาค (Particle Editor)' : 'Particle Inspector'}
          </div>
          {activeLayer ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px' }}>
              <div style={{ color: '#A855F7', fontWeight: 600 }}>
                {isTh ? activeLayer.nameTh : activeLayer.name}
              </div>

              {/* Colors */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '6px' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  <span>{isTh ? 'สีเริ่ม' : 'Start'}</span>
                  <input type="color" value={activeLayer.startColor} onChange={(e) => patchLayer(activeLayer.id, { startColor: e.target.value })} />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  <span>{isTh ? 'สีกลาง' : 'Mid'}</span>
                  <input type="color" value={activeLayer.midColor} onChange={(e) => patchLayer(activeLayer.id, { midColor: e.target.value })} />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  <span>{isTh ? 'สีจบ' : 'End'}</span>
                  <input type="color" value={activeLayer.endColor} onChange={(e) => patchLayer(activeLayer.id, { endColor: e.target.value })} />
                </label>
              </div>

              {/* Blend & Size Curve */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  <span>{isTh ? 'โหมดผสมสี' : 'Blend Mode'}</span>
                  <select
                    value={activeLayer.blendMode}
                    onChange={(e) => patchLayer(activeLayer.id, { blendMode: e.target.value as BlendMode })}
                    style={{ background: '#1A1F37', color: '#F8FAFC', border: '1px solid #2A335A', borderRadius: '6px', padding: '4px' }}
                  >
                    {BLEND_OPTIONS.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  <span>{isTh ? 'เส้นขนาด' : 'Size Curve'}</span>
                  <select
                    value={activeLayer.sizeCurve}
                    onChange={(e) => patchLayer(activeLayer.id, { sizeCurve: e.target.value as SizeCurvePreset })}
                    style={{ background: '#1A1F37', color: '#F8FAFC', border: '1px solid #2A335A', borderRadius: '6px', padding: '4px' }}
                  >
                    {SIZE_CURVE_OPTIONS.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Size */}
              <label style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span>{isTh ? 'ขนาดเริ่มต้น' : 'Start Size'}: {activeLayer.startSize.toFixed(0)} px</span>
                <input type="range" min={2} max={240} value={activeLayer.startSize} onChange={(e) => patchLayer(activeLayer.id, { startSize: Number(e.target.value) })} />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span>{isTh ? 'ขนาดสิ้นสุด' : 'End Size'}: {activeLayer.endSize.toFixed(0)} px</span>
                <input type="range" min={0} max={360} value={activeLayer.endSize} onChange={(e) => patchLayer(activeLayer.id, { endSize: Number(e.target.value) })} />
              </label>

              {/* Speed */}
              <label style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span>{isTh ? 'ความเร็วต่ำสุด' : 'Speed Min'}: {activeLayer.speedMin.toFixed(0)}</span>
                <input type="range" min={0} max={450} value={activeLayer.speedMin} onChange={(e) => patchLayer(activeLayer.id, { speedMin: Number(e.target.value) })} />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span>{isTh ? 'ความเร็วสูงสุด' : 'Speed Max'}: {activeLayer.speedMax.toFixed(0)}</span>
                <input type="range" min={0} max={600} value={activeLayer.speedMax} onChange={(e) => patchLayer(activeLayer.id, { speedMax: Number(e.target.value) })} />
              </label>

              {/* Lifetime */}
              <label style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span>{isTh ? 'อายุอนุภาค (วินาที)' : 'Lifetime Max (s)'}: {activeLayer.lifetimeMax.toFixed(2)}s</span>
                <input type="range" min={0.1} max={5} step={0.05} value={activeLayer.lifetimeMax} onChange={(e) => patchLayer(activeLayer.id, { lifetimeMax: Number(e.target.value), lifetimeMin: Math.min(activeLayer.lifetimeMin, Number(e.target.value)) })} />
              </label>

              {/* Direction & Spread */}
              <label style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span>{isTh ? 'ทิศทาง (องศา)' : 'Direction (°)'}: {activeLayer.directionDeg.toFixed(0)}°</span>
                <input type="range" min={-180} max={180} value={activeLayer.directionDeg} onChange={(e) => patchLayer(activeLayer.id, { directionDeg: Number(e.target.value) })} />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span>{isTh ? 'มุมกระจาย (องศา)' : 'Spread (°)'}: {activeLayer.spreadDeg.toFixed(0)}°</span>
                <input type="range" min={0} max={360} value={activeLayer.spreadDeg} onChange={(e) => patchLayer(activeLayer.id, { spreadDeg: Number(e.target.value) })} />
              </label>

              {/* Emission & Gravity */}
              <label style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span>{isTh ? 'อัตราปล่อยต่อวินาที' : 'Emission Rate'}: {activeLayer.emissionRate.toFixed(0)}/s</span>
                <input type="range" min={0} max={200} value={activeLayer.emissionRate} onChange={(e) => patchLayer(activeLayer.id, { emissionRate: Number(e.target.value) })} />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span>{isTh ? 'แรงโน้มถ่วง Y' : 'Gravity Y'}: {activeLayer.gravityY.toFixed(0)}</span>
                <input type="range" min={-300} max={400} value={activeLayer.gravityY} onChange={(e) => patchLayer(activeLayer.id, { gravityY: Number(e.target.value) })} />
              </label>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
