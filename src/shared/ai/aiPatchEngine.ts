import { z } from 'zod';
import {
  GameProject,
  LogicActionTypeSchema,
  LogicEventTypeSchema,
  makeStableId,
  ProjectSchema,
} from '../schema/projectSchema.js';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const AiPatchOpSchema = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('add_variable'),
    name: z.string().min(1).max(60).refine((v) => !FORBIDDEN_KEYS.has(v), 'Forbidden key'),
    varType: z.enum(['number', 'boolean', 'string']).default('number'),
    initialValue: z.union([z.number().finite(), z.boolean(), z.string().max(200)]).default(0),
  }),
  z.object({
    op: z.literal('add_logic_rule'),
    nameTh: z.string().min(1).max(140),
    eventType: LogicEventTypeSchema,
    actionType: LogicActionTypeSchema,
    actionValue: z.union([z.number().finite(), z.boolean(), z.string().max(240)]).default(10),
  }),
  z.object({
    op: z.literal('add_item'),
    nameTh: z.string().min(1).max(120),
    price: z.number().int().min(0).max(99999).default(25),
    healHp: z.number().int().min(0).max(999).default(1),
  }),
  z.object({
    op: z.literal('add_quest'),
    titleTh: z.string().min(1).max(140),
    targetType: z.enum(['collect', 'mine', 'defeat', 'talk']).default('collect'),
    targetCount: z.number().int().min(1).max(999).default(3),
    rewardGold: z.number().int().min(0).max(99999).default(50),
  }),
  z.object({
    op: z.literal('update_atmosphere'),
    timeOfDay: z.enum(['dawn', 'day', 'sunset', 'night']),
    weather: z.enum(['clear', 'rain', 'snow', 'mist']),
  }),
]);

export const AiChangeProposalSchema = z.object({
  proposalVersion: z.literal(1),
  summaryTh: z.string().min(1).max(300),
  operations: z.array(AiPatchOpSchema).min(1).max(20),
});
export type AiChangeProposal = z.infer<typeof AiChangeProposalSchema>;

export function buildProjectPrompt(project: GameProject, goalTh: string): string {
  const safeGoal = (goalTh || 'เพิ่มระบบรางวัลและไอเท็มให้สนุกขึ้น').trim().slice(0, 400);
  const enabledMods = project.modules.filter((m) => m.enabled).map((m) => m.moduleKey);
  const varNames = project.visualLogic.variables.map((v) => v.name);
  return [
    '# POP AI GAME STUDIO — Safe JSON Proposal Request (Offline)',
    `Project: ${project.name} (${project.dimension}, Genre: ${project.genre})`,
    `Scenes: ${project.scenes.length} | Active Modules: ${enabledMods.join(', ') || 'none'}`,
    `Existing Variables: ${varNames.join(', ') || 'none'}`,
    `User Goal: ${safeGoal}`,
    '',
    'Reply ONLY with JSON matching AiChangeProposalSchema (proposalVersion: 1).',
    'Allowed operations ONLY: add_variable, add_logic_rule, add_item, add_quest, update_atmosphere.',
    'Do NOT include shell commands, filesystem paths, or arbitrary scripts.',
  ].join('\n');
}

