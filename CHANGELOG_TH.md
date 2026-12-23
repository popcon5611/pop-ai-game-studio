# ประวัติการเปลี่ยนแปลง (CHANGELOG_TH.md)

## [2.3.0] — 2026-12-23: V2.3.0 Preview (World Reconstruction & VFX Update)
### Added
- **POP VFX STUDIO:** แท็บ `VFX Studio` (TH/EN), Live WebGL2 Preview, 10 พรีเซตต้นฉบับ, Multi-Layer, Save/Import JSON, Export PNG/16f Flipbook, Action `play_vfx` ใน Visual Logic และ **4 MCP Tools** (รวมทั้งหมด **`78` MCP Tools**)
- **GPU Flipbook Atlas UV Playback:** เล่น VFX แบบ `60.0 FPS` บน GTX 1060 ใน Three.js 3D (`NormalBlending`) และ CanvasTexture ใน Phaser 2D/2.5D
- **World3D Reconstruction Preview:** จำแนกมุมภาพ `top_down`/`oblique`, กรองบ้านด้วยรูปร่าง/ขอบ/บริบท + ตัดคริสตัลเรืองแสง, ตรวจจับกำแพงเมืองโค้ง, ป้าย **Confidence % / ไม่แน่ใจ (`Amber?`)** และแก้ไขประเภทวัตถุก่อนยืนยัน
### Known Limitations
- เปิดเผยข้อจำกัดครบทั้ง 8 ข้อใน [`RELEASE_NOTES_v2.3.0.md`](./RELEASE_NOTES_v2.3.0.md)

## [2.2.0] — 2026-12-22: Smart 2D Preview Release
### Added
- **Smart 2D Image-to-Game (`World Studio → Smart 2D (ภาพ→เกม)`):**
  - ตรวจจับมุมภาพอัตโนมัติ (`Side View`, `Top-down`, `Isometric`) พร้อมให้ผู้ใช้เปลี่ยนเองได้
  - วิเคราะห์พื้นที่เดินได้และสิ่งกีดขวางเป็น **Polygon ตามรูปทรงจริง** (`road`, `ground`, `water` แยกซ้าย/ขวาเปิดช่องสะพาน, `cliff`, `house`, `tree`) พร้อมแปลงเป็น Collider strips (`rasterizePolygonToStrips`)
  - Preview Overlay ก่อนยืนยัน (เขียว=เดินได้, แดง=Collider ฐาน, น้ำเงิน=Occlusion, เส้นฟ้า=Anchor) ลากแก้ไขจุดมุม Polygon ได้ และต้องติ๊กยืนยันก่อนสร้างฉาก
  - คลิกตัดวัตถุเป็น Sprite PNG โปร่งใส (`EXTRACTED_FROM_IMAGE`), Layer อิสระ ย้าย/หมุน/ย่อ/ขยาย/ทำสำเนา/ลบ, เติมพื้นหลังด้วย OpenCV Telea+NS+monochrome grain, เก็บภาพต้นฉบับ และ Undo/Redo
  - Phaser 3.90 Feet-only Collision และ Y-Sorting เดินหน้า/หลังต้นไม้ได้จริง (ตั้งประเภทโปรเจกต์ `2D Isometric` ถูกต้อง)
- **รวมระบบ V1.4–V2.1.1:** One-Click Image-to-Game (24 ขั้น), Local CV Vision, TripoSR CUDA + Blender 5.2.5 cleanup ใน One-Click (เลิก Silent Fallback, แก้แกน `Rz(+90°)`), `Terrain3D.albedoTextureUrl`, Audit 10 หมวด และ MCP 74 เครื่องมือ (HTTP & stdio)
### Fixed
- ปรับเลขเวอร์ชันเป็น `2.2.0` ตรงกันทุกจุด (`package.json`, `appVersion.ts`, `SETUP.cmd`, `standalone2dEntry.ts`, `standalone3dEntry.ts`)
- แก้การถูกตัดขอบขวาของ Inspector ในหน้า Smart 2D ที่ `1280px` และเพิ่ม `POP_PYTHON_EXE` สำหรับเครื่องภายนอก
- เพิ่มตัวกรองกันไฟล์ `TsubuNova` และโมเดล AI Weights ใน `secret-scan.mjs` และ `build-release-zip.mjs`

