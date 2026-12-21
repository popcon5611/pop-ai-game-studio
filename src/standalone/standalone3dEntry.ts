import { Three3DRuntimeController } from '../modules/game-runtime/Three3DRuntime.js';
import type { SceneDefinition } from '../shared/schema/projectSchema.js';

(async function () {
  const res = await fetch('./game-data.json');
  const data = (await res.json()) as { projectName: string; scene: SceneDefinition };

  const mount = document.getElementById('game-mount');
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

  const startRun = () => {
    paused = false;
    overlay?.classList.remove('visible');
    void ctrl.mount(mount, data.scene, {
      onTelemetry: (t) => {
        if (hudScore) hudScore.textContent = `คะแนน: ${t.state.score}`;
        if (hudHp) hudHp.textContent = `HP: ${t.state.hp}/${t.state.maxHp}`;
        if (hudFps) hudFps.textContent = `FPS: ${t.fps} • ${t.triangles}Δ`;
        if (hudCam) hudCam.textContent = t.state.cameraMode;
        if ((t.state.status === 'won' || t.state.status === 'lost') && overlay) {
          if (overlayTitle) overlayTitle.textContent = t.state.status === 'won' ? 'ผ่านด่าน 3D สำเร็จ!' : 'เกมจบลง';
          if (overlaySub) overlaySub.textContent = t.state.endMessage;
          overlay.classList.add('visible');
        }
      },
      onError: (msg) => {
        console.error(msg);
      },
    });
  };

  startRun();

  btnPause?.addEventListener('click', () => {
    paused = !paused;
    ctrl.setPaused(paused);
    btnPause.textContent = paused ? 'เล่นต่อ' : 'พักเกม';
  });
  btnCam?.addEventListener('click', () => ctrl.cycleCameraMode());
  btnRestart?.addEventListener('click', startRun);
  btnOverlayRestart?.addEventListener('click', startRun);
})();
