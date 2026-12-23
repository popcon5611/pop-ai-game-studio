# Dependencies & Licenses — POP AI GAME STUDIO `v2.3.0` (Preview)

**Security Audit Status (`2026-12-23`):**
- `npm audit --omit=dev`: **`0 vulnerabilities`** (`0 Critical`, `0 High`, `0 Moderate`, `0 Low`)
- `node scripts/secret-scan.mjs --strict-portable` (on OSS RC & extracted ZIP): **`PASS — 0 findings`** (checks API keys, tokens, private keys, SQLite DBs, DPAPI vaults, `.env`, personal paths, `TsubuNova`, and AI model weights)
- **POP VFX STUDIO (`src/modules/vfx-studio/`):** 100% original TypeScript + procedural WebGL2 shaders/textures under **MIT License**. No TsubuNova code or assets included.
- **External AI Tools:** Python, OpenCV, Blender, TripoSR, and `u2net.onnx` are optional external installs and are **NOT bundled**.

---

## 1. Application Source Code — **MIT License**
All source code authored for **POP AI GAME STUDIO** is released under the **MIT License** (see [`LICENSE`](./LICENSE)).

## 2. Owner-Approved Starter Assets — **CC0-1.0 Universal**
Only starter assets authored specifically for POP AI GAME STUDIO are bundled under **CC0-1.0** (see [`ASSETS_LICENSE.md`](./ASSETS_LICENSE.md)):
- `public/builtin-assets/*.png` (2D starter sprites & backgrounds)
- `public/builtin-models/*.glb` (low-poly 3D starter models)
- `public/builtin-audio/*.wav` (procedural SFX & BGM WAV clips)

No proprietary/paid assets, `TsubuNova` files, API keys, credentials, DPAPI vaults, SQLite databases, or chat histories are included in the repository or Windows release archive.

## 3. npm Runtime Dependencies (Bundled/Installed via `npm`)

| Package | Version Range | License | Purpose |
| --- | --- | --- | --- |
| `react` | `^19.1.0` | MIT | Studio UI |
| `react-dom` | `^19.1.0` | MIT | Studio DOM renderer |
| `lucide-react` | `^0.511.0` | ISC | Vector UI icons |
| `phaser` | `^3.90.0` | MIT | 2D / 2.5D Game Engine & Runtime |
| `three` | `^0.187.0` | MIT | 3D Rendering Engine |
| `@dimforge/rapier3d-compat` | `^0.21.0` | Apache-2.0 | 3D Physics Engine (WASM) |
| `zod` | `^4.6.7` | MIT | Schema validation (patched `GHSA-mrhx-c7xc-m3w5`) |

## 4. npm Development & Build Dependencies

| Package | Version Range | License | Purpose |
| --- | --- | --- | --- |
| `typescript` | `^5.8.3` | Apache-2.0 | Type checking & server build |
| `vite` | `^6.3.5` | MIT | Frontend & standalone runtime bundler |
| `@vitejs/plugin-react` | `^4.4.1` | MIT | React Fast Refresh / JSX transform |
| `playwright-core` | `^1.52.0` | Apache-2.0 | Headless Edge capture & E2E verification |
| `@types/node` | `^22.15.18` | MIT | Node.js TypeScript definitions |
| `@types/react` / `@types/react-dom` | `^19.1.x` | MIT | React TypeScript definitions |
| `@types/three` | `^0.187.0` | MIT | Three.js TypeScript definitions |

## 5. Optional External Local AI / Python Tools (**NOT BUNDLED**)

None of the Python libraries or AI model weights below are packaged inside this repository or the Windows ZIP archive. Users who want optional local CV / Image-to-3D features must install them separately and comply with each upstream license:

| Component | Upstream License | Bundled? | Notes |
| --- | --- | :---: | --- |
| **OpenCV (`opencv-python`)** | Apache-2.0 | No | Used optionally by `scripts/smart2d_worker.py` & `scripts/vision_analyze.py` via `POP_PYTHON_EXE` |
| **NumPy / SciPy / Pillow / scikit-image** | BSD-3-Clause / HPND | No | Standard Python image processing libraries |
| **PyTorch / torchvision** | BSD-3-Clause | No | Optional GPU inference backend |
| **TripoSR** (code & weights) | MIT (code); check HF model card for weights | No | Optional local Image-to-3D (`model.ckpt` NOT bundled) |
| **omegaconf** | BSD-3-Clause | No | Optional Python dependency used by `scripts/triposr_worker.py` |
| **rembg** | MIT | No | Optional Python background removal used by `scripts/triposr_worker.py` (u2net weights NOT bundled) |
| **trimesh** | MIT | No | Optional Python mesh export library used by `scripts/triposr_worker.py` |
| **torchmcubes** | MIT | No | Optional CUDA marching cubes (`scikit-image` fallback provided) |
| **SAM (`segment_anything`)** | Apache-2.0 | No | Optional point-prompt segmentation (`.pth` weights NOT bundled) |
| **MobileSAM** | Apache-2.0 | No | Not installed by default; lightweight option (~40 MB) |
| **Florence-2** | MIT | No | Weights NOT bundled |
| **LaMa Inpainting** | Apache-2.0 | No | Not installed by default; OpenCV Telea+NS used offline |
| **Blender 5.2.5 LTS** | GPL-2.0-or-later | No | External CLI invoked only when installed locally for `.glb` cleanup/rigging |
| **Ollama / LM Studio** | MIT / Proprietary app | No | Optional local LLM servers accessed over `127.0.0.1` |
