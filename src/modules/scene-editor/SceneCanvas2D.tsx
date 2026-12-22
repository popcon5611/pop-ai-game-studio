import React, { useEffect, useRef, useState } from 'react';
import type { AssetReference, SceneDefinition, SceneEntity } from '../../shared/schema/projectSchema.js';

export type EditorTool = 'select' | 'rotate' | 'scale' | 'pan';

interface SceneCanvas2DProps {
  scene: SceneDefinition;
  selectedEntityId: string | null;
  tool: EditorTool;
  zoom: number;
  pan: { x: number; y: number };
  onPanChange: (next: { x: number; y: number }) => void;
  onZoomChange: (next: number) => void;
  onSelectEntity: (id: string | null) => void;
  onBeginDragMutation: () => void;
  onMutateEntity: (id: string, patch: Partial<SceneEntity>) => void;
  onDropAsset: (asset: AssetReference, worldX: number, worldY: number) => void;
}

type DragState =
  | { mode: 'pan'; startClientX: number; startClientY: number; startPanX: number; startPanY: number }
  | {
      mode: 'move';
      entityId: string;
      startWorldX: number;
      startWorldY: number;
      origX: number;
      origY: number;
    }
  | {
      mode: 'scale';
      entityId: string;
      startWorldX: number;
      startWorldY: number;
      origScaleX: number;
      origScaleY: number;
      origW: number;
      origH: number;
    }
  | {
      mode: 'rotate';
      entityId: string;
      centerWorldX: number;
      centerWorldY: number;
    };

