import React, { useMemo, useState } from 'react';
import { Box, ImagePlus, Play, Plus, Search, Square, Trash2, Volume2 } from 'lucide-react';
import { BUILTIN_2D_ASSETS } from '../../shared/assets/builtinAssets.js';
import { BUILTIN_3D_MODELS } from '../../shared/assets/builtinModels3d.js';
import { BUILTIN_AUDIO_ASSETS } from '../../shared/assets/builtinAudio.js';
import { AssetReference, makeStableId } from '../../shared/schema/projectSchema.js';
import { StudioBridge } from '../../core/bridge/StudioBridge.js';
import { useStudio } from '../../core/state/StudioContext.js';

export function AssetLibraryView() {
  const { activeProject, setActiveProject, updateActiveProject, settings, setScreen, showToast } = useStudio();
  const isTh = settings.locale === 'th';

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'image' | 'animation' | 'model' | 'audio'>('all');
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [audioEl, setAudioEl] = useState<HTMLAudioElement | null>(null);
  const [uploading, setUploading] = useState(false);

  const [assetName, setAssetName] = useState('');
  const [sourceInfo, setSourceInfo] = useState('User Import');
  const [licenseInfo, setLicenseInfo] = useState('User Owned / CC0');
  const [isSpriteSheet, setIsSpriteSheet] = useState(false);
  const [frameWidth, setFrameWidth] = useState(32);
  const [frameHeight, setFrameHeight] = useState(32);
  const [frameCount, setFrameCount] = useState(4);
  const [zipFileName, setZipFileName] = useState('');
  const [zipBase64, setZipBase64] = useState('');
  const [zipPreview, setZipPreview] = useState<{
    totalEntries: number;
    acceptedCount: number;
    blockedCount: number;
    entries: Array<{ entryPath: string; category: string; uncompressedSize: number; accepted: boolean; reasonTh: string }>;
    noteTh: string;
    extractedDir?: string;
  } | null>(null);

  const allAssets = useMemo(() => {
    const projectAssets = activeProject?.assets ?? [];
    return [...projectAssets, ...BUILTIN_3D_MODELS, ...BUILTIN_2D_ASSETS, ...BUILTIN_AUDIO_ASSETS];
  }, [activeProject?.assets]);

  const toggleAudioPreview = (asset: AssetReference) => {
    if (playingAudioId === asset.id) {
      audioEl?.pause();
      setPlayingAudioId(null);
      return;
    }
    audioEl?.pause();
    const next = new Audio(asset.relativePath);
    next.onended = () => setPlayingAudioId(null);
    void next.play().catch(() => {});
    setAudioEl(next);
    setPlayingAudioId(asset.id);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allAssets.filter((a) => {
      if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.tags.some((t) => t.toLowerCase().includes(q)) ||
        a.license.toLowerCase().includes(q)
      );
    });
  }, [allAssets, categoryFilter, query]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeProject) return;
    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
      });
      const res = await StudioBridge.importProjectAsset(activeProject.id, {
        name: assetName.trim() || file.name.replace(/\.[^.]+$/, ''),
        fileName: file.name,
        dataBase64: dataUrl,
        category: isSpriteSheet ? 'animation' : 'image',
        isSpriteSheet,
        frameWidth,
        frameHeight,
        frameCount,
        source: sourceInfo,
        license: licenseInfo,
        tags: ['custom', 'imported'],
      });
      setActiveProject(res.project);
      setAssetName('');
      showToast('success', isTh ? `นำเข้าภาพ "${res.asset.name}" สำเร็จ` : `Imported "${res.asset.name}"`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'นำเข้าภาพไม่สำเร็จ');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const placeInActiveScene = (asset: AssetReference) => {
    if (!activeProject) {
      showToast('error', isTh ? 'กรุณาเปิดโปรเจกต์ก่อนวาง Asset ลงฉาก' : 'Open a project first');
      return;
    }
    const targetSceneId = activeProject.activeSceneId;
    updateActiveProject((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) =>
        s.id === targetSceneId
          ? {
              ...s,
              entities: [
                ...s.entities,
                {
                  id: makeStableId('ent'),
                  name: `${asset.name.replace(/\s+/g, '_')}_${s.entities.length + 1}`,
                  kind: 'sprite',
                  tag: 'Assets',
                  visible: true,
                  locked: false,
                  color: '#A855F7',
                  position: { x: Math.round(s.worldWidth / 2), y: Math.round(s.worldHeight / 2), z: 0 },
                  rotation: { x: 0, y: 0, z: 0 },
                  scale: { x: 1, y: 1, z: 1 },
                  width: asset.frameWidth ?? asset.width ?? 64,
                  height: asset.frameHeight ?? asset.height ?? 64,
                  zIndex: 15,
                  groupId: null,
                  components: {
                    spriteRenderer: {
                      assetId: asset.id,
                      textureUrl: asset.relativePath,
                      tint: '#FFFFFF',
                      opacity: 1,
                      flipX: false,
                      flipY: false,
                      tileRepeat: false,
                      isSpriteSheet: asset.isSpriteSheet,
                      frameWidth: asset.frameWidth,
                      frameHeight: asset.frameHeight,
                      frameRate: 8,
                    },
                  },
                  properties: {},
                },
              ],
            }
          : s
      ),
    }));
    showToast('success', isTh ? `วาง "${asset.name}" ลงในฉากแล้ว` : `Placed "${asset.name}" in scene`);
    setScreen('game-editor');
  };

  const handleDeleteAsset = async (assetId: string) => {
    if (!activeProject) return;
    try {
      const updated = await StudioBridge.deleteProjectAsset(activeProject.id, assetId);
      setActiveProject(updated);
      showToast('info', isTh ? 'ลบ Asset แล้ว' : 'Asset deleted');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Delete failed');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '20px' }}>{isTh ? 'คลัง Asset 2D (Asset Library)' : '2D Asset Library'}</h2>
          <div style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>
            {isTh
              ? 'นำเข้าภาพ PNG / JPG / WEBP, กำหนด Sprite Sheet และบันทึกข้อมูลลิขสิทธิ์ พร้อมวางลงฉากได้ทันที'
              : 'Import PNG/JPG/WEBP images, configure Sprite Sheets, and place directly into scenes.'}
          </div>
        </div>
        <span className="badge badge-success">{allAssets.length} Assets</span>
      </div>

      {/* Import Form */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
          <ImagePlus size={16} color="var(--purple-neon)" />
          {isTh ? 'นำเข้าภาพใหม่เข้าโปรเจกต์ (PNG, JPG, WEBP)' : 'Import Image Asset'}
        </div>

        {!activeProject ? (
          <div style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>
            {isTh ? 'เปิดโปรเจกต์ก่อนนำเข้าไฟล์ภาพของคุณเอง (ด้านล่างสามารถดูภาพสำเร็จรูปของ Studio ได้)' : 'Open a project to import custom assets.'}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px', alignItems: 'end' }}>
            <div>
              <label style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{isTh ? 'ชื่อ Asset' : 'Asset Name'}</label>
              <input
                className="input"
                data-testid="input-asset-name"
                placeholder="เช่น Hero_Custom"
                value={assetName}
                onChange={(e) => setAssetName(e.target.value)}
              />
            </div>
            <div>
              <label style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{isTh ? 'แหล่งที่มา' : 'Source'}</label>
              <input className="input" value={sourceInfo} onChange={(e) => setSourceInfo(e.target.value)} />
            </div>
            <div>
              <label style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{isTh ? 'ลิขสิทธิ์ (License)' : 'License'}</label>
              <input className="input" value={licenseInfo} onChange={(e) => setLicenseInfo(e.target.value)} />
            </div>
            <div>
              <label style={{ fontSize: '12px', display: 'flex', gap: '6px', alignItems: 'center', marginBottom: '6px' }}>
                <input type="checkbox" checked={isSpriteSheet} onChange={(e) => setIsSpriteSheet(e.target.checked)} />
                Sprite Sheet
              </label>
              {isSpriteSheet && (
                <div style={{ display: 'flex', gap: '4px' }}>
                  <input type="number" className="input" value={frameWidth} onChange={(e) => setFrameWidth(Number(e.target.value) || 32)} title="Frame W" />
                  <input type="number" className="input" value={frameHeight} onChange={(e) => setFrameHeight(Number(e.target.value) || 32)} title="Frame H" />
                  <input type="number" className="input" value={frameCount} onChange={(e) => setFrameCount(Number(e.target.value) || 4)} title="Frames" />
                </div>
              )}
            </div>
            <div>
              <label className="btn btn-primary" style={{ width: '100%' }}>
                <ImagePlus size={15} />
                {uploading ? (isTh ? 'กำลังอัปโหลด...' : 'Uploading...') : isTh ? 'เลือกไฟล์ภาพ...' : 'Choose Image...'}
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,.glb,.gltf,image/png,image/jpeg,image/webp,model/gltf-binary"
                  data-testid="input-asset-file"
                  style={{ display: 'none' }}
                  disabled={uploading}
                  onChange={(e) => void handleFileChange(e)}
                />
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Search & Filter */}
      <div className="card" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-muted)' }} />
          <input
            className="input"
            style={{ paddingLeft: '32px' }}
            placeholder={isTh ? 'ค้นหาชื่อภาพ แท็ก หรือลิขสิทธิ์...' : 'Search assets...'}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {(['all', 'image', 'animation', 'model', 'audio'] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            data-testid={`filter-asset-${cat}`}
            className={`btn btn-sm ${categoryFilter === cat ? 'btn-primary' : ''}`}
            onClick={() => setCategoryFilter(cat)}
          >
            {cat === 'all'
              ? isTh ? 'ทั้งหมด' : 'All'
              : cat === 'image'
                ? 'Images 2D'
                : cat === 'animation'
                  ? 'Sprite Sheets'
                  : cat === 'model'
                    ? '3D Models (GLB)'
                    : isTh ? 'เสียง SFX/BGM' : 'Audio (WAV)'}
          </button>
        ))}
      </div>

      {/* Grid */}
      <div className="grid-cards">
        {filtered.map((asset) => {
          const isProjectOwned = activeProject?.assets.some((a) => a.id === asset.id);
          return (
            <div key={asset.id} className="card" data-testid={`asset-card-${asset.id}`} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div
                style={{
                  height: '92px',
                  background: '#090C18',
                  borderRadius: '8px',
                  display: 'grid',
                  placeItems: 'center',
                  padding: '8px',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {asset.category === 'model' ? (
                  <div style={{ textAlign: 'center', color: 'var(--blue-neon)' }}>
                    <Box size={32} />
                    <div style={{ fontSize: '10px', marginTop: '4px' }}>GLB • {asset.triangleCount ?? '?'}Δ</div>
                  </div>
                ) : asset.category === 'audio' ? (
                  <div style={{ textAlign: 'center', color: '#4ADE80' }}>
                    <Volume2 size={32} />
                    <div style={{ fontSize: '10px', marginTop: '4px' }}>WAV • CC0-1.0</div>
                  </div>
                ) : (
                  <img
                    src={asset.relativePath}
                    alt={asset.name}
                    style={{ maxWidth: '100%', maxHeight: '76px', objectFit: 'contain' }}
                  />
                )}
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: '14px' }}>{asset.name}</div>
                <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                  {asset.source} • {asset.license}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                <span className="badge">
                  {asset.category === 'audio'
                    ? 'Audio WAV'
                    : asset.category === 'model'
                      ? '3D GLB'
                      : asset.isSpriteSheet
                        ? `Sheet ${asset.frameCount}f`
                        : 'Image'}
                </span>
                {asset.tags.slice(0, 2).map((t) => (
                  <span key={t} className="badge">{t}</span>
                ))}
              </div>
              <div style={{ display: 'flex', gap: '6px', marginTop: 'auto' }}>
                {asset.category === 'audio' ? (
                  <button
                    type="button"
                    className={`btn btn-sm ${playingAudioId === asset.id ? 'btn-danger' : 'btn-primary'}`}
                    style={{ flex: 1 }}
                    data-testid={`btn-preview-audio-${asset.id}`}
                    onClick={() => toggleAudioPreview(asset)}
                  >
                    {playingAudioId === asset.id ? <Square size={14} /> : <Play size={14} />}
                    {playingAudioId === asset.id ? (isTh ? 'หยุดฟัง' : 'Stop') : isTh ? 'ทดลองฟัง' : 'Play'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ flex: 1 }}
                    data-testid={`btn-place-asset-${asset.id}`}
                    onClick={() => placeInActiveScene(asset)}
                  >
                    <Plus size={14} />
                    {isTh ? 'วางลงฉาก' : 'Add to Scene'}
                  </button>
                )}
                {isProjectOwned && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => void handleDeleteAsset(asset.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* V0.7 Safe ZIP Design Pack Importer */}
      {activeProject && (
        <div className="card" data-testid="zip-import-panel" style={{ marginTop: '14px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
            <div>
              <strong>{isTh ? 'นำเข้าแพ็กออกแบบเกม (Safe ZIP Import)' : 'Safe ZIP Design Pack Import'}</strong>
              <div style={{ fontSize: '12px', color: '#94A3B8' }}>
                {isTh
                  ? 'ตรวจ Zip Slip, Symlink และบล็อกสคริปต์อัตโนมัติ พร้อม Preview ก่อนนำเข้า'
                  : 'Scans for Zip Slip, symlinks, and blocked scripts with preview before extraction'}
              </div>
            </div>
            <input
              type="file"
              accept=".zip"
              data-testid="input-zip-file"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = async () => {
                  const res = String(reader.result || '');
                  const b64 = res.includes(',') ? res.split(',')[1] : res;
                  setZipFileName(file.name);
                  setZipBase64(b64);
                  try {
                    const prev = await StudioBridge.importZipDesignPack(activeProject.id, {
                      fileName: file.name,
                      dataBase64: b64,
                      mode: 'preview',
                    });
                    setZipPreview(prev);
                  } catch (err) {
                    showToast('error', err instanceof Error ? err.message : 'Preview ZIP failed');
                  }
                };
                reader.readAsDataURL(file);
              }}
            />
          </div>

          {zipPreview && (
            <div data-testid="zip-preview-table" style={{ marginTop: '10px', fontSize: '12px' }}>
              <div style={{ marginBottom: '6px', color: '#22D3EE' }}>
                พบ {zipPreview.totalEntries} ไฟล์ • ปลอดภัย {zipPreview.acceptedCount} • ถูกบล็อก {zipPreview.blockedCount}
              </div>
              <div style={{ display: 'grid', gap: '4px', maxHeight: '140px', overflowY: 'auto' }}>
                {zipPreview.entries.map((ent, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '4px 8px',
                      borderRadius: '6px',
                      background: ent.accepted ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.14)',
                    }}
                  >
                    <span>{ent.entryPath} ({ent.category})</span>
                    <span style={{ color: ent.accepted ? '#4ADE80' : '#FCA5A5' }}>{ent.reasonTh}</span>
                  </div>
                ))}
              </div>
              {zipBase64 && zipPreview.acceptedCount > 0 && !zipPreview.extractedDir && (
                <button
                  type="button"
                  data-testid="btn-confirm-zip-import"
                  className="btn btn-primary btn-sm"
                  style={{ marginTop: '8px' }}
                  onClick={async () => {
                    const res = await StudioBridge.importZipDesignPack(activeProject.id, {
                      fileName: zipFileName,
                      dataBase64: zipBase64,
                      mode: 'import',
                    });
                    setZipPreview(res);
                    showToast('success', `นำเข้าไฟล์ที่ปลอดภัย ${res.acceptedCount} ไฟล์สำเร็จ`);
                  }}
                >
                  ยืนยันนำเข้าแพ็กที่ปลอดภัย
                </button>
              )}
              {zipPreview.extractedDir && (
                <div style={{ marginTop: '6px', color: '#4ADE80' }}>
                  นำเข้าแล้วที่: {zipPreview.extractedDir}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
