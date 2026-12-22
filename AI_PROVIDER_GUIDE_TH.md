# คู่มือ AI Provider & Budget Controls (`V1.1.0`)

## 1. Provider ที่รองรับ
1. `Ollama (Local AI)` — ค่าเริ่มต้น `http://127.0.0.1:11434` (ฟรี ออฟไลน์)
2. `LM Studio (Local AI)` — `http://127.0.0.1:1234/v1` (ฟรี ออฟไลน์)
3. `OpenAI API` — `https://api.openai.com/v1` (ต้องใส่ API Key และเปิด Allow Cloud API)
4. `Google Gemini API` — `https://generativelanguage.googleapis.com/v1beta`
5. `Anthropic Claude API` — `https://api.anthropic.com/v1`
6. `OpenAI-Compatible API` & `Custom Provider`

## 2. ความปลอดภัยและการควบคุมค่าใช้จ่าย
- **ค่าเริ่มต้น:** `freeLocalOnly: true`, `allowCloudApi: false` — โปรแกรมจะบล็อกการเรียก Cloud API เสียเงินโดยอัตโนมัติ (HTTP 403)
- **การเก็บ API Key:** เข้ารหัสด้วย Windows DPAPI (`CurrentUser`) ใน `data/secrets/vault.dpapi.json` ไม่เก็บใน Source Code, `project.json`, Log หรือไฟล์ Export
- **จำกัดงบ:** ตั้ง `maxDailyRequests`, `maxDailyTokens`, `maxBudgetUsd` ได้ในแท็บตั้งค่า AI Provider

## 3. สถานะการทดสอบจริง
- Ollama (`qwen2.5:latest`): **PASS**
- LM Studio: **OFFLINE / ERROR HANDLING VERIFIED**
- OpenAI / Gemini / Anthropic: **NOT CONFIGURED** (ไม่มี API Key / ไม่มีการเรียกเสียเงิน; ทดสอบ Budget Guard และ Missing Key Handling แล้ว)
