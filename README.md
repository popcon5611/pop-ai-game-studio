# POP AI GAME STUDIO (v1.3.1)

Local-first no-code game creation studio for 2D, 2.5D and 3D worlds. Create and export playable web games locally.

## Features
- Scene and game editor with Phaser and Three.js
- Built-in procedural art and model generators, game entities, visual logic and exports
- Image-to-world conversion and local MCP tools
- Local AI gateway with scoped agent access; optional providers

- Three new playable sample games: Sky Ruins Runner 2D, Lantern Town Quest 2.5D, Crystal Citadel 3D
- Eight synthesized audio effects and loops, AI chat streaming and an approval UI for seven allowlisted tools

## Quick start (Windows)
Install Node.js 24 and npm. Edge or Chrome is needed for browser tests. From the repository root:
```sh
npm ci
npm run build
npm start
```
Open http://127.0.0.1:4577. Stop the server with Ctrl+C. Fresh local data is created at runtime. Do not expose the local service to the Internet.

## Verification
```sh
npm test
npm run test:v11
npm run test:v12
npm run verify:v11
npm run verify:v12-i2w
npm run verify:v13-mcp64
npm run verify:v13
```
See ARCHITECTURE.md, API_DOCUMENTATION.md, and README_TH.md. Tests that invoke local AI require a suitable running local provider; no paid API is required for the core editor. See INSTALL.md for constraints.

## License and provenance
Project-owned code, scripts, templates and documentation are MIT. The 49 explicitly listed built-in images/models/audio files are CC0-1.0; see [ASSET_LICENSE.md](ASSET_LICENSE.md). Third-party dependencies retain their own licenses.

## New in 1.3.1
- Standalone 2D/2.5D/3D runtime parity improvements: combat, NPC dialogue, shop, inventory, quests, save/load, audio and portals.
- MCP batch up to 40 calls; improved ephemeral-port visual inspection.
- Web export only. See [MCP guide](MCP_AI_CONNECTION_GUIDE_TH_EN.md) and [prompt examples](AI_GAME_PROMPTS_EXAMPLES.md).
