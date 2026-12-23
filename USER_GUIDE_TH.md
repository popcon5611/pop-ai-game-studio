# คู่มือการใช้งานภาษาไทย — POP AI GAME STUDIO (`v2.3.0 Preview — World Reconstruction & VFX`)

ยินดีต้อนรับสู่ **POP AI GAME STUDIO v2.3.0 Preview** โปรแกรมสร้างเกม **2D / 2.5D / 3D แบบไม่เขียนโค้ด (Local-first)** ที่ทำงานในเครื่องได้ 100% แม้ไม่มีอินเทอร์เน็ตหรือไม่ใช้ AI และเชื่อมต่อ Local AI (Ollama / LM Studio) หรือ AI ภายนอกผ่าน MCP **78 เครื่องมือ** ได้ทันทีเมื่อต้องการผู้ช่วย

> อ่านข้อจำกัดที่ทราบ (Known Limitations) ได้ใน [`RELEASE_NOTES_v2.3.0.md`](./RELEASE_NOTES_v2.3.0.md)

## POP VFX STUDIO (ใหม่ใน V2.3.0 Preview)
1. กดแท็บ **VFX Studio** บนแถบเมนูด้านบน
2. เลือกพรีเซตต้นฉบับทั้ง **10 แบบ** (`Fire`, `Smoke`, `Explosion`, `Sword Slash`, `Magic Circle`, `Lightning Strike`, `Ice Burst`, `Healing Aura`, `Energy Shield`, `Portal`)
3. ปรับแต่งสี ขนาด ความเร็ว ทิศทาง อายุอนุภาค และ Multi-Layer ได้ทันทีผ่าน Live WebGL2 Preview
4. บันทึก/นำเข้า Effect JSON, ส่งออก Transparent PNG / 16f Flipbook หรือกด **วางลงฉากปัจจุบัน** (เล่นแบบ GPU Flipbook Atlas `60 FPS` ใน 3D)

## Smart 2D Image-to-Game (ใหม่ใน V2.2.0 — Preview)
1. เข้า **World Studio** → แท็บ **Smart 2D (ภาพ→เกม)**
2. กด **อัปโหลดภาพ 2D** — ระบบตรวจจับมุมภาพ (`Side View` / `Top-down` / `Isometric`) อัตโนมัติ (เปลี่ยนเองได้)
3. ตรวจดู **Preview Overlay** (สีเขียว = เดินได้, สีแดง = Collider ฐานวัตถุ, สีน้ำเงิน = Occlusion, เส้นฟ้า = Y-Sort Anchor)
4. ใช้โหมด **แก้กรอบ Polygon** เพื่อลากจุดมุมและแก้ประเภทวัตถุ หรือใช้ **เลือกวัตถุ (Smart Select)** คลิกต้นไม้/สิ่งก่อสร้างเพื่อตัดเป็น Sprite โปร่งใส + เติมพื้นหลังด้วย Local Inpainting (รองรับย้าย/หมุน/ย่อ/ขยาย/ทำสำเนา/ลบ และ Undo/Redo)
5. ติ๊กยืนยันกรอบ → กด **ยืนยันและสร้างฉาก 2D** → กด **เปิดใน Editor / Play Mode ทันที** (เดินหน้า/หลังต้นไม้ด้วย Phaser 3.90 Y-Sorting)

*(หมายเหตุ: โมเดล AI เสริมอย่าง SAM/LaMa/TripoSR ไม่ได้บรรจุใน ZIP — ตั้งค่า `POP_PYTHON_EXE` หากต้องการใช้ Python environment ของคุณเอง)*

---

## 1. การเปิดและปิดโปรแกรม
- **เปิดโปรแกรม:** ดับเบิลคลิกไฟล์ `START_STUDIO.bat` (หรือรัน `npm.cmd run build` แล้ว `npm.cmd start`)
- **ปิดโปรแกรมอย่างปลอดภัย:** กดปุ่มปิดสีแดงมุมขวาบนในโปรแกรม หรือรัน `STOP_STUDIO.bat`

## 2. เกมตัวอย่างที่เล่นได้จริง 3 เกม (ใหม่ใน V1.3.0)
กดเมนู **หน้าสร้างเกมใหม่** แล้วเลือกเทมเพลตได้ทันที:
1. **Sky Ruins Runner 2D (`tpl_v13_sky_runner_2d`)** — เกมวิ่งกระโดด 2D บนซากวิหารลอยฟ้า มีแพลตฟอร์ม ศัตรูสไลม์ หนาม คริสตัล เสียงเอฟเฟกต์ CC0 และธงเส้นชัย
2. **Lantern Town Quest 2.5D (`tpl_v13_lantern_town_25d`)** — เกมเมืองโคมไฟ 2.5D มุมมอง **Isometric Diamond Grid** มี Y-Sorting เดินหน้า-หลังบ้านและต้นไม้ได้จริง พร้อมกรอบ footprint collider 35% ด้านล่าง ผู้เฒ่า NPC เหรียญ และประตูชัยชนะ
3. **Crystal Citadel 3D (`tpl_v13_crystal_citadel_3d`)** — เกม 3D เต็มรูปแบบพร้อม `Terrain3D` Heightmap บ้าน ตลาด บ่อน้ำ โคมไฟ ต้นสน คริสตัล ประตูชัยชนะ บรรยากาศพระอาทิตย์ตก และฟิสิกส์ Rapier 3D

*(เทมเพลตเดิมจาก V0.2–V1.2 ยังใช้งานได้ครบทั้งหมด)*

