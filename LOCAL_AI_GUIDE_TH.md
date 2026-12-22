# คู่มือ Local AI (Ollama & LM Studio — GTX 1060 6GB / RAM 24GB)

## 1. สเปกเครื่องเป้าหมายและการตั้งค่าที่แนะนำ
- **เครื่องทดสอบ:** Windows 11, Intel Core i5-8300H, GTX 1060 6GB, RAM 24GB
- **โมเดลที่แนะนำสำหรับ VRAM 6GB:** ขนาด 7B Q4 เช่น `qwen2.5:latest` (~4.47 GB)
- **Timeout ที่แนะนำ:** `90000 ms` (90 วินาที) เพื่อให้รองรับการโหลดโมเดลเข้า VRAM ครั้งแรก (Cold Load)
- **Context / Output แนะนำ:** `contextLimit: 8192`, `outputLimit: 2048`

## 2. ข้อกำหนดสำคัญ
- โปรแกรม **ไม่ดาวน์โหลดโมเดลขนาดใหญ่ให้อัตโนมัติ** ผู้ใช้เป็นผู้เลือกและดึงโมเดลเองใน Ollama / LM Studio
- หาก Local AI ปิดอยู่ Editor, Scene Studio, World Studio, Playtest และ Export ยังทำงานได้ 100% ตามปกติ
- **ผลการทดสอบจริง:** ทดสอบ Ollama `qwen2.5:latest` บน `127.0.0.1:11434` สำเร็จ (`PASS` ทั้งการดึงรายชื่อโมเดลและการสนทนาภาษาไทย)
