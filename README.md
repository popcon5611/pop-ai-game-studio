# POP AI GAME STUDIO (v1.2.0)

Local-first no-code game creation studio for 2D, 2.5D and 3D worlds. This is a release review candidate, not a published release.

## Features
- Scene and game editor with Phaser and Three.js
- Built-in procedural art and model generators, game entities, visual logic and exports
- Image-to-world conversion and local MCP tools
- Local AI gateway with scoped agent access; optional providers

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
```
See ARCHITECTURE.md, API_DOCUMENTATION.md, and README_TH.md. Tests that invoke local AI require a suitable running local provider; no paid API is required for the core editor. See INSTALL.md for constraints.

## License and provenance
Project-owned code, scripts, templates and documentation are MIT. The 41 explicitly listed built-in images/models are CC0-1.0; see [ASSET_LICENSE.md](ASSET_LICENSE.md). Third-party dependencies retain their own licenses. This source-only candidate remains subject to final provenance and publication approval.
