# Local MCP connection / คู่มือเชื่อม MCP

Start with npm ci, npm run build. Run npm start to use the editor. HTTP MCP endpoint: http://127.0.0.1:4577/mcp; issue a scoped agent token in the gateway UI. Never commit tokens. For stdio, use node dist-server/server/mcp/mcpStdioEntry.js with POP_STUDIO_ROOT_DIR and POP_STUDIO_DATA_DIR pointing to your own installation and isolated test directory. Local trusted desktop mode: POP_STUDIO_STDIO_LOCAL=1, POP_STUDIO_AGENT_ID=agent_test. It is not a remote authentication mechanism. Only connect to your own localhost service and review edits. Keep original game projects isolated.

TH: ตั้งค่า MCP ผ่านโปรแกรม AI โดยใช้ path ของเครื่องตนเอง แยกโฟลเดอร์ข้อมูลทดสอบ ให้สิทธิ์เฉพาะเครื่องมือที่ต้องใช้ ห้ามส่ง token ขึ้น GitHub หรือเปิดพอร์ตสู่อินเทอร์เน็ต Ollama/LM Studio เป็นตัวเลือก ไม่จำเป็นต้องใช้ AI เพื่อสร้างเกมด้วย Editor
