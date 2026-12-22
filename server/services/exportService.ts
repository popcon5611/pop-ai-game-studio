import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { GameProject } from '../../src/shared/schema/projectSchema.js';
import type { StudioDatabase } from '../db/sqliteDb.js';
import { HttpError, assertSafeChildPath, assertSafeId, writeFileAtomicSync } from '../security/pathGuard.js';
import { runPreBuildReadinessCheck } from '../../src/shared/export/preBuildValidator.js';
import type { ProjectService } from './projectService.js';

export interface WebExportResult {
  exportId: string;
  projectId: string;
  exportDir: string;
  entryFile: string;
  fileCount: number;
  totalBytes: number;
  createdAt: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildStandaloneRuntimeJs(): string {
  return `/* POP AI GAME STUDIO - Standalone 2D Phaser 3.90 Web Runtime (Zero Studio API Dependency) */
(async function () {
  const res = await fetch('./game-data.json');
  const gameData = await res.json();
  const sceneData = gameData.scene;

  const hudScore = document.getElementById('hud-score');
  const hudHp = document.getElementById('hud-hp');
  const hudFps = document.getElementById('hud-fps');
  const overlay = document.getElementById('game-overlay');
  const overlayTitle = document.getElementById('overlay-title');
  const overlaySub = document.getElementById('overlay-sub');
  const btnPause = document.getElementById('btn-pause');
  const btnRestart = document.getElementById('btn-restart');
  const btnOverlayRestart = document.getElementById('btn-overlay-restart');
  const btnTouchToggle = document.getElementById('btn-touch-toggle');
  const touchPad = document.getElementById('touch-pad');

  const virtualInput = { left: false, right: false, up: false, down: false, jump: false };

  function bindTouchBtn(id, key) {
    const el = document.getElementById(id);
    if (!el) return;
    const down = (e) => { e.preventDefault(); virtualInput[key] = true; };
    const up = (e) => { e.preventDefault(); virtualInput[key] = false; };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointerleave', up);
    el.addEventListener('pointercancel', up);
  }
  bindTouchBtn('tc-left', 'left');
  bindTouchBtn('tc-right', 'right');
  bindTouchBtn('tc-up', 'up');
  bindTouchBtn('tc-down', 'down');
  bindTouchBtn('tc-jump', 'jump');

  btnTouchToggle?.addEventListener('click', () => {
    touchPad?.classList.toggle('visible');
  });

  class StandaloneScene extends Phaser.Scene {
    constructor() {
      super('StandalonePlay');
      this.runState = null;
      this.playerSprite = null;
      this.playerEntity = null;
      this.patrols = [];
      this.ySortedSprites = [];
      this.lastHitAt = 0;
    }

    init() {
      const playerEnt = sceneData.entities.find((e) => e.kind === 'player' || e.components?.playerController);
      const maxHp = playerEnt?.components?.health?.max ?? 3;
      const startHp = playerEnt?.components?.health?.current ?? maxHp;
      const initialScore = playerEnt?.components?.score?.initialScore ?? 0;
      const requiredCount = sceneData.entities.filter((e) => e.visible && e.components?.collectible?.requiredForWin).length;
      this.runState = {
        status: 'running',
        score: initialScore,
        hp: startHp,
        maxHp,
        collectedRequired: 0,
        totalRequired: requiredCount,
      };
      this.patrols = [];
      this.ySortedSprites = [];
      this.lastHitAt = 0;
      overlay.classList.remove('visible');
      this.updateHud();
    }

    preload() {
      const seen = new Set();
      for (const ent of sceneData.entities) {
        const sr = ent.components?.spriteRenderer;
        if (!sr || !sr.textureUrl || seen.has(sr.textureUrl)) continue;
        seen.add(sr.textureUrl);
        const key = 'tex_' + sr.textureUrl;
        if (sr.isSpriteSheet && sr.frameWidth && sr.frameHeight) {
          this.load.spritesheet(key, sr.textureUrl, {
            frameWidth: sr.frameWidth,
            frameHeight: sr.frameHeight,
          });
        } else {
          this.load.image(key, sr.textureUrl);
        }
      }
    }

    create() {
      this.cameras.main.setBackgroundColor(sceneData.backgroundColor || '#0F172A');
      this.physics.world.setBounds(0, 0, sceneData.worldWidth || 1280, sceneData.worldHeight || 720);
      this.cameras.main.setBounds(0, 0, sceneData.worldWidth || 1280, sceneData.worldHeight || 720);
      this.physics.world.gravity.y = sceneData.gravity || 0;

      const sorted = [...sceneData.entities].filter((e) => e.visible).sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
      const staticSolids = [];
      const collectibles = [];
      const hazards = [];
      const winZones = [];

      for (const ent of sorted) {
        const sr = ent.components?.spriteRenderer;
        const tr = ent.components?.textRenderer;
        const px = ent.position.x;
        const py = ent.position.y;
        const w = (ent.width || 48) * (ent.scale?.x ?? 1);
        const h = (ent.height || 48) * (ent.scale?.y ?? 1);

        if (tr && ent.kind === 'text') {
          const txt = this.add.text(px, py, tr.text || ent.name, {
            fontSize: (tr.fontSize || 18) + 'px',
            color: tr.color || '#F8FAFC',
            fontFamily: 'sans-serif',
          });
          txt.setOrigin(0.5);
          txt.setDepth(ent.zIndex ?? 20);
          continue;
        }

        if (!sr || !sr.textureUrl) {
          if (ent.components?.collider || ent.components?.winCondition) {
            const zone = this.add.zone(px, py, w, h);
            this.physics.add.existing(zone, true);
            zone.setData('entity', ent);
            if (ent.components?.winCondition) {
              winZones.push(zone);
            } else if (ent.components?.collider && !ent.components.collider.isTrigger) {
              staticSolids.push(zone);
            }
          }
          continue;
        }
        const key = 'tex_' + sr.textureUrl;

        if (sr.tileRepeat) {
          const ts = this.add.tileSprite(px, py, w, h, key);
          ts.setDepth(ent.zIndex ?? 0);
          ts.setAlpha(sr.opacity ?? 1);
          if (ent.components?.collider && !ent.components.collider.isTrigger) {
            this.physics.add.existing(ts, true);
            staticSolids.push(ts);
          }
          continue;
        }

        const sprite = this.physics.add.sprite(px, py, key);
        sprite.setDisplaySize(w, h);
        sprite.setDepth(ent.zIndex ?? 10);
        sprite.setAlpha(sr.opacity ?? 1);
        sprite.setAngle(ent.rotation?.z ?? 0);
        sprite.setData('entity', ent);

        if (sr.isSpriteSheet) {
          const animKey = 'anim_' + key;
          if (!this.anims.exists(animKey)) {
            this.anims.create({
              key: animKey,
              frames: this.anims.generateFrameNumbers(key, { start: 0, end: 3 }),
              frameRate: sr.frameRate || 8,
              repeat: -1,
            });
          }
          sprite.play(animKey);
        }

        const body = sprite.body;
        const pb = ent.components?.physicsBody;
        const col = ent.components?.collider;
        const isYSort =
          sceneData.dimension === '2.5D' &&
          (ent.kind === 'player' || ent.properties?.ySort === true || ent.tag === 'DepthOccluder');
        if (isYSort) {
          this.ySortedSprites.push(sprite);
        }

        if (ent.kind === 'player' || ent.components?.playerController) {
          this.playerSprite = sprite;
          this.playerEntity = ent;
          body.setCollideWorldBounds(pb?.collideWorldBounds ?? true);
          body.setAllowGravity(Boolean(pb?.useGravity));
          body.setBounce(pb?.bounce ?? 0);
          if (col?.width && col?.height) {
            body.setSize(col.width, col.height, true);
          }
          if (ent.components?.cameraFollow?.enabled !== false) {
            const lerp = ent.components?.cameraFollow?.lerp ?? 0.15;
            this.cameras.main.startFollow(sprite, true, lerp, lerp);
          }
        } else if (pb?.patrolDistance && pb.patrolDistance > 0) {
          body.setAllowGravity(false);
          body.setImmovable(true);
          this.patrols.push({
            sprite,
            originX: px,
            distance: pb.patrolDistance,
            speed: pb.patrolSpeed || 70,
            dir: 1,
          });
        } else {
          body.setAllowGravity(false);
          body.setImmovable(true);
          if (isYSort && col && !col.isTrigger && sprite.width > 0 && sprite.height > 0) {
            const ratioX = w / sprite.width;
            const ratioY = h / sprite.height;
            const footW = (col.width || w * 0.65) / ratioX;
            const footH = Math.max(10, (h * 0.35) / ratioY);
            body.setSize(footW, footH, false);
            body.setOffset((sprite.width - footW) * 0.5, sprite.height - footH);
          }
        }

        if (ent.components?.collectible) collectibles.push(sprite);
        else if (ent.components?.damage) hazards.push(sprite);
        else if (ent.components?.winCondition) winZones.push(sprite);
        else if (col && !col.isTrigger && ent.kind !== 'player' && !ent.components?.playerController) {
          staticSolids.push(sprite);
        }
      }

      if (this.playerSprite) {
        for (const solid of staticSolids) {
          this.physics.add.collider(this.playerSprite, solid);
        }
        this.physics.add.overlap(this.playerSprite, collectibles, (_p, item) => {
          if (this.runState.status !== 'running' || !item.active) return;
          const ent = item.getData('entity');
          const c = ent?.components?.collectible;
          if (!c) return;
          this.runState.score += c.points || 0;
          if (c.healAmount) {
            this.runState.hp = Math.min(this.runState.maxHp, this.runState.hp + c.healAmount);
          }
          if (c.requiredForWin) {
            this.runState.collectedRequired += 1;
          }
          item.destroy();
          this.updateHud();
        });

        this.physics.add.overlap(this.playerSprite, hazards, (_p, haz) => {
          if (this.runState.status !== 'running') return;
          const now = this.time.now;
          const invMs = this.playerEntity?.components?.health?.invulnerableMs ?? 1000;
          if (now - this.lastHitAt < invMs) return;
          this.lastHitAt = now;
          const ent = haz.getData('entity');
          const dmg = ent?.components?.damage?.amount ?? 1;
          this.runState.hp = Math.max(0, this.runState.hp - dmg);
          this.playerSprite.setVelocityY(-240);
          this.updateHud();
          if (this.runState.hp <= 0) {
            this.finishRun('lost', 'พลังชีวิตหมดแล้ว! ลองใหม่อีกครั้ง');
          }
        });

        this.physics.add.overlap(this.playerSprite, winZones, (_p, zone) => {
          if (this.runState.status !== 'running') return;
          const ent = zone.getData('entity');
          const wc = ent?.components?.winCondition;
          if (!wc) return;
          if (wc.rule === 'collect_all' && this.runState.collectedRequired < this.runState.totalRequired) {
            return;
          }
          if (wc.rule === 'score_target' && this.runState.score < (wc.targetScore || 0)) {
            return;
          }
          this.finishRun('won', wc.winMessageTh || 'ผ่านด่านสำเร็จ!');
        });
      }

      this.cursors = this.input.keyboard.createCursorKeys();
      this.keys = this.input.keyboard.addKeys('W,A,S,D,SPACE,SHIFT');
    }

    update() {
      if (hudFps) {
        hudFps.textContent = 'FPS: ' + Math.round(this.game.loop.actualFps || 60);
      }
      if (this.runState.status !== 'running') return;

      for (const p of this.patrols) {
        if (!p.sprite.active) continue;
        p.sprite.setVelocityX(p.dir * p.speed);
        if (p.sprite.x >= p.originX + p.distance) p.dir = -1;
        if (p.sprite.x <= p.originX - p.distance) p.dir = 1;
        p.sprite.setFlipX(p.dir < 0);
      }

      for (const ys of this.ySortedSprites) {
        if (ys.active) {
          ys.setDepth(100 + Math.round(ys.y + ys.displayHeight * 0.5));
        }
      }

      if (!this.playerSprite || !this.playerEntity) return;
      const pc = this.playerEntity.components?.playerController;
      if (!pc) return;

      const left = this.cursors.left.isDown || this.keys.A.isDown || virtualInput.left;
      const right = this.cursors.right.isDown || this.keys.D.isDown || virtualInput.right;
      const up = this.cursors.up.isDown || this.keys.W.isDown || virtualInput.up;
      const down = this.cursors.down.isDown || this.keys.S.isDown || virtualInput.down;
      const jump = this.cursors.up.isDown || this.keys.W.isDown || this.keys.SPACE.isDown || virtualInput.jump;
      const speed = (this.keys.SHIFT.isDown ? pc.moveSpeed * (pc.runMultiplier || 1.4) : pc.moveSpeed) || 220;

      const vx = (right ? 1 : 0) - (left ? 1 : 0);
      this.playerSprite.setVelocityX(vx * speed);
      if (vx !== 0) this.playerSprite.setFlipX(vx < 0);

      if (pc.controlScheme === 'topdown_4way') {
        const vy = (down ? 1 : 0) - (up ? 1 : 0);
        this.playerSprite.setVelocityY(vy * speed);
      } else {
        const onFloor = this.playerSprite.body.blocked.down || this.playerSprite.body.touching.down;
        if (jump && onFloor) {
          this.playerSprite.setVelocityY(-(pc.jumpForce || 500));
        }
      }

      window.__POP_STANDALONE__ = {
        status: this.runState.status,
        score: this.runState.score,
        hp: this.runState.hp,
        playerX: Math.round(this.playerSprite.x),
        playerY: Math.round(this.playerSprite.y),
      };
    }

    updateHud() {
      if (hudScore) hudScore.textContent = 'คะแนน: ' + this.runState.score;
      if (hudHp) hudHp.textContent = 'HP: ' + this.runState.hp + '/' + this.runState.maxHp;
    }

    finishRun(status, message) {
      this.runState.status = status;
      this.physics.pause();
      if (overlayTitle) overlayTitle.textContent = status === 'won' ? 'ชนะแล้ว!' : 'เกมจบลง';
      if (overlaySub) overlaySub.textContent = message;
      overlay.classList.add('visible');
    }
  }

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game-mount',
    width: 1280,
    height: 720,
    backgroundColor: sceneData.backgroundColor || '#0B0D17',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    physics: { default: 'arcade', arcade: { debug: false } },
    scene: [StandaloneScene],
  });

  btnPause?.addEventListener('click', () => {
    const sc = game.scene.getScene('StandalonePlay');
    if (!sc) return;
    if (sc.scene.isPaused()) {
      sc.scene.resume();
      btnPause.textContent = 'พักเกม';
    } else {
      sc.scene.pause();
      btnPause.textContent = 'เล่นต่อ';
    }
  });

  const restartFn = () => {
    const sc = game.scene.getScene('StandalonePlay');
    if (sc) sc.scene.restart();
  };
  btnRestart?.addEventListener('click', restartFn);
  btnOverlayRestart?.addEventListener('click', restartFn);
})();
`;
}

function buildStandaloneHtml(projectName: string): string {
  const safeTitle = escapeHtml(projectName);
  return `<!doctype html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="icon" href="data:," />
  <title>${safeTitle} — POP AI GAME STUDIO Web Build</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; background: #0B0D17; color: #F8FAFC; font-family: 'Noto Sans Thai', 'Segoe UI', sans-serif; display: flex; flex-direction: column; height: 100vh; overflow: hidden; }
    .topbar { height: 48px; background: #121629; border-bottom: 1px solid #2A335A; display: flex; align-items: center; justify-content: space-between; padding: 0 16px; gap: 12px; }
    .hud { display: flex; align-items: center; gap: 10px; font-size: 13px; font-weight: 600; flex-wrap: wrap; }
    .pill { background: #1A1F37; border: 1px solid #2A335A; border-radius: 999px; padding: 4px 10px; }
    .actions { display: flex; gap: 8px; }
    button { background: #1A1F37; border: 1px solid #2A335A; color: #F8FAFC; border-radius: 8px; padding: 6px 12px; cursor: pointer; font-weight: 600; }
    button:hover { border-color: #A855F7; }
    .stage { position: relative; flex: 1; display: grid; place-items: center; min-height: 0; overflow: hidden; }
    #game-mount { width: 100%; height: 100%; }
    #game-overlay { position: absolute; inset: 0; background: rgba(11,13,23,0.8); display: none; place-items: center; z-index: 60; }
    #game-overlay.visible { display: grid; }
    .modal { background: #121629; border: 1px solid #A855F7; border-radius: 14px; padding: 28px; text-align: center; max-width: 380px; }
    #touch-pad { position: absolute; bottom: 16px; left: 16px; right: 16px; display: none; justify-content: space-between; pointer-events: none; z-index: 25; }
    #touch-pad.visible { display: flex; }
    .touch-group { display: flex; gap: 8px; pointer-events: auto; }
    .touch-btn { min-width: 48px; height: 48px; border-radius: 12px; font-size: 15px; opacity: 0.9; }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="hud">
      <span>${safeTitle}</span>
      <span class="pill" id="hud-scene">Scene</span>
      <span class="pill" id="hud-score">คะแนน: 0</span>
      <span class="pill" id="hud-hp">HP: 3/3</span>
      <span class="pill" id="hud-fps">FPS: 60</span>
    </div>
    <div class="actions">
      <button id="btn-touch-toggle">Touch Pad</button>
      <button id="btn-pause">พักเกม</button>
      <button id="btn-restart">เริ่มใหม่</button>
    </div>
  </header>
  <main class="stage">
    <div id="game-mount"></div>
    <div id="game-overlay">
      <div class="modal">
        <h2 id="overlay-title" style="margin-top:0">ผ่านด่าน!</h2>
        <p id="overlay-sub"></p>
        <button id="btn-overlay-restart" style="background:linear-gradient(135deg,#A855F7,#3B82F6);border:none;padding:10px 20px;">เล่นอีกครั้ง</button>
      </div>
    </div>
    <div id="touch-pad">
      <div class="touch-group">
        <button class="touch-btn" id="tc-left">◀</button>
        <button class="touch-btn" id="tc-up">▲</button>
        <button class="touch-btn" id="tc-down">▼</button>
        <button class="touch-btn" id="tc-right">▶</button>
      </div>
      <div class="touch-group">
        <button class="touch-btn" id="tc-interact">E คุย</button>
        <button class="touch-btn" id="tc-attack" style="background:#991B1B;">⚔️</button>
        <button class="touch-btn" id="tc-jump">JUMP</button>
      </div>
    </div>
  </main>
  <script src="./phaser.min.js"></script>
  <script src="./runtime2d.js"></script>
</body>
</html>
`;
}

export class ExportService {
  constructor(
    private readonly studioDb: StudioDatabase,
    private readonly projectService: ProjectService
  ) {}

