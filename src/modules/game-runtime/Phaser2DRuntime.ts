import Phaser from 'phaser';
import { RuntimeAudioManager, type RuntimeAudioDebugState } from '../../shared/audio/runtimeAudioManager.js';
import type { SceneDefinition, SceneEntity } from '../../shared/schema/projectSchema.js';
import { LiveVfxSurface } from '../vfx-studio/runtimeVfxBridge.js';
import {
  NearbyNpcInfo,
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
  audioState?: RuntimeAudioDebugState;
}

export interface PhaserRuntimeCallbacks {
  onTelemetry: (t: RuntimeTelemetry) => void;
  onError: (message: string) => void;
  onCollect?: (ent: SceneEntity) => void;
  onDamage?: (amount: number) => void;
  onEnemyDefeat?: (ent: SceneEntity, isBoss: boolean) => void;
  onNpcInteract?: (npc: NearbyNpcInfo, ent: SceneEntity) => void;
  onPortalTransition?: (targetSceneId: string, targetSpawnName: string) => void;
  onWin?: (message: string) => void;
}

export interface PhaserMountOptions {
  spawnName?: string;
  carryState?: { score?: number; hp?: number; maxHp?: number; defeatedEnemies?: number };
  assetPrefix?: string;
  attackBonus?: number;
}

interface PatrolEntry {
  sprite: Phaser.Physics.Arcade.Sprite;
  originX: number;
  distance: number;
  speed: number;
  dir: number;
}

interface EnemyEntry {
  entity: SceneEntity;
  sprite: Phaser.Physics.Arcade.Sprite;
  hp: number;
  maxHp: number;
  isBoss: boolean;
  hpBg: Phaser.GameObjects.Rectangle;
  hpFill: Phaser.GameObjects.Rectangle;
  alive: boolean;
}

interface NpcEntry {
  entity: SceneEntity;
  sprite: Phaser.Physics.Arcade.Sprite;
  info: NearbyNpcInfo;
  interactRange: number;
}

export class Phaser2DRuntimeController {
  private game: Phaser.Game | null = null;
  private readonly audio = new RuntimeAudioManager();
  private attackBonus = 0;
  private pendingHeal = 0;
  private readonly virtualInput: VirtualInputState = {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
    sprint: false,
    attack: false,
    interact: false,
  };

  setVirtualInput(key: keyof VirtualInputState, pressed: boolean): void {
    this.virtualInput[key] = pressed;
  }

  setAttackBonus(bonus: number): void {
    this.attackBonus = Math.max(0, bonus);
  }

  healPlayer(amount: number): void {
    if (amount > 0) this.pendingHeal += amount;
  }

  setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  toggleMute(): boolean {
    return this.audio.toggleMute();
  }

  playBgm(url: string, volume = 0.35, loop = true): void {
    this.audio.playBgm(url, volume, loop);
  }

  playSfx(url: string, volume = 0.45): void {
    this.audio.playSfx(url, volume);
  }

  getAudioState(): RuntimeAudioDebugState {
    return this.audio.getDebugState();
  }

