# การศึกษาโมเดลประมวลผลภาพในเครื่อง (Local Processing & Hardware Study — V1.2.0)

## 1. สถานะเครื่องทดสอบจริง
- **GPU:** NVIDIA GeForce GTX 1060 (6GB VRAM) + Intel UHD Graphics 630
- **CPU / RAM:** Intel Core i5-8300H / RAM 24GB
- **Python Runtime:** ยังไม่ได้ติดตั้ง Python บนเครื่องนี้ -> **ไม่มีการดาวน์โหลดโมเดลขนาดใหญ่โดยไม่ได้รับอนุญาต**

## 2. สรุปการศึกษาโมเดลและ License
| โมเดล / เอนจิน | หน้าที่ | License | ความต้องการบน GTX 1060 6GB / CPU | สถานะในเครื่อง |
|---|---|---|---|---|
| **POP Offline CV Engine v1** (`imageToWorldEngine.ts`) | Color/HSV + Edge + Multi-Cue Depth + BFS NavMesh + Multi-View Fusion | Built-in Studio (MIT-compatible) | CPU `< 5 ms/ภาพ`, VRAM `0 GB` | **Ready (ใช้งานจริง)** |
| **SAM 2 (Small/Tiny)** | Zero-shot Image Segmentation | **Apache-2.0** (Meta) | GTX 1060 6GB (FP16 ~1.8 GB VRAM) หรือ CPU Fallback | **Not Installed** |
| **Depth Anything V2 Small (24.8M)** | Monocular Depth Estimation | **Apache-2.0** | GTX 1060 6GB (~0.6 GB VRAM) / ONNX CPU Fallback | **Not Installed** |
| **MapAnything** | Multi-View 3D Reconstruction | Research / Apache-2.0 (ขึ้นกับ Checkpoint) | GTX 1060 6GB (ความละเอียดจำกัด ~4.5 GB VRAM) | **Not Installed** |

## 3. โหมดออฟไลน์พื้นฐาน (ไม่ต้องใช้ AI หรืออินเทอร์เน็ต)
โปรแกรมทำงานได้ 100% ด้วย **POP Offline CV Engine v1** และเครื่องมือเลือกพื้นที่ตามสี + แปรงวาด Collision โดยไม่ต้องเชื่อมต่อ Paid API หรือดาวน์โหลดโมเดลใดๆ