  listExports(projectId: string): Array<{ exportId: string; exportDir: string; createdAt: string }> {
    const safeId = assertSafeId(projectId, 'proj_');
    const exportsDir = assertSafeChildPath(this.studioDb.paths.projectsDir, safeId, 'exports');
    if (!fs.existsSync(exportsDir)) return [];

    return fs
      .readdirSync(exportsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && (d.name.startsWith('web-') || d.name.startsWith('web3d-')))
      .map((d) => {
        const dirPath = path.join(exportsDir, d.name);
        const stat = fs.statSync(dirPath);
        return {
          exportId: d.name,
          exportDir: dirPath,
          createdAt: stat.mtime.toISOString(),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  exportStandaloneWeb2D(projectId: string): WebExportResult {
    const safeProjectId = assertSafeId(projectId, 'proj_');
    const project = this.projectService.openProject(safeProjectId);
    const readiness = runPreBuildReadinessCheck(project);
    if (!readiness.ready) {
      throw new HttpError(400, `ไม่สามารถส่งออกได้: ${readiness.blockers[0]?.messageTh ?? 'Pre-build check failed'}`);
    }
    if (project.dimension === '3D') {
      return this.exportStandaloneWeb3D(project);
    }
    if (project.dimension !== '2D' && project.dimension !== '2.5D') {
      throw new HttpError(400, 'Web Export รองรับโปรเจกต์ 2D, 2.5D และ 3D เท่านั้น');
    }

    const activeScene = project.scenes.find((s) => s.id === project.activeSceneId) ?? project.scenes[0];
    const phaserMinPath = path.join(this.studioDb.paths.rootDir, 'node_modules', 'phaser', 'dist', 'phaser.min.js');
    if (!fs.existsSync(phaserMinPath)) {
      throw new HttpError(500, 'ไม่พบ node_modules/phaser/dist/phaser.min.js สำหรับส่งออก');
    }

    const exportId = `web-${Date.now()}`;
    const stageDir = assertSafeChildPath(this.studioDb.paths.stagingDir, `export_${crypto.randomUUID().slice(0, 10)}`);
    const stageAssetsDir = path.join(stageDir, 'assets');
    fs.mkdirSync(stageAssetsDir, { recursive: true });

    try {
      // 1. Copy Phaser offline runtime + V1.3.1 parity runtime2d.js
      fs.copyFileSync(phaserMinPath, path.join(stageDir, 'phaser.min.js'));
      const runtime2dBundle = path.join(this.studioDb.paths.rootDir, 'dist', 'standalone-2d', 'runtime2d.js');
      const useParityBundle = fs.existsSync(runtime2dBundle);
      if (useParityBundle) {
        fs.copyFileSync(runtime2dBundle, path.join(stageDir, 'runtime2d.js'));
      }

      // 2. Rewrite & copy ALL referenced textures, models & audio across ALL scenes into ./assets/<file>
      const clonedProject: GameProject = structuredClone(project);
      this.bundleDefaultAudioAssets(stageAssetsDir);
      for (const sc of clonedProject.scenes) {
        this.rewriteAndCopySceneAssets(sc, safeProjectId, stageAssetsDir);
      }
      this.rewriteAndCopyVisualLogicAudio(clonedProject, safeProjectId, stageAssetsDir);
      const clonedScene = clonedProject.scenes.find((s) => s.id === activeScene.id) ?? clonedProject.scenes[0];

      // 3. Write game-data.json (full project + backward-compatible scene alias), runtime, index.html
      writeFileAtomicSync(
        path.join(stageDir, 'game-data.json'),
        JSON.stringify({ projectName: project.name, version: project.version, project: clonedProject, scene: clonedScene }, null, 2)
      );
      if (useParityBundle) {
        writeFileAtomicSync(path.join(stageDir, 'index.html'), buildStandaloneHtml(project.name));
      } else {
        writeFileAtomicSync(path.join(stageDir, 'runtime.js'), buildStandaloneRuntimeJs());
        writeFileAtomicSync(
          path.join(stageDir, 'index.html'),
          buildStandaloneHtml(project.name).replace('./runtime2d.js', './runtime.js')
        );
      }
      this.writeManifestAndLicenses(stageDir, project, exportId);

      // 4. Commit atomically to project exports folder
      const targetExportDir = assertSafeChildPath(this.studioDb.paths.projectsDir, safeProjectId, 'exports', exportId);
      fs.mkdirSync(path.dirname(targetExportDir), { recursive: true });
      fs.cpSync(stageDir, targetExportDir, { recursive: true });

      const stats = this.measureDir(targetExportDir);
      this.studioDb.addLog('info', 'export', `ส่งออก Web Standalone Build: ${exportId}`, {
        projectId: safeProjectId,
        fileCount: stats.fileCount,
        totalBytes: stats.totalBytes,
      });

      return {
        exportId,
        projectId: safeProjectId,
        exportDir: targetExportDir,
        entryFile: path.join(targetExportDir, 'index.html'),
        fileCount: stats.fileCount,
        totalBytes: stats.totalBytes,
        createdAt: new Date().toISOString(),
      };
    } finally {
      fs.rmSync(stageDir, { recursive: true, force: true });
    }
  }

  exportStandaloneWeb3D(project: GameProject): WebExportResult {
    const safeProjectId = project.id;
    const activeScene = project.scenes.find((s) => s.id === project.activeSceneId) ?? project.scenes[0];
    const runtime3dBundle = path.join(this.studioDb.paths.rootDir, 'dist', 'standalone-3d', 'runtime3d.js');
    if (!fs.existsSync(runtime3dBundle)) {
      throw new HttpError(500, 'ไม่พบ dist/standalone-3d/runtime3d.js กรุณารัน npm.cmd run build');
    }

    const exportId = `web3d-${Date.now()}`;
    const stageDir = assertSafeChildPath(this.studioDb.paths.stagingDir, `export3d_${crypto.randomUUID().slice(0, 10)}`);
    const stageAssetsDir = path.join(stageDir, 'assets');
    fs.mkdirSync(stageAssetsDir, { recursive: true });

    try {
      fs.copyFileSync(runtime3dBundle, path.join(stageDir, 'runtime3d.js'));

      const clonedProject: GameProject = structuredClone(project);
      this.bundleDefaultAudioAssets(stageAssetsDir);
      for (const sc of clonedProject.scenes) {
        this.rewriteAndCopySceneAssets(sc, safeProjectId, stageAssetsDir);
      }
      this.rewriteAndCopyVisualLogicAudio(clonedProject, safeProjectId, stageAssetsDir);
      const clonedScene = clonedProject.scenes.find((s) => s.id === activeScene.id) ?? clonedProject.scenes[0];

      writeFileAtomicSync(
        path.join(stageDir, 'game-data.json'),
        JSON.stringify({ projectName: project.name, version: project.version, project: clonedProject, scene: clonedScene }, null, 2)
      );

      const safeTitle = escapeHtml(project.name);
      const html3d = `<!doctype html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="icon" href="data:," />
  <title>${safeTitle} — POP AI GAME STUDIO 3D Web Build</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; background: #0B0D17; color: #F8FAFC; font-family: 'Noto Sans Thai', 'Segoe UI', sans-serif; display: flex; flex-direction: column; height: 100vh; overflow: hidden; }
    .topbar { height: 48px; background: #121629; border-bottom: 1px solid #2A335A; display: flex; align-items: center; justify-content: space-between; padding: 0 16px; gap: 12px; }
    .hud { display: flex; align-items: center; gap: 10px; font-size: 13px; font-weight: 600; }
    .pill { background: #1A1F37; border: 1px solid #2A335A; border-radius: 999px; padding: 4px 10px; }
    button { background: #1A1F37; border: 1px solid #2A335A; color: #F8FAFC; border-radius: 8px; padding: 6px 12px; cursor: pointer; font-weight: 600; }
    .stage { position: relative; flex: 1; min-height: 0; }
    #game-mount { width: 100%; height: 100%; }
    #game-overlay { position: absolute; inset: 0; background: rgba(11,13,23,0.82); display: none; place-items: center; }
    #game-overlay.visible { display: grid; }
    .modal { background: #121629; border: 1px solid #A855F7; border-radius: 14px; padding: 28px; text-align: center; max-width: 380px; }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="hud">
      <span>${safeTitle}</span>
      <span class="pill" id="hud-score">คะแนน: 0</span>
      <span class="pill" id="hud-hp">HP: 3/3</span>
      <span class="pill" id="hud-fps">FPS: 60</span>
      <span class="pill" id="hud-cam">third_person</span>
    </div>
    <div style="display:flex;gap:8px;">
      <button id="btn-cam">สลับกล้อง (V)</button>
      <button id="btn-pause">พักเกม</button>
      <button id="btn-restart">เริ่มใหม่</button>
    </div>
  </header>
  <main class="stage">
    <div id="game-mount"></div>
    <div id="game-overlay">
      <div class="modal">
        <h2 id="overlay-title" style="margin-top:0">ผ่านด่าน!</h2>
        <p id="overlay-sub"></p>
        <button id="btn-overlay-restart" style="background:linear-gradient(135deg,#A855F7,#3B82F6);border:none;padding:10px 20px;">เล่นอีกครั้ง</button>
      </div>
    </div>
  </main>
  <script src="./runtime3d.js"></script>
</body>
</html>`;
      writeFileAtomicSync(path.join(stageDir, 'index.html'), html3d);
      this.writeManifestAndLicenses(stageDir, project, exportId);

      const targetExportDir = assertSafeChildPath(this.studioDb.paths.projectsDir, safeProjectId, 'exports', exportId);
      fs.mkdirSync(path.dirname(targetExportDir), { recursive: true });
      fs.cpSync(stageDir, targetExportDir, { recursive: true });

      const stats = this.measureDir(targetExportDir);
      this.studioDb.addLog('info', 'export', `ส่งออก 3D Web Standalone Build: ${exportId}`, {
        projectId: safeProjectId,
        fileCount: stats.fileCount,
        totalBytes: stats.totalBytes,
      });

      return {
        exportId,
        projectId: safeProjectId,
        exportDir: targetExportDir,
        entryFile: path.join(targetExportDir, 'index.html'),
        fileCount: stats.fileCount,
        totalBytes: stats.totalBytes,
        createdAt: new Date().toISOString(),
      };
    } finally {
      fs.rmSync(stageDir, { recursive: true, force: true });
    }
  }

  private resolveAssetSourcePath(url: string, safeProjectId: string): { srcPath: string | null; fileName: string } {
    const fileName = path.basename(url.split('?')[0]);
    if (!fileName || fileName === '.' || fileName === '..') return { srcPath: null, fileName: '' };
    if (url.startsWith('/builtin-assets/')) {
      const pub = path.join(this.studioDb.paths.rootDir, 'public', 'builtin-assets', fileName);
      const dist = path.join(this.studioDb.paths.rootDir, 'dist', 'builtin-assets', fileName);
      return { srcPath: fs.existsSync(pub) ? pub : fs.existsSync(dist) ? dist : null, fileName };
    }
    if (url.startsWith('/builtin-models/')) {
      const pub = path.join(this.studioDb.paths.rootDir, 'public', 'builtin-models', fileName);
      const dist = path.join(this.studioDb.paths.rootDir, 'dist', 'builtin-models', fileName);
      return { srcPath: fs.existsSync(pub) ? pub : fs.existsSync(dist) ? dist : null, fileName };
    }
    if (url.startsWith('/builtin-audio/')) {
      const pub = path.join(this.studioDb.paths.rootDir, 'public', 'builtin-audio', fileName);
      const dist = path.join(this.studioDb.paths.rootDir, 'dist', 'builtin-audio', fileName);
      return { srcPath: fs.existsSync(pub) ? pub : fs.existsSync(dist) ? dist : null, fileName };
    }
    if (url.includes(`/projects/${safeProjectId}/assets/`)) {
      const full = assertSafeChildPath(this.studioDb.paths.projectsDir, safeProjectId, 'assets', fileName);
      return { srcPath: fs.existsSync(full) ? full : null, fileName };
    }
    return { srcPath: null, fileName };
  }

  private bundleDefaultAudioAssets(stageAssetsDir: string): void {
    const defaults = [
      'sfx_coin.wav',
      'sfx_hit.wav',
      'sfx_win.wav',
      'sfx_jump.wav',
      'sfx_portal.wav',
      'sfx_click.wav',
    ];
    for (const fileName of defaults) {
      const pub = path.join(this.studioDb.paths.rootDir, 'public', 'builtin-audio', fileName);
      const dist = path.join(this.studioDb.paths.rootDir, 'dist', 'builtin-audio', fileName);
      const src = fs.existsSync(pub) ? pub : fs.existsSync(dist) ? dist : null;
      if (src) fs.copyFileSync(src, path.join(stageAssetsDir, fileName));
    }
    const coinDropPub = path.join(this.studioDb.paths.rootDir, 'public', 'builtin-assets', 'fantasy_coin_sheet.png');
    if (fs.existsSync(coinDropPub)) {
      fs.copyFileSync(coinDropPub, path.join(stageAssetsDir, 'fantasy_coin_sheet.png'));
    }
  }

  private rewriteAndCopyVisualLogicAudio(
    project: GameProject,
    safeProjectId: string,
    stageAssetsDir: string
  ): void {
    for (const rule of project.visualLogic.rules) {
      for (const act of rule.actions) {
        if ((act.type === 'play_sfx' || act.type === 'play_bgm') && typeof act.value === 'string') {
          const { srcPath, fileName } = this.resolveAssetSourcePath(act.value, safeProjectId);
          if (srcPath && fileName) {
            fs.copyFileSync(srcPath, path.join(stageAssetsDir, fileName));
            act.value = `./assets/${fileName}`;
          }
        }
      }
    }
  }

  private rewriteAndCopySceneAssets(
    scene: GameProject['scenes'][number],
    safeProjectId: string,
    stageAssetsDir: string
  ): void {
    if (scene.terrain3d?.albedoTextureUrl) {
      const { srcPath, fileName } = this.resolveAssetSourcePath(scene.terrain3d.albedoTextureUrl, safeProjectId);
      if (srcPath && fileName) {
        fs.copyFileSync(srcPath, path.join(stageAssetsDir, fileName));
        scene.terrain3d.albedoTextureUrl = `./assets/${fileName}`;
      }
    }
    if (scene.audio?.bgmUrl) {
      const { srcPath, fileName } = this.resolveAssetSourcePath(scene.audio.bgmUrl, safeProjectId);
      if (srcPath && fileName) {
        fs.copyFileSync(srcPath, path.join(stageAssetsDir, fileName));
        scene.audio.bgmUrl = `./assets/${fileName}`;
      }
    }
    if (scene.audio?.sfxMap) {
      for (const [k, url] of Object.entries(scene.audio.sfxMap)) {
        const { srcPath, fileName } = this.resolveAssetSourcePath(url, safeProjectId);
        if (srcPath && fileName) {
          fs.copyFileSync(srcPath, path.join(stageAssetsDir, fileName));
          scene.audio.sfxMap[k] = `./assets/${fileName}`;
        }
      }
    }
    for (const ent of scene.entities) {
      const sr = ent.components?.spriteRenderer;
      if (sr?.textureUrl) {
        const { srcPath, fileName } = this.resolveAssetSourcePath(sr.textureUrl, safeProjectId);
        if (srcPath && fileName) {
          fs.copyFileSync(srcPath, path.join(stageAssetsDir, fileName));
          sr.textureUrl = `./assets/${fileName}`;
        }
      }
      const mr = ent.components?.meshRenderer;
      if (mr?.modelUrl) {
        const { srcPath, fileName } = this.resolveAssetSourcePath(mr.modelUrl, safeProjectId);
        if (srcPath && fileName) {
          fs.copyFileSync(srcPath, path.join(stageAssetsDir, fileName));
          mr.modelUrl = `./assets/${fileName}`;
        }
      }
    }
  }

  private measureDir(dir: string): { fileCount: number; totalBytes: number } {
    let fileCount = 0;
    let totalBytes = 0;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const sub = this.measureDir(full);
        fileCount += sub.fileCount;
        totalBytes += sub.totalBytes;
      } else {
        fileCount += 1;
        totalBytes += fs.statSync(full).size;
      }
    }
    return { fileCount, totalBytes };
  }

  private writeManifestAndLicenses(stageDir: string, project: GameProject, exportId: string): void {
    const noticeLines = [
      `POP AI GAME STUDIO — Third-Party & Asset License Notices`,
      `Game: ${project.name} (v${project.version})`,
      `Export ID: ${exportId}`,
      '',
      '- Engine Runtime: Phaser 3 (MIT), Three.js (MIT), Rapier 3D (Apache-2.0)',
      '- Built-in Starter Assets: POP Studio Built-in Original (CC0-1.0)',
      ...project.assets.map((a) => `- ${a.name} | Source: ${a.source} | License: ${a.license}`),
      '',
      'How to run locally: Serve this folder via any static HTTP server (e.g. npx serve . or python -m http.server).',
      'Opening index.html directly via file:// may be blocked by browser CORS/WASM policies.',
    ];
    writeFileAtomicSync(path.join(stageDir, 'NOTICE_LICENSES.txt'), noticeLines.join('\n'));

    const files: Array<{ path: string; bytes: number; sha256: string }> = [];
    const walk = (dir: string, relBase: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          walk(full, rel);
        } else {
          const buf = fs.readFileSync(full);
          files.push({
            path: rel,
            bytes: buf.length,
            sha256: crypto.createHash('sha256').update(buf).digest('hex'),
          });
        }
      }
    };
    walk(stageDir, '');
    files.sort((a, b) => a.path.localeCompare(b.path));

    writeFileAtomicSync(
      path.join(stageDir, 'build-manifest.json'),
      JSON.stringify(
        {
          manifestVersion: 1,
          exportId,
          projectId: project.id,
          projectName: project.name,
          dimension: project.dimension,
          projectVersion: project.version,
          schemaVersion: project.schemaVersion,
          createdAt: new Date().toISOString(),
          servingNoteTh:
            'เปิดเล่นผ่าน Local HTTP Server (เช่น npx serve .) — การเปิดผ่าน file:// อาจถูกเบราว์เซอร์บล็อก WASM/Fetch',
          files,
        },
        null,
        2
      )
    );
  }
}
