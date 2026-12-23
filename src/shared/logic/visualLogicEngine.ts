import {
  GameProject,
  LogicCondition,
  LogicEventType,
  LogicRule,
  makeStableId,
} from '../schema/projectSchema.js';

export const MAX_EXECUTION_STEPS = 64;
export const MAX_CHAIN_DEPTH = 6;
export const MAX_TRACE_ENTRIES = 100;

export interface LogicDiagnostic {
  ruleId: string;
  ruleNameTh: string;
  field: string;
  severity: 'error' | 'warning';
  messageTh: string;
}

export interface LogicTraceEntry {
  step: number;
  eventType: LogicEventType;
  ruleNameTh: string;
  outcome: 'executed' | 'skipped_condition' | 'loop_capped';
  detailTh: string;
}

export interface LogicRuntimeState {
  score: number;
  gold: number;
  hp: number;
  maxHp: number;
  status: 'running' | 'won' | 'lost';
  activeSceneId: string;
  variables: Record<string, number | boolean | string>;
  messages: string[];
  audioEffects?: Array<{ kind: 'sfx' | 'bgm'; url: string }>;
  vfxEffects?: Array<{ target: string; presetId: string }>;
  traceLog: LogicTraceEntry[];
  stepCounter: number;
}

export interface LogicRuleTemplate {
  key: string;
  nameTh: string;
  descriptionTh: string;
  buildRule: () => LogicRule;
}

export const LOGIC_RULE_TEMPLATES: LogicRuleTemplate[] = [
  {
    key: 'tpl_coin_collect',
    nameTh: 'เก็บเหรียญ → +10 คะแนน +5 เหรียญ',
    descriptionTh: 'เพิ่มคะแนนและเหรียญทองอัตโนมัติเมื่อเก็บไอเท็ม',
    buildRule: () => ({
      id: makeStableId('rul'),
      nameTh: 'เก็บเหรียญ → +10 คะแนน +5 เหรียญ',
      enabled: true,
      eventType: 'on_collect',
      eventTag: '',
      conditions: [],
      actions: [
        { id: makeStableId('act'), type: 'add_score', target: '', value: 10 },
        { id: makeStableId('act'), type: 'add_gold', target: '', value: 5 },
      ],
      nodeLayout: { x: 40, y: 40 },
    }),
  },
  {
    key: 'tpl_door_key',
    nameTh: 'เปิดประตูชัยชนะเมื่อมีกุญแจ (hasKey == true)',
    descriptionTh: 'ตรวจสอบตัวแปร hasKey ก่อนประกาศชนะเกม',
    buildRule: () => ({
      id: makeStableId('rul'),
      nameTh: 'เปิดประตูเมื่อมีกุญแจ → ชนะเกม',
      enabled: true,
      eventType: 'on_collision',
      eventTag: 'door',
      conditions: [{ id: makeStableId('cnd'), variableName: 'hasKey', operator: '==', compareValue: true }],
      actions: [
        { id: makeStableId('act'), type: 'show_message', target: '', value: 'ไขประตูสำเร็จ!' },
        { id: makeStableId('act'), type: 'win_game', target: '', value: 'ยินดีด้วย! คุณผ่านด่านแล้ว' },
      ],
      nodeLayout: { x: 40, y: 150 },
    }),
  },
  {
    key: 'tpl_npc_quest',
    nameTh: 'คุย NPC → มอบภารกิจและ +20 เหรียญ',
    descriptionTh: 'แสดงข้อความ NPC และให้รางวัลต้อนรับ',
    buildRule: () => ({
      id: makeStableId('rul'),
      nameTh: 'คุย NPC → แสดงข้อความ & +20 เหรียญ',
      enabled: true,
      eventType: 'on_interact',
      eventTag: 'npc',
      conditions: [],
      actions: [
        { id: makeStableId('act'), type: 'show_message', target: '', value: 'ผู้เฒ่า: รับเหรียญนำโชคไปสิ!' },
        { id: makeStableId('act'), type: 'add_gold', target: '', value: 20 },
      ],
      nodeLayout: { x: 40, y: 260 },
    }),
  },
  {
    key: 'tpl_enemy_reward',
    nameTh: 'ชนศัตรู → เสียพลังชีวิต 1 หน่วย',
    descriptionTh: 'ลด HP เมื่อชนกับศัตรูหรือกับดัก',
    buildRule: () => ({
      id: makeStableId('rul'),
      nameTh: 'ชนศัตรู → ลด HP 1',
      enabled: true,
      eventType: 'on_collision',
      eventTag: 'enemy',
      conditions: [],
      actions: [{ id: makeStableId('act'), type: 'damage_hp', target: '', value: 1 }],
      nodeLayout: { x: 340, y: 40 },
    }),
  },
  {
    key: 'tpl_timer_puzzle',
    nameTh: 'จับเวลา → เพิ่มคะแนนโบนัส 5',
    descriptionTh: 'ทุกครั้งที่ตัวจับเวลาทำงาน จะเพิ่มคะแนน',
    buildRule: () => ({
      id: makeStableId('rul'),
      nameTh: 'ตัวจับเวลา → +5 คะแนน',
      enabled: true,
      eventType: 'on_timer',
      eventTag: '',
      conditions: [],
      actions: [{ id: makeStableId('act'), type: 'add_score', target: '', value: 5 }],
      nodeLayout: { x: 340, y: 150 },
    }),
  },
  {
    key: 'tpl_shop_button',
    nameTh: 'กดปุ่มซื้อยา → +2 HP',
    descriptionTh: 'ฟื้นพลังชีวิตเมื่อกดปุ่มในหน้าจอเกม',
    buildRule: () => ({
      id: makeStableId('rul'),
      nameTh: 'กดปุ่มฟื้นพลัง → +2 HP',
      enabled: true,
      eventType: 'on_button_click',
      eventTag: 'heal_btn',
      conditions: [],
      actions: [{ id: makeStableId('act'), type: 'heal_hp', target: '', value: 2 }],
      nodeLayout: { x: 340, y: 260 },
    }),
  },
];

