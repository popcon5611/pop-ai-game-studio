import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { EditorAiDrawer } from '../ai-studio/EditorAiDrawer.js';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  FolderPlus,
  Grid3X3,
  Hand,
  Layers,
  Lock,
  Magnet,
  Maximize2,
  MousePointer,
  Play,
  Plus,
  Redo2,
  RotateCw,
  Save,
  Square,
  Trash2,
  Undo2,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { BUILTIN_2D_ASSETS } from '../../shared/assets/builtinAssets.js';
import { BUILTIN_3D_MODELS } from '../../shared/assets/builtinModels3d.js';
import {
  AssetReference,
  EntityKind,
  SceneDefinition,
  SceneEntity,
  makeStableId,
} from '../../shared/schema/projectSchema.js';
import { useStudio } from '../../core/state/StudioContext.js';
import { EntityInspectorPanel } from './EntityInspectorPanel.js';
import { EditorTool, SceneCanvas2D } from './SceneCanvas2D.js';
import type { Editor3DTool } from './SceneCanvas3D.js';
import { useSceneHistory } from './useSceneHistory.js';

const PhaserPlayViewport = lazy(() =>
  import('../game-runtime/PhaserPlayViewport.js').then((m) => ({ default: m.PhaserPlayViewport }))
);
const SceneCanvas3D = lazy(() =>
  import('./SceneCanvas3D.js').then((m) => ({ default: m.SceneCanvas3D }))
);
const Three3DPlayViewport = lazy(() =>
  import('../game-runtime/Three3DPlayViewport.js').then((m) => ({ default: m.Three3DPlayViewport }))
);

