# คู่มือการทำงานร่วมกันหลาย Agent (`V1.1.0`)

## 1. สถานะ Agent ตามหลักฐานจริง (`CollaborationCenterTab`)
- `Connected`: เชื่อมต่อล่าสุดภายใน 5 นาที
- `Working`: กำลังถือ Project/Scene/Entity Lock อยู่
- `Waiting`: มี Task ค้างอยู่ในคิว
- `Idle` / `Disconnected`: เชื่อมต่อนานกว่า 5 / 30 นาที
- `Error`: คำขอล่าสุดเกิดข้อผิดพลาด
- `Not Configured` / `Not Tested`: ยังไม่มี Token หรือยังไม่เคยเรียกใช้งานจริง

## 2. ป้องกันการเขียนทับชนกัน (Concurrency Control)
1. **Locking:** เรียก `lock_acquire` ก่อนแก้ไขหลายขั้นตอน และ `lock_release` เมื่อเสร็จ (หมดอายุอัตโนมัติตาม TTL)
2. **Optimistic Concurrency Control (OCC):** ส่ง `expectedRevision` ในเครื่องมือแก้ไข หากมี Agent อื่นแก้ไปก่อน ระบบจะปฏิเสธด้วย `409 REVISION_CONFLICT`
3. **Force Unlock:** ผู้ใช้สามารถปลดล็อกที่ค้างได้ทันทีจากแท็บ **AI Collaboration**

## 3. Task Queue & Handoff
- รองรับ Priority (`low|normal|high|critical`), Dependencies (กันเริ่มงานก่อนงานต้นทางเสร็จ), Retry, Cancel และ Handoff พร้อม `checkpointId` และ `handoffNote`
