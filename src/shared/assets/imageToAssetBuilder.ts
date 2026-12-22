import {
  type GameDimension,
  type SceneDefinition,
  type SceneEntity,
  makeStableId,
} from '../schema/projectSchema.js';

export interface BuildBuildingInput {
  name: string;
  dimension: GameDimension;
  textureUrl?: string;
  colorHex?: string;
  position: { x: number; y: number; z?: number };
  buildingType?: string;
  floors?: number;
  interiorSceneId?: string;
  generatedFrom?: 'image' | 'ai_estimated' | 'placeholder';
  viewCount?: number;
}

export function buildBuildingEntityFromImage(input: BuildBuildingInput): SceneEntity {
  const is3D = input.dimension === '3D';
  const floors = input.floors ?? 1;
  const h = is3D ? 3.2 * floors : 112;
  const w = is3D ? 5.2 : 124;

  return {
    id: makeStableId('ent_bld'),
    name: input.name,
    kind: is3D ? 'mesh_3d' : 'prop',
    tag: 'Building',
    visible: true,
    locked: false,
    color: input.colorHex ?? '#92400E',
    position: { x: input.position.x, y: input.position.y, z: input.position.z ?? 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: is3D ? { x: w, y: h, z: 4.8 } : { x: 1, y: 1, z: 1 },
    width: is3D ? 48 : w,
    height: is3D ? 48 : h,
    zIndex: 14,
    groupId: null,
    parentId: null,
    components: {
      ...(is3D
        ? {
            meshRenderer: { primitive: 'box', castShadow: true, receiveShadow: true },
            material3d: { color: input.colorHex ?? '#92400E', metalness: 0.1, roughness: 0.8, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
            collider3d: { shape: 'box', isTrigger: false, size: { x: w, y: h, z: 4.8 }, radius: 1, height: h },
          }
        : {
            spriteRenderer: { textureUrl: input.textureUrl || '/builtin-assets/fantasy_house.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
            collider: { shape: 'box', isTrigger: false },
            physicsBody: { bodyType: 'static', useGravity: false, bounce: 0, drag: 0, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
          }),
      buildingMeta: {
        buildingType: input.buildingType ?? 'house',
        floors,
        hasInterior: Boolean(input.interiorSceneId),
        interiorSceneId: input.interiorSceneId,
        generatedFrom: input.generatedFrom ?? 'ai_estimated',
        viewCount: input.viewCount ?? 1,
      },
      ...(input.interiorSceneId
        ? {
            sceneTransition: {
              targetSceneId: input.interiorSceneId,
              targetSpawnName: 'Player_Spawn',
              triggerLabelTh: `เข้า${input.name}`,
            },
          }
        : {}),
    },
    properties: {
      generatedFrom: input.generatedFrom ?? 'ai_estimated',
      isDepthOccluder: input.dimension === '2.5D',
    },
  };
}

export function createInteriorSceneForBuilding(
  buildingName: string,
  dimension: GameDimension,
  returnSceneId: string
): SceneDefinition {
  const sceneId = makeStableId('scn_int');
  const is3D = dimension === '3D';
  const entities: SceneEntity[] = is3D
    ? [
        {
          id: makeStableId('ent'),
          name: 'Interior_Floor',
          kind: 'terrain',
          tag: 'Environment',
          visible: true,
          locked: true,
          color: '#64748B',
          position: { x: 0, y: 0, z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
          scale: { x: 16, y: 0.4, z: 14 },
          width: 48,
          height: 48,
          zIndex: 1,
          groupId: null,
          parentId: null,
          components: {
            meshRenderer: { primitive: 'box', castShadow: false, receiveShadow: true },
            material3d: { color: '#64748B', metalness: 0.05, roughness: 0.85, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
            collider3d: { shape: 'box', isTrigger: false, size: { x: 16, y: 0.4, z: 14 }, radius: 1, height: 1 },
          },
          properties: { generatedFrom: 'ai_estimated' },
        },
        {
          id: makeStableId('ent'),
          name: 'Player_Spawn',
          kind: 'player',
          tag: 'Player',
          visible: true,
          locked: false,
          color: '#3B82F6',
          position: { x: 0, y: 1.1, z: 4 },
          rotation: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1.8, z: 1 },
          width: 48,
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
        },
        {
          id: makeStableId('ent'),
          name: 'Exit_Door',
          kind: 'trigger_zone',
          tag: 'Portal',
          visible: true,
          locked: false,
          color: '#22C55E',
          position: { x: 0, y: 1.2, z: 6.2 },
          rotation: { x: 0, y: 0, z: 0 },
          scale: { x: 2.4, y: 2.6, z: 0.6 },
          width: 64,
          height: 64,
          zIndex: 15,
          groupId: null,
          parentId: null,
          components: {
            meshRenderer: { primitive: 'box', castShadow: false, receiveShadow: false },
            material3d: { color: '#22C55E', metalness: 0.1, roughness: 0.4, emissive: '#16A34A', emissiveIntensity: 0.6, opacity: 0.85 },
            sceneTransition: { targetSceneId: returnSceneId, targetSpawnName: 'Player_Spawn', triggerLabelTh: 'ออกจากอาคาร' },
          },
          properties: { generatedFrom: 'ai_estimated' },
        },
      ]
    : [
        {
          id: makeStableId('ent'),
          name: 'Player_Spawn',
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
            spriteRenderer: { textureUrl: '/builtin-assets/fantasy_hero_sheet.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
            collider: { shape: 'box', isTrigger: false },
            physicsBody: { bodyType: 'dynamic', useGravity: false, bounce: 0, drag: 600, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
            playerController: { controlScheme: 'topdown_4way', moveSpeed: 220, runMultiplier: 1.4, jumpForce: 0 },
            cameraFollow: { enabled: true, lerp: 0.15 },
          },
          properties: { generatedFrom: 'ai_estimated' },
        },
        {
          id: makeStableId('ent'),
          name: 'Exit_Door',
          kind: 'trigger_zone',
          tag: 'Portal',
          visible: true,
          locked: false,
          color: '#22C55E',
          position: { x: 320, y: 460, z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
          width: 96,
          height: 44,
          zIndex: 10,
          groupId: null,
          parentId: null,
          components: {
            collider: { shape: 'box', isTrigger: true },
            sceneTransition: { targetSceneId: returnSceneId, targetSpawnName: 'Player_Spawn', triggerLabelTh: 'ออกจากอาคาร' },
          },
          properties: { generatedFrom: 'ai_estimated' },
        },
      ];

  return {
    id: sceneId,
    name: `ภายใน ${buildingName}`,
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
    entities,
    audio: { bgmUrl: '/builtin-audio/bgm_village_loop.wav', bgmVolume: 0.3, bgmLoop: true, sfxMap: {} },
  };
}

export interface BuildCharacterInput {
  name: string;
  role: 'player' | 'npc' | 'enemy' | 'boss' | 'pet';
  dimension: GameDimension;
  textureUrl?: string;
  colorHex?: string;
  position: { x: number; y: number; z?: number };
  generatedFrom?: 'image' | 'ai_estimated' | 'placeholder';
}

export function buildCharacterEntityFromImage(input: BuildCharacterInput): SceneEntity {
  const is3D = input.dimension === '3D';
  const kind =
    input.role === 'player'
      ? 'player'
      : input.role === 'npc'
      ? 'npc'
      : input.role === 'pet'
      ? 'pet'
      : 'enemy';

  return {
    id: makeStableId('ent_chr'),
    name: input.name,
    kind,
    tag: input.role.toUpperCase(),
    visible: true,
    locked: false,
    color: input.colorHex ?? (input.role === 'boss' ? '#9333EA' : input.role === 'enemy' ? '#EF4444' : '#3B82F6'),
    position: { x: input.position.x, y: input.position.y, z: input.position.z ?? 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: is3D
      ? { x: input.role === 'boss' ? 1.8 : 1, y: input.role === 'boss' ? 2.6 : 1.7, z: input.role === 'boss' ? 1.8 : 1 }
      : { x: input.role === 'boss' ? 1.4 : 1, y: input.role === 'boss' ? 1.4 : 1, z: 1 },
    width: input.role === 'boss' ? 64 : 48,
    height: input.role === 'boss' ? 64 : 48,
    zIndex: 23,
    groupId: null,
    parentId: null,
    components: {
      ...(is3D
        ? {
            meshRenderer: { modelUrl: '/builtin-models/hero_adventurer_3d.glb', castShadow: true, receiveShadow: true },
            material3d: { color: input.colorHex ?? '#3B82F6', metalness: 0.1, roughness: 0.6, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
          }
        : {
            spriteRenderer: {
              textureUrl:
                input.textureUrl ||
                (input.role === 'player'
                  ? '/builtin-assets/fantasy_hero_sheet.png'
                  : input.role === 'npc'
                  ? '/builtin-assets/fantasy_npc_elder.png'
                  : '/builtin-assets/crystal_slime_enemy.png'),
              tint: '#FFFFFF',
              opacity: 1,
              flipX: false,
              flipY: false,
              tileRepeat: false,
              isSpriteSheet: false,
              frameRate: 8,
            },
          }),
      ...(input.role === 'player' && is3D
        ? { characterController3d: { moveSpeed: 7, runMultiplier: 1.5, jumpForce: 7.5, cameraMode: 'third_person', interactRange: 3.5 } }
        : {}),
      ...(input.role === 'player' && !is3D
        ? {
            collider: { shape: 'box', isTrigger: false },
            physicsBody: { bodyType: 'dynamic', useGravity: false, bounce: 0, drag: 600, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
            playerController: { controlScheme: 'topdown_4way', moveSpeed: 230, runMultiplier: 1.45, jumpForce: 0 },
            cameraFollow: { enabled: true, lerp: 0.15 },
          }
        : {}),
      ...(input.role === 'pet'
        ? { petFollow: { followDistance: is3D ? 2.6 : 64, moveSpeed: is3D ? 6 : 190, bonusStat: 'luck', labelTh: input.name } }
        : {}),
      ...(input.role === 'npc'
        ? { npcDialogue: { speakerNameTh: input.name, role: 'villager', linesTh: [`สวัสดี ฉันคือ ${input.name}`], openShop: false, interactRange: is3D ? 4 : 96 } }
        : {}),
      ...(input.role === 'enemy' || input.role === 'boss'
        ? {
            health: { current: input.role === 'boss' ? 5 : 2, max: input.role === 'boss' ? 5 : 2, invulnerableMs: 250 },
            damage: { amount: 1, knockback: 180, respawnOnHit: false },
            combat: {
              role: input.role,
              attackDamage: 1,
              attackRange: is3D ? 3 : 56,
              attackCooldownMs: 850,
              isBoss: input.role === 'boss',
              bossTitleTh: input.role === 'boss' ? input.name : undefined,
              dropPoints: input.role === 'boss' ? 200 : 30,
              dropGold: input.role === 'boss' ? 100 : 15,
              winOnDefeat: input.role === 'boss',
            },
          }
        : {}),
    },
    properties: { generatedFrom: input.generatedFrom ?? 'ai_estimated' },
  };
}

export interface BuildObjectInput {
  name: string;
  objectType: 'weapon' | 'vehicle' | 'item' | 'tree' | 'ore';
  dimension: GameDimension;
  textureUrl?: string;
  colorHex?: string;
  position: { x: number; y: number; z?: number };
  generatedFrom?: 'image' | 'ai_estimated' | 'placeholder';
}

export function buildObjectEntityFromImage(input: BuildObjectInput): SceneEntity {
  const is3D = input.dimension === '3D';
  return {
    id: makeStableId('ent_obj'),
    name: input.name,
    kind: input.objectType === 'item' ? 'coin' : 'prop',
    tag: input.objectType.toUpperCase(),
    visible: true,
    locked: false,
    color: input.colorHex ?? (input.objectType === 'vehicle' ? '#EF4444' : input.objectType === 'tree' ? '#22C55E' : '#FACC15'),
    position: { x: input.position.x, y: input.position.y, z: input.position.z ?? 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale:
      is3D && input.objectType === 'vehicle'
        ? { x: 2.2, y: 1.1, z: 4.1 }
        : is3D
        ? { x: 1.2, y: 1.2, z: 1.2 }
        : { x: 1, y: 1, z: 1 },
    width: input.objectType === 'vehicle' ? 68 : 40,
    height: input.objectType === 'vehicle' ? 40 : 40,
    zIndex: 18,
    groupId: null,
    parentId: null,
    components: {
      ...(is3D
        ? {
            meshRenderer:
              input.objectType === 'tree'
                ? { modelUrl: '/builtin-models/pine_tree_3d.glb', castShadow: true, receiveShadow: true }
                : input.objectType === 'ore'
                ? { modelUrl: '/builtin-models/crystal_cluster_cyan.glb', castShadow: true, receiveShadow: true }
                : { primitive: 'box', castShadow: true, receiveShadow: true },
            material3d: { color: input.colorHex ?? '#EF4444', metalness: input.objectType === 'vehicle' ? 0.55 : 0.1, roughness: input.objectType === 'vehicle' ? 0.25 : 0.7, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
          }
        : {
            spriteRenderer: {
              textureUrl: input.textureUrl || '/builtin-assets/crystal_gem_sheet.png',
              tint: '#FFFFFF',
              opacity: 1,
              flipX: false,
              flipY: false,
              tileRepeat: false,
              isSpriteSheet: false,
              frameRate: 8,
            },
          }),
      ...(input.objectType === 'vehicle'
        ? {
            vehicleController: { vehicleType: 'car', maxSpeed: is3D ? 16 : 360, acceleration: is3D ? 12 : 240, turnSpeed: 2.5, friction: 0.92, enterRange: is3D ? 4.5 : 72, cameraZoom: 1 },
          }
        : {}),
      ...(input.objectType === 'weapon'
        ? {
            weaponEquip: { weaponNameTh: input.name, damageBonus: 1, attackRange: 88, attackCooldownMs: 300, equipSlot: 'main_hand' },
            collectible: { points: 50, healAmount: 0, requiredForWin: false },
          }
        : {}),
      ...(input.objectType === 'tree' || input.objectType === 'ore'
        ? {
            resourceNode: { resourceType: input.objectType === 'tree' ? 'wood' : 'ore', hitsRequired: 2, yieldAmount: 1, respawnSec: 0 },
          }
        : {}),
      ...(input.objectType === 'item'
        ? {
            collectible: { points: 25, healAmount: 0, requiredForWin: false },
          }
        : {}),
    },
    properties: { generatedFrom: input.generatedFrom ?? 'ai_estimated' },
  };
}
