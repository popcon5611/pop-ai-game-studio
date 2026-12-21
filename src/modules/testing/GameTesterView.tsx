import { Suspense, lazy, useEffect, useState } from 'react';
import { Activity, Play, ShieldCheck, Users } from 'lucide-react';
import type { DiagnosticCheck } from '../../shared/types/api.js';
import { StudioBridge } from '../../core/bridge/StudioBridge.js';
import { useStudio } from '../../core/state/StudioContext.js';

const PhaserPlayViewport = lazy(() =>
  import('../game-runtime/PhaserPlayViewport.js').then((m) => ({ default: m.PhaserPlayViewport }))
);
const Three3DPlayViewport = lazy(() =>
  import('../game-runtime/Three3DPlayViewport.js').then((m) => ({ default: m.Three3DPlayViewport }))
);

export function GameTesterView() {
  const { activeProject, settings, health, refreshHealth, showToast, setScreen } = useStudio();
  const isTh = settings.locale === 'th';
  const [checks, setChecks] = useState<DiagnosticCheck[]>([]);
  const [running, setRunning] = useState(false);
  const [playing, setPlaying] = useState(false);

  // V0.8 Local Co-op Room state
  const [mpName, setMpName] = useState('Player');
  const [mpJoinCode, setMpJoinCode] = useState('');
  const [mpToken, setMpToken] = useState('');
  const [mpSnapshot, setMpSnapshot] = useState<{
    roomId: string;
    roomCode: string;
    players: Array<{ playerId: string; displayName: string; x: number; y: number; score: number; color: string }>;
    coins: Array<{ coinId: string; x: number; y: number; collectedBy: string | null }>;
  } | null>(null);

  useEffect(() => {
    if (!mpSnapshot || !mpToken) return;
    const timer = setInterval(async () => {
      try {
        const snap = await StudioBridge.mpGetState(mpSnapshot.roomId, mpToken);
        setMpSnapshot(snap);
      } catch {
        setMpSnapshot(null);
        setMpToken('');
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [mpSnapshot?.roomId, mpToken]);

  const activeScene = activeProject
    ? activeProject.scenes.find((s) => s.id === activeProject.activeSceneId) ?? activeProject.scenes[0]
    : null;

  const runSelfCheck = async () => {
    setRunning(true);
    try {
      const result = await StudioBridge.runSelfCheck();
      setChecks(result);
      await refreshHealth();
      showToast('success', isTh ? 'ตรวจสอบระบบ Foundation เสร็จสิ้น' : 'Foundation self-check completed');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Self-check failed');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', height: '100%' }}>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '20px' }}>
            {isTh ? 'Game Tester — ทดลองเล่น 2D/3D & ตรวจสอบระบบ' : 'Game Tester & Diagnostics'}
          </h2>
          <div style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>
            {activeProject && activeScene
              ? isTh
                ? `โปรเจกต์ที่เปิดอยู่: ${activeProject.name} (${activeScene.dimension}) — กด Play เพื่อทดลองเล่นทันที`
                : `Active project: ${activeProject.name} (${activeScene.dimension})`
              : isTh
              ? 'เปิดโปรเจกต์ 2D หรือ 3D เพื่อทดลองเล่นเกม หรือรัน Foundation Self-Check ด้านล่าง'
              : 'Open a 2D or 3D project to playtest or run Foundation Self-Check.'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          {(activeScene?.dimension === '2D' || activeScene?.dimension === '3D') && !playing && (
            <button className="btn btn-primary" data-testid="btn-tester-play" onClick={() => setPlaying(true)}>
              <Play size={15} />
              {isTh ? `ทดลองเล่นเกม ${activeScene.dimension} (Play)` : `Play ${activeScene.dimension} Game`}
            </button>
          )}
          {!activeProject && (
            <button className="btn" onClick={() => setScreen('projects')}>
              {isTh ? 'เลือกโปรเจกต์' : 'Select Project'}
            </button>
          )}
          <button className="btn" data-testid="btn-run-self-check" disabled={running} onClick={() => void runSelfCheck()}>
            <ShieldCheck size={15} />
            {running ? (isTh ? 'กำลังตรวจ...' : 'Checking...') : isTh ? 'รัน Foundation Self-Check' : 'Run Self-Check'}
          </button>
        </div>
      </div>

      {playing && activeScene ? (
        <div style={{ flex: 1, minHeight: '420px' }}>
          <Suspense fallback={<div className="card">กำลังโหลดเอนจินทดลองเล่น...</div>}>
            {activeScene.dimension === '3D' ? (
              <Three3DPlayViewport scene={activeScene} locale={settings.locale} onStop={() => setPlaying(false)} />
            ) : (
              <PhaserPlayViewport scene={activeScene} locale={settings.locale} onStop={() => setPlaying(false)} />
            )}
          </Suspense>
        </div>
      ) : (
        <>
          {health && (
            <div className="grid-cards">
              <div className="card-elevated">
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Node.js Server Memory</div>
                <div style={{ fontSize: '20px', fontWeight: 700, marginTop: '4px' }}>{health.memory.rssMB} MB RSS</div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  Heap: {health.memory.heapUsedMB} / {health.memory.heapTotalMB} MB
                </div>
              </div>

              <div className="card-elevated">
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>SQLite Persistence</div>
                <div style={{ fontSize: '20px', fontWeight: 700, marginTop: '4px' }}>WAL ({health.sqlite.walMode})</div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  {health.sqlite.projectCount} Projects • {health.sqlite.backupCount} Backups
                </div>
              </div>

              <div className="card-elevated">
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Drive D: Storage</div>
                <div style={{ fontSize: '20px', fontWeight: 700, marginTop: '4px' }}>{health.disk.freeGB ?? '?'} GB Free</div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  Total: {health.disk.totalGB ?? '?'} GB ({health.disk.drive})
                </div>
              </div>
            </div>
          )}

          {checks.length > 0 && (
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}>
                <Activity size={16} color="var(--status-success)" />
                {isTh ? 'ผลการตรวจสอบระบบ Foundation' : 'Foundation Diagnostic Results'}
              </div>
              {checks.map((c) => (
                <div
                  key={c.id}
                  className="card-elevated"
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px' }}
                >
                  <div>
                    <div style={{ fontWeight: 600 }}>{isTh ? c.nameTh : c.nameEn}</div>
                    <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{c.detail}</div>
                  </div>
                  <span className={`badge ${c.status === 'PASS' ? 'badge-success' : 'badge-danger'}`}>
                    {c.status} ({c.durationMs}ms)
                  </span>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* V0.8 Host-Authoritative Local Co-op Multiplayer */}
      <div className="card" data-testid="local-mp-panel" style={{ marginTop: '14px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
          <div>
            <strong style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Users size={16} color="#22D3EE" /> Local Co-op Multiplayer (Loopback Host-Authoritative)
            </strong>
            <div style={{ fontSize: '12px', color: '#94A3B8' }}>
              เปิดห้องเล่นหลายคนในเครื่องเดียวกันแบบ Host-Authoritative (ไม่เปิดพอร์ตสาธารณะ)
            </div>
          </div>
          {!mpSnapshot ? (
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="text"
                className="input"
                value={mpName}
                onChange={(e) => setMpName(e.target.value)}
                placeholder="ชื่อผู้เล่น"
                style={{ width: '110px' }}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                data-testid="btn-mp-host"
                onClick={async () => {
                  try {
                    const res = await StudioBridge.mpCreateRoom(mpName || 'Host');
                    setMpToken(res.token);
                    setMpSnapshot(res.snapshot);
                    showToast('success', `สร้างห้องสำเร็จ รหัส: ${res.snapshot.roomCode}`);
                  } catch (err) {
                    showToast('error', err instanceof Error ? err.message : 'เปิดห้องไม่สำเร็จ');
                  }
                }}
              >
                เปิดห้อง (Host)
              </button>
              <input
                type="text"
                className="input"
                data-testid="input-mp-code"
                value={mpJoinCode}
                onChange={(e) => setMpJoinCode(e.target.value)}
                placeholder="รหัสห้อง"
                style={{ width: '95px' }}
              />
              <button
                type="button"
                className="btn btn-sm"
                data-testid="btn-mp-join"
                onClick={async () => {
                  try {
                    const res = await StudioBridge.mpJoinRoom(mpJoinCode, mpName || 'Guest');
                    setMpToken(res.token);
                    setMpSnapshot(res.snapshot);
                    showToast('success', `เข้าห้อง ${res.snapshot.roomCode} สำเร็จ`);
                  } catch (err) {
                    showToast('error', err instanceof Error ? err.message : 'เข้าห้องไม่สำเร็จ');
                  }
                }}
              >
                เข้าร่วม
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="badge badge-info" data-testid="mp-room-code">Room Code: {mpSnapshot.roomCode}</span>
              <button
                type="button"
                className="btn btn-sm"
                data-testid="btn-mp-move-right"
                onClick={async () => {
                  try {
                    const snap = await StudioBridge.mpSubmitInput(mpSnapshot.roomId, mpToken, { dx: 1 });
                    setMpSnapshot(snap);
                  } catch (err) {
                    showToast('error', err instanceof Error ? err.message : 'ส่งคำสั่งไม่สำเร็จ');
                  }
                }}
              >
                เดินขวา (+X)
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                data-testid="btn-mp-collect"
                onClick={async () => {
                  try {
                    const nextCoin = mpSnapshot.coins.find((c) => c.collectedBy === null);
                    const snap = await StudioBridge.mpSubmitInput(mpSnapshot.roomId, mpToken, {
                      collectCoinId: nextCoin?.coinId,
                    });
                    setMpSnapshot(snap);
                  } catch (err) {
                    showToast('error', err instanceof Error ? err.message : 'เก็บเหรียญไม่สำเร็จ');
                  }
                }}
              >
                เก็บเหรียญ
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                data-testid="btn-mp-close"
                onClick={async () => {
                  try {
                    await StudioBridge.mpCloseRoom(mpSnapshot.roomId, mpToken);
                  } catch {
                    // ignore if guest
                  }
                  setMpSnapshot(null);
                  setMpToken('');
                }}
              >
                ปิด/ออก
              </button>
            </div>
          )}
        </div>

        {mpSnapshot && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '10px' }}>
            <div style={{ position: 'relative', height: '180px', background: '#090C18', borderRadius: '8px', border: '1px solid #2A335A', overflow: 'hidden' }}>
              {mpSnapshot.coins.filter((c) => c.collectedBy === null).map((c) => (
                <div
                  key={c.coinId}
                  style={{
                    position: 'absolute',
                    left: `${(c.x / 800) * 100}%`,
                    top: `${(c.y / 360) * 100}%`,
                    width: 14,
                    height: 14,
                    borderRadius: 99,
                    background: '#FBBF24',
                  }}
                />
              ))}
              {mpSnapshot.players.map((p) => (
                <div
                  key={p.playerId}
                  style={{
                    position: 'absolute',
                    left: `${(p.x / 800) * 100}%`,
                    top: `${(p.y / 360) * 100}%`,
                    padding: '2px 6px',
                    borderRadius: 6,
                    background: p.color,
                    color: '#0B0D17',
                    fontWeight: 700,
                    fontSize: '11px',
                  }}
                >
                  {p.displayName} ({p.score})
                </div>
              ))}
            </div>
            <div style={{ background: '#0F1426', borderRadius: '8px', padding: '8px', fontSize: '12px' }}>
              <strong>ผู้เล่นในห้อง ({mpSnapshot.players.length}/4):</strong>
              {mpSnapshot.players.map((p) => (
                <div key={p.playerId} style={{ marginTop: '4px', color: p.color }}>
                  ● {p.displayName}: {p.score} คะแนน
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
