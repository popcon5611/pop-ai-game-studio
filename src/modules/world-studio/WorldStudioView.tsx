import React, { useMemo, useState } from 'react';
import {
  CloudRain,
  Compass,
  Copy,
  Layers,
  Mountain,
  Paintbrush,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Sun,
  Trash2,
  AlertTriangle,
  Play,
} from 'lucide-react';
import { useStudio } from '../../core/state/StudioContext.js';
import {
  findDanglingSceneReferences,
  makeStableId,
  SceneDefinition,
  SceneEntity,
  Terrain3D,
  Tilemap2D,
  TilePaletteType,
  WorldAtmosphere,
} from '../../shared/schema/projectSchema.js';
import {
  applyAtmosphereToEnvironment3D,
  BIOME_CONFIG,
  generateWorldIntoScene,
  mulberry32,
  previewWorldGeneration,
  sampleTerrainHeightAt,
  WorldBiome,
  WorldSizePreset,
} from './worldGenerator.js';
import { ImageToWorldPanel } from './ImageToWorldPanel.js';
import { Smart2DImageToGamePanel } from './Smart2DImageToGamePanel.js';
import { World3DReconstructPanel } from './World3DReconstructPanel.js';

const TILE_COLORS: Record<TilePaletteType, string> = {
  empty: '#0F172A',
  grass: '#15803D',
  dirt: '#78350F',
  stone: '#475569',
  water: '#0284C7',
  path: '#B45309',
  bridge: '#92400E',
};

const TILE_LABELS_TH: Record<TilePaletteType, string> = {
  empty: 'ว่าง (ลบ)',
  grass: 'หญ้า',
  dirt: 'ดิน',
  stone: 'หิน (ชน)',
  water: 'น้ำ (ชน)',
  path: 'ทางเดิน',
  bridge: 'สะพาน',
};

type TerrainBrushMode = 'raise' | 'lower' | 'smooth' | 'flatten';

