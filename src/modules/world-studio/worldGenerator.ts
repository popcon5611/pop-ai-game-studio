import {
  Environment3D,
  SceneDefinition,
  SceneEntity,
  Terrain3D,
  TilePaletteType,
  Tilemap2D,
  WorldAtmosphere,
  makeStableId,
} from '../../shared/schema/projectSchema.js';

export type WorldBiome = 'forest' | 'village' | 'dungeon' | 'desert' | 'snow';
export type WorldSizePreset = 'small' | 'medium' | 'large';

export interface WorldGenerationOptions {
  biome: WorldBiome;
  size: WorldSizePreset;
  seed: number;
  atmosphere: WorldAtmosphere;
  keepExisting?: boolean;
}

export interface WorldGenerationPreview {
  biomeLabelTh: string;
  sizeLabelTh: string;
  estimatedTiles: number;
  estimatedProps: number;
  estimatedVertices: number;
  summaryTh: string;
}

export const BIOME_CONFIG: Record<
  WorldBiome,
  {
    labelTh: string;
    labelEn: string;
    baseTile: TilePaletteType;
    pathTile: TilePaletteType;
    accentTile: TilePaletteType;
    baseColor: string;
    peakColor: string;
    models3d: string[];
    ambient2d: string;
  }
> = {
  forest: {
    labelTh: 'ป่าแฟนตาซี',
    labelEn: 'Fantasy Forest',
    baseTile: 'grass',
    pathTile: 'path',
    accentTile: 'water',
    baseColor: '#2E5945',
    peakColor: '#475569',
    models3d: [
      '/builtin-models/pine_tree_3d.glb',
      '/builtin-models/oak_tree_3d.glb',
      '/builtin-models/mossy_boulder_3d.glb',
      '/builtin-models/wooden_barrel_3d.glb',
    ],
    ambient2d: '#0F1F1C',
  },
  village: {
    labelTh: 'หมู่บ้านอบอุ่น',
    labelEn: 'Cozy Village',
    baseTile: 'grass',
    pathTile: 'path',
    accentTile: 'bridge',
    baseColor: '#365E42',
    peakColor: '#78716C',
    models3d: [
      '/builtin-models/fantasy_cottage.glb',
      '/builtin-models/oak_tree_3d.glb',
      '/builtin-models/wooden_fence_3d.glb',
      '/builtin-models/stone_well_3d.glb',
    ],
    ambient2d: '#121629',
  },
  dungeon: {
    labelTh: 'ดันเจี้ยนใต้ดิน',
    labelEn: 'Crystal Dungeon',
    baseTile: 'stone',
    pathTile: 'dirt',
    accentTile: 'water',
    baseColor: '#27272A',
    peakColor: '#52525B',
    models3d: [
      '/builtin-models/crystal_cluster_purple.glb',
      '/builtin-models/mossy_boulder_3d.glb',
      '/builtin-models/street_lantern_3d.glb',
      '/builtin-models/treasure_chest_3d.glb',
    ],
    ambient2d: '#09090B',
  },
  desert: {
    labelTh: 'ทะเลทรายโบราณ',
    labelEn: 'Ancient Desert',
    baseTile: 'dirt',
    pathTile: 'path',
    accentTile: 'stone',
    baseColor: '#92400E',
    peakColor: '#D97706',
    models3d: [
      '/builtin-models/mossy_boulder_3d.glb',
      '/builtin-models/wooden_barrel_3d.glb',
      '/builtin-models/treasure_chest_3d.glb',
      '/builtin-models/street_lantern_3d.glb',
    ],
    ambient2d: '#1C140D',
  },
  snow: {
    labelTh: 'หุบเขาหิมะ',
    labelEn: 'Snowy Peaks',
    baseTile: 'stone',
    pathTile: 'bridge',
    accentTile: 'water',
    baseColor: '#CBD5E1',
    peakColor: '#F8FAFC',
    models3d: [
      '/builtin-models/pine_tree_3d.glb',
      '/builtin-models/mossy_boulder_3d.glb',
      '/builtin-models/fantasy_cottage.glb',
      '/builtin-models/crystal_cluster_cyan.glb',
    ],
    ambient2d: '#0F172A',
  },
};

const SIZE_CONFIG: Record<
  WorldSizePreset,
  {
    labelTh: string;
    cols: number;
    rows: number;
    terrainSize: number;
    terrainSegments: number;
    propCount: number;
  }