export function SceneCanvas2D({
  scene,
  selectedEntityId,
  tool,
  zoom,
  pan,
  onPanChange,
  onZoomChange,
  onSelectEntity,
  onBeginDragMutation,
  onMutateEntity,
  onDropAsset,
}: SceneCanvas2DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const [imgTick, setImgTick] = useState(0);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 780, height: 480 });

  // Resize observer so canvas uses maximum available space cleanly
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 100 && rect.height > 100) {
        setCanvasSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Preload textures referenced in scene
  useEffect(() => {
    for (const ent of scene.entities) {
      const url = ent.components.spriteRenderer?.textureUrl;
      if (!url || imgCacheRef.current.has(url)) continue;
      const img = new Image();
      img.onload = () => setImgTick((t) => t + 1);
      img.src = url;
      imgCacheRef.current.set(url, img);
    }
  }, [scene.entities]);

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - pan.x) / zoom,
      y: (sy - pan.y) / zoom,
    };
  };

  // Render scene onto HTML5 Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = canvasSize;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#090C18';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(pan.x, pan.y);
    ctx.scale(zoom, zoom);

    // World Bounds Backdrop
    ctx.fillStyle = scene.backgroundColor || '#121629';
    ctx.fillRect(0, 0, scene.worldWidth, scene.worldHeight);

    // Optional V0.4 2D Tilemap Layer
    if (scene.tilemap2d && scene.tilemap2d.tiles.length > 0) {
      const TILE_PALETTE: Record<string, string> = {
        grass: '#15803D',
        dirt: '#78350F',
        stone: '#475569',
        water: '#0284C7',
        path: '#B45309',
        bridge: '#92400E',
      };
      const { cols, tileSize, tiles } = scene.tilemap2d;
      for (let i = 0; i < tiles.length; i++) {
        const t = tiles[i];
        if (!t || t === 'empty') continue;
        ctx.fillStyle = TILE_PALETTE[t] ?? '#1E293B';
        const c = i % cols;
        const r = Math.floor(i / cols);
        ctx.fillRect(c * tileSize, r * tileSize, tileSize, tileSize);
      }
    }

    ctx.strokeStyle = '#3B82F6';
    ctx.lineWidth = 2 / zoom;
    ctx.strokeRect(0, 0, scene.worldWidth, scene.worldHeight);

    const groupMap = new Map(scene.groups.map((g) => [g.id, g]));
    const visibleEntities = [...scene.entities]
      .filter((e) => {
        if (!e.visible) return false;
        if (e.groupId && groupMap.get(e.groupId)?.visible === false) return false;
        return true;
      })
      .sort((a, b) => a.zIndex - b.zIndex);

    for (const ent of visibleEntities) {
      const w = ent.width * (ent.scale.x || 1);
      const h = ent.height * (ent.scale.y || 1);
      const sr = ent.components.spriteRenderer;
      const tr = ent.components.textRenderer;

      ctx.save();
      ctx.translate(ent.position.x, ent.position.y);
      ctx.rotate(((ent.rotation.z || 0) * Math.PI) / 180);
      ctx.globalAlpha = sr?.opacity ?? 1;

      if (tr && ent.kind === 'text') {
        ctx.fillStyle = tr.color || '#F8FAFC';
        ctx.font = `600 ${tr.fontSize || 18}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tr.text || ent.name, 0, 0);
      } else if (sr?.textureUrl) {
        const img = imgCacheRef.current.get(sr.textureUrl);
        if (img && img.complete && img.naturalWidth > 0) {
          if (sr.tileRepeat) {
            const pattern = ctx.createPattern(img, 'repeat');
            if (pattern) {
              ctx.fillStyle = pattern;
              ctx.fillRect(-w / 2, -h / 2, w, h);
            }
          } else if (sr.isSpriteSheet && sr.frameWidth && sr.frameHeight) {
            ctx.drawImage(img, 0, 0, sr.frameWidth, sr.frameHeight, -w / 2, -h / 2, w, h);
          } else {
            ctx.drawImage(img, -w / 2, -h / 2, w, h);
          }
        } else {
          ctx.fillStyle = ent.color;
          ctx.fillRect(-w / 2, -h / 2, w, h);
        }
      } else {
        const isAutoCol = !sr?.textureUrl && Boolean(ent.components.collider && !ent.components.collider.isTrigger);
        ctx.fillStyle = isAutoCol ? 'rgba(239,68,68,0.18)' : `${ent.color}55`;
        ctx.strokeStyle = isAutoCol ? 'rgba(239,68,68,0.65)' : ent.color;
        ctx.lineWidth = 2 / zoom;
        if (isAutoCol) ctx.setLineDash([6 / zoom, 4 / zoom]);
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.strokeRect(-w / 2, -h / 2, w, h);
        if (isAutoCol) {
          ctx.setLineDash([]);
          ctx.fillStyle = 'rgba(252,165,165,0.85)';
          ctx.font = `600 ${Math.max(9, Math.round(10 / zoom))}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('COL', 0, 0);
        }
      }

      // 2.5D Depth Occluder lower-35% footprint collider overlay
      if (
        scene.dimension === '2.5D' &&
        ent.kind !== 'player' &&
        (ent.properties?.ySort === true || ent.tag === 'DepthOccluder') &&
        ent.components.collider &&
        !ent.components.collider.isTrigger
      ) {
        const footW = ent.components.collider.width ?? w * 0.7;
        const footH = Math.max(10, h * 0.35);
        ctx.save();
        ctx.strokeStyle = 'rgba(245,158,11,0.8)';
        ctx.fillStyle = 'rgba(245,158,11,0.16)';
        ctx.lineWidth = 1.5 / zoom;
        ctx.setLineDash([4 / zoom, 3 / zoom]);
        ctx.fillRect(-footW / 2, h / 2 - footH, footW, footH);
        ctx.strokeRect(-footW / 2, h / 2 - footH, footW, footH);
        ctx.restore();
      }

      if (ent.id === selectedEntityId) {
        ctx.strokeStyle = '#F8FAFC';
        ctx.lineWidth = 2 / zoom;
        ctx.strokeRect(-w / 2 - 2, -h / 2 - 2, w + 4, h + 4);

        // Resize corner handle (bottom-right)
        ctx.fillStyle = '#22D3EE';
        ctx.fillRect(w / 2 - 5 / zoom, h / 2 - 5 / zoom, 10 / zoom, 10 / zoom);

        // Rotate handle (top-center)
        ctx.strokeStyle = '#C084FC';
        ctx.beginPath();
        ctx.moveTo(0, -h / 2 - 2);
        ctx.lineTo(0, -h / 2 - 20 / zoom);
        ctx.stroke();
        ctx.fillStyle = '#A855F7';
        ctx.beginPath();
        ctx.arc(0, -h / 2 - 22 / zoom, 6 / zoom, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Optional Grid Overlay (Standard 2D OR Isometric Diamond Grid for 2.5D)
    if (scene.showGrid && scene.gridSize >= 8) {
      if (scene.dimension === '2.5D') {
        const step = Math.max(24, scene.gridSize * 2);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
        ctx.lineWidth = 1 / zoom;
        ctx.beginPath();
        for (let sx = -scene.worldHeight * 2; sx <= scene.worldWidth + scene.worldHeight * 2; sx += step) {
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx + scene.worldHeight * 2, scene.worldHeight);
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx - scene.worldHeight * 2, scene.worldHeight);
        }
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.lineWidth = 1 / zoom;
        for (let gx = 0; gx <= scene.worldWidth; gx += scene.gridSize) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, scene.worldHeight);
          ctx.stroke();
        }
        for (let gy = 0; gy <= scene.worldHeight; gy += scene.gridSize) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(scene.worldWidth, gy);
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }, [canvasSize, imgTick, pan.x, pan.y, scene, selectedEntityId, zoom]);

  const hitTestEntity = (wx: number, wy: number): SceneEntity | null => {
    const groupMap = new Map(scene.groups.map((g) => [g.id, g]));
    const sortedTopDown = [...scene.entities]
      .filter((e) => {
        if (!e.visible) return false;
        if (e.groupId && groupMap.get(e.groupId)?.visible === false) return false;
        return true;
      })
      .sort((a, b) => b.zIndex - a.zIndex);

    for (const ent of sortedTopDown) {
      const w = ent.width * (ent.scale.x || 1);
      const h = ent.height * (ent.scale.y || 1);
      if (
        wx >= ent.position.x - w / 2 &&
        wx <= ent.position.x + w / 2 &&
        wy >= ent.position.y - h / 2 &&
        wy <= ent.position.y + h / 2
      ) {
        return ent;
      }
    }
    return null;
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (tool === 'pan' || e.button === 1) {
      setDragState({
        mode: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
      });
      return;
    }

    const { x: wx, y: wy } = screenToWorld(e.clientX, e.clientY);

    // Check selected entity handles first
    const currentSelected = scene.entities.find((ent) => ent.id === selectedEntityId);
    if (currentSelected && !currentSelected.locked) {
      const w = currentSelected.width * (currentSelected.scale.x || 1);
      const h = currentSelected.height * (currentSelected.scale.y || 1);
      const rx = currentSelected.position.x + w / 2;
      const ry = currentSelected.position.y + h / 2;
      if (Math.hypot(wx - rx, wy - ry) <= 14 / zoom || tool === 'scale') {
        if (Math.hypot(wx - rx, wy - ry) <= 14 / zoom) {
          onBeginDragMutation();
          setDragState({
            mode: 'scale',
            entityId: currentSelected.id,
            startWorldX: wx,
            startWorldY: wy,
            origScaleX: currentSelected.scale.x || 1,
            origScaleY: currentSelected.scale.y || 1,
            origW: currentSelected.width,
            origH: currentSelected.height,
          });
          return;
        }
      }

      const rotX = currentSelected.position.x;
      const rotY = currentSelected.position.y - h / 2 - 22 / zoom;
      if (Math.hypot(wx - rotX, wy - rotY) <= 14 / zoom) {
        onBeginDragMutation();
        setDragState({
          mode: 'rotate',
          entityId: currentSelected.id,
          centerWorldX: currentSelected.position.x,
          centerWorldY: currentSelected.position.y,
        });
        return;
      }
    }

    const hit = hitTestEntity(wx, wy);
    onSelectEntity(hit?.id ?? null);
    if (!hit) return;

    const grpLocked = hit.groupId ? scene.groups.find((g) => g.id === hit.groupId)?.locked : false;
    if (hit.locked || grpLocked) return;

    onBeginDragMutation();
    if (tool === 'rotate') {
      setDragState({
        mode: 'rotate',
        entityId: hit.id,
        centerWorldX: hit.position.x,
        centerWorldY: hit.position.y,
      });
    } else if (tool === 'scale') {
      setDragState({
        mode: 'scale',
        entityId: hit.id,
        startWorldX: wx,
        startWorldY: wy,
        origScaleX: hit.scale.x || 1,
        origScaleY: hit.scale.y || 1,
        origW: hit.width,
        origH: hit.height,
      });
    } else {
      setDragState({
        mode: 'move',
        entityId: hit.id,
        startWorldX: wx,
        startWorldY: wy,
        origX: hit.position.x,
        origY: hit.position.y,
      });
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!dragState) return;
    if (dragState.mode === 'pan') {
      onPanChange({
        x: dragState.startPanX + (e.clientX - dragState.startClientX),
        y: dragState.startPanY + (e.clientY - dragState.startClientY),
      });
      return;
    }

    const { x: wx, y: wy } = screenToWorld(e.clientX, e.clientY);
    if (dragState.mode === 'move') {
      let nx = dragState.origX + (wx - dragState.startWorldX);
      let ny = dragState.origY + (wy - dragState.startWorldY);
      if (scene.snapToGrid && scene.gridSize > 0) {
        nx = Math.round(nx / scene.gridSize) * scene.gridSize;
        ny = Math.round(ny / scene.gridSize) * scene.gridSize;
      }
      onMutateEntity(dragState.entityId, {
        position: { x: Math.round(nx), y: Math.round(ny), z: 0 },
      });
    } else if (dragState.mode === 'scale') {
      const dx = (wx - dragState.startWorldX) / Math.max(16, dragState.origW);
      const dy = (wy - dragState.startWorldY) / Math.max(16, dragState.origH);
      onMutateEntity(dragState.entityId, {
        scale: {
          x: Number(Math.max(0.2, dragState.origScaleX + dx).toFixed(2)),
          y: Number(Math.max(0.2, dragState.origScaleY + dy).toFixed(2)),
          z: 1,
        },
      });
    } else if (dragState.mode === 'rotate') {
      const angle =
        (Math.atan2(wy - dragState.centerWorldY, wx - dragState.centerWorldX) * 180) / Math.PI + 90;
      onMutateEntity(dragState.entityId, {
        rotation: { x: 0, y: 0, z: Math.round(angle) },
      });
    }
  };

  const handleMouseUp = () => setDragState(null);

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    onZoomChange(Number(Math.min(2.5, Math.max(0.25, zoom + delta)).toFixed(2)));
  };

  const handleDrop = (e: React.DragEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const raw = e.dataTransfer.getData('application/x-pop-asset');
    if (!raw) return;
    try {
      const asset = JSON.parse(raw) as AssetReference;
      const { x, y } = screenToWorld(e.clientX, e.clientY);
      const sx = scene.snapToGrid ? Math.round(x / scene.gridSize) * scene.gridSize : Math.round(x);
      const sy = scene.snapToGrid ? Math.round(y / scene.gridSize) * scene.gridSize : Math.round(y);
      onDropAsset(asset, sx, sy);
    } catch {
      // ignore invalid drag payload
    }
  };

  return (
    <div
      ref={containerRef}
      style={{
        flex: 1,
        minHeight: 0,
        position: 'relative',
        overflow: 'hidden',
        background: '#090C18',
      }}
    >
      <canvas
        ref={canvasRef}
        data-testid="scene-canvas-2d"
        width={canvasSize.width}
        height={canvasSize.height}
        style={{
          display: 'block',
          width: '100%',
          height: '100%',
          cursor: tool === 'pan' ? 'grab' : 'crosshair',
        }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleDrop}
      />
    </div>
  );
}
