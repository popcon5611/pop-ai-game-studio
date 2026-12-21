# TECHNOLOGY STACK — POP AI GAME STUDIO (TH)

## เทคโนโลยีที่ใช้งานจริงใน V0.2 (`v0.2.0`)
| เทคโนโลยี | บทบาท | หมายเหตุ |
|---|---|---|
| **Phaser `3.90.0` (MIT)** | 2D Game Engine & Arcade Physics | ใช้ทั้งใน Editor Playtest และ Standalone Web Export (Offline 100%) |
| **React 19 + TypeScript + Vite 6** | UI, Visual 2D Scene Editor, Asset Library | แยกขาดจาก Runtime และ Storage Layer |
| **Zod** | Project Schema v2 Validation & Migration | ตรวจข้อมูลเหมือนกันทั้ง Frontend และ Backend |
| **Node.js v24 (`node:http` + `node:sqlite`)** | Local Backend, SQLite WAL, Asset & Export Services | Bind `127.0.0.1:4577`, Zero C++ native addon |
| **Playwright Core + Edge** | Real-Browser E2E & Soak Testing | รันทดสอบจริงและจับภาพหน้าจอ 12 ภาพ |

## ยังไม่ติดตั้งใน V0.2 (รอเฟสถัดไป)
- **Three.js (V0.3)**, **Rapier (V0.4)**, **Tauri v2 / Mobile Wrappers (V0.9)**