> = {
  small: { labelTh: 'เล็ก (เร็วมาก)', cols: 16, rows: 12, terrainSize: 48, terrainSegments: 16, propCount: 10 },
  medium: { labelTh: 'กลาง (แนะนำ)', cols: 24, rows: 16, terrainSize: 64, terrainSegments: 24, propCount: 18 },
  large: { labelTh: 'ใหญ่ (ขอบเขตปลอดภัย)', cols: 32, rows: 20, terrainSize: 80, terrainSegments: 32, propCount: 26 },
};

/**
 * Deterministic PRNG (Mulberry32) so identical seeds produce identical worlds.
 */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function applyAtmosphereToEnvironment3D(
  base: Environment3D | undefined,
  atmosphere: WorldAtmosphere
): Environment3D {
  const current: Environment3D = base ?? {
    skyColor: '#38BDF8',
    horizonColor: '#BAE6FD',
    fogEnabled: true,
    fogColor: '#93C5FD',
    fogNear: 28,
    fogFar: 125,
    ambientColor: '#CBD5E1',
    ambientIntensity: 0.7,
    sunColor: '#FEF3C7',
    sunIntensity: 1.4,
    sunPosition: { x: 24, y: 38, z: 18 },
    shadowsEnabled: true,
    waterEnabled: false,
    waterLevel: -0.35,
  };

  const presets: Record<WorldAtmosphere['timeOfDay'], Partial<Environment3D>> = {
    dawn: {
      skyColor: '#FB923C',
      horizonColor: '#FDE68A',
      fogColor: '#FDBA74',
      ambientColor: '#FED7AA',
      ambientIntensity: 0.68,
      sunColor: '#FDBA74',
      sunIntensity: 1.15,
      sunPosition: { x: 35, y: 16, z: 12 },
    },
    day: {
      skyColor: '#38BDF8',
      horizonColor: '#BAE6FD',
      fogColor: '#93C5FD',
      ambientColor: '#E2E8F0',
      ambientIntensity: 0.78,
      sunColor: '#FEF3C7',
      sunIntensity: 1.5,
      sunPosition: { x: 24, y: 40, z: 18 },
    },
    sunset: {
      skyColor: '#C026D3',
      horizonColor: '#F97316',
      fogColor: '#FB7185',
      ambientColor: '#FBCFE8',
      ambientIntensity: 0.62,
      sunColor: '#FB923C',
      sunIntensity: 1.1,
      sunPosition: { x: -32, y: 14, z: 16 },
    },
    night: {
      skyColor: '#0B1026',
      horizonColor: '#1E1B4B',
      fogColor: '#1E1B4B',
      ambientColor: '#94A3B8',
      ambientIntensity: 0.45,
      sunColor: '#93C5FD',
      sunIntensity: 0.75,
      sunPosition: { x: -18, y: 34, z: -14 },
    },
  };

  const weatherFogAdjustment =
    atmosphere.weather === 'mist'
      ? { fogNear: 10, fogFar: 62 }
      : atmosphere.weather === 'rain'
        ? { fogNear: 16, fogFar: 82 }
        : atmosphere.weather === 'snow'
          ? { fogNear: 18, fogFar: 90 }
          : {};

  return {
    ...current,
    ...presets[atmosphere.timeOfDay],
    ...weatherFogAdjustment,
    fogEnabled: true,
  };
}

export function previewWorldGeneration(options: WorldGenerationOptions): WorldGenerationPreview {
  const biome = BIOME_CONFIG[options.biome];
  const size = SIZE_CONFIG[options.size];
  const estimatedTiles = size.cols * size.rows;
  const estimatedVertices = (size.terrainSegments + 1) * (size.terrainSegments + 1);
  return {
    biomeLabelTh: biome.labelTh,
    sizeLabelTh: size.labelTh,
    estimatedTiles,
    estimatedProps: size.propCount,
    estimatedVertices,
    summaryTh: `ธีม "${biome.labelTh}" ขนาด ${size.labelTh} — Tile ${estimatedTiles} ช่อง / Terrain ${estimatedVertices} จุด / พร็อพ ${size.propCount} ชิ้น (Seed ${options.seed})`,
  };
}

