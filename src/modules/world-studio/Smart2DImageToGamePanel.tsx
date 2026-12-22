import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Layers,
  MousePointerClick,
  Move,
  Play,
  Redo2,
  RotateCcw,
  Scissors,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Waypoints,
} from 'lucide-react';
import { StudioBridge } from '../../core/bridge/StudioBridge.js';
import { useStudio } from '../../core/state/StudioContext.js';

type Perspective = 'side_view' | 'top_down' | 'isometric';
type ObjType = 'tree' | 'house' | 'lamp_post' | 'wall' | 'water' | 'bridge' | 'cliff' | 'road' | 'ground' | 'walkable' | 'prop';
type ToolMode = 'select_object' | 'edit_layer' | 'edit_polygon';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface DetectedObj {
  id: string;
  label: string;
  type: ObjType;
  bbox: Rect;
  polygon: Array<[number, number]>;
  colliderPolygon?: Array<[number, number]> | null;
  occlusionPolygon?: Array<[number, number]> | null;
  colliderRect: Rect | null;
  occlusionRect: Rect | null;
  anchorYRatio: number;
  walkable: boolean;
  confidence?: number;
}

interface WalkableRegion {
  id: string;
  label: string;
  type: 'road' | 'bridge' | 'ground';
  polygon: Array<[number, number]>;
}

interface ExtractedLayer {
  id: string;
  label: string;
  type: ObjType;
  spritePngBase64: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  anchorYRatio: number;
  colliderRelX: number;
  colliderRelY: number;
  colliderRelW: number;
  colliderRelH: number;
  visible: boolean;
  walkable: boolean;
}

interface SnapshotState {
  currentBgBase64: string;
  objects: DetectedObj[];
  layers: ExtractedLayer[];
}

const PERSPECTIVE_LABELS: Record<Perspective, string> = {
  side_view: 'Side View (ด้านข้าง)',
  top_down: 'Top-down (มุมบน)',
  isometric: 'Isometric (มุมเฉียง)',
};

const TYPE_LABELS: Record<ObjType, string> = {
  tree: 'ต้นไม้',
  house: 'บ้าน/อาคาร',
  lamp_post: 'เสาไฟ/ป้าย',
  wall: 'กำแพง/ป้อม',
  water: 'น้ำ/แม่น้ำ',
  bridge: 'สะพาน (เดินข้ามได้)',
  cliff: 'หน้าผา/โขดหิน',
  road: 'ถนน (เดินได้)',
  ground: 'พื้นหญ้า (เดินได้)',
  walkable: 'พื้นที่เดินได้',
  prop: 'วัตถุอื่นๆ',
};

function computeRects(objType: ObjType, x: number, y: number, w: number, h: number) {
  if (objType === 'tree' || objType === 'lamp_post') {
    const ch = Math.max(12, Math.round(h * 0.22));
    const cw = Math.max(14, Math.round(w * (objType === 'tree' ? 0.36 : 0.48)));
    return {
      colliderRect: { x: Math.round(x + (w - cw) / 2), y: Math.round(y + h - ch), w: cw, h: ch },
      occlusionRect: { x, y, w, h: Math.max(1, h - ch) },
      anchorYRatio: 0.9,
      walkable: false,
    };
  }
  if (objType === 'house') {
    const ch = Math.max(18, Math.round(h * 0.35));
    return {
      colliderRect: { x, y: Math.round(y + h - ch), w, h: ch },
      occlusionRect: { x, y, w, h: Math.max(1, h - ch) },
      anchorYRatio: 0.88,
      walkable: false,
    };
  }
  if (objType === 'water' || objType === 'wall' || objType === 'cliff') {
    return {
      colliderRect: { x, y, w, h },
      occlusionRect: null,
      anchorYRatio: 0.95,
      walkable: false,
    };
  }
  if (objType === 'road' || objType === 'bridge' || objType === 'ground' || objType === 'walkable') {
    return { colliderRect: null, occlusionRect: null, anchorYRatio: 1.0, walkable: true };
  }
  const ch = Math.max(12, Math.round(h * 0.32));
  const cw = Math.max(14, Math.round(w * 0.65));
  return {
    colliderRect: { x: Math.round(x + (w - cw) / 2), y: Math.round(y + h - ch), w: cw, h: ch },
    occlusionRect: { x, y, w, h: Math.max(1, h - ch) },
    anchorYRatio: 0.9,
    walkable: false,
  };
}

