# POP AI GAME STUDIO — English User Guide (`V2.3.0 Preview — World Reconstruction & VFX`)

Local-first, no-code 2D / 2.5D / 3D game creation studio built for Windows 11 (works cleanly on low-spec hardware like Intel i5-8300H / GTX 1060 6GB / 24GB RAM). Create, edit, playtest, and export standalone web games **without requiring internet or AI** — or connect Local AI (Ollama / LM Studio) and external MCP agents (**78 tools**) when you want assistance.

> See [`RELEASE_NOTES_v2.3.0.md`](./RELEASE_NOTES_v2.3.0.md) for all disclosed Known Limitations.

## POP VFX STUDIO (New in V2.3.0 Preview)
1. Open the **VFX Studio** tab in the top bar.
2. Choose from the **10 original procedural presets** (`Fire`, `Smoke`, `Explosion`, `Sword Slash`, `Magic Circle`, `Lightning Strike`, `Ice Burst`, `Healing Aura`, `Energy Shield`, `Portal`).
3. Customize colors, size, speed, lifetime, direction, and multi-layer stacks with live WebGL2 preview.
4. Save/import Effect JSON, export Transparent PNG or 16-frame Flipbook, or click **Place in Active Scene** (GPU Flipbook Atlas UV playback in 3D, CanvasTexture in 2D/2.5D).

## Smart 2D Image-to-Game (New in V2.2.0 — Preview)
1. Open **World Studio** → **Smart 2D (ภาพ→เกม)** tab.
2. Click **Upload 2D Image** — auto-detects `Side View`, `Top-down`, or `Isometric` (override manually anytime).
3. Review the **Preview Overlay**: Green (walkable), Red (base-only collider), Blue (occlusion), Cyan line (Y-sort anchor).
4. Use **Edit Polygon** to drag vertices before confirming, or **Smart Select** to click a tree/object, extract it as a transparent RGBA sprite layer, move/rotate/scale/duplicate/delete it, inpaint the background hole locally, and Undo/Redo.
5. Check the confirmation box → click **Confirm & Build 2D Scene** → click **Open in Editor / Play Mode** to walk in front of and behind objects using Phaser 3.90 Y-sorting.

*(Note: Optional Python/AI weights such as SAM, LaMa, Florence-2, and TripoSR are NOT bundled in the ZIP. Set `POP_PYTHON_EXE` if using your own local Python environment.)*

---

## 1. Quick Start

1. Run `START_STUDIO.bat` (or `npm.cmd run build && npm.cmd start`).
2. Open `http://127.0.0.1:4577` in Microsoft Edge or Chrome.
3. Run `STOP_STUDIO.bat` when finished.

---

## 2. Create a Game in Minutes (3 New V1.3.0 Playable Samples)

Go to **New Game** (`หน้าสร้างเกมใหม่`) and pick any starter template:

- **2D Sample — Sky Ruins Runner (`tpl_v13_sky_runner_2d`)**: Side-scrolling platformer with floating platforms, patrolling slime enemy, spike trap, collectible gems, CC0 sound effects, and victory goal flag.
- **2.5D Sample — Lantern Town Quest (`tpl_v13_lantern_town_25d`)**: Isometric view with diamond grid overlay, Y-sorted cottages/trees/boulders, lower-35% footprint colliders so players walk naturally behind and in front of props, Elder NPC, coins, and victory portal.
- **3D Sample — Crystal Citadel (`tpl_v13_crystal_citadel_3d`)**: Full `Terrain3D` heightmap world with cottages, market stall, stone well, street lantern, pine tree, cyan & gold crystals, `Victory_Portal`, sunset atmosphere, and Rapier 3D physics.

All previous V0.2–V1.2 starter templates remain available.

---

## 3. Built-in CC0 Audio Library

Open **Asset Library** and click the **Audio SFX/BGM** (`เสียง SFX/BGM`) filter tab:
- 8 procedural CC0-1.0 `.wav` assets included: `sfx_coin.wav`, `sfx_jump.wav`, `sfx_hit.wav`, `sfx_win.wav`, `sfx_portal.wav`, `sfx_click.wav`, `bgm_village_loop.wav`, and `bgm_dungeon_loop.wav`.
- Click **Play / Stop Preview** (`ทดลองฟัง`) on any card to audition audio right inside the studio.
- Phaser 2D runtime triggers coin, damage, and victory SFX automatically (error-safe if audio is muted or unavailable).

