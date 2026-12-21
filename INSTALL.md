# Installation and testing

Windows 11, Node.js 24, npm and an installed Microsoft Edge or Google Chrome are the current target. Use a clean checkout. npm ci installs locked dependencies; npm run build compiles server and web; npm start starts loopback-only port 4577. Check port conflicts before starting. Runtime data is excluded from source control.

Unit: npm test; npm run test:v11; npm run test:v12. Browser: npm run verify:v11; npm run verify:v12-i2w; npm run verify:rc; npm run verify:v13; npm run verify:v13-mcp64 after build. Test fixtures and artifacts are local and excluded from Git. V1.1 tests include Windows DPAPI and may probe Ollama on localhost; use optional local Ollama only, with no paid provider credentials. No guarantee of Linux/macOS support.

MCP stdio entry after build: node dist-server/server/mcp/mcpStdioEntry.js. Read MCP_TOOLS_REFERENCE_TH.md and API_DOCUMENTATION.md; issue scoped tokens through the local gateway, never commit them. Do not publish machine-specific agent configuration.

Known limitations: pre-release project, not security certified. Use only on loopback; no security certification. Native EXE and APK generation is not included.

Windows CLI wrappers POP_STUDIO_CLI.bat and START_MCP_SERVER.bat are included. Legacy START_STUDIO/STOP_STUDIO launchers and their test were excluded because they use machine-specific cache paths and a fixed-port process shutdown. Start manually with npm start; CLI start only detects an already-running studio.

V1.3.1: npm run test:v131; npm run verify:v131-dims; npm run verify:v131-eldoria. Windows source bootstrap always performs npm ci and build; Node.js 24 is required. Do not confuse this with a native signed installer.
