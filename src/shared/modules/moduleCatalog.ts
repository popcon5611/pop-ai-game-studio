import {
  GameDimension,
  GameProject,
  ModuleAttachment,
  makeStableId,
} from '../schema/projectSchema.js';

export type ModuleCategory = 'core' | 'economy' | 'world' | 'companion' | 'progression';

export interface ModuleConfigField {
  key: string;
  labelTh: string;
  type: 'number' | 'boolean' | 'string';
  min?: number;
  max?: number;
  step?: number;
}

export interface GameModuleManifest {
  key: string;
  version: string;
  category: ModuleCategory;
  nameTh: string;
  nameEn: string;
  descriptionTh: string;
  supportedDimensions: GameDimension[];
  dependencies: string[];
  conflicts: string[];
  license: string;
  defaultConfig: Record<string, string | number | boolean>;
  settingsFields: ModuleConfigField[];
}

export const GAME_MODULE_CATALOG: GameModuleManifest[] = [
  {
    key: 'mod_player_stats',
    version: '1.0.0',
    category: 'core',
    nameTh: 'สถานะผู้เล่น (HP / EXP / Level)',
    nameEn: 'Player Stats',
    descriptionTh: 'จัดการพลังชีวิต, ค่าประสบการณ์, เลเวล และเงินเริ่มต้นของผู้เล่น',
    supportedDimensions: ['2D', '2.5D', '3D'],
    dependencies: [],
    conflicts: [],
    license: 'MIT (POP Studio Built-in)',
    defaultConfig: { startHp: 5, startGold: 100, expPerLevel: 100 },
    settingsFields: [
      { key: 'startHp', labelTh: 'พลังชีวิตเริ่มต้น (HP)', type: 'number', min: 1, max: 100, step: 1 },
      { key: 'startGold', labelTh: 'เหรียญเริ่มต้น', type: 'number', min: 0, max: 10000, step: 10 },
      { key: 'expPerLevel', labelTh: 'EXP ต่อเลเวล', type: 'number', min: 10, max: 5000, step: 10 },
    ],
  },
  {
    key: 'mod_inventory',
    version: '1.0.0',
    category: 'core',
    nameTh: 'กระเป๋าและสวมใส่อุปกรณ์ (Inventory)',
    nameEn: 'Inventory & Equipment',
    descriptionTh: 'เก็บไอเท็มแบบแยกช่อง/ซ้อน Stack กดใช้ยาฟื้นพลัง และสวมใส่อุปกรณ์',
    supportedDimensions: ['2D', '2.5D', '3D'],
    dependencies: ['mod_player_stats'],
    conflicts: [],
    license: 'MIT (POP Studio Built-in)',
    defaultConfig: { maxSlots: 16, allowStacking: true },
    settingsFields: [
      { key: 'maxSlots', labelTh: 'จำนวนช่องกระเป๋าสูงสุด', type: 'number', min: 4, max: 60, step: 2 },
      { key: 'allowStacking', labelTh: 'รวมไอเท็มชนิดเดียวกัน (Stack)', type: 'boolean' },
    ],
  },
  {
    key: 'mod_currency_shop',
    version: '1.0.0',
    category: 'economy',
    nameTh: 'ร้านค้าและเงินตรา (Shop & Currency)',
    nameEn: 'Currency & Shop',
    descriptionTh: 'ซื้อ-ขายไอเท็มด้วยเงินในเกมแบบป้องกันเงินติดลบ',
    supportedDimensions: ['2D', '2.5D', '3D'],
    dependencies: ['mod_player_stats', 'mod_inventory'],
    conflicts: [],
    license: 'MIT (POP Studio Built-in)',
    defaultConfig: { currencyNameTh: 'เหรียญทอง', sellRatePercent: 50 },
    settingsFields: [
      { key: 'currencyNameTh', labelTh: 'ชื่อสกุลเงินในเกม', type: 'string' },
      { key: 'sellRatePercent', labelTh: 'ราคาขายคืน (%)', type: 'number', min: 10, max: 100, step: 5 },
    ],
  },
  {
    key: 'mod_quest_system',
    version: '1.0.0',
    category: 'progression',
    nameTh: 'ระบบภารกิจ (Quest System)',
    nameEn: 'Quest System',
    descriptionTh: 'ติดตามความคืบหน้าภารกิจและรับรางวัลได้ครั้งเดียวต่อภารกิจ',
    supportedDimensions: ['2D', '2.5D', '3D'],
    dependencies: ['mod_player_stats', 'mod_inventory'],
    conflicts: [],
    license: 'MIT (POP Studio Built-in)',
    defaultConfig: { autoTrack: true },
    settingsFields: [{ key: 'autoTrack', labelTh: 'ติดตามภารกิจใหม่อัตโนมัติ', type: 'boolean' }],
  },
  {
    key: 'mod_npc_dialogue',
    version: '1.0.0',
    category: 'core',
    nameTh: 'บทสนทนา NPC (Dialogue)',
    nameEn: 'NPC Dialogue',
    descriptionTh: 'แสดงข้อความทักทายและรับภารกิจจาก NPC ในฉาก',
    supportedDimensions: ['2D', '2.5D', '3D'],
    dependencies: [],
    conflicts: [],
    license: 'MIT (POP Studio Built-in)',
    defaultConfig: { showBubble: true },
    settingsFields: [{ key: 'showBubble', labelTh: 'แสดงกล่องคำพูดเหนือตัว NPC', type: 'boolean' }],
  },
  {
    key: 'mod_combat_loot',
    version: '1.0.0',
    category: 'core',
    nameTh: 'ต่อสู้และดรอปของ (Combat & Loot)',
    nameEn: 'Combat & Loot',
    descriptionTh: 'คำนวณพลังโจมตีจากอุปกรณ์และดรอปรางวัลเมื่อชนะศัตรู',
    supportedDimensions: ['2D', '2.5D', '3D'],
    dependencies: ['mod_player_stats', 'mod_inventory'],
    conflicts: [],
    license: 'MIT (POP Studio Built-in)',
    defaultConfig: { baseAttack: 2, critChancePercent: 15 },
    settingsFields: [
      { key: 'baseAttack', labelTh: 'พลังโจมตีพื้นฐาน', type: 'number', min: 1, max: 100, step: 1 },
      { key: 'critChancePercent', labelTh: 'โอกาสคริติคอล (%)', type: 'number', min: 0, max: 100, step: 5 },
    ],
  },
  {
    key: 'mod_save_slots',
    version: '1.0.0',
    category: 'core',
    nameTh: 'บันทึกเกมหลายช่อง (Save / Load)',
    nameEn: 'Runtime Save Slots',
    descriptionTh: 'เซฟและโหลดสถานะการเล่นแยกออกจากไฟล์โปรเจกต์หลัก',
    supportedDimensions: ['2D', '2.5D', '3D'],
    dependencies: [],
    conflicts: [],
    license: 'MIT (POP Studio Built-in)',
    defaultConfig: { maxSlots: 3 },
    settingsFields: [{ key: 'maxSlots', labelTh: 'จำนวนช่องเซฟเกม', type: 'number', min: 1, max: 5, step: 1 }],
  },
  {
    key: 'mod_mining_gathering',
    version: '1.0.0',
    category: 'world',
    nameTh: 'ขุดแร่และเก็บทรัพยากร (Mining)',
    nameEn: 'Mining & Gathering',
    descriptionTh: 'ขุดคริสตัล/แร่เข้ากระเป๋าพร้อมนับความก้าวหน้าภารกิจขุดแร่',
    supportedDimensions: ['2D', '3D'],
    dependencies: ['mod_inventory'],
    conflicts: [],
    license: 'MIT (POP Studio Built-in)',
    defaultConfig: { oreYield: 2 },
    settingsFields: [{ key: 'oreYield', labelTh: 'จำนวนแร่ที่ได้ต่อครั้ง', type: 'number', min: 1, max: 10, step: 1 }],
  },
  {
    key: 'mod_crafting',
    version: '1.0.0',
    category: 'economy',
    nameTh: 'หลอมและสร้างไอเท็ม (Crafting)',
    nameEn: 'Crafting',
    descriptionTh: 'รวมวัตถุดิบในกระเป๋าเป็นไอเท็มหรืออุปกรณ์ระดับสูงขึ้น',
    supportedDimensions: ['2D', '2.5D', '3D'],
    dependencies: ['mod_inventory'],
    conflicts: [],
    license: 'MIT (POP Studio Built-in)',
    defaultConfig: { allowQuickCraft: true },
    settingsFields: [{ key: 'allowQuickCraft', labelTh: 'คราฟต์ด่วนจากหน้าต่าง HUD', type: 'boolean' }],
  },
  {
    key: 'mod_pet_follow',
    version: '1.0.0',
    category: 'companion',
    nameTh: 'สัตว์เลี้ยงเดินตาม (Pet Follow)',
    nameEn: 'Pet Companion',
    descriptionTh: 'สวมใส่สัตว์เลี้ยงเพิ่มโบนัสเหรียญและติดตามผู้เล่น',
    supportedDimensions: ['2D', '3D'],
    dependencies: ['mod_player_stats'],
    conflicts: [],
    license: 'MIT (POP Studio Built-in)',
    defaultConfig: { followDistance: 2.5 },
    settingsFields: [{ key: 'followDistance', labelTh: 'ระยะเดินตามผู้เล่น', type: 'number', min: 1, max: 8, step: 0.5 }],
  },
  {
    key: 'mod_egg_gacha',
    version: '1.0.0',
    category: 'companion',
    nameTh: 'สุ่มไข่สัตว์เลี้ยง (Virtual Egg Gacha)',
    nameEn: 'Virtual Egg Gacha',
    descriptionTh: 'สุ่มสัตว์เลี้ยงด้วยเหรียญในเกมเท่านั้น (ตรวจสอบความน่าจะเป็นรวม 100% ไม่มีเงินจริง)',
    supportedDimensions: ['2D', '2.5D', '3D'],
    dependencies: ['mod_player_stats', 'mod_pet_follow'],
    conflicts: [],
    license: 'MIT (POP Studio Built-in)',
    defaultConfig: { eggCostGold: 50 },
    settingsFields: [{ key: 'eggCostGold', labelTh: 'ราคาสุ่มไข่ (เหรียญในเกม)', type: 'number', min: 10, max: 5000, step: 10 }],
  },
  {
    key: 'mod_achievements',
    version: '1.0.0',
    category: 'progression',
    nameTh: 'ความสำเร็จในเครื่อง (Achievements)',
    nameEn: 'Local Achievements',
    descriptionTh: 'ปลดล็อกเหรียญตราความสำเร็จเมื่อทำภารกิจหรือเก็บสะสมครบ',
    supportedDimensions: ['2D', '2.5D', '3D'],
    dependencies: ['mod_player_stats'],
    conflicts: [],
    license: 'MIT (POP Studio Built-in)',
    defaultConfig: { showPopup: true },
    settingsFields: [{ key: 'showPopup', labelTh: 'แจ้งเตือนเมื่อปลดล็อก', type: 'boolean' }],
  },
];

