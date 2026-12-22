import { FolderOpen, Layers, Plus, ShieldCheck, Sparkles, Wand2 } from 'lucide-react';
import { useStudio } from '../../core/state/StudioContext.js';

export function HomeView() {
  const { projects, settings, setScreen, openProjectById, health } = useStudio();
  const isTh = settings.locale === 'th';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div
        className="card"
        style={{
          background:
            'linear-gradient(135deg, rgba(168, 85, 247, 0.18), rgba(59, 130, 246, 0.14)), var(--bg-surface)',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          padding: '24px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span className="badge badge-info">Foundation Checkpoint V0.1</span>
          <span className="badge badge-success">Local-first • SQLite + Atomic JSON</span>
        </div>
        <h1 style={{ margin: 0, fontSize: '26px' }}>
          {isTh ? 'ยินดีต้อนรับสู่ POP AI GAME STUDIO' : 'Welcome to POP AI GAME STUDIO'}
        </h1>
        <p style={{ margin: 0, color: 'var(--text-secondary)', maxWidth: '740px' }}>
          {isTh
            ? 'โปรแกรมสร้างเกมที่ออกแบบมาให้ใช้งานง่ายที่สุดสำหรับผู้ไม่มีความรู้ด้านการเขียนโปรแกรม สร้างเกม 2D / 2.5D / 3D ได้แบบออฟไลน์โดยไม่ต้องพึ่ง AI ตลอดเวลา พร้อมระบบสำรองข้อมูลปลอดภัยบน Drive D:'
            : 'The easiest local-first, no-code game creation studio for 2D / 2.5D / 3D games. Build offline with optional AI assistance and atomic project backups.'}
        </p>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '4px' }}>
          <button className="btn btn-primary" data-testid="home-btn-one-click" onClick={() => setScreen('create-from-images')}>
            <Wand2 size={16} />
            {isTh ? 'สร้างเกมจากรูปภาพ (One-Click)' : 'Create Game from Images'}
          </button>
          <button className="btn" data-testid="home-btn-new-game" onClick={() => setScreen('new-game')}>
            <Plus size={16} />
            {isTh ? 'สร้างเกมใหม่' : 'Create New Game'}
          </button>
          <button className="btn" data-testid="home-btn-projects" onClick={() => setScreen('projects')}>
            <FolderOpen size={16} />
            {isTh ? `คลังโปรเจกต์ (${projects.length})` : `Project Library (${projects.length})`}
          </button>
          <button className="btn" onClick={() => setScreen('game-tester')}>
            <ShieldCheck size={16} />
            {isTh ? 'ตรวจสอบความพร้อมระบบ' : 'System Diagnostics'}
          </button>
        </div>
      </div>

      <div className="grid-cards">
        <div className="card">
          <div style={{ fontWeight: 700, marginBottom: '6px' }}>
            {isTh ? '1. Easy Mode (ไม่ต้องเขียนโค้ด)' : '1. Easy Mode (No-Code)'}
          </div>
          <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
            {isTh
              ? 'ซ่อนรายละเอียดโค้ดและค่าซับซ้อน ให้คุณสร้างฉาก เพิ่มวัตถุ ปรับตำแหน่ง และบันทึกเกมได้ทันที'
              : 'Guided workflow with zero code required for creating scenes, entities, and saves.'}
          </div>
        </div>
        <div className="card">
          <div style={{ fontWeight: 700, marginBottom: '6px' }}>
            {isTh ? '2. Advanced Mode (ควบคุมเต็มรูปแบบ)' : '2. Advanced Mode'}
          </div>
          <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
            {isTh
              ? 'แสดง Stable IDs, พิกัด X/Y/Z, Rotation/Scale ครบถ้วน และโครงสร้าง Schema พร้อมต่อยอด'
              : 'Exposes Stable IDs, full XYZ Transform, Rotation/Scale, and schema inspection.'}
          </div>
        </div>
        <div className="card">
          <div style={{ fontWeight: 700, marginBottom: '6px' }}>
            {isTh ? '3. สถานะเครื่องเป้าหมาย & Drive D:' : '3. Local Telemetry'}
          </div>
          <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
            {isTh
              ? `โปรเจกต์ทั้งหมด: ${projects.length} • ไฟล์สำรอง: ${health?.sqlite.backupCount ?? 0} • ว่างบน D: ${health?.disk.freeGB ?? '--'} GB`
              : `Projects: ${projects.length} • Backups: ${health?.sqlite.backupCount ?? 0} • D: Free ${health?.disk.freeGB ?? '--'} GB`}
          </div>
        </div>
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Sparkles size={16} color="var(--purple-neon)" />
            {isTh ? 'โปรเจกต์ล่าสุด (Recent Projects)' : 'Recent Projects'}
          </strong>
          <button className="btn btn-sm" onClick={() => setScreen('projects')}>
            {isTh ? 'ดูทั้งหมด' : 'View All'}
          </button>
        </div>

        {projects.length === 0 ? (
          <div style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>
            {isTh ? 'ยังไม่มีโปรเจกต์ในคลัง — กด "สร้างเกมใหม่" เพื่อเริ่มต้น' : 'No projects yet. Click Create New Game.'}
          </div>
        ) : (
          <div className="grid-cards">
            {projects.slice(0, 4).map((p) => (
              <button
                key={p.id}
                type="button"
                className="card-elevated"
                style={{ textAlign: 'left', cursor: 'pointer', color: 'var(--text-primary)' }}
                onClick={() => void openProjectById(p.id, true)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <strong>{p.name}</strong>
                  <span className="badge">{p.dimension}</span>
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  <Layers size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                  {p.genre} • v{p.version}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
