import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Box, Eye, Plus, Upload } from 'lucide-react';
import { BUILTIN_3D_MODELS } from '../../shared/assets/builtinModels3d.js';
import { AssetReference, makeStableId } from '../../shared/schema/projectSchema.js';
import { StudioBridge } from '../../core/bridge/StudioBridge.js';
import { useStudio } from '../../core/state/StudioContext.js';

interface MeasuredModelInfo {
  triangles: number;
  vertices: number;
  materials: number;
  bbox: { x: number; y: number; z: number };
  animations: string[];
}

export function ModelStudioView() {
  const { activeProject, setActiveProject, updateActiveProject, settings, setScreen, showToast } = useStudio();
  const isTh = settings.locale === 'th';

  const allModels = useMemo(() => {
    const projectModels = (activeProject?.assets ?? []).filter((a) => a.category === 'model');
    return [...projectModels, ...BUILTIN_3D_MODELS];
  }, [activeProject?.assets]);

  const [selectedModel, setSelectedModel] = useState<AssetReference>(allModels[0]);
  const [wireframe, setWireframe] = useState(false);
  const [showBBox, setShowBBox] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [measured, setMeasured] = useState<MeasuredModelInfo | null>(null);
  const [uploading, setUploading] = useState(false);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);

  useEffect(() => {
    const el = mountRef.current;
    if (!el || !selectedModel) return;

    setLoadError(null);
    const width = el.clientWidth || 640;
    const height = el.clientHeight || 420;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090C18');

    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 200);
    camera.position.set(4.5, 3.2, 5.2);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controlsRef.current = controls;

    scene.add(new THREE.GridHelper(16, 16, 0x3b82f6, 0x1e293b));
    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const sun = new THREE.DirectionalLight(0xfef3c7, 1.4);
    sun.position.set(8, 12, 8);
    scene.add(sun);

    let loadedRoot: THREE.Object3D | null = null;
    let bboxHelper: THREE.Box3Helper | null = null;
    const loader = new GLTFLoader();

    loader.load(
      selectedModel.relativePath,
      (gltf) => {
        loadedRoot = gltf.scene;
        let triangles = 0;
        let vertices = 0;
        const matSet = new Set<THREE.Material>();

        loadedRoot.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh && mesh.geometry) {
            const pos = mesh.geometry.getAttribute('position');
            if (pos) vertices += pos.count;
            const idx = mesh.geometry.getIndex();
            triangles += idx ? idx.count / 3 : pos ? pos.count / 3 : 0;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            mats.forEach((m) => {
              if (m) {
                matSet.add(m);
                if ('wireframe' in m) {
                  (m as THREE.MeshStandardMaterial).wireframe = wireframe;
                }
              }
            });
          }
        });

        const box = new THREE.Box3().setFromObject(loadedRoot);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        if (showBBox) {
          bboxHelper = new THREE.Box3Helper(box, 0x22d3ee);
          scene.add(bboxHelper);
        }

        controls.target.copy(center);
        const maxDim = Math.max(size.x, size.y, size.z, 1.5);
        camera.position.set(center.x + maxDim * 1.4, center.y + maxDim * 1.0, center.z + maxDim * 1.6);
        controls.update();

        scene.add(loadedRoot);
        setMeasured({
          triangles: Math.round(triangles),
          vertices: Math.round(vertices),
          materials: matSet.size,
          bbox: { x: Number(size.x.toFixed(2)), y: Number(size.y.toFixed(2)), z: Number(size.z.toFixed(2)) },
          animations: gltf.animations.map((a) => a.name || 'Clip'),
        });
      },
      undefined,
      (err) => {
        setLoadError(err instanceof Error ? err.message : 'ไม่สามารถโหลดโมเดล GLB/GLTF ได้');
      }
    );

    const onResize = () => {
      if (!el) return;
      const w = el.clientWidth || 640;
      const h = el.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    renderer.setAnimationLoop(() => {
      controls.update();
      renderer.render(scene, camera);
    });

    return () => {
      window.removeEventListener('resize', onResize);
      renderer.setAnimationLoop(null);
      controls.dispose();
      if (loadedRoot) {
        loadedRoot.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (m.geometry) m.geometry.dispose();
          if (m.material) {
            const arr = Array.isArray(m.material) ? m.material : [m.material];
            arr.forEach((mt) => mt.dispose());
          }
        });
      }
      renderer.dispose();
    };
  }, [selectedModel, showBBox, wireframe]);

  const setViewAngle = (pos: [number, number, number]) => {
    const cam = cameraRef.current;
    const ctr = controlsRef.current;
    if (!cam || !ctr) return;
    cam.position.set(pos[0], pos[1], pos[2]);
    ctr.update();
  };

  const handleImportGlb = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeProject) return;
    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(new Error('Read failed'));
        r.readAsDataURL(file);
      });
      const res = await StudioBridge.importProjectAsset(activeProject.id, {
        name: file.name.replace(/\.[^.]+$/, ''),
        fileName: file.name,
        dataBase64: dataUrl,
        category: 'model',
        source: 'User GLB/GLTF Import',
        license: 'User Owned',
      });
      setActiveProject(res.project);
      setSelectedModel(res.asset);
      showToast('success', isTh ? `นำเข้าโมเดล "${res.asset.name}" สำเร็จ` : `Imported "${res.asset.name}"`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'นำเข้า GLB/GLTF ไม่สำเร็จ');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const placeInScene3D = () => {
    if (!activeProject || activeProject.dimension !== '3D') {
      showToast('error', isTh ? 'กรุณาเปิดโปรเจกต์ 3D ก่อนวางโมเดลลงฉาก' : 'Open a 3D project first');
      return;
    }
    updateActiveProject((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) =>
        s.id === prev.activeSceneId
          ? {
              ...s,
              entities: [
                ...s.entities,
                {
                  id: makeStableId('ent'),
                  name: `${selectedModel.name.replace(/\s+/g, '_')}_${s.entities.length + 1}`,
                  kind: 'mesh_3d',
                  tag: 'Models',
                  visible: true,
                  locked: false,
                  color: '#A855F7',
                  position: { x: 0, y: 0, z: 0 },
                  rotation: { x: 0, y: 0, z: 0 },
                  scale: { x: 1, y: 1, z: 1 },
                  width: 48,
                  height: 48,
                  zIndex: 10,
                  groupId: null,
                  parentId: null,
                  components: {
                    meshRenderer: {
                      assetId: selectedModel.id,
                      modelUrl: selectedModel.relativePath,
                      castShadow: true,
                      receiveShadow: true,
                    },
                  },
                  properties: {},
                },
              ],
            }
          : s
      ),
    }));
    showToast('success', isTh ? `วาง "${selectedModel.name}" ลงในฉาก 3D แล้ว` : 'Placed in 3D Scene');
    setScreen('game-editor');
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr 290px', gap: '10px', height: 'calc(100vh - 108px)' }}>
      {/* Left: Model List */}
      <div className="editor-panel">
        <div className="editor-panel-header">
          <span>{isTh ? 'คลังโมเดล 3D (GLB/GLTF)' : '3D Models'}</span>
          <span className="badge">{allModels.length}</span>
        </div>
        <div className="editor-panel-body" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {activeProject && (
            <label className="btn btn-primary btn-sm" style={{ width: '100%' }}>
              <Upload size={14} />
              {uploading ? (isTh ? 'กำลังนำเข้า...' : 'Importing...') : isTh ? 'นำเข้า GLB / GLTF' : 'Import GLB/GLTF'}
              <input
                type="file"
                accept=".glb,.gltf"
                data-testid="input-model-file"
                style={{ display: 'none' }}
                onChange={(e) => void handleImportGlb(e)}
              />
            </label>
          )}
          {allModels.map((m) => (
            <button
              key={m.id}
              type="button"
              data-testid={`model-item-${m.id}`}
              className={`btn btn-sm ${selectedModel?.id === m.id ? 'btn-primary' : ''}`}
              style={{ justifyContent: 'space-between', width: '100%' }}
              onClick={() => setSelectedModel(m)}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.name}</span>
              <span style={{ fontSize: '10px', opacity: 0.7 }}>{m.triangleCount ?? '?'}Δ</span>
            </button>
          ))}
        </div>
      </div>

      {/* Center: 360° Preview */}
      <div className="editor-panel">
        <div className="editor-panel-header" style={{ flexWrap: 'wrap', gap: '6px' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Box size={15} color="var(--purple-neon)" />
            Model Studio — {selectedModel?.name}
          </span>
          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={() => setViewAngle([0, 1.5, 5])}>Front</button>
            <button type="button" className="btn btn-sm" onClick={() => setViewAngle([0, 1.5, -5])}>Back</button>
            <button type="button" className="btn btn-sm" onClick={() => setViewAngle([-5, 1.5, 0])}>Left</button>
            <button type="button" className="btn btn-sm" onClick={() => setViewAngle([5, 1.5, 0])}>Right</button>
            <button type="button" className="btn btn-sm" onClick={() => setViewAngle([0, 6.5, 0.1])}>Top</button>
            <button
              type="button"
              className={`btn btn-sm ${wireframe ? 'btn-primary' : ''}`}
              data-testid="btn-model-wireframe"
              onClick={() => setWireframe((v) => !v)}
            >
              Wireframe
            </button>
            <button
              type="button"
              className={`btn btn-sm ${showBBox ? 'btn-primary' : ''}`}
              onClick={() => setShowBBox((v) => !v)}
            >
              <Eye size={13} /> BBox
            </button>
          </div>
        </div>
        <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
          {loadError && (
            <div style={{ padding: '12px', background: 'rgba(239,68,68,0.2)', color: '#FCA5A5' }}>
              {loadError}
            </div>
          )}
          <div ref={mountRef} data-testid="model-studio-canvas" style={{ width: '100%', height: '100%' }} />
        </div>
      </div>

      {/* Right: Measured Telemetry */}
      <div className="editor-panel">
        <div className="editor-panel-header">
          <span>{isTh ? 'ข้อมูลโมเดลที่วัดได้จริง' : 'Measured Model Specs'}</span>
        </div>
        <div className="editor-panel-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div className="card-elevated" style={{ fontSize: '12px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div><strong>Triangles:</strong> {measured?.triangles ?? '--'}</div>
            <div><strong>Vertices:</strong> {measured?.vertices ?? '--'}</div>
            <div><strong>Materials:</strong> {measured?.materials ?? '--'}</div>
            <div>
              <strong>BBox (W×H×D):</strong>{' '}
              {measured ? `${measured.bbox.x} × ${measured.bbox.y} × ${measured.bbox.z} m` : '--'}
            </div>
            <div><strong>Animations:</strong> {measured?.animations.length ? measured.animations.join(', ') : 'None'}</div>
            <div><strong>Source:</strong> {selectedModel?.source}</div>
            <div><strong>License:</strong> {selectedModel?.license}</div>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            data-testid="btn-place-model-3d"
            onClick={placeInScene3D}
          >
            <Plus size={15} />
            {isTh ? 'วางลงฉาก 3D' : 'Place in 3D Scene'}
          </button>
        </div>
      </div>
    </div>
  );
}
