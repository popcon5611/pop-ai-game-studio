# Changelog — POP AI GAME STUDIO

All notable changes to **POP AI GAME STUDIO** are documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and Semantic Versioning.

---

## [2.3.0] — 2026-12-23 (V2.3.0 Preview — World Reconstruction & VFX Update)

### Added
- **POP VFX STUDIO Integration:** Bilingual (`TH/EN`) **VFX Studio** tab with Live WebGL2 preview, 10 original procedural presets, Multi-Layer editor, Save/Import JSON, Transparent PNG & 16-frame Flipbook export, `play_vfx` Visual Logic action, and **4 VFX MCP tools** (`78` total across HTTP `/mcp` & stdio).
- **GPU Flipbook Atlas Playback:** Cached WebGL2 16-frame flipbook atlas with GPU UV offset (`NormalBlending`) in Three.js 3D (`60.0 FPS` measured on GTX 1060) and CanvasTexture blitting in Phaser 2D/2.5D.
- **World3D Reconstruction Preview:** Multi-cue `top_down`/`oblique` perspective detection, polygonal shape/boundary/context filtering, glowing crystal exclusion, curved stone rampart wall detection, **Confidence % + Uncertain (`Amber?`)** warnings, and inline Type reclassification before building.

### Known Limitations
- See [`RELEASE_NOTES_v2.3.0.md`](./RELEASE_NOTES_v2.3.0.md) for all 8 disclosed limitations (Character3D Rig `DISTORTION_WARNING`, TripoSR single-view geometry, UV-only multi-view, heuristic CV errors, large 3D scenes unverified, EXE/APK not ready, optional external AI tools).

---

## [2.2.0] — 2026-12-22 (Smart 2D Preview Release)

### Added
- **Smart 2D Image-to-Game (`World Studio → Smart 2D`):**
  - Auto perspective detection (`side_view`, `top_down`, `isometric`) with manual override.
  - Real contour polygon detection (`road`, `ground`, `water` split around bridge, `cliff`, `house`, `tree`) and scanline polygon-to-strip collider rasterization (`rasterizePolygonToStrips`).
  - Interactive Preview Overlay (Green walkable, Red base-only collider, Blue occlusion, Cyan Y-sort anchor) with draggable polygon vertices and mandatory confirmation gate.
  - Smart Object Selection via local OpenCV 5.0 GrabCut + LAB contour extraction into transparent RGBA sprite layers (`EXTRACTED_FROM_IMAGE`), move/rotate/scale/duplicate/delete, dual-stage Telea + Navier-Stokes + subtle monochrome grain inpainting, original image backup, and Undo/Redo.
  - Phaser 3.90 feet-only collision and `anchorYRatio` Y-sorting across both `2D` and `2.5D` scenes.
- **V1.4–V2.1.1 Systems Included:** One-Click Image-to-Game (24 stages), local CV vision (`vision_analyze.py`), TripoSR CUDA + Blender 5.2.5 LTS cleanup wired into One-Click with explicit `fallbackUsed`/`fallbackReason` (no silent fallback), upright `Rz(+90°)` mesh fix, `Terrain3D.albedoTextureUrl` preservation, 10-category Visual Quality Audit, and 74 MCP tools (HTTP `/mcp` & `stdio`).

### Fixed
- Aligned version `2.2.0` across `package.json`, `server/services/appVersion.ts`, `SETUP.cmd`, `standalone2dEntry.ts`, and `standalone3dEntry.ts`.
- Prevented Smart 2D right-edge inspector clipping at `1280px` width and added `POP_PYTHON_EXE` env override.
- Added explicit `TsubuNova` and AI weight file guards to `scripts/secret-scan.mjs` and `scripts/build-release-zip.mjs`.

### Known Limitations
- Smart 2D is a Preview: distinct `bridge`/`wall` labeling and isolated wall collision are not yet accurate on every image.
- Offline OpenCV inpainting may leave soft blur; optional AI weights (SAM/MobileSAM/Florence-2/LaMa/TripoSR) are not bundled.
- Web Export is supported; Windows EXE and Android APK exports are not ready.

---

## [1.3.1] — 2026-12-21 (Runtime & Export Parity Update)

