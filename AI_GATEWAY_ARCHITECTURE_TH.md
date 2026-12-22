# สถาปัตยกรรม AI Gateway & Multi-Agent (POP AI GAME STUDIO V1.1)

## 1. ภาพรวม 2 ระบบอิสระที่ใช้แกนกลางเดียวกัน
- **ระบบ A — AI Provider Integration (`server/services/aiProviderService.ts`)**: เชื่อมต่อ Ollama, LM Studio, OpenAI, Google Gemini, Anthropic Claude, OpenAI-compatible และ Custom Provider ภายในแอป พร้อมระบบประหยัดค่าใช้จ่าย (`AiBudgetPolicy` ค่าเริ่มต้น `freeLocalOnly: true`) และเก็บ API Key ด้วย Windows DPAPI (`server/services/secretStoreService.ts`)
- **ระบบ B — AI Agent Gateway (`server/mcp/`, `server/routes/gatewayRoutes.ts`, `scripts/pop-studio-cli.mjs`)**: เปิดช่องทางให้ AI ภายนอก (ChatGPT + Desktop Commander, Codex, Antigravity/Neon) ควบคุม Studio ผ่าน **MCP (stdio + Streamable HTTP `/mcp`)**, **Local REST API (`/api/v1/gateway/*`)**, และ **Windows CLI (`POP_STUDIO_CLI.bat`)**

## 2. แกนกลางร่วม (Shared Core)
ทั้ง 2 ระบบใช้ Service ชุดเดียวกันทั้งหมด ไม่มีการเขียนระบบแก้เกมซ้ำ:
- `StudioToolRegistry` (`server/services/studioToolRegistry.ts`) — 58 เครื่องมือที่ผ่าน Zod Schema Validation
- `ProjectService` + `BackupService` — บันทึกแบบ Atomic JSON + SQLite WAL + Revision OCC (`revision` column)
- `ConcurrencyLockService` — Project/Scene/Entity Lock + Task Queue + Handoff
- `GatewayAuthService` — Bearer Token (`pop_ag_*`, SHA-256 hash), Permission Scope (`read|edit|asset_import|playtest|screenshot|backup|restore|build|admin`), Project Allowlist, Rate Limit (60 req/min), Audit Log (Redacted)
- `VisualInspectionService` — ถ่ายภาพหน้าจอจริงและ Playtest ด้วย Playwright Headless Edge

## 3. ขอบเขตความปลอดภัยเครือข่าย
- ฟังเฉพาะ `127.0.0.1` (Loopback) เท่านั้น ไม่เปิด Port สาธารณะ และไม่สร้าง Internet Tunnel อัตโนมัติ
- ตรวจสอบ `Origin` Header ป้องกัน DNS Rebinding / CSRF
- ห้ามรัน JS / Shell / PowerShell จากคำตอบของ AI โดยอัตโนมัติ