export function validateVisualLogic(project: GameProject): LogicDiagnostic[] {
  const diags: LogicDiagnostic[] = [];
  const declaredVars = new Set(project.visualLogic.variables.map((v) => v.name));
  const builtinVars = new Set(['score', 'gold', 'hp']);
  const validSceneIds = new Set(project.scenes.map((s) => s.id));

  // Build trigger graph to detect cycles between custom events
  const edges = new Map<string, string[]>();
  for (const rule of project.visualLogic.rules) {
    if (!rule.enabled) continue;
    const src = rule.eventType === 'on_custom' ? `custom:${rule.eventTag}` : rule.eventType;
    for (const act of rule.actions) {
      if (act.type === 'trigger_event' && act.target) {
        const dst = act.target.startsWith('on_') ? act.target : `custom:${act.target}`;
        const list = edges.get(src) ?? [];
        list.push(dst);
        edges.set(src, list);
      }
    }
  }

  for (const rule of project.visualLogic.rules) {
    for (const cond of rule.conditions) {
      if (!declaredVars.has(cond.variableName) && !builtinVars.has(cond.variableName)) {
        diags.push({
          ruleId: rule.id,
          ruleNameTh: rule.nameTh,
          field: `condition:${cond.variableName}`,
          severity: 'error',
          messageTh: `กฎ "${rule.nameTh}" อ้างอิงตัวแปร "${cond.variableName}" ที่ยังไม่ได้สร้าง`,
        });
      }
    }

    for (const act of rule.actions) {
      if ((act.type === 'set_variable' || act.type === 'add_variable') && !declaredVars.has(act.target)) {
        diags.push({
          ruleId: rule.id,
          ruleNameTh: rule.nameTh,
          field: `action:${act.target}`,
          severity: 'error',
          messageTh: `กฎ "${rule.nameTh}" พยายามแก้ตัวแปร "${act.target}" ที่ยังไม่ได้ประกาศ`,
        });
      }
      if (act.type === 'change_scene' && act.target && !validSceneIds.has(act.target)) {
        diags.push({
          ruleId: rule.id,
          ruleNameTh: rule.nameTh,
          field: `change_scene:${act.target}`,
          severity: 'error',
          messageTh: `กฎ "${rule.nameTh}" สั่งเปลี่ยนไปฉาก (${act.target}) ที่ไม่มีอยู่ในโปรเจกต์`,
        });
      }
      if (act.type === 'trigger_event') {
        const dst = act.target.startsWith('on_') ? act.target : `custom:${act.target}`;
        const src = rule.eventType === 'on_custom' ? `custom:${rule.eventTag}` : rule.eventType;
        if (dst === src || (edges.get(dst)?.includes(src) ?? false)) {
          diags.push({
            ruleId: rule.id,
            ruleNameTh: rule.nameTh,
            field: `trigger_event:${act.target}`,
            severity: 'warning',
            messageTh: `กฎ "${rule.nameTh}" มีการเรียก Event วนลูป (ระบบจะจำกัดไม่เกิน ${MAX_CHAIN_DEPTH} ชั้นอัตโนมัติ)`,
          });
        }
      }
    }
  }
  return diags;
}

