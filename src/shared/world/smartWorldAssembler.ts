import type {
  GameDimension,
  GameProject,
  SceneDefinition,
  SceneEntity,
  TilePaletteType,
} from '../schema/projectSchema.js';
import { makeStableId } from '../schema/projectSchema.js';
import type { ClassifiedImageRecord, MultiViewGroup } from '../image/universalImageClassifier.js';

export interface GeneratedAssetOverride {
  modelUrl: string;
  assetId?: string;
  provenance:
    | 'GENERATED_FROM_IMAGE'
    | 'RECONSTRUCTED_FROM_MULTIVIEW'
    | 'PROCEDURAL_APPROXIMATION'
    | 'BUILTIN_ASSET'
    | 'PLACEHOLDER'
    | 'MANUAL_IMPORT';
  generator: string;
  durationMs: number;
  cached: boolean;
  triangleCount: number | null;
  vertexCount: number | null;
  isBlenderNormalized: boolean;
  fallbackUsed: boolean;
  fallbackReason: string | null;
}

export interface SmartAssemblyOptions {
  mode: 'auto' | 'guided' | 'advanced';
  dimension?: GameDimension;
  genre?: string;
  cameraMode?: 'top_down' | 'side_scrolling' | 'isometric' | 'third_person' | 'first_person';
  graphicsPreset?: 'auto' | 'low' | 'medium' | 'high' | 'ultra';
  enableInterior?: boolean;
  includeSampleGameplay?: boolean;
  generatedAssets?: Record<string, GeneratedAssetOverride>;
}

export interface SmartAssemblyResult {
  project: GameProject;
  dimension: GameDimension;
  genre: string;
  assumptionsTh: string[];
  warningsTh: string[];
  createdInteriorSceneId: string | null;
  summary: {
    buildingsPlaced: number;
    charactersPlaced: number;
    enemiesPlaced: number;
    itemsPlaced: number;
    vehiclesPlaced: number;
    treesPlaced: number;
    uiWidgetsCreated: number;
  };
}

function chooseDimension(batch: ClassifiedImageRecord[], opt?: GameDimension): GameDimension {
  if (opt) return opt;
  const counts: Record<GameDimension, number> = { '2D': 0, '2.5D': 0, '3D': 0 };
  for (const item of batch) counts[item.recommendedDimension] += 1;
  if (counts['3D'] > counts['2.5D'] && counts['3D'] >= counts['2D']) return '3D';
  if (counts['2.5D'] > counts['2D']) return '2.5D';
  return '2D';
}

function chooseGenre(batch: ClassifiedImageRecord[], dim: GameDimension, opt?: string): string {
  if (opt && opt.trim()) return opt.trim();
  const hasVehicle = batch.some((i) => i.category === 'vehicle');
  const hasBoss = batch.some((i) => i.category === 'boss');
  const hasMonster = batch.some((i) => i.category === 'monster');
  const hasSide = batch.some((i) => i.style === 'side_view');
  if (hasVehicle) return dim === '3D' ? 'Racing / City Explore' : 'Racing';
  if (dim === '2D' && hasSide) return 'Platformer';
  if (hasBoss || hasMonster) return 'Action RPG';
  if (dim === '2.5D') return 'Fantasy Adventure';
  if (dim === '3D') return '3D Exploration';
  return 'RPG';
}

function makeDefaultTilemap(cols: number, rows: number, tileSize: number, theme: 'village' | 'dungeon' | 'city'): {
  cols: number;
  rows: number;
  tileSize: number;
  tiles: TilePaletteType[];
} {
  const tiles: TilePaletteType[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (theme === 'dungeon') {
        const edge = r === 0 || r === rows - 1 || c === 0 || c === cols - 1;
        tiles.push(edge ? 'stone' : (r === Math.floor(rows / 2) ? 'path' : 'dirt'));
      } else if (theme === 'city') {
        const road = r === Math.floor(rows / 2) || c === Math.floor(cols / 2);
        tiles.push(road ? 'path' : 'stone');
      } else {
        const road = Math.abs(r - Math.floor(rows / 2)) <= 0 || (c === Math.floor(cols / 2) && r >= 2 && r <= rows - 3);
        const pond = r >= rows - 4 && r <= rows - 2 && c >= cols - 5 && c <= cols - 3;
        tiles.push(pond ? 'water' : road ? 'path' : 'grass');
      }
    }
  }
  return { cols, rows, tileSize, tiles };
}

function makeHeightmap(segments: number, seed: number, flatCenter = true): number[] {
  const n = segments + 1;
  const heights: number[] = [];
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const nx = x / segments - 0.5;
      const nz = z / segments - 0.5;
      const dist = Math.hypot(nx, nz);
      const ridge =
        Math.sin((x + seed) * 0.45) * Math.cos((z + seed * 0.7) * 0.42) * 1.6 +
        Math.sin(nx * 9 + seed) * 0.4;
      const h = flatCenter && dist < 0.28 ? 0 : Math.max(0, ridge * (dist * 1.45));
      heights.push(Number(h.toFixed(2)));
    }
  }
  return heights;
}

export function sampleTerrainHeight(scene: SceneDefinition, wx: number, wz: number): number {
  const t = scene.terrain3d;
  if (!t || !t.heights.length) return 0;
  const half = t.size / 2;
  const u = Math.max(0, Math.min(1, (wx + half) / t.size));
  const v = Math.max(0, Math.min(1, (wz + half) / t.size));
  const gx = Math.round(u * t.segments);
  const gz = Math.round(v * t.segments);
  return t.heights[gz * (t.segments + 1) + gx] ?? 0;
}

