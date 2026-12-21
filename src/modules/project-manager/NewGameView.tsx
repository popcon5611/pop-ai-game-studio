import { useState } from 'react';
import { Sparkles, Check } from 'lucide-react';
import {
  GameDimension,
  MultiplayerMode,
  PlatformTarget,
  STARTER_TEMPLATES,
} from '../../shared/schema/projectSchema.js';
import { StudioBridge } from '../../core/bridge/StudioBridge.js';
import { useStudio } from '../../core/state/StudioContext.js';

export function NewGameView() {
  const { settings, refreshProjects, refreshHealth, setActiveProject, setScreen, showToast } = useStudio();
  const isTh = settings.locale === 'th';

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [templateId, setTemplateId] = useState('tpl_fantasy_village_3d');
  const [dimension, setDimension] = useState<GameDimension>('3D');
  const [genre, setGenre] = useState('Fantasy Adventure 3D');
  const [multiplayerMode, setMultiplayerMode] = useState<MultiplayerMode>('singleplayer');
  const [platforms, setPlatforms] = useState<PlatformTarget[]>(['web']);
  const [creating, setCreating] = useState(false);

  const selectTemplate = (tplId: string) => {
    const tpl = STARTER_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    setTemplateId(tpl.id);
    setDimension(tpl.defaultDimension);
    setGenre(tpl.genre);
    setPlatforms(tpl.defaultPlatforms);
  };

  const togglePlatform = (plat: PlatformTarget) => {
    setPlatforms((prev) => {
      if (prev.includes(plat)) {
        return prev.length > 1 ? prev.filter((p) => p !== plat) : prev;
      }
      return [...prev, plat];
    });
  };

  const handleCreate = async () => {
    if (!name.trim()) {
      showToast('error', isTh ? 'กรุณาตั้งชื่อโปรเจกต์เกมก่อนสร้าง' : 'Please enter a project name');
      return;
    }
    setCreating(true);
    try {
      const created = await StudioBridge.createProject({
        name: name.trim(),
        description: description.trim(),
        templateId,
        dimension,
        genre,
        targetPlatforms: platforms,
        multiplayerMode,
        preferredEditorMode: settings.editorMode,
      });
      await Promise.all([refreshProjects(), refreshHealth()]);
      setActiveProject(created);
      showToast('success', isTh ? `สร้างเกม "${created.name}" สำเร็จ!` : `Created "${created.name}"!`);
      setScreen('game-editor');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'สร้างโปรเจกต์ไม่สำเร็จ');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '1040px' }}>
      <div className="card">
        <h2 style={{ margin: '0 0 4px 0', fontSize: '20px' }}>
          {isTh ? 'สร้างเกมใหม่ (New Game Wizard)' : 'Create New Game'}
        </h2>
        <div style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>
          {isTh
            ? 'เลือกเทมเพลตและตั้งค่าพื้นฐาน ไม่ต้องเขียนโค้ด — ระบบจะสร้างไฟล์ Project Schema v1 และจุดสำรองข้อมูลเริ่มต้นให้อัตโนมัติ'
            : 'Choose a template and configure basic targets. Automatically creates Project Schema v1 + initial checkpoint.'}
        </div>
      </div>

      <div className="card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px' }}>
        <div>
          <label style={{ display: 'block', marginBottom: '6px', fontWeight: 600 }}>
            {isTh ? 'ชื่อโปรเจกต์เกม *' : 'Project Name *'}
          </label>
          <input
            className="input"
            data-testid="input-project-name"
            placeholder={isTh ? 'เช่น เหมืองลึกแฟนตาซี (Deep Mine)' : 'e.g. Deep Mine RPG'}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div>
          <label style={{ display: 'block', marginBottom: '6px', fontWeight: 600 }}>
            {isTh ? 'คำอธิบายย่อ' : 'Short Description'}
          </label>
          <input
            className="input"
            data-testid="input-project-desc"
            placeholder={isTh ? 'เกมผจญภัยขุดเหมืองแบบเล่นคนเดียว' : 'Singleplayer mining adventure'}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div>
          <label style={{ display: 'block', marginBottom: '6px', fontWeight: 600 }}>
            {isTh ? 'มิติของเกม (Dimension)' : 'Dimension'}
          </label>
          <div style={{ display: 'flex', gap: '8px' }}>
            {(['2D', '2.5D', '3D'] as const).map((dim) => (
              <button
                key={dim}
                type="button"
                data-testid={`select-dimension-${dim}`}
                className={`btn btn-sm ${dimension === dim ? 'btn-primary' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setDimension(dim)}
              >
                {dim}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label style={{ display: 'block', marginBottom: '6px', fontWeight: 600 }}>
            {isTh ? 'โหมดการเล่น (Multiplayer)' : 'Play Mode'}
          </label>
          <select
            className="select"
            value={multiplayerMode}
            onChange={(e) => setMultiplayerMode(e.target.value as MultiplayerMode)}
          >
            <option value="singleplayer">{isTh ? 'เล่นคนเดียวออฟไลน์ (Singleplayer)' : 'Singleplayer Offline'}</option>
            <option value="offline_lan">{isTh ? 'เล่นร่วมกันผ่าน LAN ออฟไลน์ (Offline LAN)' : 'Offline LAN'}</option>
            <option value="online">{isTh ? 'ออนไลน์ (ตามข้อจำกัดแพลตฟอร์ม)' : 'Online (Platform Dependent)'}</option>
          </select>
        </div>
      </div>

      <div className="card">
        <div style={{ fontWeight: 600, marginBottom: '10px' }}>
          {isTh ? 'แพลตฟอร์มเป้าหมาย (เลือกได้มากกว่า 1)' : 'Target Platforms (Multi-select)'}
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          {([
            { id: 'web', label: 'Web Game (HTML5 / WebGL)' },
            { id: 'roblox', label: 'Roblox Studio (Rojo / Luau)' },
            { id: 'unity', label: 'Unity 6 (C# / Scenes)' },
          ] as const).map((p) => {
            const active = platforms.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                data-testid={`toggle-platform-${p.id}`}
                className={`btn ${active ? 'btn-primary' : ''}`}
                onClick={() => togglePlatform(p.id)}
              >
                {active && <Check size={14} />}
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="card">
        <div style={{ fontWeight: 600, marginBottom: '10px' }}>
          {isTh ? 'เลือกเทมเพลตเริ่มต้น (Offline Starter Templates)' : 'Choose Starter Template'}
        </div>
        <div className="grid-cards">
          {STARTER_TEMPLATES.map((tpl) => {
            const selected = tpl.id === templateId;
            return (
              <button
                key={tpl.id}
                type="button"
                data-testid={`template-${tpl.id}`}
                onClick={() => selectTemplate(tpl.id)}
                className="card-elevated"
                style={{
                  textAlign: 'left',
                  cursor: 'pointer',
                  color: 'var(--text-primary)',
                  borderColor: selected ? 'var(--purple-primary)' : 'var(--border-subtle)',
                  boxShadow: selected ? '0 0 0 1px var(--purple-primary)' : undefined,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <span style={{ fontWeight: 700 }}>{isTh ? tpl.nameTh : tpl.nameEn}</span>
                  <span className="badge">{tpl.defaultDimension}</span>
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  {isTh ? tpl.descriptionTh : tpl.descriptionEn}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
        <button className="btn" onClick={() => setScreen('projects')}>
          {isTh ? 'ยกเลิก' : 'Cancel'}
        </button>
        <button
          className="btn btn-primary"
          data-testid="btn-create-project"
          disabled={creating}
          onClick={() => void handleCreate()}
        >
          <Sparkles size={16} />
          {creating
            ? isTh ? 'กำลังสร้างโปรเจกต์...' : 'Creating...'
            : isTh ? 'สร้างโปรเจกต์และเปิด Editor' : 'Create & Open Editor'}
        </button>
      </div>
    </div>
  );
}
