import { z } from 'zod';

export const STABLE_ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9_-]{2,80}$/;

export function makeStableId(prefix: string): string {
  const raw = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  return `${prefix}_${raw}`;
}

export const DimensionSchema = z.enum(['2D', '2.5D', '3D']);
export type GameDimension = z.infer<typeof DimensionSchema>;

export const PlatformTargetSchema = z.enum(['web', 'roblox', 'unity']);
export type PlatformTarget = z.infer<typeof PlatformTargetSchema>;

export const MultiplayerModeSchema = z.enum(['singleplayer', 'offline_lan', 'online']);
export type MultiplayerMode = z.infer<typeof MultiplayerModeSchema>;

export const Vector3Schema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite(),
});
export type Vector3Data = z.infer<typeof Vector3Schema>;

export const EntityKindSchema = z.enum([
  'sprite',
  'player',
  'npc',
  'enemy',
  'tile',
  'platform',
  'item',
  'coin',
  'background',
  'spawn_point',
  'trigger_zone',
  'text',
  'vfx_emitter',
  // 3D & Legacy V0.1/V0.2 kinds
  'mesh_3d',
  'light_3d',
  'camera_3d',
  'player_spawn',
  'terrain',
  'prop',
  'pet',
  'light',
  'camera',
  'trigger',
  'ui_anchor',
]);
export type EntityKind = z.infer<typeof EntityKindSchema>;

export const EntityComponentsSchema = z.object({
  // 2D Components (V0.2)
  spriteRenderer: z
    .object({
      assetId: z.string().optional(),
      textureUrl: z.string().min(1),
      tint: z.string().default('#FFFFFF'),
      opacity: z.number().min(0).max(1).default(1),
      flipX: z.boolean().default(false),
      flipY: z.boolean().default(false),
      tileRepeat: z.boolean().default(false),
      isSpriteSheet: z.boolean().default(false),
      frameWidth: z.number().int().positive().optional(),
      frameHeight: z.number().int().positive().optional(),
      frameRate: z.number().positive().default(8),
    })
    .optional(),
  collider: z
    .object({
      shape: z.enum(['box', 'circle']).default('box'),
      isTrigger: z.boolean().default(false),
      width: z.number().positive().optional(),
      height: z.number().positive().optional(),
    })
    .optional(),
  physicsBody: z
    .object({
      bodyType: z.enum(['static', 'dynamic', 'kinematic']).default('static'),
      useGravity: z.boolean().default(false),
      bounce: z.number().min(0).max(1).default(0),
      drag: z.number().min(0).default(0),
      collideWorldBounds: z.boolean().default(true),
      patrolDistance: z.number().min(0).default(0),
      patrolSpeed: z.number().min(0).default(70),
    })
    .optional(),
  playerController: z
    .object({
      controlScheme: z.enum(['topdown_4way', 'platformer_side']).default('topdown_4way'),
      moveSpeed: z.number().positive().default(220),
      runMultiplier: z.number().min(1).max(3).default(1.4),
      jumpForce: z.number().min(0).default(470),
    })
    .optional(),
  cameraFollow: z
    .object({
      enabled: z.boolean().default(true),
      lerp: z.number().min(0.01).max(1).default(0.15),
    })
    .optional(),
  collectible: z
    .object({
      points: z.number().int().default(10),
      healAmount: z.number().int().min(0).default(0),
      requiredForWin: z.boolean().default(true),
    })
    .optional(),
  health: z
    .object({
      current: z.number().int().min(1).default(3),
      max: z.number().int().min(1).default(3),
      invulnerableMs: z.number().int().min(0).default(1000),
    })
    .optional(),
  damage: z
    .object({
      amount: z.number().int().min(1).default(1),
      knockback: z.number().min(0).default(180),
      respawnOnHit: z.boolean().default(false),
    })
    .optional(),
  score: z
    .object({
      initialScore: z.number().int().default(0),
      labelTh: z.string().default('คะแนน'),
    })
    .optional(),
  winCondition: z
    .object({
      rule: z.enum(['collect_all', 'reach_trigger', 'score_target']).default('reach_trigger'),
      targetScore: z.number().int().min(0).default(50),
      winMessageTh: z.string().default('ยินดีด้วย! คุณผ่านด่านสำเร็จ'),
    })
    .optional(),
  textRenderer: z
    .object({
      text: z.string().default('Text'),
      fontSize: z.number().int().min(8).max(96).default(18),
      color: z.string().default('#F8FAFC'),
    })
    .optional(),

  // 3D Components (V0.3)
  meshRenderer: z
    .object({
      assetId: z.string().optional(),
      modelUrl: z.string().optional(),
      primitive: z.enum(['box', 'sphere', 'cylinder', 'plane', 'cone']).optional(),
      castShadow: z.boolean().default(true),
      receiveShadow: z.boolean().default(true),
    })
    .optional(),
  material3d: z
    .object({
      color: z.string().default('#94A3B8'),
      metalness: z.number().min(0).max(1).default(0.15),
      roughness: z.number().min(0).max(1).default(0.65),
      emissive: z.string().default('#000000'),
      emissiveIntensity: z.number().min(0).max(5).default(0),
      textureUrl: z.string().optional(),
      opacity: z.number().min(0).max(1).default(1),
    })
    .optional(),
  collider3d: z
    .object({
      shape: z.enum(['box', 'sphere', 'capsule']).default('box'),
      isTrigger: z.boolean().default(false),
      size: Vector3Schema.default({ x: 1, y: 1, z: 1 }),
      radius: z.number().positive().default(0.5),
      height: z.number().positive().default(1.6),
    })
    .optional(),
  rigidbody3d: z
    .object({
      bodyType: z.enum(['static', 'dynamic', 'kinematic']).default('static'),
      mass: z.number().positive().default(1),
      useGravity: z.boolean().default(true),
      friction: z.number().min(0).max(2).default(0.5),
      restitution: z.number().min(0).max(1).default(0.1),
      lockRotations: z.boolean().default(true),
    })
    .optional(),
  characterController3d: z
    .object({
      moveSpeed: z.number().positive().default(6.5),
      runMultiplier: z.number().min(1).max(3).default(1.5),
      jumpForce: z.number().min(0).default(7.5),
      cameraMode: z.enum(['third_person', 'first_person', 'top_down']).default('third_person'),
      interactRange: z.number().positive().default(3.2),
    })
    .optional(),
  light3d: z
    .object({
      lightType: z.enum(['ambient', 'directional', 'point', 'spot']).default('point'),
      color: z.string().default('#FFF7ED'),
      intensity: z.number().min(0).max(20).default(2),
      distance: z.number().min(0).max(200).default(24),
      castShadow: z.boolean().default(false),
    })
    .optional(),
  interactable3d: z
    .object({
      actionType: z.enum(['mine', 'collect', 'talk', 'trigger']).default('mine'),
      hitsRequired: z.number().int().min(1).default(2),
      rewardScore: z.number().int().min(0).default(25),
      labelTh: z.string().default('กด E เพื่อขุด / โต้ตอบ'),
      respawnSec: z.number().min(0).default(0),
    })
    .optional(),
  animationPlayer3d: z
    .object({
      clipName: z.string().default('Idle'),
      autoplay: z.boolean().default(true),
      loop: z.boolean().default(true),
      speed: z.number().positive().default(1),
    })
    .optional(),
  sceneTransition: z
    .object({
      targetSceneId: z.string().regex(STABLE_ID_REGEX),
      targetSpawnName: z.string().max(120).default('Player_Spawn'),
      triggerLabelTh: z.string().max(120).default('เข้าประตูสู่ฉากถัดไป'),
    })
    .optional(),
  combat: z
    .object({
      role: z.enum(['player', 'enemy', 'boss']).default('enemy'),
      attackDamage: z.number().int().min(1).default(1),
      attackRange: z.number().positive().default(78),
      attackCooldownMs: z.number().int().min(100).default(380),
      isBoss: z.boolean().default(false),
      bossTitleTh: z.string().max(120).optional(),
      dropItemId: z.string().max(80).optional(),
      dropPoints: z.number().int().min(0).default(25),
      dropGold: z.number().int().min(0).default(15),
      winOnDefeat: z.boolean().default(false),
      winMessageTh: z.string().max(200).optional(),
    })
    .optional(),
  npcDialogue: z
    .object({
      npcId: z.string().max(80).optional(),
      speakerNameTh: z.string().min(1).max(120).default('ชาวบ้าน'),
      role: z.enum(['villager', 'merchant', 'quest_giver', 'trainer']).default('villager'),
      linesTh: z.array(z.string().max(300)).min(1).default(['สวัสดีนักผจญภัย!']),
      questId: z.string().max(80).nullable().optional(),
      openShop: z.boolean().default(false),
      interactRange: z.number().positive().default(92),
    })
    .optional(),
  // V1.5+ One-Click Asset Components
  vehicleController: z
    .object({
      vehicleType: z.enum(['car', 'bike', 'plane', 'spaceship', 'boat']).default('car'),
      maxSpeed: z.number().positive().default(14),
      acceleration: z.number().positive().default(10),
      turnSpeed: z.number().positive().default(2.4),
      friction: z.number().min(0).max(1).default(0.92),
      enterRange: z.number().positive().default(3.5),
      cameraZoom: z.number().positive().default(1),
    })
    .optional(),
  weaponEquip: z
    .object({
      weaponNameTh: z.string().max(120).default('อาวุธ'),
      damageBonus: z.number().int().min(1).default(1),
      attackRange: z.number().positive().default(88),
      attackCooldownMs: z.number().int().min(100).default(320),
      equipSlot: z.enum(['main_hand', 'off_hand']).default('main_hand'),
    })
    .optional(),
  petFollow: z
    .object({
      followDistance: z.number().positive().default(64),
      moveSpeed: z.number().positive().default(180),
      bonusStat: z.string().max(60).default('luck'),
      labelTh: z.string().max(120).default('สัตว์เลี้ยงคู่หู'),
    })
    .optional(),
  resourceNode: z
    .object({
      resourceType: z.enum(['wood', 'stone', 'ore', 'crystal', 'crop']).default('wood'),
      hitsRequired: z.number().int().min(1).default(2),
      yieldItemId: z.string().max(80).optional(),
      yieldAmount: z.number().int().min(1).default(1),
      respawnSec: z.number().min(0).default(0),
    })
    .optional(),
  buildingMeta: z
    .object({
      buildingType: z.string().max(80).default('house'),
      floors: z.number().int().min(1).max(20).default(1),
      hasInterior: z.boolean().default(false),
      interiorSceneId: z.string().max(80).optional(),
      generatedFrom: z.enum(['image', 'ai_estimated', 'placeholder']).default('ai_estimated'),
      viewCount: z.number().int().min(0).default(1),
    })
    .optional(),
  // CP06 POP VFX STUDIO Emitter Component
  vfxEmitter: z
    .object({
      presetId: z.string().min(1).default('preset_fire'),
      customProjectJson: z.string().max(120000).optional(),
      scale: z.number().positive().max(25).default(2.8),
      autoplay: z.boolean().default(true),
      loop: z.boolean().default(true),
      qualityTier: z.enum(['low', 'medium', 'high']).default('medium'),
      attachToEntityId: z.string().max(80).optional(),
      offsetY: z.number().finite().default(1.2),
      triggerEvent: z.string().max(80).optional(),
    })
    .optional(),
});
export type EntityComponents = z.infer<typeof EntityComponentsSchema>;

export const SceneGroupSchema = z.object({
  id: z.string().regex(STABLE_ID_REGEX),
  name: z.string().min(1).max(80),
  visible: z.boolean().default(true),
  locked: z.boolean().default(false),
  collapsed: z.boolean().default(false),
});
export type SceneGroup = z.infer<typeof SceneGroupSchema>;

export const Environment3DSchema = z.object({
  skyColor: z.string().default('#1E293B'),
  horizonColor: z.string().default('#0F172A'),
  fogEnabled: z.boolean().default(true),
  fogColor: z.string().default('#1E293B'),
  fogNear: z.number().min(1).default(28),
  fogFar: z.number().min(10).default(120),
  ambientColor: z.string().default('#CBD5E1'),
  ambientIntensity: z.number().min(0).max(5).default(0.65),
  sunColor: z.string().default('#FEF3C7'),
  sunIntensity: z.number().min(0).max(10).default(1.35),
  sunPosition: Vector3Schema.default({ x: 24, y: 38, z: 18 }),
  shadowsEnabled: z.boolean().default(true),
  waterEnabled: z.boolean().default(false),
  waterLevel: z.number().default(-0.35),
});
export type Environment3D = z.infer<typeof Environment3DSchema>;

export const TilePaletteTypeSchema = z.enum(['empty', 'grass', 'dirt', 'stone', 'water', 'path', 'bridge']);
export type TilePaletteType = z.infer<typeof TilePaletteTypeSchema>;

export const Tilemap2DSchema = z
  .object({
    cols: z.number().int().min(4).max(80).default(24),
    rows: z.number().int().min(4).max(60).default(16),
    tileSize: z.number().int().min(16).max(128).default(48),
    tiles: z.array(TilePaletteTypeSchema).default([]),
  })
  .superRefine((tm, ctx) => {
    if (tm.tiles.length > 0 && tm.tiles.length !== tm.cols * tm.rows) {
      ctx.addIssue({
        code: 'custom',
        path: ['tiles'],
        message: `จำนวนช่อง Tile (${tm.tiles.length}) ไม่ตรงกับ ${tm.cols}x${tm.rows}`,
      });
    }
  });
export type Tilemap2D = z.infer<typeof Tilemap2DSchema>;

export const Terrain3DSchema = z
  .object({
    size: z.number().min(20).max(240).default(64),
    segments: z.number().int().min(8).max(48).default(24),
    heights: z.array(z.number().finite().min(-20).max(50)).default([]),
    baseColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#2E5945'),
    peakColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#64748B'),
    albedoTextureUrl: z.string().max(300).optional(),
    seed: z.number().int().optional(),
  })
  .superRefine((t, ctx) => {
    const expected = (t.segments + 1) * (t.segments + 1);
    if (t.heights.length > 0 && t.heights.length !== expected) {
      ctx.addIssue({
        code: 'custom',
        path: ['heights'],
        message: `จำนวนจุดความสูง (${t.heights.length}) ไม่ตรงกับ (${t.segments}+1)^2 = ${expected}`,
      });
    }
  });
export type Terrain3D = z.infer<typeof Terrain3DSchema>;

export const WorldAtmosphereSchema = z.object({
  timeOfDay: z.enum(['dawn', 'day', 'sunset', 'night']).default('day'),
  weather: z.enum(['clear', 'rain', 'snow', 'mist']).default('clear'),
  weatherIntensity: z.number().min(0).max(1).default(0.5),
});
export type WorldAtmosphere = z.infer<typeof WorldAtmosphereSchema>;

export const SceneEntitySchema = z.object({
  id: z.string().regex(STABLE_ID_REGEX),
  name: z.string().min(1).max(120),
  kind: EntityKindSchema,
  tag: z.string().min(1).max(60).default('Default'),
  visible: z.boolean().default(true),
  locked: z.boolean().default(false),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#3B82F6'),
  position: Vector3Schema,
  rotation: Vector3Schema,
  scale: Vector3Schema,
  width: z.number().positive().default(48),
  height: z.number().positive().default(48),
  zIndex: z.number().int().default(10),
  groupId: z.string().regex(STABLE_ID_REGEX).nullable().default(null),
  parentId: z.string().regex(STABLE_ID_REGEX).nullable().default(null),
  components: EntityComponentsSchema.default({}),
  properties: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
});
export type SceneEntity = z.infer<typeof SceneEntitySchema>;

export function wouldCreateParentCycle(
  entities: SceneEntity[],
  childId: string,
  candidateParentId: string | null
): boolean {
  if (!candidateParentId) return false;
  if (candidateParentId === childId) return true;
  const byId = new Map(entities.map((e) => [e.id, e]));
  let cursor: string | null = candidateParentId;
  const visited = new Set<string>();
  while (cursor) {
    if (cursor === childId) return true;
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    cursor = byId.get(cursor)?.parentId ?? null;
  }
  return false;
}