function build2DTilemap(biomeKey: WorldBiome, sizeKey: WorldSizePreset, rng: () => number): Tilemap2D {
  const biome = BIOME_CONFIG[biomeKey];
  const size = SIZE_CONFIG[sizeKey];
  const { cols, rows } = size;
  const tiles: TilePaletteType[] = [];
  const riverCol = Math.floor(cols / 2) + Math.floor((rng() - 0.5) * 3);
  const pathRow = Math.floor(rows / 2);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r === 0 || r === rows - 1 || c === 0 || c === cols - 1) {
        tiles.push('stone');
      } else if (c === riverCol) {
        tiles.push(Math.abs(r - pathRow) <= 1 ? 'bridge' : biome.accentTile);
      } else if (r === pathRow || (c === Math.floor(cols / 4) && r > 2 && r < rows - 3)) {
        tiles.push(biome.pathTile);
      } else {
        tiles.push(biome.baseTile);
      }
    }
  }
  return { cols, rows, tileSize: 48, tiles };
}

function build3DTerrain(biomeKey: WorldBiome, sizeKey: WorldSizePreset, seed: number, rng: () => number): Terrain3D {
  const biome = BIOME_CONFIG[biomeKey];
  const size = SIZE_CONFIG[sizeKey];
  const seg = size.terrainSegments;
  const side = seg + 1;
  const heights: number[] = [];
  const freq = 0.25 + rng() * 0.15;
  const phase = rng() * Math.PI * 2;

  for (let z = 0; z < side; z++) {
    for (let x = 0; x < side; x++) {
      const nx = (x / seg) * 2 - 1;
      const nz = (z / seg) * 2 - 1;
      const dist = Math.sqrt(nx * nx + nz * nz);
      // Keep center flatter for safe spawning and village/props
      const edgeMask = Math.max(0, (dist - 0.35) / 0.65);
      const wave = Math.sin(x * freq + phase) * Math.cos(z * freq - phase);
      const h = edgeMask * edgeMask * (2.6 + wave * 1.4);
      heights.push(Number(h.toFixed(2)));
    }
  }

  return {
    size: size.terrainSize,
    segments: seg,
    heights,
    baseColor: biome.baseColor,
    peakColor: biome.peakColor,
    seed,
  };
}

export function sampleTerrainHeightAt(terrain: Terrain3D | undefined, x: number, z: number): number {
  if (!terrain || terrain.heights.length === 0) return 0;
  const half = terrain.size / 2;
  const u = Math.max(0, Math.min(1, (x + half) / terrain.size));
  const v = Math.max(0, Math.min(1, (z + half) / terrain.size));
  const fx = u * terrain.segments;
  const fz = v * terrain.segments;
  const c0 = Math.min(terrain.segments, Math.floor(fx));
  const r0 = Math.min(terrain.segments, Math.floor(fz));
  const c1 = Math.min(terrain.segments, c0 + 1);
  const r1 = Math.min(terrain.segments, r0 + 1);
  const tx = fx - c0;
  const tz = fz - r0;
  const stride = terrain.segments + 1;
  const h00 = terrain.heights[r0 * stride + c0] ?? 0;
  const h10 = terrain.heights[r0 * stride + c1] ?? h00;
  const h01 = terrain.heights[r1 * stride + c0] ?? h00;
  const h11 = terrain.heights[r1 * stride + c1] ?? h00;
  const hx0 = h00 * (1 - tx) + h10 * tx;
  const hx1 = h01 * (1 - tx) + h11 * tx;
  return hx0 * (1 - tz) + hx1 * tz;
}

