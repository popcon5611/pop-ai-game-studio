import { execFileSync } from 'node:child_process';
import os from 'node:os';

export interface HardwareGpuInfo {
  name: string;
  vendor: 'nvidia' | 'amd' | 'intel' | 'unknown';
  vramMb: number;
  cudaSupported: boolean;
}

export interface HardwareProbeReport {
  cpuModel: string;
  cpuCores: number;
  ramTotalGb: number;
  ramFreeGb: number;
  gpus: HardwareGpuInfo[];
  primaryGpu: HardwareGpuInfo | null;
  cudaSupported: boolean;
  amdGpuNote: string | null;
  recommendedPreset: 'low' | 'medium' | 'high' | 'ultra';
  vramBudgetMb: number;
  ramBudgetMb: number;
  lowVramMode: boolean;
  platform: string;
  probedAt: string;
}

function detectVendor(name: string): HardwareGpuInfo['vendor'] {
  const n = name.toLowerCase();
  if (n.includes('nvidia') || n.includes('geforce') || n.includes('rtx') || n.includes('gtx')) return 'nvidia';
  if (n.includes('amd') || n.includes('radeon') || n.includes('rx ')) return 'amd';
  if (n.includes('intel') || n.includes('uhd') || n.includes('iris')) return 'intel';
  return 'unknown';
}

export function probeHardwareProfile(): HardwareProbeReport {
  const cpus = os.cpus();
  const cpuModel = cpus[0]?.model?.trim() || 'Unknown CPU';
  const cpuCores = cpus.length || 1;
  const ramTotalGb = Number((os.totalmem() / 1024 ** 3).toFixed(1));
  const ramFreeGb = Number((os.freemem() / 1024 ** 3).toFixed(1));
  const gpus: HardwareGpuInfo[] = [];

  // Try nvidia-smi first for accurate VRAM (>4GB avoids WMI 32-bit cap)
  if (process.platform === 'win32') {
    try {
      const out = execFileSync(
        'nvidia-smi',
        ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'],
        { encoding: 'utf8', timeout: 2500, windowsHide: true }
      );
      for (const line of out.split(/\r?\n/)) {
        const parts = line.split(',').map((s) => s.trim());
        if (parts.length >= 2 && parts[0]) {
          const vramMb = Number(parts[1]) || 0;
          gpus.push({ name: parts[0], vendor: 'nvidia', vramMb, cudaSupported: true });
        }
      }
    } catch {
      // No NVIDIA driver or nvidia-smi not in PATH
    }

    try {
      const wmiOut = execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          'Get-CimInstance Win32_VideoController | Select-Object Name,AdapterRAM | ConvertTo-Json -Compress',
        ],
        { encoding: 'utf8', timeout: 3500, windowsHide: true }
      );
      const parsed = JSON.parse(wmiOut.trim() || '[]');
      const list = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of list) {
        const name = String(item?.Name ?? '').trim();
        if (!name) continue;
        if (gpus.some((g) => g.name.toLowerCase().includes(name.toLowerCase().slice(0, 12)))) continue;
        const vramMb = Math.round((Number(item?.AdapterRAM) || 0) / (1024 * 1024));
        const vendor = detectVendor(name);
        gpus.push({ name, vendor, vramMb, cudaSupported: vendor === 'nvidia' });
      }
    } catch {
      // Fallback to empty GPU list
    }
  }

  // Pick strongest discrete GPU first
  const primaryGpu =
    gpus.find((g) => g.vendor === 'nvidia') ??
    gpus.find((g) => g.vendor === 'amd') ??
    gpus[0] ??
    null;

  const cudaSupported = gpus.some((g) => g.cudaSupported);
  const hasAmd = gpus.some((g) => g.vendor === 'amd');
  const amdGpuNote = hasAmd
    ? 'ตรวจพบ AMD GPU: ไม่ถือว่ารองรับเครื่องมือ CUDA อัตโนมัติ (ใช้ ROCm/DirectML/CPU Fallback ตามที่เครื่องมือรองรับจริง)'
    : null;

  const vramMb = primaryGpu?.vramMb ?? 0;
  let recommendedPreset: HardwareProbeReport['recommendedPreset'] = 'medium';
  if (vramMb >= 10000 && ramTotalGb >= 24) {
    recommendedPreset = 'ultra';
  } else if (vramMb >= 5500 && ramTotalGb >= 16) {
    recommendedPreset = 'high';
  } else if (vramMb >= 2000 || ramTotalGb >= 12) {
    recommendedPreset = 'medium';
  } else {
    recommendedPreset = 'low';
  }

  const lowVramMode = vramMb > 0 && vramMb <= 6500;
  const vramBudgetMb = vramMb > 0 ? Math.round(vramMb * 0.72) : 0;
  const ramBudgetMb = Math.round(ramTotalGb * 1024 * 0.55);

  return {
    cpuModel,
    cpuCores,
    ramTotalGb,
    ramFreeGb,
    gpus,
    primaryGpu,
    cudaSupported,
    amdGpuNote,
    recommendedPreset,
    vramBudgetMb,
    ramBudgetMb,
    lowVramMode,
    platform: `${process.platform} ${process.arch}`,
    probedAt: new Date().toISOString(),
  };
}
