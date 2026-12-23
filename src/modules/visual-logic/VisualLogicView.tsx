import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  GitBranch,
  Layers,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useStudio } from '../../core/state/StudioContext.js';
import {
  createLogicRuntimeState,
  dispatchLogicEvent,
  LOGIC_RULE_TEMPLATES,
  LogicRuntimeState,
  validateVisualLogic,
} from '../../shared/logic/visualLogicEngine.js';
import {
  LogicActionType,
  LogicEventType,
  LogicRule,
  makeStableId,
} from '../../shared/schema/projectSchema.js';

const EVENT_LABELS: Record<LogicEventType, string> = {
  on_start: 'เมื่อเริ่มเกม (Start)',
  on_collect: 'เมื่อเก็บไอเท็ม/เหรียญ (Collect)',
  on_collision: 'เมื่อชนวัตถุ (Collision)',
  on_interact: 'เมื่อกดโต้ตอบ (Interact)',
  on_timer: 'เมื่อครบเวลา (Timer)',
  on_button_click: 'เมื่อกดปุ่ม UI (Button)',
  on_hp_zero: 'เมื่อ HP หมด (HP = 0)',
  on_custom: 'เหตุการณ์กำหนดเอง (Custom)',
};

const ACTION_LABELS: Record<LogicActionType, string> = {
  add_score: 'เพิ่มคะแนน (+Score)',
  add_gold: 'เพิ่มเหรียญ (+Gold)',
  heal_hp: 'ฟื้นพลังชีวิต (+HP)',
  damage_hp: 'ลดพลังชีวิต (-HP)',
  set_variable: 'ตั้งค่าตัวแปร (Set Var)',
  add_variable: 'บวกค่าตัวแปร (Add Var)',
  show_message: 'แสดงข้อความ (Message)',
  win_game: 'ชนะเกม (Win)',
  lose_game: 'แพ้เกม (Lose)',
  change_scene: 'เปลี่ยนฉาก (Change Scene)',
  play_vfx: 'เล่นเอฟเฟกต์ VFX (Play VFX)',
  trigger_event: 'เรียก Event ต่อ (Trigger)',
};