export function generateWorldIntoScene(
  scene: SceneDefinition,
  options: WorldGenerationOptions
): SceneDefinition {
  const rng = mulberry32(options.seed);
  const biome = BIOME_CONFIG[options.biome];
  const size = SIZE_CONFIG[options.size];

  const baseEntities = options.keepExisting
    ? scene.entities.filter((e) => e.tag !== 'GeneratedWorld')
    : [];

  if (scene.dimension === '2D' || scene.dimension === '2.5D') {
    const is25d = scene.dimension === '2.5D';
    const tilemap2d = build2DTilemap(options.biome, options.size, rng);
    const props: SceneEntity[] = [];
    const propTextures =
      options.biome === 'village'
        ? ['/builtin-assets/fantasy_house.png', '/builtin-assets/fantasy_tree.png', '/builtin-assets/fantasy_rock.png']
        : options.biome === 'dungeon'
          ? ['/builtin-assets/fantasy_rock.png', '/builtin-assets/fantasy_portal.png']
          : ['/builtin-assets/fantasy_tree.png', '/builtin-assets/fantasy_rock.png'];

    for (let i = 0; i < Math.min(12, size.propCount); i++) {
      const col = 2 + Math.floor(rng() * (tilemap2d.cols - 4));
      const row = 2 + Math.floor(rng() * (tilemap2d.rows - 4));
      const isCoin = i % 3 === 0;
      const tex = propTextures[i % propTextures.length];
      const isHouse = tex.includes('house');
      props.push({
        id: makeStableId('ent'),
        name: isCoin ? `World_Coin_${i + 1}` : isHouse ? `World_House_${i + 1}` : `World_Prop_${i + 1}`,
        kind: isCoin ? 'coin' : 'sprite',
        tag: !isCoin && is25d ? 'DepthOccluder' : 'GeneratedWorld',
        visible: true,
        locked: false,
        color: isCoin ? '#FBBF24' : isHouse ? '#F59E0B' : '#22C55E',
        position: {
          x: col * tilemap2d.tileSize + tilemap2d.tileSize / 2,
          y: row * tilemap2d.tileSize + tilemap2d.tileSize / 2,
          z: 0,
        },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        width: isCoin ? 28 : isHouse ? 108 : 56,
        height: isCoin ? 28 : isHouse ? 108 : 64,
        zIndex: isCoin ? 20 : 15,
        groupId: null,
        parentId: null,
        components: isCoin
          ? {
              spriteRenderer: { textureUrl: '/builtin-assets/fantasy_coin_sheet.png', tint: '#FFFFFF', flipX: false, flipY: false, isSpriteSheet: true, frameWidth: 32, frameHeight: 32, frameRate: 10, tileRepeat: false, opacity: 1 },
              collider: { shape: 'circle', isTrigger: true, width: 24, height: 24 },
              collectible: { points: 10, healAmount: 0, requiredForWin: true },
            }
          : {
              spriteRenderer: { textureUrl: tex, tint: '#FFFFFF', flipX: false, flipY: false, isSpriteSheet: false, frameRate: 8, tileRepeat: false, opacity: 1 },
              collider: { shape: 'box', isTrigger: false, width: isHouse ? 84 : 36, height: isHouse ? 40 : 28 },
            },
        properties: is25d ? { generatedWorld: true, ...(!isCoin ? { ySort: true } : {}) } : { generatedWorld: true },
      });
    }

    const hasPlayer = baseEntities.some((e) => e.kind === 'player' || e.tag === 'Player' || Boolean(e.components.playerController) || Boolean(e.components.characterController3d));
    if (!hasPlayer) {
      props.unshift({
        id: makeStableId('ent'),
        name: 'Player_Explorer',
        kind: 'player',
        tag: 'Player',
        visible: true,
        locked: false,
        color: '#22D3EE',
        position: { x: 192, y: Math.floor(tilemap2d.rows / 2) * tilemap2d.tileSize + 24, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        width: 44,
        height: 48,
        zIndex: 30,
        groupId: null,
        parentId: null,
        components: {
          spriteRenderer: { textureUrl: '/builtin-assets/fantasy_hero_sheet.png', tint: '#FFFFFF', flipX: false, flipY: false, isSpriteSheet: true, frameWidth: 48, frameHeight: 48, frameRate: 8, tileRepeat: false, opacity: 1 },
          collider: { shape: 'box', isTrigger: false, width: 32, height: 32 },
          physicsBody: { bodyType: 'dynamic', useGravity: false, bounce: 0, drag: 10, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 70 },
          playerController: { controlScheme: 'topdown_4way', moveSpeed: 230, runMultiplier: 1.4, jumpForce: 0 },
          cameraFollow: { enabled: true, lerp: 0.14 },
          health: { current: 5, max: 5, invulnerableMs: 1000 },
          score: { initialScore: 0, labelTh: 'คะแนน' },
        },
        properties: is25d ? { ySort: true } : {},
      });
    }

    return {
      ...scene,
      ambientColor: biome.ambient2d,
      backgroundColor: biome.ambient2d,
      worldWidth: tilemap2d.cols * tilemap2d.tileSize,
      worldHeight: tilemap2d.rows * tilemap2d.tileSize,
      tilemap2d,
      terrain3d: undefined,
      environment3d: undefined,
      worldAtmosphere: options.atmosphere,
      entities: [...baseEntities, ...props],
    };
  }

  // 3D World Generation
  const terrain3d = build3DTerrain(options.biome, options.size, options.seed, rng);
  const environment3d = applyAtmosphereToEnvironment3D(scene.environment3d, options.atmosphere);
  const props3d: SceneEntity[] = [];
  const half = terrain3d.size * 0.4;

  for (let i = 0; i < size.propCount; i++) {
    const angle = rng() * Math.PI * 2;
    const radius = 6 + rng() * (half - 6);
    const x = Number((Math.cos(angle) * radius).toFixed(2));
    const z = Number((Math.sin(angle) * radius).toFixed(2));
    const y = sampleTerrainHeightAt(terrain3d, x, z);
    const modelUrl = biome.models3d[i % biome.models3d.length];
    const isCrystal = modelUrl.includes('crystal_cluster');
    const isCottage = modelUrl.includes('fantasy_cottage');
    const modelBaseName = modelUrl.split('/').pop()?.replace('.glb', '') ?? 'prop';

    props3d.push({
      id: makeStableId('ent'),
      name: `World_${modelBaseName}_${i + 1}`,
      kind: isCrystal ? 'coin' : 'prop',
      tag: 'GeneratedWorld',
      visible: true,
      locked: false,
      color: isCrystal ? '#A855F7' : isCottage ? '#F59E0B' : '#22C55E',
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
        material3d: {
          color: isCrystal ? '#A855F7' : '#FFFFFF',
          metalness: isCrystal ? 0.35 : 0.1,
          roughness: isCrystal ? 0.25 : 0.8,
          emissive: isCrystal ? '#7E22CE' : '#000000',
          emissiveIntensity: isCrystal ? 0.4 : 0,
          opacity: 1,
        },
        ...(isCrystal
          ? {
              collider3d: { shape: 'box', isTrigger: true, size: { x: 1.6, y: 2, z: 1.6 }, radius: 1, height: 1 },
              collectible: { points: 25, healAmount: 0, requiredForWin: true },
            }
          : isCottage
            ? {
                collider3d: { shape: 'box', isTrigger: false, size: { x: 4.2, y: 3.6, z: 4.2 }, radius: 1, height: 1 },
                rigidbody3d: { bodyType: 'static', mass: 1, useGravity: false, friction: 0.8, restitution: 0, lockRotations: true },
              }
            : {}),
      },
      properties: {},
    });
  }

  const hasPlayer = baseEntities.some((e) => e.kind === 'player' || e.tag === 'Player' || Boolean(e.components.playerController) || Boolean(e.components.characterController3d));
  if (!hasPlayer) {
    props3d.unshift({
      id: makeStableId('ent'),
      name: 'Player_Explorer',
      kind: 'player',
      tag: 'Player',
      visible: true,
      locked: false,
      color: '#22D3EE',
      position: { x: 0, y: sampleTerrainHeightAt(terrain3d, 0, 4) + 1.2, z: 4 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      width: 1,
      height: 1,
      zIndex: 30,
      groupId: null,
      parentId: null,
      components: {
        meshRenderer: { assetId: 'ast3d_hero_adventurer', modelUrl: '/builtin-models/hero_adventurer_3d.glb', castShadow: true, receiveShadow: false },
        material3d: { color: '#22D3EE', metalness: 0.25, roughness: 0.55, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
        collider3d: { shape: 'capsule', isTrigger: false, size: { x: 0.9, y: 1.8, z: 0.9 }, radius: 0.45, height: 1.8 },
        rigidbody3d: { bodyType: 'dynamic', mass: 1, useGravity: true, friction: 0.5, restitution: 0.05, lockRotations: true },
        characterController3d: { moveSpeed: 6.5, runMultiplier: 1.5, jumpForce: 7.5, cameraMode: 'third_person', interactRange: 3.5 },
        health: { current: 5, max: 5, invulnerableMs: 1000 },
        score: { initialScore: 0, labelTh: 'คะแนน' },
      },
      properties: {},
    });
  }

  return {
    ...scene,
    environment3d,
    terrain3d,
    worldAtmosphere: options.atmosphere,
    entities: [...baseEntities, ...props3d],
  };
}
