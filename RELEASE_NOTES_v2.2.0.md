# POP AI GAME STUDIO V2.2.0 — Smart 2D Preview

**Release Type:** Preview Release Candidate (local staging — awaiting review before GitHub publish)  
**Base Public Release:** `v1.3.1` (`ef413628`)  
**Target Platform:** Windows 11 (Node.js 20+)

---

## Highlights (V1.3.1 → V2.2.0)

### Smart 2D Image-to-Game (Preview)
- **Auto Perspective Detection:** Detects `Side View`, `Top-down`, and `Isometric` camera angles with manual override.
- **Polygon Walkable & Collider Detection:** Builds real contour polygons for `road`, `ground`, `water` (split cleanly around the bridge), `cliff`, `house`, and `tree` — replacing giant bounding boxes with scanline-rasterized collider strips.
- **Pre-Confirmation Preview Overlay:** Green (walkable), Red (base-only collider), Blue (occlusion), Cyan anchor line, draggable polygon vertices, and mandatory confirmation checkbox before scene build.
- **Smart Object Selection & Local Inpainting:** Click any object to extract a transparent RGBA contour sprite (`EXTRACTED_FROM_IMAGE`) onto an independent layer, move/rotate/scale/duplicate/delete, fill background holes via OpenCV Telea + Navier-Stokes + monochrome grain, keep original image backup, and Undo/Redo.
- **Phaser 3.90 Feet-only Collision & Y-Sorting:** Single animated hero spritesheet (`64x64`), trunk/base-only colliders that move with sprites, and real walk-behind tree occlusion (`playerDepth` flips cleanly above/below `treeDepth`).
- **Project Typing:** Creates clean `2D Isometric` (`dimension: '2D'`, `genre: '2D Isometric'`) projects.

### Image-to-3D, One-Click & MCP (V1.4 → V2.1.1)
- **One-Click Image-to-Game (24-stage pipeline):** Supports single & batch image import with real content-based local CV vision (`vision_analyze.py`).
- **TripoSR CUDA + Blender 5.2.5 LTS Cleanup Pipeline:** Wired directly into `OneClickPipelineService` with upright orientation fix (`Rz(+90°)`), polygon decimation (`<= 12,000 tris`), vertex-color BSDF wiring, and explicit `fallbackUsed`/`fallbackReason` reporting (no silent Built-in fallback).
- **Terrain3D Real Albedo Texture:** Preserves and renders `albedoTextureUrl` across Editor and Web Export.
- **74 MCP Tools (HTTP `/mcp` & `stdio`):** Full parity with batch operations and safe allowlist enforcement.

### Security & Fixes
- `npm audit --omit=dev`: **`0 vulnerabilities`** (`zod@4.6.7`).
- `scripts/secret-scan.mjs`: **`PASS — 0 findings`** (blocks secrets, vaults, SQLite DBs, `.env`, `TsubuNova`, and AI weights).
- Fixed Smart 2D right-edge inspector clipping at `1280px` width and added `POP_PYTHON_EXE` override for portability.
- Aligned version string to **`2.2.0`** across `package.json`, `appVersion.ts`, `SETUP.cmd`, and standalone runtime entries.

## Known Limitations
- **Smart 2D is a Preview:** Automated labeling of distinct `bridge` and `wall` polygons is not yet accurate on every image; users can edit polygon vertices before confirming.
- **Inpainting Blur:** OpenCV offline inpainting may leave soft blur near original shadows.
- **Image-to-3D Fidelity:** Single-image reconstructions are approximate and vertex colors may appear muted vs. 2D reference art.
- **Optional Local AI Weights:** SAM, MobileSAM, Florence-2, LaMa, and TripoSR weights are **NOT bundled**.
- **Hardware FPS:** Automated headless Edge captures use SwiftShader software WebGL; real GTX 1060 hardware FPS is not guaranteed from headless numbers alone.
- **Export Targets:** Standalone **Web Export** is supported; native EXE/APK exports are not ready.

## Installation & Checksums
1. Download and extract `POP_AI_GAME_STUDIO_v2.2.0_Windows.zip`
2. Run `SETUP.cmd`
3. Run `LAUNCH.cmd`

- See `SHA256SUMS.txt` and `RELEASE_MANIFEST_v2.2.0.json` (attached in the release staging/assets) for the authoritative SHA256 checksums and per-file parity manifest.