export const SceneAudioSchema = z.object({
  bgmUrl: z.string().max(260).optional(),
  bgmAssetId: z.string().max(80).optional(),
  bgmVolume: z.number().min(0).max(1).default(0.35),
  bgmLoop: z.boolean().default(true),
  sfxMap: z.record(z.string(), z.string().max(260)).default({}),
});
export type SceneAudio = z.infer<typeof SceneAudioSchema>;

export const VisualQualitySchema = z.object({
  lightingEnabled: z.boolean().default(true),
  shadowsEnabled: z.boolean().default(true),
  particlesEnabled: z.boolean().default(true),
  parallaxEnabled: z.boolean().default(true),
  waterShimmer: z.boolean().default(true),
  cameraShake: z.boolean().default(true),
  pixelPerfect: z.boolean().default(false),
  toneMapping: z.enum(['none', 'aces', 'reinhard']).default('aces'),
  bloomStrength: z.number().min(0).max(2).default(0.25),
  fogDensity: z.number().min(0).max(1).default(0.3),
  dayNightSpeed: z.number().min(0).max(10).default(0),
});
export type VisualQuality = z.infer<typeof VisualQualitySchema>;

export const SceneDefinitionSchema = z.object({
  id: z.string().regex(STABLE_ID_REGEX),
  name: z.string().min(1).max(120),
  dimension: DimensionSchema,
  ambientColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#121629'),
  backgroundColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#121629'),
  worldWidth: z.number().int().min(40).max(8192).default(1280),
  worldHeight: z.number().int().min(40).max(8192).default(720),
  gridSize: z.number().int().min(1).max(128).default(32),
  snapToGrid: z.boolean().default(true),
  showGrid: z.boolean().default(true),
  gravity: z.number().finite().default(0),
  groups: z.array(SceneGroupSchema).default([]),
  environment3d: Environment3DSchema.optional(),
  tilemap2d: Tilemap2DSchema.optional(),
  terrain3d: Terrain3DSchema.optional(),
  worldAtmosphere: WorldAtmosphereSchema.optional(),
  visualQuality: VisualQualitySchema.optional(),
  audio: SceneAudioSchema.optional(),
  entities: z.array(SceneEntitySchema).default([]),
}).superRefine((scene, ctx) => {
  for (const ent of scene.entities) {
    if (ent.parentId && wouldCreateParentCycle(scene.entities, ent.id, ent.parentId)) {
      ctx.addIssue({
        code: 'custom',
        path: ['entities'],
        message: `ตรวจพบ Parent-Child วนลูปที่วัตถุ ${ent.name}`,
      });
      break;
    }
  }
});
export type SceneDefinition = z.infer<typeof SceneDefinitionSchema>;

export const AssetReferenceSchema = z.object({
  id: z.string().regex(STABLE_ID_REGEX),
  name: z.string().min(1).max(120),
  category: z.enum(['model', 'image', 'audio', 'animation', 'prefab']),
  relativePath: z.string().min(1).max(260),
  mimeType: z.string().default('image/png'),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  isSpriteSheet: z.boolean().default(false),
  frameWidth: z.number().int().positive().optional(),
  frameHeight: z.number().int().positive().optional(),
  frameCount: z.number().int().positive().default(1),
  hashSha256: z.string().optional(),
  triangleCount: z.number().int().nonnegative().optional(),
  vertexCount: z.number().int().nonnegative().optional(),
  boundingBox: Vector3Schema.optional(),
  animationClips: z.array(z.string()).optional(),
  source: z.string().default('User Import'),
  license: z.string().default('User / CC0'),
  tags: z.array(z.string()).default([]),
});
export type AssetReference = z.infer<typeof AssetReferenceSchema>;

export const ModuleAttachmentSchema = z.object({
  id: z.string().regex(STABLE_ID_REGEX),
  moduleKey: z.string().min(1).max(80),
  enabled: z.boolean().default(true),
  config: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
});
export type ModuleAttachment = z.infer<typeof ModuleAttachmentSchema>;

export const ItemDefSchema = z.object({
  id: z.string().regex(STABLE_ID_REGEX),
  nameTh: z.string().min(1).max(120),
  category: z.enum(['consumable', 'equipment', 'material', 'quest', 'currency']).default('material'),
  price: z.number().int().min(0).default(10),
  maxStack: z.number().int().min(1).max(999).default(99),
  healHp: z.number().int().min(0).default(0),
  attackBonus: z.number().int().min(0).default(0),
  descriptionTh: z.string().max(300).default(''),
});
export type ItemDef = z.infer<typeof ItemDefSchema>;

export const ShopEntrySchema = z.object({
  id: z.string().regex(STABLE_ID_REGEX),
  itemId: z.string().regex(STABLE_ID_REGEX),
  price: z.number().int().min(0).default(10),
  stock: z.number().int().min(-1).default(-1),
});
export type ShopEntry = z.infer<typeof ShopEntrySchema>;

export const QuestDefSchema = z.object({
  id: z.string().regex(STABLE_ID_REGEX),
  titleTh: z.string().min(1).max(140),
  targetType: z.enum(['collect', 'mine', 'defeat', 'talk']).default('collect'),
  targetCount: z.number().int().min(1).max(999).default(3),
  rewardGold: z.number().int().min(0).default(50),
  rewardExp: z.number().int().min(0).default(25),
  rewardItemId: z.string().regex(STABLE_ID_REGEX).nullable().default(null),
});
export type QuestDef = z.infer<typeof QuestDefSchema>;

export const NpcDefSchema = z.object({
  id: z.string().regex(STABLE_ID_REGEX),
  nameTh: z.string().min(1).max(120),
  role: z.enum(['villager', 'merchant', 'quest_giver', 'trainer']).default('villager'),
  greetingTh: z.string().min(1).max(300).default('สวัสดีนักผจญภัย!'),
  questId: z.string().regex(STABLE_ID_REGEX).nullable().default(null),
});
export type NpcDef = z.infer<typeof NpcDefSchema>;

export const PetDefSchema = z.object({
  id: z.string().regex(STABLE_ID_REGEX),
  nameTh: z.string().min(1).max(120),
  rarity: z.enum(['common', 'rare', 'epic', 'legendary']).default('common'),
  bonusCoinsPercent: z.number().int().min(0).max(500).default(10),
  followSpeed: z.number().min(1).max(30).default(6),
});
export type PetDef = z.infer<typeof PetDefSchema>;

export const CraftRecipeSchema = z.object({
  id: z.string().regex(STABLE_ID_REGEX),
  nameTh: z.string().min(1).max(120),
  inputItemId: z.string().regex(STABLE_ID_REGEX),
  inputQty: z.number().int().min(1).max(99).default(2),
  outputItemId: z.string().regex(STABLE_ID_REGEX),
  outputQty: z.number().int().min(1).max(99).default(1),
});
export type CraftRecipeDef = z.infer<typeof CraftRecipeSchema>;

export const DataTablesSchema = z.object({
  items: z.array(ItemDefSchema).default([]),
  shops: z.array(ShopEntrySchema).default([]),
  quests: z.array(QuestDefSchema).default([]),
  npcs: z.array(NpcDefSchema).default([]),
  pets: z.array(PetDefSchema).default([]),
  recipes: z.array(CraftRecipeSchema).default([]),
});
export type ProjectDataTables = z.infer<typeof DataTablesSchema>;

export const LogicVariableSchema = z.object({
  id: z.string().regex(STABLE_ID_REGEX),
  name: z.string().min(1).max(60),
  type: z.enum(['number', 'boolean', 'string']).default('number'),
  initialValue: z.union([z.number().finite(), z.boolean(), z.string().max(200)]).default(0),
});
export type LogicVariable = z.infer<typeof LogicVariableSchema>;

export const LogicEventTypeSchema = z.enum([
  'on_start',
  'on_collect',
  'on_collision',
  'on_interact',
  'on_timer',
  'on_button_click',
  'on_hp_zero',
  'on_enemy_defeat',
  'on_boss_defeat',
  'on_npc_talk',
  'on_custom',
]);
export type LogicEventType = z.infer<typeof LogicEventTypeSchema>;

export const LogicConditionSchema = z.object({
  id: z.string().regex(STABLE_ID_REGEX),
  variableName: z.string().min(1).max(60),
  operator: z.enum(['==', '!=', '>=', '<=', '>', '<']).default('>='),
  compareValue: z.union([z.number().finite(), z.boolean(), z.string().max(200)]).default(0),
});
export type LogicCondition = z.infer<typeof LogicConditionSchema>;

export const LogicActionTypeSchema = z.enum([
  'add_score',
  'add_gold',
  'heal_hp',
  'damage_hp',
  'set_variable',
  'add_variable',
  'show_message',
  'win_game',
  'lose_game',
  'change_scene',
  'play_sfx',
  'play_bgm',
  'play_vfx',
  'trigger_event',
]);
export type LogicActionType = z.infer<typeof LogicActionTypeSchema>;

export const LogicActionSchema = z.object({
  id: z.string().regex(STABLE_ID_REGEX),
  type: LogicActionTypeSchema,
  target: z.string().max(120).default(''),
  value: z.union([z.number().finite(), z.boolean(), z.string().max(240)]).default(10),
});
export type LogicAction = z.infer<typeof LogicActionSchema>;

export const LogicRuleSchema = z.object({
  id: z.string().regex(STABLE_ID_REGEX),
  nameTh: z.string().min(1).max(140),
  enabled: z.boolean().default(true),
  eventType: LogicEventTypeSchema,
  eventTag: z.string().max(60).default(''),
  conditions: z.array(LogicConditionSchema).default([]),
  actions: z.array(LogicActionSchema).min(1),
  nodeLayout: z
    .object({
      x: z.number().finite().default(40),
      y: z.number().finite().default(40),
    })
    .optional(),
});
export type LogicRule = z.infer<typeof LogicRuleSchema>;

export const VisualLogicSchema = z.object({
  variables: z.array(LogicVariableSchema).default([]),
  rules: z.array(LogicRuleSchema).default([]),
});
export type VisualLogicProject = z.infer<typeof VisualLogicSchema>;

export const UiWidgetSchema = z.object({
  id: z.string().regex(STABLE_ID_REGEX),
  type: z.enum(['text', 'button', 'progress_bar', 'panel']).default('text'),
  labelTh: z.string().min(1).max(120),
  xPercent: z.number().min(0).max(95).default(4),
  yPercent: z.number().min(0).max(95).default(4),
  widthPx: z.number().int().min(40).max(600).default(160),
  heightPx: z.number().int().min(24).max(300).default(38),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#F8FAFC'),
  bgColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#121629'),
  bindingKey: z.enum(['', 'hp', 'score', 'gold', 'level', 'scene', 'enemies']).default(''),
  onClickEventTag: z.string().max(60).default(''),
  visible: z.boolean().default(true),
});
export type UiWidget = z.infer<typeof UiWidgetSchema>;

export const UiScreenSchema = z.object({
  id: z.string().regex(STABLE_ID_REGEX),
  nameTh: z.string().min(1).max(80),
  kind: z.enum(['hud', 'main_menu', 'pause', 'result']).default('hud'),
  widgets: z.array(UiWidgetSchema).default([]),
});
export type UiScreen = z.infer<typeof UiScreenSchema>;

export const UiLayoutSchema = z.object({
  screens: z.array(UiScreenSchema).default([]),
});
export type UiLayoutProject = z.infer<typeof UiLayoutSchema>;

export const CharacterDefSchema = z.object({
  id: z.string().regex(STABLE_ID_REGEX),
  nameTh: z.string().min(1).max(120),
  role: z.enum(['player', 'npc', 'enemy', 'pet']).default('npc'),
  dimension: DimensionSchema.default('2D'),
  visualUrl: z.string().max(260).default('/builtin-assets/fantasy_npc_elder.png'),
  colorTint: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#FFFFFF'),
  scale: z.number().min(0.2).max(5).default(1),
  moveSpeed: z.number().min(0).max(600).default(140),
  maxHp: z.number().int().min(1).max(9999).default(5),
  behavior: z.enum(['controlled', 'patrol', 'follow_player', 'idle', 'guard']).default('idle'),
  dialogueTh: z.string().max(300).default('สวัสดีนักผจญภัย!'),
});
export type CharacterDef = z.infer<typeof CharacterDefSchema>;

export const ProjectSettingsSchema = z.object({
  defaultLocale: z.enum(['th', 'en']).default('th'),
  preferredEditorMode: z.enum(['easy', 'advanced']).default('easy'),
  multiplayerMode: MultiplayerModeSchema.default('singleplayer'),
  targetPlatforms: z.array(PlatformTargetSchema).min(1).default(['web']),
  targetResolution: z
    .object({
      width: z.number().int().min(320).max(7680).default(1280),
      height: z.number().int().min(240).max(4320).default(720),
    })
    .default({ width: 1280, height: 720 }),
  qualityTier: z.enum(['auto', 'low', 'medium', 'high']).default('auto'),
  graphicsPreset: z.enum(['auto', 'low', 'medium', 'high', 'ultra', 'custom']).optional(),
});
export type ProjectSettings = z.infer<typeof ProjectSettingsSchema>;

export const ProjectSchema = z.object({
  schemaVersion: z.literal(7),
  id: z.string().regex(STABLE_ID_REGEX),
  slug: z.string().min(1).max(100),
  name: z.string().min(1).max(120),
  description: z.string().max(1000).default(''),
  dimension: DimensionSchema,
  genre: z.string().min(1).max(60).default('Adventure'),
  templateId: z.string().min(1).max(60).default('tpl_empty_2d'),
  version: z.string().min(1).max(32).default('0.7.0'),
  thumbnailColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#A855F7'),
  createdAt: z.string(),
  updatedAt: z.string(),
  activeSceneId: z.string().regex(STABLE_ID_REGEX),
  startSceneId: z.string().regex(STABLE_ID_REGEX).optional(),
  settings: ProjectSettingsSchema,
  scenes: z.array(SceneDefinitionSchema).min(1),
  assets: z.array(AssetReferenceSchema).default([]),
  modules: z.array(ModuleAttachmentSchema).default([]),
  dataTables: DataTablesSchema.default({ items: [], shops: [], quests: [], npcs: [], pets: [], recipes: [] }),
  visualLogic: VisualLogicSchema.default({ variables: [], rules: [] }),
  uiLayout: UiLayoutSchema.default({ screens: [] }),
  characters: z.array(CharacterDefSchema).default([]),
  vfxEffects: z
    .array(
      z.object({
        id: z.string().min(1).max(100),
        name: z.string().min(1).max(120),
        nameTh: z.string().max(120).default(''),
        presetId: z.string().min(1).max(100),
        projectJson: z.string().max(120000),
        updatedAt: z.string(),
      })
    )
    .default([]),
});
export type GameProject = z.infer<typeof ProjectSchema>;

export interface DataTableIntegrityIssue {
  table: 'shops' | 'quests' | 'npcs' | 'recipes';
  recordId: string;
  missingRefId: string;
  reasonTh: string;
}

export function validateProjectDataTables(project: GameProject): DataTableIntegrityIssue[] {
  const issues: DataTableIntegrityIssue[] = [];
  const itemIds = new Set(project.dataTables.items.map((i) => i.id));
  const questIds = new Set(project.dataTables.quests.map((q) => q.id));

  for (const s of project.dataTables.shops) {
    if (!itemIds.has(s.itemId)) {
      issues.push({
        table: 'shops',
        recordId: s.id,
        missingRefId: s.itemId,
        reasonTh: `รายการร้านค้าอ้างอิง Item ID (${s.itemId}) ที่ไม่มีอยู่ในตารางไอเท็ม`,
      });
    }
  }
  for (const q of project.dataTables.quests) {
    if (q.rewardItemId && !itemIds.has(q.rewardItemId)) {
      issues.push({
        table: 'quests',
        recordId: q.id,
        missingRefId: q.rewardItemId,
        reasonTh: `ภารกิจ "${q.titleTh}" อ้างอิงไอเท็มรางวัล (${q.rewardItemId}) ที่ไม่มีอยู่`,
      });
    }
  }
  for (const n of project.dataTables.npcs) {
    if (n.questId && !questIds.has(n.questId)) {
      issues.push({
        table: 'npcs',
        recordId: n.id,
        missingRefId: n.questId,
        reasonTh: `NPC "${n.nameTh}" อ้างอิงภารกิจ (${n.questId}) ที่ไม่มีอยู่`,
      });
    }
  }
  for (const r of project.dataTables.recipes) {
    if (!itemIds.has(r.inputItemId)) {
      issues.push({
        table: 'recipes',
        recordId: r.id,
        missingRefId: r.inputItemId,
        reasonTh: `สูตรคราฟต์ "${r.nameTh}" อ้างอิงวัตถุดิบ (${r.inputItemId}) ที่ไม่มีอยู่`,
      });
    }
    if (!itemIds.has(r.outputItemId)) {
      issues.push({
        table: 'recipes',
        recordId: r.id,
        missingRefId: r.outputItemId,
        reasonTh: `สูตรคราฟต์ "${r.nameTh}" อ้างอิงผลลัพธ์ (${r.outputItemId}) ที่ไม่มีอยู่`,
      });
    }
  }
  return issues;
}