### Fixed
- **Standalone MCP `stdio` & `actualPort`:** `startStudioServer({ port: 0 })` now returns and records the real OS-assigned port (`actualPort`). `visualInspectionService.ts` uses reliable `nav-projects` -> `btn-open-project-<id>` -> `nav-game-editor` navigation, SwiftShader WebGL flags, and optional `sceneId` activation.
- **`world_generate` for `2.5D`:** Generates `tilemap2d` + biome-appropriate Y-sorted `DepthOccluder` sprites and explicitly clears `terrain3d` / `environment3d`.
- **Visual Logic Audio Export Rewrite:** `ExportService` rewrites `/builtin-audio/*` and project audio URLs inside `project.visualLogic.rules` (`play_sfx` / `play_bgm`) to `./assets/*`, eliminating `404` errors in exported builds.
- **Audio MIME & `asset_get`:** Added `.wav`, `.jpg`, `.jpeg`, `.webp`, `.ogg`, `.mp3` MIME types in `server/index.ts`, WAV magic-byte import (`10 MB` cap) and `scene.audio` delete guard (`409`) in `assetService.ts`, and `BUILTIN_AUDIO_ASSETS` lookup in MCP `asset_get`.

### Added
- **Combat, Enemy Death, Drops & Boss System** (`Phaser2DRuntime.ts` + `Three3DRuntime.ts`): Attack (`J`/`F`/`X`/`Space`), floating HP bars, boss HP bar overlay, drop spawning (points/gold/item), `winOnDefeat`, and Visual Logic events `on_enemy_defeat` / `on_boss_defeat`.
- **NPC Interaction & Dialogue Modal:** Proximity prompt `[E]` and modal with Next, Quest Accept/Claim, and Open Shop.
- **Full 2D / 2.5D / 3D Export Parity:** Shared `src/standalone/standaloneParityUi.ts`, `src/standalone/standalone2dEntry.ts` + `vite.standalone2d.config.ts` (`runtime2d.js`, `125.10 kB`), multi-scene portal transitions, and full `project` + audio bundling across all scenes.
- **Expanded MCP Parameters & 40-Call Batch Chaining:** Added optional parameters across `scene_create`, `entity_add`, `entity_transform`, `world_generate`, `world_set_environment`, `asset_import`, `logic_rule_create`, `ui_widget_add`, `playtest_run`, and `visual_capture`; expanded `batch_execute` from 15 to 40 calls with `$N.field` / `$last.field` reference substitution.
- **Regression & Eldoria 2.5D Proof:** `scripts/test-v131-parity-unit.mjs` (4/4), `scripts/verify-v131-all-dimensions.mjs` (2D/2.5D/3D), and `scripts/verify-v131-eldoria-mcp.mjs` (built from empty 2.5D project via standalone MCP `stdio` in **14 calls / 10,749 ms**, full playthrough **PASS, 0 errors**).

---

## [1.3.0] — 2026-12-21

### Added
- **3 New Playable Sample Game Templates:**
  - `tpl_v13_sky_runner_2d` — **Sky Ruins Runner 2D** (side-scrolling platformer with slime patrol, spikes, gems, CC0 SFX, goal flag).
  - `tpl_v13_lantern_town_25d` — **Lantern Town Quest 2.5D** (isometric diamond grid, Y-sorted cottages/trees/boulders, lower-35% footprint colliders, Elder NPC, coins, victory portal).
  - `tpl_v13_crystal_citadel_3d` — **Crystal Citadel 3D** (`Terrain3D` heightmap, cottages, market stall, stone well, lantern, pine tree, cyan & gold crystals, victory portal, sunset atmosphere).
- **Built-in CC0-1.0 Audio Library (8 procedural `.wav` assets):**
  - `sfx_coin.wav`, `sfx_jump.wav`, `sfx_hit.wav`, `sfx_win.wav`, `sfx_portal.wav`, `sfx_click.wav`, `bgm_village_loop.wav`, `bgm_dungeon_loop.wav`.
  - Added Audio filter tab (`เสียง SFX/BGM`) with Play/Stop HTML5 audio preview in Asset Library.
  - Added `kind: 'audio'` support to MCP `asset_search`.
  - Added error-safe runtime SFX triggers (`playSafeSfx`) in `Phaser2DRuntime.ts`.