## 3. คลังเสียง CC0 ในตัว (ใหม่ใน V1.3.0)
เข้าเมนู **Asset Library** → กดแท็บกรอง **เสียง SFX/BGM**:
- มีไฟล์เสียง `.wav` ลิขสิทธิ์ **CC0-1.0** พร้อมใช้ 8 ไฟล์ (`sfx_coin`, `sfx_jump`, `sfx_hit`, `sfx_win`, `sfx_portal`, `sfx_click`, `bgm_village_loop`, `bgm_dungeon_loop`)
- กดปุ่ม **ทดลองฟัง** บนการ์ดเพื่อฟังเสียงตัวอย่างได้ทันที
- `Phaser2DRuntime` เชื่อมต่อเสียงเก็บเหรียญ โดนดาเมจ และชนะเกมให้อัตโนมัติ

## 4. ตาราง Isometric และกรอบ Collider ใน Editor (2.5D)
เมื่อเปิดฉาก `2.5D` ใน **Game Editor**:
- แสดง **Isometric Diamond Grid** อัตโนมัติ
- แสดงเส้นประสีแดง `COL` สำหรับ collider ที่มองไม่เห็น
- แสดงกรอบเส้นประสีเหลืองอำพัน (35% ด้านล่าง) สำหรับวัตถุ `DepthOccluder` เพื่อให้ตรวจสอบพื้นที่เดินด้านหน้า-หลังได้ชัดเจน

## 5. Image to Playable World (V1.2 + ปรับปรุง V1.3)
1. เข้า **World Studio** → แท็บ **Image to World**
2. ลากภาพธรรมดา 1 ภาพ (ภาพวาด, ภาพถ่าย, Pixel Art, Anime, แผนที่, Top-down, Isometric หรือภาพ AI)
3. เลือกโหมด **2D**, **2.5D** หรือ **3D** แล้วกด **สร้างแผนที่**
4. V1.3 เพิ่ม **3×3 majority-filter smoothing** (รักษาไอเท็มสำคัญไม่ให้หาย) และการจับคู่โมเดล **3D `.glb`** พร้อมปรับสเกลตามสัดส่วน `[0.85, 1.85]`

## 6. AI ผู้ช่วย (SSE Streaming & Safe Tool Approval)
เข้า **AI Studio** → แท็บ **AI Assistant**:
- รองรับ **Ollama** / **LM Studio** ในเครื่อง และ Adapter สำหรับ Cloud API (ปิดการเสียเงินเป็นค่าเริ่มต้น)
- แสดงคำตอบแบบสตรีมสด (SSE `text/event-stream`)
- หาก AI เสนอเรียกเครื่องมือ โปรแกรมจะแสดง **Safe Tool Call Approval Card** — ต้องกดยืนยันก่อนแก้ไขโปรเจกต์ทุกครั้ง และอนุญาตเฉพาะ 7 เครื่องมือสร้างเกมใน `SAFE_AI_TOOL_ALLOWLIST` เท่านั้น (เครื่องมือเสี่ยง/admin ถูกปฏิเสธ `403`)
- API Key เก็บด้วย Windows DPAPI ไม่ถูกเขียนลง Project JSON, Log หรือไฟล์ Export

## 7. MCP Server (74 เครื่องมือ) & CLI
- **Streamable HTTP:** `http://127.0.0.1:4577/mcp`
- **stdio:** `node --no-warnings=ExperimentalWarning dist-server/server/mcp/mcpStdioEntry.js`
- **Windows CLI:** `POP_STUDIO_CLI.bat`

## 7.1 ข้อจำกัด Smart 2D (Preview)
- Smart 2D ยังเป็น **Preview**: การแยกป้าย `bridge` และ `wall` อัตโนมัติยังไม่แม่นยำทุกภาพ ผู้ใช้สามารถลากแก้จุด Polygon ก่อนยืนยันได้
- การเติมพื้นหลังแบบออฟไลน์ด้วย OpenCV อาจมีรอยเบลอบริเวณเงาเดิม
- Image-to-3D จากภาพเดียวเป็นค่าประมาณ และ AI Model Weights เสริม **ไม่ได้บรรจุ** ในชุดเผยแพร่
- ตั้งค่าเครื่องมือเสริมได้ผ่าน `POP_PYTHON_EXE`, `POP_TRIPOSR_DIR`, `POP_BLENDER_EXE`, `POP_SAM_DIR`, `POP_STUDIO_CACHE_DIR`

## 8. ส่งออกเกม Web Standalone
เข้า **Export Studio** → ตรวจ Pre-Build Check → กด **Export Web Build**
- รองรับทั้ง `2D`, `2.5D` และ `3D` เปิดเล่นแยกจาก Studio ได้ผ่าน Static HTTP Server (เช่น `npx serve .`)
- Windows EXE และ Android APK ยังคงสถานะ `BLOCKED` ตามจริงหากยังไม่ได้ติดตั้ง Rust/Tauri หรือ Android SDK ในเครื่อง

## 9. คีย์ลัดและตัวช่วยสำคัญ
- `Ctrl + K`: ค้นหาเครื่องมือและคำสั่งด่วน
- `Ctrl + S`: บันทึกโปรเจกต์
- `? ช่วยเหลือ`: คู่มือภาษาไทยแบบเข้าใจง่าย
- `สอนใช้งาน`: ตัวช่วยสอนทีละขั้นตอน
- `Backup & Restore` (ใน Settings): สำรองและกู้คืนข้อมูลโปรเจกต์