export interface DanglingSceneReference {
  sceneId: string;
  sceneName: string;
  entityId: string | null;
  entityName: string | null;
  missingSceneId: string;
  reasonTh: string;
}

export function findDanglingSceneReferences(project: GameProject): DanglingSceneReference[] {
  const validIds = new Set(project.scenes.map((s) => s.id));
  const issues: DanglingSceneReference[] = [];
  if (project.startSceneId && !validIds.has(project.startSceneId)) {
    issues.push({
      sceneId: project.activeSceneId,
      sceneName: 'Project Root',
      entityId: null,
      entityName: null,
      missingSceneId: project.startSceneId,
      reasonTh: `Start Scene ID (${project.startSceneId}) ไม่พบในรายการฉาก`,
    });
  }
  if (!validIds.has(project.activeSceneId)) {
    issues.push({
      sceneId: project.activeSceneId,
      sceneName: 'Project Root',
      entityId: null,
      entityName: null,
      missingSceneId: project.activeSceneId,
      reasonTh: `Active Scene ID (${project.activeSceneId}) ไม่พบในรายการฉาก`,
    });
  }
  for (const scene of project.scenes) {
    for (const ent of scene.entities) {
      const targetId = ent.components.sceneTransition?.targetSceneId;
      if (targetId && !validIds.has(targetId)) {
        issues.push({
          sceneId: scene.id,
          sceneName: scene.name,
          entityId: ent.id,
          entityName: ent.name,
          missingSceneId: targetId,
          reasonTh: `วัตถุ "${ent.name}" ในฉาก "${scene.name}" อ้างอิงไปยังฉากที่ไม่มีอยู่ (${targetId})`,
        });
      }
    }
  }
  return issues;
}

export interface ProjectTemplateInfo {
  id: string;
  nameTh: string;
  nameEn: string;
  descriptionTh: string;
  descriptionEn: string;
  defaultDimension: GameDimension;
  genre: string;
  thumbnailColor: string;
  defaultPlatforms: PlatformTarget[];
  recommendedV02?: boolean;
  recommendedV03?: boolean;
  recommendedV04?: boolean;
}

export const STARTER_TEMPLATES: ProjectTemplateInfo[] = [
  {
    id: 'tpl_fantasy_village_3d',
    nameTh: '3D Template A — Fantasy Village Adventure',
    nameEn: '3D Template A — Fantasy Village Adventure',
    descriptionTh: 'หมู่บ้านแฟนตาซี 3 มิติ พร้อมบ้าน ร้านค้า สะพาน แม่น้ำ ต้นไม้ ภูเขา NPC คริสตัล และแท่นชัยชนะ',
    descriptionEn: '3D Fantasy Village with cottages, shop, bridge, river, trees, mountains, NPC, crystals & win portal.',
    defaultDimension: '3D',
    genre: 'Fantasy Adventure 3D',
    thumbnailColor: '#A855F7',
    defaultPlatforms: ['web'],
    recommendedV03: true,
  },
  {
    id: 'tpl_crystal_mining_3d',
    nameTh: '3D Template B — Crystal Mining Simulator',
    nameEn: '3D Template B — Crystal Mining Simulator',
    descriptionTh: 'เหมืองคริสตัล 3 มิติ พร้อมรางรถแร่ โคมไฟส่องสว่าง ระบบขุดคริสตัลปรับค่าได้ และคะแนนเป้าหมาย',
    descriptionEn: '3D Crystal Mine with minecart, rails, lanterns, configurable mining crystals & score goal.',
    defaultDimension: '3D',
    genre: 'Mining Simulator 3D',
    thumbnailColor: '#06B6D4',
    defaultPlatforms: ['web'],
    recommendedV03: true,
  },
  {
    id: 'tpl_empty_3d',
    nameTh: 'โปรเจกต์ 3D ว่าง (Empty 3D Project)',
    nameEn: 'Empty 3D Project',
    descriptionTh: 'ฉาก 3 มิติเปล่าพร้อมพื้นและแสงหลัก เริ่มวางโมเดล 3D และสร้างเกมได้เอง',
    descriptionEn: 'Clean 3D scene with ground plane and sun light ready for custom building.',
    defaultDimension: '3D',
    genre: 'Custom 3D',
    thumbnailColor: '#6366F1',
    defaultPlatforms: ['web'],
    recommendedV03: true,
  },
  {
    id: 'tpl_fantasy_adventure_2d',
    nameTh: '2D Template A — Fantasy Adventure 2D',
    nameEn: '2D Template A — Fantasy Adventure 2D',
    descriptionTh: 'หมู่บ้านแฟนตาซีมุมมองด้านบน เดิน 4 ทิศทาง เก็บเหรียญ คุย NPC และเข้าแท่นชัยชนะ',
    descriptionEn: 'Top-down fantasy village with 4-way movement, coins, collision, camera follow & win shrine.',
    defaultDimension: '2D',
    genre: 'Fantasy RPG 2D',
    thumbnailColor: '#22C55E',
    defaultPlatforms: ['web'],
    recommendedV02: true,
  },
  {
    id: 'tpl_crystal_platformer_2d',
    nameTh: '2D Template B — Crystal Platformer',
    nameEn: '2D Template B — Crystal Platformer',
    descriptionTh: 'เกมเดินกระโดดด้านข้าง เก็บคริสตัล หลบหนามและสไลม์ มี HP หัวใจ และธงเส้นชัย',
    descriptionEn: 'Side-scrolling platformer with running, jumping, crystals, hazards, HP hearts & goal beacon.',
    defaultDimension: '2D',
    genre: 'Platformer 2D',
    thumbnailColor: '#3B82F6',
    defaultPlatforms: ['web'],
    recommendedV02: true,
  },
  {
    id: 'tpl_3d_modular_world',
    nameTh: '3D World Studio — เนินเขาและหมู่บ้านโมดูลาร์',
    nameEn: '3D World Studio — Modular Terrain & Village',
    descriptionTh: 'โลก 3 มิติพร้อมภูมิประเทศแบบ Heightmap, ท้องฟ้า, ต้นไม้, บ้าน และคริสตัล พร้อมปรับแต่งใน World Studio',
    descriptionEn: '3D terrain heightmap world with sky atmosphere, modular props, and World Studio support.',
    defaultDimension: '3D',
    genre: 'Open World 3D',
    thumbnailColor: '#10B981',
    defaultPlatforms: ['web'],
    recommendedV04: true,
  },
  {
    id: 'tpl_2d_forest_tilemap',
    nameTh: '2D World Studio — แผนที่ป่า Tilemap',
    nameEn: '2D World Studio — Forest Tilemap',
    descriptionTh: 'ฉาก 2D แบบ Tilemap วาดพื้นหญ้า ทางเดิน สะพาน และแม่น้ำ พร้อมจุดเกิดและเหรียญ',
    descriptionEn: '2D Tilemap forest world with grass, dirt paths, river, bridge, player & coins.',
    defaultDimension: '2D',
    genre: 'Tilemap Adventure 2D',
    thumbnailColor: '#14B8A6',
    defaultPlatforms: ['web'],
    recommendedV04: true,
  },
  {
    id: 'tpl_v13_sky_runner_2d',
    nameTh: '2D ตัวอย่าง V1.3 — Sky Ruins Runner',
    nameEn: '2D Sample V1.3 — Sky Ruins Runner',
    descriptionTh: 'เกมวิ่งกระโดดบนซากวิหารลอยฟ้า 2D เก็บคริสตัล หลบหนามและสไลม์ มีเสียงเอฟเฟกต์ CC0 และธงเส้นชัย',
    descriptionEn: 'Side-scrolling 2D sky ruins platformer with coins, slime patrol, spikes, CC0 SFX & goal flag.',
    defaultDimension: '2D',
    genre: 'Platformer 2D',
    thumbnailColor: '#38BDF8',
    defaultPlatforms: ['web'],
    recommendedV02: true,
  },
  {
    id: 'tpl_v13_lantern_town_25d',
    nameTh: '2.5D ตัวอย่าง V1.3 — Lantern Town Quest',
    nameEn: '2.5D Sample V1.3 — Lantern Town Quest',
    descriptionTh: 'เมืองโคมไฟ 2.5D มุมมอง Isometric พร้อมตารางเพชร Y-Sorting เดินหน้า-หลังบ้านและต้นไม้ได้จริง',
    descriptionEn: '2.5D Isometric town quest with diamond grid, Y-sorted buildings/trees & footprint colliders.',
    defaultDimension: '2.5D',
    genre: 'Isometric Quest 2.5D',
    thumbnailColor: '#F59E0B',
    defaultPlatforms: ['web'],
  },
  {
    id: 'tpl_v13_crystal_citadel_3d',
    nameTh: '3D ตัวอย่าง V1.3 — Crystal Citadel',
    nameEn: '3D Sample V1.3 — Crystal Citadel',
    descriptionTh: 'ป้อมคริสตัล 3D พร้อมภูมิประเทศ Heightmap บ้าน ตลาด บ่อน้ำ โคมไฟ ต้นสน คริสตัล และประตูชัยชนะ',
    descriptionEn: '3D terrain citadel with cottages, market stall, well, lanterns, pines, crystals & victory portal.',
    defaultDimension: '3D',
    genre: 'Adventure 3D',
    thumbnailColor: '#C084FC',
    defaultPlatforms: ['web'],
    recommendedV03: true,
  },
  {
    id: 'tpl_empty_2d',
    nameTh: 'โปรเจกต์ 2D ว่าง (Empty 2D Project)',
    nameEn: 'Empty 2D Project',
    descriptionTh: 'เริ่มสร้างเกม 2D ด้วยตัวเองตั้งแต่ต้น ลากวางภาพและตั้งค่า Component อิสระ',
    descriptionEn: 'Blank 2D canvas ready for custom sprites, physics, and components.',
    defaultDimension: '2D',
    genre: 'Custom 2D',
    thumbnailColor: '#0EA5E9',
    defaultPlatforms: ['web'],
    recommendedV02: true,
  },
];

function slugifyName(name: string): string {
  const ascii = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return ascii || `project-${crypto.randomUUID().slice(0, 6)}`;
}

function makeEntity(partial: Partial<SceneEntity> & Pick<SceneEntity, 'name' | 'kind'>): SceneEntity {
  return {
    id: makeStableId('ent'),
    tag: 'Objects',
    visible: true,
    locked: false,
    color: '#3B82F6',
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    width: 48,
    height: 48,
    zIndex: 10,
    groupId: null,
    parentId: null,
    components: {},
    properties: {},
    ...partial,
  };
}

