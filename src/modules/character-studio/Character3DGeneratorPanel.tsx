import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Eye, Play, Sparkles, Upload, UserCheck } from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { useStudio } from '../../core/state/StudioContext.js';

type AngleType = 'front' | 'back' | 'left_side' | 'right_side' | 'three_quarter';

interface UploadedFile {
  id: string;
  fileName: string;
  imageBase64: string;
}

interface AnalyzedItem {
  id: string;
  fileName: string;
  detectedAngle: AngleType;
  finalAngle: AngleType;
  confidence: number;
  bgRemovalMethod: string;
  maskCoverage: number;
  cutoutBase64: string;
  cutoutPath: string;
}

interface GeneratedResult {
  assetUrl: string;
  provenance: string;
  generationMethod: string;
  fileBytes?: number;
  metrics: {
    geometrySource?: string;
    textureSource?: string;
    rawTris?: number;
    finalTris?: number;
    finalVerts?: number;
    heightMeters?: number;
    hasUV?: boolean;
    hasBakedTexture?: boolean;
    textureSize?: number;
    boneCount?: number;
    rigMethod?: string;
    rigStatus?: string;
    skinnedVertexRatio?: number;
    p95EdgeStretchRatio?: number;
    maxEdgeStretchRatio?: number;
    perClipAudit?: Record<string, { frame: number; p95: number; max: number }>;
    animations?: string[];
  };
  warnings?: string[];
}

