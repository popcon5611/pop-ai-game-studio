import { Phaser2DRuntimeController } from '../modules/game-runtime/Phaser2DRuntime.js';
import type { GameProject, SceneDefinition } from '../shared/schema/projectSchema.js';
import { StandaloneParityUi } from './standaloneParityUi.js';

(async function () {
  const res = await fetch('./game-data.json');
  const data = (await res.json()) as {
    projectName: string;
    project?: GameProject;
    scene: SceneDefinition;
  };

  const project: GameProject = data.project ?? {
    schemaVersion: 7,
    id: 'proj_standalone_legacy',
    slug: 'standalone',
    name: data.projectName,
    description: '',
    dimension: data.scene.dimension,
    genre: 'Game',
    templateId: 'custom',
    version: '1.3.1',
    thumbnailColor: '#A855F7',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    activeSceneId: data.scene.id,
    startSceneId: data.scene.id,
    settings: {
      defaultLocale: 'th',
      preferredEditorMode: 'easy',
      multiplayerMode: 'singleplayer',
      targetPlatforms: ['web'],
      targetResolution: { width: 1280, height: 720 },
      qualityTier: 'auto',
    },
    scenes: [data.scene],
    assets: [],
    modules: [],
    dataTables: { items: [], shops: [], quests: [], npcs: [], pets: [], recipes: [] },
    visualLogic: { variables: [], rules: [] },
    uiLayout: { screens: [] },
    characters: [],
  };

  const mount = document.getElementById('game-mount');
  const stage = mount?.parentElement ?? document.body;
  const hudScore = document.getElementById('hud-score');
  const hudHp = document.getElementById('hud-hp');
  const hudFps = document.getElementById('hud-fps');
  const hudScene = document.getElementById('hud-scene');
  const overlay = document.getElementById('game-overlay');
  const overlayTitle = document.getElementById('overlay-title');
  const overlaySub = document.getElementById('overlay-sub');
  const btnPause = document.getElementById('btn-pause');
  const btnRestart = document.getElementById('btn-restart');
  const btnOverlayRestart = document.getElementById('btn-overlay-restart');
  const btnTouchToggle = document.getElementById('btn-touch-toggle');
  const touchPad = document.getElementById('touch-pad');

  if (!mount) return;
  const ctrl = new Phaser2DRuntimeController();
  let currentSceneId = project.startSceneId || project.activeSceneId || project.scenes[0].id;
  let paused = false;
  let carryState: { score?: number; hp?: number; maxHp?: number; defeatedEnemies?: number } | undefined;

  const parityUi = new StandaloneParityUi(stage, project, {
    onAttackBonusChange: (bonus) => ctrl.setAttackBonus(bonus),
    onHealPlayer: (amount) => ctrl.healPlayer(amount),
    onToggleMute: () => ctrl.toggleMute(),
    onSceneSwitch: (targetSceneId) => mountScene(targetSceneId),
    onAudioEffect: (fx) => {
      if (fx.kind === 'bgm') ctrl.playBgm(fx.url);
      else ctrl.playSfx(fx.url);
    },
  });

  function bindTouch(id: string, key: 'left' | 'right' | 'up' | 'down' | 'jump' | 'attack' | 'interact') {
    const el = document.getElementById(id);
    if (!el) return;
    const down = (e: Event) => { e.preventDefault(); ctrl.setVirtualInput(key, true); };
    const up = (e: Event) => { e.preventDefault(); ctrl.setVirtualInput(key, false); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointerleave', up);
    el.addEventListener('pointercancel', up);
  }
  bindTouch('tc-left', 'left');
  bindTouch('tc-right', 'right');
  bindTouch('tc-up', 'up');
  bindTouch('tc-down', 'down');
  bindTouch('tc-jump', 'jump');
  bindTouch('tc-attack', 'attack');
  bindTouch('tc-interact', 'interact');

  btnTouchToggle?.addEventListener('click', () => touchPad?.classList.toggle('visible'));

  function mountScene(sceneId: string, spawnName?: string) {
    const target = project.scenes.find((s) => s.id === sceneId) ?? project.scenes[0];
    currentSceneId = target.id;
    paused = false;
    overlay?.classList.remove('visible');
    if (hudScene) hudScene.textContent = target.name;

    ctrl.mount(
      mount!,
      target,
      {
        onTelemetry: (t) => {
          carryState = {
            score: t.state.score,
            hp: t.state.hp,
            maxHp: t.state.maxHp,
            defeatedEnemies: t.state.defeatedEnemies,
          };
          if (hudScore) hudScore.textContent = `คะแนน: ${t.state.score}`;
          if (hudHp) hudHp.textContent = `HP: ${t.state.hp}/${t.state.maxHp}`;
          if (hudFps) hudFps.textContent = `FPS: ${t.fps}`;
          if (hudScene) hudScene.textContent = t.state.activeSceneName;
          parityUi.updateFromTelemetry(
            {
              status: t.state.status,
              activeSceneId: t.state.activeSceneId,
              activeSceneName: t.state.activeSceneName,
              score: t.state.score,
              hp: t.state.hp,
              maxHp: t.state.maxHp,
              defeatedEnemies: t.state.defeatedEnemies,
              bossHp: t.state.bossHp,
              bossMaxHp: t.state.bossMaxHp,
              bossTitle: t.state.bossTitle,
              fps: t.fps,
              playerX: t.playerPos?.x ?? 0,
              playerY: t.playerPos?.y ?? 0,
              audioState: t.audioState,
            },
            t.state.nearbyNpc
          );
          if ((t.state.status === 'won' || t.state.status === 'lost') && overlay) {
            if (overlayTitle) overlayTitle.textContent = t.state.status === 'won' ? 'ชนะแล้ว!' : 'เกมจบลง';
            if (overlaySub) overlaySub.textContent = t.state.endMessage;
            overlay.classList.add('visible');
          }
        },
        onError: (msg) => console.error(msg),
        onCollect: (ent) => parityUi.onCollect(ent),
        onDamage: (dmg) => parityUi.onDamage(dmg),
        onEnemyDefeat: (ent, isBoss) => parityUi.onEnemyDefeat(ent, isBoss),
        onNpcInteract: (npc) => parityUi.openNpcDialogue(npc),
        onPortalTransition: (targetSceneId, targetSpawnName) => {
          window.setTimeout(() => mountScene(targetSceneId, targetSpawnName), 60);
        },
      },
      { spawnName, carryState, assetPrefix: './assets' }
    );
  }

  mountScene(currentSceneId);

  btnPause?.addEventListener('click', () => {
    paused = !paused;
    if (paused) ctrl.pause();
    else ctrl.resume();
    btnPause.textContent = paused ? 'เล่นต่อ' : 'พักเกม';
  });

  const restartFn = () => {
    carryState = undefined;
    mountScene(project.startSceneId || project.scenes[0].id);
  };
  btnRestart?.addEventListener('click', restartFn);
  btnOverlayRestart?.addEventListener('click', restartFn);
})();