  mount(
    parent: HTMLElement,
    sourceScene: SceneDefinition,
    callbacks: PhaserRuntimeCallbacks,
    options?: PhaserMountOptions
  ): void {
    this.destroy();
    const sceneSnapshot: SceneDefinition = structuredClone(sourceScene);
    const virtualInput = this.virtualInput;
    const audio = this.audio;
    const assetPrefix = options?.assetPrefix ?? '';
    if (typeof options?.attackBonus === 'number') {
      this.attackBonus = Math.max(0, options.attackBonus);
    }
    const selfCtrl = this;

    class StudioPlayScene extends Phaser.Scene {
      private runState: RuntimeRunState = createInitialRunState(sceneSnapshot, options?.carryState);
      private playerSprite: Phaser.Physics.Arcade.Sprite | null = null;
      private playerEntity: SceneEntity | null = null;
      private playerFacing = 1;
      private patrols: PatrolEntry[] = [];
      private enemies: EnemyEntry[] = [];
      private npcs: NpcEntry[] = [];
      private ySortedSprites: Phaser.Physics.Arcade.Sprite[] = [];
      private vfxEmitters: Array<{
        ent: SceneEntity;
        surface: LiveVfxSurface;
        texKey: string;
        canvasTex: Phaser.Textures.CanvasTexture | null;
        img: Phaser.GameObjects.Image;
      }> = [];
      private collectiblesGroup!: Phaser.Physics.Arcade.Group;
      private lastHitAt = 0;
      private lastAttackAt = 0;
      private lastInteractAt = 0;
      private portalTriggered = false;
      private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
      private keys!: Record<'W' | 'A' | 'S' | 'D' | 'SPACE' | 'SHIFT' | 'J' | 'F' | 'X' | 'E', Phaser.Input.Keyboard.Key>;
      private lastEmitMs = 0;

      constructor() {
        super('StudioPlayScene');
      }

      init(): void {
        this.runState = createInitialRunState(sceneSnapshot, options?.carryState);
        this.playerSprite = null;
        this.playerEntity = null;
        this.playerFacing = 1;
        this.patrols = [];
        this.enemies = [];
        this.npcs = [];
        this.ySortedSprites = [];
        this.vfxEmitters = [];
        this.lastHitAt = 0;
        this.lastAttackAt = 0;
        this.lastInteractAt = 0;
        this.portalTriggered = false;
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
        // Preload fallback coin texture for enemy drops if absent
        const dropUrl = assetPrefix ? `${assetPrefix.replace(/\/$/, '')}/fantasy_coin_sheet.png` : '/builtin-assets/fantasy_coin_sheet.png';
        if (!seen.has(dropUrl)) {
          this.load.image('tex_default_drop', dropUrl);
        }
      }

      create(): void {
        try {
          this.cameras.main.setBackgroundColor(sceneSnapshot.backgroundColor || '#0F172A');
          this.physics.world.setBounds(0, 0, sceneSnapshot.worldWidth, sceneSnapshot.worldHeight);
          this.cameras.main.setBounds(0, 0, sceneSnapshot.worldWidth, sceneSnapshot.worldHeight);
          this.physics.world.gravity.y = sceneSnapshot.gravity;

          this.events.once('shutdown', () => {
            for (const ve of this.vfxEmitters) {
              ve.surface.dispose();
              if (this.textures.exists(ve.texKey)) {
                this.textures.remove(ve.texKey);
              }
            }
            this.vfxEmitters = [];
          });

          // Start scene BGM if configured
          if (sceneSnapshot.audio?.bgmUrl) {
            audio.playBgm(
              sceneSnapshot.audio.bgmUrl,
              sceneSnapshot.audio.bgmVolume ?? 0.35,
              sceneSnapshot.audio.bgmLoop ?? true
            );
          }

          // V1.6 Dynamic Lighting / Day-Night Tint Overlay
          const vq = sceneSnapshot.visualQuality;
          const timeOfDay = sceneSnapshot.worldAtmosphere?.timeOfDay ?? 'day';
          if (vq?.lightingEnabled !== false && timeOfDay !== 'day') {
            const tintColor = timeOfDay === 'night' ? 0x0f172a : timeOfDay === 'sunset' ? 0xf97316 : 0xfde68a;
            const tintAlpha = timeOfDay === 'night' ? 0.34 : timeOfDay === 'sunset' ? 0.18 : 0.12;
            const overlay = this.add.rectangle(
              sceneSnapshot.worldWidth / 2,
              sceneSnapshot.worldHeight / 2,
              sceneSnapshot.worldWidth * 2,
              sceneSnapshot.worldHeight * 2,
              tintColor,
              tintAlpha
            );
            overlay.setDepth(9999);
          }

          const groupMap = new Map(sceneSnapshot.groups.map((g) => [g.id, g]));
          const visibleEntities = sceneSnapshot.entities
            .filter((e) => {
              if (!e.visible) return false;
              if (e.groupId && groupMap.get(e.groupId)?.visible === false) return false;
              return true;
            })
            .sort((a, b) => a.zIndex - b.zIndex);

          const staticSolids: Phaser.GameObjects.GameObject[] = [];
          const hazards: Phaser.Physics.Arcade.Sprite[] = [];
          const winZones: Phaser.Physics.Arcade.Sprite[] = [];
          const portals: Phaser.Physics.Arcade.Sprite[] = [];
          this.collectiblesGroup = this.physics.add.group({ allowGravity: false, immovable: true });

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

          // Resolve optional target spawn override from portal transition
          let spawnOverride: { x: number; y: number } | null = null;
          if (options?.spawnName) {
            const sp = visibleEntities.find(
              (e) => e.name === options.spawnName || (e.kind === 'spawn_point' && e.name.includes(options.spawnName!))
            );
            if (sp) spawnOverride = { x: sp.position.x, y: sp.position.y };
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

            // CP06 POP VFX STUDIO live emitter (2D & 2.5D Y-sorted CanvasTexture)
            if (ent.components.vfxEmitter) {
              const vc = ent.components.vfxEmitter;
              const surface = new LiveVfxSurface({
                presetId: vc.presetId,
                customProjectJson: vc.customProjectJson,
                qualityTier: vc.qualityTier ?? 'medium',
                loop: vc.loop ?? true,
                resolution: 256,
                warmupSec: 0.4,
              });
              const texKey = `vfx_live_${ent.id}_${Math.random().toString(36).slice(2, 6)}`;
              const canvasTex = this.textures.addCanvas(texKey, surface.canvas);
              const img = this.add.image(px, py + (vc.offsetY ?? 0), texKey);
              const sc = vc.scale ?? 1.0;
              img.setScale(sc);
              img.setDepth(sceneSnapshot.dimension === '2.5D' ? py + 4 : ent.zIndex + 10);
              if (surface.blendMode === 'additive') {
                img.setBlendMode(Phaser.BlendModes.ADD);
              }
              this.vfxEmitters.push({ ent, surface, texKey, canvasTex, img });
              if (ent.kind === 'vfx_emitter' || !sr?.textureUrl) {
                continue;
              }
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

            const sprite = this.physics.add.sprite(
              (ent.kind === 'player' || ent.components.playerController) && spawnOverride ? spawnOverride.x : px,
              (ent.kind === 'player' || ent.components.playerController) && spawnOverride ? spawnOverride.y : py,
              texKey
            );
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
            const hasAnyYSort = visibleEntities.some(
              (e) => e.properties?.ySort === true || e.tag === 'DepthOccluder'
            );
            const isYSort =
              Boolean(ent.properties?.ySort === true || ent.tag === 'DepthOccluder') ||
              (hasAnyYSort && (ent.kind === 'player' || Boolean(ent.components.playerController)));
            if (isYSort) {
              this.ySortedSprites.push(sprite);
            }

            if (ent.kind === 'player' || ent.components.playerController) {
              this.playerSprite = sprite;
              this.playerEntity = ent;
              body.setCollideWorldBounds(pb?.collideWorldBounds ?? true);
              body.setAllowGravity(Boolean(pb?.useGravity));
              body.setBounce(pb?.bounce ?? 0);
              const feetRatio = Number(ent.properties?.feetColliderRatio ?? 0);
              if (col?.width && col?.height) {
                body.setSize(col.width, col.height, true);
              } else if (isYSort && feetRatio > 0 && sprite.width > 0 && sprite.height > 0) {
                const footW = Math.max(12, sprite.width * 0.55);
                const footH = Math.max(10, sprite.height * feetRatio);
                body.setSize(footW, footH, false);
                body.setOffset((sprite.width - footW) * 0.5, sprite.height - footH);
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
              if (isYSort && col && !col.isTrigger && sprite.width > 0 && sprite.height > 0) {
                const hasRel =
                  typeof ent.properties?.colliderRelW === 'number' &&
                  typeof ent.properties?.colliderRelH === 'number';
                if (hasRel) {
                  const rx = Number(ent.properties?.colliderRelX ?? 0.3);
                  const ry = Number(ent.properties?.colliderRelY ?? 0.76);
                  const rw = Number(ent.properties?.colliderRelW ?? 0.4);
                  const rh = Number(ent.properties?.colliderRelH ?? 0.24);
                  const footW = Math.max(8, sprite.width * rw);
                  const footH = Math.max(8, sprite.height * rh);
                  body.setSize(footW, footH, false);
                  body.setOffset(sprite.width * rx, sprite.height * ry);
                } else {
                  const ratioX = w / sprite.width;
                  const ratioY = h / sprite.height;
                  const footW = (col.width || w * 0.65) / ratioX;
                  const footH = Math.max(10, (h * 0.35) / ratioY);
                  body.setSize(footW, footH, false);
                  body.setOffset((sprite.width - footW) * 0.5, sprite.height - footH);
                }
              }
            }

            // Track Enemies & Bosses with live HP bars
            const isEnemy =
              ent.kind === 'enemy' ||
              ent.components.combat?.role === 'enemy' ||
              ent.components.combat?.role === 'boss';
            if (isEnemy) {
              const isBoss = Boolean(ent.components.combat?.isBoss || ent.components.combat?.role === 'boss');
              const maxHp = Math.max(1, ent.components.health?.max ?? (isBoss ? 8 : 3));
              const curHp = Math.max(1, Math.min(maxHp, ent.components.health?.current ?? maxHp));
              const barW = Math.max(36, Math.min(120, w));
              const hpBg = this.add.rectangle(sprite.x, sprite.y - h * 0.5 - 10, barW, 6, 0x0f172a, 0.85).setDepth(500);
              const hpFill = this.add.rectangle(sprite.x - barW * 0.5, sprite.y - h * 0.5 - 10, barW * (curHp / maxHp), 4, isBoss ? 0xa855f7 : 0xef4444, 1)
                .setOrigin(0, 0.5)
                .setDepth(501);
              this.enemies.push({ entity: ent, sprite, hp: curHp, maxHp, isBoss, hpBg, hpFill, alive: true });
            }

            // Track NPCs for dialogue interaction
            if (ent.kind === 'npc' || ent.components.npcDialogue) {
              const nd = ent.components.npcDialogue;
              const fallbackLine = typeof ent.properties?.dialogueTh === 'string'
                ? ent.properties.dialogueTh
                : 'สวัสดีนักผจญภัย!';
              this.npcs.push({
                entity: ent,
                sprite,
                info: {
                  entityId: ent.id,
                  speakerNameTh: nd?.speakerNameTh || ent.name,
                  role: nd?.role || 'villager',
                  linesTh: nd?.linesTh && nd.linesTh.length > 0 ? nd.linesTh : [fallbackLine],
                  questId: nd?.questId ?? null,
                  openShop: Boolean(nd?.openShop),
                },
                interactRange: nd?.interactRange ?? 92,
              });
            }

            if (ent.components.collectible) this.collectiblesGroup.add(sprite);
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

            this.physics.add.overlap(this.playerSprite, this.collectiblesGroup, (_p, itemObj) => {
              const item = itemObj as Phaser.Physics.Arcade.Sprite;
              if (this.runState.status !== 'running' || !item.active) return;
              const ent = item.getData('entity') as SceneEntity | undefined;
              if (!ent?.components.collectible) return;
              this.runState = applyCollectibleToState(this.runState, ent.components.collectible);
              audio.playEventSfx(sceneSnapshot.audio, 'coin', assetPrefix);
              callbacks.onCollect?.(ent);
              item.destroy();
              this.emitTelemetry(true);
            });

            this.physics.add.overlap(this.playerSprite, hazards, (_p, hazObj) => {
              const haz = hazObj as Phaser.Physics.Arcade.Sprite;
              if (this.runState.status !== 'running' || !haz.active) return;
              const now = this.time.now;
              const invMs = this.playerEntity?.components.health?.invulnerableMs ?? 1000;
              if (now - this.lastHitAt < invMs) return;
              this.lastHitAt = now;

              const ent = haz.getData('entity') as SceneEntity | undefined;
              const dmg = ent?.components.damage?.amount ?? 1;
              this.runState = applyDamageToState(this.runState, dmg);
              audio.playEventSfx(sceneSnapshot.audio, 'hit', assetPrefix);
              callbacks.onDamage?.(dmg);
              const kb = ent?.components.damage?.knockback ?? 180;
              const dir = this.playerSprite!.x < haz.x ? -1 : 1;
              this.playerSprite?.setVelocity(dir * kb * 0.6, sceneSnapshot.gravity > 0 ? -kb : 0);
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
              audio.playEventSfx(sceneSnapshot.audio, 'win', assetPrefix);
              callbacks.onWin?.(check.message);
              this.physics.pause();
              this.emitTelemetry(true);
            });

            this.physics.add.overlap(this.playerSprite, portals, (_p, portalObj) => {
              const portal = portalObj as Phaser.Physics.Arcade.Sprite;
              if (this.runState.status !== 'running' || this.portalTriggered) return;
              const ent = portal.getData('entity') as SceneEntity | undefined;
              const st = ent?.components.sceneTransition;
              if (!st) return;
              this.portalTriggered = true;
              audio.playEventSfx(sceneSnapshot.audio, 'portal', assetPrefix);
              if (callbacks.onPortalTransition) {
                callbacks.onPortalTransition(st.targetSceneId, st.targetSpawnName || 'Player_Spawn');
              } else {
                this.runState = {
                  ...this.runState,
                  status: 'won',
                  endMessage: `${st.triggerLabelTh} (ไปยังฉาก ${st.targetSceneId})`,
                };
                this.physics.pause();
                this.emitTelemetry(true);
              }
            });
          }

          if (this.input.keyboard) {
            this.cursors = this.input.keyboard.createCursorKeys();
            this.keys = this.input.keyboard.addKeys('W,A,S,D,SPACE,SHIFT,J,F,X,E') as Record<
              'W' | 'A' | 'S' | 'D' | 'SPACE' | 'SHIFT' | 'J' | 'F' | 'X' | 'E',
              Phaser.Input.Keyboard.Key
            >;
          }

          this.emitTelemetry(true);
        } catch (err) {
          callbacks.onError(err instanceof Error ? err.message : 'Runtime create failed');
        }
      }

      private performPlayerAttack(nowMs: number): void {
        if (!this.playerSprite || this.runState.status !== 'running') return;
        const pCombat = this.playerEntity?.components.combat;
        const cooldown = pCombat?.attackCooldownMs ?? 360;
        if (nowMs - this.lastAttackAt < cooldown) return;
        this.lastAttackAt = nowMs;

        const range = pCombat?.attackRange ?? 92;
        const damage = Math.max(1, (pCombat?.attackDamage ?? 2) + selfCtrl.attackBonus);
        audio.playEventSfx(sceneSnapshot.audio, 'attack', assetPrefix);

        // Visual slash arc feedback
        const slashX = this.playerSprite.x + this.playerFacing * 34;
        const slashY = this.playerSprite.y;
        const slash = this.add.circle(slashX, slashY, Math.min(38, range * 0.45), 0x22d3ee, 0.45).setDepth(450);
        this.tweens.add({
          targets: slash,
          alpha: 0,
          scale: 1.45,
          duration: 160,
          onComplete: () => slash.destroy(),
        });

        for (const en of this.enemies) {
          if (!en.alive || !en.sprite.active) continue;
          const dist = Math.hypot(this.playerSprite.x - en.sprite.x, this.playerSprite.y - en.sprite.y);
          if (dist > range + en.sprite.displayWidth * 0.35) continue;

          en.hp = Math.max(0, en.hp - damage);
          en.sprite.setTint(0xffffff);
          this.time.delayedCall(90, () => {
            if (en.sprite.active) en.sprite.clearTint();
          });

          const barW = en.hpBg.width;
          en.hpFill.width = Math.max(0, barW * (en.hp / en.maxHp));
          if (en.isBoss) {
            this.runState = { ...this.runState, bossHp: en.hp };
          }

          if (en.hp <= 0) {
            en.alive = false;
            const dropX = en.sprite.x;
            const dropY = en.sprite.y;
            en.hpBg.destroy();
            en.hpFill.destroy();
            en.sprite.destroy();

            this.runState = {
              ...this.runState,
              defeatedEnemies: this.runState.defeatedEnemies + 1,
              bossHp: en.isBoss ? 0 : this.runState.bossHp,
            };

            const cb = en.entity.components.combat;
            const dropPoints = cb?.dropPoints ?? (en.isBoss ? 150 : 25);
            const dropGold = cb?.dropGold ?? (en.isBoss ? 100 : 15);
            const dropItemId = cb?.dropItemId;

            // Spawn collectible drop at enemy position
            const dropTex = this.textures.exists('tex_default_drop')
              ? 'tex_default_drop'
              : en.entity.components.spriteRenderer?.textureUrl
                ? `tex_${en.entity.components.spriteRenderer.textureUrl}`
                : 'tex_default_drop';
            const dropSprite = this.physics.add.sprite(dropX, dropY, dropTex);
            dropSprite.setDisplaySize(28, 28);
            dropSprite.setDepth(25);
            const dropEnt: SceneEntity = {
              ...en.entity,
              id: `${en.entity.id}_drop`,
              name: `${en.entity.name}_Drop`,
              kind: 'item',
              components: {
                collectible: { points: dropPoints, healAmount: en.isBoss ? 2 : 0, requiredForWin: false },
              },
              properties: {
                dropGold,
                ...(dropItemId ? { dropItemId } : {}),
              },
            };
            dropSprite.setData('entity', dropEnt);
            this.collectiblesGroup.add(dropSprite);

            audio.playEventSfx(sceneSnapshot.audio, en.isBoss ? 'boss_defeat' : 'enemy_defeat', assetPrefix);
            callbacks.onEnemyDefeat?.(en.entity, en.isBoss);

            if (cb?.winOnDefeat) {
              const winMsg = cb.winMessageTh || `ปราบ ${en.entity.name} สำเร็จ!`;
              this.runState = { ...this.runState, status: 'won', endMessage: winMsg };
              audio.playEventSfx(sceneSnapshot.audio, 'win', assetPrefix);
              callbacks.onWin?.(winMsg);
              this.physics.pause();
            }
            this.emitTelemetry(true);
          } else {
            this.emitTelemetry(true);
          }
        }
      }

      update(time: number, delta: number): void {
        if (selfCtrl.pendingHeal > 0 && this.runState.status === 'running') {
          this.runState = {
            ...this.runState,
            hp: Math.min(this.runState.maxHp, this.runState.hp + selfCtrl.pendingHeal),
          };
          selfCtrl.pendingHeal = 0;
          this.emitTelemetry(true);
        }

        if (this.runState.status === 'running') {
          for (const p of this.patrols) {
            if (!p.sprite.active) continue;
            p.sprite.setVelocityX(p.dir * p.speed);
            if (p.sprite.x >= p.originX + p.distance) p.dir = -1;
            if (p.sprite.x <= p.originX - p.distance) p.dir = 1;
            p.sprite.setFlipX(p.dir < 0);
          }

          // Keep enemy HP bars locked above sprites
          for (const en of this.enemies) {
            if (!en.alive || !en.sprite.active) continue;
            const yTop = en.sprite.y - en.sprite.displayHeight * 0.5 - 10;
            en.hpBg.setPosition(en.sprite.x, yTop);
            en.hpFill.setPosition(en.sprite.x - en.hpBg.width * 0.5, yTop);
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
            const attackPressed =
              this.keys?.J.isDown ||
              this.keys?.F.isDown ||
              this.keys?.X.isDown ||
              (pc.controlScheme === 'topdown_4way' && this.keys?.SPACE.isDown) ||
              virtualInput.attack;
            const interactPressed = this.keys?.E.isDown || virtualInput.interact;
            const speed = sprint ? pc.moveSpeed * pc.runMultiplier : pc.moveSpeed;

            const vx = (right ? 1 : 0) - (left ? 1 : 0);
            this.playerSprite.setVelocityX(vx * speed);
            if (vx !== 0) {
              this.playerFacing = vx > 0 ? 1 : -1;
              this.playerSprite.setFlipX(vx < 0);
            }

            if (pc.controlScheme === 'topdown_4way') {
              const vy = (down ? 1 : 0) - (up ? 1 : 0);
              this.playerSprite.setVelocityY(vy * speed);
            } else {
              const body = this.playerSprite.body as Phaser.Physics.Arcade.Body;
              const onFloor = body.blocked.down || body.touching.down;
              if (jump && onFloor) {
                audio.playEventSfx(sceneSnapshot.audio, 'jump', assetPrefix);
                this.playerSprite.setVelocityY(-pc.jumpForce);
              }
            }

            if (attackPressed) {
              this.performPlayerAttack(time);
            }

            // NPC proximity & interaction
            let closestNpc: NpcEntry | null = null;
            let closestDist = Infinity;
            for (const npc of this.npcs) {
              if (!npc.sprite.active) continue;
              const dist = Math.hypot(this.playerSprite.x - npc.sprite.x, this.playerSprite.y - npc.sprite.y);
              if (dist <= npc.interactRange && dist < closestDist) {
                closestDist = dist;
                closestNpc = npc;
              }
            }
            const nextNpcInfo = closestNpc ? closestNpc.info : null;
            if ((nextNpcInfo?.entityId ?? null) !== (this.runState.nearbyNpc?.entityId ?? null)) {
              this.runState = { ...this.runState, nearbyNpc: nextNpcInfo };
              this.emitTelemetry(true);
            }
            if (closestNpc && interactPressed && time - this.lastInteractAt > 350) {
              this.lastInteractAt = time;
              audio.playEventSfx(sceneSnapshot.audio, 'npc', assetPrefix);
              callbacks.onNpcInteract?.(closestNpc.info, closestNpc.entity);
            }
          }

          for (const ys of this.ySortedSprites) {
            if (ys.active) {
              const entData = ys.getData('entity') as SceneEntity | undefined;
              const ratio = Number(entData?.properties?.anchorYRatio ?? 1.0);
              const anchorY = ys.y + (ratio - 0.5) * ys.displayHeight;
              ys.setDepth(100 + Math.round(anchorY));
            }
          }

          // Expose live Smart 2D Y-sort & base-collider telemetry for verification
          if (this.playerSprite && this.ySortedSprites.length > 0) {
            const pBody = this.playerSprite.body as Phaser.Physics.Arcade.Body | null;
            const occluders = this.ySortedSprites
              .filter((s) => s.active && s !== this.playerSprite)
              .map((s) => {
                const entData = s.getData('entity') as SceneEntity | undefined;
                const b = s.body as Phaser.Physics.Arcade.Body | null;
                const ratio = Number(entData?.properties?.anchorYRatio ?? 0.9);
                return {
                  name: entData?.name ?? 'obj',
                  x: Math.round(s.x),
                  y: Math.round(s.y),
                  anchorY: Math.round(s.y + (ratio - 0.5) * s.displayHeight),
                  depth: s.depth,
                  colliderBounds: b
                    ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }
                    : null,
                };
              });
            (window as unknown as { __POP_SMART2D_DEBUG__?: unknown }).__POP_SMART2D_DEBUG__ = {
              playerPos: { x: Math.round(this.playerSprite.x), y: Math.round(this.playerSprite.y) },
              playerDepth: this.playerSprite.depth,
              playerCollider: pBody
                ? { x: Math.round(pBody.x), y: Math.round(pBody.y), w: Math.round(pBody.width), h: Math.round(pBody.height) }
                : null,
              occluders,
            };
          }

          // V1.5 2D Pet Follow
          if (this.playerSprite) {
            const pEnt = this.ySortedSprites.find((s) => s.active && (s.getData('entity') as SceneEntity | undefined)?.components.petFollow);
            if (pEnt) {
              const entData = pEnt.getData('entity') as SceneEntity;
              const dist = entData.components.petFollow?.followDistance ?? 64;
              const spd = entData.components.petFollow?.moveSpeed ?? 180;
              const dx = this.playerSprite.x - pEnt.x;
              const dy = this.playerSprite.y - pEnt.y;
              const d = Math.hypot(dx, dy);
              if (d > dist) {
                const step = Math.min(d - dist, (spd * delta) / 1000);
                pEnt.x += (dx / d) * step;
                pEnt.y += (dy / d) * step;
              }
            }
          }
        }

        // CP06 Step live 2D/2.5D VFX emitters
        const dtSec = Math.min(0.1, delta / 1000);
        for (const ve of this.vfxEmitters) {
          if (ve.surface.tick(dtSec) && ve.canvasTex) {
            ve.canvasTex.refresh();
          }
          if (sceneSnapshot.dimension === '2.5D') {
            ve.img.setDepth(ve.img.y + 4);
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
          audioState: audio.getDebugState(),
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
      pixelArt: Boolean(sceneSnapshot.visualQuality?.pixelPerfect),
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
    this.audio.stopBgm();
    if (this.game) {
      this.game.destroy(true);
      this.game = null;
    }
    delete (window as unknown as { __POP_RUNTIME__?: RuntimeTelemetry }).__POP_RUNTIME__;
  }
}
