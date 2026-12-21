import type { SceneDefinition, SceneEntity } from '../../shared/schema/projectSchema.js';

export interface Virtual3DInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  jump: boolean;
  sprint: boolean;
  interact: boolean;
}

export interface Runtime3DState {
  status: 'running' | 'paused' | 'won' | 'lost';
  score: number;
  hp: number;
  maxHp: number;
  collectedRequired: number;
  totalRequired: number;
  cameraMode: 'third_person' | 'first_person' | 'top_down';
  promptText: string;
  endMessage: string;
}

export function createInitial3DState(scene: SceneDefinition): Runtime3DState {
  const player = scene.entities.find((e) => e.kind === 'player' || Boolean(e.components.characterController3d));
  const maxHp = player?.components.health?.max ?? 3;
  const hp = Math.min(maxHp, player?.components.health?.current ?? maxHp);
  const initialScore = player?.components.score?.initialScore ?? 0;
  const cameraMode = player?.components.characterController3d?.cameraMode ?? 'third_person';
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
    cameraMode,
    promptText: '',
    endMessage: '',
  };
}

export function apply3DCollectible(
  state: Runtime3DState,
  collectible: NonNullable<SceneEntity['components']['collectible']>
): Runtime3DState {
  if (state.status !== 'running') return state;
  return {
    ...state,
    score: state.score + collectible.points,
    hp: Math.min(state.maxHp, state.hp + collectible.healAmount),
    collectedRequired: state.collectedRequired + (collectible.requiredForWin ? 1 : 0),
  };
}

export function apply3DInteractHit(
  state: Runtime3DState,
  hitsDone: number,
  interactable: NonNullable<SceneEntity['components']['interactable3d']>
): { nextState: Runtime3DState; completed: boolean } {
  if (state.status !== 'running') return { nextState: state, completed: false };
  if (hitsDone < interactable.hitsRequired) {
    return {
      nextState: {
        ...state,
        promptText: `${interactable.labelTh} (${hitsDone}/${interactable.hitsRequired})`,
      },
      completed: false,
    };
  }
  return {
    nextState: {
      ...state,
      score: state.score + interactable.rewardScore,
      promptText: `+${interactable.rewardScore} คะแนน!`,
    },
    completed: true,
  };
}

export function evaluate3DWin(
  state: Runtime3DState,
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
    message: winCondition.winMessageTh || 'ยินดีด้วย! คุณผ่านด่าน 3D สำเร็จ',
  };
}
