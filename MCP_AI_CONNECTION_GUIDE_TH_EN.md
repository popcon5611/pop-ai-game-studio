# MCP & AI Connection Guide (TH / EN) — POP AI GAME STUDIO `v1.3.1`

คู่มือเชื่อมต่อ **POP AI GAME STUDIO** (64 verified MCP tools) กับ AI ภายนอกและ Local AI โดยไม่บังคับใช้ API เสียเงิน

---

## 1. Local AI (ฟรี / ออฟไลน์ 100%)

- **Ollama (แนะนำ):** ติดตั้ง [Ollama](https://ollama.com) แล้วรันโมเดล เช่น `ollama run qwen2.5:latest`
  - Endpoint เริ่มต้น: `http://127.0.0.1:11434`
  - เปิด **AI Studio → AI Provider Settings** แล้วกด **Test Connection**
- **LM Studio:** เปิด Local Server พอร์ต `1234` (`http://127.0.0.1:1234/v1`) แล้วเลือก Provider `LM Studio`

## 2. MCP Server (`stdio` — ไม่ต้องเปิด Studio ล่วงหน้า)

ใน `v1.3.1` โหมด `stdio` สามารถเปิด ephemeral loopback server เองได้เมื่อเรียก `playtest_run` หรือ `visual_capture`:

```json
{
  "mcpServers": {
    "pop-ai-game-studio": {
      "command": "node",
      "args": [
        "--no-warnings=ExperimentalWarning",
        "<STUDIO_DIR>/dist-server/server/mcp/mcpStdioEntry.js"
      ],
      "env": {
        "POP_STUDIO_ROOT_DIR": "<STUDIO_DIR>",
        "POP_STUDIO_STDIO_LOCAL": "1",
        "POP_STUDIO_AGENT_ID": "agent_codex"
      }
    }
  }
}
```

> แทนที่ `<STUDIO_DIR>` ด้วยโฟลเดอร์ที่คุณแตกไฟล์ เช่น `<STUDIO_INSTALL_DIR>`

## 3. MCP Streamable HTTP (`/mcp`)

1. เปิดโปรแกรมด้วย `LAUNCH.cmd` (ค่าเริ่มต้น `http://127.0.0.1:4577`)
2. เข้า **AI Studio → MCP Server Settings** แล้วกดสร้าง Agent Token (`pop_ag_...`)
3. ส่ง JSON-RPC POST ไปที่ `http://127.0.0.1:4577/mcp` พร้อม header `Authorization: Bearer <TOKEN>`

## 4. Windows CLI (สำหรับ ChatGPT + Desktop Commander)

```powershell
# ตรวจสอบสถานะ Studio
.\POP_STUDIO_CLI.bat status

# แสดงรายการโปรเจกต์
.\POP_STUDIO_CLI.bat projects

# เรียกเครื่องมือ MCP ผ่าน CLI
.\POP_STUDIO_CLI.bat call studio_capabilities "{}"
```

## 5. เคล็ดลับความปลอดภัย / Security Notes

- **Zero public port:** เซิร์ฟเวอร์ผูกกับ `127.0.0.1` เท่านั้น
- **API Keys:** เก็บด้วย Windows DPAPI (`data/secrets/vault.dpapi.json`) — ไม่เขียนลง Project JSON, Log, หรือ Export Build
- **Safe Tool Allowlist:** แชท AI ภายในโปรแกรมเรียกได้เฉพาะ 7 เครื่องมือสร้างเกม และต้องให้ผู้ใช้กดอนุมัติทุกครั้ง
- **Rate Limit & RBAC:** จำกัด `60 req/min/agent`, ตรวจสิทธิ์ตาม scope (`read`, `edit`, `asset_import`, `playtest`, `screenshot`, `backup`, `restore`, `build`)
- **Batch Efficiency:** ใช้ `batch_execute` (สูงสุด `40` calls พร้อม `$N.field` / `$last.field` chaining) เพื่อลดจำนวนคำสั่งและโควต้า
