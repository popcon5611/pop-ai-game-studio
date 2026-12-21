import { useMemo, useState } from 'react';
import { FolderOpen, Plus, Search, Trash2 } from 'lucide-react';
import { useStudio } from '../../core/state/StudioContext.js';

export function ProjectLibraryView() {
  const { projects, settings, openProjectById, deleteProjectById, setScreen, activeProject } = useStudio();
  const [query, setQuery] = useState('');
  const [dimensionFilter, setDimensionFilter] = useState<'ALL' | '2D' | '2.5D' | '3D'>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const isTh = settings.locale === 'th';

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      if (dimensionFilter !== 'ALL' && p.dimension !== dimensionFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.genre.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });
  }, [dimensionFilter, projects, query]);

  const handleOpen = async (id: string) => {
    setBusyId(id);
    try {
      await openProjectById(id, true);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!window.confirm(isTh ? `ยืนยันการลบโปรเจกต์ "${name}" และไฟล์สำรองทั้งหมด?` : `Delete "${name}"?`)) {
      return;
    }
    setBusyId(id);
    try {
      await deleteProjectById(id);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '20px' }}>{isTh ? 'คลังโปรเจกต์เกม (Project Library)' : 'Project Library'}</h2>
          <div style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>
            {isTh
              ? `โปรเจกต์ทั้งหมดถูกจัดเก็บแยกโฟลเดอร์บน Drive D: (${projects.length} โปรเจกต์)`
              : `${projects.length} isolated projects stored locally on Drive D:`}
          </div>
        </div>
        <button className="btn btn-primary" data-testid="btn-goto-new-game" onClick={() => setScreen('new-game')}>
          <Plus size={16} />
          {isTh ? 'สร้างเกมใหม่' : 'Create New Game'}
        </button>
      </div>

      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 260px' }}>
          <Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-muted)' }} />
          <input
            className="input"
            style={{ paddingLeft: '32px' }}
            data-testid="input-search-projects"
            placeholder={isTh ? 'ค้นหาชื่อเกม หรือแนวเกม...' : 'Search projects or genre...'}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div style={{ display: 'flex', gap: '6px' }}>
          {(['ALL', '2D', '2.5D', '3D'] as const).map((dim) => (
            <button
              key={dim}
              className={`btn btn-sm ${dimensionFilter === dim ? 'btn-primary' : ''}`}
              onClick={() => setDimensionFilter(dim)}
            >
              {dim === 'ALL' ? (isTh ? 'ทั้งหมด' : 'All') : dim}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '40px 20px' }}>
          <div style={{ fontSize: '16px', fontWeight: 600, marginBottom: '8px' }}>
            {isTh ? 'ไม่พบโปรเจกต์ที่ตรงกับการค้นหา' : 'No matching projects found'}
          </div>
          <div style={{ color: 'var(--text-secondary)', marginBottom: '16px' }}>
            {isTh ? 'เริ่มต้นสร้างเกมแรกของคุณได้ทันทีโดยไม่ต้องเขียนโค้ด' : 'Create your first no-code game project now.'}
          </div>
          <button className="btn btn-primary" onClick={() => setScreen('new-game')}>
            <Plus size={16} />
            {isTh ? 'สร้างโปรเจกต์แรก' : 'Create First Project'}
          </button>
        </div>
      ) : (
        <div className="grid-cards">
          {filtered.map((proj) => {
            const isCurrent = activeProject?.id === proj.id;
            return (
              <div
                key={proj.id}
                className="card"
                data-testid={`project-card-${proj.id}`}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                  borderColor: isCurrent ? 'var(--purple-primary)' : undefined,
                }}
              >
                <div
                  style={{
                    height: '76px',
                    borderRadius: '8px',
                    background: `linear-gradient(135deg, ${proj.thumbnailColor}44, #121629)`,
                    border: `1px solid ${proj.thumbnailColor}66`,
                    padding: '10px',
                    display: 'flex',
                    alignItems: 'flex-end',
                    justifyContent: 'space-between',
                  }}
                >
                  <span className="badge">{proj.dimension} • {proj.genre}</span>
                  <span className="badge badge-info">v{proj.version}</span>
                </div>

                <div>
                  <div style={{ fontWeight: 700, fontSize: '15px' }}>{proj.name}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', minHeight: '18px' }}>
                    {proj.description || (isTh ? 'ไม่มีคำอธิบาย' : 'No description')}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                  {proj.targetPlatforms.map((plat) => (
                    <span key={plat} className="badge">{plat.toUpperCase()}</span>
                  ))}
                  <span className="badge">Schema v{proj.schemaVersion}</span>
                </div>

                <div style={{ display: 'flex', gap: '8px', marginTop: 'auto' }}>
                  <button
                    className="btn btn-primary btn-sm"
                    style={{ flex: 1 }}
                    data-testid={`btn-open-project-${proj.id}`}
                    disabled={busyId === proj.id}
                    onClick={() => void handleOpen(proj.id)}
                  >
                    <FolderOpen size={14} />
                    {isCurrent ? (isTh ? 'เปิดอยู่ใน Editor' : 'Active') : isTh ? 'เปิดโปรเจกต์' : 'Open'}
                  </button>
                  <button
                    className="btn btn-danger btn-sm"
                    data-testid={`btn-delete-project-${proj.id}`}
                    disabled={busyId === proj.id}
                    onClick={() => void handleDelete(proj.id, proj.name)}
                    title={isTh ? 'ลบโปรเจกต์' : 'Delete Project'}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