## [1.3.1] — 2026-12-21: Runtime & Export Parity Update (Eldoria 2.5D Case Study)
### Fixed
- แก้ `startStudioServer({ port: 0 })` ให้คืนค่าและบันทึก `actualPort` จริง พร้อมแก้ `playtest_run` / `visual_capture` ให้ทำงานผ่าน MCP `stdio` ได้โดยไม่ต้องเปิด Studio ล่วงหน้า
- แก้ `world_generate` สำหรับ `2.5D` ให้สร้าง `tilemap2d` + วัตถุ Y-Sort (`DepthOccluder`) โดยไม่สร้าง `terrain3d` / `environment3d`
- แก้ `ExportService` ให้ rewrite URL เสียงใน `visualLogic.rules` (`play_sfx` / `play_bgm`) เป็น `./assets/*` แก้ปัญหา 404 ในไฟล์ที่ส่งออกครบ 100%
- เพิ่ม MIME types สำหรับเสียง/ภาพ, รองรับ WAV import (`10 MB`), ป้องกันการลบเสียงที่ใช้อยู่ใน `scene.audio` (`409`), และให้ `asset_get` ค้นหา `BUILTIN_AUDIO_ASSETS` ได้
### Added
- **ระบบต่อสู้จริง:** โจมตี (`J`/`F`/`X`/`Space`), ศัตรูมีหลอดเลือดและตายได้, ดรอปทอง/ไอเท็ม, บอสพร้อม Boss HP Bar และ `winOnDefeat` (ทั้ง `Phaser2DRuntime` และ `Three3DRuntime`)
- **ระบบโต้ตอบ NPC & หน้าต่างบทสนทนา:** ปุ่ม `[E]` พร้อม Dialogue Modal (`ถัดไป` / `รับ-ตรวจภารกิจ` / `เปิดร้านค้า`)
- **Export Parity 100% (2D / 2.5D / 3D):** สร้าง `standaloneParityUi.ts`, `standalone2dEntry.ts`, `vite.standalone2d.config.ts` (`runtime2d.js` 125.10 kB) รองรับ HUD, Inventory, Shop, Quest, Save/Load, Visual Logic, Multi-scene Portal และ Audio
- **ขยายพารามิเตอร์ MCP & Batch 40 คำสั่ง:** รองรับ `$N.field` / `$last.field` chaining สร้าง **Eldoria Crown of Crystals 2.5D** จากโปรเจกต์ว่างผ่าน MCP `stdio` ใน **14 calls (10,749 ms)** เล่นจริงตั้งแต่ต้นจนชนะบอส **0 errors**
- เพิ่ม Regression Tests (`test:v131`), Parity Check 3 มิติ (`verify:v131-dims`), และ Eldoria E2E (`verify:v131-eldoria`)

## [1.3.0] — 2026-12-21: Sample Games (2D/2.5D/3D), CC0 Audio, 2.5D Overlays, AI Streaming & 64-Tool MCP Verification
### Added
- **3 เกมตัวอย่างที่เล่นได้จริง:** `Sky Ruins Runner 2D` (`tpl_v13_sky_runner_2d`), `Lantern Town Quest 2.5D` (`tpl_v13_lantern_town_25d`), และ `Crystal Citadel 3D` (`tpl_v13_crystal_citadel_3d`)
- **คลังเสียง CC0-1.0 ในตัว 8 ไฟล์** ใน `public/builtin-audio/` พร้อมแท็บกรอง `เสียง SFX/BGM`, ปุ่ม **ทดลองฟัง** ใน `AssetLibraryView.tsx`, รองรับ `kind: 'audio'` ใน MCP `asset_search`, และเสียง SFX อัตโนมัติใน `Phaser2DRuntime.ts`
- **2.5D Isometric Diamond Grid & Collider Overlays** ใน `SceneCanvas2D.tsx` (เส้นประสีแดง `COL` สำหรับ collider ที่มองไม่เห็น และเส้นประสีเหลืองอำพัน 35% ด้านล่างสำหรับ `DepthOccluder`)
- **AI Assistant SSE Streaming & Safe Tool Approval:** `POST /api/v1/ai/chat/stream` (Ollama NDJSON streaming), `POST /api/v1/ai/chat/execute-tool` (ตรวจ `SAFE_AI_TOOL_ALLOWLIST` 7 เครื่องมือ; ปฏิเสธเครื่องมืออื่นด้วย `403`), และ Approval Card ใน `AiAssistantTab.tsx`
- **ชุดตรวจสอบครบวงจร:** `scripts/verify-v13-all-64-mcp.mjs` (`64/64 PASS` ทั้ง HTTP `/mcp` และ `stdio`), `scripts/verify-v13-release.mjs` (3 เกมตัวอย่าง + Audio + AI + Isolated Web Export ทั้ง 3 มิติ), และ `scripts/secret-scan.mjs`
- **เอกสารสองภาษา:** `README.md`, `USER_GUIDE_EN.md`, `CHANGELOG.md`, `RELEASE_NOTES_v1.3.0.md`, `V1.3.0_VERIFICATION_REPORT_TH.md`
### Changed
- ปรับปรุง Image-to-World ด้วย 3×3 majority-filter smoothing (รักษาไอเท็มสำคัญ) และจับคู่โมเดล 3D `.glb` + proportional scaling `[0.85, 1.85]`
- อัปเกรดเลขเวอร์ชันเป็น `1.3.0` ใน `package.json` และ `server/services/systemService.ts`

