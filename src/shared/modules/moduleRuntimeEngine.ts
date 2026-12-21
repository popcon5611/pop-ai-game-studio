import { GameProject } from '../schema/projectSchema.js';

export interface InventorySlot {
  itemId: string;
  quantity: number;
}

export interface GachaPoolEntry {
  petId: string;
  nameTh: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  chancePercent: number;
}

export interface RuntimeModuleSession {
  saveVersion: 1;
  projectId: string;
  hp: number;
  maxHp: number;
  gold: number;
  exp: number;
  level: number;
  attackBonus: number;
  inventory: InventorySlot[];
  equippedPetId: string | null;
  ownedPetIds: string[];
  questProgress: Record<string, number>;
  claimedQuestIds: string[];
  achievements: string[];
  lastMessageTh: string;
}

export interface RuntimeActionResult {
  ok: boolean;
  session: RuntimeModuleSession;
  messageTh: string;
}

export function createInitialModuleSession(project: GameProject): RuntimeModuleSession {
  const statsMod = project.modules.find((m) => m.moduleKey === 'mod_player_stats' && m.enabled);
  const startHp = Number(statsMod?.config?.startHp ?? 5);
  const startGold = Number(statsMod?.config?.startGold ?? 100);
  return {
    saveVersion: 1,
    projectId: project.id,
    hp: Math.max(1, startHp),
    maxHp: Math.max(1, startHp),
    gold: Math.max(0, startGold),
    exp: 0,
    level: 1,
    attackBonus: 0,
    inventory: [],
    equippedPetId: project.dataTables.pets[0]?.id ?? null,
    ownedPetIds: project.dataTables.pets[0] ? [project.dataTables.pets[0].id] : [],
    questProgress: {},
    claimedQuestIds: [],
    achievements: [],
    lastMessageTh: 'เริ่มระบบโมดูลเกมเรียบร้อย',
  };
}

export function addInventoryItem(
  session: RuntimeModuleSession,
  itemId: string,
  qty: number,
  maxStack = 99,
  maxSlots = 16
): { ok: boolean; inventory: InventorySlot[]; messageTh: string } {
  if (qty <= 0) {
    return { ok: false, inventory: session.inventory, messageTh: 'จำนวนไอเท็มต้องมากกว่า 0' };
  }
  const next = session.inventory.map((s) => ({ ...s }));
  const existing = next.find((s) => s.itemId === itemId);
  if (existing) {
    existing.quantity = Math.min(maxStack, existing.quantity + qty);
    return { ok: true, inventory: next, messageTh: 'เพิ่มไอเท็มลงกระเป๋าแล้ว' };
  }
  if (next.length >= maxSlots) {
    return { ok: false, inventory: session.inventory, messageTh: 'กระเป๋าเต็มแล้ว!' };
  }
  next.push({ itemId, quantity: Math.min(maxStack, qty) });
  return { ok: true, inventory: next, messageTh: 'เก็บไอเท็มใหม่เข้ากระเป๋าแล้ว' };
}

export function buyShopItem(
  session: RuntimeModuleSession,
  project: GameProject,
  itemId: string
): RuntimeActionResult {
  const shopRow = project.dataTables.shops.find((s) => s.itemId === itemId);
  const itemDef = project.dataTables.items.find((i) => i.id === itemId);
  if (!shopRow || !itemDef) {
    return { ok: false, session, messageTh: 'ไม่พบสินค้านี้ในร้านค้า' };
  }
  const price = Math.max(0, shopRow.price);
  if (session.gold < price) {
    return {
      ok: false,
      session: { ...session, lastMessageTh: `เหรียญไม่พอซื้อ ${itemDef.nameTh} (ต้องการ ${price})` },
      messageTh: `เหรียญไม่พอซื้อ ${itemDef.nameTh} (ต้องการ ${price})`,
    };
  }
  const invMod = project.modules.find((m) => m.moduleKey === 'mod_inventory' && m.enabled);
  const maxSlots = Number(invMod?.config?.maxSlots ?? 16);
  const invRes = addInventoryItem(session, itemId, 1, itemDef.maxStack, maxSlots);
  if (!invRes.ok) {
    return { ok: false, session, messageTh: invRes.messageTh };
  }
  const msg = `ซื้อ "${itemDef.nameTh}" ราคา ${price} เหรียญสำเร็จ`;
  return {
    ok: true,
    session: {
      ...session,
      gold: session.gold - price,
      inventory: invRes.inventory,
      lastMessageTh: msg,
    },
    messageTh: msg,
  };
}

