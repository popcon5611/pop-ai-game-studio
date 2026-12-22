import { type GameProject, makeStableId } from '../schema/projectSchema.js';
import { installModuleWithDependencies } from '../modules/moduleCatalog.js';

export const SUPPORTED_GAMEPLAY_GENRES = [
  'rpg',
  'action_rpg',
  'platformer',
  'adventure',
  'survival',
  'simulator',
  'mining',
  'farming',
  'racing',
  'shooter',
  'puzzle',
  'tower_defense',
  'pet_simulator',
  'idle',
  'tycoon',
] as const;

export type SupportedGameplayGenre = (typeof SUPPORTED_GAMEPLAY_GENRES)[number];

const GENRE_MODULES: Record<SupportedGameplayGenre, string[]> = {
  rpg: ['mod_player_stats', 'mod_inventory', 'mod_shop', 'mod_quests', 'mod_save_load'],
  action_rpg: ['mod_player_stats', 'mod_inventory', 'mod_shop', 'mod_quests', 'mod_save_load'],
  platformer: ['mod_player_stats', 'mod_save_load'],
  adventure: ['mod_player_stats', 'mod_inventory', 'mod_quests', 'mod_save_load'],
  survival: ['mod_player_stats', 'mod_inventory', 'mod_crafting', 'mod_save_load'],
  simulator: ['mod_player_stats', 'mod_shop', 'mod_save_load'],
  mining: ['mod_player_stats', 'mod_inventory', 'mod_crafting', 'mod_shop', 'mod_save_load'],
  farming: ['mod_player_stats', 'mod_inventory', 'mod_shop', 'mod_save_load'],
  racing: ['mod_player_stats', 'mod_save_load'],
  shooter: ['mod_player_stats', 'mod_save_load'],
  puzzle: ['mod_player_stats', 'mod_save_load'],
  tower_defense: ['mod_player_stats', 'mod_shop', 'mod_save_load'],
  pet_simulator: ['mod_player_stats', 'mod_pet_follow', 'mod_shop', 'mod_save_load'],
  idle: ['mod_player_stats', 'mod_shop', 'mod_save_load'],
  tycoon: ['mod_player_stats', 'mod_shop', 'mod_crafting', 'mod_save_load'],
};

