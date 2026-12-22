# คู่มือเชื่อมต่อ ChatGPT + Desktop Commander (`V1.1.0`)

## 1. หลักการทำงาน
เพื่อให้คุณสั่งงานผ่าน **ChatGPT บนมือถือ** แล้วให้ AI เข้ามาสร้าง/แก้/ทดสอบ/ถ่ายภาพเกมบนคอมพิวเตอร์ได้จริง สามารถใช้ **Desktop Commander** (หรือเครื่องมือรันคำสั่งบน Windows ที่คุณอนุญาต) เรียก `<STUDIO_INSTALL_DIR>\POP_STUDIO_CLI.bat` ซึ่งคุยกับ Local API (`http://127.0.0.1:4577`) และส่งออกผลลัพธ์เป็น JSON

## 2. ขั้นตอนเตรียมเครื่องคอมพิวเตอร์ (ทำครั้งเดียว)
1. เปิด Studio แบบ Background หรือผ่าน `LAUNCH.cmd`:
   ```powershell
   <STUDIO_INSTALL_DIR>\POP_STUDIO_CLI.bat start
   ```
2. สร้าง Bearer Token เฉพาะสำหรับ ChatGPT (เก็บใน Windows DPAPI Vault อัตโนมัติ ไม่บันทึกเป็นข้อความธรรมดา):
   ```powershell
   <STUDIO_INSTALL_DIR>\POP_STUDIO_CLI.bat init-token --agent agent_chatgpt
   ```
3. ตรวจสอบสถานะ:
   ```powershell
   <STUDIO_INSTALL_DIR>\POP_STUDIO_CLI.bat status
   ```

## 3. ตัวอย่างคำสั่งที่ ChatGPT เรียกใช้งานได้ทันที
ดูไฟล์ตัวอย่างเต็มที่ `<STUDIO_INSTALL_DIR>\configs\chatgpt-desktop-commander-examples.ps1`:
- สร้างโปรเจกต์ใหม่: `POP_STUDIO_CLI.bat create --name "หมู่บ้านแฟนตาซี" --dimension 2D`
- สร้างโลก: `POP_STUDIO_CLI.bat call world_generate --json '{"projectId":"proj_xxx","biome":"village","size":"small","seed":42}'`
- ทดลองเล่นจริง: `POP_STUDIO_CLI.bat playtest --project proj_xxx`
- ถ่ายภาพจริงส่งให้ ChatGPT ดู: `POP_STUDIO_CLI.bat screenshot --project proj_xxx --view game`
- ส่งออกเกม Web: `POP_STUDIO_CLI.bat export --project proj_xxx`

## 4. สถานะการทดสอบจริง
- Windows CLI (`POP_STUDIO_CLI.bat`) และ Streamable HTTP API บน `127.0.0.1`: **PASS** (ทดสอบจริงใน `verify:v11`)
- การสั่งงานผ่านแอป ChatGPT มือถือจริง: **CONFIG READY / NOT TESTED** (ต้องทดสอบจากแอป ChatGPT ภายนอกของผู้ใช้โดยตรง)
