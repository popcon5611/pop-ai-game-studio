# POP AI GAME STUDIO V2.3.0 Preview — World Reconstruction & VFX

เครื่องมือสร้างเกม **2D, 2.5D และ 3D** แบบ **Local-first** มี **POP VFX STUDIO (10 พรีเซตต้นฉบับ)**, **World3D Reconstruction (Preview)**, Smart 2D Image-to-Game (Preview), Visual Logic และ **MCP Server 78 เครื่องมือ** สำหรับเชื่อมผู้ช่วย AI

> ดูข้อจำกัดที่ทราบ (Known Limitations) ได้ที่ [`RELEASE_NOTES_v2.3.0.md`](./RELEASE_NOTES_v2.3.0.md)

## ภาพสาธิตจริง (V2.3.0 Preview)

| POP VFX STUDIO (10 Presets & Exports) | World3D Fresh Mountain Village | Gameplay & 2D/3D Exports |
| --- | --- | --- |
| ![VFX Studio 10 Presets](./docs/screenshots/v2.3.0/01_vfx_studio_10_presets.png) | ![World3D Fresh Mountain Village](./docs/screenshots/v2.3.0/02_world3d_fresh_mountain.png) | ![Gameplay VFX Exports](./docs/screenshots/v2.3.0/03_gameplay_vfx_exports.png) |

> ดูคู่มือภาษาอังกฤษได้ที่ [`README.md`](./README.md) · เริ่มใช้งานด่วน: [`START_HERE_TH_EN.md`](./START_HERE_TH_EN.md)

## ภาพสาธิตจริง (V2.2.0 Smart 2D Preview)

| Smart 2D Polygon Overlay | Inpainting & Sprite Extraction |
| --- | --- |
| ![Smart 2D Polygon Overlay](./docs/screenshots/v2.2.0/01_smart2d_polygon_overlay.png) | ![Smart 2D Inpaint & Sprite](./docs/screenshots/v2.2.0/02_smart2d_inpaint_and_sprite.png) |

| Play Mode: Y-Sort & Occlusion | Play Mode: Isometric Bridge |
| --- | --- |
| ![Smart 2D Play Tree Occlusion](./docs/screenshots/v2.2.0/03_smart2d_play_tree_occlusion.png) | ![Smart 2D Play Bridge Isometric](./docs/screenshots/v2.2.0/04_smart2d_play_bridge_isometric.png) |

## เริ่มใช้งาน (Windows)

ติดตั้ง **Node.js 20+** และ **npm** จาก https://nodejs.org/ จากนั้นแตกไฟล์ไปยังโฟลเดอร์ที่เขียนได้ (รองรับช่องว่างและชื่อภาษาไทย):

1. รัน `SETUP.cmd` (หรือ `npm ci` และ `npm run build` ใน terminal)
2. รัน `LAUNCH.cmd` (หรือ `npm start`)
3. เปิด `http://127.0.0.1:4577` ใน Microsoft Edge หรือ Google Chrome

กด `Ctrl+C` เพื่อหยุดเซิร์ฟเวอร์ (รันแบบ loopback เท่านั้น ห้ามเปิดพอร์ตออกอินเทอร์เน็ตโดยไม่มีระบบความปลอดภัยเพิ่มเติม)

## ความสามารถหลักใน V2.2.0

- **Smart 2D Image-to-Game (Preview):** ตรวจจับมุมภาพ `Side View / Top-down / Isometric`, สร้าง Polygon พื้นที่เดินได้/Collider/Occlusion, ลากแก้จุด Polygon ก่อนยืนยัน, คลิกตัดวัตถุเป็น Sprite โปร่งใส, เติมพื้นหลังด้วย Local Inpainting และ Y-Sorting แบบ Feet-only Collision
- **One-Click Image-to-Game & Image-to-3D Pipeline:** วิเคราะห์เนื้อหาภาพจริงด้วย Local CV และเชื่อม TripoSR/Blender ผ่าน Environment Variable (`POP_PYTHON_EXE`, `POP_TRIPOSR_DIR`, `POP_BLENDER_EXE`, `POP_SAM_DIR`, `POP_STUDIO_CACHE_DIR`)
- **74 MCP Tools (HTTP `/mcp` & `stdio`):** รองรับ Batch Operations สูงสุด 40 คำสั่ง พร้อม Bearer Token, Permission Scope และ Safe Tool Allowlist
- **Web Export Standalone:** ส่งออกเกม 2D, 2.5D และ 3D เปิดเล่นแยกจาก Studio ได้จริง

## ข้อจำกัดที่ควรทราบ (Known Limitations)

- **Smart 2D ยังเป็น Preview:** การแยกป้าย `bridge` และ `wall` อัตโนมัติยังไม่แม่นยำทุกภาพ (สามารถแก้ Polygon เองก่อนยืนยันได้)
- **Inpainting Blur:** การเติมพื้นหลังแบบออฟไลน์ด้วย OpenCV อาจมีรอยเบลอบริเวณเงาเดิม
- **Image-to-3D Fidelity:** การสร้างโมเดล 3D จากภาพเดียวเป็นค่าประมาณ และสี vertex color อาจหม่นกว่าภาพอ้างอิง 2D
- **Local AI Weights:** โมเดล AI เสริม (SAM, MobileSAM, Florence-2, LaMa, TripoSR) **ไม่ได้บรรจุในชุดเผยแพร่**
- **Hardware FPS:** ผลการวัดในชุดทดสอบใช้ Headless Edge (SwiftShader) จึงไม่รับประกัน FPS บน GPU จริง เช่น GTX 1060
- **Export Targets:** รองรับ **Web Export** เท่านั้น ส่วน Native EXE/APK ยังไม่พร้อม

## เอกสารและลิขสิทธิ์

- [`INSTALL.md`](./INSTALL.md) · [`USER_GUIDE_TH.md`](./USER_GUIDE_TH.md) · [`USER_GUIDE_EN.md`](./USER_GUIDE_EN.md)
- [`RELEASE_NOTES_v2.2.0.md`](./RELEASE_NOTES_v2.2.0.md) · [`CHANGELOG_TH.md`](./CHANGELOG_TH.md)
- [`DEPENDENCIES_LICENSES.md`](./DEPENDENCIES_LICENSES.md) · [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) · [`ASSET_LICENSE.md`](./ASSET_LICENSE.md)
- โค้ดของโครงการใช้สิทธิ์ **MIT** (`LICENSE`), Assets เริ่มต้นที่สร้างเองใช้ **CC0-1.0** (`ASSET_LICENSE.md`), ส่วนประกอบภายนอกใช้สิทธิ์เดิม