export function applyAutoGameplay(
  baseProject: GameProject,
  genre: SupportedGameplayGenre
): { project: GameProject; installedModules: string[]; addedItems: number; addedQuests: number; notesTh: string[] } {
  let project = structuredClone(baseProject);
  const desired = GENRE_MODULES[genre] ?? ['mod_player_stats', 'mod_save_load'];
  const installedModules: string[] = [];
  const notesTh: string[] = [];

  for (const key of desired) {
    if (!project.modules.some((m) => m.moduleKey === key)) {
      const res = installModuleWithDependencies(project, key);
      if (res.ok) {
        project = res.project;
        installedModules.push(...res.installedKeys);
      }
    }
  }

  let addedItems = 0;
  let addedQuests = 0;

  // Populate starter items/shops/quests backed by real runtime tables
  if (project.dataTables.items.length === 0) {
    const potionId = makeStableId('itm_pot');
    const swordId = makeStableId('itm_swd');
    const oreId = makeStableId('itm_ore');
    project.dataTables.items.push(
      {
        id: potionId,
        nameTh: 'ยาฟื้นพลัง',
        category: 'consumable',
        price: 20,
        maxStack: 99,
        healHp: 2,
        attackBonus: 0,
        descriptionTh: 'ฟื้นฟู HP 2 หน่วย',
      },
      {
        id: swordId,
        nameTh: 'ดาบนักผจญภัย',
        category: 'equipment',
        price: 50,
        maxStack: 1,
        healHp: 0,
        attackBonus: 2,
        descriptionTh: 'เพิ่มพลังโจมตี +2',
      },
      {
        id: oreId,
        nameTh: genre === 'farming' ? 'ผลผลิตทองคำ' : 'คริสตัลแร่',
        category: 'material',
        price: 30,
        maxStack: 99,
        healHp: 0,
        attackBonus: 0,
        descriptionTh: 'วัสดุสำหรับขายหรือคราฟต์',
      }
    );
    addedItems = 3;

    if (desired.includes('mod_shop') && project.dataTables.shops.length === 0) {
      project.dataTables.shops.push(
        { id: makeStableId('shp'), itemId: potionId, price: 20, stock: -1 },
        { id: makeStableId('shp'), itemId: swordId, price: 50, stock: 1 }
      );
      notesTh.push('ติดตั้งร้านค้าพร้อมยาฟื้นพลังและอาวุธ');
    }
  }

  if (desired.includes('mod_quests') && project.dataTables.quests.length === 0) {
    project.dataTables.quests.push({
      id: makeStableId('qst'),
      titleTh: genre === 'mining' ? 'ขุดคริสตัลให้ครบ 3 ก้อน' : 'รวบรวมไอเท็มและปราบศัตรู',
      targetType: genre === 'action_rpg' ? 'defeat' : 'collect',
      targetCount: 3,
      rewardGold: 100,
      rewardExp: 50,
      rewardItemId: null,
    });
    addedQuests = 1;
    notesTh.push('เพิ่มภารกิจเริ่มต้นพร้อมรางวัลเหรียญทอง');
  }

  // Genre-specific entity component wiring on active scene
  const scene = project.scenes.find((s) => s.id === project.activeSceneId) ?? project.scenes[0];
  if (genre === 'racing' && !scene.entities.some((e) => e.components.vehicleController)) {
    scene.entities.push({
      id: makeStableId('ent_veh'),
      name: 'Player_Car',
      kind: 'prop',
      tag: 'Vehicle',
      visible: true,
      locked: false,
      color: '#EF4444',
      position: scene.dimension === '3D' ? { x: 0, y: 0.8, z: 2 } : { x: 320, y: 360, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: scene.dimension === '3D' ? { x: 2.2, y: 1.1, z: 4.1 } : { x: 1, y: 1, z: 1 },
      width: 68,
      height: 36,
      zIndex: 20,
      groupId: null,
      parentId: null,
      components: {
        ...(scene.dimension === '3D'
          ? {
              meshRenderer: { primitive: 'box', castShadow: true, receiveShadow: true },
              material3d: { color: '#EF4444', metalness: 0.6, roughness: 0.25, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
            }
          : {
              spriteRenderer: { textureUrl: '/builtin-assets/crystal_platform.png', tint: '#EF4444', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
            }),
        vehicleController: { vehicleType: 'car', maxSpeed: scene.dimension === '3D' ? 18 : 380, acceleration: 14, turnSpeed: 2.6, friction: 0.92, enterRange: 5, cameraZoom: 1 },
      },
      properties: { generatedFrom: 'ai_estimated', drivable: true },
    });
    notesTh.push('วางรถแข่งพร้อม vehicleController (กด E เพื่อขับ)');
  }

  if (genre === 'pet_simulator' && !scene.entities.some((e) => e.components.petFollow)) {
    scene.entities.push({
      id: makeStableId('ent_pet'),
      name: 'Pet_Companion',
      kind: 'pet',
      tag: 'Pet',
      visible: true,
      locked: false,
      color: '#EC4899',
      position: scene.dimension === '3D' ? { x: 2, y: 1, z: 4 } : { x: 240, y: 360, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 0.9, y: 0.9, z: 0.9 },
      width: 40,
      height: 40,
      zIndex: 24,
      groupId: null,
      parentId: null,
      components: {
        ...(scene.dimension === '3D'
          ? { meshRenderer: { primitive: 'sphere', castShadow: true, receiveShadow: false }, material3d: { color: '#EC4899', metalness: 0.1, roughness: 0.5, emissive: '#000000', emissiveIntensity: 0, opacity: 1 } }
          : { spriteRenderer: { textureUrl: '/builtin-assets/crystal_slime_enemy.png', tint: '#FDE68A', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 } }),
        petFollow: { followDistance: scene.dimension === '3D' ? 2.8 : 64, moveSpeed: scene.dimension === '3D' ? 6 : 190, bonusStat: 'luck', labelTh: 'สัตว์เลี้ยงคู่หู' },
      },
      properties: { generatedFrom: 'ai_estimated' },
    });
    notesTh.push('เพิ่มสัตว์เลี้ยงคู่หูพร้อมระบบเดินตาม (petFollow)');
  }

  project.genre = genre;
  project.updatedAt = new Date().toISOString();
  return { project, installedModules, addedItems, addedQuests, notesTh };
}
