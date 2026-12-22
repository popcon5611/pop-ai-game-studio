# Release Notes — POP AI GAME STUDIO v2.0.0

**Release Date:** 2026-12-21  
**Tag (Local):** `v2.0.0` (staged locally — **NOT pushed** to GitHub)

## Highlights
- **Universal Image Import & 20-Category Auto Classifier:** Magic-byte validation (PNG/JPG/WebP ≤ 10 MB), confidence scoring, manual override, and Multi-View Grouping (`front/back/left/right/top/bottom/angle_45`).
- **One-Click Image-to-Game (24-Stage Pipeline):** New **สร้างเกมจากรูปภาพ (`create-from-images`)** screen with `AUTO`, `GUIDED`, and `ADVANCED` modes, checkpointed Job Queue, and optional Standalone Web Export.
- **Image-to-World 2.0 & Asset Builders:** Pure-Node PNG encoder & BFS transparent sprite extraction, Image-to-Building with linked Interior scenes, Image-to-Character, Image-to-Object (`vehicleController`, `weaponEquip`, `petFollow`, `resourceNode`, `buildingMeta`).
- **Real Drivable Vehicles & Pet Follow (Editor + Export Parity):** Supported in both `Phaser2DRuntime` and `Three3DRuntime` (+ Standalone bundles).
- **Visual Quality Engine Upgrade:** 2D/2.5D dynamic day/night tint overlay & crisp pixel-art toggle; 3D `ACESFilmicToneMapping`, `HemisphereLight`, animated water ripple, and ambient particles.
- **Image-to-UI:** Analyzes UI reference images and generates genuine editable UI Studio widgets (≥ 44px mobile touch targets).
- **Bounded Auto Refinement Loop:** `audit → fix → re-audit` (1–3 rounds) with checkpoint & automatic rollback on regression.
- **Automatic Gameplay Generator (15 Genres):** Real runtime-backed modules (`mod_*`) and dataTables.
- **Natural-Language Quick Edit:** Thai/English deterministic local commands with checkpoint/rollback.
- **Hardware Detection & 8 Modular Asset Adapters:** Honest probing of CPU/RAM/GPU (`NVIDIA` vs `AMD` vs `Intel`) and local AI/3D tools (`Ollama`, `LM Studio`, `Blender`, `ComfyUI`, `Hunyuan3D`, `MapAnything`, `UniRig`, `Poly Haven`).
- **74 MCP Tools (HTTP & stdio):** 100% backward-compatible with all 64 legacy tools + 10 new V1.4–V2.0 workflow tools.
- **Security:** `zod@4.6.7`, `0` npm audit vulnerabilities (`--omit=dev`), `0` secret-scan findings.