export function previewAiProposal(
  _project: GameProject,
  rawJson: string
): {
  ok: boolean;
  proposal?: AiChangeProposal;
  diffLinesTh: string[];
  errorTh?: string;
} {
  try {
    const parsedJson = JSON.parse(rawJson);
    const parsed = AiChangeProposalSchema.safeParse(parsedJson);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return {
        ok: false,
        diffLinesTh: [],
        errorTh: `ปฏิเสธข้อเสนอเพื่อความปลอดภัย: ${issue?.path.join('.') || 'root'} (${issue?.message || 'คำสั่งไม่อยู่ในรายการที่อนุญาต'})`,
      };
    }
    const diffLinesTh = parsed.data.operations.map((op, i) => {
      switch (op.op) {
        case 'add_variable':
          return `${i + 1}. เพิ่มตัวแปร "${op.name}" (${op.varType} = ${String(op.initialValue)})`;
        case 'add_logic_rule':
          return `${i + 1}. เพิ่มกฎ "${op.nameTh}" (${op.eventType} → ${op.actionType})`;
        case 'add_item':
          return `${i + 1}. เพิ่มไอเท็ม "${op.nameTh}" ราคา ${op.price} เหรียญ`;
        case 'add_quest':
          return `${i + 1}. เพิ่มภารกิจ "${op.titleTh}" (เป้าหมาย ${op.targetCount}, รางวัล ${op.rewardGold} เหรียญ)`;
        case 'update_atmosphere':
          return `${i + 1}. ปรับบรรยากาศฉากเป็น ${op.timeOfDay} / ${op.weather}`;
      }
    });
    return { ok: true, proposal: parsed.data, diffLinesTh };
  } catch {
    return {
      ok: false,
      diffLinesTh: [],
      errorTh: 'รูปแบบ JSON ไม่ถูกต้อง กรุณาตรวจสอบเครื่องหมายวงเล็บหรือลูกน้ำ',
    };
  }
}

export function applyAiProposal(
  project: GameProject,
  proposal: AiChangeProposal
): {
  ok: boolean;
  nextProject: GameProject;
  previousProject: GameProject;
  appliedCount: number;
  errorTh?: string;
} {
  const previousProject = structuredClone(project);
  const draft = structuredClone(project);
  let appliedCount = 0;

  for (const op of proposal.operations) {
    switch (op.op) {
      case 'add_variable':
        if (!draft.visualLogic.variables.some((v) => v.name === op.name)) {
          draft.visualLogic.variables.push({
            id: makeStableId('var'),
            name: op.name,
            type: op.varType,
            initialValue: op.initialValue,
          });
          appliedCount += 1;
        }
        break;
      case 'add_logic_rule':
        draft.visualLogic.rules.push({
          id: makeStableId('rul'),
          nameTh: op.nameTh,
          enabled: true,
          eventType: op.eventType,
          eventTag: '',
          conditions: [],
          actions: [{ id: makeStableId('act'), type: op.actionType, target: '', value: op.actionValue }],
          nodeLayout: { x: 40, y: 40 + draft.visualLogic.rules.length * 100 },
        });
        appliedCount += 1;
        break;
      case 'add_item': {
        const itemId = makeStableId('itm');
        draft.dataTables.items.push({
          id: itemId,
          nameTh: op.nameTh,
          category: 'consumable',
          price: op.price,
          maxStack: 99,
          healHp: op.healHp,
          attackBonus: 0,
          descriptionTh: 'สร้างจาก AI Safe Proposal',
        });
        draft.dataTables.shops.push({
          id: makeStableId('shp'),
          itemId,
          price: op.price,
          stock: -1,
        });
        appliedCount += 1;
        break;
      }
      case 'add_quest':
        draft.dataTables.quests.push({
          id: makeStableId('qst'),
          titleTh: op.titleTh,
          targetType: op.targetType,
          targetCount: op.targetCount,
          rewardGold: op.rewardGold,
          rewardExp: 30,
          rewardItemId: null,
        });
        appliedCount += 1;
        break;
      case 'update_atmosphere':
        draft.scenes = draft.scenes.map((s) =>
          s.id === draft.activeSceneId
            ? {
                ...s,
                worldAtmosphere: {
                  timeOfDay: op.timeOfDay,
                  weather: op.weather,
                  weatherIntensity: 0.45,
                },
              }
            : s
        );
        appliedCount += 1;
        break;
    }
  }

  const validated = ProjectSchema.safeParse(draft);
  if (!validated.success) {
    return {
      ok: false,
      nextProject: previousProject,
      previousProject,
      appliedCount: 0,
      errorTh: 'การเปลี่ยนแปลงไม่ผ่าน Project Schema จึง Rollback อัตโนมัติ',
    };
  }
  return { ok: true, nextProject: validated.data, previousProject, appliedCount };
}
