import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { RuntimeAudioManager, type RuntimeAudioDebugState } from '../../shared/audio/runtimeAudioManager.js';
import type { SceneDefinition, SceneEntity } from '../../shared/schema/projectSchema.js';
import { buildTerrain3DMesh, getWaterRippleBumpTexture } from '../world-studio/terrain3dMesh.js';
import { LiveVfxSurface } from '../vfx-studio/runtimeVfxBridge.js';
import {
  NearbyNpc3DInfo,
  Runtime3DState,
  Virtual3DInput,
  apply3DCollectible,
  apply3DInteractHit,
  createInitial3DState,
  evaluate3DWin,
} from './runtime3dRules.js';

export interface Telemetry3DRuntime {
  fps: number;
  frameTimeMs: number;
  objects: number;
  triangles: number;
  drawCalls: number;
  rendererName: string;
  state: Runtime3DState;
  playerPos: { x: number; y: number; z: number } | null;
  audioState?: RuntimeAudioDebugState;
  activeVfxCount?: number;
}

export interface Three3DCallbacks {
  onTelemetry: (t: Telemetry3DRuntime) => void;
  onError: (msg: string) => void;
  onCollect?: (ent: SceneEntity) => void;
  onEnemyDefeat?: (ent: SceneEntity, isBoss: boolean) => void;
  onNpcInteract?: (npc: NearbyNpc3DInfo, ent: SceneEntity) => void;
  onPortalTransition?: (targetSceneId: string, targetSpawnName: string) => void;
  onWin?: (message: string) => void;
}

export interface Three3DMountOptions {
  spawnName?: string;
  carryState?: { score?: number; hp?: number; maxHp?: number; defeatedEnemies?: number };
  assetPrefix?: string;
  attackBonus?: number;
}