export function useInventoryItem(
  session: RuntimeModuleSession,
  project: GameProject,
  itemId: string
): RuntimeActionResult {
  const slotIdx = session.inventory.findIndex((s) => s.itemId === itemId && s.quantity > 0);
  const itemDef = project.dataTables.items.find((i) => i.id === itemId);
  if (slotIdx < 0 || !itemDef) {
    return { ok: false, session, messageTh: 'ไม่พบไอเท็มนี้ในกระเป๋า' };
  }

  let nextHp = session.hp;
  let nextAttack = session.attackBonus;
  const nextInv = session.inventory.map((s) => ({ ...s }));

  if (itemDef.category === 'equipment') {
    nextAttack = Math.max(nextAttack, itemDef.attackBonus);
    const msg = `สวมใส่ "${itemDef.nameTh}" (+${itemDef.attackBonus} พลังโจมตี)`;
    return {
      ok: true,
      session: { ...session, attackBonus: nextAttack, lastMessageTh: msg },
      messageTh: msg,
    };
  }

  if (itemDef.healHp > 0) {
    nextHp = Math.min(session.maxHp, session.hp + itemDef.healHp);
  }
  nextInv[slotIdx].quantity -= 1;
  const cleanedInv = nextInv.filter((s) => s.quantity > 0);
  const msg = `ใช้ "${itemDef.nameTh}" สำเร็จ (HP ${nextHp}/${session.maxHp})`;
  return {
    ok: true,
    session: { ...session, hp: nextHp, inventory: cleanedInv, lastMessageTh: msg },
    messageTh: msg,
  };
}

export function craftRecipe(
  session: RuntimeModuleSession,
  project: GameProject,
  recipeId: string
): RuntimeActionResult {
  const recipe = project.dataTables.recipes.find((r) => r.id === recipeId);
  if (!recipe) {
    return { ok: false, session, messageTh: 'ไม่พบสูตรคราฟต์นี้' };
  }
  const inputSlot = session.inventory.find((s) => s.itemId === recipe.inputItemId);
  if (!inputSlot || inputSlot.quantity < recipe.inputQty) {
    return {
      ok: false,
      session,
      messageTh: `วัตถุดิบไม่พอสำหรับ "${recipe.nameTh}" (ต้องการ ${recipe.inputQty})`,
    };
  }

  const reducedInv = session.inventory
    .map((s) =>
      s.itemId === recipe.inputItemId ? { ...s, quantity: s.quantity - recipe.inputQty } : { ...s }
    )
    .filter((s) => s.quantity > 0);

  const outDef = project.dataTables.items.find((i) => i.id === recipe.outputItemId);
  const invRes = addInventoryItem(
    { ...session, inventory: reducedInv },
    recipe.outputItemId,
    recipe.outputQty,
    outDef?.maxStack ?? 99,
    16
  );
  if (!invRes.ok) {
    return { ok: false, session, messageTh: invRes.messageTh };
  }
  const msg = `คราฟต์ "${recipe.nameTh}" สำเร็จ!`;
  return {
    ok: true,
    session: { ...session, inventory: invRes.inventory, lastMessageTh: msg },
    messageTh: msg,
  };
}

export function advanceQuestProgress(
  session: RuntimeModuleSession,
  project: GameProject,
  targetType: 'collect' | 'mine' | 'defeat' | 'talk',
  amount = 1
): RuntimeModuleSession {
  const nextProgress = { ...session.questProgress };
  for (const q of project.dataTables.quests) {
    if (q.targetType === targetType && !session.claimedQuestIds.includes(q.id)) {
      const cur = nextProgress[q.id] ?? 0;
      nextProgress[q.id] = Math.min(q.targetCount, cur + Math.max(1, amount));
    }
  }
  return { ...session, questProgress: nextProgress };
}