---

## 4. 2.5D Isometric Grid & Collider Overlays

In **Game Editor**, when a `2.5D` scene is open:
- The canvas automatically renders an **Isometric Diamond Grid** when grid display is enabled.
- Invisible 2D colliders show a dashed red `COL` wireframe.
- `DepthOccluder` props show a dashed amber **lower-35% footprint collider** so you can visually verify walk-behind depth sorting before clicking **Play**.

---

## 5. Image to Playable World (V1.2 + V1.3 Smoothing)

1. Open **World Studio** -> **Image to World**.
2. Drop any image (drawing, photo, pixel art, anime, map, top-down, isometric, or AI art).
3. Choose **2D**, **2.5D**, or **3D** mode and click **Generate**.
4. V1.3 adds **3×3 majority-filter smoothing** (preserving interactive items) and richer **3D `.glb` matching** with proportional scaling (`[0.85, 1.85]`).
5. Use **Expand Edges** to grow the world (tagged as `ExtrapolatedRegion`) or link two scenes with portals.

Offline CV processing works with zero internet and zero paid APIs. Optional local vision models (`SAM 2`, `Depth Anything V2 Small`, `MapAnything`) are probed safely without auto-downloading large weights.

---

## 6. AI Assistant (SSE Streaming & Safe Tool Approval)

Open **AI Studio** -> **AI Assistant**:
- Works with **Local AI (Ollama / LM Studio)** and optional cloud adapters (OpenAI, Gemini, Anthropic, OpenAI-compatible, custom).
- Responses stream live via Server-Sent Events (`POST /api/v1/ai/chat/stream`).
- When an AI proposes a tool call, the studio displays a **Safe Tool Call Approval Card** — nothing mutates your project until you explicitly click **Approve**.
- Only 7 gameplay-building tools are permitted in `SAFE_AI_TOOL_ALLOWLIST` (`world_generate`, `entity_add`, `module_install`, `module_manage_content`, `logic_rule_create`, `ui_widget_add`, `image_world_edit`). Admin/destructive tools such as `project_restore` return `403 Forbidden`.
- API keys are stored via Windows DPAPI (`SecretStoreService`), never written to project JSON, logs, or exported builds.

---

## 7. MCP Server (74 Verified Tools)

External AI clients (Codex, Antigravity, Desktop Commander / CLI) connect via:
- **Streamable HTTP:** `http://127.0.0.1:4577/mcp`
- **stdio:** `node --no-warnings=ExperimentalWarning dist-server/server/mcp/mcpStdioEntry.js`
- **Windows CLI:** `POP_STUDIO_CLI.bat`

All **74 MCP tools** are protected by Bearer tokens, per-agent permission scopes, project allowlists, rate limiting (60 req/min/agent), optimistic concurrency revisions, and project/scene locks.

---

## 8. Export Standalone Web Games

Open **Export Studio** and click **Export Web Build**:
- Generates a self-contained folder with `index.html`, runtime bundle, scene data, and assets — no Studio backend required.
- Supports `2D`, `2.5D`, and `3D` projects.
- Serve the exported folder with any static HTTP server (e.g., `npx serve`) and play directly in a browser.

---

## 9. Honest Limitations & Status

- **Windows EXE / Android APK native exports:** `BLOCKED` (requires installing Rust/Tauri or Android SDK locally; readiness check and toolchain probe are built-in).
- **LM Studio / Cloud APIs:** `NOT CONFIGURED` / `OFFLINE` by default (zero paid API calls made automatically).
- **Local Python ML vision weights (SAM 2 / Depth Anything V2 / MapAnything):** Optional; not installed automatically. Offline Pure-Node CV mode works out of the box.
- **License:** Code under **MIT** (`LICENSE`); built-in images, 3D `.glb` models, and procedural `.wav` audio under **CC0-1.0** (`ASSET_LICENSE.md`).
- **Smart 2D Preview:** Automatic `bridge` and `wall` labeling is not accurate on every image (editable polygons are provided before confirmation); offline inpainting may leave soft blur.
- **Portable Optional Tools:** Configure via `POP_PYTHON_EXE`, `POP_TRIPOSR_DIR`, `POP_BLENDER_EXE`, `POP_SAM_DIR`, and `POP_STUDIO_CACHE_DIR` — no AI weights are bundled.
