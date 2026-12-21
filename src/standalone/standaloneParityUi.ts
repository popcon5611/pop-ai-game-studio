import type { GameProject, LogicEventType, SceneEntity } from '../shared/schema/projectSchema.js';
import type { RuntimeAudioDebugState } from '../shared/audio/runtimeAudioManager.js';
import {
  createLogicRuntimeState,
  dispatchLogicEvent,
  type LogicRuntimeState,
} from '../shared/logic/visualLogicEngine.js';
import {
  addInventoryItem,
  advanceQuestProgress,
  buyShopItem,
  claimQuestReward,
  craftRecipe,
  createInitialModuleSession,
  parseRuntimeSaveSlot,
  serializeRuntimeSaveSlot,
  useInventoryItem,
  type RuntimeModuleSession,
} from '../shared/modules/moduleRuntimeEngine.js';

export interface StandaloneNpcInfo {
  entityId: string;
  speakerNameTh: string;
  role: string;
  linesTh: string[];
  questId: string | null;
  openShop: boolean;
}

export interface StandaloneTelemetrySnapshot {
  status: string;
  activeSceneId: string;
  activeSceneName: string;
  score: number;
  gold: number;
  hp: number;
  maxHp: number;
  inventoryCount: number;
  defeatedEnemies: number;
  bossHp: number | null;
  bossMaxHp: number | null;
  bossTitle: string;
  dialogueOpen: boolean;
  rpgDrawerOpen: boolean;
  activeTab: string;
  fps: number;
  playerX: number;
  playerY: number;
  playerZ?: number;
  audioState?: RuntimeAudioDebugState;
  lastLogicMessage: string;
}

export interface ParityUiCallbacks {
  onAttackBonusChange?: (bonus: number) => void;
  onHealPlayer?: (amount: number) => void;
  onToggleMute?: () => boolean;
  onSceneSwitch?: (targetSceneId: string) => void;
  onAudioEffect?: (effect: { kind: 'sfx' | 'bgm'; url: string }) => void;
}