export function GameEditorView() {
  const { activeProject, settings, isDirty, isSaving, updateActiveProject, saveActiveProject, setScreen, showToast } =
    useStudio();
  const isTh = settings.locale === 'th';
  const isEasy = settings.editorMode === 'easy';

  const activeScene = useMemo(() => {
    if (!activeProject) return null;
    return activeProject.scenes.find((s) => s.id === activeProject.activeSceneId) ?? activeProject.scenes[0];
  }, [activeProject]);

  const is3D = activeScene?.dimension === '3D';

  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [tool, setTool] = useState<EditorTool>('select');
  const [tool3D, setTool3D] = useState<Editor3DTool>('translate');
  const [zoom, setZoom] = useState(0.75);
  const [pan, setPan] = useState({ x: 24, y: 20 });
  const [isPlaying, setIsPlaying] = useState(false);
  const [showLeftPanel, setShowLeftPanel] = useState(true);
  const [showRightPanel, setShowRightPanel] = useState(true);
  const [newEntityName, setNewEntityName] = useState('');
  const [newEntityKind, setNewEntityKind] = useState<EntityKind>('sprite');
  const [newGroupName, setNewGroupName] = useState('');

  const history = useSceneHistory();

  useEffect(() => {
    setIsPlaying(false);
    history.clear();
  }, [activeProject?.id, activeScene?.id]);

  useEffect(() => {
    if (!activeScene) {
      setSelectedEntityId(null);
      return;
    }
    if (selectedEntityId && !activeScene.entities.some((e) => e.id === selectedEntityId)) {
      setSelectedEntityId(activeScene.entities[0]?.id ?? null);
    }
  }, [activeScene, selectedEntityId]);

  const selectedEntity = useMemo(
    () => activeScene?.entities.find((e) => e.id === selectedEntityId) ?? null,
    [activeScene, selectedEntityId]
  );

  const commitSceneUpdate = (updater: (scene: SceneDefinition) => SceneDefinition, recordUndo = true) => {
    if (!activeScene) return;
    if (recordUndo) {
      history.recordSnapshot(activeScene);
    }
    updateActiveProject((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) => (s.id === activeScene.id ? updater(s) : s)),
    }));
  };

  const handleUndo = () => {
    if (!activeScene) return;
    const restored = history.undo(activeScene);
    if (!restored) return;
    updateActiveProject((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) => (s.id === activeScene.id ? restored : s)),
    }));
  };

  const handleRedo = () => {
    if (!activeScene) return;
    const next = history.redo(activeScene);
    if (!next) return;
    updateActiveProject((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) => (s.id === activeScene.id ? next : s)),
    }));
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (isTyping || isPlaying) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (is3D) {
        if (e.key.toLowerCase() === 'w') setTool3D('translate');
        else if (e.key.toLowerCase() === 'e') setTool3D('rotate');
        else if (e.key.toLowerCase() === 'r') setTool3D('scale');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [is3D, isPlaying, handleUndo, handleRedo]);

  if (!activeProject || !activeScene) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '48px 24px' }}>
        <h2 style={{ marginTop: 0 }}>{isTh ? 'ยังไม่ได้เปิดโปรเจกต์เกม' : 'No Active Project'}</h2>
        <p style={{ color: 'var(--text-secondary)' }}>
          {isTh
            ? 'เปิดโปรเจกต์จากคลัง หรือสร้างเกมใหม่จากเทมเพลต 2D / 3D เพื่อเริ่มใช้งาน Visual Editor'
            : 'Open an existing project or create a new 2D/3D game to start editing.'}
        </p>
        <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', marginTop: '16px' }}>
          <button className="btn" onClick={() => setScreen('projects')}>
            {isTh ? 'ไปที่คลังโปรเจกต์' : 'Project Library'}
          </button>
          <button className="btn btn-primary" onClick={() => setScreen('new-game')}>
            <Plus size={16} />
            {isTh ? 'สร้างเกมใหม่' : 'Create New Game'}
          </button>
        </div>
      </div>
    );
  }

  const allAssets = is3D
    ? [...activeProject.assets.filter((a) => a.category === 'model'), ...BUILTIN_3D_MODELS]
    : [...activeProject.assets.filter((a) => a.category !== 'model'), ...BUILTIN_2D_ASSETS];

  const addBlankEntity = () => {
    const cleanName = newEntityName.trim() || `${newEntityKind}_${activeScene.entities.length + 1}`;
    const created: SceneEntity = {
      id: makeStableId('ent'),
      name: cleanName,
      kind: is3D && newEntityKind === 'sprite' ? 'mesh_3d' : newEntityKind,
      tag: 'Objects',
      visible: true,
      locked: false,
      color: '#3B82F6',
      position: is3D
        ? { x: 0, y: 0.5, z: 0 }
        : { x: Math.round(activeScene.worldWidth / 2), y: Math.round(activeScene.worldHeight / 2), z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      width: 64,
      height: 64,
      zIndex: 15,
      groupId: null,
      parentId: null,
      components: is3D
        ? {
            meshRenderer: { primitive: 'box', castShadow: true, receiveShadow: true },
            material3d: { color: '#A855F7', metalness: 0.2, roughness: 0.65, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
          }
        : newEntityKind === 'text'
        ? { textRenderer: { text: cleanName, fontSize: 20, color: '#F8FAFC' } }
        : {
            spriteRenderer: {
              textureUrl: '/builtin-assets/fantasy_rock.png',
              tint: '#FFFFFF',
              opacity: 1,
              flipX: false,
              flipY: false,
              tileRepeat: false,
              isSpriteSheet: false,
              frameRate: 8,
            },
          },
      properties: {},
    };
    commitSceneUpdate((s) => ({ ...s, entities: [...s.entities, created] }));
    setSelectedEntityId(created.id);
    setNewEntityName('');
  };

  const placeAssetAt = (asset: AssetReference, wx: number, wy: number, wz = 0) => {
    if (is3D || asset.category === 'model') {
      const created: SceneEntity = {
        id: makeStableId('ent'),
        name: `${asset.name.replace(/\s+/g, '_')}_${activeScene.entities.length + 1}`,
        kind: asset.tags.includes('player') ? 'player' : asset.tags.includes('npc') ? 'npc' : 'mesh_3d',
        tag: 'Models',
        visible: true,
        locked: false,
        color: '#A855F7',
        position: { x: wx, y: wy, z: wz },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        width: 48,
        height: 48,
        zIndex: 14,
        groupId: null,
        parentId: null,
        components: {
          meshRenderer: {
            assetId: asset.id,
            modelUrl: asset.relativePath,
            castShadow: true,
            receiveShadow: true,
          },
          collider3d: { shape: 'box', isTrigger: false, size: { x: 1.5, y: 1.5, z: 1.5 }, radius: 0.75, height: 1.5 },
          rigidbody3d: { bodyType: 'static', mass: 1, useGravity: false, friction: 0.5, restitution: 0.1, lockRotations: true },
        },
        properties: {},
      };
      commitSceneUpdate((s) => ({ ...s, entities: [...s.entities, created] }));
      setSelectedEntityId(created.id);
      return;
    }

    const kind: EntityKind = asset.tags.includes('coin')
      ? 'coin'
      : asset.tags.includes('player')
      ? 'player'
      : asset.tags.includes('enemy')
      ? 'enemy'
      : asset.tags.includes('platform')
      ? 'platform'
      : 'sprite';

    const created: SceneEntity = {
      id: makeStableId('ent'),
      name: `${asset.name.replace(/\s+/g, '_')}_${activeScene.entities.length + 1}`,
      kind,
      tag: 'Assets',
      visible: true,
      locked: false,
      color: '#A855F7',
      position: { x: wx, y: wy, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      width: asset.frameWidth ?? asset.width ?? 64,
      height: asset.frameHeight ?? asset.height ?? 64,
      zIndex: 14,
      groupId: null,
      parentId: null,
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
        ...(kind === 'coin'
          ? { collider: { shape: 'circle', isTrigger: true }, collectible: { points: 10, healAmount: 0, requiredForWin: false } }
          : {}),
      },
      properties: {},
    };
    commitSceneUpdate((s) => ({ ...s, entities: [...s.entities, created] }));
    setSelectedEntityId(created.id);
  };

  const duplicateSelected = () => {
    if (!selectedEntity) return;
    const copy: SceneEntity = {
      ...structuredClone(selectedEntity),
      id: makeStableId('ent'),
      name: `${selectedEntity.name}_Copy`,
      position: {
        x: selectedEntity.position.x + (is3D ? 2 : 32),
        y: selectedEntity.position.y + (is3D ? 0 : 32),
        z: selectedEntity.position.z + (is3D ? 2 : 0),
      },
    };
    commitSceneUpdate((s) => ({ ...s, entities: [...s.entities, copy] }));
    setSelectedEntityId(copy.id);
  };

  const patchSelectedEntity = (patch: Partial<SceneEntity>, recordUndo = true) => {
    if (!selectedEntity) return;
    commitSceneUpdate(
      (s) => ({
        ...s,
        entities: s.entities.map((e) => (e.id === selectedEntity.id ? { ...e, ...patch } : e)),
      }),
      recordUndo
    );
  };

  const deleteSelected = () => {
    if (!selectedEntity) return;
    commitSceneUpdate((s) => ({
      ...s,
      entities: s.entities
        .filter((e) => e.id !== selectedEntity.id)
        .map((e) => (e.parentId === selectedEntity.id ? { ...e, parentId: null } : e)),
    }));
    setSelectedEntityId(null);
  };

  const createGroup = () => {
    const clean = newGroupName.trim();
    if (!clean) return;
    const grp = { id: makeStableId('grp'), name: clean, visible: true, locked: false, collapsed: false };
    commitSceneUpdate((s) => ({ ...s, groups: [...s.groups, grp] }));
    setNewGroupName('');
  };

  const gridCols = `${showLeftPanel && !isPlaying ? '248px ' : ''}1fr${showRightPanel && !isPlaying ? ' 296px' : ''}`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', height: '100%' }}>
      {/* Top Toolbar */}
      <div
        className="card"
        style={{
          padding: '6px 10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <Layers size={15} color="var(--purple-neon)" />
          <strong>{activeProject.name}</strong>
          <span className="badge">{activeScene.dimension}</span>
          {isDirty && (
            <span className="badge badge-warning" data-testid="dirty-indicator">
              {isTh ? 'ยังไม่บันทึก' : 'Unsaved'}
            </span>
          )}

          {!isPlaying && (
            <>
              <button
                type="button"
                className={`btn btn-sm ${(is3D ? tool3D === 'translate' : tool === 'select') ? 'btn-primary' : ''}`}
                data-testid="tool-select"
                onClick={() => (is3D ? setTool3D('translate') : setTool('select'))}
                title={isTh ? 'เลือกและย้ายวัตถุ (W)' : 'Select & Move'}
              >
                <MousePointer size={13} />
              </button>
              <button
                type="button"
                className={`btn btn-sm ${(is3D ? tool3D === 'rotate' : tool === 'rotate') ? 'btn-primary' : ''}`}
                data-testid="tool-rotate"
                onClick={() => (is3D ? setTool3D('rotate') : setTool('rotate'))}
                title={isTh ? 'หมุนวัตถุ (E)' : 'Rotate'}
              >
                <RotateCw size={13} />
              </button>
              <button
                type="button"
                className={`btn btn-sm ${(is3D ? tool3D === 'scale' : tool === 'scale') ? 'btn-primary' : ''}`}
                data-testid="tool-scale"
                onClick={() => (is3D ? setTool3D('scale') : setTool('scale'))}
                title={isTh ? 'ปรับขนาดวัตถุ (R)' : 'Scale'}
              >
                <Maximize2 size={13} />
              </button>
              <button
                type="button"
                className={`btn btn-sm ${(is3D ? tool3D === 'orbit' : tool === 'pan') ? 'btn-primary' : ''}`}
                data-testid="tool-pan"
                onClick={() => (is3D ? setTool3D('orbit') : setTool('pan'))}
                title={isTh ? 'เลื่อนมุมกล้อง / Orbit' : 'Pan / Orbit'}
              >
                <Hand size={13} />
              </button>

              <button
                type="button"
                className="btn btn-sm"
                data-testid="btn-undo"
                disabled={!history.canUndo}
                onClick={handleUndo}
                title={isTh ? 'ย้อนกลับ (Ctrl+Z)' : 'Undo'}
              >
                <Undo2 size={13} />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                data-testid="btn-redo"
                disabled={!history.canRedo}
                onClick={handleRedo}
                title={isTh ? 'ทำซ้ำ (Ctrl+Y)' : 'Redo'}
              >
                <Redo2 size={13} />
              </button>

              <button
                type="button"
                className="btn btn-sm"
                data-testid="btn-duplicate-entity"
                disabled={!selectedEntity}
                onClick={duplicateSelected}
                title={isTh ? 'ทำสำเนาวัตถุ' : 'Duplicate'}
              >
                <Copy size={13} />
              </button>

              {!is3D && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    data-testid="btn-z-up"
                    disabled={!selectedEntity}
                    onClick={() => selectedEntity && patchSelectedEntity({ zIndex: selectedEntity.zIndex + 1 })}
                    title={isTh ? 'เลื่อนขึ้นด้านหน้า' : 'Bring Forward'}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    data-testid="btn-z-down"
                    disabled={!selectedEntity}
                    onClick={() => selectedEntity && patchSelectedEntity({ zIndex: selectedEntity.zIndex - 1 })}
                    title={isTh ? 'เลื่อนลงด้านหลัง' : 'Send Backward'}
                  >
                    <ArrowDown size={13} />
                  </button>
                </>
              )}

              <button
                type="button"
                className={`btn btn-sm ${activeScene.showGrid ? 'btn-primary' : ''}`}
                data-testid="btn-toggle-grid"
                onClick={() => commitSceneUpdate((s) => ({ ...s, showGrid: !s.showGrid }), false)}
                title={isTh ? 'แสดง/ซ่อน Grid' : 'Toggle Grid'}
              >
                <Grid3X3 size={13} />
              </button>
              <button
                type="button"
                className={`btn btn-sm ${activeScene.snapToGrid ? 'btn-primary' : ''}`}
                data-testid="btn-toggle-snap"
                onClick={() => commitSceneUpdate((s) => ({ ...s, snapToGrid: !s.snapToGrid }), false)}
                title={isTh ? 'Snap กับเส้น Grid' : 'Snap to Grid'}
              >
                <Magnet size={13} />
              </button>

              {!is3D && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setZoom((z) => Number(Math.max(0.25, z - 0.15).toFixed(2)))}
                    title={isTh ? 'ซูมออก' : 'Zoom Out'}
                  >
                    <ZoomOut size={13} />
                  </button>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>{Math.round(zoom * 100)}%</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setZoom((z) => Number(Math.min(2.5, z + 0.15).toFixed(2)))}
                    title={isTh ? 'ซูมเข้า' : 'Zoom In'}
                  >
                    <ZoomIn size={13} />
                  </button>
                </>
              )}
            </>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {!isPlaying && (
            <>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowLeftPanel((v) => !v)}
                title={isTh ? 'พับ/ขยายแผงซ้าย' : 'Toggle Left Panel'}
              >
                {showLeftPanel ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowRightPanel((v) => !v)}
                title={isTh ? 'พับ/ขยายแผงขวา' : 'Toggle Right Panel'}
              >
                {showRightPanel ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
              </button>
            </>
          )}

          {(activeScene.dimension === '2D' || activeScene.dimension === '2.5D' || activeScene.dimension === '3D') && (
            <button
              type="button"
              className={`btn btn-sm ${isPlaying ? 'btn-danger' : 'btn-primary'}`}
              data-testid={isPlaying ? 'btn-editor-stop' : 'btn-editor-play'}
              onClick={() => setIsPlaying((p) => !p)}
              title={isTh ? 'ทดลองเล่นเกมทันที' : 'Play / Stop Game'}
            >
              {isPlaying ? <Square size={14} /> : <Play size={14} />}
              {isPlaying ? (isTh ? 'หยุด (Stop)' : 'Stop') : isTh ? 'ทดลองเล่น (Play)' : 'Play'}
            </button>
          )}

          <EditorAiDrawer selectedEntityId={selectedEntityId} />

          <button
            type="button"
            className="btn btn-primary btn-sm"
            data-testid="btn-save-project"
            disabled={isSaving}
            onClick={() => void saveActiveProject()}
            title={isTh ? 'บันทึกโปรเจกต์ (Ctrl+S)' : 'Save Project'}
          >
            <Save size={14} />
            {isSaving ? (isTh ? 'กำลังบันทึก...' : 'Saving...') : isTh ? 'บันทึก (Ctrl+S)' : 'Save'}
          </button>
        </div>
      </div>

      {/* Main Editor Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: gridCols,
          gap: '8px',
          height: 'calc(100vh - 134px)',
          minHeight: '440px',
        }}
      >
        {/* Left Panel: Hierarchy + Groups + Quick Asset Drag Tray */}
        {showLeftPanel && !isPlaying && (
          <div className="editor-panel">
            <div className="editor-panel-header">
              <span>{isTh ? 'ลำดับวัตถุ & คลังลากวาง' : 'Hierarchy & Assets'}</span>
              <span className="badge">{activeScene.entities.length}</span>
            </div>
            <div className="editor-panel-body" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', paddingBottom: '8px', borderBottom: '1px solid var(--border-subtle)' }}>
                <input
                  className="input"
                  data-testid="input-new-entity-name"
                  placeholder={isTh ? 'ชื่อวัตถุใหม่...' : 'New object name...'}
                  value={newEntityName}
                  onChange={(e) => setNewEntityName(e.target.value)}
                />
                <div style={{ display: 'flex', gap: '4px' }}>
                  <select
                    className="select"
                    value={newEntityKind}
                    onChange={(e) => setNewEntityKind(e.target.value as EntityKind)}
                  >
                    <option value={is3D ? 'mesh_3d' : 'sprite'}>{is3D ? '3D Object' : 'Sprite'}</option>
                    <option value="player">Player</option>
                    <option value="npc">NPC</option>
                    <option value="enemy">Enemy</option>
                    <option value="item">Item / Collectible</option>
                    <option value="light_3d">Light</option>
                    <option value="trigger_zone">Trigger Zone</option>
                    {!is3D && <option value="text">Text</option>}
                  </select>
                  <button type="button" className="btn btn-primary btn-sm" data-testid="btn-add-entity" onClick={addBlankEntity}>
                    <Plus size={14} />
                  </button>
                </div>
              </div>

              {/* Groups */}
              <div style={{ display: 'flex', gap: '4px' }}>
                <input
                  className="input"
                  data-testid="input-new-group-name"
                  placeholder={isTh ? 'สร้างกลุ่มใหม่...' : 'New group...'}
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                />
                <button type="button" className="btn btn-sm" data-testid="btn-add-group" onClick={createGroup}>
                  <FolderPlus size={14} />
                </button>
              </div>
              {activeScene.groups.map((grp) => (
                <div
                  key={grp.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '4px 6px',
                    background: 'var(--bg-elevated)',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                >
                  <span>{grp.name}</span>
                  <div style={{ display: 'flex', gap: '4px' }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        commitSceneUpdate((s) => ({
                          ...s,
                          groups: s.groups.map((g) => (g.id === grp.id ? { ...g, visible: !g.visible } : g)),
                        }))
                      }
                    >
                      {grp.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        commitSceneUpdate((s) => ({
                          ...s,
                          groups: s.groups.map((g) => (g.id === grp.id ? { ...g, locked: !g.locked } : g)),
                        }))
                      }
                    >
                      {grp.locked ? <Lock size={12} /> : <Unlock size={12} />}
                    </button>
                  </div>
                </div>
              ))}

              {/* Entities List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {activeScene.entities.map((ent) => {
                  const selected = ent.id === selectedEntityId;
                  return (
                    <button
                      key={ent.id}
                      type="button"
                      data-testid={`entity-item-${ent.name}`}
                      onClick={() => setSelectedEntityId(ent.id)}
                      className="btn btn-sm"
                      style={{
                        justifyContent: 'space-between',
                        width: '100%',
                        borderColor: selected ? 'var(--purple-primary)' : 'var(--border-subtle)',
                        background: selected ? 'rgba(168, 85, 247, 0.18)' : 'var(--bg-base)',
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {ent.parentId ? '↳ ' : ''}
                        {ent.locked ? '🔒 ' : ''}
                        {!ent.visible ? '🚫 ' : ''}
                        {ent.name}
                      </span>
                      <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{ent.kind}</span>
                    </button>
                  );
                })}
              </div>

              {/* Quick Drag-and-Drop Asset Tray */}
              <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '8px', marginTop: '4px' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                  {isTh ? 'ลากวางลงฉาก (Drag & Drop)' : 'Drag & Drop Assets'}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                  {allAssets.slice(0, 12).map((ast) => (
                    <div
                      key={ast.id}
                      draggable
                      data-testid={`quick-asset-${ast.id}`}
                      onDragStart={(e) => e.dataTransfer.setData('application/x-pop-asset', JSON.stringify(ast))}
                      onClick={() =>
                        placeAssetAt(
                          ast,
                          is3D ? 0 : Math.round(activeScene.worldWidth / 2),
                          is3D ? 0 : Math.round(activeScene.worldHeight / 2),
                          0
                        )
                      }
                      title={`${ast.name} (${isTh ? 'ลากลงฉากหรือคลิก' : 'Drag to scene or click'})`}
                      style={{
                        background: 'var(--bg-base)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: '6px',
                        padding: '4px',
                        cursor: 'grab',
                        textAlign: 'center',
                        fontSize: '10px',
                      }}
                    >
                      {ast.category === 'model' ? (
                        <div style={{ height: '36px', display: 'grid', placeItems: 'center', color: 'var(--blue-neon)' }}>
                          {ast.name.slice(0, 10)}
                        </div>
                      ) : (
                        <img
                          src={ast.relativePath}
                          alt={ast.name}
                          style={{ width: '36px', height: '36px', objectFit: 'contain' }}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Center Viewport: 2D/3D Visual Editor OR Live Lazy Runtime */}
        <div className="editor-panel">
          {isPlaying ? (
            <Suspense fallback={<div style={{ padding: '24px' }}>กำลังโหลด Game Runtime...</div>}>
              {is3D ? (
                <Three3DPlayViewport scene={activeScene} locale={settings.locale} onStop={() => setIsPlaying(false)} />
              ) : (
                <PhaserPlayViewport scene={activeScene} locale={settings.locale} onStop={() => setIsPlaying(false)} />
              )}
            </Suspense>
          ) : is3D ? (
            <Suspense fallback={<div style={{ padding: '24px' }}>กำลังโหลด 3D Viewport (Three.js)...</div>}>
              <SceneCanvas3D
                scene={activeScene}
                selectedEntityId={selectedEntityId}
                tool={tool3D}
                qualityPreset={settings.qualityPreset}
                onSelectEntity={setSelectedEntityId}
                onBeginDragMutation={() => history.recordSnapshot(activeScene)}
                onMutateEntity={(id, patch) => {
                  updateActiveProject((prev) => ({
                    ...prev,
                    scenes: prev.scenes.map((s) =>
                      s.id === activeScene.id
                        ? { ...s, entities: s.entities.map((e) => (e.id === id ? { ...e, ...patch } : e)) }
                        : s
                    ),
                  }));
                }}
                onDropAsset={(asset, wx, wy, wz) => placeAssetAt(asset, wx, wy, wz)}
              />
            </Suspense>
          ) : (
            <SceneCanvas2D
              scene={activeScene}
              selectedEntityId={selectedEntityId}
              tool={tool}
              zoom={zoom}
              pan={pan}
              onPanChange={setPan}
              onZoomChange={setZoom}
              onSelectEntity={setSelectedEntityId}
              onBeginDragMutation={() => history.recordSnapshot(activeScene)}
              onMutateEntity={(id, patch) => {
                updateActiveProject((prev) => ({
                  ...prev,
                  scenes: prev.scenes.map((s) =>
                    s.id === activeScene.id
                      ? { ...s, entities: s.entities.map((e) => (e.id === id ? { ...e, ...patch } : e)) }
                      : s
                  ),
                }));
              }}
              onDropAsset={(asset, wx, wy) => placeAssetAt(asset, wx, wy, 0)}
            />
          )}
        </div>

        {/* Right Panel: Inspector & Components + 3D Environment */}
        {showRightPanel && !isPlaying && (
          <div className="editor-panel">
            <div className="editor-panel-header">
              <span>{isTh ? 'คุณสมบัติ & Component' : 'Inspector & Components'}</span>
              {selectedEntity && (
                <button type="button" className="btn btn-danger btn-sm" onClick={deleteSelected}>
                  <Trash2 size={13} />
                </button>
              )}
            </div>
            <div className="editor-panel-body">
              <EntityInspectorPanel
                entity={selectedEntity}
                allEntities={activeScene.entities}
                groups={activeScene.groups}
                dimension={activeScene.dimension}
                isTh={isTh}
                isEasy={isEasy}
                onPatch={(patch) => patchSelectedEntity(patch, true)}
                onDelete={deleteSelected}
                onCycleRejected={(msg) => showToast('error', msg)}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