export function getModuleManifest(moduleKey: string): GameModuleManifest | undefined {
  return GAME_MODULE_CATALOG.find((m) => m.key === moduleKey);
}

export interface ModuleInstallResult {
  ok: boolean;
  project: GameProject;
  installedKeys: string[];
  errorTh?: string;
}

export function installModuleWithDependencies(
  project: GameProject,
  moduleKey: string
): ModuleInstallResult {
  const manifest = getModuleManifest(moduleKey);
  if (!manifest) {
    return { ok: false, project, installedKeys: [], errorTh: `ไม่พบโมดูล "${moduleKey}" ในคลัง` };
  }
  if (!manifest.supportedDimensions.includes(project.dimension)) {
    return {
      ok: false,
      project,
      installedKeys: [],
      errorTh: `โมดูล "${manifest.nameTh}" ยังไม่รองรับเกมมิติ ${project.dimension}`,
    };
  }

  const enabledKeys = new Set(project.modules.filter((m) => m.enabled).map((m) => m.moduleKey));
  for (const conflictKey of manifest.conflicts) {
    if (enabledKeys.has(conflictKey)) {
      return {
        ok: false,
        project,
        installedKeys: [],
        errorTh: `โมดูล "${manifest.nameTh}" ขัดแย้งกับ "${conflictKey}" ที่เปิดใช้งานอยู่`,
      };
    }
  }

  const toEnable: string[] = [];
  const visited = new Set<string>();
  const collectDeps = (key: string): string | null => {
    if (visited.has(key)) return null;
    visited.add(key);
    const m = getModuleManifest(key);
    if (!m) return `ไม่พบโมดูลพึ่งพา "${key}"`;
    for (const dep of m.dependencies) {
      const err = collectDeps(dep);
      if (err) return err;
    }
    toEnable.push(key);
    return null;
  };

  const depError = collectDeps(moduleKey);
  if (depError) {
    return { ok: false, project, installedKeys: [], errorTh: depError };
  }

  // Validate supportedDimensions and forward/reverse conflicts for all modules in toEnable
  for (const key of toEnable) {
    const mDef = getModuleManifest(key)!;
    if (!mDef.supportedDimensions.includes(project.dimension)) {
      return {
        ok: false,
        project,
        installedKeys: [],
        errorTh: `โมดูล "${mDef.nameTh}" ยังไม่รองรับเกมมิติ ${project.dimension}`,
      };
    }
    for (const conflictKey of mDef.conflicts) {
      if (enabledKeys.has(conflictKey) || toEnable.includes(conflictKey)) {
        return {
          ok: false,
          project,
          installedKeys: [],
          errorTh: `โมดูล "${mDef.nameTh}" ขัดแย้งกับ "${conflictKey}"`,
        };
      }
    }
    for (const existingKey of enabledKeys) {
      const existingDef = getModuleManifest(existingKey);
      if (existingDef?.conflicts.includes(key)) {
        return {
          ok: false,
          project,
          installedKeys: [],
          errorTh: `โมดูล "${existingDef.nameTh}" ที่เปิดอยู่ขัดแย้งกับ "${mDef.nameTh}"`,
        };
      }
    }
  }

  const nextModules: ModuleAttachment[] = [...project.modules];
  const installedKeys: string[] = [];

  for (const key of toEnable) {
    const idx = nextModules.findIndex((m) => m.moduleKey === key);
    const mDef = getModuleManifest(key)!;
    if (idx >= 0) {
      if (!nextModules[idx].enabled) {
        nextModules[idx] = { ...nextModules[idx], enabled: true };
        installedKeys.push(key);
      }
    } else {
      nextModules.push({
        id: makeStableId('mod'),
        moduleKey: key,
        enabled: true,
        config: { ...mDef.defaultConfig },
      });
      installedKeys.push(key);
    }
  }

  return {
    ok: true,
    project: { ...project, modules: nextModules },
    installedKeys,
  };
}

export function uninstallModuleSafely(
  project: GameProject,
  moduleKey: string
): { ok: boolean; project: GameProject; blockingModules: string[]; errorTh?: string } {
  const dependents = project.modules
    .filter((m) => m.enabled && m.moduleKey !== moduleKey)
    .filter((m) => getModuleManifest(m.moduleKey)?.dependencies.includes(moduleKey))
    .map((m) => getModuleManifest(m.moduleKey)?.nameTh ?? m.moduleKey);

  if (dependents.length > 0) {
    return {
      ok: false,
      project,
      blockingModules: dependents,
      errorTh: `ไม่สามารถปิดใช้งานได้ เพราะมีโมดูลพึ่งพาระบบนี้อยู่: ${dependents.join(', ')}`,
    };
  }

  return {
    ok: true,
    blockingModules: [],
    project: {
      ...project,
      modules: project.modules.map((m) =>
        m.moduleKey === moduleKey ? { ...m, enabled: false } : m
      ),
    },
  };
}
