import { useEffect, useRef, useState } from 'react';
import { Gamepad2, Pause, Play, RotateCcw, Square } from 'lucide-react';
import type { SceneDefinition } from '../../shared/schema/projectSchema.js';
import { Phaser2DRuntimeController, type RuntimeTelemetry } from './Phaser2DRuntime.js';
import { useStudio } from '../../core/state/StudioContext.js';
import { RuntimeModuleHud } from '../game-modules/RuntimeModuleHud.js';

interface PhaserPlayViewportProps {
  scene: SceneDefinition;
  locale: 'th' | 'en';
  onStop: () => void;
}

export function PhaserPlayViewport({ scene, locale, onStop }: PhaserPlayViewportProps) {
  const { activeProject } = useStudio();
  const isTh = locale === 'th';
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<Phaser2DRuntimeController | null>(null);

  const [paused, setPaused] = useState(false);
  const [showTouchPad, setShowTouchPad] = useState(false);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<RuntimeTelemetry>({
    fps: 60,
    frameTimeMs: 16.7,
    entityCount: scene.entities.length,
    playerPos: null,
    state: {
      status: 'running',
      score: 0,
      hp: 3,
      maxHp: 3,
      collectedRequired: 0,
      totalRequired: 0,
      collectedTotal: 0,
      endMessage: '',
    },
  });

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const ctrl = new Phaser2DRuntimeController();
    controllerRef.current = ctrl;
    setPaused(false);
    setRuntimeError(null);

    ctrl.mount(el, scene, {
      onTelemetry: (t) => setTelemetry(t),
      onError: (msg) => setRuntimeError(msg),
    });

    return () => {
      ctrl.destroy();
      controllerRef.current = null;
    };
  }, [scene]);

  const handlePauseResume = () => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    if (paused) {
      ctrl.resume();
      setPaused(false);
    } else {
      ctrl.pause();
      setPaused(true);
    }
  };

  const handleRestart = () => {
    setPaused(false);
    setRuntimeError(null);
    controllerRef.current?.restart();
  };

  const bindTouch = (key: 'left' | 'right' | 'up' | 'down' | 'jump') => ({
    onPointerDown: () => controllerRef.current?.setVirtualInput(key, true),
    onPointerUp: () => controllerRef.current?.setVirtualInput(key, false),
    onPointerLeave: () => controllerRef.current?.setVirtualInput(key, false),
    onPointerCancel: () => controllerRef.current?.setVirtualInput(key, false),
  });

  return (
    <div
      data-testid="phaser-play-viewport"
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
      {/* Compact Play Control Bar (never covers playfield) */}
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
          <span className="badge badge-success" data-testid="runtime-status-badge">
            {paused ? (isTh ? 'พักเกม (Paused)' : 'Paused') : isTh ? 'กำลังเล่น (Playing)' : 'Playing'}
          </span>
          <span className="badge" data-testid="runtime-score">
            {isTh ? 'คะแนน' : 'Score'}: {telemetry.state.score}
          </span>
          <span className="badge" data-testid="runtime-hp">
            HP: {telemetry.state.hp}/{telemetry.state.maxHp}
          </span>
          <span className="badge badge-info" data-testid="runtime-fps">
            {telemetry.fps} FPS • {telemetry.frameTimeMs} ms
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            className={`btn btn-sm ${showTouchPad ? 'btn-primary' : ''}`}
            data-testid="btn-toggle-touchpad"
            onClick={() => setShowTouchPad((v) => !v)}
            title={isTh ? 'เปิด/ปิดปุ่มสัมผัสสำหรับมือถือ' : 'Toggle Touch Controls'}
          >
            <Gamepad2 size={14} />
            Touch
          </button>

          <button
            type="button"
            className="btn btn-sm"
            data-testid={paused ? 'btn-resume-game' : 'btn-pause-game'}
            onClick={handlePauseResume}
          >
            {paused ? <Play size={14} /> : <Pause size={14} />}
            {paused ? (isTh ? 'เล่นต่อ (Resume)' : 'Resume') : isTh ? 'พัก (Pause)' : 'Pause'}
          </button>

          <button type="button" className="btn btn-sm" data-testid="btn-restart-game" onClick={handleRestart}>
            <RotateCcw size={14} />
            {isTh ? 'เริ่มใหม่ (Restart)' : 'Restart'}
          </button>

          <button type="button" className="btn btn-danger btn-sm" data-testid="btn-stop-game" onClick={onStop}>
            <Square size={14} />
            {isTh ? 'หยุด (Stop)' : 'Stop'}
          </button>
        </div>
      </div>

      {runtimeError && (
        <div
          data-testid="runtime-error-banner"
          style={{ padding: '8px 12px', background: 'rgba(239,68,68,0.2)', color: '#FCA5A5', fontSize: '12px' }}
        >
          Runtime Error: {runtimeError}
        </div>
      )}

      {/* Phaser Canvas Mount */}
      <div style={{ position: 'relative', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <div ref={mountRef} style={{ width: '100%', height: '100%' }} />

        {(telemetry.state.status === 'won' || telemetry.state.status === 'lost') && (
          <div
            data-testid="runtime-end-overlay"
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(11, 13, 23, 0.78)',
              display: 'grid',
              placeItems: 'center',
              zIndex: 10,
            }}
          >
            <div className="card" style={{ textAlign: 'center', maxWidth: '380px', borderColor: 'var(--purple-primary)' }}>
              <h2 style={{ marginTop: 0 }}>
                {telemetry.state.status === 'won'
                  ? isTh ? 'ผ่านด่านสำเร็จ!' : 'Victory!'
                  : isTh ? 'เกมจบลง' : 'Game Over'}
              </h2>
              <p style={{ color: 'var(--text-secondary)' }}>{telemetry.state.endMessage}</p>
              <p style={{ fontWeight: 700 }}>
                {isTh ? 'คะแนนรวม' : 'Total Score'}: {telemetry.state.score}
              </p>
              <div style={{ display: 'flex', justifyContent: 'center', gap: '8px' }}>
                <button className="btn btn-primary" onClick={handleRestart}>
                  <RotateCcw size={14} />
                  {isTh ? 'เล่นอีกครั้ง' : 'Play Again'}
                </button>
                <button className="btn" onClick={onStop}>
                  {isTh ? 'กลับสู่ Editor' : 'Back to Editor'}
                </button>
              </div>
            </div>
          </div>
        )}

        {showTouchPad && (
          <div
            data-testid="virtual-touch-pad"
            style={{
              position: 'absolute',
              bottom: '14px',
              left: '14px',
              right: '14px',
              display: 'flex',
              justifyContent: 'space-between',
              pointerEvents: 'none',
              zIndex: 8,
            }}
          >
            <div style={{ display: 'flex', gap: '6px', pointerEvents: 'auto' }}>
              <button type="button" className="btn" {...bindTouch('left')}>◀</button>
              <button type="button" className="btn" {...bindTouch('up')}>▲</button>
              <button type="button" className="btn" {...bindTouch('down')}>▼</button>
              <button type="button" className="btn" {...bindTouch('right')}>▶</button>
            </div>
            <div style={{ pointerEvents: 'auto' }}>
              <button type="button" className="btn btn-primary" {...bindTouch('jump')}>
                JUMP
              </button>
            </div>
          </div>
        )}
        {activeProject && <RuntimeModuleHud project={activeProject} />}
      </div>
    </div>
  );
}
