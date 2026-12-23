# POP AI GAME STUDIO — V2.3.0 Preview Release Notes

**Release Label:** `V2.3.0 Preview` (RC1)  
**Target Platform:** Windows 10/11 (Web Editor + Standalone 2D/2.5D/3D Web Export)  
**License:** MIT (Source Code) · CC0-1.0 (Built-in Starter Assets)

## Highlights

- **POP VFX STUDIO (Integrated):** New bilingual (`TH/EN`) **VFX Studio** tab with Live WebGL2 preview, **10 original procedural presets** (`Fire`, `Smoke`, `Explosion`, `Sword Slash`, `Magic Circle`, `Lightning Strike`, `Ice Burst`, `Healing Aura`, `Energy Shield`, `Portal`), Multi-Layer editor, Save/Import Effect JSON, Transparent PNG & 16-frame Flipbook export, and one-click placement into active scenes.
- **High-Performance GPU Flipbook Runtime:** Cached WebGL2 16-frame Flipbook Atlas with pure GPU UV offset playback in Three.js 3D (`NormalBlending`, **60.0 FPS** measured on GTX 1060 with active VFX emitters) and CanvasTexture blitting in Phaser 2D/2.5D.
- **World3D Reconstruction Preview (Experimental / Preview):** Clean procedural ground albedo (no raw image pasted onto terrain), stylized Blender house/tree/bridge/stone-wall generation, merged meshes, multi-cue `top_down` / `oblique` perspective detection, polygonal shape/boundary/context filtering, glowing crystal exclusion, **Confidence % + Uncertain (`Amber?`)** warnings, and inline object Type reclassification before building.
- **78 MCP Tools (HTTP & stdio):** Added **4 VFX MCP tools** (`vfx_list_presets`, `vfx_add_emitter`, `vfx_attach_to_entity`, `vfx_save_custom_effect`) sharing the same authenticated tool registry (`Bearer pop_ag_*` on HTTP `/mcp`).
- **Visual Logic & Export Parity:** Added `play_vfx` Visual Logic action and Standalone Web Export parity across 2D and 3D (`build-manifest.json` + zero console/page errors verified in Edge).

## Screenshots (Existing Verified Evidence)

- `docs/screenshots/v2.3.0/01_vfx_studio_10_presets.png`
- `docs/screenshots/v2.3.0/02_world3d_fresh_mountain.png`
- `docs/screenshots/v2.3.0/03_gameplay_vfx_exports.png`

## Known Limitations (Important — Please Read!)

1. **Character3D Auto-Rig is not yet production-ready:** Custom image-to-3D character rigs still report `DISTORTION_WARNING` (`maxEdgeStretchRatio: 6.012` in Attack pose vs `< 2.2` target). Use built-in rigged characters for production gameplay.
2. **TripoSR uses Single-View Geometry:** 3D character mesh geometry is generated from a single front image (`single_view_triposr`), not true multi-view geometry reconstruction.
3. **Multi-view images assist Texture Projection only:** Side/back reference images are used solely for per-texel UV texture baking (`multiview_uv_projection`).
4. **Image Understanding can still misclassify elements:** Heuristic OpenCV analysis may still produce false positives on complex fantasy art or miss shaded/cool-toned roofs.
5. **Users must review `Uncertain` objects before building:** Always inspect the Semantic Overlay and adjust or uncheck flagged (`Amber?`) items prior to confirming 3D world generation.
6. **Large 3D scenes are unverified:** Benchmarks cover small-to-medium scenes (`20k–40.5k` triangles, `10–32s` on GTX 1060). Large scenes (`50+` trees / `20+` houses / `>100k` tris) and 30-minute Studio soak tests are not yet verified.
7. **Native EXE / Android APK exports are not ready:** Only Standalone Web Export (2D/2.5D/3D) is verified in this release.
8. **Optional Local AI tools require separate installation:** Python, OpenCV, Blender, TripoSR, and `u2net.onnx` are NOT bundled in the release ZIP/repo and must be installed separately when using AI pipelines.