export function VisualLogicView() {
  const { activeProject, updateActiveProject, saveActiveProject, setScreen, settings, showToast } = useStudio();
  const isEasyDefault = settings.editorMode === 'easy';
  const [tab, setTab] = useState<'easy' | 'graph' | 'simulator'>(isEasyDefault ? 'easy' : 'graph');

  // Easy ECA builder states
  const [ruleName, setRuleName] = useState('');
  const [eventType, setEventType] = useState<LogicEventType>('on_collect');
  const [eventTag, setEventTag] = useState('');
  const [useCond, setUseCond] = useState(false);
  const [condVar, setCondVar] = useState('score');
  const [condOp, setCondOp] = useState<'==' | '!=' | '>=' | '<=' | '>' | '<'>('>=');
  const [condVal, setCondVal] = useState('10');
  const [actionType, setActionType] = useState<LogicActionType>('add_score');
  const [actionTarget, setActionTarget] = useState('');
  const [actionValue, setActionValue] = useState('10');

  // Variable form states
  const [varName, setVarName] = useState('');
  const [varType, setVarType] = useState<'number' | 'boolean' | 'string'>('number');
  const [varInit, setVarInit] = useState('0');

  // Graph states
  const [graphSearch, setGraphSearch] = useState('');
  const [graphZoom, setGraphZoom] = useState(1);

  // Simulator state
  const [simState, setSimState] = useState<LogicRuntimeState | null>(null);
  const [simTag, setSimTag] = useState('');

  useEffect(() => {
    setSimState(null);
  }, [activeProject?.id]);

  const diagnostics = useMemo(
    () => (activeProject ? validateVisualLogic(activeProject) : []),
    [activeProject]
  );

  if (!activeProject) {
    return (
      <div className="card" style={{ maxWidth: 640, margin: '40px auto', textAlign: 'center' }}>
        <h2>Visual Logic Studio (สร้างตรรกะเกมแบบไม่เขียนโค้ด)</h2>
        <p style={{ color: '#94A3B8' }}>กรุณาเปิดหรือสร้างโปรเจกต์ก่อนเริ่มสร้าง Event-Condition-Action</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 14 }}>
          <button className="btn btn-primary" onClick={() => setScreen('new-game')}>สร้างเกมใหม่</button>
          <button className="btn" onClick={() => setScreen('projects')}>คลังโปรเจกต์</button>
        </div>
      </div>
    );
  }

  const activeSim =
    simState && simState.activeSceneId ? simState : createLogicRuntimeState(activeProject);

  const parseTypedValue = (raw: string): number | boolean | string => {
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    if (raw.trim() !== '' && Number.isFinite(Number(raw))) return Number(raw);
    return raw;
  };

  const handleAddRule = () => {
    const cleanName = ruleName.trim() || `${EVENT_LABELS[eventType]} → ${ACTION_LABELS[actionType]}`;
    const newRule: LogicRule = {
      id: makeStableId('rul'),
      nameTh: cleanName.slice(0, 140),
      enabled: true,
      eventType,
      eventTag: eventTag.trim(),
      conditions: useCond
        ? [
            {
              id: makeStableId('cnd'),
              variableName: condVar.trim() || 'score',
              operator: condOp,
              compareValue: parseTypedValue(condVal),
            },
          ]
        : [],
      actions: [
        {
          id: makeStableId('act'),
          type: actionType,
          target: actionTarget.trim(),
          value: parseTypedValue(actionValue),
        },
      ],
      nodeLayout: {
        x: 40 + (activeProject.visualLogic.rules.length % 2) * 320,
        y: 40 + Math.floor(activeProject.visualLogic.rules.length / 2) * 120,
      },
    };
    updateActiveProject((proj) => ({
      ...proj,
      visualLogic: {
        ...proj.visualLogic,
        rules: [...proj.visualLogic.rules, newRule],
      },
    }));
    setRuleName('');
    showToast('success', `เพิ่มกฎ "${newRule.nameTh}" เรียบร้อย`);
  };

  const handleAddVariable = () => {
    const clean = varName.trim().replace(/\s+/g, '_');
    if (!clean) return;
    if (activeProject.visualLogic.variables.some((v) => v.name === clean)) {
      showToast('error', `มีตัวแปร "${clean}" อยู่แล้ว`);
      return;
    }
    const initVal =
      varType === 'boolean'
        ? varInit === 'true'
        : varType === 'number'
          ? Number.isFinite(Number(varInit))
            ? Number(varInit)
            : 0
          : varInit;
    updateActiveProject((proj) => ({
      ...proj,
      visualLogic: {
        ...proj.visualLogic,
        variables: [
          ...proj.visualLogic.variables,
          { id: makeStableId('var'), name: clean, type: varType, initialValue: initVal },
        ],
      },
    }));
    setVarName('');
    showToast('success', `สร้างตัวแปร "${clean}" สำเร็จ`);
  };

  const handleInstallTemplate = (tplKey: string) => {
    const tpl = LOGIC_RULE_TEMPLATES.find((t) => t.key === tplKey);
    if (!tpl) return;
    const rule = tpl.buildRule();
    updateActiveProject((proj) => {
      const needsHasKey =
        rule.conditions.some((c) => c.variableName === 'hasKey') &&
        !proj.visualLogic.variables.some((v) => v.name === 'hasKey');
      return {
        ...proj,
        visualLogic: {
          variables: needsHasKey
            ? [...proj.visualLogic.variables, { id: makeStableId('var'), name: 'hasKey', type: 'boolean', initialValue: false }]
            : proj.visualLogic.variables,
          rules: [...proj.visualLogic.rules, rule],
        },
      };
    });
    showToast('success', `เพิ่มเทมเพลต "${tpl.nameTh}" แล้ว`);
  };

  const filteredRules = activeProject.visualLogic.rules.filter((r) => {
    const q = graphSearch.trim().toLowerCase();
    if (!q) return true;
    return r.nameTh.toLowerCase().includes(q) || r.eventType.toLowerCase().includes(q);
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header */}
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <GitBranch size={20} color="#A855F7" />
            Visual Logic Studio ({activeProject.name})
          </h2>
          <div style={{ fontSize: 13, color: '#94A3B8', marginTop: 4 }}>
            กฎตรรกะ {activeProject.visualLogic.rules.length} ข้อ • ตัวแปร {activeProject.visualLogic.variables.length} ตัว • ทำงานปลอดภัยแบบ No-Code 100%
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${tab === 'easy' ? 'btn-primary' : ''}`}
            data-testid="tab-logic-easy"
            onClick={() => setTab('easy')}
          >
            <Sparkles size={14} /> Easy Mode (ECA)
          </button>
          <button
            type="button"
            className={`btn btn-sm ${tab === 'graph' ? 'btn-primary' : ''}`}
            data-testid="tab-logic-graph"
            onClick={() => setTab('graph')}
          >
            <Layers size={14} /> Node Graph
          </button>
          <button
            type="button"
            className={`btn btn-sm ${tab === 'simulator' ? 'btn-primary' : ''}`}
            data-testid="tab-logic-simulator"
            onClick={() => setTab('simulator')}
          >
            <Zap size={14} /> Event Simulator
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            data-testid="btn-save-logic"
            onClick={() => void saveActiveProject()}
          >
            <Save size={14} /> บันทึก (Ctrl+S)
          </button>
        </div>
      </div>

      {/* Validation Diagnostics */}
      {diagnostics.length > 0 && (
        <div
          className="card"
          data-testid="logic-diagnostics-banner"
          style={{ borderColor: '#F59E0B', background: 'rgba(245,158,11,0.1)' }}
        >
          <div style={{ fontWeight: 600, color: '#FBBF24', display: 'flex', alignItems: 'center', gap: 6 }}>
            <AlertTriangle size={15} /> ตรวจพบจุดที่ควรตรวจสอบในตรรกะ ({diagnostics.length})
          </div>
          <ul style={{ margin: '6px 0 0 18px', fontSize: 13, color: '#FDE68A' }}>
            {diagnostics.map((d, idx) => (
              <li key={idx}>{d.messageTh}</li>
            ))}
          </ul>
        </div>
      )}

      {/* TAB 1: EASY MODE (SENTENCE BUILDER + VARIABLES + TEMPLATES) */}
      {tab === 'easy' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 16 }}>
          <div className="card">
            <h3 style={{ marginTop: 0 }}>สร้างกฎแบบประโยคอ่านง่าย (เมื่อ → ถ้า → ทำ)</h3>
            <div style={{ display: 'grid', gap: 10, padding: 12, borderRadius: 10, background: '#0F1426', border: '1px solid #2A335A' }}>
              <input
                type="text"
                className="input"
                data-testid="input-rule-name"
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                placeholder="ชื่อกฎ (ไม่บังคับ) เช่น เก็บเหรียญแล้วได้คะแนน"
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label style={{ fontSize: 12, color: '#22D3EE' }}>1. เมื่อเกิดเหตุการณ์ (Event):</label>
                  <select className="input" value={eventType} onChange={(e) => setEventType(e.target.value as LogicEventType)} style={{ width: '100%', marginTop: 4 }}>
                    {(Object.keys(EVENT_LABELS) as LogicEventType[]).map((k) => (
                      <option key={k} value={k}>{EVENT_LABELS[k]}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    className="input"
                    value={eventTag}
                    onChange={(e) => setEventTag(e.target.value)}
                    placeholder="Tag (ไม่บังคับ) เช่น door, npc"
                    style={{ width: '100%', marginTop: 4 }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, color: '#A855F7' }}>3. ให้ทำคำสั่ง (Action):</label>
                  <select className="input" value={actionType} onChange={(e) => setActionType(e.target.value as LogicActionType)} style={{ width: '100%', marginTop: 4 }}>
                    {(Object.keys(ACTION_LABELS) as LogicActionType[]).map((k) => (
                      <option key={k} value={k}>{ACTION_LABELS[k]}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={useCond} onChange={(e) => setUseCond(e.target.checked)} />
                  2. เพิ่มเงื่อนไข (Condition):
                </label>
                {useCond && (
                  <>
                    <input type="text" className="input" value={condVar} onChange={(e) => setCondVar(e.target.value)} placeholder="ตัวแปร เช่น score" style={{ width: 110 }} />
                    <select className="input" value={condOp} onChange={(e) => setCondOp(e.target.value as typeof condOp)}>
                      <option value=">=">&gt;=</option>
                      <option value="==">==</option>
                      <option value="!=">!=</option>
                      <option value="<=">&lt;=</option>
                      <option value=">">&gt;</option>
                      <option value="<">&lt;</option>
                    </select>
                    <input type="text" className="input" value={condVal} onChange={(e) => setCondVal(e.target.value)} placeholder="ค่าเทียบ" style={{ width: 90 }} />
                  </>
                )}
              </div>

              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                {(actionType === 'set_variable' || actionType === 'add_variable' || actionType === 'change_scene' || actionType === 'trigger_event') && (
                  <input
                    type="text"
                    className="input"
                    value={actionTarget}
                    onChange={(e) => setActionTarget(e.target.value)}
                    placeholder={actionType === 'change_scene' ? 'Scene ID' : 'ชื่อตัวแปร / Event'}
                    style={{ width: 150 }}
                  />
                )}
                <input
                  type="text"
                  className="input"
                  data-testid="input-action-value"
                  value={actionValue}
                  onChange={(e) => setActionValue(e.target.value)}
                  placeholder="ค่า (เช่น 10 หรือ ข้อความ)"
                  style={{ flex: 1 }}
                />
                <button type="button" className="btn btn-primary btn-sm" data-testid="btn-add-rule" onClick={handleAddRule}>
                  <Plus size={14} /> เพิ่มกฎนี้
                </button>
              </div>
            </div>

            <h3 style={{ marginTop: 18 }}>กฎทั้งหมดในโปรเจกต์ ({activeProject.visualLogic.rules.length})</h3>
            <div style={{ display: 'grid', gap: 8, maxHeight: 280, overflowY: 'auto' }}>
              {activeProject.visualLogic.rules.map((r) => (
                <div
                  key={r.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: '#0F1426',
                    border: `1px solid ${r.enabled ? '#2A335A' : '#1E293B'}`,
                    opacity: r.enabled ? 1 : 0.6,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{r.nameTh}</div>
                    <div style={{ fontSize: 12, color: '#94A3B8' }}>
                      {EVENT_LABELS[r.eventType]} → {r.actions.map((a) => `${ACTION_LABELS[a.type]} (${a.value})`).join(', ')}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        updateActiveProject((proj) => ({
                          ...proj,
                          visualLogic: {
                            ...proj.visualLogic,
                            rules: proj.visualLogic.rules.map((item) =>
                              item.id === r.id ? { ...item, enabled: !item.enabled } : item
                            ),
                          },
                        }))
                      }
                    >
                      {r.enabled ? 'เปิด' : 'ปิด'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() =>
                        updateActiveProject((proj) => ({
                          ...proj,
                          visualLogic: {
                            ...proj.visualLogic,
                            rules: proj.visualLogic.rules.filter((item) => item.id !== r.id),
                          },
                        }))
                      }
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>ตัวแปรในเกม (Variables)</h3>
              <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                <input
                  type="text"
                  data-testid="input-var-name"
                  className="input"
                  value={varName}
                  onChange={(e) => setVarName(e.target.value)}
                  placeholder="ชื่อตัวแปร เช่น keyCount"
                  style={{ flex: 1 }}
                />
                <select className="input" value={varType} onChange={(e) => setVarType(e.target.value as typeof varType)}>
                  <option value="number">ตัวเลข</option>
                  <option value="boolean">จริง/เท็จ</option>
                  <option value="string">ข้อความ</option>
                </select>
                <input type="text" className="input" value={varInit} onChange={(e) => setVarInit(e.target.value)} style={{ width: 65 }} />
                <button type="button" className="btn btn-primary btn-sm" data-testid="btn-add-var" onClick={handleAddVariable}>
                  <Plus size={14} />
                </button>
              </div>
              <div style={{ display: 'grid', gap: 6 }}>
                {activeProject.visualLogic.variables.map((v) => (
                  <div key={v.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 10px', background: '#0F1426', borderRadius: 6, fontSize: 13 }}>
                    <span><strong>{v.name}</strong> ({v.type})</span>
                    <span style={{ color: '#22D3EE' }}>ค่าเริ่มต้น: {String(v.initialValue)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="card">
              <h3 style={{ marginTop: 0 }}>เทมเพลตตรรกะสำเร็จรูป (1 คลิก)</h3>
              <div style={{ display: 'grid', gap: 8 }}>
                {LOGIC_RULE_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.key}
                    type="button"
                    data-testid={`tpl-logic-${tpl.key}`}
                    className="btn btn-sm"
                    style={{ justifyContent: 'space-between', textAlign: 'left' }}
                    onClick={() => handleInstallTemplate(tpl.key)}
                  >
                    <span>{tpl.nameTh}</span>
                    <Plus size={13} color="#A855F7" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ADVANCED NODE GRAPH */}
      {tab === 'graph' && (
        <div className="card" data-testid="node-graph-canvas">
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 12 }}>
            <Search size={15} color="#94A3B8" />
            <input
              type="text"
              className="input"
              value={graphSearch}
              onChange={(e) => setGraphSearch(e.target.value)}
              placeholder="ค้นหา Node ตามชื่อกฎหรือ Event..."
              style={{ width: 260 }}
            />
            <button type="button" className="btn btn-sm" onClick={() => setGraphZoom((z) => Math.max(0.7, Number((z - 0.1).toFixed(1))))}>
              <ZoomOut size={14} />
            </button>
            <span style={{ fontSize: 12 }}>{Math.round(graphZoom * 100)}%</span>
            <button type="button" className="btn btn-sm" onClick={() => setGraphZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(1))))}>
              <ZoomIn size={14} />
            </button>
          </div>

          <div
            style={{
              position: 'relative',
              height: 440,
              overflow: 'auto',
              background: '#090C18',
              backgroundImage: 'radial-gradient(#2A335A 1px, transparent 1px)',
              backgroundSize: '20px 20px',
              borderRadius: 10,
              border: '1px solid #2A335A',
              padding: 20,
            }}
          >
            <div style={{ transform: `scale(${graphZoom})`, transformOrigin: 'top left', display: 'grid', gap: 18 }}>
              {filteredRules.map((rule) => (
                <div
                  key={rule.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 18,
                    padding: 12,
                    borderRadius: 12,
                    background: 'rgba(18, 22, 41, 0.9)',
                    border: '1px solid #2A335A',
                    width: 'fit-content',
                  }}
                >
                  {/* Event Node */}
                  <div style={{ padding: '8px 12px', borderRadius: 8, background: '#0F172A', border: '1px solid #22D3EE', minWidth: 165 }}>
                    <div style={{ fontSize: 10, color: '#22D3EE', fontWeight: 700 }}>EVENT</div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{EVENT_LABELS[rule.eventType]}</div>
                  </div>
                  <svg width="36" height="20">
                    <path d="M 0 10 C 14 10, 22 10, 36 10" stroke="#22D3EE" strokeWidth="2" fill="none" />
                  </svg>
                  {/* Condition Node */}
                  <div style={{ padding: '8px 12px', borderRadius: 8, background: '#0F172A', border: '1px solid #FBBF24', minWidth: 150 }}>
                    <div style={{ fontSize: 10, color: '#FBBF24', fontWeight: 700 }}>CONDITION</div>
                    <div style={{ fontSize: 12 }}>
                      {rule.conditions.length === 0
                        ? 'ทำงานทันที (Always)'
                        : rule.conditions.map((c) => `${c.variableName} ${c.operator} ${String(c.compareValue)}`).join(' && ')}
                    </div>
                  </div>
                  <svg width="36" height="20">
                    <path d="M 0 10 C 14 10, 22 10, 36 10" stroke="#A855F7" strokeWidth="2" fill="none" />
                  </svg>
                  {/* Action Node */}
                  <div style={{ padding: '8px 12px', borderRadius: 8, background: '#0F172A', border: '1px solid #A855F7', minWidth: 185 }}>
                    <div style={{ fontSize: 10, color: '#A855F7', fontWeight: 700 }}>ACTION</div>
                    <div style={{ fontSize: 12 }}>
                      {rule.actions.map((a) => `${ACTION_LABELS[a.type]}: ${String(a.value)}`).join(' | ')}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: EVENT SIMULATOR & DEBUGGER (User Addition #5) */}
      {tab === 'simulator' && (
        <div data-testid="event-simulator-panel" style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: 16 }}>
          <div className="card">
            <h3 style={{ marginTop: 0 }}>จำลองการยิง Event (Event Simulator)</h3>
            <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              <input
                type="text"
                className="input"
                value={simTag}
                onChange={(e) => setSimTag(e.target.value)}
                placeholder="Tag เป้าหมาย (ไม่บังคับ) เช่น door"
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setSimState(createLogicRuntimeState(activeProject))}
              >
                <RotateCcw size={13} /> รีเซ็ตสถานะ
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {(Object.keys(EVENT_LABELS) as LogicEventType[]).map((ev) => (
                <button
                  key={ev}
                  type="button"
                  data-testid={`sim-fire-${ev}`}
                  className="btn btn-sm btn-primary"
                  onClick={() =>
                    setSimState((prev) =>
                      dispatchLogicEvent(
                        activeProject,
                        prev ?? createLogicRuntimeState(activeProject),
                        ev,
                        simTag
                      )
                    )
                  }
                >
                  <Play size={12} /> {ev}
                </button>
              ))}
            </div>

            <h4 style={{ marginTop: 18, marginBottom: 8 }}>Variable Watch (ค่าตัวแปรสด)</h4>
            <div style={{ padding: 10, borderRadius: 8, background: '#0F1426', fontSize: 13, display: 'grid', gap: 4 }}>
              <div>Score: <strong style={{ color: '#22D3EE' }}>{activeSim.score}</strong> • Gold: <strong style={{ color: '#FBBF24' }}>{activeSim.gold}</strong> • HP: <strong>{activeSim.hp}/{activeSim.maxHp}</strong> • Status: <strong>{activeSim.status}</strong></div>
              {Object.entries(activeSim.variables).map(([k, v]) => (
                <div key={k} style={{ color: '#CBD5E1' }}>{k} = <strong>{String(v)}</strong></div>
              ))}
            </div>
          </div>

          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h3 style={{ margin: 0 }}>Event Trace Log (จำกัด 100 รายการ)</h3>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setSimState((prev) => ({ ...(prev ?? activeSim), traceLog: [] }))}
              >
                ล้าง Log
              </button>
            </div>
            <div style={{ display: 'grid', gap: 6, maxHeight: 360, overflowY: 'auto' }}>
              {activeSim.traceLog.length === 0 ? (
                <div style={{ color: '#94A3B8', fontSize: 13 }}>กดปุ่ม Event ทางซ้ายเพื่อดูผลการทำงานของกฎแต่ละข้อ</div>
              ) : (
                [...activeSim.traceLog].reverse().map((tr, i) => (
                  <div
                    key={i}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: '#0F1426',
                      borderLeft: `3px solid ${
                        tr.outcome === 'executed' ? '#22C55E' : tr.outcome === 'loop_capped' ? '#EF4444' : '#F59E0B'
                      }`,
                      fontSize: 12,
                    }}
                  >
                    <div><strong>#{tr.step} [{tr.eventType}]</strong> — {tr.ruleNameTh}</div>
                    <div style={{ color: '#94A3B8', marginTop: 2 }}>{tr.detailTh}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
