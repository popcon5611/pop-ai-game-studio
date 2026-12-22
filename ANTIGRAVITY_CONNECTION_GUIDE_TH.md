# คู่มือเชื่อมต่อ Antigravity / Neon MCP (`V1.1.0`)

## 1. การตั้งค่าใน `%USERPROFILE%\.gemini\config\mcp_config.json`
สำรองไฟล์เดิมแล้วที่ `<STUDIO_INSTALL_DIR>\data\config-backups\` และเพิ่ม `pop_ai_game_studio` โดยรักษา `Roblox_Studio` และ `unity` ไว้ครบถ้วน:
```json
"pop_ai_game_studio": {
  "command": "node",
  "args": [
    "--no-warnings=ExperimentalWarning",
    "<STUDIO_INSTALL_DIR>/dist-server/server/mcp/mcpStdioEntry.js"
  ],
  "env": {
    "POP_STUDIO_STDIO_LOCAL": "1",
    "POP_STUDIO_ROOT_DIR": "<STUDIO_INSTALL_DIR>",
    "POP_STUDIO_AGENT_ID": "agent_neon"
  }
}
```
พร้อม Skill `pop-studio-master` + 17 Specialist Skills ใน `%USERPROFILE%\.agents\skills\`
- **สถานะการทดสอบ:** stdio MCP server **PASS** | Session Antigravity ใหม่หลังรีโหลด MCP config: **CONFIG READY / NOT TESTED**
