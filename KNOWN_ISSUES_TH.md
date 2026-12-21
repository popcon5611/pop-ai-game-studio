# ปัญหาที่ทราบและข้อจำกัดตามจริง (KNOWN_ISSUES_TH.md)

1. **Native Windows `.exe` / Android `.apk` Export (`BLOCKED`):** เครื่องเป้าหมายยังไม่มี Rust (`cargo`) และ Android SDK / Gradle จึงส่งออกได้เฉพาะ Standalone Web Build และ PWA ในขณะนี้
2. **External ChatGPT Mobile App / External Codex CLI UI (`CONFIG READY / NOT TESTED`):** ช่องทาง Backend (`POP_STUDIO_CLI.bat`, Streamable HTTP `/mcp`, `mcpStdioEntry.js`, `config.toml`, `mcp_config.json`) ผ่านการทดสอบอัตโนมัติแล้ว แต่การสั่งงานจริงจากแอป ChatGPT บนมือถือของผู้ใช้ยังต้องให้ผู้ใช้ทดลองเชื่อมต่อจากแอปจริงอีกครั้ง
3. **LM Studio (`OFFLINE`):** ไม่ได้เปิด Server บนพอร์ต `1234` ระหว่างทดสอบ (ระบบรายงาน Offline อย่างถูกต้อง)
4. **Cloud Providers (OpenAI / Gemini / Anthropic) (`NOT CONFIGURED`):** ไม่ได้ใส่ API Key เพื่อหลีกเลี่ยงค่าใช้จ่ายโดยไม่ได้รับอนุญาต
5. **Cold Load Latency บน GTX 1060 6GB:** การเรียก Ollama `qwen2.5:latest` ครั้งแรกใช้เวลาโหลดเข้า VRAM จึงตั้งค่าเริ่มต้น `timeout_ms` ของ Ollama เป็น `90000 ms`
