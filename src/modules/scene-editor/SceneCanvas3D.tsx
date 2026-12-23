import React, { useEffect, useRef, useState } from 'react';
import { buildTerrain3DMesh, getWaterRippleBumpTexture } from '../world-studio/terrain3dMesh.js';
import { LiveVfxSurface } from '../vfx-studio/runtimeVfxBridge.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AssetReference, SceneDefinition, SceneEntity } from '../../shared/schema/projectSchema.js';
import type { QualityPreset } from '../../shared/types/api.js';

export type Editor3DTool = 'translate' | 'rotate' | 'scale' | 'orbit';
export type CameraProjection = 'perspective' | 'orthographic';

interface SceneCanvas3DProps {
  scene: SceneDefinition;
  selectedEntityId: string | null;
  tool: Editor3DTool;
  qualityPreset: QualityPreset;
  onSelectEntity: (id: string | null) => void;
  onBeginDragMutation: () => void;
  onMutateEntity: (id: string, patch: Partial<SceneEntity>) => void;
  onDropAsset: (asset: AssetReference, wx: number, wy: number, wz: number) => void;
}

interface Telemetry3D {
  fps: number;
  frameTimeMs: number;
  objects: number;
  triangles: number;
  drawCalls: number;
  rendererName: string;
  errors: number;
}

