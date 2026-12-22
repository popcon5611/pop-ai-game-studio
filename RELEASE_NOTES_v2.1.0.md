# Release Notes — POP AI GAME STUDIO v2.1.0

**Release Date:** 2026-12-21  
**Base Version:** `V2.0.0` (`ff327ef`)  
**Local Tag:** `v2.1.0` (staged locally — **NOT pushed** to GitHub)

## What's Fixed & Upgraded in V2.1.0 (from ELYNDOR Real Acceptance Audit)
- **`BUG-001` (Fixed):** Single source of truth version (`server/services/appVersion.ts`) — `studio_version`, `studio_status`, `/api/v1/system/health`, and MCP `initialize` all report **`2.1.0`**.
- **`BUG-002` (Fixed):** Wired ALL 4 missing services (`UniversalImageService`, `OneClickPipelineService`, `AutoRefinementService`, `NaturalEditService`) into `server/mcp/mcpStdioEntry.ts`. Full **74/74 MCP HTTP & stdio parity** verified live.
- **`BUG-003` (Fixed):** Replaced filename-primary classification with **real content-based local CV vision analyzer** (`scripts/vision_analyze.py`, zero filename heuristics, zero hardcoded hashes). Achieved **`11/11 (100%)`** on randomized ELYNDOR images and **`30/30 (100%)`** on unseen procedural images, plus visual Asset vs Gameplay Reference separation and Multi-View Grouping.
- **`BUG-004` (Fixed):** Eliminated plain gray-cube building placeholders and upgraded `visualQualityAudit.ts` to **10 explicit categories** (`NOT_EVALUATED` when unmeasured) with **Hard Failure Gates** (`PLACEHOLDER_PRIMITIVE_BUILDING`, `UNRIGGED_OR_STATIC_3D_CHARACTER`, `MISSING_TEXTURE`, `ALL_BUILTIN_WHEN_REF_IMAGES_GIVEN`) capping score `≤ 45` and `passed: false`.
- **`BUG-005` (Fixed):** Rebuilt `hero_adventurer_3d.glb` via Blender 5.2.5 LTS with a **real 17-bone Armature Skeleton**, **skinning (`skins: 1`)**, and **7 real animation clips** (`Idle`, `Walk`, `Run`, `Jump`, `Attack`, `Hit`, `Death`). Wired live `THREE.AnimationMixer` blending into `Three3DRuntime.ts` (Studio Play Mode + Standalone 3D Web Export). Added `scripts/blender_building_worker.py` (`37 meshes`) and verified **`scripts/triposr_worker.py` live on `NVIDIA GeForce GTX 1060 6GB CUDA`** (`73,276 faces` in `14.2s`, offline cache, zero downloads!).
- **`BUG-006` (Fixed):** Added `albedoTextureUrl` support on `Terrain3DSchema`, `terrain3dMesh.ts`, `smartWorldAssembler.ts`, and `exportService.ts` so the actual reference map roads, rivers, and terrain project onto the 3D terrain mesh.
- **`BUG-008` & `BUG-009` (Fixed):** Prevented duplicate player spawn in `worldGenerator.ts`, synced live `score`/`hp`/`maxHp` props into `RuntimeModuleHud.tsx`, wrapped RPG HUD tabs cleanly at `1280×720`, and added `data-testid="oneclick-btn-generate"`.
- **Bonus Caught During Visual QA:** Fixed TDZ `atkPressed` runtime error in `Three3DRuntime.ts` and corrected leftover `6×` building scale / `1.8×` hero stretch in `smartWorldAssembler.ts`.
