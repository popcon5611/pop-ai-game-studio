# คู่มือ AI Asset Pipeline & Hardware Compatibility (TH / EN)
## POP AI GAME STUDIO V2.0.0

### การตรวจฮาร์ดแวร์อัตโนมัติ (Hardware Detection)
- Endpoint: `GET /api/v1/system/hardware` หรือ MCP Tool `hardware_detect`
- ตรวจสอบ CPU, RAM, GPU Vendor (`NVIDIA` / `AMD` / `Intel`) และแนะนำ `graphicsPreset` (`low` / `medium` / `high` / `ultra`) พร้อม `vramBudgetMb` และ `lowVramMode`
- **NVIDIA GTX 1060 6GB:** แนะนำ `high` / `lowVramMode: true` (`cudaSupported: true`)
- **AMD RX 7700 XT 12GB:** แนะนำ `ultra` โดย **ไม่ถือว่ารองรับเครื่องมือ CUDA โดยอัตโนมัติ** (แสดงหมายเหตุ ROCm/DirectML/CPU Fallback ตามจริง)

### Modular Asset Adapters (8 ตัว — ตรวจสถานะจริง)
Endpoint: `GET /api/v1/ai/asset-adapters` หรือ MCP Tool `asset_adapter_status`

| Adapter | หน้าที่หลัก | หมายเหตุ |
| :--- | :--- | :--- |
| `ollama` | Local LLM (Natural Edit, Game Design) | ตรวจ `127.0.0.1:11434` |
| `lm_studio` | OpenAI-compatible Local LLM | ตรวจ `127.0.0.1:1234` |
| `blender_mcp` | 3D Mesh Cleanup / LOD / GLB | ตรวจ Blender ในเครื่อง |
| `comfyui` | Image-to-Image / Texture / BG Removal | ตรวจ `127.0.0.1:8188` |
| `hunyuan3d` | Image-to-3D / Multi-view | ต้องการ NVIDIA CUDA |
| `map_anything` | Depth Estimation / 3D Recon | ไม่ดาวน์โหลดโมเดลขนาดใหญ่เอง |
| `unirig` | Auto Rigging / Skinning | ต้องติดตั้ง Python + PyTorch แยก |
| `poly_haven` | คลัง CC0 HDRI / Texture / Models | เปิดใช้งานออนไลน์ได้ตามต้องการ |

### หมายเหตุสำคัญ
- หากเครื่องมือภายนอกยังไม่ได้ติดตั้งหรือออฟไลน์ โปรแกรมหลักและ One-Click 2D/2.5D/3D ยังทำงานได้ตามปกติแบบ Local-first
- ไม่มีการใช้ Paid API หรือดาวน์โหลดโมเดล ML ขนาดใหญ่โดยอัตโนมัติ
