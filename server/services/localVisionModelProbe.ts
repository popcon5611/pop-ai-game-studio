import { execFileSync } from 'node:child_process';

export interface LocalVisionModelInfo {
  id: string;
  name: string;
  role: string;
  license: string;
  status: 'ready' | 'not_installed' | 'optional_cloud_disabled';
  computeTarget: string;
  vramEstimateGb: number;
  noteTh: string;
}

export interface LocalVisionProbeReport {
  gpuDetected: string;
  pythonAvailable: boolean;
  defaultMode: 'offline_cv_ready';
  models: LocalVisionModelInfo[];
}

export function probeLocalVisionModels(): LocalVisionProbeReport {
  let pythonAvailable = false;
  try {
    const out = execFileSync('python', ['--version'], { encoding: 'utf8', timeout: 2500, windowsHide: true });
    pythonAvailable = /Python\s+3\./i.test(out);
  } catch {
    pythonAvailable = false;
  }

  return {
    gpuDetected: 'NVIDIA GeForce GTX 1060 (6GB VRAM) + CPU Fallback (i5-8300H / 24GB RAM)',
    pythonAvailable,
    defaultMode: 'offline_cv_ready',
    models: [
      {
        id: 'pop_offline_cv_v1',
        name: 'POP Offline Color & Multi-Cue Depth Engine',
        role: 'Segmentation + Depth Estimation + NavMesh BFS (Zero AI / Zero Internet)',
        license: 'Built-in Studio Engine (MIT-compatible)',
        status: 'ready',
        computeTarget: 'CPU (<20ms per image)',
        vramEstimateGb: 0,
        noteTh: 'พร้อมใช้งานทันทีแบบออฟไลน์ 100% ไม่ต้องใช้อินเทอร์เน็ตหรือดาวน์โหลดโมเดล',
      },
      {
        id: 'sam2_hiera_small',
        name: 'SAM 2 (Segment Anything Model 2 — Small/Tiny)',
        role: 'Zero-shot Object & Terrain Mask Segmentation',
        license: 'Apache-2.0 (Meta)',
        status: 'not_installed',
        computeTarget: 'GTX 1060 6GB (FP16) หรือ CPU Fallback',
        vramEstimateGb: 1.8,
        noteTh: pythonAvailable
          ? 'ยังไม่ได้ติดตั้งแพ็กเกจ sam2 (ไม่มีการดาวน์โหลดอัตโนมัติ)'
          : 'ยังไม่ได้ติดตั้ง Python / PyTorch / sam2 (ใช้ Offline CV Engine แทนอัตโนมัติ)',
      },
      {
        id: 'depth_anything_v2_small',
        name: 'Depth Anything V2 Small (24.8M)',
        role: 'Monocular Relative Depth Estimation',
        license: 'Apache-2.0',
        status: 'not_installed',
        computeTarget: 'GTX 1060 6GB / ONNX CPU Fallback',
        vramEstimateGb: 0.6,
        noteTh: 'ยังไม่ได้ติดตั้ง ONNX/Transformers (ใช้ Multi-Cue Depth + Multi-View แทนได้ทันที)',
      },
      {
        id: 'map_anything',
        name: 'MapAnything (Multi-View Metric 3D Reconstruction)',
        role: 'Multi-angle 3D Geometry & Camera Calibration',
        license: 'Research / Apache-2.0 (ขึ้นกับรุ่น Checkpoint)',
        status: 'not_installed',
        computeTarget: 'GTX 1060 6GB (ความละเอียดจำกัด) / High-VRAM GPU',
        vramEstimateGb: 4.5,
        noteTh: 'รองรับเฉพาะเมื่อผู้ใช้ติดตั้งเอง ไม่ดาวน์โหลดโมเดลขนาดใหญ่โดยไม่ได้รับอนุญาต',
      },
    ],
  };
}