export function claimQuestReward(
  session: RuntimeModuleSession,
  project: GameProject,
  questId: string
): RuntimeActionResult {
  const quest = project.dataTables.quests.find((q) => q.id === questId);
  if (!quest) {
    return { ok: false, session, messageTh: 'ไม่พบภารกิจนี้' };
  }
  if (session.claimedQuestIds.includes(questId)) {
    return { ok: false, session, messageTh: 'รับรางวัลภารกิจนี้ไปแล้ว (ไม่สามารถรับซ้ำได้)' };
  }
  const cur = session.questProgress[questId] ?? 0;
  if (cur < quest.targetCount) {
    return {
      ok: false,
      session,
      messageTh: `ภารกิจยังไม่ครบ (${cur}/${quest.targetCount})`,
    };
  }

  let nextInv = session.inventory;
  if (quest.rewardItemId) {
    const rewardDef = project.dataTables.items.find((i) => i.id === quest.rewardItemId);
    const addRes = addInventoryItem(session, quest.rewardItemId, 1, rewardDef?.maxStack ?? 99, 16);
    if (!addRes.ok) return { ok: false, session, messageTh: addRes.messageTh };
    nextInv = addRes.inventory;
  }

  const nextExp = session.exp + quest.rewardExp;
  const nextLevel = 1 + Math.floor(nextExp / 100);
  const msg = `รับรางวัลภารกิจ "${quest.titleTh}" (+${quest.rewardGold} เหรียญ, +${quest.rewardExp} EXP)`;
  return {
    ok: true,
    session: {
      ...session,
      gold: session.gold + quest.rewardGold,
      exp: nextExp,
      level: nextLevel,
      inventory: nextInv,
      claimedQuestIds: [...session.claimedQuestIds, questId],
      achievements: session.achievements.includes('ach_first_quest')
        ? session.achievements
        : [...session.achievements, 'ach_first_quest'],
      lastMessageTh: msg,
    },
    messageTh: msg,
  };
}

export function rollVirtualGacha(
  session: RuntimeModuleSession,
  costGold: number,
  pool: GachaPoolEntry[],
  rng: () => number = Math.random
): RuntimeActionResult & { wonPet?: GachaPoolEntry } {
  if (!Number.isFinite(costGold) || costGold < 0) {
    return { ok: false, session, messageTh: 'ราคาสุ่มไข่ไม่ถูกต้อง' };
  }
  const safeCost = Math.trunc(costGold);
  const hasInvalidWeight = pool.some(
    (p) => !Number.isFinite(p.chancePercent) || p.chancePercent < 0 || p.chancePercent > 100
  );
  const totalProb = pool.reduce((sum, p) => sum + p.chancePercent, 0);
  if (pool.length === 0 || hasInvalidWeight || !Number.isFinite(totalProb) || Math.abs(totalProb - 100) > 0.05) {
    return {
      ok: false,
      session,
      messageTh: `อัตราการสุ่มไข่ต้องมีค่าตั้งแต่ 0–100 และรวมกันเท่ากับ 100%`,
    };
  }
  if (session.gold < safeCost) {
    return {
      ok: false,
      session,
      messageTh: `เหรียญในเกมไม่พอสุ่มไข่ (ต้องการ ${safeCost})`,
    };
  }

  const roll = rng() * 100;
  let acc = 0;
  let won = pool[pool.length - 1];
  for (const entry of pool) {
    acc += entry.chancePercent;
    if (roll <= acc) {
      won = entry;
      break;
    }
  }

  const nextOwned = session.ownedPetIds.includes(won.petId)
    ? session.ownedPetIds
    : [...session.ownedPetIds, won.petId];
  const msg = `สุ่มได้สัตว์เลี้ยง "${won.nameTh}" (${won.rarity})!`;
  return {
    ok: true,
    wonPet: won,
    session: {
      ...session,
      gold: session.gold - safeCost,
      ownedPetIds: nextOwned,
      equippedPetId: won.petId,
      lastMessageTh: msg,
    },
    messageTh: msg,
  };
}