function CharacterTurntable3D({
  modelUrl,
  metrics,
}: {
  modelUrl: string;
  metrics?: GeneratedResult['metrics'];
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [clips, setClips] = useState<string[]>([]);
  const [activeClip, setActiveClip] = useState<string>('Idle');
  const [showWireframe, setShowWireframe] = useState(false);
  const [showTexture, setShowTexture] = useState(true);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const actionsRef = useRef<Record<string, THREE.AnimationAction>>({});
  const matRefs = useRef<Array<{ mat: THREE.MeshStandardMaterial; origMap: THREE.Texture | null }>>([]);
  const skelRef = useRef<THREE.SkeletonHelper | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !modelUrl) return;
    const width = el.clientWidth || 520;
    const height = el.clientHeight || 420;

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#182032');

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 60);
    camera.position.set(0, 1.15, 3.25);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 0.92, 0);
    controls.update();

    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.85));
    const keyLight = new THREE.DirectionalLight(0xfff4df, 1.65);
    keyLight.position.set(3, 4.5, 3.5);
    keyLight.castShadow = true;
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.75);
    rimLight.position.set(-3, 2.5, -3);
    scene.add(rimLight);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(2.2, 32),
      new THREE.MeshStandardMaterial({ color: 0x263148, roughness: 0.88, metalness: 0.08 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    let disposed = false;
    let modelRoot: THREE.Object3D | null = null;
    let loadedTris = 0;
    let animNames: string[] = [];

    const loader = new GLTFLoader();
    loader.load(modelUrl, (gltf) => {
      if (disposed) return;
      modelRoot = gltf.scene;
      matRefs.current = [];
      modelRoot.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          const idx = mesh.geometry?.index;
          const pos = mesh.geometry?.attributes?.position;
          loadedTris += idx ? idx.count / 3 : pos ? pos.count / 3 : 0;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((mt) => {
            const std = mt as THREE.MeshStandardMaterial;
            if (std && 'map' in std) {
              matRefs.current.push({ mat: std, origMap: std.map ?? null });
            }
          });
        }
      });
      scene.add(modelRoot);

      const helper = new THREE.SkeletonHelper(modelRoot);
      helper.visible = false;
      scene.add(helper);
      skelRef.current = helper;

      if (gltf.animations?.length) {
        const mixer = new THREE.AnimationMixer(modelRoot);
        mixerRef.current = mixer;
        actionsRef.current = {};
        animNames = gltf.animations.map((c) => c.name);
        setClips(animNames);
        for (const clip of gltf.animations) {
          const act = mixer.clipAction(clip);
          actionsRef.current[clip.name] = act;
        }
        const first = actionsRef.current['Idle'] || actionsRef.current[animNames[0]];
        if (first) {
          first.play();
          setActiveClip(first.getClip().name);
        }
      }
      renderer.render(scene, camera);
    });

    const debug = {
      setCamera: (pos: [number, number, number], target: [number, number, number] = [0, 0.92, 0]) => {
        camera.position.set(pos[0], pos[1], pos[2]);
        controls.target.set(target[0], target[1], target[2]);
        controls.update();
        renderer.render(scene, camera);
      },
      playAnim: (name: string) => {
        const target = actionsRef.current[name];
        if (!target) return false;
        Object.values(actionsRef.current).forEach((a) => a.stop());
        target.reset().play();
        setActiveClip(name);
        return true;
      },
      seekAnim: (timeSec: number) => {
        if (!mixerRef.current) return false;
        mixerRef.current.setTime(timeSec);
        renderer.render(scene, camera);
        return true;
      },
      getMetrics: () => ({
        loaded: Boolean(modelRoot),
        triangles: Math.round(loadedTris),
        animations: animNames,
        reported: metrics ?? null,
      }),
    };
    (window as unknown as Record<string, unknown>).__POP_CHAR3D_VIEWER__ = debug;

    let last = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      if (disposed) return;
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      controls.update();
      mixerRef.current?.update(dt);
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      controls.dispose();
      renderer.dispose();
      mixerRef.current = null;
    };
  }, [modelUrl, metrics]);

  useEffect(() => {
    for (const { mat, origMap } of matRefs.current) {
      mat.wireframe = showWireframe;
      mat.map = showTexture ? origMap : null;
      mat.needsUpdate = true;
    }
    if (skelRef.current) skelRef.current.visible = showSkeleton;
  }, [showWireframe, showTexture, showSkeleton]);

  const handlePlay = (name: string) => {
    const target = actionsRef.current[name];
    if (!target) return;
    Object.values(actionsRef.current).forEach((a) => a.stop());
    target.reset().play();
    setActiveClip(name);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div
        ref={containerRef}
        style={{
          width: '100%',
          height: 420,
          borderRadius: 10,
          overflow: 'hidden',
          border: '1px solid #334155',
        }}
      />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        <button type="button" className={`btn btn-sm ${showTexture ? 'btn-primary' : ''}`} onClick={() => setShowTexture((v) => !v)}>
          Texture
        </button>
        <button type="button" className={`btn btn-sm ${showWireframe ? 'btn-primary' : ''}`} onClick={() => setShowWireframe((v) => !v)}>
          Wireframe
        </button>
        <button type="button" className={`btn btn-sm ${showSkeleton ? 'btn-primary' : ''}`} onClick={() => setShowSkeleton((v) => !v)}>
          Skeleton
        </button>
      </div>
      {clips.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: '#94A3B8' }}>Animation:</span>
          {clips.map((c) => (
            <button
              key={c}
              type="button"
              className={`btn btn-sm ${activeClip === c ? 'btn-primary' : ''}`}
              onClick={() => handlePlay(c)}
            >
              <Play size={12} /> {c}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Character3DGeneratorPanel() {
  const { activeProject, setActiveProject, showToast } = useStudio();
  const [uploads, setUploads] = useState<UploadedFile[]>([]);
  const [sessionId, setSessionId] = useState('');
  const [analyzed, setAnalyzed] = useState<AnalyzedItem[]>([]);
  const [palette, setPalette] = useState<Record<string, string> | null>(null);
  const [charName, setCharName] = useState('Hero_Generated_3D');
  const [confirmed, setConfirmed] = useState(false);
  const [allowFallback, setAllowFallback] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<GeneratedResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const next: UploadedFile[] = [];
    for (let i = 0; i < Math.min(6, files.length); i++) {
      const f = files[i];
      const b64 = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.readAsDataURL(f);
      });
      next.push({ id: `u_${i + 1}`, fileName: f.name, imageBase64: b64 });
    }
    setUploads(next);
    setAnalyzed([]);
    setConfirmed(false);
    setResult(null);
    setErrorMsg(null);
  };

  const handleAnalyze = async () => {
    if (!uploads.length) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/v1/character3d/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' },
        body: JSON.stringify({ images: uploads }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Analyze failed');
      setSessionId(data.sessionId);
      setAnalyzed(data.images || []);
      setPalette(data.palette || null);
      setConfirmed(false);
      showToast('success', `ตัดพื้นหลังและตรวจมุมมองภาพตัวละคร ${data.images.length} ภาพสำเร็จ`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
      showToast('error', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleGenerate = async () => {
    if (!activeProject || !sessionId || !confirmed) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/v1/character3d/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' },
        body: JSON.stringify({
          projectId: activeProject.id,
          sessionId,
          name: charName,
          confirmed: true,
          allowBuiltinFallback: allowFallback,
          preferredMode: 'triposr',
          images: analyzed.map((a) => ({ id: a.id, angle: a.finalAngle, cutoutPath: a.cutoutPath })),
          palette,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Generate failed');
      if (data.project) setActiveProject(data.project);
      setResult(data);
      showToast('success', `สร้างตัวละคร 3D สำเร็จ (${data.provenance})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
      showToast('error', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleSetAsPlayer = async () => {
    if (!activeProject || !result?.assetUrl) return;
    try {
      const res = await fetch('/api/v1/character3d/set-player', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' },
        body: JSON.stringify({
          projectId: activeProject.id,
          modelUrl: result.assetUrl,
          name: charName,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Set player failed');
      if (data.project) setActiveProject(data.project);
      showToast('success', 'ตั้งตัวละคร 3D นี้เป็น Player ในฉากปัจจุบันเรียบร้อย!');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="card" style={{ padding: 14, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
          <Upload size={15} /> อัปโหลดภาพตัวละคร (1 หรือหลายมุม)
          <input
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp"
            style={{ display: 'none' }}
            onChange={(e) => void handleFiles(e.target.files)}
          />
        </label>
        <input
          type="text"
          className="input"
          value={charName}
          onChange={(e) => setCharName(e.target.value)}
          placeholder="ชื่อตัวละคร 3D"
          style={{ width: 220 }}
        />
        <button
          type="button"
          className="btn btn-primary"
          disabled={!uploads.length || busy}
          onClick={() => void handleAnalyze()}
        >
          <Eye size={15} /> {busy ? 'กำลังวิเคราะห์...' : 'วิเคราะห์และตัดพื้นหลัง'}
        </button>
      </div>

      {errorMsg && (
        <div className="card" style={{ padding: 12, borderColor: '#EF4444', color: '#FCA5A5', fontSize: 13 }}>
          {errorMsg}
        </div>
      )}

      {analyzed.length > 0 && (
        <div className="card" style={{ padding: 14 }}>
          <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 10 }}>
            Preview ภาพตัดพื้นหลัง &amp; มุมมองที่ตรวจจับได้ ({analyzed.length} ภาพ)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 12 }}>
            {analyzed.map((item) => (
              <div
                key={item.id}
                style={{
                  border: '1px solid #334155',
                  borderRadius: 8,
                  padding: 8,
                  background: '#0F172A',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <img
                  src={item.cutoutBase64}
                  alt={item.fileName}
                  style={{ width: '100%', height: 180, objectFit: 'contain', background: 'repeating-conic-gradient(#1E293B 0% 25%, #0F172A 0% 50%) 50% / 16px 16px', borderRadius: 6 }}
                />
                <div style={{ fontSize: 11, color: '#94A3B8', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {item.fileName}
                </div>
                <select
                  className="input"
                  value={item.finalAngle}
                  onChange={(e) =>
                    setAnalyzed((prev) =>
                      prev.map((x) => (x.id === item.id ? { ...x, finalAngle: e.target.value as AngleType } : x))
                    )
                  }
                >
                  <option value="front">ด้านหน้า (Front)</option>
                  <option value="back">ด้านหลัง (Back)</option>
                  <option value="left_side">ด้านซ้าย (Left Side)</option>
                  <option value="right_side">ด้านขวา (Right Side)</option>
                  <option value="three_quarter">เฉียง 45° (Three-Quarter)</option>
                </select>
                <div style={{ fontSize: 10, color: '#64748B' }}>
                  {item.bgRemovalMethod} · {Math.round(item.confidence * 100)}%
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, gap: 10 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
              <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="checkbox" checked={allowFallback} onChange={(e) => setAllowFallback(e.target.checked)} />
                อนุญาตให้ใช้ Fallback หาก TripoSR/Blender ไม่สำเร็จ (ค่าเริ่มต้นปิด เพื่อไม่ใช้ Built-in Hero โดยพลการ)
              </label>
              <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontWeight: 600 }}>
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                <CheckCircle2 size={14} color="#22C55E" /> ฉันตรวจสอบภาพตัดพื้นหลังและมุมมองแล้ว ยืนยันสร้างโมเดล 3D
              </label>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!confirmed || busy}
              onClick={() => void handleGenerate()}
            >
              <Sparkles size={15} /> {busy ? 'กำลังสร้างโมเดล 3D...' : 'สร้างตัวละคร 3D (TripoSR + Rig)'}
            </button>
          </div>
        </div>
      )}

      {result && (
        <div className="card" style={{ padding: 14, display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: 14 }}>
          <CharacterTurntable3D modelUrl={result.assetUrl} metrics={result.metrics} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
            <div style={{ fontWeight: 700, fontSize: 15 }}>ข้อมูลโมเดล 3D ที่สร้าง</div>
            {result.metrics.rigStatus && result.metrics.rigStatus !== 'CLEAN' && (
              <div style={{ padding: 8, borderRadius: 6, border: '1px solid #F59E0B', background: '#451A03', color: '#FDE68A', fontSize: 12, display: 'flex', gap: 6 }}>
                <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                <span>
                  คำเตือน: Deformation Audit พบ <strong>{result.metrics.rigStatus}</strong> (maxEdgeStretch={result.metrics.maxEdgeStretchRatio}) — แนะนำให้ตรวจสอบท่าทางก่อนนำไปใช้เป็น Player จริง
                </span>
              </div>
            )}
            <div style={{ fontSize: 11, color: '#94A3B8' }}>
              Geometry: <strong>{result.metrics.geometrySource ?? 'single_view_triposr'}</strong> · Texture: <strong>{result.metrics.textureSource ?? 'uv_projection'}</strong>
              <br />
              (TripoSR สร้างโครงสร้าง 3D จากภาพด้านหน้า 1 ภาพ และใช้ภาพด้านข้าง/ด้านหลังช่วยฉาย Texture UV)
            </div>
            <div>
              Provenance:{' '}
              <span
                style={{
                  padding: '2px 8px',
                  borderRadius: 6,
                  fontSize: 11,
                  background: result.provenance === 'GENERATED_FROM_IMAGE' ? '#065F46' : '#78350F',
                }}
              >
                {result.provenance}
              </span>
            </div>
            <div>Triangles: <strong>{result.metrics.finalTris ?? '-'}</strong> (raw: {result.metrics.rawTris ?? '-'})</div>
            <div>Texture / UV: <strong>{result.metrics.hasBakedTexture ? `${result.metrics.textureSize}×${result.metrics.textureSize} PNG + UVMap` : 'ไม่มี'}</strong></div>
            <div>Rig: <strong>{result.metrics.boneCount ?? 0} bones</strong> ({result.metrics.rigMethod ?? '-'})</div>
            <div>Deformation Audit: <strong>{result.metrics.rigStatus ?? 'UNKNOWN'}</strong> (p95={result.metrics.p95EdgeStretchRatio ?? '-'}, max={result.metrics.maxEdgeStretchRatio ?? '-'})</div>
            <div>ไฟล์: <code>{result.fileBytes ? `${(result.fileBytes / 1024).toFixed(0)} KB` : '-'}</code></div>

            {analyzed[0] && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                <img src={analyzed[0].cutoutBase64} alt="Ref front cutout" style={{ width: 72, height: 72, objectFit: 'contain', borderRadius: 6, border: '1px solid #334155', background: '#0F172A' }} />
                <span style={{ fontSize: 11, color: '#94A3B8' }}>เทียบภาพต้นฉบับ (Front Cutout)</span>
              </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              <button type="button" className="btn btn-primary" onClick={() => void handleSetAsPlayer()}>
                <UserCheck size={15} /> ตั้งเป็น Player ในฉาก
              </button>
              <a className="btn" href={result.assetUrl} download={`char3d_${charName}.glb`}>
                <Download size={15} /> ดาวน์โหลด GLB
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