export class Three3DRuntimeController {
  private cleanupFn: (() => void) | null = null;
  private readonly audio = new RuntimeAudioManager();
  private attackBonus = 0;
  private mountGeneration = 0;
  private paused = false;
  private restartRequested = false;
  private requestedCameraMode: Runtime3DState['cameraMode'] | null = null;
  private readonly virtualInput: Virtual3DInput = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    jump: false,
    sprint: false,
    interact: false,
    attack: false,
  };

  setVirtualInput(key: keyof Virtual3DInput, pressed: boolean): void {
    this.virtualInput[key] = pressed;
  }

  setAttackBonus(bonus: number): void {
    this.attackBonus = Math.max(0, bonus);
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

  setPaused(next: boolean): void {
    this.paused = next;
  }

  cycleCameraMode(): void {
    const order: Array<Runtime3DState['cameraMode']> = ['third_person', 'first_person', 'top_down'];
    const cur = this.requestedCameraMode ?? 'third_person';
    this.requestedCameraMode = order[(order.indexOf(cur) + 1) % order.length];
  }

  setCameraMode(mode: Runtime3DState['cameraMode']): void {
    this.requestedCameraMode = mode;
  }

  restart(parent: HTMLElement, sourceScene: SceneDefinition, callbacks: Three3DCallbacks): void {
    this.destroy();
    void this.mount(parent, sourceScene, callbacks);
  }

  async mount(
    parent: HTMLElement,
    sourceScene: SceneDefinition,
    callbacks: Three3DCallbacks,
    options?: Three3DMountOptions
  ): Promise<void> {
    this.destroy();
    const myGen = ++this.mountGeneration;
    this.paused = false;
    this.restartRequested = false;

    const sceneSnapshot: SceneDefinition = structuredClone(sourceScene);
    const assetPrefix = options?.assetPrefix ?? '';
    if (typeof options?.attackBonus === 'number') {
      this.attackBonus = Math.max(0, options.attackBonus);
    }
    if (sceneSnapshot.audio?.bgmUrl) {
      this.audio.playBgm(
        sceneSnapshot.audio.bgmUrl,
        sceneSnapshot.audio.bgmVolume ?? 0.35,
        sceneSnapshot.audio.bgmLoop ?? true
      );
    }
    let disposed = false;

    try {
      await RAPIER.init();
      if (disposed || myGen !== this.mountGeneration) return;

      const width = parent.clientWidth || 800;
      const height = parent.clientHeight || 480;

      const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(width, height);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      const vq = sceneSnapshot.visualQuality;
      renderer.toneMapping =
        vq?.toneMapping === 'none'
          ? THREE.NoToneMapping
          : vq?.toneMapping === 'reinhard'
          ? THREE.ReinhardToneMapping
          : THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;
      renderer.shadowMap.enabled = (sceneSnapshot.environment3d?.shadowsEnabled ?? true) && (vq?.shadowsEnabled ?? true);
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      parent.innerHTML = '';
      parent.appendChild(renderer.domElement);

      let rendererName = 'WebGL';
      try {
        const gl = renderer.getContext();
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        if (dbg) rendererName = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || 'WebGL');
      } catch {
        // ignore
      }

      const threeScene = new THREE.Scene();
      const env = sceneSnapshot.environment3d;
      threeScene.background = new THREE.Color(env?.skyColor ?? '#1E293B');
      if (env?.fogEnabled) {
        threeScene.fog = new THREE.Fog(env.fogColor, env.fogNear, env.fogFar);
      }

      const camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 300);
      threeScene.add(new THREE.HemisphereLight(0xbfe4ff, 0x4f6d3f, 0.72));
      threeScene.add(new THREE.AmbientLight(env?.ambientColor ?? '#DDE8F5', env?.ambientIntensity ?? 0.42));
      const sun = new THREE.DirectionalLight(env?.sunColor ?? '#FFF0CF', env?.sunIntensity ?? 1.72);
      const sp = env?.sunPosition ?? { x: 26, y: 30, z: 16 };
      sun.position.set(sp.x, sp.y, sp.z);
      if (renderer.shadowMap.enabled) {
        sun.castShadow = true;
        sun.shadow.mapSize.set(2048, 2048);
        sun.shadow.bias = -0.0003;
        sun.shadow.normalBias = 0.018;
        const d = 30;
        sun.shadow.camera.left = -d;
        sun.shadow.camera.right = d;
        sun.shadow.camera.top = d;
        sun.shadow.camera.bottom = -d;
      }
      threeScene.add(sun);

      let waterMesh: THREE.Mesh | null = null;
      let waterBumpTex: THREE.CanvasTexture | null = null;
      if (env?.waterEnabled) {
        const waterSize = Math.max(40, (sceneSnapshot.terrain3d?.size ?? 48) - 0.8);
        waterBumpTex = getWaterRippleBumpTexture(THREE);
        waterMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(waterSize, waterSize, 16, 16),
          new THREE.MeshStandardMaterial({
            color: 0x178fa6,
            bumpMap: waterBumpTex,
            bumpScale: waterBumpTex ? 0.10 : 0,
            roughness: 0.08,
            metalness: 0.26,
            transparent: true,
            opacity: 0.85,
          })
        );
        waterMesh.rotation.x = -Math.PI / 2;
        waterMesh.position.y = env.waterLevel ?? -0.35;
        waterMesh.receiveShadow = true;
        threeScene.add(waterMesh);
      }

      let ambientParticles: THREE.Points | null = null;
      if (vq?.particlesEnabled !== false) {
        const pCount = 90;
        const pPos = new Float32Array(pCount * 3);
        for (let i = 0; i < pCount; i++) {
          pPos[i * 3] = (Math.random() - 0.5) * 56;
          pPos[i * 3 + 1] = 1.2 + Math.random() * 12;
          pPos[i * 3 + 2] = (Math.random() - 0.5) * 56;
        }
        const pGeo = new THREE.BufferGeometry();
        pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
        const pMat = new THREE.PointsMaterial({ color: 0xe0f2fe, size: 0.18, transparent: true, opacity: 0.65 });
        ambientParticles = new THREE.Points(pGeo, pMat);
        threeScene.add(ambientParticles);
      }

      const gY = sceneSnapshot.gravity ? -Math.abs(sceneSnapshot.gravity) : -9.81;
      const world = new RAPIER.World({ x: 0, y: gY, z: 0 });
      const loader = new GLTFLoader();
      const modelCache = new Map<string, THREE.Object3D>();

      // V0.4 Terrain3D Heightmap Mesh + Rapier Trimesh Collider
      let hasTerrain = sceneSnapshot.entities.some((e) => e.kind === 'terrain' || e.components.collider3d);
      if (sceneSnapshot.terrain3d && sceneSnapshot.terrain3d.heights.length > 0) {
        const terrainMesh = buildTerrain3DMesh(THREE, sceneSnapshot.terrain3d);
        threeScene.add(terrainMesh);
        const posArr = terrainMesh.geometry.attributes.position.array as Float32Array;
        const idxArr = terrainMesh.geometry.index?.array;
        if (idxArr) {
          const tBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
          world.createCollider(
            RAPIER.ColliderDesc.trimesh(posArr, new Uint32Array(idxArr)).setFriction(0.85),
            tBody
          );
          hasTerrain = true;
        }
      }

      // Safety fallback floor collider if no terrain exists
      if (!hasTerrain) {
        const fbBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0));
        world.createCollider(RAPIER.ColliderDesc.cuboid(40, 0.5, 40), fbBody);
      }

      let runState: Runtime3DState = createInitial3DState(sceneSnapshot);
      this.requestedCameraMode = runState.cameraMode;

      let playerBody: RAPIER.RigidBody | null = null;
      let playerMesh: THREE.Object3D | null = null;
      let playerEntity: SceneEntity | null = null;
      const dynamicBodies: Array<{ body: RAPIER.RigidBody; mesh: THREE.Object3D }> = [];
      const collectibles: Array<{ entity: SceneEntity; mesh: THREE.Object3D; active: boolean }> = [];
      const interactables: Array<{ entity: SceneEntity; mesh: THREE.Object3D; hits: number; active: boolean }> = [];
      const enemies3d: Array<{ entity: SceneEntity; mesh: THREE.Object3D; hp: number; maxHp: number; isBoss: boolean; active: boolean }> = [];
      const npcs3d: Array<{ entity: SceneEntity; mesh: THREE.Object3D; info: NearbyNpc3DInfo; interactRange: number }> = [];
      const winZones: Array<{ entity: SceneEntity; mesh: THREE.Object3D }> = [];
      const portals: Array<{ entity: SceneEntity; mesh: THREE.Object3D }> = [];
      const vehicles3d: Array<{ entity: SceneEntity; mesh: THREE.Object3D; speed: number; yaw: number }> = [];
      const pets3d: Array<{ entity: SceneEntity; mesh: THREE.Object3D; followDist: number; speed: number }> = [];
      const vfxEmitters: Array<{
        entity: SceneEntity;
        surface: LiveVfxSurface;
        sprite: THREE.Sprite;
        texture: THREE.CanvasTexture;
        attachToEntityId?: string;
        offsetY: number;
      }> = [];
      const entityObjectMap = new Map<string, THREE.Object3D>();
      const animMixers: Array<{
        mixer: THREE.AnimationMixer;
        actions: Record<string, THREE.AnimationAction>;
        current: string;
        isPlayer: boolean;
      }> = [];
      let activeVehicle: (typeof vehicles3d)[number] | null = null;
      let vehicleToggleCooldown = 0;

      const groupMap = new Map(sceneSnapshot.groups.map((g) => [g.id, g]));
      const visibleEntities = sceneSnapshot.entities.filter(
        (e) => e.visible && (!e.groupId || groupMap.get(e.groupId)?.visible !== false)
      );

      for (const ent of visibleEntities) {
        const holder = new THREE.Group();
        holder.position.set(ent.position.x, ent.position.y, ent.position.z);
        holder.rotation.set(
          (ent.rotation.x * Math.PI) / 180,
          (ent.rotation.y * Math.PI) / 180,
          (ent.rotation.z * Math.PI) / 180
        );
        holder.scale.set(ent.scale.x || 1, ent.scale.y || 1, ent.scale.z || 1);
        threeScene.add(holder);
        entityObjectMap.set(ent.id, holder);

        // CP06 Live VFX Emitter attachment (can stand alone OR attach to any entity)
        if (ent.components.vfxEmitter) {
          const vc = ent.components.vfxEmitter;
          const surface = new LiveVfxSurface({
            presetId: vc.presetId,
            customProjectJson: vc.customProjectJson,
            qualityTier: vc.qualityTier ?? 'medium',
            loop: vc.loop ?? true,
          });
          const atlas = surface.getAtlasInfo();
          const uv = surface.getCurrentUvOffset();
          const tex = new THREE.CanvasTexture(atlas.atlasCanvas);
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.repeat.set(uv.repeatX, uv.repeatY);
          tex.offset.set(uv.x, uv.y);
          const mat = new THREE.SpriteMaterial({
            map: tex,
            transparent: true,
            depthWrite: false,
            blending: THREE.NormalBlending,
          });
          const sprite = new THREE.Sprite(mat);
          const sc = vc.scale ?? 2.8;
          sprite.scale.set(sc, sc, 1);
          sprite.position.set(ent.position.x, ent.position.y + (vc.offsetY ?? 0), ent.position.z);
          sprite.renderOrder = 10;
          threeScene.add(sprite);
          vfxEmitters.push({
            entity: ent,
            surface,
            sprite,
            texture: tex,
            attachToEntityId: vc.attachToEntityId,
            offsetY: vc.offsetY ?? 0,
          });
          if (ent.kind === 'vfx_emitter') {
            continue;
          }
        }

        if (ent.kind === 'light_3d' || ent.components.light3d) {
          const lc = ent.components.light3d;
          const pt = new THREE.PointLight(lc?.color ?? '#FDE047', lc?.intensity ?? 3, lc?.distance ?? 20);
          holder.add(pt);
          continue;
        }

        const mr = ent.components.meshRenderer;
        if (mr?.modelUrl) {
          const cached = modelCache.get(mr.modelUrl);
          if (cached) {
            holder.add(cached.clone(true));
          } else {
            loader.load(
              mr.modelUrl,
              (gltf) => {
                if (disposed) return;
                gltf.scene.traverse((c) => {
                  const m = c as THREE.Mesh;
                  if (m.isMesh) {
                    m.castShadow = mr.castShadow ?? true;
                    m.receiveShadow = mr.receiveShadow ?? true;
                    const hasColorAttr = Boolean(m.geometry?.attributes?.color);
                    if (hasColorAttr && m.material) {
                      const mats = Array.isArray(m.material) ? m.material : [m.material];
                      for (const mat of mats) {
                        if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshBasicMaterial) {
                          mat.vertexColors = true;
                          if (!mat.map) mat.color.setHex(0xffffff);
                          mat.needsUpdate = true;
                        }
                      }
                    }
                  }
                });
                modelCache.set(mr.modelUrl!, gltf.scene);
                holder.add(gltf.scene);
                if (gltf.animations && gltf.animations.length > 0) {
                  const mixer = new THREE.AnimationMixer(gltf.scene);
                  const actions: Record<string, THREE.AnimationAction> = {};
                  for (const clip of gltf.animations) {
                    actions[clip.name.toLowerCase()] = mixer.clipAction(clip);
                  }
                  const idle = actions.idle ?? Object.values(actions)[0];
                  idle?.play();
                  animMixers.push({
                    mixer,
                    actions,
                    current: idle ? (actions.idle ? 'idle' : gltf.animations[0].name.toLowerCase()) : '',
                    isPlayer: ent.kind === 'player',
                  });
                }
              },
              undefined,
              () => {
                if (disposed) return;
                holder.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: ent.color })));
              }
            );
          }
        } else {
          const mc = ent.components.material3d;
          const prim = mr?.primitive ?? 'box';
          const geo =
            prim === 'sphere'
              ? new THREE.SphereGeometry(0.6, 16, 12)
              : prim === 'cylinder'
              ? new THREE.CylinderGeometry(0.5, 0.5, 1, 14)
              : new THREE.BoxGeometry(1, 1, 1);
          const mat = new THREE.MeshStandardMaterial({
            color: mc?.color ?? ent.color ?? '#94A3B8',
            metalness: mc?.metalness ?? 0.15,
            roughness: mc?.roughness ?? 0.7,
          });
          const m = new THREE.Mesh(geo, mat);
          m.castShadow = mr?.castShadow ?? true;
          m.receiveShadow = mr?.receiveShadow ?? true;
          holder.add(m);
        }

        const colCfg = ent.components.collider3d;
        const rbCfg = ent.components.rigidbody3d;

        if (ent.kind === 'player' || ent.components.characterController3d) {
          playerMesh = holder;
          playerEntity = ent;
          const desc = RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(ent.position.x, Math.max(1.0, ent.position.y), ent.position.z)
            .lockRotations();
          playerBody = world.createRigidBody(desc);
          world.createCollider(RAPIER.ColliderDesc.capsule(0.45, 0.38).setFriction(0.2), playerBody);
        } else if (colCfg && !colCfg.isTrigger && rbCfg) {
          const isWalkableDeck = ent.tag === 'walkable_deck' || Boolean(ent.properties?.walkableDeck);
          const halfYaw = (((ent.rotation?.y ?? 0) * Math.PI) / 180) * 0.5;
          const rotQuat = { x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) };
          const bodyY = isWalkableDeck ? ent.position.y + 0.18 : ent.position.y;
          const desc =
            rbCfg.bodyType === 'dynamic'
              ? RAPIER.RigidBodyDesc.dynamic()
                  .setTranslation(ent.position.x, bodyY, ent.position.z)
                  .setRotation(rotQuat)
              : RAPIER.RigidBodyDesc.fixed()
                  .setTranslation(ent.position.x, bodyY, ent.position.z)
                  .setRotation(rotQuat);
          const body = world.createRigidBody(desc);
          const scaleX = ent.scale.x ?? 1;
          const scaleY = ent.scale.y ?? 1;
          const scaleZ = ent.scale.z ?? 1;
          const sx = Math.max(0.2, ((colCfg.size?.x ?? 1) * (isWalkableDeck ? scaleX : 1)) * 0.5);
          const sy = Math.max(0.15, ((colCfg.size?.y ?? 1) * (isWalkableDeck ? scaleY : 1)) * 0.5);
          const sz = Math.max(0.2, ((colCfg.size?.z ?? 1) * (isWalkableDeck ? scaleZ : 1)) * 0.5);
          const cDesc =
            colCfg.shape === 'sphere'
              ? RAPIER.ColliderDesc.ball(colCfg.radius ?? 0.6)
              : RAPIER.ColliderDesc.cuboid(sx, sy, sz).setFriction(0.9);
          world.createCollider(cDesc, body);
          if (rbCfg.bodyType === 'dynamic') {
            dynamicBodies.push({ body, mesh: holder });
          }
        }

        if (ent.components.collectible) collectibles.push({ entity: ent, mesh: holder, active: true });
        if (ent.components.interactable3d) interactables.push({ entity: ent, mesh: holder, hits: 0, active: true });
        if (ent.kind === 'enemy' || ent.components.combat?.role === 'enemy' || ent.components.combat?.role === 'boss') {
          const isBoss = Boolean(ent.components.combat?.isBoss || ent.components.combat?.role === 'boss');
          const maxHp = Math.max(1, ent.components.health?.max ?? (isBoss ? 8 : 3));
          enemies3d.push({ entity: ent, mesh: holder, hp: maxHp, maxHp, isBoss, active: true });
        }
        if (ent.kind === 'npc' || ent.components.npcDialogue) {
          const nd = ent.components.npcDialogue;
          npcs3d.push({
            entity: ent,
            mesh: holder,
            info: {
              entityId: ent.id,
              speakerNameTh: nd?.speakerNameTh || ent.name,
              role: nd?.role || 'villager',
              linesTh: nd?.linesTh?.length ? nd.linesTh : ['สวัสดีนักผจญภัย!'],
              questId: nd?.questId ?? null,
              openShop: Boolean(nd?.openShop),
            },
            interactRange: nd?.interactRange ?? 4.0,
          });
        }
        if (ent.components.winCondition) winZones.push({ entity: ent, mesh: holder });
        if (ent.components.sceneTransition) portals.push({ entity: ent, mesh: holder });
        if (ent.components.vehicleController || ent.properties.drivable === true || ent.tag === 'Vehicle') {
          vehicles3d.push({ entity: ent, mesh: holder, speed: 0, yaw: (ent.rotation.y * Math.PI) / 180 });
        }
        if (ent.components.petFollow || ent.kind === 'pet') {
          pets3d.push({
            entity: ent,
            mesh: holder,
            followDist: ent.components.petFollow?.followDistance ?? 2.8,
            speed: ent.components.petFollow?.moveSpeed ?? 6.0,
          });
        }
      }

      const pressedKeys = new Set<string>();
      let yaw = 0;
      let interactCooldown = 0;
      let attackCooldown = 0;
      let portalTriggered = false;

      const onKeyDown = (e: KeyboardEvent) => {
        const code = e.code;
        pressedKeys.add(code);
        if (code === 'KeyV') {
          this.cycleCameraMode();
        }
      };
      const onKeyUp = (e: KeyboardEvent) => {
        pressedKeys.delete(e.code);
      };
      const onMouseMove = (e: MouseEvent) => {
        if (document.pointerLockElement === renderer.domElement) {
          yaw -= e.movementX * 0.0025;
        }
      };
      const onCanvasClick = () => {
        if (document.pointerLockElement !== renderer.domElement && renderer.domElement.requestPointerLock) {
          try {
            Promise.resolve(renderer.domElement.requestPointerLock()).catch(() => {});
          } catch {
            // optional pointer lock
          }
        }
      };

      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('mousemove', onMouseMove);
      renderer.domElement.addEventListener('click', onCanvasClick);

      const ro = new ResizeObserver((entries) => {
        const r = entries[0]?.contentRect;
        if (!r || r.width < 80 || r.height < 80) return;
        camera.aspect = r.width / r.height;
        camera.updateProjectionMatrix();
        renderer.setSize(Math.floor(r.width), Math.floor(r.height));
      });
      ro.observe(parent);

      let lastTime = performance.now();
      let accumulator = 0;
      let lastHudEmit = 0;
      const FIXED_STEP = 1 / 60;

      const emit = (dtMs: number) => {
        const pPos = playerBody ? playerBody.translation() : null;
        const telemetry: Telemetry3DRuntime = {
          fps: dtMs > 0 ? Math.min(144, Math.round(1000 / dtMs)) : 60,
          frameTimeMs: Number(dtMs.toFixed(1)),
          objects: visibleEntities.length,
          triangles: renderer.info.render.triangles,
          drawCalls: renderer.info.render.calls,
          rendererName,
          state: runState,
          playerPos: pPos ? { x: Number(pPos.x.toFixed(2)), y: Number(pPos.y.toFixed(2)), z: Number(pPos.z.toFixed(2)) } : null,
          audioState: this.audio.getDebugState(),
          activeVfxCount: vfxEmitters.length,
        };
        (window as unknown as { __POP_RUNTIME_3D__?: Telemetry3DRuntime }).__POP_RUNTIME_3D__ = telemetry;
        callbacks.onTelemetry(telemetry);
      };

      renderer.setAnimationLoop(() => {
        if (disposed) return;
        const now = performance.now();
        const dtSec = Math.min(0.1, (now - lastTime) / 1000);
        const dtMs = now - lastTime;
        lastTime = now;

        if (this.requestedCameraMode && this.requestedCameraMode !== runState.cameraMode) {
          runState = { ...runState, cameraMode: this.requestedCameraMode };
        }

        if (!this.paused && runState.status === 'running') {
          // Player movement
          if (playerBody && playerMesh && playerEntity?.components.characterController3d) {
            const cc = playerEntity.components.characterController3d;
            const fwd = pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp') || this.virtualInput.forward;
            const bwd = pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown') || this.virtualInput.backward;
            const lft = pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft') || this.virtualInput.left;
            const rgt = pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight') || this.virtualInput.right;
            const jmp = pressedKeys.has('Space') || this.virtualInput.jump;
            const spr = pressedKeys.has('ShiftLeft') || pressedKeys.has('ShiftRight') || this.virtualInput.sprint;
            const act = pressedKeys.has('KeyE') || this.virtualInput.interact;

            const speed = spr ? cc.moveSpeed * cc.runMultiplier : cc.moveSpeed;
            const moveZ = (bwd ? 1 : 0) - (fwd ? 1 : 0);
            const moveX = (rgt ? 1 : 0) - (lft ? 1 : 0);
            const curVel = playerBody.linvel();
            let vy = curVel.y;

            const nearFloor = Math.abs(vy) < 0.25;
            if (jmp && nearFloor) {
              vy = cc.jumpForce;
            }

            const cosY = Math.cos(yaw);
            const sinY = Math.sin(yaw);
            const vx = (moveX * cosY + moveZ * sinY) * speed;
            const vz = (moveZ * cosY - moveX * sinY) * speed;
            playerBody.setLinvel({ x: vx, y: vy, z: vz }, true);
          }

          // Fixed-step Rapier physics runs every frame even if scene has no player controller
          accumulator += dtSec;
          while (accumulator >= FIXED_STEP) {
            world.step();
            accumulator -= FIXED_STEP;
          }

          if (playerBody && playerMesh && playerEntity?.components.characterController3d) {
            const cc = playerEntity.components.characterController3d;
            const act = pressedKeys.has('KeyE') || this.virtualInput.interact;
            const updatedPos = playerBody.translation();
            const curLin = playerBody.linvel();
            // Fall-through safety recovery
            if (updatedPos.y < -10) {
              playerBody.setTranslation({ x: playerEntity.position.x, y: 2, z: playerEntity.position.z }, true);
              playerBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
            }

            playerMesh.position.set(updatedPos.x, updatedPos.y - 0.85, updatedPos.z);
            if (Math.abs(curLin.x) + Math.abs(curLin.z) > 0.1) {
              playerMesh.rotation.y = Math.atan2(curLin.x, curLin.z);
            }

            if (waterMesh) {
              waterMesh.position.y = (env?.waterLevel ?? -0.35) + Math.sin(now * 0.002) * 0.04;
              if (waterBumpTex) {
                waterBumpTex.offset.y = (waterBumpTex.offset.y + dtSec * 0.06) % 1;
              }
            }
            if (ambientParticles) {
              ambientParticles.rotation.y += dtSec * 0.03;
              ambientParticles.position.y = Math.sin(now * 0.0008) * 0.35;
            }

            vehicleToggleCooldown = Math.max(0, vehicleToggleCooldown - dtSec);
            if (act && vehicleToggleCooldown <= 0) {
              if (activeVehicle) {
                playerBody.setTranslation(
                  { x: activeVehicle.mesh.position.x + 2.4, y: activeVehicle.mesh.position.y + 1.0, z: activeVehicle.mesh.position.z },
                  true
                );
                activeVehicle = null;
                playerMesh.visible = true;
                vehicleToggleCooldown = 0.45;
              } else {
                const cand = vehicles3d.find(
                  (v) => Math.hypot(updatedPos.x - v.mesh.position.x, updatedPos.z - v.mesh.position.z) <= (v.entity.components.vehicleController?.enterRange ?? 4.8)
                );
                if (cand) {
                  activeVehicle = cand;
                  playerMesh.visible = false;
                  vehicleToggleCooldown = 0.45;
                }
              }
            }

            if (activeVehicle) {
              const vc = activeVehicle.entity.components.vehicleController;
              const maxSpd = vc?.maxSpeed ?? 16;
              const accel = vc?.acceleration ?? 12;
              const turnSpd = vc?.turnSpeed ?? 2.4;
              const fric = vc?.friction ?? 0.92;
              const fwd =
                (pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp') || this.virtualInput.forward ? 1 : 0) -
                (pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown') || this.virtualInput.backward ? 1 : 0);
              const steer =
                (pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft') || this.virtualInput.left ? 1 : 0) -
                (pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight') || this.virtualInput.right ? 1 : 0);
              if (fwd !== 0) {
                activeVehicle.speed = Math.max(-maxSpd * 0.5, Math.min(maxSpd, activeVehicle.speed + fwd * accel * dtSec));
              } else {
                activeVehicle.speed *= Math.pow(fric, dtSec * 60);
              }
              if (Math.abs(activeVehicle.speed) > 0.25 && steer !== 0) {
                activeVehicle.yaw += steer * turnSpd * dtSec * (activeVehicle.speed >= 0 ? 1 : -1);
              }
              activeVehicle.mesh.position.x += Math.sin(activeVehicle.yaw) * activeVehicle.speed * dtSec;
              activeVehicle.mesh.position.z += Math.cos(activeVehicle.yaw) * activeVehicle.speed * dtSec;
              activeVehicle.mesh.rotation.y = activeVehicle.yaw;
              playerBody.setTranslation(
                { x: activeVehicle.mesh.position.x, y: activeVehicle.mesh.position.y + 0.9, z: activeVehicle.mesh.position.z },
                true
              );
              yaw = activeVehicle.yaw + Math.PI;
            }

            for (const pet of pets3d) {
              const dx = updatedPos.x - pet.mesh.position.x;
              const dz = updatedPos.z - pet.mesh.position.z;
              const d = Math.hypot(dx, dz);
              if (d > pet.followDist) {
                const step = Math.min(d - pet.followDist, pet.speed * dtSec);
                pet.mesh.position.x += (dx / d) * step;
                pet.mesh.position.z += (dz / d) * step;
                pet.mesh.rotation.y = Math.atan2(dx, dz);
              }
            }

            // V2.1 Live GLB Skeletal Animation Blending
            const hSpeed = Math.hypot(curLin.x, curLin.z);
            const atkNow = pressedKeys.has('KeyJ') || pressedKeys.has('KeyF') || this.virtualInput.attack;
            const desiredAnim = atkNow && animMixers.some((m) => m.isPlayer && m.actions.attack)
              ? 'attack'
              : hSpeed > 7.2
              ? 'run'
              : hSpeed > 0.35
              ? 'walk'
              : 'idle';
            for (const am of animMixers) {
              if (am.isPlayer && desiredAnim !== am.current && am.actions[desiredAnim]) {
                am.actions[am.current]?.fadeOut(0.15);
                am.actions[desiredAnim].reset().fadeIn(0.15).play();
                am.current = desiredAnim;
              }
              am.mixer.update(dtSec);
            }

            // Camera Follow Modes
            if (runState.cameraMode === 'first_person') {
              camera.position.set(updatedPos.x, updatedPos.y + 0.65, updatedPos.z);
              camera.lookAt(updatedPos.x - Math.sin(yaw) * 8, updatedPos.y + 0.55, updatedPos.z - Math.cos(yaw) * 8);
            } else if (runState.cameraMode === 'top_down') {
              camera.position.set(updatedPos.x, updatedPos.y + 18, updatedPos.z + 8);
              camera.lookAt(updatedPos.x, updatedPos.y, updatedPos.z);
            } else {
              camera.position.lerp(
                new THREE.Vector3(updatedPos.x + Math.sin(yaw) * 8.5, updatedPos.y + 4.8, updatedPos.z + Math.cos(yaw) * 8.5),
                0.14
              );
              camera.lookAt(updatedPos.x, updatedPos.y + 0.8, updatedPos.z);
            }

            // Collectibles overlap
            for (const c of collectibles) {
              if (!c.active) continue;
              const dist = Math.hypot(
                updatedPos.x - c.mesh.position.x,
                updatedPos.z - c.mesh.position.z
              );
              if (dist < 1.65) {
                c.active = false;
                c.mesh.visible = false;
                runState = apply3DCollectible(runState, c.entity.components.collectible!);
                this.audio.playEventSfx(sceneSnapshot.audio, 'coin', assetPrefix);
                callbacks.onCollect?.(c.entity);
                emit(dtMs);
              }
            }

            // 3D Attack Combat
            attackCooldown = Math.max(0, attackCooldown - dtSec);
            const atkPressed = pressedKeys.has('KeyJ') || pressedKeys.has('KeyF') || this.virtualInput.attack;
            if (atkPressed && attackCooldown <= 0) {
              const pCombat = playerEntity.components.combat;
              attackCooldown = (pCombat?.attackCooldownMs ?? 380) / 1000;
              const range = pCombat?.attackRange ? Math.max(3.5, Math.min(12, pCombat.attackRange)) : 4.2;
              const dmg = Math.max(1, (pCombat?.attackDamage ?? 2) + this.attackBonus);
              this.audio.playEventSfx(sceneSnapshot.audio, 'attack', assetPrefix);
              for (const en of enemies3d) {
                if (!en.active) continue;
                const dist = Math.hypot(updatedPos.x - en.mesh.position.x, updatedPos.z - en.mesh.position.z);
                if (dist > range) continue;
                en.hp = Math.max(0, en.hp - dmg);
                if (en.isBoss) runState = { ...runState, bossHp: en.hp };
                if (en.hp <= 0) {
                  en.active = false;
                  en.mesh.visible = false;
                  runState = {
                    ...runState,
                    score: runState.score + (en.entity.components.combat?.dropPoints ?? (en.isBoss ? 150 : 25)),
                    defeatedEnemies: runState.defeatedEnemies + 1,
                    bossHp: en.isBoss ? 0 : runState.bossHp,
                  };
                  this.audio.playEventSfx(sceneSnapshot.audio, en.isBoss ? 'boss_defeat' : 'enemy_defeat', assetPrefix);
                  callbacks.onEnemyDefeat?.(en.entity, en.isBoss);
                  if (en.entity.components.combat?.winOnDefeat) {
                    const winMsg = en.entity.components.combat.winMessageTh || `ปราบ ${en.entity.name} สำเร็จ!`;
                    runState = { ...runState, status: 'won', endMessage: winMsg };
                    this.audio.playEventSfx(sceneSnapshot.audio, 'win', assetPrefix);
                    callbacks.onWin?.(winMsg);
                  }
                }
                emit(dtMs);
              }
            }

            // NPC Proximity & Dialogue (3D)
            let closestNpc: (typeof npcs3d)[number] | null = null;
            let closestNpcDist = Infinity;
            for (const npc of npcs3d) {
              const d = Math.hypot(updatedPos.x - npc.mesh.position.x, updatedPos.z - npc.mesh.position.z);
              if (d <= npc.interactRange && d < closestNpcDist) {
                closestNpcDist = d;
                closestNpc = npc;
              }
            }
            if ((closestNpc?.info.entityId ?? null) !== (runState.nearbyNpc?.entityId ?? null)) {
              runState = { ...runState, nearbyNpc: closestNpc ? closestNpc.info : null };
              emit(dtMs);
            }
            if (closestNpc && act && interactCooldown <= 0) {
              interactCooldown = 0.35;
              this.audio.playEventSfx(sceneSnapshot.audio, 'npc', assetPrefix);
              callbacks.onNpcInteract?.(closestNpc.info, closestNpc.entity);
            }

            // Interactables / Mining
            interactCooldown = Math.max(0, interactCooldown - dtSec);
            let nearestHint = '';
            for (const item of interactables) {
              if (!item.active) continue;
              const dist = Math.hypot(updatedPos.x - item.mesh.position.x, updatedPos.z - item.mesh.position.z);
              if (dist <= cc.interactRange) {
                nearestHint = item.entity.components.interactable3d!.labelTh;
                if (act && interactCooldown <= 0) {
                  interactCooldown = 0.28;
                  item.hits += 1;
                  const res = apply3DInteractHit(runState, item.hits, item.entity.components.interactable3d!);
                  runState = res.nextState;
                  if (res.completed) {
                    item.active = false;
                    item.mesh.visible = false;
                  }
                  emit(dtMs);
                  break;
                }
              }
            }
            if (nearestHint !== runState.promptText && interactCooldown <= 0) {
              runState = { ...runState, promptText: nearestHint };
            }

            // Win Zones
            for (const wz of winZones) {
              const dist = Math.hypot(updatedPos.x - wz.mesh.position.x, updatedPos.z - wz.mesh.position.z);
              if (dist < 2.2) {
                const check = evaluate3DWin(runState, wz.entity.components.winCondition!);
                if (check.won) {
                  runState = { ...runState, status: 'won', endMessage: check.message };
                  emit(dtMs);
                }
              }
            }

            // Scene Transition Portals
            for (const portal of portals) {
              if (portalTriggered) break;
              const dist = Math.hypot(updatedPos.x - portal.mesh.position.x, updatedPos.z - portal.mesh.position.z);
              if (dist < 2.4 && portal.entity.components.sceneTransition) {
                portalTriggered = true;
                const st = portal.entity.components.sceneTransition;
                this.audio.playEventSfx(sceneSnapshot.audio, 'portal', assetPrefix);
                if (callbacks.onPortalTransition) {
                  callbacks.onPortalTransition(st.targetSceneId, st.targetSpawnName || 'Player_Spawn');
                } else {
                  runState = {
                    ...runState,
                    status: 'won',
                    endMessage: `${st.triggerLabelTh} (ไปยังฉาก ${st.targetSceneId})`,
                  };
                  emit(dtMs);
                }
              }
            }
          }

          for (const d of dynamicBodies) {
            const p = d.body.translation();
            const r = d.body.rotation();
            d.mesh.position.set(p.x, p.y, p.z);
            d.mesh.quaternion.set(r.x, r.y, r.z, r.w);
          }

          // Animate spinning crystals
          for (const c of collectibles) {
            if (c.active) c.mesh.rotation.y += dtSec * 1.6;
          }

          // CP06 Step live VFX emitters (CanvasTexture billboard sprites — zero extra WebGL contexts)
          for (const ve of vfxEmitters) {
            if (ve.attachToEntityId) {
              const targetObj = entityObjectMap.get(ve.attachToEntityId);
              if (targetObj) {
                ve.sprite.position.set(
                  targetObj.position.x,
                  targetObj.position.y + ve.offsetY,
                  targetObj.position.z
                );
              }
            }
            if (ve.surface.stepFrameIndex(dtSec)) {
              const uv = ve.surface.getCurrentUvOffset();
              ve.texture.offset.set(uv.x, uv.y);
            }
          }
        }

        renderer.render(threeScene, camera);

        if (now - lastHudEmit >= 120) {
          emit(dtMs);
          lastHudEmit = now;
        }
      });

      this.cleanupFn = () => {
        disposed = true;
        ro.disconnect();
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('mousemove', onMouseMove);
        renderer.domElement.removeEventListener('click', onCanvasClick);
        if (document.pointerLockElement === renderer.domElement) {
          document.exitPointerLock?.();
        }
        renderer.setAnimationLoop(null);
        threeScene.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (m.geometry) m.geometry.dispose();
          if (m.material) {
            const arr = Array.isArray(m.material) ? m.material : [m.material];
            arr.forEach((mt) => {
              const std = mt as THREE.MeshStandardMaterial;
              std.map?.dispose();
              std.normalMap?.dispose();
              std.roughnessMap?.dispose();
              std.metalnessMap?.dispose();
              std.emissiveMap?.dispose();
              mt.dispose();
            });
          }
        });
        for (const ve of vfxEmitters) {
          ve.surface.dispose();
          ve.texture.dispose();
          ve.sprite.material.dispose();
        }
        vfxEmitters.length = 0;
        modelCache.clear();
        renderer.dispose();
        world.free();
        delete (window as unknown as { __POP_RUNTIME_3D__?: Telemetry3DRuntime }).__POP_RUNTIME_3D__;
      };
    } catch (err) {
      callbacks.onError(err instanceof Error ? err.message : '3D Runtime failed');
    }
  }

  destroy(): void {
    this.mountGeneration += 1;
    this.audio.stopBgm();
    if (this.cleanupFn) {
      this.cleanupFn();
      this.cleanupFn = null;
    }
  }
}
