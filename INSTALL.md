# Installation & Verification — POP AI GAME STUDIO V2.2.0

## Target Requirements
- **OS:** Windows 11 (any writable drive/folder; spaces and Unicode/Thai paths supported)
- **Runtime:** Node.js 20+ (Node.js 22/24 recommended) and npm
- **Browser:** Microsoft Edge or Google Chrome (for Studio UI and optional headless verification)

## Quick Start (Windows ZIP)
1. Extract `POP_AI_GAME_STUDIO_v2.2.0_Windows.zip` into a writable folder.
2. Run `SETUP.cmd` (installs locked dependencies via `npm ci` and builds if `dist/` or `dist-server/` is missing).
3. Run `LAUNCH.cmd` (starts loopback server on `http://127.0.0.1:4577` and opens Studio window). Use `LAUNCH.cmd --no-window` for headless server startup.

## From Source
```bash
npm ci
npm run build
npm start
```
Open `http://127.0.0.1:4577`. Runtime data stays strictly inside the local `data/` folder and is excluded from source control.

## Optional Local AI / External Tools (NOT Bundled)
Configure these environment variables only if you have installed optional tools separately:
- `POP_PYTHON_EXE` — Python 3.10+ executable with `opencv-python`, `numpy`, `pillow` (for Smart 2D & local CV vision)
- `POP_TRIPOSR_DIR` — Local TripoSR folder containing `TripoSR-main/`, `config.yaml`, and `model.ckpt`
- `POP_TRIPOSR_CKPT` / `POP_TRIPOSR_CONFIG` — Optional explicit overrides for TripoSR checkpoint/config
- `POP_BLENDER_EXE` — Local Blender executable (optional GLB cleanup/decimation)
- `POP_SAM_DIR` — Optional folder containing local SAM `.pth` weights
- `POP_COMFYUI_DIR` — Optional local ComfyUI installation path
- `POP_STUDIO_CACHE_DIR` — Optional custom cache directory (defaults to `<install-dir>/data/asset-cache`)
- `HF_HOME` / `U2NET_HOME` — Optional HuggingFace / u2net cache overrides

If an optional tool is not configured, Studio reports the missing path honestly instead of silently downloading weights or falling back silently.

## MCP Integration (74 Tools)
- **Streamable HTTP:** `http://127.0.0.1:4577/mcp`
- **stdio:** `node --no-warnings=ExperimentalWarning dist-server/server/mcp/mcpStdioEntry.js`
- **CLI Wrapper:** `POP_STUDIO_CLI.bat`
- See `configs/mcp-codex-snippet.toml` and `configs/mcp-antigravity-snippet.json` (replace `<STUDIO_INSTALL_DIR>` with your install directory). Never commit real API keys or issued tokens.

## Tests & Security Checks
- Security scan: `node scripts/secret-scan.mjs --strict-portable` (with `--dir <path> --fs` for extracted ZIP)
- Scanner self-test: `node scripts/test-secret-scan.mjs`
- Unit & parity tests: `npm test`, `npm run test:v11`, `npm run test:v12`, `node --no-warnings=ExperimentalWarning scripts/verify-v21-mcp74-parity.mjs`
- Dependency audit: `npm audit --omit=dev`

## Known Limitations
- Pre-release Preview (`v2.2.0`); loopback-only, not security certified for public Internet exposure.
- Smart 2D is a Preview: automatic `bridge`/`wall` labeling is not accurate on every image, and offline inpainting may leave soft blur.
- Image-to-3D is approximate; AI weights are not bundled.
- Native Windows EXE and Android APK exports are not yet ready (Web Export only).
