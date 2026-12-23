import React, { useMemo, useState } from 'react';
import { Copy, Plus, Save, Sparkles, Trash2, Users } from 'lucide-react';
import { useStudio } from '../../core/state/StudioContext.js';
import { CharacterDef, makeStableId, SceneEntity } from '../../shared/schema/projectSchema.js';
import { Character3DGeneratorPanel } from './Character3DGeneratorPanel.js';

const PRESET_VISUALS_2D = [
  { label: 'ฮีโร่ (Hero)', url: '/builtin-assets/fantasy_hero_sheet.png' },
  { label: 'ผู้เฒ่า NPC', url: '/builtin-assets/fantasy_npc_elder.png' },
  { label: 'สไลม์ (Enemy)', url: '/builtin-assets/crystal_slime_enemy.png' },
  { label: 'ฮีโร่คริสตัล', url: '/builtin-assets/crystal_hero_sheet.png' },
];

const PRESET_VISUALS_3D = [
  { label: 'Hero Adventurer 3D', url: '/builtin-models/hero_adventurer_3d.glb' },
  { label: 'NPC Villager 3D', url: '/builtin-models/npc_villager_3d.glb' },
];

export function CharacterStudioView() {
  const { activeProject, updateActiveProject, saveActiveProject, setScreen, showToast } = useStudio();
  const [selectedId, setSelectedId] = useState<string>('');
  const [studioTab, setStudioTab] = useState<'list' | 'generate3d'>('list');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<CharacterDef['role']>('pet');

  const characters = activeProject?.characters ?? [];
  const selectedChar: CharacterDef | null = useMemo(() => {
    if (characters.length === 0) return null;
    return characters.find((c) => c.id === selectedId) ?? characters[0];
  }, [characters, selectedId]);

  if (!activeProject) {
    return (
      <div className="card" style={{ maxWidth: 640, margin: '40px auto', textAlign: 'center' }}>
        <h2>Character, NPC &amp; Pet Studio</h2>
        <p style={{ color: '#94A3B8' }}>กรุณาเปิดหรือสร้างโปรเจกต์ก่อนออกแบบตัวละครและสัตว์เลี้ยง</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 14 }}>
          <button className="btn btn-primary" onClick={() => setScreen('new-game')}>สร้างเกมใหม่</button>
          <button className="btn" onClick={() => setScreen('projects')}>คลังโปรเจกต์</button>
        </div>
      </div>
    );
  }

  const updateChar = (patch: Partial<CharacterDef>) => {
    if (!selectedChar) return;
    updateActiveProject((proj) => ({
      ...proj,
      characters: proj.characters.map((c) => (c.id === selectedChar.id ? { ...c, ...patch } : c)),
    }));
  };

  const handleAddCharacter = () => {
    const clean = newName.trim() || `ตัวละคร_${characters.length + 1}`;
    const is3d = activeProject.dimension === '3D';
    const created: CharacterDef = {
      id: makeStableId('chr'),
      nameTh: clean.slice(0, 120),
      role: newRole,
      dimension: activeProject.dimension,
      visualUrl: is3d ? PRESET_VISUALS_3D[1].url : PRESET_VISUALS_2D[2].url,
      colorTint: newRole === 'pet' ? '#22D3EE' : '#FFFFFF',
      scale: newRole === 'pet' ? 0.8 : 1,
      moveSpeed: is3d ? 5 : 150,
      maxHp: 5,
      behavior: newRole === 'pet' ? 'follow_player' : newRole === 'enemy' ? 'patrol' : 'idle',
      dialogueTh: newRole === 'pet' ? 'ม้าว~ พร้อมช่วยเก็บเหรียญ!' : 'สวัสดี!',
    };
    updateActiveProject((proj) => ({ ...proj, characters: [...proj.characters, created] }));
    setSelectedId(created.id);
    setNewName('');
    showToast('success', `สร้างตัวละคร "${created.nameTh}" เรียบร้อย`);
  };

  const handleSpawnIntoActiveScene = () => {
    if (!selectedChar) return;
    const activeScene =
      activeProject.scenes.find((s) => s.id === activeProject.activeSceneId) ?? activeProject.scenes[0];
    if (!activeScene) return;

    const entityKind: SceneEntity['kind'] =
      selectedChar.role === 'player'
        ? 'player'
        : selectedChar.role === 'enemy'
          ? 'enemy'
          : 'npc';

    const spawned: SceneEntity =
      activeScene.dimension === '3D'
        ? {
            id: makeStableId('ent'),
            name: `${selectedChar.nameTh}_${activeScene.entities.length + 1}`,
            kind: entityKind,
            tag: selectedChar.role === 'pet' ? 'Pet' : 'Character',
            visible: true,
            locked: false,
            color: selectedChar.colorTint,
            position: { x: 2.5, y: 1, z: 2.5 },
            rotation: { x: 0, y: 0, z: 0 },
            scale: { x: selectedChar.scale, y: selectedChar.scale, z: selectedChar.scale },
            width: 1,
            height: 1,
            zIndex: 25,
            groupId: null,
            parentId: null,
            components: {
              meshRenderer: {
                modelUrl: selectedChar.visualUrl.endsWith('.glb')
                  ? selectedChar.visualUrl
                  : '/builtin-models/npc_villager_3d.glb',
                castShadow: true,
                receiveShadow: true,
              },
              material3d: {
                color: selectedChar.colorTint,
                metalness: 0.15,
                roughness: 0.65,
                emissive: '#000000',
                emissiveIntensity: 0,
                opacity: 1,
              },
            },
          }
        : {
            id: makeStableId('ent'),
            name: `${selectedChar.nameTh}_${activeScene.entities.length + 1}`,
            kind: entityKind,
            tag: selectedChar.role === 'pet' ? 'Pet' : 'Character',
            visible: true,
            locked: false,
            color: selectedChar.colorTint,
            position: { x: 340, y: 320, z: 0 },
            rotation: { x: 0, y: 0, z: 0 },
            scale: { x: selectedChar.scale, y: selectedChar.scale, z: 1 },
            width: 44,
            height: 44,
            zIndex: 26,
            groupId: null,
            parentId: null,
            components: {
              spriteRenderer: {
                textureUrl: selectedChar.visualUrl.endsWith('.png')
                  ? selectedChar.visualUrl
                  : '/builtin-assets/fantasy_npc_elder.png',
                tint: selectedChar.colorTint,
                opacity: 1,
                flipX: false,
                flipY: false,
                tileRepeat: false,
                isSpriteSheet: false,
                frameRate: 8,
              },
              collider: { shape: 'box', isTrigger: selectedChar.role !== 'enemy', width: 34, height: 34 },
            },
          };

    updateActiveProject((proj) => ({
      ...proj,
      scenes: proj.scenes.map((s) =>
        s.id === activeScene.id ? { ...s, entities: [...s.entities, spawned] } : s
      ),
    }));
    showToast('success', `วาง "${selectedChar.nameTh}" ลงในฉาก "${activeScene.name}" แล้ว`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Users size={20} color="#A855F7" />
            Character, NPC &amp; Pet Studio ({activeProject.name})
          </h2>
          <div style={{ fontSize: 13, color: '#94A3B8', marginTop: 4 }}>
            ตัวละครทั้งหมด {characters.length} ตัว • ออกแบบพฤติกรรม คุยกับผู้เล่น หรือเดินตาม แล้วคลิกวางลงฉากได้ทันที
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className={`btn btn-sm ${studioTab === 'list' ? 'btn-primary' : ''}`}
            onClick={() => setStudioTab('list')}
          >
            <Users size={14} /> ตัวละครในโปรเจกต์
          </button>
          <button
            type="button"
            className={`btn btn-sm ${studioTab === 'generate3d' ? 'btn-primary' : ''}`}
            data-testid="tab-char-gen3d"
            onClick={() => setStudioTab('generate3d')}
          >
            <Sparkles size={14} /> สร้างตัวละคร 3D จากภาพ (CP04)
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            data-testid="btn-spawn-character"
            disabled={!selectedChar}
            onClick={handleSpawnIntoActiveScene}
          >
            <Sparkles size={14} /> วางลงฉากปัจจุบัน
          </button>
          <button
            type="button"
            className="btn btn-sm"
            data-testid="btn-save-characters"
            onClick={() => void saveActiveProject()}
          >
            <Save size={14} /> บันทึก (Ctrl+S)
          </button>
        </div>
      </div>

      {studioTab === 'generate3d' ? (
        <Character3DGeneratorPanel />
      ) : (
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: 16 }}>
        <div className="card">
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <input
              type="text"
              data-testid="input-char-name"
              className="input"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="ชื่อตัวละคร / สัตว์เลี้ยง เช่น มังกรน้อย"
              style={{ flex: 1 }}
            />
            <select className="input" value={newRole} onChange={(e) => setNewRole(e.target.value as CharacterDef['role'])}>
              <option value="pet">สัตว์เลี้ยง (Pet)</option>
              <option value="npc">NPC</option>
              <option value="enemy">ศัตรู (Enemy)</option>
              <option value="player">ผู้เล่น (Player)</option>
            </select>
            <button type="button" className="btn btn-primary btn-sm" data-testid="btn-add-character" onClick={handleAddCharacter}>
              <Plus size={14} /> สร้าง
            </button>
          </div>

          <div style={{ display: 'grid', gap: 8 }}>
            {characters.map((c) => (
              <div
                key={c.id}
                onClick={() => setSelectedId(c.id)}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 12px',
                  borderRadius: 8,
                  cursor: 'pointer',
                  background: selectedChar?.id === c.id ? 'rgba(168,85,247,0.18)' : '#0F1426',
                  border: `1px solid ${selectedChar?.id === c.id ? '#A855F7' : '#2A335A'}`,
                }}
              >
                <div>
                  <strong>{c.nameTh}</strong>{' '}
                  <span style={{ fontSize: 11, color: '#22D3EE' }}>[{c.role.toUpperCase()}]</span>
                  <div style={{ fontSize: 12, color: '#94A3B8' }}>
                    HP {c.maxHp} • Speed {c.moveSpeed} • พฤติกรรม: {c.behavior}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      const copy: CharacterDef = { ...c, id: makeStableId('chr'), nameTh: `${c.nameTh}_Copy`.slice(0, 120) };
                      updateActiveProject((proj) => ({ ...proj, characters: [...proj.characters, copy] }));
                    }}
                  >
                    <Copy size={12} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateActiveProject((proj) => ({
                        ...proj,
                        characters: proj.characters.filter((item) => item.id !== c.id),
                      }));
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card" data-testid="character-inspector">
          <h3 style={{ marginTop: 0 }}>ตั้งค่าตัวละคร</h3>
          {!selectedChar ? (
            <div style={{ color: '#94A3B8', fontSize: 13 }}>เลือกตัวละครด้านซ้ายหรือสร้างใหม่</div>
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              <div>
                <label style={{ fontSize: 12, color: '#94A3B8' }}>ชื่อตัวละคร:</label>
                <input
                  type="text"
                  className="input"
                  value={selectedChar.nameTh}
                  onChange={(e) => updateChar({ nameTh: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <label style={{ fontSize: 12, color: '#94A3B8' }}>โมเดล/ภาพที่ใช้:</label>
                <select
                  className="input"
                  value={selectedChar.visualUrl}
                  onChange={(e) => updateChar({ visualUrl: e.target.value })}
                  style={{ width: '100%' }}
                >
                  {(activeProject.dimension === '3D' ? PRESET_VISUALS_3D : PRESET_VISUALS_2D).map((v) => (
                    <option key={v.url} value={v.url}>{v.label}</option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label style={{ fontSize: 12, color: '#94A3B8' }}>พฤติกรรม (AI Behavior):</label>
                  <select
                    className="input"
                    value={selectedChar.behavior}
                    onChange={(e) => updateChar({ behavior: e.target.value as CharacterDef['behavior'] })}
                    style={{ width: '100%' }}
                  >
                    <option value="controlled">ผู้เล่นควบคุม</option>
                    <option value="follow_player">เดินตามผู้เล่น (Pet)</option>
                    <option value="patrol">เดินลาดตระเวน (Patrol)</option>
                    <option value="guard">เฝ้าพื้นที่ (Guard)</option>
                    <option value="idle">ยืนประจำจุด (Idle)</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 12, color: '#94A3B8' }}>สี Tint:</label>
                  <input
                    type="color"
                    value={selectedChar.colorTint}
                    onChange={(e) => updateChar({ colorTint: e.target.value })}
                    style={{ width: '100%', height: 34, background: 'transparent', border: 'none' }}
                  />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                <div>
                  <label style={{ fontSize: 12, color: '#94A3B8' }}>HP สูงสุด:</label>
                  <input
                    type="number"
                    className="input"
                    min={1}
                    max={9999}
                    value={selectedChar.maxHp}
                    onChange={(e) => updateChar({ maxHp: Math.max(1, Math.trunc(Number(e.target.value) || 1)) })}
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, color: '#94A3B8' }}>ความเร็ว:</label>
                  <input
                    type="number"
                    className="input"
                    min={0}
                    max={600}
                    value={selectedChar.moveSpeed}
                    onChange={(e) => updateChar({ moveSpeed: Math.max(0, Number(e.target.value) || 0) })}
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, color: '#94A3B8' }}>ขนาด (Scale):</label>
                  <input
                    type="number"
                    className="input"
                    min={0.2}
                    max={5}
                    step={0.1}
                    value={selectedChar.scale}
                    onChange={(e) => updateChar({ scale: Math.max(0.2, Math.min(5, Number(e.target.value) || 1)) })}
                    style={{ width: '100%' }}
                  />
                </div>
              </div>
              <div>
                <label style={{ fontSize: 12, color: '#94A3B8' }}>คำพูดทักทาย (Dialogue):</label>
                <input
                  type="text"
                  className="input"
                  value={selectedChar.dialogueTh}
                  onChange={(e) => updateChar({ dialogueTh: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
}
