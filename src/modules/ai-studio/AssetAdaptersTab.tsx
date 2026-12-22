import { useCallback, useEffect, useState } from 'react';
import { Cpu, HardDrive, RefreshCw, Wrench } from 'lucide-react';

interface AdapterRow {
  id: string;
  name: string;
  status: string;
  capabilities: string[];
  endpointOrPath?: string;
  nvidiaCudaCompatible: boolean;
  amdNote: string;
  detailTh: string;
}

interface HardwareData {
  cpuModel: string;
  cpuCores: number;
  ramTotalGb: number;
  ramFreeGb: number;
  cudaSupported: boolean;
  amdGpuNote: string | null;
  recommendedPreset: string;
  lowVramMode: boolean;
  gpus: Array<{ name: string; vendor: string; vramMb: number }>;
}

const HEADERS = { 'X-Studio-Client': 'pop-ai-game-studio' };

export function AssetAdaptersTab() {
  const [loading, setLoading] = useState(false);
  const [hardware, setHardware] = useState<HardwareData | null>(null);
  const [adapters, setAdapters] = useState<AdapterRow[]>([]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/ai/asset-adapters', { headers: HEADERS });
      if (res.ok) {
        const data = await res.json();
        setHardware(data.hardware);
        setAdapters(data.adapters ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const badgeClass = (status: string) => {
    if (status === 'connected' || status === 'installed') return 'badge badge-success';
    if (status === 'available') return 'badge badge-info';
    if (status === 'unsupported') return 'badge';
    return 'badge';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Cpu size={16} color="var(--purple-neon)" />
            Hardware Compatibility &amp; Auto Quality Preset
          </strong>
          <button type="button" className="btn btn-sm" onClick={() => void refresh()} disabled={loading}>
            <RefreshCw size={13} /> ตรวจสอบใหม่
          </button>
        </div>
        {hardware ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px', fontSize: '12px' }}>
            <div className="card-elevated">
              <div style={{ color: 'var(--text-secondary)' }}>CPU</div>
              <strong>{hardware.cpuModel} ({hardware.cpuCores} Threads)</strong>
            </div>
            <div className="card-elevated">
              <div style={{ color: 'var(--text-secondary)' }}>RAM</div>
              <strong>{hardware.ramTotalGb} GB (ว่าง {hardware.ramFreeGb} GB)</strong>
            </div>
            <div className="card-elevated">
              <div style={{ color: 'var(--text-secondary)' }}>GPU</div>
              <strong>{hardware.gpus.map((g) => `${g.name} (${g.vramMb} MB)`).join(', ') || 'CPU Only'}</strong>
              <div style={{ marginTop: '4px', fontSize: '11px', color: hardware.cudaSupported ? '#86efac' : '#fbbf24' }}>
                {hardware.cudaSupported ? 'รองรับ NVIDIA CUDA' : 'ไม่พบ NVIDIA CUDA (ใช้ CPU Fallback)'}
              </div>
            </div>
            <div className="card-elevated">
              <div style={{ color: 'var(--text-secondary)' }}>Preset ที่แนะนำ</div>
              <strong style={{ color: 'var(--purple-neon)', textTransform: 'uppercase' }}>{hardware.recommendedPreset}</strong>
              {hardware.lowVramMode && <div style={{ fontSize: '11px', color: '#fbbf24' }}>Low VRAM Mode แนะนำ</div>}
            </div>
          </div>
        ) : (
          <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>กำลังตรวจสอบฮาร์ดแวร์...</div>
        )}
      </div>

      <div className="card">
        <strong style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
          <Wrench size={16} color="var(--blue-primary)" />
          Modular AI Asset Pipeline Adapters (ตรวจสถานะจริง)
        </strong>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '10px' }}>
          {adapters.map((a) => (
            <div key={a.id} className="card-elevated" style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                <strong>{a.name}</strong>
                <span className={badgeClass(a.status)}>{a.status}</span>
              </div>
              <div style={{ color: 'var(--text-secondary)' }}>{a.detailTh}</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                <HardDrive size={11} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                {a.amdNote}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