function buildFantasyAdventureScene(sceneId: string): SceneDefinition {
  const grpWorld = makeStableId('grp');
  const grpActors = makeStableId('grp');
  const grpItems = makeStableId('grp');

  const entities: SceneEntity[] = [
    makeEntity({
      name: 'Grass_Meadow_BG',
      kind: 'background',
      tag: 'Background',
      color: '#22C55E',
      position: { x: 640, y: 400, z: 0 },
      width: 1280,
      height: 800,
      zIndex: 0,
      locked: true,
      groupId: grpWorld,
      components: {
        spriteRenderer: {
          assetId: 'ast_builtin_grass_bg',
          textureUrl: '/builtin-assets/fantasy_grass_bg.png',
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: true,
          isSpriteSheet: false,
          frameRate: 8,
        },
      },
    }),
    makeEntity({
      name: 'Village_Road_Main',
      kind: 'tile',
      tag: 'Environment',
      color: '#A68D71',
      position: { x: 640, y: 420, z: 0 },
      width: 880,
      height: 80,
      zIndex: 2,
      groupId: grpWorld,
      components: {
        spriteRenderer: {
          assetId: 'ast_builtin_path_tile',
          textureUrl: '/builtin-assets/fantasy_path_tile.png',
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: true,
          isSpriteSheet: false,
          frameRate: 8,
        },
      },
    }),
    makeEntity({
      name: 'Cottage_West',
      kind: 'sprite',
      tag: 'Buildings',
      color: '#EF4444',
      position: { x: 260, y: 230, z: 0 },
      width: 128,
      height: 128,
      zIndex: 8,
      groupId: grpWorld,
      components: {
        spriteRenderer: {
          assetId: 'ast_builtin_house',
          textureUrl: '/builtin-assets/fantasy_house.png',
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: false,
          isSpriteSheet: false,
          frameRate: 8,
        },
        collider: { shape: 'box', isTrigger: false },
        physicsBody: { bodyType: 'static', useGravity: false, bounce: 0, drag: 0, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
      },
    }),
    makeEntity({
      name: 'Cottage_East',
      kind: 'sprite',
      tag: 'Buildings',
      color: '#EF4444',
      position: { x: 960, y: 220, z: 0 },
      width: 128,
      height: 128,
      zIndex: 8,
      groupId: grpWorld,
      components: {
        spriteRenderer: {
          assetId: 'ast_builtin_house',
          textureUrl: '/builtin-assets/fantasy_house.png',
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: false,
          isSpriteSheet: false,
          frameRate: 8,
        },
        collider: { shape: 'box', isTrigger: false },
        physicsBody: { bodyType: 'static', useGravity: false, bounce: 0, drag: 0, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
      },
    }),
    makeEntity({
      name: 'Oak_Tree_North',
      kind: 'sprite',
      tag: 'Nature',
      color: '#16A34A',
      position: { x: 520, y: 170, z: 0 },
      width: 96,
      height: 112,
      zIndex: 9,
      groupId: grpWorld,
      components: {
        spriteRenderer: {
          assetId: 'ast_builtin_tree',
          textureUrl: '/builtin-assets/fantasy_tree.png',
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: false,
          isSpriteSheet: false,
          frameRate: 8,
        },
        collider: { shape: 'box', isTrigger: false },
        physicsBody: { bodyType: 'static', useGravity: false, bounce: 0, drag: 0, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
      },
    }),
    makeEntity({
      name: 'Oak_Tree_South',
      kind: 'sprite',
      tag: 'Nature',
      color: '#16A34A',
      position: { x: 340, y: 610, z: 0 },
      width: 96,
      height: 112,
      zIndex: 9,
      groupId: grpWorld,
      components: {
        spriteRenderer: {
          assetId: 'ast_builtin_tree',
          textureUrl: '/builtin-assets/fantasy_tree.png',
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: false,
          isSpriteSheet: false,
          frameRate: 8,
        },
        collider: { shape: 'box', isTrigger: false },
        physicsBody: { bodyType: 'static', useGravity: false, bounce: 0, drag: 0, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
      },
    }),
    makeEntity({
      name: 'Mossy_Boulder',
      kind: 'sprite',
      tag: 'Nature',
      color: '#64748B',
      position: { x: 740, y: 580, z: 0 },
      width: 64,
      height: 56,
      zIndex: 9,
      groupId: grpWorld,
      components: {
        spriteRenderer: {
          assetId: 'ast_builtin_rock',
          textureUrl: '/builtin-assets/fantasy_rock.png',
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: false,
          isSpriteSheet: false,
          frameRate: 8,
        },
        collider: { shape: 'box', isTrigger: false },
        physicsBody: { bodyType: 'static', useGravity: false, bounce: 0, drag: 0, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
      },
    }),
    makeEntity({
      name: 'Village_Elder',
      kind: 'npc',
      tag: 'NPCs',
      color: '#A855F7',
      position: { x: 380, y: 340, z: 0 },
      width: 64,
      height: 64,
      zIndex: 12,
      groupId: grpActors,
      components: {
        spriteRenderer: {
          assetId: 'ast_builtin_npc_elder',
          textureUrl: '/builtin-assets/fantasy_npc_elder.png',
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: false,
          isSpriteSheet: false,
          frameRate: 8,
        },
        collider: { shape: 'box', isTrigger: false },
        physicsBody: { bodyType: 'static', useGravity: false, bounce: 0, drag: 0, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
      },
    }),
    makeEntity({
      name: 'Fantasy_Hero',
      kind: 'player',
      tag: 'Player',
      color: '#3B82F6',
      position: { x: 220, y: 420, z: 0 },
      width: 64,
      height: 64,
      zIndex: 20,
      groupId: grpActors,
      components: {
        spriteRenderer: {
          assetId: 'ast_builtin_fantasy_hero',
          textureUrl: '/builtin-assets/fantasy_hero_sheet.png',
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: false,
          isSpriteSheet: true,
          frameWidth: 64,
          frameHeight: 64,
          frameRate: 8,
        },
        collider: { shape: 'box', isTrigger: false, width: 42, height: 48 },
        physicsBody: { bodyType: 'dynamic', useGravity: false, bounce: 0, drag: 400, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
        playerController: { controlScheme: 'topdown_4way', moveSpeed: 240, runMultiplier: 1.45, jumpForce: 0 },
        cameraFollow: { enabled: true, lerp: 0.14 },
        health: { current: 3, max: 3, invulnerableMs: 800 },
        score: { initialScore: 0, labelTh: 'คะแนนเหรียญ' },
      },
    }),
    ...[
      [340, 420],
      [480, 420],
      [620, 420],
      [760, 420],
      [900, 420],
    ].map(([cx, cy], idx) =>
      makeEntity({
        name: `Gold_Coin_${idx + 1}`,
        kind: 'coin',
        tag: 'Collectibles',
        color: '#F59E0B',
        position: { x: cx, y: cy, z: 0 },
        width: 32,
        height: 32,
        zIndex: 15,
        groupId: grpItems,
        components: {
          spriteRenderer: {
            assetId: 'ast_builtin_coin',
            textureUrl: '/builtin-assets/fantasy_coin_sheet.png',
            tint: '#FFFFFF',
            opacity: 1,
            flipX: false,
            flipY: false,
            tileRepeat: false,
            isSpriteSheet: true,
            frameWidth: 32,
            frameHeight: 32,
            frameRate: 8,
          },
          collider: { shape: 'circle', isTrigger: true },
          collectible: { points: 10, healAmount: 0, requiredForWin: true },
        },
      })
    ),
    makeEntity({
      name: 'Victory_Shrine',
      kind: 'trigger_zone',
      tag: 'Objective',
      color: '#22D3EE',
      position: { x: 1060, y: 420, z: 0 },
      width: 80,
      height: 80,
      zIndex: 14,
      groupId: grpItems,
      components: {
        spriteRenderer: {
          assetId: 'ast_builtin_portal',
          textureUrl: '/builtin-assets/fantasy_portal.png',
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: false,
          isSpriteSheet: false,
          frameRate: 8,
        },
        collider: { shape: 'circle', isTrigger: true },
        winCondition: {
          rule: 'collect_all',
          targetScore: 50,
          winMessageTh: 'พิชิตหมู่บ้านแฟนตาซีสำเร็จ! เก็บเหรียญครบแล้ว',
        },
      },
    }),
    makeEntity({
      name: 'Quest_Sign_Text',
      kind: 'text',
      tag: 'UI',
      color: '#F8FAFC',
      position: { x: 380, y: 280, z: 0 },
      width: 240,
      height: 32,
      zIndex: 25,
      groupId: grpWorld,
      components: {
        textRenderer: {
          text: 'เก็บเหรียญให้ครบแล้วไปที่แท่นวาร์ป!',
          fontSize: 16,
          color: '#FEF08A',
        },
      },
    }),
  ];

  return {
    id: sceneId,
    name: 'FantasyVillage2D',
    dimension: '2D',
    ambientColor: '#1E293B',
    backgroundColor: '#244F32',
    worldWidth: 1280,
    worldHeight: 800,
    gridSize: 32,
    snapToGrid: true,
    showGrid: true,
    gravity: 0,
    groups: [
      { id: grpWorld, name: 'World & Buildings', visible: true, locked: false, collapsed: false },
      { id: grpActors, name: 'Player & NPCs', visible: true, locked: false, collapsed: false },
      { id: grpItems, name: 'Coins & Objective', visible: true, locked: false, collapsed: false },
    ],
    entities,
  };
}

function buildCrystalPlatformerScene(sceneId: string): SceneDefinition {
  const grpEnv = makeStableId('grp');
  const grpActors = makeStableId('grp');
  const grpGameplay = makeStableId('grp');

  const entities: SceneEntity[] = [
    makeEntity({
      name: 'Twilight_Sky_BG',
      kind: 'background',
      tag: 'Background',
      color: '#1E1B4B',
      position: { x: 800, y: 360, z: 0 },
      width: 1600,
      height: 720,
      zIndex: 0,
      locked: true,
      groupId: grpEnv,
      components: {
        spriteRenderer: {
          assetId: 'ast_builtin_crystal_sky',
          textureUrl: '/builtin-assets/crystal_sky_bg.png',
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: false,
          isSpriteSheet: false,
          frameRate: 8,
        },
      },
    }),
    makeEntity({
      name: 'Ground_Left',
      kind: 'tile',
      tag: 'Ground',
      color: '#0EA5E9',
      position: { x: 320, y: 656, z: 0 },
      width: 640,
      height: 128,
      zIndex: 5,
      groupId: grpEnv,
      components: {
        spriteRenderer: {
          assetId: 'ast_builtin_crystal_ground',
          textureUrl: '/builtin-assets/crystal_ground_tile.png',
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: true,
          isSpriteSheet: false,
          frameRate: 8,
        },
        collider: { shape: 'box', isTrigger: false },
        physicsBody: { bodyType: 'static', useGravity: false, bounce: 0, drag: 0, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
      },
    }),
    makeEntity({
      name: 'Ground_Right',
      kind: 'tile',
      tag: 'Ground',
      color: '#0EA5E9',
      position: { x: 1180, y: 656, z: 0 },
      width: 840,
      height: 128,
      zIndex: 5,
      groupId: grpEnv,
      components: {
        spriteRenderer: {
          assetId: 'ast_builtin_crystal_ground',
          textureUrl: '/builtin-assets/crystal_ground_tile.png',
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: true,
          isSpriteSheet: false,
          frameRate: 8,
        },
        collider: { shape: 'box', isTrigger: false },
        physicsBody: { bodyType: 'static', useGravity: false, bounce: 0, drag: 0, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
      },
    }),
    ...[
      [340, 490],
      [680, 440],
      [960, 380],
    ].map(([px, py], i) =>
      makeEntity({
        name: `Rune_Platform_${i + 1}`,
        kind: 'platform',
        tag: 'Platforms',
        color: '#22D3EE',
        position: { x: px, y: py, z: 0 },
        width: 144,
        height: 36,
        zIndex: 8,
        groupId: grpEnv,
        components: {
          spriteRenderer: {
            assetId: 'ast_builtin_crystal_platform',
            textureUrl: '/builtin-assets/crystal_platform.png',
            tint: '#FFFFFF',
            opacity: 1,
            flipX: false,
            flipY: false,
            tileRepeat: false,
            isSpriteSheet: false,
            frameRate: 8,
          },
          collider: { shape: 'box', isTrigger: false },
          physicsBody: { bodyType: 'static', useGravity: false, bounce: 0, drag: 0, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
        },
      })
    ),
    makeEntity({
      name: 'Start_Pad',
      kind: 'spawn_point',
      tag: 'Gameplay',
      color: '#22D3EE',
      position: { x: 140, y: 580, z: 0 },
      width: 64,
      height: 24,
      zIndex: 9,
      groupId: grpActors,
      components: {
        spriteRenderer: {
          assetId: 'ast_builtin_crystal_spawn',
          textureUrl: '/builtin-assets/crystal_spawn_pad.png',
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: false,
          isSpriteSheet: false,
          frameRate: 8,
        },
      },
    }),
    makeEntity({
      name: 'Crystal_Hero',
      kind: 'player',
      tag: 'Player',
      color: '#A855F7',
      position: { x: 140, y: 530, z: 0 },
      width: 64,
      height: 64,
      zIndex: 20,
      groupId: grpActors,
      components: {
        spriteRenderer: {
          assetId: 'ast_builtin_crystal_hero',
          textureUrl: '/builtin-assets/crystal_hero_sheet.png',
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: false,
          isSpriteSheet: true,
          frameWidth: 64,
          frameHeight: 64,
          frameRate: 10,
        },
        collider: { shape: 'box', isTrigger: false, width: 38, height: 52 },
        physicsBody: { bodyType: 'dynamic', useGravity: true, bounce: 0.05, drag: 150, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
        playerController: { controlScheme: 'platformer_side', moveSpeed: 240, runMultiplier: 1.4, jumpForce: 510 },
        cameraFollow: { enabled: true, lerp: 0.15 },
        health: { current: 3, max: 3, invulnerableMs: 1100 },
        score: { initialScore: 0, labelTh: 'คะแนนคริสตัล' },
      },
    }),
    ...[
      [250, 550],
      [340, 440],
      [680, 390],
      [960, 330],
      [1220, 550],
    ].map(([cx, cy], idx) =>
      makeEntity({
        name: `Crystal_Gem_${idx + 1}`,
        kind: 'coin',
        tag: 'Collectibles',
        color: '#06B6D4',
        position: { x: cx, y: cy, z: 0 },
        width: 36,
        height: 36,
        zIndex: 15,
        groupId: grpGameplay,
        components: {
          spriteRenderer: {
            assetId: 'ast_builtin_crystal_gem',
            textureUrl: '/builtin-assets/crystal_gem_sheet.png',
            tint: '#FFFFFF',
            opacity: 1,
            flipX: false,
            flipY: false,
            tileRepeat: false,
            isSpriteSheet: true,
            frameWidth: 36,
            frameHeight: 36,
            frameRate: 8,
          },
          collider: { shape: 'circle', isTrigger: true },
          collectible: { points: 25, healAmount: 0, requiredForWin: false },
        },
      })
    ),
    makeEntity({
      name: 'Obsidian_Spikes',
      kind: 'enemy',
      tag: 'Hazards',
      color: '#EF4444',
      position: { x: 520, y: 574, z: 0 },
      width: 48,
      height: 36,
      zIndex: 14,
      groupId: grpGameplay,
      components: {
        spriteRenderer: {
          assetId: 'ast_builtin_crystal_spike',
          textureUrl: '/builtin-assets/crystal_spike.png',
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: false,
          isSpriteSheet: false,
          frameRate: 8,
        },
        collider: { shape: 'box', isTrigger: true },
        damage: { amount: 1, knockback: 220, respawnOnHit: false },
      },
    }),
    makeEntity({
      name: 'Crystal_Slime',
      kind: 'enemy',
      tag: 'Enemies',
      color: '#F43F5E',
      position: { x: 1020, y: 568, z: 0 },
      width: 56,
      height: 48,
      zIndex: 16,
      groupId: grpActors,
      components: {
        spriteRenderer: {
          assetId: 'ast_builtin_crystal_slime',
          textureUrl: '/builtin-assets/crystal_slime_enemy.png',
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: false,
          isSpriteSheet: false,
          frameRate: 8,
        },
        collider: { shape: 'box', isTrigger: true },
        physicsBody: { bodyType: 'kinematic', useGravity: false, bounce: 0, drag: 0, collideWorldBounds: true, patrolDistance: 130, patrolSpeed: 75 },
        damage: { amount: 1, knockback: 240, respawnOnHit: false },
      },
    }),
    makeEntity({
      name: 'Ruby_Heart',
      kind: 'item',
      tag: 'Items',
      color: '#EF4444',
      position: { x: 960, y: 290, z: 0 },
      width: 36,
      height: 36,
      zIndex: 15,
      groupId: grpGameplay,
      components: {
        spriteRenderer: {
          assetId: 'ast_builtin_crystal_heart',
          textureUrl: '/builtin-assets/crystal_heart.png',
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: false,
          isSpriteSheet: false,
          frameRate: 8,
        },
        collider: { shape: 'circle', isTrigger: true },
        collectible: { points: 10, healAmount: 1, requiredForWin: false },
      },
    }),
    makeEntity({
      name: 'Crystal_Goal_Flag',
      kind: 'trigger_zone',
      tag: 'Objective',
      color: '#22C55E',
      position: { x: 1460, y: 544, z: 0 },
      width: 64,
      height: 96,
      zIndex: 15,
      groupId: grpGameplay,
      components: {
        spriteRenderer: {
          assetId: 'ast_builtin_crystal_goal',
          textureUrl: '/builtin-assets/crystal_flag_goal.png',
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: false,
          isSpriteSheet: false,
          frameRate: 8,
        },
        collider: { shape: 'box', isTrigger: true },
        winCondition: {
          rule: 'reach_trigger',
          targetScore: 0,
          winMessageTh: 'ยอดเยี่ยม! คุณผ่านด่าน Crystal Platformer สำเร็จ',
        },
      },
    }),
  ];

  return {
    id: sceneId,
    name: 'CrystalCaverns',
    dimension: '2D',
    ambientColor: '#1E1B4B',
    backgroundColor: '#0F172A',
    worldWidth: 1600,
    worldHeight: 720,
    gridSize: 32,
    snapToGrid: true,
    showGrid: true,
    gravity: 980,
    groups: [
      { id: grpEnv, name: 'Sky & Platforms', visible: true, locked: false, collapsed: false },
      { id: grpActors, name: 'Hero & Enemies', visible: true, locked: false, collapsed: false },
      { id: grpGameplay, name: 'Crystals & Hazards', visible: true, locked: false, collapsed: false },
    ],
    entities,
  };
}

function buildFantasyVillage3DScene(sceneId: string): SceneDefinition {
  const grpEnv = makeStableId('grp');
  const grpActors = makeStableId('grp');
  const grpItems = makeStableId('grp');

  const entities: SceneEntity[] = [
    makeEntity({
      name: 'Meadow_Ground',
      kind: 'terrain',
      tag: 'Environment',
      color: '#22C55E',
      position: { x: 0, y: -0.25, z: 0 },
      scale: { x: 70, y: 0.5, z: 70 },
      groupId: grpEnv,
      locked: true,
      components: {
        meshRenderer: { primitive: 'box', castShadow: false, receiveShadow: true },
        material3d: { color: '#2F6F44', metalness: 0.05, roughness: 0.9, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
        collider3d: { shape: 'box', isTrigger: false, size: { x: 70, y: 0.5, z: 70 }, radius: 1, height: 1 },
        rigidbody3d: { bodyType: 'static', mass: 1, useGravity: false, friction: 0.8, restitution: 0, lockRotations: true },
      },
    }),
    makeEntity({
      name: 'Village_Road_Path',
      kind: 'prop',
      tag: 'Environment',
      color: '#A68D71',
      position: { x: 0, y: 0.02, z: 0 },
      scale: { x: 3.6, y: 0.08, z: 38 },
      groupId: grpEnv,
      components: {
        meshRenderer: { primitive: 'box', castShadow: false, receiveShadow: true },
        material3d: { color: '#9C8265', metalness: 0.05, roughness: 0.92, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
      },
    }),
    makeEntity({
      name: 'Cottage_West_3D',
      kind: 'mesh_3d',
      tag: 'Buildings',
      color: '#EF4444',
      position: { x: -8, y: 0, z: -4 },
      rotation: { x: 0, y: 35, z: 0 },
      groupId: grpEnv,
      components: {
        meshRenderer: { assetId: 'ast3d_fantasy_cottage', modelUrl: '/builtin-models/fantasy_cottage.glb', castShadow: true, receiveShadow: true },
        collider3d: { shape: 'box', isTrigger: false, size: { x: 4.2, y: 3.6, z: 4.2 }, radius: 2, height: 3.6 },
        rigidbody3d: { bodyType: 'static', mass: 1, useGravity: false, friction: 0.6, restitution: 0, lockRotations: true },
      },
    }),
    makeEntity({
      name: 'Market_Shop_3D',
      kind: 'mesh_3d',
      tag: 'Buildings',
      color: '#F59E0B',
      position: { x: 8, y: 0, z: -5 },
      rotation: { x: 0, y: -30, z: 0 },
      groupId: grpEnv,
      components: {
        meshRenderer: { assetId: 'ast3d_market_shop', modelUrl: '/builtin-models/market_shop_stall.glb', castShadow: true, receiveShadow: true },
        collider3d: { shape: 'box', isTrigger: false, size: { x: 3.4, y: 2.8, z: 2.6 }, radius: 1.5, height: 2.8 },
        rigidbody3d: { bodyType: 'static', mass: 1, useGravity: false, friction: 0.6, restitution: 0, lockRotations: true },
      },
    }),
    makeEntity({
      name: 'Arch_Bridge_3D',
      kind: 'mesh_3d',
      tag: 'Buildings',
      color: '#94A3B8',
      position: { x: 0, y: 0.1, z: -12 },
      groupId: grpEnv,
      components: {
        meshRenderer: { assetId: 'ast3d_arch_bridge', modelUrl: '/builtin-models/arch_bridge_3d.glb', castShadow: true, receiveShadow: true },
        collider3d: { shape: 'box', isTrigger: false, size: { x: 3.6, y: 0.6, z: 6.5 }, radius: 1.5, height: 0.6 },
        rigidbody3d: { bodyType: 'static', mass: 1, useGravity: false, friction: 0.7, restitution: 0, lockRotations: true },
      },
    }),
    makeEntity({
      name: 'Stone_Well_3D',
      kind: 'mesh_3d',
      tag: 'Props',
      color: '#64748B',
      position: { x: 4.5, y: 0, z: 3 },
      groupId: grpEnv,
      components: {
        meshRenderer: { assetId: 'ast3d_stone_well', modelUrl: '/builtin-models/stone_well_3d.glb', castShadow: true, receiveShadow: true },
        collider3d: { shape: 'capsule', isTrigger: false, size: { x: 1.6, y: 1.8, z: 1.6 }, radius: 0.9, height: 1.8 },
        rigidbody3d: { bodyType: 'static', mass: 1, useGravity: false, friction: 0.6, restitution: 0, lockRotations: true },
      },
    }),
    ...[
      [-12, 0, 5, 'ast3d_oak_tree', '/builtin-models/oak_tree_3d.glb'],
      [11, 0, 6, 'ast3d_oak_tree', '/builtin-models/oak_tree_3d.glb'],
      [-15, 0, -14, 'ast3d_pine_tree', '/builtin-models/pine_tree_3d.glb'],
      [15, 0, -15, 'ast3d_pine_tree', '/builtin-models/pine_tree_3d.glb'],
      [-22, 0, -24, 'ast3d_mountain_peak', '/builtin-models/mountain_peak_3d.glb'],
      [20, 0, -26, 'ast3d_mountain_peak', '/builtin-models/mountain_peak_3d.glb'],
      [-5, 0, 6, 'ast3d_mossy_boulder', '/builtin-models/mossy_boulder_3d.glb'],
      [3.5, 0, -1.5, 'ast3d_street_lantern', '/builtin-models/street_lantern_3d.glb'],
    ].map(([x, y, z, assetId, modelUrl], idx) =>
      makeEntity({
        name: `Village_Prop_${idx + 1}`,
        kind: 'mesh_3d',
        tag: 'Environment',
        color: '#22C55E',
        position: { x: Number(x), y: Number(y), z: Number(z) },
        groupId: grpEnv,
        components: {
          meshRenderer: { assetId: String(assetId), modelUrl: String(modelUrl), castShadow: true, receiveShadow: true },
        },
      })
    ),
    makeEntity({
      name: 'Lantern_Warm_Light',
      kind: 'light_3d',
      tag: 'Lights',
      color: '#F59E0B',
      position: { x: 3.5, y: 2.8, z: -1.5 },
      groupId: grpEnv,
      components: {
        light3d: { lightType: 'point', color: '#FDE047', intensity: 4.5, distance: 18, castShadow: false },
      },
    }),
    makeEntity({
      name: 'Elder_NPC_3D',
      kind: 'npc',
      tag: 'NPCs',
      color: '#A855F7',
      position: { x: -3.2, y: 0, z: 2 },
      rotation: { x: 0, y: 25, z: 0 },
      groupId: grpActors,
      components: {
        meshRenderer: { assetId: 'ast3d_npc_villager', modelUrl: '/builtin-models/npc_villager_3d.glb', castShadow: true, receiveShadow: true },
        collider3d: { shape: 'capsule', isTrigger: false, size: { x: 0.9, y: 1.8, z: 0.9 }, radius: 0.45, height: 1.8 },
        rigidbody3d: { bodyType: 'static', mass: 1, useGravity: false, friction: 0.5, restitution: 0, lockRotations: true },
        interactable3d: { actionType: 'talk', hitsRequired: 1, rewardScore: 10, labelTh: 'สวัสดีผู้กล้า! เก็บคริสตัลให้ครบแล้วเข้าประตูมิติ', respawnSec: 0 },
      },
    }),
    makeEntity({
      name: 'Hero_Adventurer_3D',
      kind: 'player',
      tag: 'Player',
      color: '#3B82F6',
      position: { x: 0, y: 1.1, z: 9 },
      groupId: grpActors,
      components: {
        meshRenderer: { assetId: 'ast3d_hero_adventurer', modelUrl: '/builtin-models/hero_adventurer_3d.glb', castShadow: true, receiveShadow: true },
        collider3d: { shape: 'capsule', isTrigger: false, size: { x: 0.8, y: 1.7, z: 0.8 }, radius: 0.4, height: 1.7 },
        rigidbody3d: { bodyType: 'dynamic', mass: 1, useGravity: true, friction: 0.5, restitution: 0, lockRotations: true },
        characterController3d: { moveSpeed: 7, runMultiplier: 1.5, jumpForce: 7.8, cameraMode: 'third_person', interactRange: 3.5 },
        health: { current: 3, max: 3, invulnerableMs: 1000 },
        score: { initialScore: 0, labelTh: 'คะแนนหมู่บ้าน' },
      },
    }),
    ...[
      [0, 0.7, 5],
      [0, 0.7, 0],
      [0, 0.7, -5],
      [0, 0.9, -12],
    ].map(([cx, cy, cz], idx) =>
      makeEntity({
        name: `Village_Crystal_${idx + 1}`,
        kind: 'coin',
        tag: 'Collectibles',
        color: '#22D3EE',
        position: { x: cx, y: cy, z: cz },
        groupId: grpItems,
        components: {
          meshRenderer: { assetId: 'ast3d_crystal_cyan', modelUrl: '/builtin-models/crystal_cluster_cyan.glb', castShadow: true, receiveShadow: true },
          collider3d: { shape: 'sphere', isTrigger: true, size: { x: 1.2, y: 1.2, z: 1.2 }, radius: 0.8, height: 1.2 },
          collectible: { points: 25, healAmount: 0, requiredForWin: true },
        },
      })
    ),
    makeEntity({
      name: 'Victory_Portal_3D',
      kind: 'trigger_zone',
      tag: 'Objective',
      color: '#A855F7',
      position: { x: 0, y: 0, z: -19 },
      groupId: grpItems,
      components: {
        meshRenderer: { assetId: 'ast3d_victory_portal', modelUrl: '/builtin-models/victory_portal_arch.glb', castShadow: true, receiveShadow: true },
        collider3d: { shape: 'box', isTrigger: true, size: { x: 3.2, y: 3.4, z: 1.8 }, radius: 1.6, height: 3.4 },
        winCondition: { rule: 'collect_all', targetScore: 100, winMessageTh: 'ยอดเยี่ยม! คุณสำรวจหมู่บ้านแฟนตาซี 3D สำเร็จแล้ว' },
      },
    }),
  ];

  return {
    id: sceneId,
    name: 'FantasyVillage3D',
    dimension: '3D',
    ambientColor: '#1E293B',
    backgroundColor: '#0F172A',
    worldWidth: 100,
    worldHeight: 100,
    gridSize: 1,
    snapToGrid: true,
    showGrid: true,
    gravity: -9.81,
    environment3d: {
      skyColor: '#1E3A5F',
      horizonColor: '#0F172A',
      fogEnabled: true,
      fogColor: '#1E293B',
      fogNear: 28,
      fogFar: 95,
      ambientColor: '#CBD5E1',
      ambientIntensity: 0.75,
      sunColor: '#FEF3C7',
      sunIntensity: 1.5,
      sunPosition: { x: 22, y: 34, z: 18 },
      shadowsEnabled: true,
      waterEnabled: true,
      waterLevel: -0.05,
    },
    groups: [
      { id: grpEnv, name: 'Village & Nature', visible: true, locked: false, collapsed: false },
      { id: grpActors, name: 'Hero & NPCs', visible: true, locked: false, collapsed: false },
      { id: grpItems, name: 'Crystals & Portal', visible: true, locked: false, collapsed: false },
    ],
    entities,
  };
}

function buildCrystalMining3DScene(sceneId: string): SceneDefinition {
  const grpCavern = makeStableId('grp');
  const grpCrystals = makeStableId('grp');
  const grpMiner = makeStableId('grp');

  const entities: SceneEntity[] = [
    makeEntity({
      name: 'Cavern_Stone_Floor',
      kind: 'terrain',
      tag: 'Environment',
      color: '#334155',
      position: { x: 0, y: -0.25, z: 0 },
      scale: { x: 60, y: 0.5, z: 60 },
      groupId: grpCavern,
      locked: true,
      components: {
        meshRenderer: { primitive: 'box', castShadow: false, receiveShadow: true },
        material3d: { color: '#273043', metalness: 0.2, roughness: 0.85, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
        collider3d: { shape: 'box', isTrigger: false, size: { x: 60, y: 0.5, z: 60 }, radius: 1, height: 1 },
        rigidbody3d: { bodyType: 'static', mass: 1, useGravity: false, friction: 0.8, restitution: 0, lockRotations: true },
      },
    }),
    ...[0, -7, -14].map((z, idx) =>
      makeEntity({
        name: `Mine_Arch_${idx + 1}`,
        kind: 'mesh_3d',
        tag: 'Structures',
        color: '#78350F',
        position: { x: 0, y: 0, z },
        groupId: grpCavern,
        components: {
          meshRenderer: { assetId: 'ast3d_mine_arch', modelUrl: '/builtin-models/mine_support_arch.glb', castShadow: true, receiveShadow: true },
        },
      })
    ),
    ...[3, -3, -9, -15].map((z, idx) =>
      makeEntity({
        name: `Mine_Rail_${idx + 1}`,
        kind: 'mesh_3d',
        tag: 'Structures',
        color: '#64748B',
        position: { x: 0, y: 0.02, z },
        groupId: grpCavern,
        components: {
          meshRenderer: { assetId: 'ast3d_mine_rail', modelUrl: '/builtin-models/mine_rail_track.glb', castShadow: false, receiveShadow: true },
        },
      })
    ),
    makeEntity({
      name: 'Mine_Cart_Hero',
      kind: 'mesh_3d',
      tag: 'Props',
      color: '#475569',
      position: { x: 0, y: 0.1, z: -2 },
      groupId: grpCavern,
      components: {
        meshRenderer: { assetId: 'ast3d_mine_cart', modelUrl: '/builtin-models/mine_cart_3d.glb', castShadow: true, receiveShadow: true },
        collider3d: { shape: 'box', isTrigger: false, size: { x: 1.4, y: 1.1, z: 1.8 }, radius: 0.8, height: 1.1 },
        rigidbody3d: { bodyType: 'static', mass: 1, useGravity: false, friction: 0.6, restitution: 0, lockRotations: true },
      },
    }),
    makeEntity({
      name: 'Cavern_Lantern_Light',
      kind: 'light_3d',
      tag: 'Lights',
      color: '#22D3EE',
      position: { x: 0, y: 3.5, z: -5 },
      groupId: grpCavern,
      components: {
        light3d: { lightType: 'point', color: '#67E8F9', intensity: 6, distance: 26, castShadow: false },
      },
    }),
    makeEntity({
      name: 'Miner_Player_3D',
      kind: 'player',
      tag: 'Player',
      color: '#3B82F6',
      position: { x: 0, y: 1.1, z: 7 },
      groupId: grpMiner,
      components: {
        meshRenderer: { assetId: 'ast3d_hero_adventurer', modelUrl: '/builtin-models/hero_adventurer_3d.glb', castShadow: true, receiveShadow: true },
        collider3d: { shape: 'capsule', isTrigger: false, size: { x: 0.8, y: 1.7, z: 0.8 }, radius: 0.4, height: 1.7 },
        rigidbody3d: { bodyType: 'dynamic', mass: 1, useGravity: true, friction: 0.5, restitution: 0, lockRotations: true },
        characterController3d: { moveSpeed: 6.5, runMultiplier: 1.5, jumpForce: 7.5, cameraMode: 'third_person', interactRange: 4.2 },
        health: { current: 3, max: 3, invulnerableMs: 1000 },
        score: { initialScore: 0, labelTh: 'คะแนนแร่คริสตัล' },
      },
    }),
    ...[
      ['Crystal_Vein_Cyan_1', -3.5, 0, 3.5, 'ast3d_crystal_cyan', '/builtin-models/crystal_cluster_cyan.glb', 25, 1],
      ['Crystal_Vein_Cyan_2', 3.5, 0, 2.5, 'ast3d_crystal_cyan', '/builtin-models/crystal_cluster_cyan.glb', 25, 1],
      ['Crystal_Vein_Purple_1', -4.2, 0, -4, 'ast3d_crystal_purple', '/builtin-models/crystal_cluster_purple.glb', 50, 2],
      ['Crystal_Vein_Purple_2', 4.2, 0, -6, 'ast3d_crystal_purple', '/builtin-models/crystal_cluster_purple.glb', 50, 2],
      ['Crystal_Vein_Gold_1', -3.0, 0, -12, 'ast3d_crystal_gold', '/builtin-models/crystal_cluster_gold.glb', 100, 3],
    ].map(([name, x, y, z, assetId, modelUrl, pts, hits]) =>
      makeEntity({
        name: String(name),
        kind: 'item',
        tag: 'Crystals',
        color: '#06B6D4',
        position: { x: Number(x), y: Number(y), z: Number(z) },
        groupId: grpCrystals,
        components: {
          meshRenderer: { assetId: String(assetId), modelUrl: String(modelUrl), castShadow: true, receiveShadow: true },
          collider3d: { shape: 'box', isTrigger: false, size: { x: 1.4, y: 1.8, z: 1.4 }, radius: 0.9, height: 1.8 },
          rigidbody3d: { bodyType: 'static', mass: 1, useGravity: false, friction: 0.5, restitution: 0, lockRotations: true },
          interactable3d: {
            actionType: 'mine',
            hitsRequired: Number(hits),
            rewardScore: Number(pts),
            labelTh: 'กด E เพื่อขุดคริสตัล',
            respawnSec: 0,
          },
        },
      })
    ),
    makeEntity({
      name: 'Mine_Exit_Portal',
      kind: 'trigger_zone',
      tag: 'Objective',
      color: '#22C55E',
      position: { x: 0, y: 0, z: -17 },
      groupId: grpCrystals,
      components: {
        meshRenderer: { assetId: 'ast3d_victory_portal', modelUrl: '/builtin-models/victory_portal_arch.glb', castShadow: true, receiveShadow: true },
        collider3d: { shape: 'box', isTrigger: true, size: { x: 3.2, y: 3.4, z: 1.8 }, radius: 1.6, height: 3.4 },
        winCondition: { rule: 'score_target', targetScore: 50, winMessageTh: 'ภารกิจขุดเหมืองคริสตัลสำเร็จ!' },
      },
    }),
  ];

  return {
    id: sceneId,
    name: 'CrystalMine3D',
    dimension: '3D',
    ambientColor: '#0F172A',
    backgroundColor: '#090C18',
    worldWidth: 80,
    worldHeight: 80,
    gridSize: 1,
    snapToGrid: true,
    showGrid: true,
    gravity: -9.81,
    environment3d: {
      skyColor: '#0B0D17',
      horizonColor: '#1E1B4B',
      fogEnabled: true,
      fogColor: '#111827',
      fogNear: 18,
      fogFar: 68,
      ambientColor: '#94A3B8',
      ambientIntensity: 0.6,
      sunColor: '#E0F2FE',
      sunIntensity: 1.15,
      sunPosition: { x: 14, y: 26, z: 12 },
      shadowsEnabled: true,
      waterEnabled: false,
      waterLevel: -0.5,
    },
    groups: [
      { id: grpCavern, name: 'Cavern & Rails', visible: true, locked: false, collapsed: false },
      { id: grpMiner, name: 'Miner Player', visible: true, locked: false, collapsed: false },
      { id: grpCrystals, name: 'Mineable Crystals', visible: true, locked: false, collapsed: false },
    ],
    entities,
  };
}

function buildEmpty3DScene(sceneId: string): SceneDefinition {
  return {
    id: sceneId,
    name: 'MainScene3D',
    dimension: '3D',
    ambientColor: '#1E293B',
    backgroundColor: '#0F172A',
    worldWidth: 80,
    worldHeight: 80,
    gridSize: 1,
    snapToGrid: true,
    showGrid: true,
    gravity: -9.81,
    environment3d: {
      skyColor: '#1E293B',
      horizonColor: '#0F172A',
      fogEnabled: true,
      fogColor: '#1E293B',
      fogNear: 28,
      fogFar: 110,
      ambientColor: '#CBD5E1',
      ambientIntensity: 0.7,
      sunColor: '#FEF3C7',
      sunIntensity: 1.4,
      sunPosition: { x: 20, y: 30, z: 15 },
      shadowsEnabled: true,
      waterEnabled: false,
      waterLevel: -0.3,
    },
    groups: [],
    entities: [
      makeEntity({
        name: 'Ground_Plane',
        kind: 'terrain',
        tag: 'Environment',
        color: '#22C55E',
        position: { x: 0, y: -0.25, z: 0 },
        scale: { x: 40, y: 0.5, z: 40 },
        components: {
          meshRenderer: { primitive: 'box', castShadow: false, receiveShadow: true },
          material3d: { color: '#2E5945', metalness: 0.05, roughness: 0.85, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
          collider3d: { shape: 'box', isTrigger: false, size: { x: 40, y: 0.5, z: 40 }, radius: 1, height: 1 },
          rigidbody3d: { bodyType: 'static', mass: 1, useGravity: false, friction: 0.8, restitution: 0, lockRotations: true },
        },
      }),
    ],
  };
}

function build2DForestTilemapScene(sceneId: string): SceneDefinition {
  const cols = 24;
  const rows = 16;
  const tiles: TilePaletteType[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (c === 12) {
        tiles.push(r === 7 || r === 8 ? 'bridge' : 'water');
      } else if (r === 7 || r === 8 || c === 5) {
        tiles.push('path');
      } else if (r === 0 || r === rows - 1 || c === 0 || c === cols - 1) {
        tiles.push('stone');
      } else {
        tiles.push('grass');
      }
    }
  }
  return {
    id: sceneId,
    name: 'Forest_Tilemap_01',
    dimension: '2D',
    ambientColor: '#121629',
    backgroundColor: '#0F172A',
    worldWidth: cols * 48,
    worldHeight: rows * 48,
    gridSize: 48,
    snapToGrid: true,
    showGrid: true,
    gravity: 0,
    tilemap2d: { cols, rows, tileSize: 48, tiles },
    worldAtmosphere: { timeOfDay: 'day', weather: 'clear', weatherIntensity: 0.3 },
    groups: [],
    entities: [
      makeEntity({
        name: 'Player_Hero',
        kind: 'player',
        tag: 'Player',
        color: '#22D3EE',
        position: { x: 240, y: 360, z: 0 },
        width: 44,
        height: 44,
        zIndex: 30,
        components: {
          spriteRenderer: { textureUrl: '/builtin-assets/fantasy_hero_sheet.png', tint: '#22D3EE', flipX: false, flipY: false, isSpriteSheet: true, frameWidth: 48, frameHeight: 48, frameRate: 8, tileRepeat: false, opacity: 1 },
          collider: { shape: 'box', isTrigger: false, width: 34, height: 34 },
          physicsBody: { bodyType: 'dynamic', useGravity: false, bounce: 0, drag: 10, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 70 },
          playerController: { controlScheme: 'topdown_4way', moveSpeed: 240, runMultiplier: 1.4, jumpForce: 0 },
          cameraFollow: { enabled: true, lerp: 0.14 },
          health: { current: 5, max: 5, invulnerableMs: 1000 },
          score: { initialScore: 0, labelTh: 'คะแนน' },
        },
      }),
      makeEntity({
        name: 'Forest_Coin_1',
        kind: 'coin',
        tag: 'Collectible',
        color: '#FBBF24',
        position: { x: 432, y: 360, z: 0 },
        width: 28,
        height: 28,
        zIndex: 20,
        components: {
          spriteRenderer: { textureUrl: '/builtin-assets/fantasy_coin_sheet.png', tint: '#FBBF24', flipX: false, flipY: false, isSpriteSheet: true, frameWidth: 32, frameHeight: 32, frameRate: 10, tileRepeat: false, opacity: 1 },
          collider: { shape: 'circle', isTrigger: true, width: 26, height: 26 },
          collectible: { points: 10, healAmount: 0, requiredForWin: true },
        },
      }),
      makeEntity({
        name: 'Forest_Coin_2',
        kind: 'coin',
        tag: 'Collectible',
        color: '#FBBF24',
        position: { x: 768, y: 360, z: 0 },
        width: 28,
        height: 28,
        zIndex: 20,
        components: {
          spriteRenderer: { textureUrl: '/builtin-assets/fantasy_coin_sheet.png', tint: '#FBBF24', flipX: false, flipY: false, isSpriteSheet: true, frameWidth: 32, frameHeight: 32, frameRate: 10, tileRepeat: false, opacity: 1 },
          collider: { shape: 'circle', isTrigger: true, width: 26, height: 26 },
          collectible: { points: 10, healAmount: 0, requiredForWin: true },
        },
      }),
      makeEntity({
        name: 'Forest_Goal_Portal',
        kind: 'trigger_zone',
        tag: 'Goal',
        color: '#A855F7',
        position: { x: 960, y: 360, z: 0 },
        width: 52,
        height: 52,
        zIndex: 22,
        components: {
          spriteRenderer: { textureUrl: '/builtin-assets/fantasy_portal.png', tint: '#A855F7', flipX: false, flipY: false, isSpriteSheet: false, frameRate: 8, tileRepeat: false, opacity: 1 },
          collider: { shape: 'box', isTrigger: true, width: 46, height: 46 },
          winCondition: { rule: 'reach_trigger', targetScore: 20, winMessageTh: 'ยินดีด้วย! คุณผ่านป่าสำเร็จ' },
        },
      }),
    ],
  };
}

function build3DModularWorldScene(sceneId: string): SceneDefinition {
  const segments = 24;
  const side = segments + 1;
  const heights: number[] = [];
  for (let z = 0; z < side; z++) {
    for (let x = 0; x < side; x++) {
      const nx = (x / segments) * 2 - 1;
      const nz = (z / segments) * 2 - 1;
      const dist = Math.sqrt(nx * nx + nz * nz);
      const hill = dist > 0.48 ? Math.sin((dist - 0.48) * Math.PI) * 3.8 : 0;
      heights.push(Number(hill.toFixed(2)));
    }
  }
  return {
    id: sceneId,
    name: 'Modular_World_3D',
    dimension: '3D',
    ambientColor: '#1E293B',
    backgroundColor: '#0F172A',
    worldWidth: 200,
    worldHeight: 200,
    gridSize: 2,
    snapToGrid: true,
    showGrid: true,
    gravity: -9.81,
    environment3d: {
      skyColor: '#38BDF8',
      horizonColor: '#BAE6FD',
      fogEnabled: true,
      fogColor: '#93C5FD',
      fogNear: 32,
      fogFar: 135,
      ambientColor: '#E2E8F0',
      ambientIntensity: 0.75,
      sunColor: '#FEF3C7',
      sunIntensity: 1.5,
      sunPosition: { x: 26, y: 40, z: 20 },
      shadowsEnabled: true,
      waterEnabled: false,
      waterLevel: -0.35,
    },
    terrain3d: {
      size: 64,
      segments,
      heights,
      baseColor: '#2E5945',
      peakColor: '#64748B',
      seed: 4040,
    },
    worldAtmosphere: { timeOfDay: 'day', weather: 'clear', weatherIntensity: 0.3 },
    groups: [],
    entities: [
      makeEntity({
        name: 'Player_Explorer',
        kind: 'player',
        tag: 'Player',
        color: '#22D3EE',
        position: { x: 0, y: 1.2, z: 6 },
        scale: { x: 1, y: 1, z: 1 },
        components: {
          meshRenderer: { assetId: 'ast3d_hero_adventurer', modelUrl: '/builtin-models/hero_adventurer_3d.glb', castShadow: true, receiveShadow: false },
          material3d: { color: '#22D3EE', metalness: 0.25, roughness: 0.55, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
          collider3d: { shape: 'capsule', isTrigger: false, size: { x: 0.9, y: 1.8, z: 0.9 }, radius: 0.45, height: 1.8 },
          rigidbody3d: { bodyType: 'dynamic', mass: 1, useGravity: true, friction: 0.5, restitution: 0.05, lockRotations: true },
          characterController3d: { moveSpeed: 6.5, runMultiplier: 1.5, jumpForce: 7.5, cameraMode: 'third_person', interactRange: 3.5 },
          health: { current: 5, max: 5, invulnerableMs: 1000 },
          score: { initialScore: 0, labelTh: 'คะแนน' },
        },
      }),
      makeEntity({
        name: 'Village_Cottage',
        kind: 'prop',
        tag: 'Building',
        color: '#F59E0B',
        position: { x: -7, y: 0, z: -6 },
        scale: { x: 1.2, y: 1.2, z: 1.2 },
        components: {
          meshRenderer: { assetId: 'ast3d_fantasy_cottage', modelUrl: '/builtin-models/fantasy_cottage.glb', castShadow: true, receiveShadow: true },
          material3d: { color: '#F59E0B', metalness: 0.08, roughness: 0.78, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
          collider3d: { shape: 'box', isTrigger: false, size: { x: 4.4, y: 3.8, z: 4.4 }, radius: 1, height: 1 },
          rigidbody3d: { bodyType: 'static', mass: 1, useGravity: false, friction: 0.8, restitution: 0, lockRotations: true },
        },
      }),
      makeEntity({
        name: 'Pine_Tree_01',
        kind: 'prop',
        tag: 'Nature',
        color: '#16A34A',
        position: { x: 7, y: 0, z: -5 },
        scale: { x: 1.15, y: 1.15, z: 1.15 },
        components: {
          meshRenderer: { assetId: 'ast3d_pine_tree', modelUrl: '/builtin-models/pine_tree_3d.glb', castShadow: true, receiveShadow: true },
          material3d: { color: '#16A34A', metalness: 0.05, roughness: 0.85, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
        },
      }),
      makeEntity({
        name: 'World_Crystal_Goal',
        kind: 'coin',
        tag: 'Collectible',
        color: '#A855F7',
        position: { x: 0, y: 0.8, z: -10 },
        scale: { x: 1.2, y: 1.2, z: 1.2 },
        components: {
          meshRenderer: { assetId: 'ast3d_crystal_purple', modelUrl: '/builtin-models/crystal_cluster_purple.glb', castShadow: true, receiveShadow: false },
          material3d: { color: '#A855F7', metalness: 0.35, roughness: 0.25, emissive: '#7E22CE', emissiveIntensity: 0.45, opacity: 1 },
          collider3d: { shape: 'box', isTrigger: true, size: { x: 1.8, y: 2.2, z: 1.8 }, radius: 1, height: 1 },
          collectible: { points: 50, healAmount: 0, requiredForWin: true },
          winCondition: { rule: 'reach_trigger', targetScore: 50, winMessageTh: 'ยินดีด้วย! เก็บคริสตัลสำเร็จ' },
        },
      }),
    ],
  };
}

function buildV13SkyRunner2DScene(sceneId: string): SceneDefinition {
  const grpEnv = makeStableId('grp');
  const grpActors = makeStableId('grp');
  const grpItems = makeStableId('grp');

  const entities: SceneEntity[] = [
    makeEntity({
      name: 'Sky_Ruins_BG',
      kind: 'background',
      tag: 'Background',
      color: '#0F172A',
      position: { x: 800, y: 360, z: 0 },
      width: 1600,
      height: 720,
      zIndex: 0,
      locked: true,
      groupId: grpEnv,
      components: {
        spriteRenderer: {
          assetId: 'ast_builtin_crystal_sky',
          textureUrl: '/builtin-assets/crystal_sky_bg.png',
          tint: '#E0F2FE',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: false,
          isSpriteSheet: false,
          frameRate: 8,
        },
      },
    }),
    makeEntity({
      name: 'Ruin_Ground_Start',
      kind: 'tile',
      tag: 'Ground',
      color: '#0EA5E9',
      position: { x: 260, y: 656, z: 0 },
      width: 520,
      height: 128,
      zIndex: 5,
      groupId: grpEnv,
      components: {
        spriteRenderer: { assetId: 'ast_builtin_crystal_ground', textureUrl: '/builtin-assets/crystal_ground_tile.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: true, isSpriteSheet: false, frameRate: 8 },
        collider: { shape: 'box', isTrigger: false },
        physicsBody: { bodyType: 'static', useGravity: false, bounce: 0, drag: 0, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
      },
    }),
    makeEntity({
      name: 'Ruin_Ground_End',
      kind: 'tile',
      tag: 'Ground',
      color: '#0EA5E9',
      position: { x: 1320, y: 656, z: 0 },
      width: 560,
      height: 128,
      zIndex: 5,
      groupId: grpEnv,
      components: {
        spriteRenderer: { assetId: 'ast_builtin_crystal_ground', textureUrl: '/builtin-assets/crystal_ground_tile.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: true, isSpriteSheet: false, frameRate: 8 },
        collider: { shape: 'box', isTrigger: false },
        physicsBody: { bodyType: 'static', useGravity: false, bounce: 0, drag: 0, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
      },
    }),
    ...[
      { name: 'Sky_Step_1', x: 640, y: 540, w: 180 },
      { name: 'Sky_Step_2', x: 860, y: 450, w: 180 },
      { name: 'Sky_Step_3', x: 1080, y: 520, w: 170 },
    ].map((p) =>
      makeEntity({
        name: p.name,
        kind: 'platform',
        tag: 'Platform',
        color: '#38BDF8',
        position: { x: p.x, y: p.y, z: 0 },
        width: p.w,
        height: 40,
        zIndex: 6,
        groupId: grpEnv,
        components: {
          spriteRenderer: { assetId: 'ast_builtin_crystal_platform', textureUrl: '/builtin-assets/crystal_platform.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: true, isSpriteSheet: false, frameRate: 8 },
          collider: { shape: 'box', isTrigger: false },
          physicsBody: { bodyType: 'static', useGravity: false, bounce: 0, drag: 0, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
        },
      }),
    ),
    makeEntity({
      name: 'Sky_Spawn_Pad',
      kind: 'spawn_point',
      tag: 'Spawn',
      color: '#22D3EE',
      position: { x: 120, y: 576, z: 0 },
      width: 64,
      height: 24,
      zIndex: 7,
      groupId: grpActors,
      components: {
        spriteRenderer: { assetId: 'ast_builtin_crystal_spawn', textureUrl: '/builtin-assets/crystal_spawn_pad.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
      },
    }),
    makeEntity({
      name: 'Sky_Runner_Hero',
      kind: 'player',
      tag: 'Player',
      color: '#22D3EE',
      position: { x: 120, y: 520, z: 0 },
      width: 52,
      height: 60,
      zIndex: 20,
      groupId: grpActors,
      components: {
        spriteRenderer: { assetId: 'ast_builtin_crystal_hero', textureUrl: '/builtin-assets/crystal_hero_sheet.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: true, frameWidth: 48, frameHeight: 48, frameRate: 8 },
        collider: { shape: 'box', isTrigger: false },
        physicsBody: { bodyType: 'dynamic', useGravity: true, bounce: 0.05, drag: 100, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
        playerController: { controlScheme: 'platformer_side', moveSpeed: 270, runMultiplier: 1.35, jumpForce: 540 },
        cameraFollow: { enabled: true, lerp: 0.14 },
        health: { current: 3, max: 3, invulnerableMs: 1000 },
        score: { initialScore: 0, labelTh: 'คริสตัล' },
      },
    }),
    makeEntity({
      name: 'Slime_Guard',
      kind: 'enemy',
      tag: 'Enemy',
      color: '#EF4444',
      position: { x: 1220, y: 568, z: 0 },
      width: 52,
      height: 44,
      zIndex: 18,
      groupId: grpActors,
      components: {
        spriteRenderer: { assetId: 'ast_builtin_crystal_slime', textureUrl: '/builtin-assets/crystal_slime_enemy.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
        collider: { shape: 'box', isTrigger: true },
        physicsBody: { bodyType: 'kinematic', useGravity: false, bounce: 0, drag: 0, collideWorldBounds: true, patrolDistance: 120, patrolSpeed: 80 },
        damage: { amount: 1, knockback: 240, respawnOnHit: false },
      },
    }),
    makeEntity({
      name: 'Spike_Trap_01',
      kind: 'item',
      tag: 'Hazard',
      color: '#F43F5E',
      position: { x: 380, y: 572, z: 0 },
      width: 48,
      height: 40,
      zIndex: 12,
      groupId: grpItems,
      components: {
        spriteRenderer: { assetId: 'ast_builtin_crystal_spike', textureUrl: '/builtin-assets/crystal_spike.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
        collider: { shape: 'box', isTrigger: true },
        damage: { amount: 1, knockback: 260, respawnOnHit: false },
      },
    }),
    ...[
      { x: 260, y: 540 },
      { x: 640, y: 486 },
      { x: 860, y: 396 },
      { x: 1080, y: 466 },
    ].map((pt, idx) =>
      makeEntity({
        name: `Sky_Gem_0${idx + 1}`,
        kind: 'coin',
        tag: 'Collectible',
        color: '#22D3EE',
        position: { x: pt.x, y: pt.y, z: 0 },
        width: 40,
        height: 40,
        zIndex: 15,
        groupId: grpItems,
        components: {
          spriteRenderer: { assetId: 'ast_builtin_crystal_gem', textureUrl: '/builtin-assets/crystal_gem_sheet.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: true, frameWidth: 32, frameHeight: 32, frameRate: 8 },
          collider: { shape: 'box', isTrigger: true },
          collectible: { points: 25, healAmount: 0, requiredForWin: false },
        },
      }),
    ),
    makeEntity({
      name: 'Sky_Goal_Flag',
      kind: 'trigger_zone',
      tag: 'Goal',
      color: '#22C55E',
      position: { x: 1480, y: 540, z: 0 },
      width: 68,
      height: 104,
      zIndex: 14,
      groupId: grpItems,
      components: {
        spriteRenderer: { assetId: 'ast_builtin_crystal_flag', textureUrl: '/builtin-assets/crystal_flag_goal.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
        collider: { shape: 'box', isTrigger: true },
        winCondition: { rule: 'reach_trigger', targetScore: 50, winMessageTh: 'ยอดเยี่ยม! พิชิต Sky Ruins สำเร็จ' },
      },
    }),
  ];

  return {
    id: sceneId,
    name: 'Sky_Ruins_2D',
    dimension: '2D',
    ambientColor: '#1E293B',
    backgroundColor: '#0F172A',
    worldWidth: 1600,
    worldHeight: 720,
    gridSize: 32,
    snapToGrid: true,
    showGrid: true,
    gravity: 980,
    groups: [
      { id: grpEnv, name: 'Environment', visible: true, locked: false, collapsed: false },
      { id: grpActors, name: 'Actors', visible: true, locked: false, collapsed: false },
      { id: grpItems, name: 'Items & Goal', visible: true, locked: false, collapsed: false },
    ],
    entities,
  };
}

function buildV13LanternTown25DScene(sceneId: string): SceneDefinition {
  const grpWorld = makeStableId('grp');
  const grpProps = makeStableId('grp');
  const grpActors = makeStableId('grp');
  const grpItems = makeStableId('grp');

  const entities: SceneEntity[] = [
    makeEntity({
      name: 'Lantern_Town_Ground',
      kind: 'background',
      tag: 'Background',
      color: '#22C55E',
      position: { x: 640, y: 400, z: 0 },
      width: 1280,
      height: 800,
      zIndex: 0,
      locked: true,
      groupId: grpWorld,
      components: {
        spriteRenderer: { assetId: 'ast_builtin_grass_bg', textureUrl: '/builtin-assets/fantasy_grass_bg.png', tint: '#D9F99D', opacity: 1, flipX: false, flipY: false, tileRepeat: true, isSpriteSheet: false, frameRate: 8 },
      },
    }),
    makeEntity({
      name: 'Town_Plaza_Path',
      kind: 'tile',
      tag: 'Environment',
      color: '#A68D71',
      position: { x: 640, y: 440, z: 0 },
      width: 920,
      height: 88,
      zIndex: 2,
      groupId: grpWorld,
      components: {
        spriteRenderer: { assetId: 'ast_builtin_path_tile', textureUrl: '/builtin-assets/fantasy_path_tile.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: true, isSpriteSheet: false, frameRate: 8 },
      },
    }),
    ...[
      { name: 'Lantern_House_West', assetId: 'ast_builtin_house', url: '/builtin-assets/fantasy_house.png', x: 300, y: 310, w: 148, h: 148 },
      { name: 'Lantern_House_East', assetId: 'ast_builtin_house', url: '/builtin-assets/fantasy_house.png', x: 960, y: 320, w: 148, h: 148 },
      { name: 'Oak_Occluder_North', assetId: 'ast_builtin_tree', url: '/builtin-assets/fantasy_tree.png', x: 620, y: 250, w: 108, h: 124 },
      { name: 'Oak_Occluder_South', assetId: 'ast_builtin_tree', url: '/builtin-assets/fantasy_tree.png', x: 420, y: 580, w: 108, h: 124 },
      { name: 'Town_Boulder', assetId: 'ast_builtin_rock', url: '/builtin-assets/fantasy_rock.png', x: 820, y: 560, w: 72, h: 64 },
    ].map((o) =>
      makeEntity({
        name: o.name,
        kind: 'sprite',
        tag: 'DepthOccluder',
        color: '#F59E0B',
        position: { x: o.x, y: o.y, z: 0 },
        width: o.w,
        height: o.h,
        zIndex: 10,
        groupId: grpProps,
        properties: { ySort: true },
        components: {
          spriteRenderer: { assetId: o.assetId, textureUrl: o.url, tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
          collider: { shape: 'box', isTrigger: false },
          physicsBody: { bodyType: 'static', useGravity: false, bounce: 0, drag: 0, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
        },
      }),
    ),
    makeEntity({
      name: 'Lantern_Hero_25D',
      kind: 'player',
      tag: 'Player',
      color: '#22D3EE',
      position: { x: 240, y: 460, z: 0 },
      width: 52,
      height: 60,
      zIndex: 20,
      groupId: grpActors,
      properties: { ySort: true },
      components: {
        spriteRenderer: { assetId: 'ast_builtin_hero_sheet', textureUrl: '/builtin-assets/fantasy_hero_sheet.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: true, frameWidth: 48, frameHeight: 48, frameRate: 8 },
        collider: { shape: 'box', isTrigger: false },
        physicsBody: { bodyType: 'dynamic', useGravity: false, bounce: 0, drag: 420, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 0 },
        playerController: { controlScheme: 'topdown_4way', moveSpeed: 230, runMultiplier: 1.35, jumpForce: 0 },
        cameraFollow: { enabled: true, lerp: 0.14 },
        health: { current: 5, max: 5, invulnerableMs: 800 },
        score: { initialScore: 0, labelTh: 'เหรียญ' },
      },
    }),
    makeEntity({
      name: 'Lantern_Elder_NPC',
      kind: 'npc',
      tag: 'NPC',
      color: '#A855F7',
      position: { x: 560, y: 420, z: 0 },
      width: 52,
      height: 60,
      zIndex: 15,
      groupId: grpActors,
      properties: { ySort: true, dialogueTh: 'เดินอ้อมหน้า-หลังบ้านเพื่อเก็บเหรียญในเมืองโคมไฟนะ!' },
      components: {
        spriteRenderer: { assetId: 'ast_builtin_npc_elder', textureUrl: '/builtin-assets/fantasy_npc_elder.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
        collider: { shape: 'box', isTrigger: true },
      },
    }),
    ...[
      { x: 430, y: 430 },
      { x: 650, y: 370 },
      { x: 840, y: 440 },
    ].map((pt, idx) =>
      makeEntity({
        name: `Lantern_Coin_0${idx + 1}`,
        kind: 'coin',
        tag: 'Collectible',
        color: '#FACC15',
        position: { x: pt.x, y: pt.y, z: 0 },
        width: 36,
        height: 36,
        zIndex: 14,
        groupId: grpItems,
        components: {
          spriteRenderer: { assetId: 'ast_builtin_coin_sheet', textureUrl: '/builtin-assets/fantasy_coin_sheet.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: true, frameWidth: 32, frameHeight: 32, frameRate: 8 },
          collider: { shape: 'box', isTrigger: true },
          collectible: { points: 20, healAmount: 0, requiredForWin: false },
        },
      }),
    ),
    makeEntity({
      name: 'Lantern_Victory_Portal',
      kind: 'trigger_zone',
      tag: 'Goal',
      color: '#22C55E',
      position: { x: 1080, y: 440, z: 0 },
      width: 72,
      height: 80,
      zIndex: 12,
      groupId: grpItems,
      components: {
        spriteRenderer: { assetId: 'ast_builtin_portal', textureUrl: '/builtin-assets/fantasy_portal.png', tint: '#FFFFFF', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
        collider: { shape: 'box', isTrigger: true },
        winCondition: { rule: 'reach_trigger', targetScore: 40, winMessageTh: 'ภารกิจเมืองโคมไฟ 2.5D สำเร็จ!' },
      },
    }),
  ];

  return {
    id: sceneId,
    name: 'Lantern_Town_25D',
    dimension: '2.5D',
    ambientColor: '#1E293B',
    backgroundColor: '#0B1220',
    worldWidth: 1280,
    worldHeight: 800,
    gridSize: 40,
    snapToGrid: true,
    showGrid: true,
    gravity: 0,
    groups: [
      { id: grpWorld, name: 'Ground & Path', visible: true, locked: false, collapsed: false },
      { id: grpProps, name: 'Y-Sort Occluders', visible: true, locked: false, collapsed: false },
      { id: grpActors, name: 'Actors', visible: true, locked: false, collapsed: false },
      { id: grpItems, name: 'Coins & Portal', visible: true, locked: false, collapsed: false },
    ],
    entities,
  };
}

function buildV13CrystalCitadel3DScene(sceneId: string): SceneDefinition {
  const segments = 24;
  const side = segments + 1;
  const heights: number[] = [];
  for (let z = 0; z < side; z++) {
    for (let x = 0; x < side; x++) {
      const nx = (x / segments) * 2 - 1;
      const nz = (z / segments) * 2 - 1;
      const dist = Math.sqrt(nx * nx + nz * nz);
      const ridge = dist > 0.52 ? Math.sin((dist - 0.52) * Math.PI) * 4.5 : 0;
      heights.push(Number(ridge.toFixed(2)));
    }
  }
  return {
    id: sceneId,
    name: 'Crystal_Citadel_3D',
    dimension: '3D',
    ambientColor: '#1E293B',
    backgroundColor: '#0F172A',
    worldWidth: 200,
    worldHeight: 200,
    gridSize: 2,
    snapToGrid: true,
    showGrid: true,
    gravity: -9.81,
    environment3d: {
      skyColor: '#4C1D95',
      horizonColor: '#A855F7',
      fogEnabled: true,
      fogColor: '#312E81',
      fogNear: 28,
      fogFar: 120,
      ambientColor: '#E2E8F0',
      ambientIntensity: 0.72,
      sunColor: '#FDE68A',
      sunIntensity: 1.45,
      sunPosition: { x: 24, y: 38, z: 18 },
      shadowsEnabled: true,
      waterEnabled: false,
      waterLevel: -0.35,
    },
    terrain3d: {
      size: 64,
      segments,
      heights,
      baseColor: '#1E3A5F',
      peakColor: '#94A3B8',
      seed: 1300,
    },
    worldAtmosphere: { timeOfDay: 'sunset', weather: 'clear', weatherIntensity: 0.25 },
    groups: [],
    entities: [
      makeEntity({
        name: 'Player_Hero_3D',
        kind: 'player',
        tag: 'Player',
        color: '#22D3EE',
        position: { x: 0, y: 1.2, z: 10 },
        scale: { x: 1, y: 1, z: 1 },
        components: {
          meshRenderer: { assetId: 'ast3d_hero_adventurer', modelUrl: '/builtin-models/hero_adventurer_3d.glb', castShadow: true, receiveShadow: false },
          material3d: { color: '#22D3EE', metalness: 0.25, roughness: 0.55, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
          collider3d: { shape: 'capsule', isTrigger: false, size: { x: 0.9, y: 1.8, z: 0.9 }, radius: 0.45, height: 1.8 },
          rigidbody3d: { bodyType: 'dynamic', mass: 1, useGravity: true, friction: 0.5, restitution: 0.05, lockRotations: true },
          characterController3d: { moveSpeed: 6.8, runMultiplier: 1.5, jumpForce: 7.5, cameraMode: 'third_person', interactRange: 3.5 },
          health: { current: 5, max: 5, invulnerableMs: 1000 },
          score: { initialScore: 0, labelTh: 'คริสตัล' },
        },
      }),
      makeEntity({
        name: 'Citadel_Cottage_W',
        kind: 'prop',
        tag: 'Building',
        color: '#F59E0B',
        position: { x: -8, y: 0, z: -2 },
        scale: { x: 1.25, y: 1.25, z: 1.25 },
        components: {
          meshRenderer: { assetId: 'ast3d_fantasy_cottage', modelUrl: '/builtin-models/fantasy_cottage.glb', castShadow: true, receiveShadow: true },
          material3d: { color: '#F59E0B', metalness: 0.08, roughness: 0.78, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
          collider3d: { shape: 'box', isTrigger: false, size: { x: 4.5, y: 3.8, z: 4.5 }, radius: 1, height: 1 },
          rigidbody3d: { bodyType: 'static', mass: 1, useGravity: false, friction: 0.8, restitution: 0, lockRotations: true },
        },
      }),
      makeEntity({
        name: 'Citadel_Market_E',
        kind: 'prop',
        tag: 'Building',
        color: '#FB7185',
        position: { x: 8, y: 0, z: -1 },
        scale: { x: 1.15, y: 1.15, z: 1.15 },
        components: {
          meshRenderer: { assetId: 'ast3d_market_shop_stall', modelUrl: '/builtin-models/market_shop_stall.glb', castShadow: true, receiveShadow: true },
          material3d: { color: '#FB7185', metalness: 0.1, roughness: 0.75, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
          collider3d: { shape: 'box', isTrigger: false, size: { x: 3.6, y: 3.2, z: 2.8 }, radius: 1, height: 1 },
          rigidbody3d: { bodyType: 'static', mass: 1, useGravity: false, friction: 0.8, restitution: 0, lockRotations: true },
        },
      }),
      makeEntity({
        name: 'Citadel_Well',
        kind: 'prop',
        tag: 'Props',
        color: '#94A3B8',
        position: { x: 0, y: 0, z: 1 },
        scale: { x: 1.1, y: 1.1, z: 1.1 },
        components: {
          meshRenderer: { assetId: 'ast3d_stone_well', modelUrl: '/builtin-models/stone_well_3d.glb', castShadow: true, receiveShadow: true },
          material3d: { color: '#94A3B8', metalness: 0.1, roughness: 0.82, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
          collider3d: { shape: 'box', isTrigger: false, size: { x: 2, y: 2, z: 2 }, radius: 1, height: 1 },
          rigidbody3d: { bodyType: 'static', mass: 1, useGravity: false, friction: 0.8, restitution: 0, lockRotations: true },
        },
      }),
      makeEntity({
        name: 'Citadel_Lantern_W',
        kind: 'prop',
        tag: 'Light',
        color: '#FDE047',
        position: { x: -3.5, y: 0, z: 4 },
        scale: { x: 1, y: 1, z: 1 },
        components: {
          meshRenderer: { assetId: 'ast3d_street_lantern', modelUrl: '/builtin-models/street_lantern_3d.glb', castShadow: true, receiveShadow: false },
          material3d: { color: '#FDE047', metalness: 0.2, roughness: 0.4, emissive: '#F59E0B', emissiveIntensity: 0.55, opacity: 1 },
        },
      }),
      makeEntity({
        name: 'Citadel_Pine_NE',
        kind: 'prop',
        tag: 'Nature',
        color: '#16A34A',
        position: { x: 11, y: 0, z: -9 },
        scale: { x: 1.2, y: 1.2, z: 1.2 },
        components: {
          meshRenderer: { assetId: 'ast3d_pine_tree', modelUrl: '/builtin-models/pine_tree_3d.glb', castShadow: true, receiveShadow: true },
          material3d: { color: '#16A34A', metalness: 0.05, roughness: 0.85, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
        },
      }),
      makeEntity({
        name: 'Citadel_Crystal_01',
        kind: 'coin',
        tag: 'Collectible',
        color: '#22D3EE',
        position: { x: -4, y: 0.7, z: -5 },
        scale: { x: 1.15, y: 1.15, z: 1.15 },
        components: {
          meshRenderer: { assetId: 'ast3d_crystal_cyan', modelUrl: '/builtin-models/crystal_cluster_cyan.glb', castShadow: true, receiveShadow: false },
          material3d: { color: '#22D3EE', metalness: 0.35, roughness: 0.2, emissive: '#06B6D4', emissiveIntensity: 0.5, opacity: 1 },
          collider3d: { shape: 'box', isTrigger: true, size: { x: 1.6, y: 2, z: 1.6 }, radius: 1, height: 1 },
          collectible: { points: 30, healAmount: 0, requiredForWin: false },
        },
      }),
      makeEntity({
        name: 'Citadel_Crystal_02',
        kind: 'coin',
        tag: 'Collectible',
        color: '#FACC15',
        position: { x: 4, y: 0.7, z: -5 },
        scale: { x: 1.15, y: 1.15, z: 1.15 },
        components: {
          meshRenderer: { assetId: 'ast3d_crystal_gold', modelUrl: '/builtin-models/crystal_cluster_gold.glb', castShadow: true, receiveShadow: false },
          material3d: { color: '#FACC15', metalness: 0.45, roughness: 0.2, emissive: '#EAB308', emissiveIntensity: 0.5, opacity: 1 },
          collider3d: { shape: 'box', isTrigger: true, size: { x: 1.6, y: 2, z: 1.6 }, radius: 1, height: 1 },
          collectible: { points: 30, healAmount: 0, requiredForWin: false },
        },
      }),
      makeEntity({
        name: 'Victory_Portal',
        kind: 'trigger_zone',
        tag: 'Goal',
        color: '#C084FC',
        position: { x: 0, y: 0, z: -12 },
        scale: { x: 1.25, y: 1.25, z: 1.25 },
        components: {
          meshRenderer: { assetId: 'ast3d_victory_portal', modelUrl: '/builtin-models/victory_portal_arch.glb', castShadow: true, receiveShadow: true },
          material3d: { color: '#C084FC', metalness: 0.3, roughness: 0.3, emissive: '#A855F7', emissiveIntensity: 0.55, opacity: 1 },
          collider3d: { shape: 'box', isTrigger: true, size: { x: 3.4, y: 4.2, z: 1.8 }, radius: 1, height: 1 },
          winCondition: { rule: 'reach_trigger', targetScore: 30, winMessageTh: 'ยินดีด้วย! พิชิต Crystal Citadel 3D สำเร็จ' },
        },
      }),
    ],
  };
}

function buildStarterScene(templateId: string, dimension: GameDimension, sceneId: string): SceneDefinition {
  if (templateId === 'tpl_fantasy_adventure_2d') return buildFantasyAdventureScene(sceneId);
  if (templateId === 'tpl_crystal_platformer_2d') return buildCrystalPlatformerScene(sceneId);
  if (templateId === 'tpl_2d_forest_tilemap') return build2DForestTilemapScene(sceneId);
  if (templateId === 'tpl_v13_sky_runner_2d') return buildV13SkyRunner2DScene(sceneId);
  if (templateId === 'tpl_v13_lantern_town_25d') return buildV13LanternTown25DScene(sceneId);
  if (templateId === 'tpl_v13_crystal_citadel_3d') return buildV13CrystalCitadel3DScene(sceneId);
  if (templateId === 'tpl_fantasy_village_3d') return buildFantasyVillage3DScene(sceneId);
  if (templateId === 'tpl_crystal_mining_3d') return buildCrystalMining3DScene(sceneId);
  if (templateId === 'tpl_3d_modular_world') return build3DModularWorldScene(sceneId);
  if (templateId === 'tpl_empty_3d' || dimension === '3D') return buildEmpty3DScene(sceneId);

  return {
    id: sceneId,
    name: 'MainScene',
    dimension,
    ambientColor: '#121629',
    backgroundColor: '#0F172A',
    worldWidth: 1280,
    worldHeight: 720,
    gridSize: 32,
    snapToGrid: true,
    showGrid: true,
    gravity: 0,
    groups: [],
    entities: [],
  };
}

export interface CreateProjectOptions {
  name: string;
  description?: string;
  templateId?: string;
  dimension?: GameDimension;
  genre?: string;
  targetPlatforms?: PlatformTarget[];
  multiplayerMode?: MultiplayerMode;
  preferredEditorMode?: 'easy' | 'advanced';
}

function buildDefaultModulesAndData(templateId: string): {
  modules: ModuleAttachment[];
  dataTables: ProjectDataTables;
} {
  const isActionOrRpg = [
    'tpl_fantasy_adventure_2d',
    'tpl_crystal_platformer_2d',
    'tpl_fantasy_village_3d',
    'tpl_crystal_mining_3d',
    'tpl_2d_forest_tilemap',
    'tpl_3d_modular_world',
  ].includes(templateId);

  if (!isActionOrRpg) {
    return {
      modules: [
        { id: makeStableId('mod'), moduleKey: 'mod_player_stats', enabled: true, config: { startHp: 5, startGold: 50 } },
        { id: makeStableId('mod'), moduleKey: 'mod_save_slots', enabled: true, config: { maxSlots: 3 } },
      ],
      dataTables: { items: [], shops: [], quests: [], npcs: [], pets: [], recipes: [] },
    };
  }

  const potionId = makeStableId('itm');
  const crystalOreId = makeStableId('itm');
  const powerGemId = makeStableId('itm');
  const questId = makeStableId('qst');
  const isMine = templateId.includes('mining');

  const modules: ModuleAttachment[] = [
    { id: makeStableId('mod'), moduleKey: 'mod_player_stats', enabled: true, config: { startHp: 5, startGold: 100 } },
    { id: makeStableId('mod'), moduleKey: 'mod_inventory', enabled: true, config: { maxSlots: 16 } },
    { id: makeStableId('mod'), moduleKey: 'mod_currency_shop', enabled: true, config: { currencyNameTh: 'เหรียญทอง' } },
    { id: makeStableId('mod'), moduleKey: 'mod_quest_system', enabled: true, config: { autoTrack: true } },
    { id: makeStableId('mod'), moduleKey: 'mod_npc_dialogue', enabled: true, config: { showBubble: true } },
    { id: makeStableId('mod'), moduleKey: 'mod_save_slots', enabled: true, config: { maxSlots: 3 } },
    ...(isMine
      ? [
          { id: makeStableId('mod'), moduleKey: 'mod_mining_gathering', enabled: true, config: { oreYield: 2 } },
          { id: makeStableId('mod'), moduleKey: 'mod_crafting', enabled: true, config: { allowQuickCraft: true } },
        ]
      : [{ id: makeStableId('mod'), moduleKey: 'mod_pet_follow', enabled: true, config: { followDistance: 2.5 } }]),
  ];

  const dataTables: ProjectDataTables = {
    items: [
      { id: potionId, nameTh: 'น้ำยาฟื้นพลัง (HP Potion)', category: 'consumable', price: 25, maxStack: 20, healHp: 2, attackBonus: 0, descriptionTh: 'ฟื้นฟูพลังชีวิต +2' },
      { id: crystalOreId, nameTh: 'แร่คริสตัลดิบ', category: 'material', price: 15, maxStack: 99, healHp: 0, attackBonus: 0, descriptionTh: 'วัตถุดิบสำหรับคราฟต์หรือขาย' },
      { id: powerGemId, nameTh: 'อัญมณีพลัง', category: 'equipment', price: 80, maxStack: 5, healHp: 0, attackBonus: 5, descriptionTh: 'เพิ่มพลังโจมตี/ขุด +5' },
    ],
    shops: [
      { id: makeStableId('shp'), itemId: potionId, price: 25, stock: -1 },
      { id: makeStableId('shp'), itemId: powerGemId, price: 80, stock: -1 },
    ],
    quests: [
      {
        id: questId,
        titleTh: isMine ? 'ขุดแร่คริสตัล 3 ก้อน' : 'เก็บเหรียญนำโชค 3 ชิ้น',
        targetType: isMine ? 'mine' : 'collect',
        targetCount: 3,
        rewardGold: 60,
        rewardExp: 40,
        rewardItemId: potionId,
      },
    ],
    npcs: [
      {
        id: makeStableId('npc'),
        nameTh: isMine ? 'หัวหน้าคนงานเหมือง' : 'ผู้เฒ่าประจำหมู่บ้าน',
        role: 'quest_giver',
        greetingTh: isMine ? 'ช่วยขุดแร่คริสตัลมาให้หน่อยนะ!' : 'ยินดีต้อนรับสู่หมู่บ้านแฟนตาซี!',
        questId,
      },
    ],
    pets: [
      { id: makeStableId('pet'), nameTh: 'ลูกมังกรคริสตัล', rarity: 'rare', bonusCoinsPercent: 20, followSpeed: 6.5 },
    ],
    recipes: [
      { id: makeStableId('rcp'), nameTh: 'หลอมอัญมณีพลัง', inputItemId: crystalOreId, inputQty: 2, outputItemId: powerGemId, outputQty: 1 },
    ],
  };

  return { modules, dataTables };
}

function buildDefaultVisualLogic(templateId: string): VisualLogicProject {
  if (templateId.includes('empty')) {
    return { variables: [], rules: [] };
  }
  return {
    variables: [
      { id: makeStableId('var'), name: 'coinsCollected', type: 'number', initialValue: 0 },
      { id: makeStableId('var'), name: 'hasKey', type: 'boolean', initialValue: false },
    ],
    rules: [
      {
        id: makeStableId('rul'),
        nameTh: 'เมื่อเก็บเหรียญ -> เพิ่มคะแนน 10 และนับเหรียญ',
        enabled: true,
        eventType: 'on_collect',
        eventTag: '',
        conditions: [],
        actions: [
          { id: makeStableId('act'), type: 'add_score', target: '', value: 10 },
          { id: makeStableId('act'), type: 'add_variable', target: 'coinsCollected', value: 1 },
        ],
        nodeLayout: { x: 40, y: 40 },
      },
    ],
  };
}

function buildDefaultUiAndCharacters(templateId: string, dimension: GameDimension): {
  uiLayout: UiLayoutProject;
  characters: CharacterDef[];
} {
  if (templateId.includes('empty')) {
    return { uiLayout: { screens: [] }, characters: [] };
  }
  const hudScreen: UiScreen = {
    id: makeStableId('uis'),
    nameTh: 'HUD มาตรฐาน',
    kind: 'hud',
    widgets: [
      {
        id: makeStableId('uiw'),
        type: 'progress_bar',
        labelTh: 'พลังชีวิต',
        xPercent: 4,
        yPercent: 4,
        widthPx: 170,
        heightPx: 30,
        color: '#22C55E',
        bgColor: '#121629',
        bindingKey: 'hp',
        onClickEventTag: '',
        visible: true,
      },
      {
        id: makeStableId('uiw'),
        type: 'text',
        labelTh: 'คะแนน',
        xPercent: 4,
        yPercent: 14,
        widthPx: 150,
        heightPx: 30,
        color: '#22D3EE',
        bgColor: '#121629',
        bindingKey: 'score',
        onClickEventTag: '',
        visible: true,
      },
      {
        id: makeStableId('uiw'),
        type: 'button',
        labelTh: 'ฟื้นพลัง (+HP)',
        xPercent: 72,
        yPercent: 80,
        widthPx: 150,
        heightPx: 38,
        color: '#FFFFFF',
        bgColor: '#A855F7',
        bindingKey: '',
        onClickEventTag: 'heal_btn',
        visible: true,
      },
    ],
  };

  const characters: CharacterDef[] = [
    {
      id: makeStableId('chr'),
      nameTh: 'ฮีโร่นักผจญภัย',
      role: 'player',
      dimension,
      visualUrl: dimension === '3D' ? '/builtin-models/hero_adventurer_3d.glb' : '/builtin-assets/fantasy_hero_sheet.png',
      colorTint: '#FFFFFF',
      scale: 1,
      moveSpeed: dimension === '3D' ? 6.5 : 220,
      maxHp: 5,
      behavior: 'controlled',
      dialogueTh: 'พร้อมลุย!',
    },
    {
      id: makeStableId('chr'),
      nameTh: 'ผู้เฒ่าหมู่บ้าน',
      role: 'npc',
      dimension,
      visualUrl: dimension === '3D' ? '/builtin-models/npc_villager_3d.glb' : '/builtin-assets/fantasy_npc_elder.png',
      colorTint: '#FFFFFF',
      scale: 1,
      moveSpeed: 0,
      maxHp: 10,
      behavior: 'idle',
      dialogueTh: 'ยินดีต้อนรับสู่ POP AI GAME STUDIO!',
    },
  ];

  return { uiLayout: { screens: [hudScreen] }, characters };
}

export function createProjectFromTemplate(input: CreateProjectOptions): GameProject {
  const template = STARTER_TEMPLATES.find((t) => t.id === input.templateId) ?? STARTER_TEMPLATES[0];
  const now = new Date().toISOString();
  const dimension = input.dimension ?? template.defaultDimension;
  const sceneId = makeStableId('scn');
  const defaults = buildDefaultModulesAndData(template.id);
  const uiAndChars = buildDefaultUiAndCharacters(template.id, dimension);

  const project: GameProject = {
    schemaVersion: 7,
    id: makeStableId('proj'),
    slug: slugifyName(input.name),
    name: input.name.trim(),
    description: (input.description ?? '').trim(),
    dimension,
    genre: (input.genre ?? template.genre).trim() || 'Adventure',
    templateId: template.id,
    version: '0.7.0',
    thumbnailColor: template.thumbnailColor,
    createdAt: now,
    updatedAt: now,
    activeSceneId: sceneId,
    startSceneId: sceneId,
    settings: {
      defaultLocale: 'th',
      preferredEditorMode: input.preferredEditorMode ?? 'easy',
      multiplayerMode: input.multiplayerMode ?? 'singleplayer',
      targetPlatforms:
        input.targetPlatforms && input.targetPlatforms.length > 0
          ? input.targetPlatforms
          : template.defaultPlatforms,
      targetResolution: { width: 1280, height: 720 },
      qualityTier: 'auto',
    },
    scenes: [buildStarterScene(template.id, dimension, sceneId)],
    assets: [],
    modules: defaults.modules,
    dataTables: defaults.dataTables,
    visualLogic: buildDefaultVisualLogic(template.id),
    vfxEffects: [],
    uiLayout: uiAndChars.uiLayout,
    characters: uiAndChars.characters,
  };

  return ProjectSchema.parse(project);
}
