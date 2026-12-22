# คู่มือเชื่อมต่อ Codex MCP (`V1.1.0`)

## 1. การตั้งค่าที่มีอยู่แล้วในเครื่อง
สคริปต์ `scripts/register-mcp-clients.mjs` ได้สำรองไฟล์ `%USERPROFILE%\.codex\config.toml` ไว้ที่ `<STUDIO_INSTALL_DIR>\data\config-backups\` และเพิ่ม `[mcp_servers.pop_ai_game_studio]` โดยไม่ลบ MCP Server เดิมทั้ง 5 ตัวของคุณ

## 2. Config ที่ใช้ (`configs/mcp-codex-snippet.toml`)
```toml
[mcp_servers.pop_ai_game_studio]
command = "node"
args = ["--no-warnings=ExperimentalWarning", "<STUDIO_INSTALL_DIR>/dist-server/server/mcp/mcpStdioEntry.js"]

[mcp_servers.pop_ai_game_studio.env]
POP_STUDIO_STDIO_LOCAL = "1"
POP_STUDIO_ROOT_DIR = "<STUDIO_INSTALL_DIR>"
POP_STUDIO_AGENT_ID = "agent_codex"
```

## 3. จุดเด่น
- ทำงานได้แม้ยังไม่เปิดหน้าต่าง Editor UI (ใช้ SQLite WAL + Playwright Ephemeral Loopback เมื่อต้องการถ่ายภาพ/Playtest)
- รองรับ Skill อัตโนมัติทั้ง 18 ตัวใน `%USERPROFILE%\.agents\skills\`
- **สถานะการทดสอบ:** MCP stdio protocol (`mcpStdioEntry.js`) **PASS** ใน `verify:v11` | Codex CLI ภายนอก (`codex` binary ยังไม่ติดตั้งใน PATH เครื่องนี้): **CONFIG READY / NOT TESTED**
