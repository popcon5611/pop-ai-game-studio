import { Three3DRuntimeController } from '../modules/game-runtime/Three3DRuntime.js';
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
    id: 'proj_standalone_3d_legacy',
    slug: 'standalone-3d',
    name: data.projectName,
    description: '',
    dimension: '3D',
    genre: '3D Game',
    templateId: 'custom',
    version: '2.2.0',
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
  const hudCam = document.getElementById('hud-cam');
  const btnPause = document.getElementById('btn-pause');
  const btnRestart = document.getElementById('btn-restart');
  const btnCam = document.getElementById('btn-cam');
  const overlay = document.getElementById('game-overlay');
  const overlayTitle = document.getElementById('overlay-title');
  const overlaySub = document.getElementById('overlay-sub');
  const btnOverlayRestart = document.getElementById('btn-overlay-restart');

  if (!mount) return;
  const ctrl = new Three3DRuntimeController();
  let paused = false;
  let carryState: { score?: number; hp?: number; maxHp?: number; defeatedEnemies?: number } | undefined;

  const parityUi = new StandaloneParityUi(stage, project, {
    onAttackBonusChange: (bonus) => ctrl.setAttackBonus(bonus),
    onToggleMute: () => ctrl.toggleMute(),
    onSceneSwitch: (targetSceneId) => startScene(targetSceneId),
    onAudioEffect: (fx) => {
      if (fx.kind === 'bgm') ctrl.playBgm(fx.url);
      else ctrl.playSfx(fx.url);
    },
  });

  const startScene = (sceneId: string, spawnName?: string) => {
    const target = project.scenes.find((s) => s.id === sceneId) ?? project.scenes[0];
    paused = false;
    overlay?.classList.remove('visible');
    void ctrl.mount(
      mount,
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
          if (hudFps) hudFps.textContent = `FPS: ${t.fps} • ${t.triangles}Δ`;
          if (hudCam) hudCam.textContent = t.state.cameraMode;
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
              playerZ: t.playerPos?.z ?? 0,
              audioState: t.audioState,
            },
            t.state.nearbyNpc
          );
          if ((t.state.status === 'won' || t.state.status === 'lost') && overlay) {
            if (overlayTitle) overlayTitle.textContent = t.state.status === 'won' ? 'ผ่านด่าน 3D สำเร็จ!' : 'เกมจบลง';
            if (overlaySub) overlaySub.textContent = t.state.endMessage;
            overlay.classList.add('visible');
          }
        },
        onError: (msg) => console.error(msg),
        onCollect: (ent) => parityUi.onCollect(ent),
        onEnemyDefeat: (ent, isBoss) => parityUi.onEnemyDefeat(ent, isBoss),
        onNpcInteract: (npc) => parityUi.openNpcDialogue(npc),
        onPortalTransition: (targetSceneId, targetSpawnName) => {
          window.setTimeout(() => startScene(targetSceneId, targetSpawnName), 60);
        },
      },
      { spawnName, carryState, assetPrefix: './assets' }
    );
  };

  startScene(project.startSceneId || project.activeSceneId || project.scenes[0].id);

  btnPause?.addEventListener('click', () => {
    paused = !paused;
    ctrl.setPaused(paused);
    btnPause.textContent = paused ? 'เล่นต่อ' : 'พักเกม';
  });
  btnCam?.addEventListener('click', () => ctrl.cycleCameraMode());
  const restartAll = () => {
    carryState = undefined;
    startScene(project.startSceneId || project.scenes[0].id);
  };
  btnRestart?.addEventListener('click', restartAll);
  btnOverlayRestart?.addEventListener('click', restartAll);
})();