## [1.2.0] — ORDER 12O: Image to Playable World
### Added
- `src/shared/world/imageToWorldEngine.ts`: ระบบวิเคราะห์ภาพออฟไลน์ 7 คลาส, Multi-Cue Depth + Multi-View Fusion, BFS Pathfinding + Stuck-Zone Detection, ตัวสร้างโลก 2D / 2.5D (Y-Sort) / 3D (`Terrain3D` + `.glb`), Manual Grid Paint, Color Rules, Edge Extrapolation (`ExtrapolatedRegion`) และ Multi-Map Portal Linking
- `server/services/imageDecoderService.ts`: ถอดรหัส PNG ใน Node.js (จำกัดขนาด/maxOutputLength ป้องกัน DoS) + Edge Canvas fallback สำหรับ JPG/WEBP
- `server/services/localVisionModelProbe.ts` & `imageToWorldService.ts`: ตรวจสภาพเครื่อง GTX 1060 6GB และรายงาน SAM 2 / Depth Anything V2 Small / MapAnything ตามจริง + Lock/OCC + Magic-byte 5MB validation
- `src/modules/world-studio/ImageToWorldPanel.tsx`: หน้าจอ Easy Mode 5 ขั้นตอน + Advanced Mode ใน World Studio
- อัปเกรด `Phaser2DRuntime.ts`, `exportService.ts`, `GameEditorView.tsx` รองรับ Invisible Colliders และ 2.5D Y-Sorting + Web Export
- เพิ่ม 6 เครื่องมือ MCP (`image_world_import`, `image_world_analyze`, `image_world_generate`, `image_world_edit`, `image_world_preview`, `image_world_playtest` — รวม 64 เครื่องมือ) + Specialist Skill `pop-studio-image-to-world`

## [1.1.0] — ORDER 11: Real AI Integration, MCP Server, Multi-Agent Gateway & 18 Specialist Skills
### Added
- `src/shared/ai/gatewayContracts.ts`: สัญญากลางสำหรับ Scopes, Evidence-based Agent Status, Locks, Task Queue, AI Providers และ Budget Policy
- `server/db/sqliteDb.ts` + `server/services/projectService.ts`: เพิ่ม `PRAGMA busy_timeout = 5000`, `projects.revision` (OCC), และ 8 ตาราง V1.1
- `server/services/secretStoreService.ts`: ระบบเก็บ API Key/CLI Token ด้วย Windows DPAPI (`CurrentUser`) + `redactSecrets`
- `server/services/gatewayAuthService.ts` & `concurrencyLockService.ts`: Auth, Rate Limit (60/min), Origin Guard, Audit Log, Locks (`409`), Task Queue & Handoff
- `server/services/visualInspectionService.ts`: ถ่ายภาพหน้าจอจริง (`visual_capture`) และ Playtest อัตโนมัติ (`playtest_run`) ผ่าน Headless Edge
- `server/services/studioToolRegistry.ts`: 58 เครื่องมือ MCP/API ครอบคลุม Studio, Project, Scene, World, Asset, Modules, Visual Logic, UI, Playtest, Visual, Build, Collaboration & Batch
- `server/mcp/mcpProtocol.ts` & `mcpStdioEntry.ts` + `START_MCP_SERVER.bat`: MCP stdio และ Streamable HTTP `/mcp`
- `scripts/pop-studio-cli.mjs` & `POP_STUDIO_CLI.bat`: Windows CLI สำหรับ ChatGPT + Desktop Commander
- `server/services/aiProviderService.ts`: Adapter สำหรับ Ollama, LM Studio, OpenAI, Gemini, Anthropic, OpenAI-compatible และ Custom
- `src/modules/ai-studio/` (`AiAssistantTab`, `AiOfflinePatchTab`, `AiProviderSettingsTab`, `McpGatewayTab`, `CollaborationCenterTab`, `EditorAiDrawer`): UI ครบชุดพร้อม Drawer พับเก็บได้ใน Editor
- 18 POP Studio Specialist Skills ใน `%USERPROFILE%\.agents\skills\`
- แก้ไขบั๊ก PowerShell 5.1 `-AsHashtable` ใน `START_STUDIO.bat`