export function createLogicRuntimeState(project: GameProject): LogicRuntimeState {
  const vars: Record<string, number | boolean | string> = {};
  for (const v of project.visualLogic.variables) {
    vars[v.name] = v.initialValue;
  }
  const statsMod = project.modules.find((m) => m.moduleKey === 'mod_player_stats' && m.enabled);
  const startHp = Math.max(1, Number(statsMod?.config?.startHp ?? 5));
  const startGold = Math.max(0, Number(statsMod?.config?.startGold ?? 50));

  return {
    score: 0,
    gold: startGold,
    hp: startHp,
    maxHp: startHp,
    status: 'running',
    activeSceneId: project.activeSceneId,
    variables: vars,
    messages: [],
    audioEffects: [],
    traceLog: [],
    stepCounter: 0,
  };
}

function evaluateCondition(cond: LogicCondition, state: LogicRuntimeState): boolean {
  const left =
    cond.variableName === 'score'
      ? state.score
      : cond.variableName === 'gold'
        ? state.gold
        : cond.variableName === 'hp'
          ? state.hp
          : Object.hasOwn(state.variables, cond.variableName)
            ? state.variables[cond.variableName]
            : undefined;
  if (left === undefined) return false;
  const right = cond.compareValue;

  switch (cond.operator) {
    case '==':
      return left === right;
    case '!=':
      return left !== right;
    case '>=':
    case '<=':
    case '>':
    case '<': {
      if (typeof left === 'boolean' || typeof right === 'boolean') return false;
      const ln = typeof left === 'number' ? left : left.trim() !== '' ? Number(left) : NaN;
      const rn = typeof right === 'number' ? right : right.trim() !== '' ? Number(right) : NaN;
      if (!Number.isFinite(ln) || !Number.isFinite(rn)) return false;
      if (cond.operator === '>=') return ln >= rn;
      if (cond.operator === '<=') return ln <= rn;
      if (cond.operator === '>') return ln > rn;
      return ln < rn;
    }
    default:
      return false;
  }
}

