import { useEffect, useRef, useState } from 'react';
import { Camera, Gamepad2, Pause, Play, RotateCcw, Square } from 'lucide-react';
import type { SceneDefinition } from '../../shared/schema/projectSchema.js';
import { Three3DRuntimeController, type Telemetry3DRuntime } from './Three3DRuntime.js';
import { useStudio } from '../../core/state/StudioContext.js';
import { RuntimeModuleHud } from '../game-modules/RuntimeModuleHud.js';

interface Three3DPlayViewportProps {
  scene: SceneDefinition;
  locale: 'th' | 'en';
  onStop: () => void;
}

export function Three3DPlayViewport({ scene, locale, onStop }: Three3DPlayViewportProps) {
  const { activeProject } = useStudio();
  const isTh = locale === 'th';
  const mountRef = useRef<HTMLDivElement | null>(null);
  const ctrlRef = useRef<Three3DRuntimeController | null>(null);

  const [paused, setPaused] = useState(false);
  const [showTouchPad, setShowTouchPad] = useState(false);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<Telemetry3DRuntime>({
    fps: 60,
    frameTimeMs: 16.7,
    objects: scene.entities.length,
    triangles: 0,
    drawCalls: 0,
    rendererName: 'WebGL',
    playerPos: null,
    state: {
      status: 'running',
      score: 0,
      hp: 3,
      maxHp: 3,
      collectedRequired: 0,
      totalRequired: 0,
      defeatedEnemies: 0,
      bossHp: null,
      bossMaxHp: null,
      bossTitle: '',
      nearbyNpc: null,
      activeSceneId: scene.id,
      activeSceneName: scene.name,
      cameraMode: 'third_person',
      promptText: '',
      endMessage: '',
    },
  });

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const ctrl = new Three3DRuntimeController();
    ctrlRef.current = ctrl;
    setPaused(false);
    setRuntimeError(null);

    void ctrl.mount(el, scene, {
      onTelemetry: setTelemetry,
      onError: setRuntimeError,
    });

    return () => {
      ctrl.destroy();
      ctrlRef.current = null;
    };
  }, [scene]);

  const handlePauseResume = () => {
    const next = !paused;
    setPaused(next);
    ctrlRef.current?.setPaused(next);
  };

  const handleRestart = () => {
    if (!mountRef.current || !ctrlRef.current) return;
    setPaused(false);
    setRuntimeError(null);
    ctrlRef.current.restart(mountRef.current, scene, {
      onTelemetry: setTelemetry,
      onError: setRuntimeError,
    });
  };

  const bindTouch = (key: 'forward' | 'backward' | 'left' | 'right' | 'jump' | 'interact' | 'attack') => ({
    onPointerDown: () => ctrlRef.current?.setVirtualInput(key, true),
    onPointerUp: () => ctrlRef.current?.setVirtualInput(key, false),
    onPointerLeave: () => ctrlRef.current?.setVirtualInput(key, false),
    onPointerCancel: () => ctrlRef.current?.setVirtualInput(key, false),
  });

  return (
    <div
      data-testid="three-play-viewport"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: '420px',
        background: '#090C18',
        border: '1px solid var(--purple-primary)',
        borderRadius: '10px',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '6px 12px',
          background: 'var(--bg-elevated)',
          borderBottom: '1px solid var(--border-subtle)',
          gap: '8px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span className="badge badge-success" data-testid="runtime3d-status">
            {paused ? (isTh ? 'พักเกม (Paused)' : 'Paused') : isTh ? 'กำลังเล่น 3D' : 'Playing 3D'}
          </span>
          <span className="badge" data-testid="runtime3d-score">
            {isTh ? 'คะแนน' : 'Score'}: {telemetry.state.score}
          </span>
          <span className="badge">HP: {telemetry.state.hp}/{telemetry.state.maxHp}</span>
          <span className="badge badge-info" data-testid="runtime3d-fps">
            {telemetry.fps} FPS • {telemetry.frameTimeMs}ms • {telemetry.triangles}Δ • VRAM: N/A
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            className="btn btn-sm"
            data-testid="btn-3d-camera-cycle"
            onClick={() => ctrlRef.current?.cycleCameraMode()}
            title="สลับมุมกล้อง (V)"
          >
            <Camera size={14} />
            {telemetry.state.cameraMode}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${showTouchPad ? 'btn-primary' : ''}`}
            data-testid="btn-3d-touch-toggle"
            onClick={() => setShowTouchPad((v) => !v)}
          >
            <Gamepad2 size={14} />
            Touch
          </button>
          <button
            type="button"
            className="btn btn-sm"
            data-testid={paused ? 'btn-3d-resume' : 'btn-3d-pause'}
            onClick={handlePauseResume}
          >
            {paused ? <Play size={14} /> : <Pause size={14} />}
            {paused ? 'Resume' : 'Pause'}
          </button>
          <button type="button" className="btn btn-sm" data-testid="btn-3d-restart" onClick={handleRestart}>
            <RotateCcw size={14} />
            Restart
          </button>
          <button type="button" className="btn btn-danger btn-sm" data-testid="btn-3d-stop" onClick={onStop}>
            <Square size={14} />
            Stop
          </button>
        </div>
      </div>

      {runtimeError && (
        <div style={{ padding: '8px 12px', background: 'rgba(239,68,68,0.2)', color: '#FCA5A5', fontSize: '12px' }}>
          3D Runtime Error: {runtimeError}
        </div>
      )}

      <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        <div ref={mountRef} style={{ width: '100%', height: '100%' }} />

        {telemetry.state.promptText && (
          <div
            style={{
              position: 'absolute',
              bottom: '20px',
              left: '50%',
              transform: 'translateX(-50%)',
              background: 'rgba(18, 22, 41, 0.9)',
              border: '1px solid var(--blue-neon)',
              borderRadius: '999px',
              padding: '6px 16px',
              fontSize: '13px',
              fontWeight: 600,
              pointerEvents: 'none',
            }}
          >
            {telemetry.state.promptText}
          </div>
        )}

        {(telemetry.state.status === 'won' || telemetry.state.status === 'lost') && (
          <div
            data-testid="runtime3d-end-overlay"
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(11,13,23,0.8)',
              display: 'grid',
              placeItems: 'center',
              zIndex: 10,
            }}
          >
            <div className="card" style={{ textAlign: 'center', maxWidth: '380px', borderColor: 'var(--purple-primary)' }}>
              <h2 style={{ marginTop: 0 }}>{telemetry.state.status === 'won' ? 'ผ่านด่าน 3D สำเร็จ!' : 'เกมจบลง'}</h2>
              <p style={{ color: 'var(--text-secondary)' }}>{telemetry.state.endMessage}</p>
              <p style={{ fontWeight: 700 }}>คะแนนรวม: {telemetry.state.score}</p>
              <div style={{ display: 'flex', justifyContent: 'center', gap: '8px' }}>
                <button className="btn btn-primary" onClick={handleRestart}>เล่นอีกครั้ง</button>
                <button className="btn" onClick={onStop}>กลับสู่ Editor</button>
              </div>
            </div>
          </div>
        )}

        {showTouchPad && (
          <div
            data-testid="virtual-touch-pad-3d"
            style={{
              position: 'absolute',
              bottom: '16px',
              left: '16px',
              right: '16px',
              display: 'flex',
              justifyContent: 'space-between',
              pointerEvents: 'none',
              zIndex: 8,
            }}
          >
            <div style={{ display: 'flex', gap: '6px', pointerEvents: 'auto' }}>
              <button type="button" className="btn" {...bindTouch('left')}>◀</button>
              <button type="button" className="btn" {...bindTouch('forward')}>▲</button>
              <button type="button" className="btn" {...bindTouch('backward')}>▼</button>
              <button type="button" className="btn" {...bindTouch('right')}>▶</button>
            </div>
            <div style={{ display: 'flex', gap: '8px', pointerEvents: 'auto' }}>
              <button type="button" className="btn" {...bindTouch('interact')}>ขุด / โต้ตอบ (E)</button>
              <button type="button" className="btn btn-primary" {...bindTouch('jump')}>JUMP</button>
            </div>
          </div>
        )}
        {activeProject && (
          <RuntimeModuleHud
            project={activeProject}
            liveScore={telemetry?.state.score}
            liveHp={telemetry?.state.hp}
            liveMaxHp={telemetry?.state.maxHp}
          />
        )}
      </div>
    </div>
  );
}
