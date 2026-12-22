import React, { useEffect, useMemo, useState } from 'react';
import { Backpack, Coins, Save, ScrollText, ShoppingBag, Sparkles, X } from 'lucide-react';
import { GameProject } from '../../shared/schema/projectSchema.js';
import {
  createLogicRuntimeState,
  dispatchLogicEvent,
  LogicRuntimeState,
} from '../../shared/logic/visualLogicEngine.js';
import {
  advanceQuestProgress,
  buyShopItem,
  claimQuestReward,
  craftRecipe,
  createInitialModuleSession,
  parseRuntimeSaveSlot,
  RuntimeModuleSession,
  serializeRuntimeSaveSlot,
  useInventoryItem,
} from '../../shared/modules/moduleRuntimeEngine.js';

export function RuntimeModuleHud({
  project,
  liveScore,
  liveHp,
  liveMaxHp,
}: {
  project: GameProject;
  liveScore?: number;
  liveHp?: number;
  liveMaxHp?: number;
}) {
  const enabledKeys = useMemo(
    () => new Set(project.modules.filter((m) => m.enabled).map((m) => m.moduleKey)),
    [project.modules]
  );

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'bag' | 'shop' | 'quest' | 'logic' | 'save'>(
    enabledKeys.size > 0 ? 'bag' : 'logic'
  );
  const [session, setSession] = useState<RuntimeModuleSession>(() =>
    createInitialModuleSession(project)
  );
  const [logicState, setLogicState] = useState<LogicRuntimeState>(() =>
    dispatchLogicEvent(project, createLogicRuntimeState(project), 'on_start')
  );

  useEffect(() => {
    setSession(createInitialModuleSession(project));
    setLogicState(dispatchLogicEvent(project, createLogicRuntimeState(project), 'on_start'));
    setTab(enabledKeys.size > 0 ? 'bag' : 'logic');
  }, [project.id, enabledKeys.size]);

  const customHudWidgets = useMemo(() => {
    const hud = project.uiLayout.screens.find((s) => s.kind === 'hud') ?? project.uiLayout.screens[0];
    return hud ? hud.widgets.filter((w) => w.visible) : [];
  }, [project.uiLayout.screens]);

  if (enabledKeys.size === 0 && project.visualLogic.rules.length === 0 && customHudWidgets.length === 0) {
    return null;
  }

  const saveKey = (slot: number) => `pop_runtime_save_${project.id}_slot_${slot}`;

  const handleSaveSlot = (slot: number) => {
    try {
      localStorage.setItem(saveKey(slot), serializeRuntimeSaveSlot(session));
      setSession((prev) => ({ ...prev, lastMessageTh: `บันทึกเกมลง Slot ${slot} สำเร็จ` }));
    } catch {
      setSession((prev) => ({ ...prev, lastMessageTh: 'พื้นที่จัดเก็บเต็ม ไม่สามารถบันทึกเซฟเกมได้' }));
    }
  };

  const handleLoadSlot = (slot: number) => {
    const raw = localStorage.getItem(saveKey(slot));
    if (!raw) {
      setSession((prev) => ({ ...prev, lastMessageTh: `Slot ${slot} ยังว่างอยู่` }));
      return;
    }
    const res = parseRuntimeSaveSlot(raw, project.id);
    if (res.ok && res.session) {
      setSession({ ...res.session, lastMessageTh: `โหลดเซฟจาก Slot ${slot} สำเร็จ` });
    } else {
      setSession((prev) => ({ ...prev, lastMessageTh: res.errorTh ?? 'โหลดเซฟไม่สำเร็จ' }));
    }
  };

  return (
    <div data-testid="runtime-module-hud-container">
      {/* V0.7 Custom UI Studio HUD Overlay */}
      {customHudWidgets.map((w) => {
        const boundVal =
          w.bindingKey === 'hp'
            ? `${liveHp ?? logicState.hp}/${liveMaxHp ?? logicState.maxHp}`
            : w.bindingKey === 'score'
              ? String(liveScore ?? logicState.score)
              : w.bindingKey === 'gold'
                ? String(session.gold)
                : w.bindingKey === 'level'
                  ? String(session.level)
                  : '';
        if (w.type === 'button') {
          return (
            <button
              key={w.id}
              type="button"
              data-testid={`custom-hud-btn-${w.onClickEventTag || w.id}`}
              className="btn btn-sm"
              style={{
                position: 'absolute',
                left: `${w.xPercent}%`,
                top: `${w.yPercent}%`,
                zIndex: 35,
                background: w.bgColor,
                color: w.color,
                border: '1px solid rgba(255,255,255,0.2)',
              }}
              onClick={() =>
                setLogicState((prev) =>
                  dispatchLogicEvent(project, prev, 'on_button_click', w.onClickEventTag)
                )
              }
            >
              {w.labelTh}
            </button>
          );
        }
        return (
          <div
            key={w.id}
            data-testid={`custom-hud-widget-${w.id}`}
            style={{
              position: 'absolute',
              left: `${w.xPercent}%`,
              top: `${w.yPercent}%`,
              zIndex: 35,
              padding: '4px 10px',
              borderRadius: 6,
              background: w.bgColor,
              color: w.color,
              fontSize: 12,
              fontWeight: 600,
              pointerEvents: 'none',
              border: '1px solid rgba(255,255,255,0.12)',
            }}
          >
            {w.labelTh}
            {boundVal ? `: ${boundVal}` : ''}
          </div>
        );
      })}

      {/* Compact RPG Pill Button */}
      <button
        type="button"
        data-testid="btn-toggle-rpg-hud"
        className="btn btn-sm btn-primary"
        style={{
          position: 'absolute',
          top: 52,
          right: 14,
          zIndex: 40,
          boxShadow: '0 4px 16px rgba(0,0,0,0.45)',
        }}
        onClick={() => setOpen((v) => !v)}
      >
        <Backpack size={14} /> RPG HUD ({session.gold} เหรียญ • Lv.{session.level})
      </button>

      {open && (
        <div
          data-testid="runtime-rpg-hud-drawer"
          style={{
            position: 'absolute',
            top: 90,
            right: 14,
            width: 330,
            maxHeight: '72%',
            overflowY: 'auto',
            zIndex: 41,
            background: 'rgba(11, 13, 23, 0.94)',
            border: '1px solid #A855F7',
            borderRadius: 12,
            padding: 12,
            color: '#F8FAFC',
            boxShadow: '0 12px 32px rgba(0,0,0,0.65)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <div style={{ fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Coins size={14} color="#FBBF24" />
              {session.gold} เหรียญ • HP {session.hp}/{session.maxHp} • Lv.{session.level}
            </div>
            <button type="button" className="btn btn-sm" onClick={() => setOpen(false)}>
              <X size={12} />
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 10 }}>
            <button type="button" className={`btn btn-sm ${tab === 'bag' ? 'btn-primary' : ''}`} onClick={() => setTab('bag')}>
              กระเป๋า ({session.inventory.length})
            </button>
            <button type="button" className={`btn btn-sm ${tab === 'shop' ? 'btn-primary' : ''}`} onClick={() => setTab('shop')}>
              ร้านค้า
            </button>
            <button type="button" className={`btn btn-sm ${tab === 'quest' ? 'btn-primary' : ''}`} onClick={() => setTab('quest')}>
              ภารกิจ
            </button>
            <button type="button" data-testid="hud-tab-logic" className={`btn btn-sm ${tab === 'logic' ? 'btn-primary' : ''}`} onClick={() => setTab('logic')}>
              ตรรกะ ({project.visualLogic.rules.length})
            </button>
            <button type="button" className={`btn btn-sm ${tab === 'save' ? 'btn-primary' : ''}`} onClick={() => setTab('save')}>
              เซฟ
            </button>
          </div>

          <div style={{ fontSize: 12, color: '#22D3EE', marginBottom: 8 }}>{session.lastMessageTh}</div>

          {tab === 'bag' && (
            <div style={{ display: 'grid', gap: 6 }}>
              {session.inventory.length === 0 ? (
                <div style={{ fontSize: 12, color: '#94A3B8' }}>ยังไม่มีไอเท็มในกระเป๋า ลองซื้อจากร้านค้า</div>
              ) : (
                session.inventory.map((slot) => {
                  const def = project.dataTables.items.find((i) => i.id === slot.itemId);
                  return (
                    <div key={slot.itemId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 6, background: '#121629', borderRadius: 6 }}>
                      <span style={{ fontSize: 12 }}>{def?.nameTh ?? slot.itemId} × {slot.quantity}</span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setSession((s) => useInventoryItem(s, project, slot.itemId).session)}
                      >
                        ใช้/สวม
                      </button>
                    </div>
                  );
                })
              )}
              {project.dataTables.recipes.length > 0 && enabledKeys.has('mod_crafting') && (
                <div style={{ marginTop: 6, borderTop: '1px solid #2A335A', paddingTop: 6 }}>
                  <div style={{ fontSize: 11, color: '#94A3B8', marginBottom: 4 }}>คราฟต์ด่วน:</div>
                  {project.dataTables.recipes.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      className="btn btn-sm"
                      style={{ width: '100%', justifyContent: 'space-between', marginBottom: 4 }}
                      onClick={() => setSession((s) => craftRecipe(s, project, r.id).session)}
                    >
                      <span><Sparkles size={12} /> {r.nameTh}</span>
                      <span>คราฟต์</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'shop' && (
            <div style={{ display: 'grid', gap: 6 }}>
              {project.dataTables.shops.length === 0 ? (
                <div style={{ fontSize: 12, color: '#94A3B8' }}>ยังไม่มีสินค้าในร้านค้า</div>
              ) : (
                project.dataTables.shops.map((row) => {
                  const def = project.dataTables.items.find((i) => i.id === row.itemId);
                  return (
                    <div key={row.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 6, background: '#121629', borderRadius: 6 }}>
                      <div style={{ fontSize: 12 }}>
                        <div>{def?.nameTh ?? row.itemId}</div>
                        <div style={{ color: '#FBBF24' }}>{row.price} เหรียญ</div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => setSession((s) => buyShopItem(s, project, row.itemId).session)}
                      >
                        <ShoppingBag size={12} /> ซื้อ
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'quest' && (
            <div style={{ display: 'grid', gap: 6 }}>
              {project.dataTables.quests.map((q) => {
                const cur = session.questProgress[q.id] ?? 0;
                const claimed = session.claimedQuestIds.includes(q.id);
                return (
                  <div key={q.id} style={{ padding: 8, background: '#121629', borderRadius: 6, fontSize: 12 }}>
                    <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                      <ScrollText size={12} color="#A855F7" /> {q.titleTh}
                    </div>
                    <div style={{ color: '#94A3B8', marginTop: 2 }}>
                      ความคืบหน้า: {cur}/{q.targetCount} • รางวัล {q.rewardGold} เหรียญ
                    </div>
                    <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={claimed}
                        onClick={() => setSession((s) => advanceQuestProgress(s, project, q.targetType, 1))}
                      >
                        +1 ความคืบหน้า
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        disabled={claimed || cur < q.targetCount}
                        onClick={() => setSession((s) => claimQuestReward(s, project, q.id).session)}
                      >
                        {claimed ? 'รับแล้ว' : 'รับรางวัล'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'logic' && (
            <div data-testid="hud-logic-panel" style={{ display: 'grid', gap: 6 }}>
              <div style={{ fontSize: 12, color: '#A855F7', fontWeight: 600 }}>
                Score: {logicState.score} • Gold: {logicState.gold} • HP: {logicState.hp}/{logicState.maxHp} • {logicState.status.toUpperCase()}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {(['on_collect', 'on_interact', 'on_button_click'] as const).map((ev) => (
                  <button
                    key={ev}
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => setLogicState((prev) => dispatchLogicEvent(project, prev, ev))}
                  >
                    ยิง {ev}
                  </button>
                ))}
              </div>
              {logicState.messages.length > 0 && (
                <div style={{ padding: 6, background: '#121629', borderRadius: 6, fontSize: 12, color: '#22C55E' }}>
                  {logicState.messages[logicState.messages.length - 1]}
                </div>
              )}
            </div>
          )}

          {tab === 'save' && (
            <div style={{ display: 'grid', gap: 6 }}>
              {[1, 2, 3].map((slot) => (
                <div key={slot} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 6, background: '#121629', borderRadius: 6, fontSize: 12 }}>
                  <span>ช่องเซฟเกมที่ {slot}</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => handleSaveSlot(slot)}>
                      <Save size={12} /> เซฟ
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => handleLoadSlot(slot)}>
                      โหลด
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
