import { useEffect, useMemo, useRef, useState } from 'react';
import { Gamepad2, Pause, Play, RotateCcw, Square, Volume2, VolumeX } from 'lucide-react';
import type { SceneDefinition } from '../../shared/schema/projectSchema.js';
import type { NearbyNpcInfo } from './runtimeRules.js';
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

  const [activeSceneId, setActiveSceneId] = useState(scene.id);
  const [spawnName, setSpawnName] = useState<string | undefined>(undefined);
  const [carryState, setCarryState] = useState<{ score?: number; hp?: number; maxHp?: number; defeatedEnemies?: number } | undefined>(undefined);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [showTouchPad, setShowTouchPad] = useState(false);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [activeNpc, setActiveNpc] = useState<NearbyNpcInfo | null>(null);
  const [npcLineIdx, setNpcLineIdx] = useState(0);

  const currentScene = useMemo(() => {
    if (!activeProject) return scene;
    return activeProject.scenes.find((s) => s.id === activeSceneId) ?? scene;
  }, [activeProject, activeSceneId, scene]);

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
      defeatedEnemies: 0,
      totalEnemies: 0,
      bossHp: null,
      bossMaxHp: null,
      bossTitle: '',
      nearbyNpc: null,
      activeSceneId: scene.id,
      activeSceneName: scene.name,
      endMessage: '',
    },
  });

  useEffect(() => {
    setActiveSceneId(scene.id);
    setSpawnName(undefined);
    setCarryState(undefined);
  }, [scene.id]);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const ctrl = new Phaser2DRuntimeController();
    controllerRef.current = ctrl;
    ctrl.setMuted(muted);
    setPaused(false);
    setRuntimeError(null);
    setActiveNpc(null);

    ctrl.mount(
      el,
      currentScene,
      {
        onTelemetry: (t) => {
          setTelemetry(t);
          setCarryState({
            score: t.state.score,
            hp: t.state.hp,
            maxHp: t.state.maxHp,
            defeatedEnemies: t.state.defeatedEnemies,
          });
        },
        onError: (msg) => setRuntimeError(msg),
        onNpcInteract: (npc) => {
          setActiveNpc(npc);
          setNpcLineIdx(0);
        },
        onPortalTransition: (targetSceneId, targetSpawnName) => {
          setTimeout(() => {
            setActiveSceneId(targetSceneId);
            setSpawnName(targetSpawnName);
          }, 40);
        },
      },
      { spawnName, carryState }
    );

    return () => {
      ctrl.destroy();
      controllerRef.current = null;
    };
  }, [currentScene, spawnName]);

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
    setActiveNpc(null);
    setCarryState(undefined);
    if (activeSceneId !== scene.id) {
      setActiveSceneId(scene.id);
      setSpawnName(undefined);
    } else {
      controllerRef.current?.restart();
    }
  };

  const handleToggleMute = () => {
    const next = controllerRef.current ? controllerRef.current.toggleMute() : !muted;
    setMuted(next);
  };

  const bindTouch = (key: 'left' | 'right' | 'up' | 'down' | 'jump' | 'attack' | 'interact') => ({
    onPointerDown: () => controllerRef.current?.setVirtualInput(key, true),
    onPointerUp: () => controllerRef.current?.setVirtualInput(key, false),
    onPointerLeave: () => controllerRef.current?.setVirtualInput(key, false),
    onPointerCancel: () => controllerRef.current?.setVirtualInput(key, false),
  });

  const bossPct =
    telemetry.state.bossMaxHp && telemetry.state.bossHp !== null
      ? Math.max(0, Math.min(100, Math.round((telemetry.state.bossHp / telemetry.state.bossMaxHp) * 100)))
      : null;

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
          <span className="badge" data-testid="runtime-scene-name">{telemetry.state.activeSceneName}</span>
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
            className="btn btn-sm"
            data-testid="btn-audio-mute"
            onClick={handleToggleMute}
            title={isTh ? 'เปิด/ปิดเสียง' : 'Mute / Unmute'}
          >
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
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
            {paused ? (isTh ? 'เล่นต่อ' : 'Resume') : isTh ? 'พัก' : 'Pause'}
          </button>
          <button type="button" className="btn btn-sm" data-testid="btn-restart-game" onClick={handleRestart}>
            <RotateCcw size={14} />
            {isTh ? 'เริ่มใหม่' : 'Restart'}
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

      <div style={{ position: 'relative', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <div ref={mountRef} style={{ width: '100%', height: '100%' }} />

        {/* Boss HP Bar */}
        {bossPct !== null && (
          <div
            data-testid="runtime-boss-bar"
            style={{
              position: 'absolute',
              top: 12,
              left: '50%',
              transform: 'translateX(-50%)',
              width: 'min(420px, 70%)',
              background: 'rgba(11,13,23,0.92)',
              border: '1px solid #A855F7',
              borderRadius: 10,
              padding: '6px 12px',
              zIndex: 12,
              pointerEvents: 'none',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
              <span>👑 {telemetry.state.bossTitle}</span>
              <span>{telemetry.state.bossHp}/{telemetry.state.bossMaxHp}</span>
            </div>
            <div style={{ height: 8, background: '#1E293B', borderRadius: 999, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${bossPct}%`, background: 'linear-gradient(90deg,#A855F7,#EF4444)' }} />
            </div>
          </div>
        )}

        {/* NPC proximity prompt */}
        {telemetry.state.nearbyNpc && !activeNpc && (
          <div
            data-testid="npc-interact-prompt"
            style={{
              position: 'absolute',
              bottom: 72,
              left: '50%',
              transform: 'translateX(-50%)',
              background: 'rgba(18,22,41,0.94)',
              border: '1px solid #22D3EE',
              color: '#E0F2FE',
              padding: '6px 14px',
              borderRadius: 999,
              fontSize: 13,
              fontWeight: 600,
              zIndex: 14,
            }}
          >
            กด [E] เพื่อคุยกับ {telemetry.state.nearbyNpc.speakerNameTh}
          </div>
        )}

        {/* NPC Dialogue Modal */}
        {activeNpc && (
          <div
            data-testid="npc-dialogue-modal"
            style={{
              position: 'absolute',
              bottom: 16,
              left: '50%',
              transform: 'translateX(-50%)',
              width: 'min(540px, 92%)',
              background: 'rgba(11,13,23,0.96)',
              border: '1px solid #22D3EE',
              borderRadius: 12,
              padding: '14px 16px',
              zIndex: 25,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <strong style={{ color: '#22D3EE', fontSize: 14 }}>{activeNpc.speakerNameTh}</strong>
              <button type="button" className="btn btn-sm" onClick={() => setActiveNpc(null)}>
                {isTh ? 'ปิด' : 'Close'}
              </button>
            </div>
            <p style={{ margin: '0 0 10px', fontSize: 13, lineHeight: 1.55 }}>
              {activeNpc.linesTh[npcLineIdx] ?? activeNpc.linesTh[0]}
            </p>
            {npcLineIdx < activeNpc.linesTh.length - 1 && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setNpcLineIdx((i) => i + 1)}>
                {isTh ? 'ถัดไป' : 'Next'}
              </button>
            )}
          </div>
        )}

        {(telemetry.state.status === 'won' || telemetry.state.status === 'lost') && (
          <div
            data-testid="runtime-end-overlay"
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(11, 13, 23, 0.78)',
              display: 'grid',
              placeItems: 'center',
              zIndex: 20,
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
            <div style={{ display: 'flex', gap: '6px', pointerEvents: 'auto' }}>
              <button type="button" className="btn" {...bindTouch('interact')}>E คุย</button>
              <button type="button" className="btn btn-danger" {...bindTouch('attack')}>⚔️ โจมตี</button>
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