export function Smart2DImageToGamePanel() {
  const { activeProject, updateActiveProject, setScreen, showToast } = useStudio();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const spriteImgsRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const [caps, setCaps] = useState<{
    gpu: string;
    activeSegmentEngine: string;
    activeInpaintEngine: string;
    tools: Array<{ id: string; name: string; status: string; noteTh: string }>;
  } | null>(null);

  const [imgW, setImgW] = useState(1280);
  const [imgH, setImgH] = useState(720);
  const [originalImageBase64, setOriginalImageBase64] = useState('');
  const [currentBgBase64, setCurrentBgBase64] = useState('');
  const [perspective, setPerspective] = useState<Perspective>('isometric');
  const [detectedReasonTh, setDetectedReasonTh] = useState('');
  const [walkablePolygons, setWalkablePolygons] = useState<Array<Array<[number, number]>>>([]);
  const [walkableRegions, setWalkableRegions] = useState<WalkableRegion[]>([]);
  const [objects, setObjects] = useState<DetectedObj[]>([]);
  const [layers, setLayers] = useState<ExtractedLayer[]>([]);
  const [spawnPoint, setSpawnPoint] = useState<{ x: number; y: number }>({ x: 640, y: 460 });

  const [undoStack, setUndoStack] = useState<SnapshotState[]>([]);
  const [redoStack, setRedoStack] = useState<SnapshotState[]>([]);

  const [toolMode, setToolMode] = useState<ToolMode>('select_object');
  const [typeHint, setTypeHint] = useState<string>('auto');
  const [showOverlay, setShowOverlay] = useState(true);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [selectedObjId, setSelectedObjId] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lastInfo, setLastInfo] = useState('');
  const [builtReady, setBuiltReady] = useState(false);

  const dragRef = useRef<{
    kind: 'layer' | 'vertex';
    id: string;
    vertexIdx?: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    pushedUndo: boolean;
  } | null>(null);

  useEffect(() => {
    void StudioBridge.getSmart2DCapabilities().then(setCaps).catch(() => {});
  }, []);

  const pushUndo = (bg: string, objs: DetectedObj[], lyrs: ExtractedLayer[]) => {
    setUndoStack((prev) => [
      ...prev.slice(-19),
      { currentBgBase64: bg, objects: structuredClone(objs), layers: structuredClone(lyrs) },
    ]);
    setRedoStack([]);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [
      ...r,
      { currentBgBase64, objects: structuredClone(objects), layers: structuredClone(layers) },
    ]);
    setUndoStack((u) => u.slice(0, -1));
    setCurrentBgBase64(prev.currentBgBase64);
    setObjects(prev.objects);
    setLayers(prev.layers);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [
      ...u,
      { currentBgBase64, objects: structuredClone(objects), layers: structuredClone(layers) },
    ]);
    setRedoStack((r) => r.slice(0, -1));
    setCurrentBgBase64(next.currentBgBase64);
    setObjects(next.objects);
    setLayers(next.layers);
  };

  const drawCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#090C18';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (bgImgRef.current && bgImgRef.current.complete) {
      ctx.drawImage(bgImgRef.current, 0, 0, canvas.width, canvas.height);
    }

    // 1. True Green Walkable Polygons (grass, road, bridge clearly differentiated)
    if (showOverlay && walkableRegions.length > 0) {
      for (const wr of walkableRegions) {
        if (wr.polygon.length < 3) continue;
        ctx.save();
        ctx.beginPath();
        wr.polygon.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
        ctx.closePath();
        if (wr.type === 'bridge') {
          ctx.fillStyle = 'rgba(16,185,129,0.42)';
          ctx.strokeStyle = '#34D399';
          ctx.lineWidth = 3;
          ctx.setLineDash([7, 4]);
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);
          const cx = wr.polygon.reduce((a, p) => a + p[0], 0) / wr.polygon.length;
          const cy = wr.polygon.reduce((a, p) => a + p[1], 0) / wr.polygon.length;
          ctx.fillStyle = 'rgba(6,78,59,0.9)';
          ctx.fillRect(cx - 58, cy - 11, 116, 22);
          ctx.fillStyle = '#A7F3D0';
          ctx.font = 'bold 12px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('สะพาน (เดินได้)', cx, cy + 4);
        } else if (wr.type === 'road') {
          ctx.fillStyle = 'rgba(74,222,128,0.24)';
          ctx.strokeStyle = 'rgba(74,222,128,0.8)';
          ctx.lineWidth = 1.6;
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(34,197,94,0.14)';
          ctx.strokeStyle = 'rgba(34,197,94,0.45)';
          ctx.lineWidth = 1;
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
    } else if (showOverlay && walkablePolygons.length > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(34,197,94,0.16)';
      ctx.strokeStyle = 'rgba(34,197,94,0.75)';
      ctx.lineWidth = 1.5;
      for (const poly of walkablePolygons) {
        if (poly.length < 3) continue;
        ctx.beginPath();
        poly.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. True Polygon Red Colliders & Blue Occlusion (NO coarse bounding-box fillRect!)
    if (showOverlay) {
      for (const obj of objects) {
        const occPoly = obj.occlusionPolygon && obj.occlusionPolygon.length >= 3 ? obj.occlusionPolygon : null;
        if (occPoly) {
          ctx.save();
          ctx.fillStyle = 'rgba(59,130,246,0.24)';
          ctx.strokeStyle = '#3B82F6';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          occPoly.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        } else if (obj.occlusionRect) {
          ctx.fillStyle = 'rgba(59,130,246,0.22)';
          ctx.strokeStyle = '#3B82F6';
          ctx.lineWidth = 1.5;
          ctx.fillRect(obj.occlusionRect.x, obj.occlusionRect.y, obj.occlusionRect.w, obj.occlusionRect.h);
          ctx.strokeRect(obj.occlusionRect.x, obj.occlusionRect.y, obj.occlusionRect.w, obj.occlusionRect.h);
        }

        const colPoly = obj.colliderPolygon && obj.colliderPolygon.length >= 3 ? obj.colliderPolygon : null;
        if (!obj.walkable && colPoly) {
          ctx.save();
          ctx.fillStyle = 'rgba(239,68,68,0.34)';
          ctx.strokeStyle = obj.id === selectedObjId ? '#FACC15' : '#EF4444';
          ctx.lineWidth = obj.id === selectedObjId ? 2.8 : 1.8;
          ctx.beginPath();
          colPoly.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        } else if (!obj.walkable && obj.colliderRect) {
          ctx.fillStyle = 'rgba(239,68,68,0.34)';
          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 2;
          ctx.fillRect(obj.colliderRect.x, obj.colliderRect.y, obj.colliderRect.w, obj.colliderRect.h);
          ctx.strokeRect(obj.colliderRect.x, obj.colliderRect.y, obj.colliderRect.w, obj.colliderRect.h);
        }

        if (toolMode === 'edit_polygon') {
          const editPoly = colPoly ?? obj.polygon;
          editPoly.forEach(([px, py]) => {
            ctx.fillStyle = '#FACC15';
            ctx.beginPath();
            ctx.arc(px, py, 5, 0, Math.PI * 2);
            ctx.fill();
          });
        }
      }
    }

    // 3. Independent Extracted Transparent RGBA Sprite Layers (Y-sorted)
    const sortedLayers = [...layers].sort(
      (a, b) => a.y + a.height * a.anchorYRatio - (b.y + b.height * b.anchorYRatio)
    );
    for (const lyr of sortedLayers) {
      if (!lyr.visible) continue;
      const im = spriteImgsRef.current.get(lyr.id);
      const dw = lyr.width * lyr.scaleX;
      const dh = lyr.height * lyr.scaleY;
      const cx = lyr.x + lyr.width / 2;
      const cy = lyr.y + lyr.height / 2;

      if (im && im.complete) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((lyr.rotation * Math.PI) / 180);
        ctx.drawImage(im, -dw / 2, -dh / 2, dw, dh);
        ctx.restore();
      }

      if (showOverlay || lyr.id === selectedLayerId) {
        const bx = cx - dw / 2;
        const by = cy - dh / 2;
        // Blue occlusion zone (upper body)
        const colY = by + dh * lyr.colliderRelY;
        const colH = dh * lyr.colliderRelH;
        const colX = bx + dw * lyr.colliderRelX;
        const colW = dw * lyr.colliderRelW;
        if (!lyr.walkable) {
          ctx.fillStyle = 'rgba(59,130,246,0.26)';
          ctx.strokeStyle = '#3B82F6';
          ctx.lineWidth = 2;
          ctx.fillRect(bx, by, dw, Math.max(1, colY - by));
          ctx.strokeRect(bx, by, dw, Math.max(1, colY - by));

          // Red base-only collider (moves & scales with layer!)
          ctx.fillStyle = 'rgba(239,68,68,0.44)';
          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 2.5;
          ctx.fillRect(colX, colY, colW, colH);
          ctx.strokeRect(colX, colY, colW, colH);
        }
        // Selection highlight + cyan anchor line
        if (lyr.id === selectedLayerId) {
          ctx.strokeStyle = '#FACC15';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([6, 4]);
          ctx.strokeRect(bx, by, dw, dh);
          ctx.setLineDash([]);
        }
        const anchorY = by + dh * lyr.anchorYRatio;
        ctx.strokeStyle = '#22D3EE';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(bx, anchorY);
        ctx.lineTo(bx + dw, anchorY);
        ctx.stroke();
      }
    }

    // Spawn marker
    ctx.fillStyle = '#22D3EE';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(spawnPoint.x, spawnPoint.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('SPAWN', spawnPoint.x + 12, spawnPoint.y + 4);
  };

  useEffect(() => {
    if (!currentBgBase64) {
      bgImgRef.current = null;
      drawCanvas();
      return;
    }
    const img = new Image();
    img.onload = () => {
      bgImgRef.current = img;
      drawCanvas();
    };
    img.src = currentBgBase64;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentBgBase64]);

  useEffect(() => {
    for (const lyr of layers) {
      if (!spriteImgsRef.current.has(lyr.id)) {
        const img = new Image();
        img.onload = () => drawCanvas();
        img.src = lyr.spritePngBase64;
        spriteImgsRef.current.set(lyr.id, img);
      }
    }
    drawCanvas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layers, objects, walkablePolygons, walkableRegions, showOverlay, toolMode, selectedLayerId, selectedObjId, spawnPoint]);

  async function runAnalyze(b64: string, perspOverride?: Perspective | null) {
    setBusy(true);
    try {
      const res = await StudioBridge.analyzeSmart2D({
        imageBase64: b64,
        perspectiveOverride: perspOverride ?? null,
      });
      setImgW(res.width);
      setImgH(res.height);
      setPerspective(res.perspective);
      setDetectedReasonTh(res.perspectiveDetection.reasonTh);
      setWalkablePolygons(res.walkablePolygons);
      setWalkableRegions(res.walkableRegions ?? []);
      setObjects(res.objects);
      setSpawnPoint(res.spawnPoint);
      setConfirmed(false);
      setBuiltReady(false);
      setLastInfo(
        `วิเคราะห์แล้ว (${res.processingMs} ms) • มุมภาพ: ${PERSPECTIVE_LABELS[res.perspective]} • พบ ${res.objects.length} วัตถุ`
      );
      showToast('success', `วิเคราะห์ภาพสำเร็จ (${res.objects.length} วัตถุ)`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'วิเคราะห์ภาพไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const b64 = reader.result;
        setOriginalImageBase64(b64);
        setCurrentBgBase64(b64);
        setLayers([]);
        spriteImgsRef.current.clear();
        setUndoStack([]);
        setRedoStack([]);
        setSelectedLayerId(null);
        setSelectedObjId(null);
        void runAnalyze(b64, null);
      }
    };
    reader.readAsDataURL(file);
  }

  function canvasCoords(e: React.MouseEvent<HTMLCanvasElement>): { x: number; y: number } {
    const c = canvasRef.current!;
    const rect = c.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * c.width,
      y: ((e.clientY - rect.top) / rect.height) * c.height,
    };
  }

  async function handleCanvasMouseDown(e: React.MouseEvent<HTMLCanvasElement>) {
    if (!currentBgBase64 || busy) return;
    const { x, y } = canvasCoords(e);

    if (toolMode === 'select_object') {
      setBusy(true);
      try {
        const res = await StudioBridge.segmentSmart2DClick({
          imageBase64: currentBgBase64,
          clickX: Math.round(x),
          clickY: Math.round(y),
          objectTypeHint: typeHint,
        });
        pushUndo(currentBgBase64, objects, layers);
        const newLayer: ExtractedLayer = {
          id: res.object.id,
          label: res.object.label,
          type: res.object.type,
          spritePngBase64: res.spritePngBase64,
          x: res.object.bbox.x,
          y: res.object.bbox.y,
          width: res.object.bbox.w,
          height: res.object.bbox.h,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          anchorYRatio: res.object.anchorYRatio,
          colliderRelX: res.object.colliderRelX,
          colliderRelY: res.object.colliderRelY,
          colliderRelW: res.object.colliderRelW,
          colliderRelH: res.object.colliderRelH,
          visible: true,
          walkable: res.object.walkable,
        };
        // Remove any overlapping auto-detected region that was just extracted so there's no double collider
        const cx = res.object.bbox.x + res.object.bbox.w / 2;
        const cy = res.object.bbox.y + res.object.bbox.h / 2;
        const nextObjects = objects.filter((o) => {
          const inside =
            cx >= o.bbox.x &&
            cx <= o.bbox.x + o.bbox.w &&
            cy >= o.bbox.y &&
            cy <= o.bbox.y + o.bbox.h;
          return !inside;
        });

        setCurrentBgBase64(res.inpaintedBgBase64);
        setObjects(nextObjects);
        setLayers((prev) => [...prev, newLayer]);
        setSelectedLayerId(newLayer.id);
        setToolMode('edit_layer');
        setLastInfo(
          `แยก "${newLayer.label}" (${res.maskAreaPx} px) + เติมพื้นหลัง (${res.inpaintEngineUsed}, ${res.processingMs} ms)`
        );
        showToast('success', `แยกวัตถุและเติมพื้นหลังสำเร็จ (${res.processingMs} ms)`);
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'แยกวัตถุไม่สำเร็จ');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (toolMode === 'edit_layer') {
      const hit = [...layers].reverse().find((l) => {
        if (!l.visible) return false;
        const dw = l.width * l.scaleX;
        const dh = l.height * l.scaleY;
        const bx = l.x + l.width / 2 - dw / 2;
        const by = l.y + l.height / 2 - dh / 2;
        return x >= bx && x <= bx + dw && y >= by && y <= by + dh;
      });
      if (hit) {
        setSelectedLayerId(hit.id);
        dragRef.current = {
          kind: 'layer',
          id: hit.id,
          startX: x,
          startY: y,
          origX: hit.x,
          origY: hit.y,
          pushedUndo: false,
        };
      } else {
        setSelectedLayerId(null);
      }
      return;
    }

    if (toolMode === 'edit_polygon') {
      for (const obj of objects) {
        const editPoly = obj.colliderPolygon && obj.colliderPolygon.length >= 3 ? obj.colliderPolygon : obj.polygon;
        const vi = editPoly.findIndex(([px, py]) => Math.hypot(px - x, py - y) <= 10);
        if (vi >= 0) {
          setSelectedObjId(obj.id);
          dragRef.current = {
            kind: 'vertex',
            id: obj.id,
            vertexIdx: vi,
            startX: x,
            startY: y,
            origX: editPoly[vi][0],
            origY: editPoly[vi][1],
            pushedUndo: false,
          };
          return;
        }
      }
      const hitObj = objects.find(
        (o) => x >= o.bbox.x && x <= o.bbox.x + o.bbox.w && y >= o.bbox.y && y <= o.bbox.y + o.bbox.h
      );
      setSelectedObjId(hitObj ? hitObj.id : null);
    }
  }

  function handleCanvasMouseMove(e: React.MouseEvent<HTMLCanvasElement>) {
    const d = dragRef.current;
    if (!d) return;
    const { x, y } = canvasCoords(e);
    if (!d.pushedUndo) {
      pushUndo(currentBgBase64, objects, layers);
      d.pushedUndo = true;
    }
    const dx = x - d.startX;
    const dy = y - d.startY;
    if (d.kind === 'layer') {
      setLayers((prev) =>
        prev.map((l) => (l.id === d.id ? { ...l, x: Math.round(d.origX + dx), y: Math.round(d.origY + dy) } : l))
      );
    } else if (d.kind === 'vertex' && typeof d.vertexIdx === 'number') {
      setObjects((prev) =>
        prev.map((o) => {
          if (o.id !== d.id) return o;
          const srcPoly = o.colliderPolygon && o.colliderPolygon.length >= 3 ? o.colliderPolygon : o.polygon;
          const nextPoly = srcPoly.map((p, i) =>
            i === d.vertexIdx ? ([Math.round(x), Math.round(y)] as [number, number]) : p
          );
          const xs = nextPoly.map((p) => p[0]);
          const ys = nextPoly.map((p) => p[1]);
          const bx = Math.min(...xs);
          const by = Math.min(...ys);
          const bw = Math.max(12, Math.max(...xs) - bx);
          const bh = Math.max(12, Math.max(...ys) - by);
          const rects = computeRects(o.type, bx, by, bw, bh);
          return { ...o, polygon: nextPoly, colliderPolygon: nextPoly, bbox: { x: bx, y: by, w: bw, h: bh }, ...rects };
        })
      );
    }
  }

  function handleCanvasMouseUp() {
    dragRef.current = null;
  }

  const selectedLayer = layers.find((l) => l.id === selectedLayerId) ?? null;
  const selectedObj = objects.find((o) => o.id === selectedObjId) ?? null;

  function duplicateLayer(lyr: ExtractedLayer) {
    pushUndo(currentBgBase64, objects, layers);
    const copy: ExtractedLayer = {
      ...structuredClone(lyr),
      id: `${lyr.id}_copy_${Date.now().toString().slice(-4)}`,
      label: `${lyr.label} (สำเนา)`,
      x: lyr.x + 36,
      y: lyr.y + 18,
    };
    setLayers((prev) => [...prev, copy]);
    setSelectedLayerId(copy.id);
  }

  function deleteLayer(id: string) {
    pushUndo(currentBgBase64, objects, layers);
    setLayers((prev) => prev.filter((l) => l.id !== id));
    if (selectedLayerId === id) setSelectedLayerId(null);
  }

  async function handleConfirmAndBuild() {
    if (!activeProject || !confirmed || !currentBgBase64 || busy) return;
    setBusy(true);
    try {
      const res = await StudioBridge.buildSmart2DScene({
        projectId: activeProject.id,
        confirmed: true,
        perspective,
        width: imgW,
        height: imgH,
        originalImageBase64,
        currentBgBase64,
        objects,
        extractedLayers: layers,
        spawnPoint,
      });
      updateActiveProject(() => res.project);
      setBuiltReady(true);
      setLastInfo(`สร้างฉาก Smart 2D สำเร็จ (${res.scene.entities.length} วัตถุ, ${layers.length} Layer โปร่งใส)`);
      showToast('success', 'สร้างฉาก 2D พร้อม Y-Sort และ Collider ฐานวัตถุแล้ว!');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'สร้างฉากไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Top Toolbar */}
      <div
        className="card"
        style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', padding: 10 }}
      >
        <label className="btn btn-sm btn-primary" style={{ cursor: 'pointer' }}>
          <Upload size={14} /> อัปโหลดภาพ 2D
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            data-testid="smart2d-file-input"
            onChange={handleFileChange}
            style={{ display: 'none' }}
          />
        </label>

        <select
          className="input"
          data-testid="smart2d-perspective-select"
          value={perspective}
          onChange={(e) => {
            const p = e.target.value as Perspective;
            setPerspective(p);
            if (originalImageBase64) void runAnalyze(originalImageBase64, p);
          }}
          style={{ width: 175 }}
        >
          <option value="isometric">Isometric (มุมเฉียง)</option>
          <option value="top_down">Top-down (มุมบน)</option>
          <option value="side_view">Side View (ด้านข้าง)</option>
        </select>

        <button
          type="button"
          className={`btn btn-sm ${toolMode === 'select_object' ? 'btn-primary' : ''}`}
          data-testid="smart2d-tool-select"
          onClick={() => setToolMode('select_object')}
        >
          <MousePointerClick size={14} /> เลือกวัตถุ (Smart Select)
        </button>

        <button
          type="button"
          className={`btn btn-sm ${toolMode === 'edit_layer' ? 'btn-primary' : ''}`}
          data-testid="smart2d-tool-move"
          onClick={() => setToolMode('edit_layer')}
        >
          <Move size={14} /> ย้าย/ปรับ Layer
        </button>

        <button
          type="button"
          className={`btn btn-sm ${toolMode === 'edit_polygon' ? 'btn-primary' : ''}`}
          data-testid="smart2d-tool-poly"
          onClick={() => setToolMode('edit_polygon')}
        >
          <Waypoints size={14} /> แก้กรอบ Polygon
        </button>

        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setShowOverlay((v) => !v)}
        >
          {showOverlay ? <Eye size={14} /> : <EyeOff size={14} />} Overlay
        </button>

        <button
          type="button"
          className="btn btn-sm"
          data-testid="smart2d-btn-undo"
          disabled={undoStack.length === 0}
          onClick={handleUndo}
        >
          <Undo2 size={14} />
        </button>
        <button
          type="button"
          className="btn btn-sm"
          data-testid="smart2d-btn-redo"
          disabled={redoStack.length === 0}
          onClick={handleRedo}
        >
          <Redo2 size={14} />
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={!originalImageBase64}
          onClick={() => {
            pushUndo(currentBgBase64, objects, layers);
            setCurrentBgBase64(originalImageBase64);
            setLayers([]);
            spriteImgsRef.current.clear();
          }}
          title="คืนค่าภาพต้นฉบับ"
        >
          <RotateCcw size={14} /> ต้นฉบับ
        </button>
      </div>

      {/* Capabilities + Detection Info */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 12, color: 'var(--text-secondary)' }}>
        <span style={{ color: '#22C55E' }}>● เขียว = เดินได้</span>
        <span style={{ color: '#EF4444' }}>● แดง = Collider ฐานวัตถุ</span>
        <span style={{ color: '#3B82F6' }}>● น้ำเงิน = Occlusion (บังตัวละคร)</span>
        <span style={{ color: '#22D3EE' }}>─ เส้นฟ้า = Y-Sort Anchor</span>
        {detectedReasonTh && <span>| {detectedReasonTh}</span>}
        {caps && (
          <span>
            | เครื่องมือ: {caps.activeSegmentEngine} / {caps.activeInpaintEngine} ({caps.gpu})
          </span>
        )}
      </div>

      {/* Main Split: Canvas + Right Inspector */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 248px', gap: 10, minWidth: 0, maxWidth: '100%', boxSizing: 'border-box' }}>
        <div className="card" style={{ padding: 8, overflow: 'hidden', position: 'relative', minWidth: 0, maxWidth: '100%', boxSizing: 'border-box' }}>
          <canvas
            ref={canvasRef}
            width={imgW}
            height={imgH}
            data-testid="smart2d-canvas"
            onMouseDown={handleCanvasMouseDown}
            onMouseMove={handleCanvasMouseMove}
            onMouseUp={handleCanvasMouseUp}
            onMouseLeave={handleCanvasMouseUp}
            style={{
              width: '100%',
              height: 'auto',
              display: 'block',
              borderRadius: 6,
              cursor: toolMode === 'select_object' ? 'crosshair' : 'move',
              background: '#090C18',
            }}
          />
          {busy && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: 'rgba(9,12,24,0.65)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#E2E8F0',
                fontWeight: 600,
              }}
            >
              <Sparkles size={18} style={{ marginRight: 8 }} /> กำลังประมวลผลภาพ (Local CV)...
            </div>
          )}
          {lastInfo && (
            <div style={{ marginTop: 6, fontSize: 12, color: '#94A3B8' }} data-testid="smart2d-status">
              {lastInfo}
            </div>
          )}
        </div>

        {/* Right Inspector & Layer List */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
          <div className="card" style={{ padding: 10 }}>
            <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6, display: 'flex', gap: 6, alignItems: 'center' }}>
              <Scissors size={14} /> ตั้งค่าการคลิกเลือกวัตถุ
            </div>
            <label style={{ fontSize: 12, color: 'var(--text-secondary)' }}>ประเภทวัตถุที่ต้องการตัด:</label>
            <select
              className="input"
              value={typeHint}
              onChange={(e) => setTypeHint(e.target.value)}
              style={{ width: '100%', marginTop: 4 }}
            >
              <option value="auto">ตรวจจับอัตโนมัติ</option>
              <option value="tree">ต้นไม้ (Collider เฉพาะลำต้น)</option>
              <option value="house">บ้าน/อาคาร (Collider ฐานล่าง)</option>
              <option value="lamp_post">เสาไฟ/ป้าย</option>
              <option value="wall">กำแพง/รั้ว</option>
              <option value="prop">วัตถุอื่นๆ</option>
            </select>
          </div>

          <div className="card" style={{ padding: 10 }}>
            <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6, display: 'flex', gap: 6, alignItems: 'center' }}>
              <Layers size={14} /> Layer ที่แยกออกแล้ว ({layers.length})
            </div>
            {layers.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                คลิกวัตถุบนภาพด้วยเครื่องมือ Smart Select เพื่อแยกเป็น Sprite โปร่งใสและเติมพื้นหลัง
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 160, overflowY: 'auto' }}>
                {layers.map((l) => (
                  <div
                    key={l.id}
                    onClick={() => setSelectedLayerId(l.id)}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '4px 6px',
                      borderRadius: 4,
                      cursor: 'pointer',
                      fontSize: 12,
                      background: l.id === selectedLayerId ? 'rgba(99,102,241,0.28)' : 'rgba(255,255,255,0.03)',
                    }}
                  >
                    <span>{l.label}</span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          duplicateLayer(l);
                        }}
                        title="ทำสำเนา"
                      >
                        <Copy size={12} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteLayer(l.id);
                        }}
                        title="ลบ"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {selectedLayer && (
              <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border-subtle)', fontSize: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div>
                  ตำแหน่ง: X={selectedLayer.x}, Y={selectedLayer.y}
                </div>
                <label>
                  หมุน ({selectedLayer.rotation}°)
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={selectedLayer.rotation}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setLayers((prev) => prev.map((l) => (l.id === selectedLayer.id ? { ...l, rotation: v } : l)));
                    }}
                    style={{ width: '100%' }}
                  />
                </label>
                <label>
                  ขนาด ({selectedLayer.scaleX.toFixed(2)}x)
                  <input
                    type="range"
                    min={0.4}
                    max={2.2}
                    step={0.05}
                    value={selectedLayer.scaleX}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setLayers((prev) =>
                        prev.map((l) => (l.id === selectedLayer.id ? { ...l, scaleX: v, scaleY: v } : l))
                      );
                    }}
                    style={{ width: '100%' }}
                  />
                </label>
              </div>
            )}

            {selectedObj && (
              <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border-subtle)', fontSize: 12 }}>
                <div>แก้ไขวัตถุที่ตรวจจับ: {selectedObj.label}</div>
                <select
                  className="input"
                  value={selectedObj.type}
                  onChange={(e) => {
                    const nextType = e.target.value as ObjType;
                    setObjects((prev) =>
                      prev.map((o) => {
                        if (o.id !== selectedObj.id) return o;
                        const rects = computeRects(nextType, o.bbox.x, o.bbox.y, o.bbox.w, o.bbox.h);
                        return { ...o, type: nextType, label: TYPE_LABELS[nextType], ...rects };
                      })
                    );
                  }}
                  style={{ width: '100%', marginTop: 4 }}
                >
                  {Object.entries(TYPE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Confirmation Gate & Build */}
          <div className="card" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, cursor: 'pointer' }}>
              <input
                type="checkbox"
                data-testid="smart2d-confirm-checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              <span>ยืนยันกรอบพื้นที่เดินได้ / Collider / Occlusion แล้ว</span>
            </label>
            <button
              type="button"
              className="btn btn-primary"
              data-testid="smart2d-btn-build"
              disabled={!confirmed || !currentBgBase64 || busy}
              onClick={handleConfirmAndBuild}
            >
              <CheckCircle2 size={15} /> ยืนยันและสร้างฉาก 2D
            </button>
            {builtReady && (
              <button
                type="button"
                className="btn"
                data-testid="smart2d-btn-play"
                style={{ background: '#16A34A', color: '#fff' }}
                onClick={() => setScreen('game-editor')}
              >
                <Play size={15} /> เปิดใน Editor / Play Mode ทันที
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
