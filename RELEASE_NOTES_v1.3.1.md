# POP AI GAME STUDIO — Release Notes `v1.3.1` (Public Release)

**Release Date:** 2026-12-21  
**License:** MIT (Code) / CC0-1.0 (Built-in Assets & Audio)  
**Security Audit:** `npm audit` = **`0 vulnerabilities`** (`zod@4.6.7` patched `GHSA-mrhx-c7xc-m3w5`)  
**Compatibility:** Fully backward-compatible with `v1.3.0`, `v1.2.0`, `v1.1.0`, `v1.0.0-rc.1`

---

## Release Assets & SHA-256 Checksums

| File | Size | SHA-256 |
| --- | :---: | --- |
| `POP_AI_GAME_STUDIO_v1.3.1_Windows.zip` | `8.64 MB` | `0d0c7ecd6c3364a6a3de697cdd392ad373d866f27e68c2896cd119314637febd` |
| `POP_AI_GAME_STUDIO_v1.3.1_demo.webm` | `5.54 MB` | `230ab9c5628708865c3cd8643c74d1d42e0df28eab532eb788c520d5f3ed624f` |

---

## Windows Quick Start (No Git Required)

1. Download and extract **`POP_AI_GAME_STUDIO_v1.3.1_Windows.zip`**.
2. Run **`SETUP.cmd`** once (requires Node.js 20+; pure ASCII CRLF tested from a clean folder).
3. Run **`LAUNCH.cmd`** to start the Studio at `http://127.0.0.1:4577`.
4. Run **`STOP_STUDIO.bat`** to shut down cleanly.

---

## Highlights (TH / EN)

- **Security:** Upgraded `zod` to **`4.6.7`** (`GHSA-mrhx-c7xc-m3w5` fixed) — `npm audit` & `npm audit --omit=dev` both report **`0 vulnerabilities`**.
- **Fresh Install Verified:** Extracted ZIP into a brand-new folder, ran `SETUP.cmd` + `LAUNCH.cmd --no-window` → **`PASS` (`27.3s`, `healthy`, `studioVersion: 1.3.1`, `schemaVersion: 7`, `0 errors`)**.
- **Runtime & Export Parity (`2D` / `2.5D` / `3D`):** Full parity between Studio Play Mode and standalone Web Exports (`runtime2d.js` + `standaloneParityUi.ts` + `runtime3d.js`): HUD, Inventory, Shop, Quest, Save/Load, Visual Logic, Multi-scene Portals, Combat, Boss HP Bar, Drops, NPC Dialogue Modal, and bundled WAV Audio (0 404s).
- **Standalone MCP `stdio` (64/64 PASS):** `actualPort` fix lets `playtest_run` & `visual_capture` run without pre-opening Studio; `world_generate` properly builds `2.5D` tilemaps + Y-sorted `DepthOccluder` props; `batch_execute` supports **40 calls** with `$N.field` chaining.
- **Eldoria: Crown of Crystals 2.5D Case Study:** Built strictly from an empty 2.5D project via MCP `stdio` in **`14` calls (`11,529 ms` on Zod 4.6.7)**, full playthrough **PASS (`0` console/page errors)**.
- **Public Documentation:** Bilingual `README.md`, `MCP_AI_CONNECTION_GUIDE_TH_EN.md`, `AI_GAME_PROMPTS_EXAMPLES.md`, `DEPENDENCIES_LICENSES.md`, `USER_GUIDE_TH.md`, `USER_GUIDE_EN.md`, real screenshots, and demo video `.webm`.

---

## Honest Status & Limitations

- **Native Windows EXE / Android APK Export:** `BLOCKED` (requires installing Rust/Tauri or Android SDK locally).
- **LM Studio (`1234`):** `NOT TESTED` (offline on test machine).
- **Cloud AI APIs (OpenAI / Gemini / Anthropic):** `NOT CONFIGURED` (zero paid API calls enabled).
- **Optional Python Vision ML (SAM 2 / Depth Anything V2):** `NOT CONFIGURED` (offline Pure-Node CV works out of the box).
- **GitHub History Note:** Public repo is currently at `v1.2.0` with a separate Git history — this release is staged locally for review (**no `git push` or `force push` performed**).