export function SceneCanvas3D({
  scene,
  selectedEntityId,
  tool,
  qualityPreset,
  onSelectEntity,
  onBeginDragMutation,
  onMutateEntity,
  onDropAsset,
}: SceneCanvas3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [projection, setProjection] = useState<CameraProjection>('perspective');
  const [telemetry, setTelemetry] = useState<Telemetry3D>({
    fps: 60,
    frameTimeMs: 16.7,
    objects: scene.entities.length,
    triangles: 0,
    drawCalls: 0,
    rendererName: 'WebGL',
    errors: 0,
  });

  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  const selectedRef = useRef(selectedEntityId);
  selectedRef.current = selectedEntityId;
  const toolRef = useRef(tool);
  toolRef.current = tool;

  const callbacksRef = useRef({ onSelectEntity, onBeginDragMutation, onMutateEntity, onDropAsset });
  callbacksRef.current = { onSelectEntity, onBeginDragMutation, onMutateEntity, onDropAsset };

  const engineHandlesRef = useRef<{
    threeScene: THREE.Scene;
    perspCam: THREE.PerspectiveCamera;
    orthoCam: THREE.OrthographicCamera;
    activeCam: THREE.Camera;
    orbit: OrbitControls;
    transform: TransformControls;
    entityObjects: Map<string, THREE.Object3D>;
    modelCache: Map<string, THREE.Object3D>;
    gridHelper: THREE.GridHelper;
    syncEntities: () => void;
  } | null>(null);

  // Initialize Three.js Scene once per mount/projection/qualityPreset
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const width = el.clientWidth || 780;
    const height = el.clientHeight || 480;
    const dprCap = qualityPreset === 'low' ? 1 : qualityPreset === 'high' ? 2 : 1.5;

    const renderer = new THREE.WebGLRenderer({ antialias: qualityPreset !== 'low', powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = qualityPreset !== 'low' && (sceneRef.current.environment3d?.shadowsEnabled ?? true);
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    // Detect GPU renderer string honestly
    let rendererName = 'WebGL';
    try {
      const gl = renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        rendererName = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || 'WebGL');
      }
    } catch {
      // ignore
    }

    const threeScene = new THREE.Scene();
    const env = sceneRef.current.environment3d;
    threeScene.background = new THREE.Color(env?.skyColor ?? '#1E293B');
    if (env?.fogEnabled) {
      threeScene.fog = new THREE.Fog(env.fogColor, env.fogNear, env.fogFar);
    }

    const perspCam = new THREE.PerspectiveCamera(55, width / height, 0.1, 400);
    perspCam.position.set(14, 11, 18);

    const aspect = width / height;
    const frustum = 18;
    const orthoCam = new THREE.OrthographicCamera(
      (-frustum * aspect) / 2,
      (frustum * aspect) / 2,
      frustum / 2,
      -frustum / 2,
      0.1,
      400
    );
    orthoCam.position.copy(perspCam.position);

    const activeCam: THREE.Camera = projection === 'perspective' ? perspCam : orthoCam;

    const orbit = new OrbitControls(activeCam, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.target.set(0, 1, 0);

    const transform = new TransformControls(activeCam, renderer.domElement);
    threeScene.add(transform.getHelper());

    transform.addEventListener('dragging-changed', (event) => {
      orbit.enabled = !event.value;
      if (event.value) {
        callbacksRef.current.onBeginDragMutation();
      }
    });

    transform.addEventListener('objectChange', () => {
      const obj = transform.object;
      if (!obj) return;
      const entId = obj.userData.entityId as string | undefined;
      if (!entId) return;
      const sc = sceneRef.current;
      let px = obj.position.x;
      let py = obj.position.y;
      let pz = obj.position.z;
      if (sc.snapToGrid && sc.gridSize > 0 && toolRef.current === 'translate') {
        const snap = sc.gridSize >= 8 ? 1 : Math.max(0.25, sc.gridSize);
        px = Math.round(px / snap) * snap;
        py = Math.round(py / snap) * snap;
        pz = Math.round(pz / snap) * snap;
        obj.position.set(px, py, pz);
      }
      callbacksRef.current.onMutateEntity(entId, {
        position: { x: Number(px.toFixed(2)), y: Number(py.toFixed(2)), z: Number(pz.toFixed(2)) },
        rotation: {
          x: Math.round((obj.rotation.x * 180) / Math.PI),
          y: Math.round((obj.rotation.y * 180) / Math.PI),
          z: Math.round((obj.rotation.z * 180) / Math.PI),
        },
        scale: {
          x: Number(obj.scale.x.toFixed(2)),
          y: Number(obj.scale.y.toFixed(2)),
          z: Number(obj.scale.z.toFixed(2)),
        },
      });
    });

    // Grid & Environment Lights
    const gridHelper = new THREE.GridHelper(64, 64, 0x3b82f6, 0x2a335a);
    gridHelper.visible = sceneRef.current.showGrid;
    threeScene.add(gridHelper);

    threeScene.add(new THREE.HemisphereLight(0xbfe4ff, 0x4f6d3f, 0.72));
    const amb = new THREE.AmbientLight(env?.ambientColor ?? '#DDE8F5', env?.ambientIntensity ?? 0.42);
    threeScene.add(amb);
    const sun = new THREE.DirectionalLight(env?.sunColor ?? '#FFF0CF', env?.sunIntensity ?? 1.72);
    const sp = env?.sunPosition ?? { x: 26, y: 30, z: 16 };
    sun.position.set(sp.x, sp.y, sp.z);
    if (renderer.shadowMap.enabled) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(qualityPreset === 'low' ? 1024 : 2048, qualityPreset === 'low' ? 1024 : 2048);
      sun.shadow.bias = -0.0003;
      sun.shadow.normalBias = 0.018;
      sun.shadow.camera.near = 1;
      sun.shadow.camera.far = 120;
      const d = 30;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
    }
    threeScene.add(sun);

    let waterMesh: THREE.Mesh | null = null;
    if (env?.waterEnabled) {
      const waterSize = Math.max(40, (sceneRef.current.terrain3d?.size ?? 48) - 0.8);
      const waterBump = getWaterRippleBumpTexture(THREE);
      waterMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(waterSize, waterSize, 16, 16),
        new THREE.MeshStandardMaterial({
          color: 0x178fa6,
          bumpMap: waterBump,
          bumpScale: waterBump ? 0.10 : 0,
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

    const entityObjects = new Map<string, THREE.Object3D>();
    const modelCache = new Map<string, THREE.Object3D>();
    const loader = new GLTFLoader();
    let terrainMesh: THREE.Mesh | null = null;
    let lastTerrainSig = '';
    let disposed = false;

    const createPrimitive = (ent: SceneEntity): THREE.Object3D => {
      const prim = ent.components.meshRenderer?.primitive ?? 'box';
      const matCfg = ent.components.material3d;
      const mat = new THREE.MeshStandardMaterial({
        color: matCfg?.color ?? ent.color ?? '#94A3B8',
        metalness: matCfg?.metalness ?? 0.15,
        roughness: matCfg?.roughness ?? 0.7,
        emissive: matCfg?.emissive ?? '#000000',
        emissiveIntensity: matCfg?.emissiveIntensity ?? 0,
        transparent: (matCfg?.opacity ?? 1) < 1,
        opacity: matCfg?.opacity ?? 1,
      });

      if (ent.kind === 'vfx_emitter' || ent.components.vfxEmitter) {
        const vc = ent.components.vfxEmitter;
        const grp = new THREE.Group();
        const surface = new LiveVfxSurface({
          presetId: vc?.presetId ?? 'preset_fire',
          customProjectJson: vc?.customProjectJson,
          qualityTier: vc?.qualityTier ?? 'medium',
          loop: vc?.loop ?? true,
        });
        const atlas = surface.getAtlasInfo();
        const uv = surface.getCurrentUvOffset();
        const tex = new THREE.CanvasTexture(atlas.atlasCanvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.repeat.set(uv.repeatX, uv.repeatY);
        tex.offset.set(uv.x, uv.y);
        const matVfx = new THREE.SpriteMaterial({
          map: tex,
          transparent: true,
          depthWrite: false,
          blending: THREE.NormalBlending,
        });
        const sprite = new THREE.Sprite(matVfx);
        const sc = vc?.scale ?? 2.8;
        sprite.scale.set(sc, sc, 1);
        sprite.position.y = vc?.offsetY ?? 0;
        sprite.renderOrder = 10;
        grp.add(sprite);
        grp.userData.vfxSurface = surface;
        grp.userData.vfxTexture = tex;
        return grp;
      }

      if (ent.kind === 'light_3d' || ent.components.light3d) {
        const lCfg = ent.components.light3d;
        const grp = new THREE.Group();
        const bulb = new THREE.Mesh(
          new THREE.SphereGeometry(0.28, 10, 10),
          new THREE.MeshBasicMaterial({ color: lCfg?.color ?? '#FDE047' })
        );
        grp.add(bulb);
        const pt = new THREE.PointLight(lCfg?.color ?? '#FDE047', lCfg?.intensity ?? 3, lCfg?.distance ?? 20);
        grp.add(pt);
        return grp;
      }

      let geo: THREE.BufferGeometry;
      if (prim === 'sphere') geo = new THREE.SphereGeometry(0.6, 16, 12);
      else if (prim === 'cylinder') geo = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
      else if (prim === 'cone') geo = new THREE.ConeGeometry(0.6, 1.2, 12);
      else geo = new THREE.BoxGeometry(1, 1, 1);

      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = ent.components.meshRenderer?.castShadow ?? true;
      mesh.receiveShadow = ent.components.meshRenderer?.receiveShadow ?? true;
      return mesh;
    };

    const syncEntities = () => {
      if (disposed) return;
      const sc = sceneRef.current;
      gridHelper.visible = sc.showGrid;

      // Sync V0.4 Terrain3D Heightmap Mesh
      const t3d = sc.terrain3d;
      const nextTerrainSig = t3d
        ? `${t3d.size}:${t3d.segments}:${t3d.baseColor}:${t3d.peakColor}:${t3d.albedoTextureUrl ?? ''}:${t3d.heights.join(',')}`
        : '';
      if (nextTerrainSig !== lastTerrainSig) {
        if (terrainMesh) {
          threeScene.remove(terrainMesh);
          terrainMesh.geometry.dispose();
          (terrainMesh.material as THREE.Material).dispose();
          terrainMesh = null;
        }
        if (t3d && t3d.heights.length > 0) {
          terrainMesh = buildTerrain3DMesh(THREE, t3d);
          threeScene.add(terrainMesh);
        }
        lastTerrainSig = nextTerrainSig;
      }

      const groupMap = new Map(sc.groups.map((g) => [g.id, g]));
      const activeIds = new Set(sc.entities.map((e) => e.id));

      // Remove deleted entities and dispose GPU resources only for non-cached primitive meshes
      for (const [id, obj] of entityObjects.entries()) {
        if (!activeIds.has(id)) {
          if (transform.object === obj) transform.detach();
          obj.parent?.remove(obj);
          if (!obj.userData.usesModelCache) {
            obj.traverse((child) => {
              const m = child as THREE.Mesh;
              if (m.geometry) m.geometry.dispose();
              if (m.material) {
                const arr = Array.isArray(m.material) ? m.material : [m.material];
                arr.forEach((mt) => mt.dispose());
              }
            });
          }
          entityObjects.delete(id);
        }
      }

      // Create or update entities
      for (const ent of sc.entities) {
        let obj = entityObjects.get(ent.id);
        const modelUrl = ent.components.meshRenderer?.modelUrl;

        if (!obj) {
          obj = new THREE.Group();
          obj.userData.entityId = ent.id;
          entityObjects.set(ent.id, obj);
          threeScene.add(obj);

          if (modelUrl) {
            obj.userData.usesModelCache = true;
            const cached = modelCache.get(modelUrl);
            if (cached) {
              obj.add(cached.clone(true));
            } else {
              const targetHolder = obj;
              loader.load(
                modelUrl,
                (gltf) => {
                  if (disposed) return;
                  gltf.scene.traverse((child) => {
                    const m = child as THREE.Mesh;
                    if (m.isMesh) {
                      m.castShadow = true;
                      m.receiveShadow = true;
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
                  modelCache.set(modelUrl, gltf.scene);
                  targetHolder.clear();
                  targetHolder.add(gltf.scene.clone(true));
                },
                undefined,
                () => {
                  if (!disposed) {
                    targetHolder.add(createPrimitive(ent));
                  }
                }
              );
            }
          } else {
            obj.add(createPrimitive(ent));
          }
        }

        const grpHidden = ent.groupId ? groupMap.get(ent.groupId)?.visible === false : false;
        obj.visible = ent.visible && !grpHidden;

        // Live sync material3d & light3d edits from Inspector
        if (ent.components.material3d && !ent.components.meshRenderer?.modelUrl) {
          const mc = ent.components.material3d;
          obj.traverse((child) => {
            const m = child as THREE.Mesh;
            if (m.isMesh && m.material instanceof THREE.MeshStandardMaterial) {
              m.material.color.set(mc.color);
              m.material.roughness = mc.roughness;
              m.material.metalness = mc.metalness;
              m.material.opacity = mc.opacity;
              m.material.transparent = mc.opacity < 1;
            }
          });
        }
        if (ent.components.light3d) {
          const lc = ent.components.light3d;
          obj.traverse((child) => {
            if (child instanceof THREE.PointLight) {
              child.color.set(lc.color);
              child.intensity = lc.intensity;
              child.distance = lc.distance;
            }
          });
        }

        // Apply parent-child hierarchy safely
        const desiredParent = ent.parentId && entityObjects.get(ent.parentId) ? entityObjects.get(ent.parentId)! : threeScene;
        if (obj.parent !== desiredParent) {
          desiredParent.add(obj);
        }

        if (transform.object !== obj || !transform.dragging) {
          obj.position.set(ent.position.x, ent.position.y, ent.position.z);
          obj.rotation.set(
            (ent.rotation.x * Math.PI) / 180,
            (ent.rotation.y * Math.PI) / 180,
            (ent.rotation.z * Math.PI) / 180
          );
          obj.scale.set(ent.scale.x || 1, ent.scale.y || 1, ent.scale.z || 1);
        }
      }

      // Attach TransformControls to selected entity if unlocked & visible
      const selEnt = sc.entities.find((e) => e.id === selectedRef.current);
      const selObj = selectedRef.current ? entityObjects.get(selectedRef.current) : undefined;
      if (selEnt && selObj && !selEnt.locked && selObj.visible && toolRef.current !== 'orbit') {
        if (transform.object !== selObj) transform.attach(selObj);
        transform.setMode(
          toolRef.current === 'rotate' ? 'rotate' : toolRef.current === 'scale' ? 'scale' : 'translate'
        );
      } else {
        transform.detach();
      }
    };

    engineHandlesRef.current = {
      threeScene,
      perspCam,
      orthoCam,
      activeCam,
      orbit,
      transform,
      entityObjects,
      modelCache,
      gridHelper,
      syncEntities,
    };

    syncEntities();

    // Lightweight debug camera handle for automated 360° visual verification (read-only/camera only)
    const debugHandle = {
      setCamera: (
        pos: [number, number, number],
        target: [number, number, number] = [0, 1, 0]
      ) => {
        perspCam.position.set(pos[0], pos[1], pos[2]);
        orthoCam.position.set(pos[0], pos[1], pos[2]);
        orbit.target.set(target[0], target[1], target[2]);
        orbit.update();
        renderer.render(threeScene, activeCam);
      },
      getCamera: () => ({
        position: [perspCam.position.x, perspCam.position.y, perspCam.position.z],
        target: [orbit.target.x, orbit.target.y, orbit.target.z],
      }),
      getRendererInfo: () => ({
        renderer: rendererName,
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        entityCount: entityObjects.size,
      }),
    };
    (window as unknown as Record<string, unknown>).__POP_SCENE3D_DEBUG__ = debugHandle;

    // Raycast selection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      downPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 5) return;
      if (transform.dragging) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, activeCam);
      const targets = Array.from(entityObjects.values()).filter((o) => o.visible);
      const hits = raycaster.intersectObjects(targets, true);
      if (hits.length === 0) {
        callbacksRef.current.onSelectEntity(null);
        return;
      }
      let cur: THREE.Object3D | null = hits[0].object;
      while (cur && !cur.userData.entityId) cur = cur.parent;
      if (cur?.userData.entityId) {
        callbacksRef.current.onSelectEntity(String(cur.userData.entityId));
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // ResizeObserver
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (!r || r.width < 80 || r.height < 80) return;
      const w = Math.floor(r.width);
      const h = Math.floor(r.height);
      perspCam.aspect = w / h;
      perspCam.updateProjectionMatrix();
      const asp = w / h;
      orthoCam.left = (-frustum * asp) / 2;
      orthoCam.right = (frustum * asp) / 2;
      orthoCam.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(el);

    let lastTime = performance.now();
    let lastHudEmit = 0;
    let frameCounter = 0;

    renderer.setAnimationLoop(() => {
      const now = performance.now();
      const dt = now - lastTime;
      lastTime = now;
      frameCounter += 1;

      // CP06 Step live VFX emitter previews in 3D Editor viewport
      const dtSec = Math.min(0.1, dt / 1000);
      entityObjects.forEach((obj) => {
        const surf = obj.userData?.vfxSurface as LiveVfxSurface | undefined;
        const tex = obj.userData?.vfxTexture as THREE.CanvasTexture | undefined;
        if (surf && tex && surf.stepFrameIndex(dtSec)) {
          const uv = surf.getCurrentUvOffset();
          tex.offset.set(uv.x, uv.y);
        }
      });

      orbit.update();
      renderer.render(threeScene, activeCam);

      if (now - lastHudEmit >= 250) {
        const fps = dt > 0 ? Math.min(144, Math.round(1000 / dt)) : 60;
        const info = renderer.info;
        setTelemetry({
          fps: frameCounter > 1 ? fps : 60,
          frameTimeMs: Number(dt.toFixed(1)),
          objects: sceneRef.current.entities.length,
          triangles: info.render.triangles,
          drawCalls: info.render.calls,
          rendererName,
          errors: 0,
        });
        lastHudEmit = now;
      }
    });

    return () => {
      disposed = true;
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.setAnimationLoop(null);
      transform.detach();
      transform.dispose();
      orbit.dispose();
      threeScene.traverse((obj) => {
        const surf = obj.userData?.vfxSurface as LiveVfxSurface | undefined;
        const tex = obj.userData?.vfxTexture as THREE.CanvasTexture | undefined;
        if (surf) surf.dispose();
        if (tex) tex.dispose();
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
      modelCache.clear();
      renderer.dispose();
      engineHandlesRef.current = null;
    };
  }, [projection, qualityPreset]);

  // Sync scene entities & selection changes without recreating WebGL context
  useEffect(() => {
    engineHandlesRef.current?.syncEntities();
  }, [scene, selectedEntityId, tool]);

  const setCameraPreset = (preset: 'front' | 'back' | 'left' | 'right' | 'top' | 'focus') => {
    const h = engineHandlesRef.current;
    if (!h) return;
    if (preset === 'focus' && selectedEntityId) {
      const target = h.entityObjects.get(selectedEntityId);
      if (target) {
        const pos = new THREE.Vector3();
        target.getWorldPosition(pos);
        h.orbit.target.copy(pos);
        h.activeCam.position.set(pos.x + 6, pos.y + 4, pos.z + 6);
        h.orbit.update();
        return;
      }
    }
    const dist = 16;
    const map: Record<string, [number, number, number]> = {
      front: [0, 4, dist],
      back: [0, 4, -dist],
      left: [-dist, 4, 0],
      right: [dist, 4, 0],
      top: [0, 22, 0.1],
      focus: [14, 11, 18],
    };
    const p = map[preset];
    h.activeCam.position.set(p[0], p[1], p[2]);
    h.orbit.target.set(0, 1, 0);
    h.orbit.update();
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const raw = e.dataTransfer.getData('application/x-pop-asset');
    if (!raw || !engineHandlesRef.current || !containerRef.current) return;
    try {
      const asset = JSON.parse(raw) as AssetReference;
      const rect = containerRef.current.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(nx, ny), engineHandlesRef.current.activeCam);
      const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const hit = new THREE.Vector3();
      if (ray.ray.intersectPlane(groundPlane, hit)) {
        callbacksRef.current.onDropAsset(asset, Math.round(hit.x), 0, Math.round(hit.z));
      } else {
        callbacksRef.current.onDropAsset(asset, 0, 0, 0);
      }
    } catch {
      // ignore
    }
  };

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative', background: '#090C18' }}>
      {/* Camera & Measured Telemetry Overlay Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '5px 10px',
          background: 'var(--bg-elevated)',
          borderBottom: '1px solid var(--border-subtle)',
          gap: '6px',
          flexWrap: 'wrap',
          fontSize: '11px',
        }}
      >
        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm" onClick={() => setCameraPreset('front')}>Front</button>
          <button type="button" className="btn btn-sm" onClick={() => setCameraPreset('back')}>Back</button>
          <button type="button" className="btn btn-sm" onClick={() => setCameraPreset('left')}>Left</button>
          <button type="button" className="btn btn-sm" onClick={() => setCameraPreset('right')}>Right</button>
          <button type="button" className="btn btn-sm" onClick={() => setCameraPreset('top')}>Top</button>
          <button type="button" className="btn btn-sm" onClick={() => setCameraPreset('focus')}>Focus (F)</button>
          <button
            type="button"
            className="btn btn-sm"
            data-testid="btn-toggle-3d-proj"
            onClick={() => setProjection((p) => (p === 'perspective' ? 'orthographic' : 'perspective'))}
          >
            {projection === 'perspective' ? 'Persp' : 'Ortho'}
          </button>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }} data-testid="hud-3d-telemetry">
          <span className="badge badge-info">{telemetry.fps} FPS ({telemetry.frameTimeMs}ms)</span>
          <span className="badge">Obj: {telemetry.objects} • Tri: {telemetry.triangles} • Draw: {telemetry.drawCalls}</span>
          <span className="badge">VRAM: N/A</span>
        </div>
      </div>

      <div
        ref={containerRef}
        data-testid="scene-canvas-3d"
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleDrop}
        style={{ flex: 1, minHeight: 0, width: '100%' }}
      />
    </div>
  );
}
