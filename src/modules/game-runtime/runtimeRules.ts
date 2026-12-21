import type { SceneDefinition, SceneEntity } from '../../shared/schema/projectSchema.js';

export interface VirtualInputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jump: boolean;
  sprint: boolean;
}

export interface RuntimeRunState {
  status: 'running' | 'paused' | 'won' | 'lost';
  score: number;
  hp: number;
  maxHp: number;
  collectedRequired: number;
  totalRequired: number;
  collectedTotal: number;
  endMessage: string;
}

export function createInitialRunState(scene: SceneDefinition): RuntimeRunState {
  const player = scene.entities.find((e) => e.kind === 'player' || Boolean(e.components.playerController));
  const maxHp = player?.components.health?.max ?? 3;
  const hp = Math.min(maxHp, player?.components.health?.current ?? maxHp);
  const initialScore = player?.components.score?.initialScore ?? 0;
  const totalRequired = scene.entities.filter(
    (e) => e.visible && Boolean(e.components.collectible?.requiredForWin)
  ).length;

  return {
    status: 'running',
    score: initialScore,
    hp,
    maxHp,
    collectedRequired: 0,
    totalRequired,
    collectedTotal: 0,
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