export function WorldStudioView() {
  const {
    activeProject,
    updateActiveProject,
    saveActiveProject,
    setScreen,
    settings,
    showToast,
  } = useStudio();

  const isEasy = settings.editorMode === 'easy';
  const [activeTab, setActiveTab] = useState<
    'generator' | 'scenes' | 'painter' | 'image-to-world' | 'smart-2d' | 'world3d-cp01'
  >(isEasy ? 'generator' : 'painter');

  // Easy Generator State
  const [biome, setBiome] = useState<WorldBiome>('forest');
  const [sizePreset, setSizePreset] = useState<WorldSizePreset>('medium');
  const [seed, setSeed] = useState<number>(4042);
  const [keepExisting, setKeepExisting] = useState<boolean>(false);
  const [atmosphere, setAtmosphere] = useState<WorldAtmosphere>({
    timeOfDay: 'day',
    weather: 'clear',
    weatherIntensity: 0.45,
  });

  // 2D Tilemap Brush State
  const [tileBrush, setTileBrush] = useState<TilePaletteType>('grass');
  const [tileTool, setTileTool] = useState<'paint' | 'erase' | 'fill'>('paint');
  const [isPainting, setIsPainting] = useState(false);

  // 3D Terrain Brush State
  const [terrainBrush, setTerrainBrush] = useState<TerrainBrushMode>('raise');
  const [brushRadius, setBrushRadius] = useState<number>(2);
  const [newSceneName, setNewSceneName] = useState<string>('Level_02');
  const [portalTargetSceneId, setPortalTargetSceneId] = useState<string>('');

  const activeScene: SceneDefinition | null = useMemo(() => {
    if (!activeProject) return null;
    return (
      activeProject.scenes.find((s) => s.id === activeProject.activeSceneId) ??
      activeProject.scenes[0] ??
      null
    );
  }, [activeProject]);

  const danglingRefs = useMemo(() => {
    if (!activeProject) return [];
    return findDanglingSceneReferences(activeProject);
  }, [activeProject]);

  const preview = useMemo(
    () => previewWorldGeneration({ biome, size: sizePreset, seed, atmosphere, keepExisting }),
    [biome, sizePreset, seed, atmosphere, keepExisting]
  );

  if (!activeProject || !activeScene) {
    return (
      <div className="card" style={{ maxWidth: 680, margin: '40px auto', textAlign: 'center' }}>
        <h2>World &amp; Level Studio</h2>
        <p style={{ color: '#94A3B8', marginTop: 8 }}>
          กรุณาเปิดโปรเจกต์หรือสร้างโปรเจกต์ใหม่ก่อนเริ่มสร้างโลกและฉากหลายด่าน
        </p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 18 }}>
          <button className="btn btn-primary" onClick={() => setScreen('new-game')}>
            สร้างเกมใหม่
          </button>
          <button className="btn" onClick={() => setScreen('projects')}>
            เปิดคลังโปรเจกต์
          </button>
        </div>
      </div>
    );
  }

  const updateActiveScene = (updater: (scene: SceneDefinition) => SceneDefinition) => {
    updateActiveProject((proj) => ({
      ...proj,
      scenes: proj.scenes.map((s) => (s.id === activeScene.id ? updater(s) : s)),
    }));
  };

  const handleGenerateWorld = () => {
    updateActiveScene((scene) =>
      generateWorldIntoScene(scene, {
        biome,
        size: sizePreset,
        seed,
        atmosphere,
        keepExisting,
      })
    );
    showToast('success', `สร้างโลก "${BIOME_CONFIG[biome].labelTh}" (Seed ${seed}) สำเร็จ`);
  };

  const handleApplyAtmosphere = () => {
    updateActiveScene((scene) => ({
      ...scene,
      worldAtmosphere: atmosphere,
      environment3d:
        scene.dimension === '3D'
          ? applyAtmosphereToEnvironment3D(scene.environment3d, atmosphere)
          : scene.environment3d,
    }));
    showToast('success', `อัปเดตบรรยากาศ (${atmosphere.timeOfDay} / ${atmosphere.weather}) แล้ว`);
  };

  const handleAddScene = () => {
    const cleanName = (newSceneName.trim() || `Scene_${activeProject.scenes.length + 1}`).slice(0, 120);
    const newId = makeStableId('scn');
    const created: SceneDefinition = {
      id: newId,
      name: cleanName,
      dimension: activeProject.dimension,
      ambientColor: activeProject.dimension === '3D' ? '#1E293B' : '#121629',
      backgroundColor: '#0F172A',
      worldWidth: activeProject.dimension === '3D' ? 200 : 1152,
      worldHeight: activeProject.dimension === '3D' ? 200 : 768,
      gridSize: activeProject.dimension === '3D' ? 2 : 48,
      snapToGrid: true,
      showGrid: true,
      gravity: activeProject.dimension === '3D' ? -9.81 : 0,
      environment3d:
        activeProject.dimension === '3D'
          ? applyAtmosphereToEnvironment3D(undefined, atmosphere)
          : undefined,
      worldAtmosphere: atmosphere,
      groups: [],
      entities: [
        {
          id: makeStableId('ent'),
          name: 'Player_Spawn',
          kind: 'spawn_point',
          tag: 'Spawn',
          visible: true,
          locked: false,
          color: '#22D3EE',
          position: activeProject.dimension === '3D' ? { x: 0, y: 1.2, z: 4 } : { x: 180, y: 360, z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
          width: 40,
          height: 40,
          zIndex: 25,
          groupId: null,
          parentId: null,
          components: {},
        },
      ],
    };
    updateActiveProject((proj) => ({
      ...proj,
      activeSceneId: newId,
      scenes: [...proj.scenes, created],
    }));
    setNewSceneName(`Scene_${activeProject.scenes.length + 2}`);
    showToast('success', `เพิ่มฉาก "${cleanName}" เรียบร้อย`);
  };

  const handleDuplicateScene = (sceneToCopy: SceneDefinition) => {
    const copyId = makeStableId('scn');
    const clonedRaw = structuredClone(sceneToCopy);
    const groupIdMap = new Map<string, string>();
    const remappedGroups = clonedRaw.groups.map((g) => {
      const nextId = makeStableId('grp');
      groupIdMap.set(g.id, nextId);
      return { ...g, id: nextId };
    });
    const entityIdMap = new Map<string, string>();
    for (const ent of clonedRaw.entities) {
      entityIdMap.set(ent.id, makeStableId('ent'));
    }
    const remappedEntities = clonedRaw.entities.map((ent) => ({
      ...ent,
      id: entityIdMap.get(ent.id) ?? makeStableId('ent'),
      groupId: ent.groupId ? groupIdMap.get(ent.groupId) ?? null : null,
      parentId: ent.parentId ? entityIdMap.get(ent.parentId) ?? null : null,
    }));
    const cloned: SceneDefinition = {
      ...clonedRaw,
      id: copyId,
      name: `${sceneToCopy.name}_Copy`.slice(0, 120),
      groups: remappedGroups,
      entities: remappedEntities,
    };
    updateActiveProject((proj) => ({
      ...proj,
      activeSceneId: copyId,
      scenes: [...proj.scenes, cloned],
    }));
    showToast('success', `ทำสำเนาฉาก "${sceneToCopy.name}" แล้ว`);
  };

  const handleDeleteScene = (sceneId: string) => {
    if (activeProject.scenes.length <= 1) {
      showToast('error', 'ต้องมีอย่างน้อย 1 ฉากในโปรเจกต์');
      return;
    }
    updateActiveProject((proj) => {
      const remaining = proj.scenes.filter((s) => s.id !== sceneId);
      const fallbackId = remaining[0].id;
      return {
        ...proj,
        activeSceneId: proj.activeSceneId === sceneId ? fallbackId : proj.activeSceneId,
        startSceneId: proj.startSceneId === sceneId ? fallbackId : proj.startSceneId,
        scenes: remaining,
      };
    });
    showToast('info', 'ลบฉากออกแล้ว');
  };

  const handleAddScenePortal = () => {
    const targetId =
      portalTargetSceneId ||
      activeProject.scenes.find((s) => s.id !== activeScene.id)?.id ||
      activeScene.id;
    const targetScene = activeProject.scenes.find((s) => s.id === targetId);
    if (!targetScene) return;

    const portalEntity: SceneEntity =
      activeScene.dimension === '3D'
        ? {
            id: makeStableId('ent'),
            name: `Portal_to_${targetScene.name}`,
            kind: 'trigger_zone',
            tag: 'Portal',
            visible: true,
            locked: false,
            color: '#A855F7',
            position: { x: 0, y: 1.1, z: -8 },
            rotation: { x: 0, y: 0, z: 0 },
            scale: { x: 1.5, y: 2.2, z: 1.5 },
            width: 1,
            height: 1,
            zIndex: 25,
            groupId: null,
            parentId: null,
            components: {
              meshRenderer: { assetId: 'ast3d_victory_portal', modelUrl: '/builtin-models/victory_portal_arch.glb', castShadow: true, receiveShadow: false },
              material3d: {
                color: '#A855F7',
                metalness: 0.4,
                roughness: 0.25,
                emissive: '#9333EA',
                emissiveIntensity: 0.65,
                opacity: 0.9,
              },
              collider3d: { shape: 'box', isTrigger: true, size: { x: 2.2, y: 2.6, z: 2.2 }, radius: 1, height: 1 },
              sceneTransition: {
                targetSceneId: targetScene.id,
                targetSpawnName: 'Player_Spawn',
                triggerLabelTh: `วาร์ปไป ${targetScene.name}`,
              },
            },
          }
        : {
            id: makeStableId('ent'),
            name: `Portal_to_${targetScene.name}`,
            kind: 'trigger_zone',
            tag: 'Portal',
            visible: true,
            locked: false,
            color: '#A855F7',
            position: { x: 520, y: 360, z: 0 },
            rotation: { x: 0, y: 0, z: 0 },
            scale: { x: 1, y: 1, z: 1 },
            width: 52,
            height: 52,
            zIndex: 24,
            groupId: null,
            parentId: null,
            components: {
              spriteRenderer: { textureUrl: '/builtin-assets/fantasy_portal.png', tint: '#A855F7', flipX: false, flipY: false, isSpriteSheet: false, frameRate: 8, tileRepeat: false, opacity: 1 },
              collider: { shape: 'box', isTrigger: true, width: 46, height: 46 },
              sceneTransition: {
                targetSceneId: targetScene.id,
                targetSpawnName: 'Player_Spawn',
                triggerLabelTh: `เข้าประตูสู่ ${targetScene.name}`,
              },
            },
          };

    updateActiveScene((scene) => ({
      ...scene,
      entities: [...scene.entities, portalEntity],
    }));
    showToast('success', `สร้างประตูวาร์ปไปยัง "${targetScene.name}" แล้ว`);
  };

  // --- 2D Tilemap Operations ---
  const ensureTilemap = (scene: SceneDefinition): Tilemap2D => {
    if (scene.tilemap2d && scene.tilemap2d.tiles.length > 0) return scene.tilemap2d;
    const cols = 20;
    const rows = 14;
    return {
      cols,
      rows,
      tileSize: 48,
      tiles: Array.from({ length: cols * rows }, () => 'grass' as TilePaletteType),
    };
  };

  const handleTileCellClick = (index: number) => {
    updateActiveScene((scene) => {
      const tm = ensureTilemap(scene);
      const nextTiles = [...tm.tiles];
      const targetVal: TilePaletteType = tileTool === 'erase' ? 'empty' : tileBrush;

      if (tileTool === 'fill') {
        const originVal = nextTiles[index];
        if (originVal === targetVal) return scene;
        const queue = [index];
        const visited = new Set<number>([index]);
        while (queue.length > 0) {
          const cur = queue.shift()!;
          nextTiles[cur] = targetVal;
          const r = Math.floor(cur / tm.cols);
          const c = cur % tm.cols;
          const neighbors = [
            r > 0 ? (r - 1) * tm.cols + c : -1,
            r < tm.rows - 1 ? (r + 1) * tm.cols + c : -1,
            c > 0 ? r * tm.cols + (c - 1) : -1,
            c < tm.cols - 1 ? r * tm.cols + (c + 1) : -1,
          ];
          for (const n of neighbors) {
            if (n >= 0 && !visited.has(n) && nextTiles[n] === originVal) {
              visited.add(n);
              queue.push(n);
            }
          }
        }
      } else {
        nextTiles[index] = targetVal;
      }

      return {
        ...scene,
        tilemap2d: { ...tm, tiles: nextTiles },
      };
    });
  };

  // --- 3D Terrain Operations ---
  const ensureTerrain3D = (scene: SceneDefinition): Terrain3D => {
    if (scene.terrain3d && scene.terrain3d.heights.length > 0) return scene.terrain3d;
    const segments = 20;
    const side = segments + 1;
    return {
      size: 64,
      segments,
      heights: Array.from({ length: side * side }, () => 0),
      baseColor: '#2E5945',
      peakColor: '#64748B',
    };
  };

  const handleTerrainSculptCell = (row: number, col: number) => {
    updateActiveScene((scene) => {
      const t = ensureTerrain3D(scene);
      const side = t.segments + 1;
      const nextHeights = [...t.heights];
      for (let r = 0; r < side; r++) {
        for (let c = 0; c < side; c++) {
          const dist = Math.hypot(r - row, c - col);
          if (dist > brushRadius) continue;
          const falloff = 1 - dist / (brushRadius + 0.5);
          const idx = r * side + c;
          const prevH = nextHeights[idx] ?? 0;
          if (terrainBrush === 'raise') {
            nextHeights[idx] = Number(Math.min(12, prevH + 0.65 * falloff).toFixed(2));
          } else if (terrainBrush === 'lower') {
            nextHeights[idx] = Number(Math.max(-4, prevH - 0.65 * falloff).toFixed(2));
          } else if (terrainBrush === 'flatten') {
            nextHeights[idx] = 0;
          } else if (terrainBrush === 'smooth') {
            const center = nextHeights[row * side + col] ?? 0;
            nextHeights[idx] = Number((prevH * 0.6 + center * 0.4).toFixed(2));
          }
        }
      }
      return { ...scene, terrain3d: { ...t, heights: nextHeights } };
    });
  };

  const handleScatterProps = () => {
    updateActiveScene((scene) => {
      const rng = mulberry32(seed + scene.entities.length);
      const t = ensureTerrain3D(scene);
      const models = [
        '/builtin-models/pine_tree_3d.glb',
        '/builtin-models/oak_tree_3d.glb',
        '/builtin-models/mossy_boulder_3d.glb',
      ];
      const extra: SceneEntity[] = [];
      for (let i = 0; i < 6; i++) {
        const x = Number(((rng() - 0.5) * t.size * 0.7).toFixed(2));
        const z = Number(((rng() - 0.5) * t.size * 0.7).toFixed(2));
        const y = sampleTerrainHeightAt(t, x, z);
        const modelUrl = models[i % models.length];
        const baseName = modelUrl.split('/').pop()?.replace('.glb', '') ?? 'prop';
        extra.push({
          id: makeStableId('ent'),
          name: `Scatter_${baseName}_${scene.entities.length + i + 1}`,
          kind: 'prop',
          tag: 'GeneratedWorld',
          visible: true,
          locked: false,
          color: '#22C55E',
          position: { x, y, z },
          rotation: { x: 0, y: Math.round(rng() * 360), z: 0 },
          scale: { x: 1, y: 1, z: 1 },
          width: 1,
          height: 1,
          zIndex: 10,
          groupId: null,
          parentId: null,
          components: {
            meshRenderer: { modelUrl, castShadow: true, receiveShadow: true },
            material3d: { color: '#FFFFFF', metalness: 0.1, roughness: 0.8, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
          },
        });
      }
      return { ...scene, entities: [...scene.entities, ...extra] };
    });
    showToast('success', 'กระจายพร็อพ 3D บนภูมิประเทศเพิ่ม 6 ชิ้น');
  };

  const activeTilemap = activeScene.dimension === '2D' ? ensureTilemap(activeScene) : null;
  const activeTerrain = activeScene.dimension === '3D' ? ensureTerrain3D(activeScene) : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header Bar */}
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Compass size={20} color="#22D3EE" />
            World &amp; Level Studio ({activeProject.name} — {activeScene.dimension})
          </h2>
          <div style={{ fontSize: 13, color: '#94A3B8', marginTop: 4 }}>
            ฉากปัจจุบัน: <strong style={{ color: '#F8FAFC' }}>{activeScene.name}</strong> • มีทั้งหมด {activeProject.scenes.length} ฉาก •{' '}
            {isEasy ? 'Easy Mode (สร้างโลกอัตโนมัติง่ายๆ)' : 'Advanced Mode (วาด Tilemap / ปั้นภูมิประเทศ / จัดการหลายฉาก)'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'generator' ? 'btn-primary' : ''}`}
            data-testid="tab-world-generator"
            onClick={() => setActiveTab('generator')}
          >
            <Sparkles size={14} /> สร้างโลกอัตโนมัติ
          </button>
          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'painter' ? 'btn-primary' : ''}`}
            data-testid="tab-world-painter"
            onClick={() => setActiveTab('painter')}
          >
            {activeScene.dimension === '2D' ? <Paintbrush size={14} /> : <Mountain size={14} />}
            {activeScene.dimension === '2D' ? ' วาด Tilemap 2D' : ' ปั้นภูมิประเทศ 3D'}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'smart-2d' ? 'btn-primary' : ''}`}
            data-testid="tab-world-smart-2d"
            onClick={() => setActiveTab('smart-2d')}
          >
            <Sparkles size={14} /> Smart 2D (ภาพ→เกม)
          </button>
          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'world3d-cp01' ? 'btn-primary' : ''}`}
            data-testid="tab-world-3d-cp01"
            onClick={() => setActiveTab('world3d-cp01')}
          >
            <Mountain size={14} /> 3D Reconstruction (CP01)
          </button>
          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'image-to-world' ? 'btn-primary' : ''}`}
            data-testid="tab-world-image-to-world"
            onClick={() => setActiveTab('image-to-world')}
          >
            <Sparkles size={14} /> ภาพเป็นโลก (Image to World)
          </button>
          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'scenes' ? 'btn-primary' : ''}`}
            data-testid="tab-world-scenes"
            onClick={() => setActiveTab('scenes')}
          >
            <Layers size={14} /> จัดการหลายฉาก ({activeProject.scenes.length})
          </button>
          <button
            type="button"
            className="btn btn-sm"
            data-testid="btn-world-save"
            onClick={() => void saveActiveProject()}
          >
            <Save size={14} /> บันทึก
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            data-testid="btn-open-world-in-editor"
            onClick={async () => {
              await saveActiveProject();
              setScreen('game-editor');
            }}
          >
            <Play size={14} /> เปิดใน Game Editor
          </button>
        </div>
      </div>

      {/* Dangling Scene Reference Alert */}
      {danglingRefs.length > 0 && (
        <div className="card" style={{ borderColor: '#F59E0B', background: 'rgba(245,158,11,0.1)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#FBBF24', fontWeight: 600 }}>
            <AlertTriangle size={16} /> ตรวจพบการอ้างอิงฉากที่ขาดหาย ({danglingRefs.length} จุด)
          </div>
          <ul style={{ margin: '8px 0 0 18px', color: '#FDE68A', fontSize: 13 }}>
            {danglingRefs.map((issue, idx) => (
              <li key={idx}>{issue.reasonTh}</li>
            ))}
          </ul>
        </div>
      )}

      {/* TAB 1: EASY WORLD GENERATOR */}
      {activeTab === 'generator' && (
        <div data-testid="world-easy-mode" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
          <div className="card">
            <h3 style={{ marginTop: 0 }}>1. เลือกธีมโลก (Biome)</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {(Object.keys(BIOME_CONFIG) as WorldBiome[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  data-testid={`biome-${key}`}
                  className={`btn ${biome === key ? 'btn-primary' : ''}`}
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => setBiome(key)}
                >
                  <span
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: 99,
                      background: BIOME_CONFIG[key].baseColor,
                      display: 'inline-block',
                    }}
                  />
                  {BIOME_CONFIG[key].labelTh}
                </button>
              ))}
            </div>

            <h3 style={{ marginTop: 18 }}>2. ขนาดโลก &amp; Seed</h3>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
              {(['small', 'medium', 'large'] as WorldSizePreset[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  className={`btn btn-sm ${sizePreset === sz ? 'btn-primary' : ''}`}
                  onClick={() => setSizePreset(sz)}
                >
                  {sz === 'small' ? 'เล็ก' : sz === 'medium' ? 'กลาง (แนะนำ)' : 'ใหญ่'}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <label style={{ fontSize: 13, color: '#CBD5E1' }}>Seed:</label>
              <input
                type="number"
                step={1}
                className="input"
                value={seed}
                onChange={(e) => setSeed(Math.trunc(Number(e.target.value) || 1))}
                style={{ width: 120 }}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setSeed(Math.floor(1000 + Math.random() * 9000))}
              >
                <RefreshCw size={14} /> สุ่มใหม่
              </button>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, fontSize: 13, color: '#CBD5E1' }}>
              <input
                type="checkbox"
                checked={keepExisting}
                onChange={(e) => setKeepExisting(e.target.checked)}
              />
              เก็บวัตถุที่ฉันวางไว้เอง (อัปเดตเฉพาะภูมิประเทศ/ของที่ระบบสร้าง)
            </label>
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sun size={16} color="#FBBF24" /> 3. เวลาและสภาพอากาศ (Day/Night &amp; Weather)
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginBottom: 12 }}>
              {(
                [
                  ['dawn', 'รุ่งเช้า'],
                  ['day', 'กลางวัน'],
                  ['sunset', 'ยามเย็น'],
                  ['night', 'กลางคืน'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`btn btn-sm ${atmosphere.timeOfDay === val ? 'btn-primary' : ''}`}
                  onClick={() => setAtmosphere((prev) => ({ ...prev, timeOfDay: val }))}
                >
                  {label}
                </button>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginBottom: 12 }}>
              {(
                [
                  ['clear', 'แจ่มใส'],
                  ['rain', 'ฝนตก'],
                  ['snow', 'หิมะ'],
                  ['mist', 'หมอก'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`btn btn-sm ${atmosphere.weather === val ? 'btn-primary' : ''}`}
                  onClick={() => setAtmosphere((prev) => ({ ...prev, weather: val }))}
                >
                  <CloudRain size={12} /> {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn btn-sm"
              data-testid="btn-apply-atmosphere"
              onClick={handleApplyAtmosphere}
            >
              ใช้บรรยากาศนี้ทันที
            </button>

            <div style={{ marginTop: 20, padding: 12, borderRadius: 10, background: 'rgba(15,23,42,0.7)', border: '1px solid #2A335A' }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: '#22D3EE' }}>สรุปก่อนสร้าง (Preview)</div>
              <div style={{ fontSize: 13, color: '#CBD5E1', marginTop: 6 }}>{preview.summaryTh}</div>
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
              <button
                type="button"
                className="btn btn-primary"
                data-testid="btn-generate-world"
                onClick={handleGenerateWorld}
              >
                <Sparkles size={16} /> สร้างโลกอัตโนมัติลงในฉากนี้
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: 2D TILEMAP PAINTER OR 3D TERRAIN SCULPTOR */}
      {activeTab === 'painter' && activeScene.dimension === '2D' && activeTilemap && (
        <div className="card" data-testid="tilemap-2d-editor">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 14 }}>
            <strong style={{ marginRight: 6 }}>แปรง Tile 2D:</strong>
            {(Object.keys(TILE_COLORS) as TilePaletteType[]).map((type) => (
              <button
                key={type}
                type="button"
                className={`btn btn-sm ${tileBrush === type && tileTool !== 'erase' ? 'btn-primary' : ''}`}
                onClick={() => {
                  setTileBrush(type);
                  if (tileTool === 'erase') setTileTool('paint');
                }}
              >
                <span style={{ width: 12, height: 12, borderRadius: 3, background: TILE_COLORS[type], display: 'inline-block', border: '1px solid #94A3B8' }} />
                {TILE_LABELS_TH[type]}
              </button>
            ))}
            <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
              {(['paint', 'fill', 'erase'] as const).map((tool) => (
                <button
                  key={tool}
                  type="button"
                  className={`btn btn-sm ${tileTool === tool ? 'btn-primary' : ''}`}
                  onClick={() => setTileTool(tool)}
                >
                  {tool === 'paint' ? 'วาด' : tool === 'fill' ? 'เทสี (Fill)' : 'ยางลบ'}
                </button>
              ))}
            </span>
          </div>

          <div
            onMouseLeave={() => setIsPainting(false)}
            onMouseUp={() => setIsPainting(false)}
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${activeTilemap.cols}, 22px)`,
              gap: 1,
              background: '#1E293B',
              padding: 8,
              borderRadius: 10,
              overflow: 'auto',
              maxHeight: 420,
              userSelect: 'none',
            }}
          >
            {activeTilemap.tiles.map((tile, idx) => (
              <div
                key={idx}
                onMouseDown={() => {
                  setIsPainting(true);
                  handleTileCellClick(idx);
                }}
                onMouseEnter={() => {
                  if (isPainting && tileTool !== 'fill') handleTileCellClick(idx);
                }}
                title={`Row ${Math.floor(idx / activeTilemap.cols)}, Col ${idx % activeTilemap.cols}: ${TILE_LABELS_TH[tile]}`}
                style={{
                  width: 22,
                  height: 22,
                  background: TILE_COLORS[tile],
                  cursor: 'crosshair',
                  borderRadius: 2,
                }}
              />
            ))}
          </div>
        </div>
      )}

      {activeTab === 'painter' && activeScene.dimension === '3D' && activeTerrain && (
        <div className="card" data-testid="terrain-3d-editor">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 14 }}>
            <strong>เครื่องมือปั้นภูมิประเทศ 3D:</strong>
            {(
              [
                ['raise', 'ยกเนินสูง (Raise)'],
                ['lower', 'ขุดร่องต่ำ (Lower)'],
                ['smooth', 'เกลี่ยเรียบ (Smooth)'],
                ['flatten', 'ปรับราบ (Flatten)'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                data-testid={`terrain-brush-${mode}`}
                className={`btn btn-sm ${terrainBrush === mode ? 'btn-primary' : ''}`}
                onClick={() => setTerrainBrush(mode)}
              >
                {label}
              </button>
            ))}

            <label style={{ fontSize: 13, marginLeft: 10 }}>
              รัศมีแปรง ({brushRadius}):
              <input
                type="range"
                min={1}
                max={5}
                value={brushRadius}
                onChange={(e) => setBrushRadius(Number(e.target.value))}
                style={{ marginLeft: 6 }}
              />
            </label>

            <button
              type="button"
              className="btn btn-sm"
              style={{ marginLeft: 'auto' }}
              data-testid="btn-scatter-props"
              onClick={handleScatterProps}
            >
              <Sparkles size={14} /> กระจายพร็อพ (+6 ชิ้น)
            </button>
          </div>

          <div style={{ fontSize: 12, color: '#94A3B8', marginBottom: 8 }}>
            คลิกหรือลากบนแผนที่ความสูงด้านล่างเพื่อปั้นเนินเขา (สีเขียว = พื้นราบ, สีสว่าง = เนินสูง, สีน้ำเงิน = แอ่งต่ำ)
          </div>

          <div
            onMouseLeave={() => setIsPainting(false)}
            onMouseUp={() => setIsPainting(false)}
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${activeTerrain.segments + 1}, 14px)`,
              gap: 1,
              background: '#0F172A',
              padding: 8,
              borderRadius: 10,
              overflow: 'auto',
              maxHeight: 420,
              userSelect: 'none',
            }}
          >
            {activeTerrain.heights.map((h, idx) => {
              const side = activeTerrain.segments + 1;
              const r = Math.floor(idx / side);
              const c = idx % side;
              const color =
                h > 2.5
                  ? '#E2E8F0'
                  : h > 0.8
                    ? '#4ADE80'
                    : h < -0.5
                      ? '#0284C7'
                      : '#166534';
              return (
                <div
                  key={idx}
                  onMouseDown={() => {
                    setIsPainting(true);
                    handleTerrainSculptCell(r, c);
                  }}
                  onMouseEnter={() => {
                    if (isPainting) handleTerrainSculptCell(r, c);
                  }}
                  title={`Height: ${h.toFixed(2)}m`}
                  style={{
                    width: 14,
                    height: 14,
                    background: color,
                    cursor: 'crosshair',
                    borderRadius: 2,
                  }}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: MULTI-SCENE MANAGER */}
      {activeTab === 'scenes' && (
        <div className="card" data-testid="world-advanced-mode">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 16 }}>
            <input
              type="text"
              maxLength={100}
              className="input"
              value={newSceneName}
              onChange={(e) => setNewSceneName(e.target.value)}
              placeholder="ชื่อฉากใหม่ เช่น Level_02"
              style={{ width: 220 }}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              data-testid="btn-add-scene"
              onClick={handleAddScene}
            >
              <Plus size={14} /> เพิ่มฉากใหม่
            </button>

            <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
              <select
                className="input"
                value={portalTargetSceneId}
                onChange={(e) => setPortalTargetSceneId(e.target.value)}
                style={{ width: 180 }}
              >
                <option value="">เลือกฉากปลายทาง...</option>
                {activeProject.scenes
                  .filter((s) => s.id !== activeScene.id)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                className="btn btn-sm"
                data-testid="btn-add-scene-portal"
                disabled={activeProject.scenes.length < 2}
                onClick={handleAddScenePortal}
              >
                สร้างประตูเชื่อมฉาก
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gap: 10 }}>
            {activeProject.scenes.map((sc) => {
              const isActive = sc.id === activeScene.id;
              const isStart = (activeProject.startSceneId ?? activeProject.scenes[0].id) === sc.id;
              return (
                <div
                  key={sc.id}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 14px',
                    borderRadius: 10,
                    background: isActive ? 'rgba(168,85,247,0.16)' : 'rgba(15,23,42,0.65)',
                    border: `1px solid ${isActive ? '#A855F7' : '#2A335A'}`,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600 }}>
                      {sc.name}{' '}
                      {isStart && (
                        <span style={{ fontSize: 11, color: '#22D3EE', marginLeft: 6 }}>[ฉากเริ่มต้น]</span>
                      )}
                      {isActive && (
                        <span style={{ fontSize: 11, color: '#A855F7', marginLeft: 6 }}>[กำลังแก้ไข]</span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: '#94A3B8' }}>
                      {sc.dimension} • {sc.entities.length} วัตถุ • ID: {sc.id}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        updateActiveProject((proj) => ({ ...proj, activeSceneId: sc.id }))
                      }
                    >
                      เลือกแก้ไข
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        updateActiveProject((proj) => ({ ...proj, startSceneId: sc.id }))
                      }
                    >
                      ตั้งเป็นฉากเริ่ม
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => handleDuplicateScene(sc)}
                      title="ทำสำเนาฉาก"
                    >
                      <Copy size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={activeProject.scenes.length <= 1}
                      onClick={() => handleDeleteScene(sc.id)}
                      title="ลบฉาก"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {activeTab === 'image-to-world' && <ImageToWorldPanel />}
      {activeTab === 'smart-2d' && <Smart2DImageToGamePanel />}
      {activeTab === 'world3d-cp01' && <World3DReconstructPanel />}
    </div>
  );
}