export function serializeRuntimeSaveSlot(session: RuntimeModuleSession): string {
  return JSON.stringify({ ...session, saveVersion: 1 }, null, 2);
}

export function parseRuntimeSaveSlot(
  rawJson: string,
  expectedProjectId?: string
): { ok: boolean; session?: RuntimeModuleSession; errorTh?: string } {
  try {
    const parsed = JSON.parse(rawJson) as Partial<RuntimeModuleSession>;
    if (!parsed || typeof parsed !== 'object' || parsed.saveVersion !== 1) {
      return { ok: false, errorTh: 'ไฟล์เซฟเกมไม่ถูกต้องหรือเวอร์ชันไม่รองรับ' };
    }
    if (expectedProjectId && parsed.projectId !== expectedProjectId) {
      return { ok: false, errorTh: 'ไฟล์เซฟนี้เป็นของโปรเจกต์อื่น' };
    }
    if (
      typeof parsed.gold !== 'number' ||
      !Number.isFinite(parsed.gold) ||
      parsed.gold < 0 ||
      typeof parsed.hp !== 'number' ||
      !Number.isFinite(parsed.hp) ||
      parsed.hp < 0
    ) {
      return { ok: false, errorTh: 'ข้อมูลเซฟเกมเสียหาย (ค่าพลังชีวิตหรือเหรียญไม่ถูกต้อง)' };
    }
    const maxHpVal = typeof parsed.maxHp === 'number' && Number.isFinite(parsed.maxHp) ? Math.max(1, parsed.maxHp) : 5;
    const expVal = typeof parsed.exp === 'number' && Number.isFinite(parsed.exp) ? Math.max(0, parsed.exp) : 0;
    const lvlVal = typeof parsed.level === 'number' && Number.isFinite(parsed.level) ? Math.max(1, parsed.level) : 1;
    const atkVal =
      typeof parsed.attackBonus === 'number' && Number.isFinite(parsed.attackBonus)
        ? Math.max(0, parsed.attackBonus)
        : 0;
    const validQuestProg =
      parsed.questProgress && typeof parsed.questProgress === 'object' && !Array.isArray(parsed.questProgress)
        ? Object.fromEntries(
            Object.entries(parsed.questProgress).filter(
              ([, v]) => typeof v === 'number' && Number.isFinite(v) && v >= 0
            )
          )
        : {};
    const validInv = Array.isArray(parsed.inventory)
      ? parsed.inventory.filter(
          (s): s is InventorySlot =>
            Boolean(s) &&
            typeof s === 'object' &&
            typeof s.itemId === 'string' &&
            typeof s.quantity === 'number' &&
            Number.isFinite(s.quantity) &&
            s.quantity > 0
        )
      : [];

    return {
      ok: true,
      session: {
        saveVersion: 1,
        projectId: String(parsed.projectId ?? ''),
        hp: parsed.hp,
        maxHp: maxHpVal,
        gold: parsed.gold,
        exp: expVal,
        level: lvlVal,
        attackBonus: atkVal,
        inventory: validInv,
        equippedPetId: typeof parsed.equippedPetId === 'string' ? parsed.equippedPetId : null,
        ownedPetIds: Array.isArray(parsed.ownedPetIds)
          ? parsed.ownedPetIds.filter((id): id is string => typeof id === 'string')
          : [],
        questProgress: validQuestProg,
        claimedQuestIds: Array.isArray(parsed.claimedQuestIds)
          ? parsed.claimedQuestIds.filter((id): id is string => typeof id === 'string')
          : [],
        achievements: Array.isArray(parsed.achievements)
          ? parsed.achievements.filter((id): id is string => typeof id === 'string')
          : [],
        lastMessageTh: typeof parsed.lastMessageTh === 'string' ? parsed.lastMessageTh : 'โหลดเซฟสำเร็จ',
      },
    };
  } catch {
    return { ok: false, errorTh: 'ไม่สามารถอ่านไฟล์เซฟเกม (JSON เสียหาย)' };
  }
}
