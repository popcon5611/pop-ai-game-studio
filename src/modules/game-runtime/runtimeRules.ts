import type { SceneDefinition, SceneEntity } from '../../shared/schema/projectSchema.js';

export interface VirtualInputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jump: boolean;
  sprint: boolean;
  attack: boolean;
  interact: boolean;
}

export interface NearbyNpcInfo {
  entityId: string;
  speakerNameTh: string;
  role: string;
  linesTh: string[];
  questId: string | null;
  openShop: boolean;
}

export interface RuntimeRunState {
  status: 'running' | 'paused' | 'won' | 'lost';
  score: number;
  hp: number;
  maxHp: number;
  collectedRequired: number;
  totalRequired: number;
  collectedTotal: number;
  defeatedEnemies: number;
  totalEnemies: number;
  bossHp: number | null;
  bossMaxHp: number | null;
  bossTitle: string;
  nearbyNpc: NearbyNpcInfo | null;
  activeSceneId: string;
  activeSceneName: string;
  endMessage: string;
}

export function createInitialRunState(
  scene: SceneDefinition,
  carry?: { score?: number; hp?: number; maxHp?: number; defeatedEnemies?: number }
): RuntimeRunState {
  const player = scene.entities.find((e) => e.kind === 'player' || Boolean(e.components.playerController));
  const baseMaxHp = player?.components.health?.max ?? 3;
  const maxHp = carry?.maxHp && carry.maxHp > 0 ? Math.max(baseMaxHp, carry.maxHp) : baseMaxHp;
  const rawHp = carry?.hp !== undefined ? carry.hp : (player?.components.health?.current ?? maxHp);
  const hp = Math.max(1, Math.min(maxHp, rawHp));
  const initialScore = carry?.score !== undefined ? carry.score : (player?.components.score?.initialScore ?? 0);
  const totalRequired = scene.entities.filter(
    (e) => e.visible && Boolean(e.components.collectible?.requiredForWin)
  ).length;

  const enemies = scene.entities.filter(
    (e) => e.visible && (e.kind === 'enemy' || e.components.combat?.role === 'enemy' || e.components.combat?.role === 'boss')
  );
  const boss = enemies.find((e) => e.components.combat?.isBoss || e.components.combat?.role === 'boss');
  const bossMax = boss ? Math.max(1, boss.components.health?.max ?? 8) : null;

  return {
    status: 'running',
    score: initialScore,
    hp,
    maxHp,
    collectedRequired: 0,
    totalRequired,
    collectedTotal: 0,
    defeatedEnemies: carry?.defeatedEnemies ?? 0,
    totalEnemies: enemies.length,
    bossHp: boss ? Math.min(bossMax!, boss.components.health?.current ?? bossMax!) : null,
    bossMaxHp: bossMax,
    bossTitle: boss ? (boss.components.combat?.bossTitleTh || boss.name) : '',
    nearbyNpc: null,
    activeSceneId: scene.id,
    activeSceneName: scene.name,
    endMessage: '',
  };
}

export function applyCollectibleToState(
  state: RuntimeRunState,
  collectible: NonNullable<SceneEntity['components']['collectible']>
): RuntimeRunState {
  if (state.status !== 'running') return state;
  return {
    ...state,
    score: state.score + collectible.points,
    hp: Math.min(state.maxHp, state.hp + collectible.healAmount),
    collectedTotal: state.collectedTotal + 1,
    collectedRequired: state.collectedRequired + (collectible.requiredForWin ? 1 : 0),
  };
}

export function applyDamageToState(state: RuntimeRunState, amount: number): RuntimeRunState {
  if (state.status !== 'running') return state;
  const nextHp = Math.max(0, state.hp - Math.max(1, amount));
  return {
    ...state,
    hp: nextHp,
    status: nextHp <= 0 ? 'lost' : state.status,
    endMessage: nextHp <= 0 ? 'พลังชีวิตหมดแล้ว! ลองใหม่อีกครั้ง' : state.endMessage,
  };
}

export function evaluateWinCondition(
  state: RuntimeRunState,
  winCondition: NonNullable<SceneEntity['components']['winCondition']>
): { won: boolean; message: string } {
  if (winCondition.rule === 'collect_all' && state.collectedRequired < state.totalRequired) {
    return { won: false, message: '' };
  }
  if (winCondition.rule === 'score_target' && state.score < winCondition.targetScore) {
    return { won: false, message: '' };
  }
  return {
    won: true,
    message: winCondition.winMessageTh || 'ยินดีด้วย! คุณผ่านด่านสำเร็จ',
  };
}