export function dispatchLogicEvent(
  project: GameProject,
  prevState: LogicRuntimeState,
  eventType: LogicEventType,
  eventTag = '',
  depth = 0,
  dispatchBudget: { count: number } = { count: 0 }
): LogicRuntimeState {
  let state: LogicRuntimeState = {
    ...prevState,
    variables: { ...prevState.variables },
    messages: [...prevState.messages],
    traceLog: [...prevState.traceLog],
  };

  const pushTrace = (entry: Omit<LogicTraceEntry, 'step'>) => {
    state.stepCounter += 1;
    state.traceLog.push({ step: state.stepCounter, ...entry });
    if (state.traceLog.length > MAX_TRACE_ENTRIES) {
      state.traceLog = state.traceLog.slice(-MAX_TRACE_ENTRIES);
    }
  };

  if (depth >= MAX_CHAIN_DEPTH || dispatchBudget.count >= MAX_EXECUTION_STEPS) {
    pushTrace({
      eventType,
      ruleNameTh: 'Loop Guard',
      outcome: 'loop_capped',
      detailTh: `หยุดการทำงานซ้อนเกินขอบเขต (depth=${depth}, dispatchSteps=${dispatchBudget.count})`,
    });
    return state;
  }

  const matchingRules = project.visualLogic.rules.filter(
    (r) =>
      r.enabled &&
      r.eventType === eventType &&
      (!r.eventTag || r.eventTag === eventTag)
  );

  for (const rule of matchingRules) {
    if (dispatchBudget.count >= MAX_EXECUTION_STEPS) {
      pushTrace({
        eventType,
        ruleNameTh: rule.nameTh,
        outcome: 'loop_capped',
        detailTh: `เกินจำนวนคำสั่งสูงสุดต่อรอบ (${MAX_EXECUTION_STEPS})`,
      });
      break;
    }
    dispatchBudget.count += 1;

    const allOk = rule.conditions.every((c) => evaluateCondition(c, state));
    if (!allOk) {
      pushTrace({
        eventType,
        ruleNameTh: rule.nameTh,
        outcome: 'skipped_condition',
        detailTh: 'เงื่อนไขไม่เป็นจริง จึงข้ามกฎนี้',
      });
      continue;
    }

    const pendingTriggers: Array<{ type: LogicEventType; tag: string }> = [];

    for (const act of rule.actions) {
      switch (act.type) {
        case 'add_score': {
          const delta = Number(act.value);
          if (Number.isFinite(delta)) state.score = Math.max(0, state.score + delta);
          break;
        }
        case 'add_gold': {
          const delta = Number(act.value);
          if (Number.isFinite(delta)) state.gold = Math.max(0, state.gold + delta);
          break;
        }
        case 'heal_hp': {
          const delta = Number(act.value);
          if (Number.isFinite(delta) && delta > 0) state.hp = Math.min(state.maxHp, state.hp + delta);
          break;
        }
        case 'damage_hp': {
          const delta = Number(act.value);
          if (Number.isFinite(delta) && delta > 0) {
            state.hp = Math.max(0, state.hp - delta);
            if (state.hp === 0) {
              state.status = 'lost';
              pendingTriggers.push({ type: 'on_hp_zero', tag: '' });
            }
          }
          break;
        }
        case 'set_variable':
          if (act.target && act.target !== '__proto__' && act.target !== 'constructor' && act.target !== 'prototype') {
            if (act.target === 'score' && Number.isFinite(Number(act.value))) state.score = Math.max(0, Number(act.value));
            else if (act.target === 'gold' && Number.isFinite(Number(act.value))) state.gold = Math.max(0, Number(act.value));
            else state.variables[act.target] = act.value;
          }
          break;
        case 'add_variable':
          if (act.target && act.target !== '__proto__' && act.target !== 'constructor' && act.target !== 'prototype') {
            const cur = Object.hasOwn(state.variables, act.target) ? Number(state.variables[act.target] ?? 0) : 0;
            const delta = Number(act.value);
            if (Number.isFinite(cur) && Number.isFinite(delta)) {
              state.variables[act.target] = cur + delta;
            }
          }
          break;
        case 'show_message':
          state.messages = [...state.messages.slice(-9), String(act.value)];
          break;
        case 'win_game':
          state.status = 'won';
          state.messages = [...state.messages.slice(-9), String(act.value || 'ชนะเกม!')];
          break;
        case 'lose_game':
          state.status = 'lost';
          state.messages = [...state.messages.slice(-9), String(act.value || 'แพ้เกม')];
          break;
        case 'change_scene':
          if (act.target && project.scenes.some((s) => s.id === act.target)) {
            state.activeSceneId = act.target;
          }
          break;
        case 'play_sfx':
          if (act.value) {
            state.audioEffects = [...(state.audioEffects ?? []).slice(-12), { kind: 'sfx', url: String(act.value) }];
          }
          break;
        case 'play_bgm':
          if (act.value) {
            state.audioEffects = [...(state.audioEffects ?? []).slice(-12), { kind: 'bgm', url: String(act.value) }];
          }
          break;
        case 'play_vfx':
          if (act.value) {
            state.vfxEffects = [
              ...(state.vfxEffects ?? []).slice(-12),
              { target: act.target || 'player', presetId: String(act.value) },
            ];
          }
          break;
        case 'trigger_event':
          if (act.target) {
            pendingTriggers.push({
              type: 'on_custom',
              tag: act.target,
            });
          }
          break;
      }
    }

    pushTrace({
      eventType,
      ruleNameTh: rule.nameTh,
      outcome: 'executed',
      detailTh: `ทำงาน ${rule.actions.length} คำสั่ง (Score=${state.score}, Gold=${state.gold}, HP=${state.hp})`,
    });

    for (const trig of pendingTriggers) {
      state = dispatchLogicEvent(project, state, trig.type, trig.tag, depth + 1, dispatchBudget);
    }
  }

  return state;
}
