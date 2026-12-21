import Phaser from 'phaser';
import type { SceneDefinition, SceneEntity } from '../../shared/schema/projectSchema.js';
import {
  RuntimeRunState,
  VirtualInputState,
  applyCollectibleToState,
  applyDamageToState,
  createInitialRunState,
  evaluateWinCondition,
} from './runtimeRules.js';

export interface RuntimeTelemetry {
  fps: number;
  frameTimeMs: number;
  state: RuntimeRunState;
  entityCount: number;
  playerPos: { x: number; y: number } | null;
}

export interface PhaserRuntimeCallbacks {
  onTelemetry: (t: RuntimeTelemetry) => void;
  onError: (message: string) => void;
}

interface PatrolEntry {
  sprite: Phaser.Physics.Arcade.Sprite;
  originX: number;
  distance: number;
  speed: number;
  dir: number;
}

export class Phaser2DRuntimeController {
  private game: Phaser.Game | null = null;
  private readonly virtualInput: VirtualInputState = {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
    sprint: false,
  };

  setVirtualInput(key: keyof VirtualInputState, pressed: boolean): void {
    this.virtualInput[key] = pressed;
  }

  mount(parent: HTMLElement, sourceScene: SceneDefinition, callbacks: PhaserRuntimeCallbacks): void {
    this.destroy();
    // Deep clone so Play Mode NEVER mutates original Editor scene data
    const sceneSnapshot: SceneDefinition = structuredClone(sourceScene);
    const virtualInput = this.virtualInput;

    class StudioPlayScene extends Phaser.Scene {
      private runState: RuntimeRunState = createInitialRunState(sceneSnapshot);
      private playerSprite: Phaser.Physics.Arcade.Sprite | null = null;
      private playerEntity: SceneEntity | null = null;
      private patrols: PatrolEntry[] = [];
      private ySortedSprites: Phaser.Physics.Arcade.Sprite[] = [];
      private lastHitAt = 0;
      private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
      private keys!: Record<'W' | 'A' | 'S' | 'D' | 'SPACE' | 'SHIFT', Phaser.Input.Keyboard.Key>;
      private lastEmitMs = 0;

      constructor() {
        super('StudioPlayScene');
      }

      init(): void {
        this.runState = createInitialRunState(sceneSnapshot);
        this.playerSprite = null;
        this.playerEntity = null;
        this.patrols = [];
        this.ySortedSprites = [];
        this.lastHitAt = 0;
        this.lastEmitMs = 0;
      }

      preload(): void {
        const seen = new Set<string>();
        for (const ent of sceneSnapshot.entities) {
          const sr = ent.components.spriteRenderer;
          if (!sr?.textureUrl || seen.has(sr.textureUrl)) continue;
          seen.add(sr.textureUrl);
          const texKey = `tex_${sr.textureUrl}`;
          if (sr.isSpriteSheet && sr.frameWidth && sr.frameHeight) {
            this.load.spritesheet(texKey, sr.textureUrl, {
              frameWidth: sr.frameWidth,
              frameHeight: sr.frameHeight,
            });
          } else {
            this.load.image(texKey, sr.textureUrl);
          }
        }
      }

      create(): void {
        try {
          this.cameras.main.setBackgroundColor(sceneSnapshot.backgroundColor || '#0F172A');
          this.physics.world.setBounds(0, 0, sceneSnapshot.worldWidth, sceneSnapshot.worldHeight);
          this.cameras.main.setBounds(0, 0, sceneSnapshot.worldWidth, sceneSnapshot.worldHeight);
          this.physics.world.gravity.y = sceneSnapshot.gravity;

          const groupMap = new Map(sceneSnapshot.groups.map((g) => [g.id, g]));
          const visibleEntities = sceneSnapshot.entities
            .filter((e) => {
              if (!e.visible) return false;
              if (e.groupId && groupMap.get(e.groupId)?.visible === false) return false;
              return true;
            })
            .sort((a, b) => a.zIndex - b.zIndex);

          const staticSolids: Phaser.GameObjects.GameObject[] = [];
          const collectibles: Phaser.Physics.Arcade.Sprite[] = [];
          const hazards: Phaser.Physics.Arcade.Sprite[] = [];
          const winZones: Phaser.Physics.Arcade.Sprite[] = [];
          const portals: Phaser.Physics.Arcade.Sprite[] = [];

          // Optional V0.4 Tilemap Layer
          if (sceneSnapshot.tilemap2d && sceneSnapshot.tilemap2d.tiles.length > 0) {
            const TILE_HEX: Record<string, number> = {
              grass: 0x15803d,
              dirt: 0x78350f,
              stone: 0x475569,
              water: 0x0284c7,
              path: 0xb45309,
              bridge: 0x92400e,
            };
            const { cols, tileSize, tiles } = sceneSnapshot.tilemap2d;
            for (let i = 0; i < tiles.length; i++) {
              const t = tiles[i];
              if (!t || t === 'empty') continue;
              const col = i % cols;
              const row = Math.floor(i / cols);
              const rect = this.add.rectangle(
                col * tileSize + tileSize / 2,
                row * tileSize + tileSize / 2,
                tileSize,
                tileSize,
                TILE_HEX[t] ?? 0x1e293b
              );
              rect.setDepth(1);
              if (t === 'stone' || t === 'water') {
                this.physics.add.existing(rect, true);
                staticSolids.push(rect);
              }
            }
          }

          for (const ent of visibleEntities) {
            const px = ent.position.x;
            const py = ent.position.y;
            const w = ent.width * (ent.scale.x || 1);
            const h = ent.height * (ent.scale.y || 1);
            const sr = ent.components.spriteRenderer;
            const tr = ent.components.textRenderer;

            if (tr && ent.kind === 'text') {
              const txt = this.add.text(px, py, tr.text || ent.name, {
                fontSize: `${tr.fontSize || 18}px`,
                color: tr.color || '#F8FAFC',
                fontFamily: 'sans-serif',
              });
              txt.setOrigin(0.5);
              txt.setDepth(ent.zIndex);
              continue;
            }

            if (!sr?.textureUrl) {
              if (ent.components.collider || ent.components.winCondition || ent.components.sceneTransition) {
                const zone = this.add.zone(px, py, w, h);
                this.physics.add.existing(zone, true);
                zone.setData('entity', ent);
                if (ent.components.winCondition) {
                  winZones.push(zone as unknown as Phaser.Physics.Arcade.Sprite);
                } else if (ent.components.sceneTransition) {
                  portals.push(zone as unknown as Phaser.Physics.Arcade.Sprite);
                } else if (ent.components.collider && !ent.components.collider.isTrigger) {
                  staticSolids.push(zone);
                }
              }
              continue;
            }
            const texKey = `tex_${sr.textureUrl}`;

            if (sr.tileRepeat) {
              const ts = this.add.tileSprite(px, py, w, h, texKey);
              ts.setDepth(ent.zIndex);
              ts.setAlpha(sr.opacity ?? 1);
              if (ent.components.collider && !ent.components.collider.isTrigger) {
                this.physics.add.existing(ts, true);
                staticSolids.push(ts);
              }
              continue;
            }

            const sprite = this.physics.add.sprite(px, py, texKey);
            sprite.setDisplaySize(w, h);
            sprite.setDepth(ent.zIndex);
            sprite.setAlpha(sr.opacity ?? 1);
            sprite.setAngle(ent.rotation.z || 0);
            sprite.setFlipX(Boolean(sr.flipX));
            sprite.setFlipY(Boolean(sr.flipY));
            sprite.setData('entity', ent);

            if (sr.isSpriteSheet) {
              const animKey = `anim_${texKey}`;
              if (!this.anims.exists(animKey)) {
                this.anims.create({
                  key: animKey,
                  frames: this.anims.generateFrameNumbers(texKey, { start: 0, end: 3 }),
                  frameRate: sr.frameRate || 8,
                  repeat: -1,
                });
              }
              sprite.play(animKey);
            }

            const body = sprite.body as Phaser.Physics.Arcade.Body;
            const pb = ent.components.physicsBody;
            const col = ent.components.collider;
            const isYSort =
              sceneSnapshot.dimension === '2.5D' &&
              (ent.kind === 'player' || ent.properties?.ySort === true || ent.tag === 'DepthOccluder');
            if (isYSort) {
              this.ySortedSprites.push(sprite);
            }

            if (ent.kind === 'player' || ent.components.playerController) {
              this.playerSprite = sprite;
              this.playerEntity = ent;
              body.setCollideWorldBounds(pb?.collideWorldBounds ?? true);
              body.setAllowGravity(Boolean(pb?.useGravity));
              body.setBounce(pb?.bounce ?? 0);
              if (col?.width && col?.height) {
                body.setSize(col.width, col.height, true);
              }
              if (ent.components.cameraFollow?.enabled !== false) {
                const lerp = ent.components.cameraFollow?.lerp ?? 0.15;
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
              // 2.5D Depth Occluder: solid footprint covers only the lower 35% so player walks behind/in front
              if (isYSort && col && !col.isTrigger && sprite.width > 0 && sprite.height > 0) {
                const ratioX = w / sprite.width;
                const ratioY = h / sprite.height;
                const footW = (col.width || w * 0.65) / ratioX;
                const footH = Math.max(10, (h * 0.35) / ratioY);
                body.setSize(footW, footH, false);
                body.setOffset((sprite.width - footW) * 0.5, sprite.height - footH);
              }
            }

            if (ent.components.collectible) collectibles.push(sprite);
            else if (ent.components.damage) hazards.push(sprite);
            else if (ent.components.winCondition) winZones.push(sprite);
            else if (ent.components.sceneTransition) portals.push(sprite);
            else if (col && !col.isTrigger && ent.kind !== 'player' && !ent.components.playerController) {
              staticSolids.push(sprite);
            }
          }

          if (this.playerSprite) {
            for (const solid of staticSolids) {
              this.physics.add.collider(this.playerSprite, solid);
            }

            this.physics.add.overlap(this.playerSprite, collectibles, (_p, itemObj) => {
              const item = itemObj as Phaser.Physics.Arcade.Sprite;
              if (this.runState.status !== 'running' || !item.active) return;
              const ent = item.getData('entity') as SceneEntity | undefined;
              if (!ent?.components.collectible) return;
              this.runState = applyCollectibleToState(this.runState, ent.components.collectible);
              item.destroy();
              this.emitTelemetry(true);
            });

            this.physics.add.overlap(this.playerSprite, hazards, (_p, hazObj) => {
              const haz = hazObj as Phaser.Physics.Arcade.Sprite;
              if (this.runState.status !== 'running') return;
              const now = this.time.now;
              const invMs = this.playerEntity?.components.health?.invulnerableMs ?? 1000;
              if (now - this.lastHitAt < invMs) return;
              this.lastHitAt = now;

              const ent = haz.getData('entity') as SceneEntity | undefined;
              const dmg = ent?.components.damage?.amount ?? 1;
              this.runState = applyDamageToState(this.runState, dmg);
              this.playerSprite?.setVelocityY(-(ent?.components.damage?.knockback ?? 220));
              if (this.runState.status === 'lost') {
                this.physics.pause();
              }
              this.emitTelemetry(true);
            });

            this.physics.add.overlap(this.playerSprite, winZones, (_p, zoneObj) => {
              const zone = zoneObj as Phaser.Physics.Arcade.Sprite;
              if (this.runState.status !== 'running') return;
              const ent = zone.getData('entity') as SceneEntity | undefined;
              if (!ent?.components.winCondition) return;
              const check = evaluateWinCondition(this.runState, ent.components.winCondition);
              if (!check.won) return;
              this.runState = { ...this.runState, status: 'won', endMessage: check.message };
              this.physics.pause();
              this.emitTelemetry(true);
            });

            this.physics.add.overlap(this.playerSprite, portals, (_p, portalObj) => {
              const portal = portalObj as Phaser.Physics.Arcade.Sprite;
              if (this.runState.status !== 'running') return;
              const ent = portal.getData('entity') as SceneEntity | undefined;
              const st = ent?.components.sceneTransition;
              if (!st) return;
              this.runState = {
                ...this.runState,
                status: 'won',
                endMessage: `${st.triggerLabelTh} (ไปยังฉาก ${st.targetSceneId})`,
              };
              this.physics.pause();
              this.emitTelemetry(true);
            });
          }

          if (this.input.keyboard) {
            this.cursors = this.input.keyboard.createCursorKeys();
            this.keys = this.input.keyboard.addKeys('W,A,S,D,SPACE,SHIFT') as Record<
              'W' | 'A' | 'S' | 'D' | 'SPACE' | 'SHIFT',
              Phaser.Input.Keyboard.Key
            >;
          }

          this.emitTelemetry(true);
        } catch (err) {
          callbacks.onError(err instanceof Error ? err.message : 'Runtime create failed');
        }
      }

      update(time: number, delta: number): void {
        if (this.runState.status === 'running') {
          for (const p of this.patrols) {
            if (!p.sprite.active) continue;
            p.sprite.setVelocityX(p.dir * p.speed);
            if (p.sprite.x >= p.originX + p.distance) p.dir = -1;
            if (p.sprite.x <= p.originX - p.distance) p.dir = 1;
            p.sprite.setFlipX(p.dir < 0);
          }

          if (this.playerSprite && this.playerEntity?.components.playerController) {
            const pc = this.playerEntity.components.playerController;
            const left = this.cursors?.left.isDown || this.keys?.A.isDown || virtualInput.left;
            const right = this.cursors?.right.isDown || this.keys?.D.isDown || virtualInput.right;
            const up = this.cursors?.up.isDown || this.keys?.W.isDown || virtualInput.up;
            const down = this.cursors?.down.isDown || this.keys?.S.isDown || virtualInput.down;
            const jump =
              this.cursors?.up.isDown || this.keys?.W.isDown || this.keys?.SPACE.isDown || virtualInput.jump;
            const sprint = this.keys?.SHIFT.isDown || virtualInput.sprint;
            const speed = sprint ? pc.moveSpeed * pc.runMultiplier : pc.moveSpeed;

            const vx = (right ? 1 : 0) - (left ? 1 : 0);
            this.playerSprite.setVelocityX(vx * speed);
            if (vx !== 0) this.playerSprite.setFlipX(vx < 0);

            if (pc.controlScheme === 'topdown_4way') {
              const vy = (down ? 1 : 0) - (up ? 1 : 0);
              this.playerSprite.setVelocityY(vy * speed);
            } else {
              const body = this.playerSprite.body as Phaser.Physics.Arcade.Body;
              const onFloor = body.blocked.down || body.touching.down;
              if (jump && onFloor) {
                this.playerSprite.setVelocityY(-pc.jumpForce);
              }
            }
          }

          for (const ys of this.ySortedSprites) {
            if (ys.active) {
              ys.setDepth(100 + Math.round(ys.y + ys.displayHeight * 0.5));
            }
          }
        }

        if (time - this.lastEmitMs >= 100) {
          this.lastEmitMs = time;
          this.emitTelemetry(false, delta);
        }
      }

      private emitTelemetry(force: boolean, deltaMs = 16.67): void {
        if (!force && this.runState.status === 'paused') return;
        const telemetry: RuntimeTelemetry = {
          fps: Math.round(this.game.loop.actualFps || 60),
          frameTimeMs: Number((deltaMs || 16.67).toFixed(1)),
          state: this.runState,
          entityCount: sceneSnapshot.entities.length,
          playerPos: this.playerSprite
            ? { x: Math.round(this.playerSprite.x), y: Math.round(this.playerSprite.y) }
            : null,
        };
        (window as unknown as { __POP_RUNTIME__?: RuntimeTelemetry }).__POP_RUNTIME__ = telemetry;
        callbacks.onTelemetry(telemetry);
      }
    }

    this.game = new Phaser.Game({
      type: Phaser.AUTO,
      parent,
      width: 1280,
      height: 720,
      backgroundColor: sceneSnapshot.backgroundColor || '#0B0D17',
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      physics: {
        default: 'arcade',
        arcade: { debug: false },
      },
      scene: [StudioPlayScene],
    });
  }

  pause(): void {
    const sc = this.game?.scene.getScene('StudioPlayScene');
    if (sc && !sc.scene.isPaused()) {
      sc.scene.pause();
    }
  }

  resume(): void {
    const sc = this.game?.scene.getScene('StudioPlayScene');
    if (sc && sc.scene.isPaused()) {
      sc.scene.resume();
    }
  }

  restart(): void {
    const sc = this.game?.scene.getScene('StudioPlayScene');
    if (sc) {
      sc.scene.restart();
    }
  }

  destroy(): void {
    if (this.game) {
      this.game.destroy(true);
      this.game = null;
    }
    delete (window as unknown as { __POP_RUNTIME__?: RuntimeTelemetry }).__POP_RUNTIME__;
  }
}