- **2.5D Editor Overlays (`SceneCanvas2D.tsx`):**
  - Isometric Diamond Grid overlay for `2.5D` scenes.
  - Dashed red `COL` wireframe overlay for invisible 2D colliders.
  - Dashed amber lower-35% footprint collider overlay for `DepthOccluder` props.
- **AI Assistant SSE Streaming & Safe Tool Approval:**
  - Added `POST /api/v1/ai/chat/stream` (`text/event-stream`) with live Ollama NDJSON streaming.
  - Added `POST /api/v1/ai/chat/execute-tool` enforced by `SAFE_AI_TOOL_ALLOWLIST` (7 gameplay-building tools; disallowed/admin tools return `403`).
  - Added Safe Tool Call Approval Card in `AiAssistantTab.tsx` (explicit user click required before any mutation).
- **Verification & Release Tooling:**
  - Added `scripts/verify-v13-all-64-mcp.mjs` (`npm run verify:v13-mcp64`) testing all 64 MCP tools across HTTP `/mcp` and `stdio`.
  - Added `scripts/verify-v13-release.mjs` (`npm run verify:v13`) testing all 3 sample games (Editor, Play, Stop, and isolated standalone Web Exports).
  - Added `scripts/secret-scan.mjs` to ensure zero secrets, credentials, `.sqlite`, vaults, or personal user paths enter Git.
  - Added English user guide (`USER_GUIDE_EN.md`), bilingual `README.md`, and `RELEASE_NOTES_v1.3.0.md`.

### Changed
- Improved **Image-to-World** accuracy with 3×3 majority-filter smoothing (preserving interactive items) and richer 3D `.glb` matching with proportional scaling `[0.85, 1.85]`.
- Bumped Studio version to `1.3.0` in `package.json` and `server/services/systemService.ts`.

### Fixed
- Verified low-spec 3D guards (`pixelRatio <= 1.5`, shadow map `1024`) remain active across `SceneCanvas3D.tsx` and `Three3DRuntime.ts`.

### Security
- Zero paid API calls enabled by default; `SAFE_AI_TOOL_ALLOWLIST` strictly blocks destructive/admin tools from AI chat execution.
- Secret scan passes with **0 findings** across all tracked repository files.

---

## [1.2.0] — 2026-12-18

### Added
- **Image to Playable World (ORDER 12O):** Pure-Node PNG decoder, 7-class segmentation, BFS pathfinding, multi-view depth fusion, 2D / 2.5D (Y-sorting + lower-35% footprint colliders) / 3D (`Terrain3D` + `.glb`) generation, edge expansion, scene portal linking, and 6 new `image_world_*` MCP tools (64 total tools).
- Added `pop-studio-image-to-world` specialist skill and 9-image acceptance test suite (`npm run verify:v12-i2w`).
- MIT (`LICENSE`) and CC0-1.0 (`ASSETS_LICENSE.md`) licensing baseline.

---

## [1.1.0] — 2026-12-17

### Added
- **Real AI Integration, MCP Server & Multi-Agent Gateway (ORDER 11):**
  - Provider adapters for Ollama, LM Studio, OpenAI, Gemini, Anthropic, OpenAI-compatible, and custom endpoints.
  - Windows DPAPI `SecretStoreService`, Bearer auth, RBAC scopes, project allowlists, rate limiting, OCC revisions, and project/scene locks.
  - 58 MCP tools exposed over Streamable HTTP `/mcp`, `stdio`, and `POP_STUDIO_CLI.bat`.
  - AI Collaboration Center, Task Queue, Handoff, and 18 specialist skills.

---

## [1.0.0-rc.1] — 2026-12-17

### Added
- Complete standalone 2D (Phaser 3.90) + 3D (Three.js 0.187 + Rapier 0.21) game creation studio, World Studio, 12 Game Modules, Visual Logic, UI Studio, Character Studio, Safe ZIP import, Interactive Tutorial, Offline AI Safe Patch, Local Co-op, Mobile/Tablet layout, Pre-Build Validator, and standalone Web Export.

---

## [0.1.0] — 2026-12-16

### Added
- Foundation checkpoint: React + TypeScript + Vite + Node.js local backend + SQLite (WAL mode), Project Schema with versioning and migrations, Backup/Restore, Dark Premium UI shell, `START_STUDIO.bat` / `STOP_STUDIO.bat`.
