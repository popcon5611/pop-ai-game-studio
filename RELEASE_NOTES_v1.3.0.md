# POP AI GAME STUDIO — Release Notes `v1.3.0`

**Release Date:** 2026-12-21  
**License:** MIT (Code) / CC0-1.0 (Built-in Assets & Audio)  
**Compatibility:** Fully backward-compatible with `v1.2.0`, `v1.1.0`, and `v1.0.0-rc.1`

---

## English Highlights

1. **3 New Playable Sample Game Templates (`2D`, `2.5D`, `3D`)**
   - `tpl_v13_sky_runner_2d` — **Sky Ruins Runner 2D** (side-scrolling platformer with patrolling slime, spikes, gems, CC0 SFX, goal flag).
   - `tpl_v13_lantern_town_25d` — **Lantern Town Quest 2.5D** (isometric diamond grid, Y-sorted cottages/trees/boulders, lower-35% footprint colliders, Elder NPC, coins, victory portal).
   - `tpl_v13_crystal_citadel_3d` — **Crystal Citadel 3D** (`Terrain3D` heightmap, cottages, market stall, stone well, lantern, pine tree, cyan & gold crystals, victory portal, sunset lighting).
2. **Built-in CC0-1.0 Audio Library (8 WAV Assets)**
   - Procedural CC0 `.wav` SFX & BGM loops with **Audio SFX/BGM** filter tab and in-editor Play/Stop preview, MCP `asset_search(kind: "audio")`, and error-safe `Phaser2DRuntime` SFX hooks.
3. **2.5D Isometric Grid & Collider Overlays**
   - Automatic Isometric Diamond Grid for `2.5D` scenes, dashed red `COL` wireframes for invisible colliders, and dashed amber lower-35% footprint overlays for `DepthOccluder` props.
4. **AI Assistant SSE Streaming & Safe Tool Approval**
   - Live streaming via `POST /api/v1/ai/chat/stream` (Ollama NDJSON SSE).
   - Explicit-approval Safe Tool Call Card + `POST /api/v1/ai/chat/execute-tool` restricted to 7 gameplay-building tools in `SAFE_AI_TOOL_ALLOWLIST` (`403` for admin/destructive tools).
5. **Image-to-World Refinements**
   - 3×3 majority-filter smoothing (preserving interactive cells) and richer 3D `.glb` matching with proportional scaling `[0.85, 1.85]`.
6. **64/64 Verified MCP Tools & Full Regression**
   - `verify:v13-mcp64`: **64/64 PASS** (HTTP `/mcp` & `stdio`).
   - `verify:v13`: **3/3 sample games Editor + Play + Isolated Web Exports PASS (0 errors)**.
   - Regressions (`verify:v12-i2w`, `verify:v11`, `verify:rc`): **ALL PASS (0 errors)**.
   - `scripts/secret-scan.mjs`: **0 findings**.

---

## สรุปการอัปเดตภาษาไทย

- เพิ่มเกมตัวอย่างที่เล่นและส่งออกได้จริง 3 เกม (**2D / 2.5D / 3D**)
- เพิ่มคลังเสียง **CC0-1.0** ในตัว 8 ไฟล์ พร้อมแท็บกรอง **เสียง SFX/BGM**, ปุ่ม **ทดลองฟัง** และ SFX อัตโนมัติใน `Phaser2DRuntime`
- เพิ่ม **Isometric Diamond Grid** และกรอบ collider 35% ด้านล่างสำหรับโหมด **2.5D** ใน Editor
- เพิ่ม **AI Assistant SSE Streaming** และ **Safe Tool Call Approval Card** (จำกัดสิทธิ์ 7 เครื่องมือ; ปฏิเสธเครื่องมือเสี่ยง `403`)
- ปรับปรุง **Image-to-World** ด้วย 3×3 smoothing และจับคู่ `.glb` พร้อมปรับสเกลตามสัดส่วน
- ตรวจสอบ **MCP ครบทั้ง 64 เครื่องมือ (`64/64 PASS`)** ทั้ง HTTP `/mcp` และ `stdio`
- ทดสอบ **Standalone Web Export ทั้ง 3 มิติ** และ Regression V1.0–V1.2 ผ่านทั้งหมด **0 errors**
- เพิ่มเอกสารสองภาษา (`README.md`, `USER_GUIDE_EN.md`, `USER_GUIDE_TH.md`, `CHANGELOG.md`, `CHANGELOG_TH.md`)

---

## Known Limitations / ข้อจำกัดที่รายงานตามจริง

- **Windows EXE / Android APK native exports:** `BLOCKED` (requires Rust/Tauri or Android SDK installed locally).
- **LM Studio / Cloud APIs:** `NOT CONFIGURED` / `OFFLINE` by default (no paid API calls executed automatically).
- **Optional Python Vision Models (SAM 2 / Depth Anything V2 / MapAnything):** Not auto-downloaded; pure-Node offline CV works out of the box.
- **Note on 3D FPS in headless SwiftShader:** `~17-19 FPS` shown in headless software WebGL screenshots is due to CPU rendering in automated tests; real GTX 1060 hardware runs much higher with `pixelRatio <= 1.5` and `1024` shadow map caps.

## Upgrade Notes

Drop-in compatible with `v1.2.0` projects (Schema `v7`). No manual migration required.
