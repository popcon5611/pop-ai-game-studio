# คู่มือ One-Click Image-to-Game (TH / EN)
## POP AI GAME STUDIO V2.0.0

### ไทย (Thai)
1. เปิดเมนู **สร้างเกมจากรูปภาพ (`create-from-images`)** จากหน้าแรกหรือแถบด้านซ้าย
2. ลากและวางรูปภาพเดียวหรือหลายรูป (PNG, JPG, WebP, Transparent PNG, Sprite Sheet, Multi-view `front/back/left/right/top/45°`) หรือกด `Ctrl+V` วางจาก Clipboard
3. ระบบตรวจสอบ **Magic Bytes**, ขนาดไฟล์ (≤ 10 MB) และจัดหมวดหมู่ **20 ประเภท** อัตโนมัติ พร้อมแสดงความมั่นใจ (`%`) และสามารถเปลี่ยนหมวดหมู่เองได้
4. เลือกโหมด:
   - **AUTO MODE:** คลิกเดียวจบ ระบบเลือกมิติ (2D/2.5D/3D) และแนวเกมให้อัตโนมัติ พร้อมแสดงสมมติฐาน
   - **GUIDED MODE:** เลือกมิติ, แนวเกม (รองรับ 15 แนว), คุณภาพกราฟิก
   - **ADVANCED MODE:** เปิดแก้ไขเต็มรูปแบบใน Game Editor
5. กด **สร้างเกมทันที (One-Click Create)** ระบบจะทำงานผ่าน **24-Stage Pipeline** สร้างโลก อาคาร ตัวละคร ฟิสิกส์ Collider UI เสียง แสง และตรวจคุณภาพด้วย Visual Quality Audit
6. สามารถกด **สร้าง UI จากรูปภาพ (Image-to-UI)** ใน UI Studio เพื่อสร้าง UI Widgets จริงที่แก้ไขได้ และใช้ **Natural-Language Quick Edit** (เช่น `"เปลี่ยนเป็นเวลากลางคืน"`, `"เพิ่มบ้าน 2 หลัง"`, `"เพิ่มมอนสเตอร์ 2 ตัว"`, `"ทำภาพให้สวยขึ้น"`)

### English
1. Open **Image to Game (`create-from-images`)** from Home or the left rail.
2. Drag & drop one or multiple images (PNG, JPG, WebP, Transparent PNG, Sprite Sheets, Multi-view references) or paste with `Ctrl+V`.
3. The studio validates **magic bytes**, file size (≤ 10 MB), and classifies assets across **20 categories** with confidence scores and manual overrides.
4. Pick **AUTO**, **GUIDED** (15 gameplay genres), or **ADVANCED** mode and click **One-Click Create**.
5. The **24-stage pipeline** builds the world, buildings, interiors, characters, physics, colliders, UI, audio, lighting, and runs Visual Quality Audit + optional Standalone Web Export.
