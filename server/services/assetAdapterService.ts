import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { probeHardwareProfile } from './hardwareProbeService.js';
import { resolveLocalToolPaths } from './localToolResolver.js';

export type AssetAdapterState =
  | 'installed'
  | 'connected'
  | 'available'
  | 'offline'
  | 'unsupported'
  | 'missing_dependencies';

export interface AssetAdapterStatus {
  id:
    | 'ollama'
    | 'lm_studio'
    | 'blender_mcp'
    | 'triposr'
    | 'comfyui'
    | 'hunyuan3d'
    | 'map_anything'
    | 'unirig'
    | 'poly_haven';
  name: string;
  capabilities: string[];
  status: AssetAdapterState;
  endpointOrPath?: string;
  nvidiaCudaCompatible: boolean;
  amdNote: string;
  detailTh: string;
}

async function probeHttp(url: string, timeoutMs = 1200): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function probeAllAssetAdapters(): Promise<{
  hardware: ReturnType<typeof probeHardwareProfile>;
  adapters: AssetAdapterStatus[];
  checkedAt: string;
}> {
  const hardware = probeHardwareProfile();
  const tools = resolveLocalToolPaths();
  const [ollamaOk, lmStudioOk, comfyOk, hunyuanOk] = await Promise.all([
    probeHttp('http://127.0.0.1:11434/api/tags'),
    probeHttp('http://127.0.0.1:1234/v1/models'),
    probeHttp('http://127.0.0.1:8188/system_stats'),
    probeHttp('http://127.0.0.1:8080/health'),
  ]);
  const blenderPath = tools.blenderExe;
  const tripoPy = tools.triposrPythonExe;
  const tripoCkpt = tools.triposrCkpt;
  const tripoInstalled = Boolean(tripoPy && tripoCkpt);
  const comfyDir = tools.comfyuiDir;
  const comfyInstalled = Boolean(comfyDir);
  const remoteWorkerUrl = process.env.POP_REMOTE_ASSET_WORKER_URL?.trim();

  const adapters: AssetAdapterStatus[] = [
    {
      id: 'ollama',
      name: 'Ollama (Local LLM)',
      capabilities: ['natural_edit', 'game_design', 'prompt_assist'],
      status: ollamaOk ? 'connected' : 'offline',
      endpointOrPath: 'http://127.0.0.1:11434',
      nvidiaCudaCompatible: true,
      amdNote: 'รองรับ CPU / Vulkan / ROCm (บางรุ่น)',
      detailTh: ollamaOk ? 'เชื่อมต่อ Ollama สำเร็จพร้อมใช้งานออฟไลน์' : 'ยังไม่ได้เปิดเซิร์ฟเวอร์ Ollama (127.0.0.1:11434)',
    },
    {
      id: 'lm_studio',
      name: 'LM Studio (OpenAI-compatible)',
      capabilities: ['natural_edit', 'game_design'],
      status: lmStudioOk ? 'connected' : 'offline',
      endpointOrPath: 'http://127.0.0.1:1234',
      nvidiaCudaCompatible: true,
      amdNote: 'รองรับ Vulkan / CPU Fallback',
      detailTh: lmStudioOk ? 'เชื่อมต่อ LM Studio สำเร็จ' : 'ยังไม่ได้เปิดเซิร์ฟเวอร์ LM Studio (127.0.0.1:1234)',
    },
    {
      id: 'blender_mcp',
      name: 'Blender 3D Pipeline',
      capabilities: ['mesh_cleanup', 'decimation', 'lod_generation', 'glb_export'],
      status: blenderPath ? 'installed' : 'missing_dependencies',
      endpointOrPath: blenderPath ?? undefined,
      nvidiaCudaCompatible: true,
      amdNote: 'รองรับ AMD HIP / CPU',
      detailTh: blenderPath ? `พบ Blender ติดตั้งพร้อมใช้งาน: ${blenderPath}` : 'ไม่พบ Blender ในเครื่อง',
    },
    {
      id: 'triposr',
      name: 'TripoSR (Local Image-to-3D)',
      capabilities: ['image_to_3d', 'bg_removal_u2net', 'vertex_color_mesh'],
      status: tripoInstalled ? (hardware.cudaSupported ? 'installed' : 'available') : 'missing_dependencies',
      endpointOrPath: tripoInstalled ? tripoCkpt ?? undefined : undefined,
      nvidiaCudaCompatible: true,
      amdNote: 'รองรับ CPU Fallback (ช้ากว่า CUDA) สำหรับ AMD/ไม่มี NVIDIA',
      detailTh: tripoInstalled
        ? `พบ TripoSR + u2net พร้อมใช้งานออฟไลน์ (${hardware.cudaSupported ? 'CUDA' : 'CPU Fallback'})`
        : 'ยังไม่ได้ตั้งค่า POP_TRIPOSR_DIR หรือยังไม่มี model.ckpt ในเครื่อง',
    },
    {
      id: 'comfyui',
      name: 'ComfyUI (Image / Texture)',
      capabilities: ['image_to_image', 'texture_generation', 'bg_removal'],
      status: comfyOk ? 'connected' : comfyInstalled ? 'installed' : 'offline',
      endpointOrPath: comfyInstalled && comfyDir ? comfyDir : 'http://127.0.0.1:8188',
      nvidiaCudaCompatible: true,
      amdNote: 'ต้องตั้งค่า DirectML/ROCm แยกสำหรับ AMD (ไม่ใช้ CUDA)',
      detailTh: comfyOk
        ? 'เชื่อมต่อ ComfyUI สำเร็จ'
        : comfyInstalled
        ? `พบ ComfyUI ที่ตั้งค่าไว้ (${comfyDir}) แต่เซิร์ฟเวอร์ยังไม่เปิด`
        : remoteWorkerUrl
        ? `พร้อมเชื่อม Remote Worker: ${remoteWorkerUrl}`
        : 'ยังไม่ได้ติดตั้งหรือเปิด ComfyUI (127.0.0.1:8188)',
    },
    {
      id: 'hunyuan3d',
      name: 'Hunyuan3D (Image-to-3D)',
      capabilities: ['image_to_3d', 'multiview_to_3d'],
      status: hunyuanOk ? 'connected' : hardware.cudaSupported ? 'offline' : 'unsupported',
      endpointOrPath: 'http://127.0.0.1:8080',
      nvidiaCudaCompatible: true,
      amdNote: 'ต้องการ NVIDIA CUDA (ไม่รองรับ AMD โดยตรง)',
      detailTh: hunyuanOk
        ? 'เชื่อมต่อ Hunyuan3D สำเร็จ'
        : hardware.cudaSupported
        ? 'ยังไม่พบ Local Hunyuan3D Server (ใช้ Built-in GLB/Placeholder แทนได้)'
        : 'ไม่พบ NVIDIA CUDA GPU — ใช้โหมด Placeholder/Built-in แทน',
    },
    {
      id: 'map_anything',
      name: 'Meta MapAnything',
      capabilities: ['depth_estimation', 'scene_reconstruction_3d'],
      status: 'missing_dependencies',
      nvidiaCudaCompatible: true,
      amdNote: 'ต้องใช้ Python + PyTorch (แนะนำ CPU Fallback สำหรับ AMD)',
      detailTh: 'ยังไม่ได้ติดตั้ง Python Environment & Weights (ระบบจะไม่ดาวน์โหลดโมเดลขนาดใหญ่โดยอัตโนมัติ)',
    },
    {
      id: 'unirig',
      name: 'UniRig (Auto Rigging)',
      capabilities: ['auto_rigging', 'skinning'],
      status: 'missing_dependencies',
      nvidiaCudaCompatible: true,
      amdNote: 'ต้องใช้ Python + PyTorch/CUDA',
      detailTh: 'ยังไม่ได้ติดตั้ง Dependency สำหรับ Auto Rigging 3D',
    },
    {
      id: 'poly_haven',
      name: 'Poly Haven (CC0 Catalog)',
      capabilities: ['hdri_environment', 'pbr_texture', 'cc0_models'],
      status: 'available',
      endpointOrPath: 'https://api.polyhaven.com',
      nvidiaCudaCompatible: true,
      amdNote: 'ไม่ใช้ GPU (เป็นคลัง Asset CC0)',
      detailTh: 'พร้อมเชื่อมต่อคลัง CC0 เมื่อผู้ใช้เลือกเปิดใช้งานออนไลน์',
    },
  ];

  return {
    hardware,
    adapters,
    checkedAt: new Date().toISOString(),
  };
}