function assetUrlFor(item?: ClassifiedImageRecord, fallback = '/builtin-assets/fantasy_hero_sheet.png'): string {
  if (!item?.relativePath) return fallback;
  return item.relativePath.startsWith('/') ? item.relativePath : `/api/v1/projects/asset/${item.relativePath}`;
}

export function assembleGameFromClassifiedImages(
  baseProject: GameProject,
  classifiedBatch: ClassifiedImageRecord[],
  groups: MultiViewGroup[],
  options: SmartAssemblyOptions
): SmartAssemblyResult {
  const project = structuredClone(baseProject);
  const dimension = chooseDimension(classifiedBatch, options.dimension);
  const genre = chooseGenre(classifiedBatch, dimension, options.genre);
  const assumptionsTh: string[] = [];
  const warningsTh: string[] = [];
  const genMap = options.generatedAssets ?? {};
  const isSingleBuildingShowcase =
    classifiedBatch.length === 1 && classifiedBatch[0].category === 'building';
  const isSingleCharacterShowcase =
    classifiedBatch.length === 1 && classifiedBatch[0].category === 'character';
  const summary = {
    buildingsPlaced: 0,
    charactersPlaced: 0,
    enemiesPlaced: 0,
    itemsPlaced: 0,
    vehiclesPlaced: 0,
    treesPlaced: 0,
    uiWidgetsCreated: 0,
  };

  if (!options.dimension) {
    assumptionsTh.push(`เลือกมิติเกมเป็น ${dimension} อัตโนมัติจากสไตล์และหมวดหมู่ภาพ`);
  }
  if (!options.genre) {
    assumptionsTh.push(`เลือกแนวเกมเป็น "${genre}" อัตโนมัติ`);
  }

  const isPlatformer = dimension === '2D' && /platformer/i.test(genre);
  const isCity = /city|racing/i.test(genre) || classifiedBatch.some((i) => /city|car|road/i.test(i.fileName));
  const isDungeon = /dungeon/i.test(genre) || classifiedBatch.some((i) => /dungeon|boss/i.test(i.fileName));

  const mainScene = project.scenes[0];
  mainScene.dimension = dimension;
  mainScene.entities = [];
  mainScene.groups = [
    { id: 'grp_world', name: 'ฉากและพื้นดิน', visible: true, locked: false, collapsed: false },
    { id: 'grp_actors', name: 'ตัวละครและศัตรู', visible: true, locked: false, collapsed: false },
    { id: 'grp_props', name: 'อาคารและสิ่งของ', visible: true, locked: false, collapsed: false },
  ];
  mainScene.gravity = isPlatformer ? 900 : 0;

  // Classify buckets
  const maps = classifiedBatch.filter((i) => i.category === 'world_map' || i.category === 'terrain');
  const buildings = classifiedBatch.filter((i) => i.category === 'building');
  const interiors = classifiedBatch.filter((i) => i.category === 'interior');
  const heroes = classifiedBatch.filter((i) => i.category === 'character');
  const npcs = classifiedBatch.filter((i) => i.category === 'npc');
  const monsters = classifiedBatch.filter((i) => i.category === 'monster');
  const bosses = classifiedBatch.filter((i) => i.category === 'boss');
  const pets = classifiedBatch.filter((i) => i.category === 'pet');
  const weapons = classifiedBatch.filter((i) => i.category === 'weapon');
  const items = classifiedBatch.filter((i) => i.category === 'item' || i.category === 'armor');
  const vehicles = classifiedBatch.filter((i) => i.category === 'vehicle');
  const trees = classifiedBatch.filter((i) => i.category === 'tree');

  const multiViewCountByGroup = new Map(groups.map((g) => [g.groupKey, g.views.length]));
  let createdInteriorSceneId: string | null = null;

  // ---- Optional Interior Scene (if interior image present or requested) ----
  if (interiors.length > 0 || options.enableInterior) {
    const interiorId = makeStableId('scn_int');
    createdInteriorSceneId = interiorId;
    const interiorEntities: SceneEntity[] = [];
    if (dimension === '3D') {
      interiorEntities.push({
        id: makeStableId('ent'),
        name: 'Interior_Floor',
        kind: 'terrain',
        tag: 'Environment',
        visible: true,
        locked: true,
        color: '#475569',
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 18, y: 0.4, z: 16 },
        width: 48,
        height: 48,
        zIndex: 1,
        groupId: null,
        parentId: null,
        components: {
          meshRenderer: { primitive: 'box', castShadow: false, receiveShadow: true },
          material3d: { color: '#64748B', metalness: 0.05, roughness: 0.85, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
          collider3d: { shape: 'box', isTrigger: false, size: { x: 18, y: 0.4, z: 16 }, radius: 1, height: 1 },
        },
        properties: { generatedFrom: interiors.length ? 'image' : 'ai_estimated' },
      });
      interiorEntities.push({
        id: makeStableId('ent'),
        name: 'Player_Spawn',
        kind: 'player',
        tag: 'Player',
        visible: true,
        locked: false,
        color: '#3B82F6',
        position: { x: 0, y: 1.1, z: 5 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1.8, z: 1 },
        width: 40,
        height: 48,
        zIndex: 20,
        groupId: null,
        parentId: null,
        components: {
          meshRenderer: { modelUrl: '/builtin-models/hero_adventurer_3d.glb', castShadow: true, receiveShadow: true },
          characterController3d: { moveSpeed: 6.5, runMultiplier: 1.5, jumpForce: 7.5, cameraMode: 'third_person', interactRange: 3.2 },
          health: { current: 5, max: 5, invulnerableMs: 800 },
        },
        properties: { generatedFrom: 'ai_estimated' },
      });
      interiorEntities.push({
        id: makeStableId('ent'),
        name: 'Exit_Door',
        kind: 'trigger_zone',
        tag: 'Portal',
        visible: true,
        locked: false,
        color: '#22C55E',
        position: { x: 0, y: 1.2, z: 7 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 2.2, y: 2.6, z: 0.6 },
        width: 64,
        height: 64,
        zIndex: 15,
        groupId: null,
        parentId: null,
        components: {
          meshRenderer: { primitive: 'box', castShadow: false, receiveShadow: false },
          material3d: { color: '#22C55E', metalness: 0.1, roughness: 0.4, emissive: '#16A34A', emissiveIntensity: 0.6, opacity: 0.8 },
          sceneTransition: { targetSceneId: mainScene.id, targetSpawnName: 'Player_Spawn', triggerLabelTh: 'ออกจากอาคาร' },
        },
        properties: { generatedFrom: 'ai_estimated' },
      });
    } else {
      interiorEntities.push({
        id: makeStableId('ent'),
        name: 'Interior_Player',
        kind: 'player',
        tag: 'Player',
        visible: true,
        locked: false,
        color: '#3B82F6',
        position: { x: 320, y: 360, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        width: 48,
        height: 48,
        zIndex: 20,
        groupId: null,
        parentId: null,
        components: {
          spriteRenderer: { textureUrl: assetUrlFor(heroes[0], '/builtin-assets/fantasy_hero_sheet.png'), tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
          collider: { shape: 'box', isTrigger: false },
          physicsBody: { bodyType: 'dynamic', useGravity: false, bounce: 0, drag: 600, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
          playerController: { controlScheme: 'topdown_4way', moveSpeed: 220, runMultiplier: 1.4, jumpForce: 0 },
          cameraFollow: { enabled: true, lerp: 0.15 },
          health: { current: 5, max: 5, invulnerableMs: 800 },
        },
        properties: { generatedFrom: heroes[0] ? 'image' : 'ai_estimated' },
      });
      interiorEntities.push({
        id: makeStableId('ent'),
        name: 'Exit_Door',
        kind: 'trigger_zone',
        tag: 'Portal',
        visible: true,
        locked: false,
        color: '#22C55E',
        position: { x: 320, y: 470, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        width: 96,
        height: 44,
        zIndex: 10,
        groupId: null,
        parentId: null,
        components: {
          collider: { shape: 'box', isTrigger: true },
          sceneTransition: { targetSceneId: mainScene.id, targetSpawnName: 'Player_Spawn', triggerLabelTh: 'ออกจากอาคาร' },
        },
        properties: { generatedFrom: 'ai_estimated' },
      });
      interiorEntities.push({
        id: makeStableId('ent'),
        name: 'Shopkeeper_Inside',
        kind: 'npc',
        tag: 'NPC',
        visible: true,
        locked: false,
        color: '#F59E0B',
        position: { x: 320, y: 190, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        width: 48,
        height: 48,
        zIndex: 18,
        groupId: null,
        parentId: null,
        components: {
          spriteRenderer: { textureUrl: assetUrlFor(npcs[0], '/builtin-assets/fantasy_npc_elder.png'), tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
          npcDialogue: { speakerNameTh: 'เจ้าของร้าน', role: 'merchant', linesTh: ['ยินดีต้อนรับเข้าสู่ร้านค้า!'], openShop: true, interactRange: 96 },
        },
        properties: { generatedFrom: npcs[0] ? 'image' : 'ai_estimated' },
      });
    }

    project.scenes.push({
      id: interiorId,
      name: 'ภายในอาคาร (Interior)',
      dimension,
      ambientColor: '#1E293B',
      backgroundColor: '#1E1B2E',
      worldWidth: 640,
      worldHeight: 520,
      gridSize: 32,
      snapToGrid: true,
      showGrid: true,
      gravity: 0,
      groups: [],
      entities: interiorEntities,
      tilemap2d: dimension === '3D' ? undefined : makeDefaultTilemap(14, 11, 48, 'village'),
      audio: { bgmUrl: '/builtin-audio/bgm_village_loop.wav', bgmVolume: 0.3, bgmLoop: true, sfxMap: {} },
    });
    assumptionsTh.push('สร้างฉากภายในอาคาร (Interior) พร้อมประตูเข้า-ออกเชื่อมกับฉากหลักแล้ว');
  }

  // ---- Build Main Scene ----
  if (dimension === '3D') {
    mainScene.worldWidth = 100;
    mainScene.worldHeight = 100;
    mainScene.terrain3d = {
      size: 72,
      segments: 24,
      heights: makeHeightmap(24, classifiedBatch.length + 3, true),
      baseColor: isCity ? '#334155' : '#2E5945',
      peakColor: isCity ? '#475569' : '#64748B',
      albedoTextureUrl: maps[0]?.relativePath ? assetUrlFor(maps[0]) : undefined,
      seed: classifiedBatch.length + 3,
    };
    mainScene.environment3d = {
      skyColor: isCity ? '#1E3A5F' : '#1E293B',
      horizonColor: isCity ? '#0F172A' : '#1E293B',
      fogEnabled: true,
      fogColor: isCity ? '#1E293B' : '#1F2937',
      fogNear: 28,
      fogFar: 110,
      ambientColor: '#CBD5E1',
      ambientIntensity: 0.72,
      sunColor: '#FEF3C7',
      sunIntensity: 1.4,
      sunPosition: { x: 24, y: 38, z: 18 },
      shadowsEnabled: true,
      waterEnabled: !isCity,
      waterLevel: -0.35,
    };
    mainScene.audio = {
      bgmUrl: '/builtin-audio/bgm_village_loop.wav',
      bgmVolume: 0.32,
      bgmLoop: true,
      sfxMap: { collect: '/builtin-audio/sfx_coin.wav', attack: '/builtin-audio/sfx_hit.wav' },
    };

    // Road strip for city / exploration
    if (isCity) {
      mainScene.entities.push({
        id: makeStableId('ent'),
        name: 'Main_Road',
        kind: 'prop',
        tag: 'Road',
        visible: true,
        locked: true,
        color: '#1F2937',
        position: { x: 0, y: 0.06, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 10, y: 0.12, z: 68 },
        width: 48,
        height: 48,
        zIndex: 2,
        groupId: 'grp_world',
        parentId: null,
        components: {
          meshRenderer: { primitive: 'box', castShadow: false, receiveShadow: true },
          material3d: { color: '#1F2937', metalness: 0.05, roughness: 0.92, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
        },
        properties: { generatedFrom: 'ai_estimated' },
      });
    }

    // Player
    const heroImg = heroes[0];
    const heroGen = heroImg ? genMap[heroImg.fileName] : undefined;
    const heroPosX = 0;
    const heroPosZ = isSingleBuildingShowcase ? 8 : isSingleCharacterShowcase ? 0 : 8;
    const heroGroundY = sampleTerrainHeight(mainScene, heroPosX, heroPosZ);
    const heroModelUrl = heroGen?.modelUrl ?? '/builtin-models/hero_adventurer_3d.glb';
    const heroProvenance = heroGen ? heroGen.provenance : 'BUILTIN_ASSET';
    if (heroImg && !heroGen) {
      warningsTh.push(`ตัวละคร "${heroImg.fileName}" ไม่ได้ถูกสร้างเป็น GLB ใหม่ (ใช้ Built-in ชั่วคราว)`);
    }
    mainScene.entities.push({
      id: makeStableId('ent'),
      name: 'Player_Spawn',
      kind: 'player',
      tag: 'Player',
      visible: true,
      locked: false,
      color: '#3B82F6',
      position: { x: heroPosX, y: heroGen?.isBlenderNormalized ? heroGroundY : heroGroundY + 1.0, z: heroPosZ },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      width: 48,
      height: 48,
      zIndex: 20,
      groupId: 'grp_actors',
      parentId: null,
      components: {
        meshRenderer: {
          assetId: heroGen?.assetId,
          modelUrl: heroModelUrl,
          castShadow: true,
          receiveShadow: true,
        },
        material3d: { color: heroImg?.dominantColors[0] ?? '#3B82F6', metalness: 0.1, roughness: 0.6, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
        characterController3d: { moveSpeed: 7.5, runMultiplier: 1.55, jumpForce: 7.8, cameraMode: 'third_person', interactRange: 3.6 },
        health: { current: 5, max: 5, invulnerableMs: 800 },
        score: { initialScore: 0, labelTh: 'คะแนน' },
      },
      properties: {
        generatedFrom: heroGen ? 'image' : (heroImg ? 'fallback_builtin' : 'placeholder'),
        provenance: heroProvenance,
        generator: heroGen?.generator ?? 'builtin',
        sourceFile: heroImg?.fileName ?? '',
        triangleCount: heroGen?.triangleCount ?? 0,
        durationMs: heroGen?.durationMs ?? 0,
        cached: heroGen?.cached ?? false,
        fallbackUsed: !heroGen && Boolean(heroImg),
        fallbackReason: heroGen?.fallbackReason ?? '',
      },
    });
    summary.charactersPlaced++;

    // Buildings (multi-view grouped)
    const buildingSlots = isSingleBuildingShowcase
      ? [{ x: 0, z: 0 }]
      : [
          { x: -12, z: -8 },
          { x: 12, z: -8 },
          { x: -12, z: 6 },
          { x: 12, z: 6 },
        ];
    const bCount = isSingleBuildingShowcase
      ? 1
      : isSingleCharacterShowcase
      ? 0
      : Math.max(buildings.length ? buildings.length : (isCity ? 4 : 2), 1);
    for (let i = 0; i < Math.min(bCount, buildingSlots.length); i++) {
      const bImg = buildings[i];
      const bGen = bImg ? genMap[bImg.fileName] : undefined;
      const slot = buildingSlots[i];
      const ty = sampleTerrainHeight(mainScene, slot.x, slot.z);
      const vCount = bImg ? multiViewCountByGroup.get(bImg.groupKey) ?? 1 : 0;
      const bModelUrl = bGen?.modelUrl ?? '/builtin-models/fantasy_cottage.glb';
      const bProvenance = bGen ? bGen.provenance : 'BUILTIN_ASSET';
      if (bImg && !bGen) {
        warningsTh.push(`อาคาร "${bImg.fileName}" ไม่ได้ถูกสร้างเป็น GLB ใหม่ (ใช้ Built-in ชั่วคราว)`);
      }
      mainScene.entities.push({
        id: makeStableId('ent'),
        name: bImg ? `Building_${bImg.groupKey}` : `Building_${i + 1}`,
        kind: 'mesh_3d',
        tag: 'Building',
        visible: true,
        locked: false,
        color: bImg?.dominantColors[0] ?? (isCity ? '#475569' : '#B45309'),
        position: { x: slot.x, y: ty, z: slot.z },
        rotation: { x: 0, y: 0, z: 0 },
        scale: bGen?.isBlenderNormalized ? { x: 1, y: 1, z: 1 } : { x: 1.35, y: 1.35, z: 1.35 },
        width: 48,
        height: 48,
        zIndex: 10,
        groupId: 'grp_props',
        parentId: null,
        components: {
          meshRenderer: {
            assetId: bGen?.assetId,
            modelUrl: bModelUrl,
            castShadow: true,
            receiveShadow: true,
          },
          collider3d: { shape: 'box', isTrigger: false, size: { x: 4.5, y: 4.2, z: 4.2 }, radius: 1, height: 4.2 },
          buildingMeta: {
            buildingType: isCity ? 'city_building' : 'house',
            floors: 1,
            hasInterior: Boolean(i === 0 && createdInteriorSceneId),
            interiorSceneId: i === 0 && createdInteriorSceneId ? createdInteriorSceneId : undefined,
            generatedFrom: bGen ? 'image' : bImg ? (vCount > 1 ? 'image' : 'ai_estimated') : 'placeholder',
            viewCount: vCount,
          },
          ...(i === 0 && createdInteriorSceneId
            ? { sceneTransition: { targetSceneId: createdInteriorSceneId, targetSpawnName: 'Player_Spawn', triggerLabelTh: 'เข้าสู่อาคาร' } }
            : {}),
        },
        properties: {
          generatedFrom: bGen ? 'image' : bImg ? 'fallback_builtin' : 'placeholder',
          provenance: bProvenance,
          generator: bGen?.generator ?? 'builtin',
          viewCount: vCount,
          sourceFile: bImg?.fileName ?? '',
          triangleCount: bGen?.triangleCount ?? 0,
          durationMs: bGen?.durationMs ?? 0,
          cached: bGen?.cached ?? false,
          fallbackUsed: !bGen && Boolean(bImg),
          fallbackReason: bGen?.fallbackReason ?? '',
        },
      });
      summary.buildingsPlaced++;
    }

    // Vehicle (if vehicle image or city)
    if (vehicles.length > 0 || isCity) {
      const vImg = vehicles[0];
      mainScene.entities.push({
        id: makeStableId('ent'),
        name: vImg ? `Vehicle_${vImg.groupKey}` : 'City_Car_01',
        kind: 'prop',
        tag: 'Vehicle',
        visible: true,
        locked: false,
        color: vImg?.dominantColors[0] ?? '#EF4444',
        position: { x: 0, y: 0.7, z: 2 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 2.2, y: 1.1, z: 4.1 },
        width: 48,
        height: 48,
        zIndex: 18,
        groupId: 'grp_actors',
        parentId: null,
        components: {
          meshRenderer: { primitive: 'box', castShadow: true, receiveShadow: true },
          material3d: { color: vImg?.dominantColors[0] ?? '#EF4444', metalness: 0.55, roughness: 0.25, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
          collider3d: { shape: 'box', isTrigger: false, size: { x: 2.2, y: 1.1, z: 4.1 }, radius: 1, height: 1.1 },
          vehicleController: { vehicleType: 'car', maxSpeed: 16, acceleration: 12, turnSpeed: 2.4, friction: 0.92, enterRange: 4.8, cameraZoom: 1 },
        },
        properties: {
          generatedFrom: vImg ? 'image' : 'ai_estimated',
          vehicleType: 'car',
          drivable: true,
        },
      });
      summary.vehiclesPlaced++;
      assumptionsTh.push('วางยานพาหนะ (รถ) บนถนนหลัก พร้อมกด E เพื่อขับได้ในโหมดเล่น');
    }

    // Trees
    const treeCount = Math.max(trees.length * 3, isCity ? 4 : 6);
    for (let i = 0; i < treeCount; i++) {
      const angle = (i / treeCount) * Math.PI * 2;
      const dist = isCity ? 20 : 18 + (i % 2) * 4;
      const tx = Math.cos(angle) * dist;
      const tz = Math.sin(angle) * dist;
      const ty = sampleTerrainHeight(mainScene, tx, tz);
      mainScene.entities.push({
        id: makeStableId('ent'),
        name: `Tree_${i + 1}`,
        kind: 'prop',
        tag: 'Nature',
        visible: true,
        locked: false,
        color: '#22C55E',
        position: { x: Number(tx.toFixed(1)), y: Number((ty + 1.5).toFixed(1)), z: Number(tz.toFixed(1)) },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1.2, y: 1.2, z: 1.2 },
        width: 48,
        height: 48,
        zIndex: 9,
        groupId: 'grp_props',
        parentId: null,
        components: {
          meshRenderer: { modelUrl: '/builtin-models/pine_tree_3d.glb', castShadow: true, receiveShadow: true },
          collider3d: { shape: 'cylinder' === 'cylinder' ? 'capsule' : 'box', isTrigger: false, size: { x: 1, y: 3, z: 1 }, radius: 0.6, height: 3 },
          resourceNode: { resourceType: 'wood', hitsRequired: 2, yieldAmount: 1, respawnSec: 0 },
        },
        properties: { generatedFrom: trees.length ? 'image' : 'ai_estimated' },
      });
      summary.treesPlaced++;
    }

    // Collectibles
    for (let i = 0; i < 4; i++) {
      const cx = (i - 1.5) * 4.5;
      const cz = -2 - (i % 2) * 3;
      const cy = sampleTerrainHeight(mainScene, cx, cz);
      mainScene.entities.push({
        id: makeStableId('ent'),
        name: `Crystal_${i + 1}`,
        kind: 'coin',
        tag: 'Collectible',
        visible: true,
        locked: false,
        color: '#38BDF8',
        position: { x: cx, y: cy + 1.0, z: cz },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 0.85, y: 0.85, z: 0.85 },
        width: 32,
        height: 32,
        zIndex: 15,
        groupId: 'grp_props',
        parentId: null,
        components: {
          meshRenderer: { modelUrl: '/builtin-models/crystal_cluster_cyan.glb', castShadow: true, receiveShadow: false },
          collectible: { points: 25, healAmount: 0, requiredForWin: true },
          collider3d: { shape: 'sphere', isTrigger: true, size: { x: 1, y: 1, z: 1 }, radius: 0.9, height: 1 },
        },
        properties: { generatedFrom: items.length ? 'image' : 'ai_estimated' },
      });
      summary.itemsPlaced++;
    }
  } else {
    // 2D or 2.5D Scene
    mainScene.worldWidth = 1152;
    mainScene.worldHeight = 720;
    mainScene.tilemap2d = makeDefaultTilemap(
      24,
      15,
      48,
      isDungeon ? 'dungeon' : isCity ? 'city' : 'village'
    );
    mainScene.audio = {
      bgmUrl: isDungeon ? '/builtin-audio/bgm_village_loop.wav' : '/builtin-audio/bgm_village_loop.wav',
      bgmVolume: 0.32,
      bgmLoop: true,
      sfxMap: {
        collect: '/builtin-audio/sfx_coin.wav',
        attack: '/builtin-audio/sfx_hit.wav',
        jump: '/builtin-audio/sfx_jump.wav',
        win: '/builtin-audio/sfx_win.wav',
      },
    };

    // Background map image if supplied
    if (maps[0]?.relativePath) {
      mainScene.entities.push({
        id: makeStableId('ent'),
        name: 'Reference_Map_BG',
        kind: 'background',
        tag: 'Background',
        visible: true,
        locked: true,
        color: '#334155',
        position: { x: mainScene.worldWidth / 2, y: mainScene.worldHeight / 2, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        width: mainScene.worldWidth,
        height: mainScene.worldHeight,
        zIndex: 0,
        groupId: 'grp_world',
        parentId: null,
        components: {
          spriteRenderer: { textureUrl: assetUrlFor(maps[0]), tint: '#FFFFFF', opacity: 0.92, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
        },
        properties: { generatedFrom: 'image', sourceFile: maps[0].fileName },
      });
    }

    // Platformer floor & platforms
    if (isPlatformer) {
      mainScene.entities.push({
        id: makeStableId('ent'),
        name: 'Ground_Floor',
        kind: 'platform',
        tag: 'Ground',
        visible: true,
        locked: true,
        color: '#475569',
        position: { x: 576, y: 676, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        width: 1152,
        height: 48,
        zIndex: 5,
        groupId: 'grp_world',
        parentId: null,
        components: {
          spriteRenderer: { textureUrl: '/builtin-assets/crystal_platform.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: true, isSpriteSheet: false, frameRate: 8 },
          collider: { shape: 'box', isTrigger: false },
          physicsBody: { bodyType: 'static', useGravity: false, bounce: 0, drag: 0, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
        },
        properties: { generatedFrom: 'ai_estimated' },
      });
      const platPositions = [
        { x: 260, y: 540, w: 180 },
        { x: 520, y: 440, w: 180 },
        { x: 780, y: 340, w: 180 },
      ];
      for (const p of platPositions) {
        mainScene.entities.push({
          id: makeStableId('ent'),
          name: `Platform_${p.x}`,
          kind: 'platform',
          tag: 'Platform',
          visible: true,
          locked: false,
          color: '#64748B',
          position: { x: p.x, y: p.y, z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
          width: p.w,
          height: 32,
          zIndex: 6,
          groupId: 'grp_world',
          parentId: null,
          components: {
            spriteRenderer: { textureUrl: '/builtin-assets/crystal_platform.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: true, isSpriteSheet: false, frameRate: 8 },
            collider: { shape: 'box', isTrigger: false },
            physicsBody: { bodyType: 'static', useGravity: false, bounce: 0, drag: 0, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
          },
          properties: { generatedFrom: 'ai_estimated' },
        });
      }
    }

    // Player
    mainScene.entities.push({
      id: makeStableId('ent'),
      name: 'Player_Spawn',
      kind: 'player',
      tag: 'Player',
      visible: true,
      locked: false,
      color: '#3B82F6',
      position: { x: isPlatformer ? 140 : 280, y: isPlatformer ? 590 : 360, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      width: 48,
      height: 48,
      zIndex: 25,
      groupId: 'grp_actors',
      parentId: null,
      components: {
        spriteRenderer: {
          textureUrl: assetUrlFor(heroes[0], isPlatformer ? '/builtin-assets/crystal_hero_sheet.png' : '/builtin-assets/fantasy_hero_sheet.png'),
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: false,
          isSpriteSheet: false,
          frameRate: 8,
        },
        collider: { shape: 'box', isTrigger: false },
        physicsBody: { bodyType: 'dynamic', useGravity: isPlatformer, bounce: 0, drag: isPlatformer ? 0 : 600, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
        playerController: { controlScheme: isPlatformer ? 'platformer_side' : 'topdown_4way', moveSpeed: 240, runMultiplier: 1.45, jumpForce: isPlatformer ? 490 : 0 },
        cameraFollow: { enabled: true, lerp: 0.15 },
        health: { current: 5, max: 5, invulnerableMs: 900 },
        score: { initialScore: 0, labelTh: 'คะแนน' },
        combat: { role: 'player', attackDamage: 1, attackRange: 86, attackCooldownMs: 320, isBoss: false, dropPoints: 0, dropGold: 0, winOnDefeat: false },
      },
      properties: { generatedFrom: heroes[0] ? 'image' : 'ai_estimated' },
    });
    summary.charactersPlaced++;

    // Buildings
    if (buildings.length > 0 && !isPlatformer) {
      buildings.slice(0, 3).forEach((bImg, i) => {
        mainScene.entities.push({
          id: makeStableId('ent'),
          name: `Building_${bImg.groupKey}`,
          kind: 'prop',
          tag: 'Building',
          visible: true,
          locked: false,
          color: bImg.dominantColors[0] ?? '#92400E',
          position: { x: 420 + i * 240, y: 210, z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
          width: 120,
          height: 110,
          zIndex: 14,
          groupId: 'grp_props',
          parentId: null,
          components: {
            spriteRenderer: { textureUrl: assetUrlFor(bImg, '/builtin-assets/fantasy_house.png'), tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
            collider: { shape: 'box', isTrigger: false },
            physicsBody: { bodyType: 'static', useGravity: false, bounce: 0, drag: 0, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
            ...(i === 0 && createdInteriorSceneId
              ? { sceneTransition: { targetSceneId: createdInteriorSceneId, targetSpawnName: 'Player_Spawn', triggerLabelTh: 'เข้าอาคาร' } }
              : {}),
          },
          properties: { generatedFrom: 'image', isDepthOccluder: dimension === '2.5D' },
        });
        summary.buildingsPlaced++;
      });
    }

    // NPC
    if (!isPlatformer && (npcs.length > 0 || !isDungeon)) {
      mainScene.entities.push({
        id: makeStableId('ent'),
        name: npcs[0] ? `NPC_${npcs[0].groupKey}` : 'NPC_Guide',
        kind: 'npc',
        tag: 'NPC',
        visible: true,
        locked: false,
        color: '#F59E0B',
        position: { x: 420, y: 360, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        width: 48,
        height: 48,
        zIndex: 22,
        groupId: 'grp_actors',
        parentId: null,
        components: {
          spriteRenderer: { textureUrl: assetUrlFor(npcs[0], '/builtin-assets/fantasy_npc_elder.png'), tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
          npcDialogue: {
            speakerNameTh: 'ผู้นำหมู่บ้าน',
            role: 'merchant',
            linesTh: ['ยินดีต้อนรับสู่โลกที่คุณสร้างจากรูปภาพ!', 'ลองเก็บไอเท็มและต่อสู้กับศัตรูดูสิ!'],
            openShop: true,
            interactRange: 96,
          },
        },
        properties: { generatedFrom: npcs[0] ? 'image' : 'ai_estimated' },
      });
    }

    // Monsters & Boss
    const enemyCount = monsters.length > 0 ? Math.max(2, monsters.length) : isPlatformer ? 1 : 2;
    for (let i = 0; i < enemyCount; i++) {
      const mImg = monsters[i % Math.max(1, monsters.length)];
      mainScene.entities.push({
        id: makeStableId('ent'),
        name: `Enemy_${i + 1}`,
        kind: 'enemy',
        tag: 'Enemy',
        visible: true,
        locked: false,
        color: '#EF4444',
        position: { x: isPlatformer ? 620 + i * 120 : 620 + i * 110, y: isPlatformer ? 610 : 380 + (i % 2) * 80, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        width: 44,
        height: 44,
        zIndex: 23,
        groupId: 'grp_actors',
        parentId: null,
        components: {
          spriteRenderer: { textureUrl: assetUrlFor(mImg, '/builtin-assets/crystal_slime_enemy.png'), tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
          collider: { shape: 'box', isTrigger: false },
          physicsBody: { bodyType: 'kinematic', useGravity: false, bounce: 0, drag: 0, collideWorldBounds: true, patrolDistance: 70, patrolSpeed: 65 },
          health: { current: 2, max: 2, invulnerableMs: 250 },
          damage: { amount: 1, knockback: 180, respawnOnHit: false },
          combat: { role: 'enemy', attackDamage: 1, attackRange: 44, attackCooldownMs: 900, isBoss: false, dropPoints: 30, dropGold: 15, winOnDefeat: false },
        },
        properties: { generatedFrom: mImg ? 'image' : 'ai_estimated' },
      });
      summary.enemiesPlaced++;
    }

    if (bosses.length > 0 || isDungeon) {
      const bossImg = bosses[0];
      mainScene.entities.push({
        id: makeStableId('ent'),
        name: 'Boss_Guardian',
        kind: 'enemy',
        tag: 'Boss',
        visible: true,
        locked: false,
        color: '#9333EA',
        position: { x: 920, y: 360, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1.45, y: 1.45, z: 1 },
        width: 64,
        height: 64,
        zIndex: 24,
        groupId: 'grp_actors',
        parentId: null,
        components: {
          spriteRenderer: { textureUrl: assetUrlFor(bossImg, '/builtin-assets/crystal_slime_enemy.png'), tint: '#C084FC', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
          collider: { shape: 'box', isTrigger: false },
          physicsBody: { bodyType: 'kinematic', useGravity: false, bounce: 0, drag: 0, collideWorldBounds: true, patrolDistance: 50, patrolSpeed: 55 },
          health: { current: 5, max: 5, invulnerableMs: 250 },
          damage: { amount: 1, knockback: 220, respawnOnHit: false },
          combat: {
            role: 'boss',
            attackDamage: 1,
            attackRange: 64,
            attackCooldownMs: 900,
            isBoss: true,
            bossTitleTh: 'ราชามอนสเตอร์แห่งดันเจี้ยน',
            dropPoints: 200,
            dropGold: 100,
            winOnDefeat: true,
            winMessageTh: 'ยินดีด้วย! คุณปราบบอสสำเร็จ!',
          },
        },
        properties: { generatedFrom: bossImg ? 'image' : 'ai_estimated' },
      });
      summary.enemiesPlaced++;
    }

    // Collectibles & Weapon pickup
    const coinPositions = isPlatformer
      ? [
          { x: 260, y: 495 },
          { x: 520, y: 395 },
          { x: 780, y: 295 },
        ]
      : [
          { x: 350, y: 290 },
          { x: 520, y: 290 },
          { x: 520, y: 460 },
        ];
    coinPositions.forEach((p, idx) => {
      mainScene.entities.push({
        id: makeStableId('ent'),
        name: `Item_${idx + 1}`,
        kind: 'coin',
        tag: 'Collectible',
        visible: true,
        locked: false,
        color: '#FACC15',
        position: { x: p.x, y: p.y, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        width: 32,
        height: 32,
        zIndex: 18,
        groupId: 'grp_props',
        parentId: null,
        components: {
          spriteRenderer: { textureUrl: assetUrlFor(items[idx % Math.max(1, items.length)], '/builtin-assets/crystal_gem_sheet.png'), tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
          collider: { shape: 'circle', isTrigger: true },
          collectible: { points: 25, healAmount: 0, requiredForWin: true },
        },
        properties: { generatedFrom: items.length ? 'image' : 'ai_estimated' },
      });
      summary.itemsPlaced++;
    });

    if (weapons[0]) {
      mainScene.entities.push({
        id: makeStableId('ent'),
        name: `Weapon_${weapons[0].groupKey}`,
        kind: 'item',
        tag: 'Weapon',
        visible: true,
        locked: false,
        color: '#38BDF8',
        position: { x: 340, y: isPlatformer ? 620 : 420, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        width: 36,
        height: 36,
        zIndex: 19,
        groupId: 'grp_props',
        parentId: null,
        components: {
          spriteRenderer: { textureUrl: assetUrlFor(weapons[0], '/builtin-assets/fantasy_coin_sheet.png'), tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
          collider: { shape: 'circle', isTrigger: true },
          collectible: { points: 50, healAmount: 0, requiredForWin: false },
          weaponEquip: { weaponNameTh: weapons[0].groupKey, damageBonus: 1, attackRange: 88, attackCooldownMs: 300, equipSlot: 'main_hand' },
        },
        properties: { generatedFrom: 'image', weaponBonus: 1 },
      });
      summary.itemsPlaced++;
    }

    // Pet companion
    if (pets[0]) {
      mainScene.entities.push({
        id: makeStableId('ent'),
        name: `Pet_${pets[0].groupKey}`,
        kind: 'pet',
        tag: 'Pet',
        visible: true,
        locked: false,
        color: '#EC4899',
        position: { x: 230, y: isPlatformer ? 600 : 380, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 0.9, y: 0.9, z: 1 },
        width: 38,
        height: 38,
        zIndex: 24,
        groupId: 'grp_actors',
        parentId: null,
        components: {
          spriteRenderer: { textureUrl: assetUrlFor(pets[0], '/builtin-assets/crystal_slime_enemy.png'), tint: '#FDE68A', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
          petFollow: { followDistance: 64, moveSpeed: 190, bonusStat: 'luck', labelTh: pets[0].groupKey },
        },
        properties: { generatedFrom: 'image', followPlayer: true },
      });
    }

    // Goal trigger for platformer
    if (isPlatformer) {
      mainScene.entities.push({
        id: makeStableId('ent'),
        name: 'Goal_Flag',
        kind: 'trigger_zone',
        tag: 'Goal',
        visible: true,
        locked: false,
        color: '#22C55E',
        position: { x: 930, y: 615, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        width: 56,
        height: 80,
        zIndex: 12,
        groupId: 'grp_props',
        parentId: null,
        components: {
          collider: { shape: 'box', isTrigger: true },
          winCondition: { rule: 'reach_trigger', targetScore: 0, winMessageTh: 'ยินดีด้วย! คุณผ่านด่านสำเร็จ!' },
        },
        properties: { generatedFrom: 'ai_estimated' },
      });
    }
  }

  // Default HUD screen
  if (project.uiLayout.screens.length === 0) {
    project.uiLayout.screens.push({
      id: makeStableId('scr'),
      nameTh: 'HUD หลัก',
      kind: 'hud',
      widgets: [
        {
          id: makeStableId('wdg'),
          type: 'progress_bar',
          labelTh: 'พลังชีวิต (HP)',
          xPercent: 2,
          yPercent: 2,
          widthPx: 180,
          heightPx: 28,
          color: '#22C55E',
          bgColor: '#0F172A',
          bindingKey: 'hp',
          onClickEventTag: '',
          visible: true,
        },
        {
          id: makeStableId('wdg'),
          type: 'text',
          labelTh: 'คะแนน',
          xPercent: 80,
          yPercent: 2,
          widthPx: 150,
          heightPx: 32,
          color: '#FACC15',
          bgColor: '#0F172A',
          bindingKey: 'score',
          onClickEventTag: '',
          visible: true,
        },
      ],
    });
    summary.uiWidgetsCreated = 2;
  }

  project.dimension = dimension;
  project.genre = genre;
  project.updatedAt = new Date().toISOString();

  return {
    project,
    dimension,
    genre,
    assumptionsTh,
    warningsTh,
    createdInteriorSceneId,
    summary,
  };
}
