# Installation and testing

Windows 11, Node.js 24, npm and an installed Microsoft Edge or Google Chrome are the current target. Use a clean checkout. npm ci installs locked dependencies; npm run build compiles server and web; npm start starts loopback-only port 4577. Check port conflicts before starting. Runtime data is excluded from source control.

Unit: npm test; npm run test:v11; npm run test:v12. Browser: npm run verify:v11; npm run verify:v12-i2w; npm run verify:rc after build. Test fixtures and artifacts are local and excluded from Git. V1.1 tests include Windows DPAPI and may probe Ollama on localhost; use optional local Ollama only, with no paid provider credentials. No guarantee of Linux/macOS support.

MCP stdio entry after build: node dist-server/server/mcp/mcpStdioEntry.js. Read MCP_TOOLS_REFERENCE_TH.md and API_DOCUMENTATION.md; issue scoped tokens through the local gateway, never commit them. Do not publish machine-specific agent configuration.

Known limitations: pre-release project, not security certified. The release audit and license approval must be completed before public distribution.

Windows CLI wrappers POP_STUDIO_CLI.bat and START_MCP_SERVER.bat are included. Legacy START_STUDIO/STOP_STUDIO launchers and their test were excluded because they use machine-specific cache paths and a fixed-port process shutdown. Start manually with npm start; CLI start only detects an already-running studio.