function escapeText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export class StandaloneParityUi {
  private readonly root: HTMLElement;
  private readonly widgetLayer: HTMLDivElement;
  private readonly bossBar: HTMLDivElement;
  private readonly npcPrompt: HTMLDivElement;
  private readonly dialogueModal: HTMLDivElement;
  private readonly rpgToggleBtn: HTMLButtonElement;
  private readonly rpgDrawer: HTMLDivElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly toastEl: HTMLDivElement;

  private session: RuntimeModuleSession;
  private logicState: LogicRuntimeState;
  private drawerOpen = false;
  private activeTab: 'bag' | 'shop' | 'quest' | 'logic' | 'save' = 'bag';
  private activeNpc: StandaloneNpcInfo | null = null;
  private activeNpcLineIdx = 0;
  private muted = false;
  private lastSnapshot: Partial<StandaloneTelemetrySnapshot> = {};

  constructor(
    stageEl: HTMLElement,
    private readonly project: GameProject,
    private readonly callbacks: ParityUiCallbacks
  ) {
    this.root = stageEl;
    this.session = createInitialModuleSession(project);
    this.logicState = dispatchLogicEvent(project, createLogicRuntimeState(project), 'on_start');
    this.flushLogicAudioEffects();

    // Custom UI Studio widget layer
    this.widgetLayer = document.createElement('div');
    this.widgetLayer.dataset.testid = 'custom-hud-layer';
    this.widgetLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:20;';
    this.root.appendChild(this.widgetLayer);

    // Boss HP Bar
    this.bossBar = document.createElement('div');
    this.bossBar.dataset.testid = 'runtime-boss-bar';
    this.bossBar.style.cssText =
      'display:none;position:absolute;top:12px;left:50%;transform:translateX(-50%);width:min(420px,68vw);background:rgba(11,13,23,0.92);border:1px solid #A855F7;border-radius:10px;padding:6px 12px;z-index:30;pointer-events:none;';
    this.root.appendChild(this.bossBar);

    // NPC proximity prompt
    this.npcPrompt = document.createElement('div');
    this.npcPrompt.dataset.testid = 'npc-interact-prompt';
    this.npcPrompt.style.cssText =
      'display:none;position:absolute;bottom:78px;left:50%;transform:translateX(-50%);background:rgba(18,22,41,0.94);border:1px solid #22D3EE;color:#E0F2FE;padding:6px 14px;border-radius:999px;font-size:13px;font-weight:600;z-index:32;';
    this.root.appendChild(this.npcPrompt);

    // Toast message
    this.toastEl = document.createElement('div');
    this.toastEl.dataset.testid = 'runtime-toast';
    this.toastEl.style.cssText =
      'display:none;position:absolute;top:56px;left:50%;transform:translateX(-50%);background:rgba(18,22,41,0.92);border:1px solid #38BDF8;color:#F8FAFC;padding:6px 14px;border-radius:8px;font-size:12px;z-index:35;pointer-events:none;';
    this.root.appendChild(this.toastEl);

    // Audio Mute button
    this.muteBtn = document.createElement('button');
    this.muteBtn.type = 'button';
    this.muteBtn.dataset.testid = 'btn-audio-mute';
    this.muteBtn.textContent = '🔊 เสียง';
    this.muteBtn.style.cssText =
      'position:absolute;top:12px;right:190px;z-index:40;background:#1A1F37;border:1px solid #2A335A;color:#F8FAFC;border-radius:8px;padding:6px 10px;font-size:12px;font-weight:600;cursor:pointer;';
    this.muteBtn.onclick = () => {
      if (this.callbacks.onToggleMute) {
        this.muted = this.callbacks.onToggleMute();
      } else {
        this.muted = !this.muted;
      }
      this.muteBtn.textContent = this.muted ? '🔇 ปิดเสียง' : '🔊 เสียง';
      this.publishTelemetry();
    };
    this.root.appendChild(this.muteBtn);

    // RPG HUD Toggle Button
    this.rpgToggleBtn = document.createElement('button');
    this.rpgToggleBtn.type = 'button';
    this.rpgToggleBtn.dataset.testid = 'btn-toggle-rpg-hud';
    this.rpgToggleBtn.style.cssText =
      'position:absolute;top:12px;right:14px;z-index:40;background:linear-gradient(135deg,#A855F7,#3B82F6);border:none;color:#FFFFFF;border-radius:8px;padding:6px 12px;font-size:12px;font-weight:700;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,0.45);';
    this.rpgToggleBtn.onclick = () => {
      this.drawerOpen = !this.drawerOpen;
      this.renderDrawer();
      this.publishTelemetry();
    };
    this.root.appendChild(this.rpgToggleBtn);

    // RPG Drawer
    this.rpgDrawer = document.createElement('div');
    this.rpgDrawer.dataset.testid = 'runtime-rpg-hud-drawer';
    this.rpgDrawer.style.cssText =
      'display:none;position:absolute;top:52px;right:14px;width:330px;max-height:76%;overflow-y:auto;z-index:41;background:rgba(11,13,23,0.95);border:1px solid #A855F7;border-radius:12px;padding:12px;color:#F8FAFC;box-shadow:0 12px 32px rgba(0,0,0,0.65);font-size:12px;';
    this.root.appendChild(this.rpgDrawer);

    // NPC Dialogue Modal
    this.dialogueModal = document.createElement('div');
    this.dialogueModal.dataset.testid = 'npc-dialogue-modal';
    this.dialogueModal.style.cssText =
      'display:none;position:absolute;bottom:18px;left:50%;transform:translateX(-50%);width:min(560px,92vw);z-index:50;background:rgba(11,13,23,0.96);border:1px solid #22D3EE;border-radius:12px;padding:14px 16px;color:#F8FAFC;box-shadow:0 14px 36px rgba(0,0,0,0.7);';
    this.root.appendChild(this.dialogueModal);

    this.renderCustomWidgets();
    this.updateToggleLabel();
  }

  private showToast(msg: string): void {
    if (!msg) return;
    this.toastEl.textContent = msg;
    this.toastEl.style.display = 'block';
    window.setTimeout(() => {
      if (this.toastEl.textContent === msg) this.toastEl.style.display = 'none';
    }, 2600);
  }

  private flushLogicAudioEffects(): void {
    const fx = this.logicState.audioEffects ?? [];
    if (fx.length === 0) return;
    for (const item of fx) {
      this.callbacks.onAudioEffect?.(item);
    }
    this.logicState = { ...this.logicState, audioEffects: [] };
  }

  private updateToggleLabel(): void {
    this.rpgToggleBtn.textContent = `🎒 RPG (${this.session.gold} ทอง • Lv.${this.session.level})`;
  }

  triggerLogic(eventType: LogicEventType, eventTag = ''): void {
    const prevScene = this.logicState.activeSceneId;
    this.logicState = dispatchLogicEvent(this.project, this.logicState, eventType, eventTag);
    if (this.logicState.gold > this.session.gold) {
      this.session = { ...this.session, gold: this.logicState.gold };
    }
    this.flushLogicAudioEffects();
    const lastMsg = this.logicState.messages[this.logicState.messages.length - 1];
    if (lastMsg) this.showToast(lastMsg);
    if (this.logicState.activeSceneId && this.logicState.activeSceneId !== prevScene) {
      this.callbacks.onSceneSwitch?.(this.logicState.activeSceneId);
    }
    this.updateToggleLabel();
    this.renderCustomWidgets();
    if (this.drawerOpen) this.renderDrawer();
    this.publishTelemetry();
  }

  onCollect(ent: SceneEntity): void {
    const dropGold = Number(ent.properties?.dropGold ?? ent.components.collectible?.points ?? 0);
    const dropItemId = typeof ent.properties?.dropItemId === 'string' ? ent.properties.dropItemId : '';
    let nextSession: RuntimeModuleSession = {
      ...this.session,
      gold: this.session.gold + Math.max(0, dropGold),
      lastMessageTh: dropGold > 0 ? `เก็บของสำเร็จ +${dropGold} ทอง` : 'เก็บไอเท็มสำเร็จ',
    };
    if (dropItemId) {
      const invRes = addInventoryItem(nextSession, dropItemId, 1);
      if (invRes.ok) {
        nextSession = { ...nextSession, inventory: invRes.inventory, lastMessageTh: invRes.messageTh };
      }
    }
    for (const q of this.project.dataTables.quests) {
      if (q.targetType === 'collect') {
        nextSession = advanceQuestProgress(nextSession, this.project, q.id, 1);
      }
    }
    this.session = nextSession;
    this.triggerLogic('on_collect', ent.tag || '');
  }

  onEnemyDefeat(ent: SceneEntity, isBoss: boolean): void {
    const gold = Number(ent.components.combat?.dropGold ?? (isBoss ? 100 : 15));
    let nextSession: RuntimeModuleSession = {
      ...this.session,
      gold: this.session.gold + Math.max(0, gold),
      exp: this.session.exp + (isBoss ? 80 : 20),
      lastMessageTh: `ปราบ ${ent.name} สำเร็จ! (+${gold} ทอง)`,
    };
    if (nextSession.exp >= nextSession.level * 100) {
      nextSession = { ...nextSession, level: nextSession.level + 1 };
    }
    for (const q of this.project.dataTables.quests) {
      if (q.targetType === 'defeat') {
        nextSession = advanceQuestProgress(nextSession, this.project, q.id, 1);
      }
    }
    this.session = nextSession;
    this.showToast(nextSession.lastMessageTh);
    this.triggerLogic(isBoss ? 'on_boss_defeat' : 'on_enemy_defeat', ent.tag || '');
  }

  onDamage(amount: number): void {
    this.session = { ...this.session, hp: Math.max(0, this.session.hp - amount) };
    this.triggerLogic('on_collision', 'enemy');
  }

  openNpcDialogue(npc: StandaloneNpcInfo): void {
    this.activeNpc = npc;
    this.activeNpcLineIdx = 0;
    let nextSession = this.session;
    for (const q of this.project.dataTables.quests) {
      if (q.targetType === 'talk') {
        nextSession = advanceQuestProgress(nextSession, this.project, q.id, 1);
      }
    }
    this.session = nextSession;
    this.renderDialogue();
    this.triggerLogic('on_npc_talk', npc.role || 'npc');
  }

  closeDialogue(): void {
    this.activeNpc = null;
    this.dialogueModal.style.display = 'none';
    this.publishTelemetry();
  }

  updateFromTelemetry(snap: Partial<StandaloneTelemetrySnapshot>, nearbyNpc: StandaloneNpcInfo | null): void {
    this.lastSnapshot = { ...this.lastSnapshot, ...snap };
    if (typeof snap.hp === 'number') this.session = { ...this.session, hp: snap.hp };
    if (typeof snap.maxHp === 'number') this.session = { ...this.session, maxHp: snap.maxHp };

    // Boss HP bar
    if (snap.bossMaxHp && snap.bossMaxHp > 0 && snap.bossHp !== null && snap.bossHp !== undefined) {
      const pct = Math.max(0, Math.min(100, Math.round((snap.bossHp / snap.bossMaxHp) * 100)));
      this.bossBar.style.display = 'block';
      this.bossBar.innerHTML = `
        <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700;margin-bottom:4px;">
          <span>👑 ${escapeText(snap.bossTitle || 'Boss')}</span>
          <span>${snap.bossHp}/${snap.bossMaxHp}</span>
        </div>
        <div style="height:8px;background:#1E293B;border-radius:999px;overflow:hidden;">
          <div style="height:100%;width:${pct}%;background:linear-gradient(90deg,#A855F7,#EF4444);"></div>
        </div>
      `;
    } else {
      this.bossBar.style.display = 'none';
    }

    // NPC prompt
    if (nearbyNpc && !this.activeNpc) {
      this.npcPrompt.style.display = 'block';
      this.npcPrompt.textContent = `กด [E] เพื่อคุยกับ ${nearbyNpc.speakerNameTh}`;
    } else {
      this.npcPrompt.style.display = 'none';
    }

    this.renderCustomWidgets();
    this.publishTelemetry();
  }

  private renderDialogue(): void {
    if (!this.activeNpc) {
      this.dialogueModal.style.display = 'none';
      return;
    }
    const npc = this.activeNpc;
    const line = npc.linesTh[this.activeNpcLineIdx] ?? npc.linesTh[0] ?? 'สวัสดี!';
    const hasNext = this.activeNpcLineIdx < npc.linesTh.length - 1;
    const quest = npc.questId ? this.project.dataTables.quests.find((q) => q.id === npc.questId) : null;

    this.dialogueModal.style.display = 'block';
    this.dialogueModal.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <strong style="color:#22D3EE;font-size:14px;">${escapeText(npc.speakerNameTh)}</strong>
        <button type="button" id="dlg-close" style="background:#1A1F37;border:1px solid #2A335A;color:#F8FAFC;border-radius:6px;padding:3px 8px;cursor:pointer;">ปิด</button>
      </div>
      <div style="font-size:13px;line-height:1.55;margin-bottom:10px;">${escapeText(line)}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        ${hasNext ? `<button type="button" id="dlg-next" style="background:#3B82F6;border:none;color:#fff;border-radius:6px;padding:5px 12px;cursor:pointer;font-weight:600;">ถัดไป</button>` : ''}
        ${quest ? `<button type="button" id="dlg-quest" style="background:#A855F7;border:none;color:#fff;border-radius:6px;padding:5px 12px;cursor:pointer;font-weight:600;">รับ/ตรวจภารกิจ: ${escapeText(quest.titleTh)}</button>` : ''}
        ${npc.openShop ? `<button type="button" id="dlg-shop" style="background:#F59E0B;border:none;color:#111827;border-radius:6px;padding:5px 12px;cursor:pointer;font-weight:700;">เปิดร้านค้า</button>` : ''}
      </div>
    `;
    this.dialogueModal.querySelector('#dlg-close')?.addEventListener('click', () => this.closeDialogue());
    this.dialogueModal.querySelector('#dlg-next')?.addEventListener('click', () => {
      this.activeNpcLineIdx += 1;
      this.renderDialogue();
    });
    this.dialogueModal.querySelector('#dlg-quest')?.addEventListener('click', () => {
      this.drawerOpen = true;
      this.activeTab = 'quest';
      this.renderDrawer();
      this.closeDialogue();
    });
    this.dialogueModal.querySelector('#dlg-shop')?.addEventListener('click', () => {
      this.drawerOpen = true;
      this.activeTab = 'shop';
      this.renderDrawer();
      this.closeDialogue();
    });
  }

  private renderCustomWidgets(): void {
    const hud = this.project.uiLayout.screens.find((s) => s.kind === 'hud') ?? this.project.uiLayout.screens[0];
    if (!hud) {
      this.widgetLayer.innerHTML = '';
      return;
    }
    this.widgetLayer.innerHTML = '';
    for (const w of hud.widgets) {
      if (!w.visible) continue;
      const bound =
        w.bindingKey === 'hp'
          ? `${this.lastSnapshot.hp ?? this.session.hp}/${this.lastSnapshot.maxHp ?? this.session.maxHp}`
          : w.bindingKey === 'score'
            ? String(this.lastSnapshot.score ?? this.logicState.score)
            : w.bindingKey === 'gold'
              ? String(this.session.gold)
              : w.bindingKey === 'level'
                ? String(this.session.level)
                : w.bindingKey === 'scene'
                  ? String(this.lastSnapshot.activeSceneName ?? '')
                  : w.bindingKey === 'enemies'
                    ? String(this.lastSnapshot.defeatedEnemies ?? 0)
                    : '';
      if (w.type === 'button') {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.testid = `custom-hud-btn-${w.onClickEventTag || w.id}`;
        btn.textContent = w.labelTh;
        btn.style.cssText = `position:absolute;left:${w.xPercent}%;top:${w.yPercent}%;pointer-events:auto;background:${w.bgColor};color:${w.color};border:1px solid rgba(255,255,255,0.2);border-radius:6px;padding:4px 10px;font-size:12px;font-weight:600;cursor:pointer;`;
        btn.onclick = () => this.triggerLogic('on_button_click', w.onClickEventTag);
        this.widgetLayer.appendChild(btn);
      } else {
        const div = document.createElement('div');
        div.dataset.testid = `custom-hud-widget-${w.id}`;
        div.textContent = bound ? `${w.labelTh}: ${bound}` : w.labelTh;
        div.style.cssText = `position:absolute;left:${w.xPercent}%;top:${w.yPercent}%;background:${w.bgColor};color:${w.color};border:1px solid rgba(255,255,255,0.14);border-radius:6px;padding:4px 10px;font-size:12px;font-weight:600;`;
        this.widgetLayer.appendChild(div);
      }
    }
  }

  private renderDrawer(): void {
    this.rpgDrawer.style.display = this.drawerOpen ? 'block' : 'none';
    if (!this.drawerOpen) return;

    const tabs: Array<{ key: typeof this.activeTab; label: string }> = [
      { key: 'bag', label: `กระเป๋า (${this.session.inventory.length})` },
      { key: 'shop', label: 'ร้านค้า' },
      { key: 'quest', label: 'ภารกิจ' },
      { key: 'logic', label: `ตรรกะ (${this.project.visualLogic.rules.length})` },
      { key: 'save', label: 'เซฟ' },
    ];
    const saveKey = (slot: number) => `pop_standalone_save_${this.project.id}_slot_${slot}`;

    let bodyHtml = '';
    if (this.activeTab === 'bag') {
      if (this.session.inventory.length === 0) {
        bodyHtml += `<div style="color:#94A3B8;padding:6px 0;">ยังไม่มีไอเท็มในกระเป๋า</div>`;
      } else {
        for (const slot of this.session.inventory) {
          const def = this.project.dataTables.items.find((i) => i.id === slot.itemId);
          bodyHtml += `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:6px;background:#121629;border-radius:6px;margin-bottom:5px;">
              <span>${escapeText(def?.nameTh ?? slot.itemId)} × ${slot.quantity}</span>
              <button type="button" data-use-item="${escapeText(slot.itemId)}" style="background:#3B82F6;border:none;color:#fff;border-radius:6px;padding:3px 8px;cursor:pointer;">ใช้/สวม</button>
            </div>`;
        }
      }
      for (const r of this.project.dataTables.recipes) {
        bodyHtml += `<button type="button" data-craft="${escapeText(r.id)}" style="width:100%;margin-top:4px;background:#1A1F37;border:1px solid #2A335A;color:#F8FAFC;border-radius:6px;padding:5px 8px;cursor:pointer;">คราฟต์: ${escapeText(r.nameTh)}</button>`;
      }
    } else if (this.activeTab === 'shop') {
      for (const s of this.project.dataTables.shops) {
        const def = this.project.dataTables.items.find((i) => i.id === s.itemId);
        bodyHtml += `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:6px;background:#121629;border-radius:6px;margin-bottom:5px;">
            <span>${escapeText(def?.nameTh ?? s.itemId)} (${s.price} ทอง)</span>
            <button type="button" data-buy-item="${escapeText(s.itemId)}" style="background:#F59E0B;border:none;color:#111827;border-radius:6px;padding:3px 8px;font-weight:700;cursor:pointer;">ซื้อ</button>
          </div>`;
      }
    } else if (this.activeTab === 'quest') {
      for (const q of this.project.dataTables.quests) {
        const prog = this.session.questProgress[q.id] ?? 0;
        const claimed = this.session.claimedQuestIds.includes(q.id);
        bodyHtml += `
          <div style="padding:6px;background:#121629;border-radius:6px;margin-bottom:5px;">
            <div style="font-weight:700;">${escapeText(q.titleTh)}</div>
            <div style="color:#94A3B8;margin:2px 0;">ความคืบหน้า: ${prog}/${q.targetCount} • รางวัล ${q.rewardGold} ทอง</div>
            ${claimed
              ? `<span style="color:#22C55E;">รับรางวัลแล้ว</span>`
              : `<button type="button" data-claim-quest="${escapeText(q.id)}" style="background:#22C55E;border:none;color:#052E16;border-radius:6px;padding:3px 8px;font-weight:700;cursor:pointer;">รับรางวัล</button>`}
          </div>`;
      }
    } else if (this.activeTab === 'logic') {
      for (const rule of this.project.visualLogic.rules) {
        bodyHtml += `<div style="padding:5px 6px;background:#121629;border-radius:6px;margin-bottom:4px;">${rule.enabled ? '🟢' : '⚪'} ${escapeText(rule.nameTh)}</div>`;
      }
    } else if (this.activeTab === 'save') {
      for (const slot of [1, 2, 3]) {
        bodyHtml += `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:6px;background:#121629;border-radius:6px;margin-bottom:5px;">
            <span>Slot ${slot}</span>
            <span style="display:flex;gap:6px;">
              <button type="button" data-save-slot="${slot}" style="background:#A855F7;border:none;color:#fff;border-radius:6px;padding:3px 8px;cursor:pointer;">บันทึก</button>
              <button type="button" data-load-slot="${slot}" style="background:#3B82F6;border:none;color:#fff;border-radius:6px;padding:3px 8px;cursor:pointer;">โหลด</button>
            </span>
          </div>`;
      }
    }

    this.rpgDrawer.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <strong>🪙 ${this.session.gold} ทอง • HP ${this.session.hp}/${this.session.maxHp} • ATK+${this.session.attackBonus}</strong>
        <button type="button" id="rpg-close" style="background:#1A1F37;border:1px solid #2A335A;color:#fff;border-radius:6px;padding:2px 7px;cursor:pointer;">✕</button>
      </div>
      <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px;">
        ${tabs.map((t) => `<button type="button" data-rpg-tab="${t.key}" style="background:${this.activeTab === t.key ? '#A855F7' : '#1A1F37'};border:1px solid #2A335A;color:#fff;border-radius:6px;padding:3px 7px;font-size:11px;cursor:pointer;">${t.label}</button>`).join('')}
      </div>
      <div style="color:#22D3EE;margin-bottom:8px;">${escapeText(this.session.lastMessageTh)}</div>
      ${bodyHtml}
    `;

    this.rpgDrawer.querySelector('#rpg-close')?.addEventListener('click', () => {
      this.drawerOpen = false;
      this.renderDrawer();
      this.publishTelemetry();
    });
    this.rpgDrawer.querySelectorAll('[data-rpg-tab]').forEach((el) => {
      el.addEventListener('click', () => {
        this.activeTab = (el as HTMLElement).dataset.rpgTab as typeof this.activeTab;
        this.renderDrawer();
      });
    });
    this.rpgDrawer.querySelectorAll('[data-buy-item]').forEach((el) => {
      el.addEventListener('click', () => {
        const res = buyShopItem(this.session, this.project, (el as HTMLElement).dataset.buyItem || '');
        this.session = res.session;
        this.updateToggleLabel();
        this.renderDrawer();
        this.publishTelemetry();
      });
    });
    this.rpgDrawer.querySelectorAll('[data-use-item]').forEach((el) => {
      el.addEventListener('click', () => {
        const itemId = (el as HTMLElement).dataset.useItem || '';
        const prevHp = this.session.hp;
        const prevAtk = this.session.attackBonus;
        const res = useInventoryItem(this.session, this.project, itemId);
        this.session = res.session;
        if (this.session.attackBonus !== prevAtk) {
          this.callbacks.onAttackBonusChange?.(this.session.attackBonus);
        }
        if (this.session.hp > prevHp) {
          this.callbacks.onHealPlayer?.(this.session.hp - prevHp);
        }
        this.renderDrawer();
        this.publishTelemetry();
      });
    });
    this.rpgDrawer.querySelectorAll('[data-craft]').forEach((el) => {
      el.addEventListener('click', () => {
        const res = craftRecipe(this.session, this.project, (el as HTMLElement).dataset.craft || '');
        this.session = res.session;
        this.renderDrawer();
        this.publishTelemetry();
      });
    });
    this.rpgDrawer.querySelectorAll('[data-claim-quest]').forEach((el) => {
      el.addEventListener('click', () => {
        const res = claimQuestReward(this.session, this.project, (el as HTMLElement).dataset.claimQuest || '');
        this.session = res.session;
        this.updateToggleLabel();
        this.renderDrawer();
        this.publishTelemetry();
      });
    });
    this.rpgDrawer.querySelectorAll('[data-save-slot]').forEach((el) => {
      el.addEventListener('click', () => {
        const slot = Number((el as HTMLElement).dataset.saveSlot || 1);
        localStorage.setItem(saveKey(slot), serializeRuntimeSaveSlot(this.session));
        this.session = { ...this.session, lastMessageTh: `บันทึกเกมลง Slot ${slot} สำเร็จ` };
        this.renderDrawer();
      });
    });
    this.rpgDrawer.querySelectorAll('[data-load-slot]').forEach((el) => {
      el.addEventListener('click', () => {
        const slot = Number((el as HTMLElement).dataset.loadSlot || 1);
        const raw = localStorage.getItem(saveKey(slot));
        if (!raw) {
          this.session = { ...this.session, lastMessageTh: `Slot ${slot} ยังว่างอยู่` };
        } else {
          const parsed = parseRuntimeSaveSlot(raw, this.project.id);
          this.session = parsed.ok && parsed.session
            ? { ...parsed.session, lastMessageTh: `โหลดเซฟจาก Slot ${slot} สำเร็จ` }
            : { ...this.session, lastMessageTh: parsed.errorTh || 'โหลดเซฟไม่สำเร็จ' };
        }
        this.updateToggleLabel();
        this.renderDrawer();
        this.publishTelemetry();
      });
    });
  }

  private publishTelemetry(): void {
    const out: StandaloneTelemetrySnapshot = {
      status: String(this.lastSnapshot.status ?? 'running'),
      activeSceneId: String(this.lastSnapshot.activeSceneId ?? this.project.activeSceneId),
      activeSceneName: String(this.lastSnapshot.activeSceneName ?? ''),
      score: Number(this.lastSnapshot.score ?? this.logicState.score),
      gold: this.session.gold,
      hp: Number(this.lastSnapshot.hp ?? this.session.hp),
      maxHp: Number(this.lastSnapshot.maxHp ?? this.session.maxHp),
      inventoryCount: this.session.inventory.reduce((acc, s) => acc + s.quantity, 0),
      defeatedEnemies: Number(this.lastSnapshot.defeatedEnemies ?? 0),
      bossHp: this.lastSnapshot.bossHp ?? null,
      bossMaxHp: this.lastSnapshot.bossMaxHp ?? null,
      bossTitle: String(this.lastSnapshot.bossTitle ?? ''),
      dialogueOpen: Boolean(this.activeNpc),
      rpgDrawerOpen: this.drawerOpen,
      activeTab: this.activeTab,
      fps: Number(this.lastSnapshot.fps ?? 60),
      playerX: Number(this.lastSnapshot.playerX ?? 0),
      playerY: Number(this.lastSnapshot.playerY ?? 0),
      playerZ: this.lastSnapshot.playerZ,
      audioState: this.lastSnapshot.audioState,
      lastLogicMessage: this.logicState.messages[this.logicState.messages.length - 1] ?? '',
    };
    (window as unknown as { __POP_STANDALONE__?: StandaloneTelemetrySnapshot }).__POP_STANDALONE__ = out;
  }
}
