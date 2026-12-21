# SYSTEM ARCHITECTURE — POP AI GAME STUDIO

## 1. หลักการแยกชั้นเพื่อรองรับ Windows, Android, iOS และ iPadOS (Decoupled 5-Layer Architecture)

เพื่อให้สามารถพัฒนาแอปพลิเคชันบน **Windows, Android, iOS และ iPadOS** ได้ในอนาคตโดยไม่ต้องรื้อระบบเดิม จึงแยก **UI**, **Game Runtime** และ **Storage Layer** ออกจากกันอย่างเด็ดขาด:

1. **Presentation Layer (`src/ui/`, `src/modules/*/`)**
   - React 19 + TypeScript + Dark Premium Design System
   - ปัจจุบันรองรับ Desktop `1366×768` / `1920×1080` และวางโครงสร้าง Responsive เพื่อขยายสู่ **Mobile Layout (Phone)** และ **Tablet Layout (iPadOS / Android Tablet)** พร้อม **Touch Input** (`VirtualInputState` & Touch Pad)
2. **Studio Core & Storage Abstraction (`src/core/bridge/StudioBridge.ts`)**
   - UI และ Editor เรียกใช้ระบบจัดเก็บข้อมูลผ่าน Bridge Interface เดียวเท่านั้น
   - **บน Windows Desktop:** เชื่อมต่อ Local Node.js v24 HTTP Backend + SQLite WAL + Drive `D:\`
   - **บน Android / iOS / iPadOS (แผน V0.9+):** สลับ Implementation เป็น
     - **Offline On-Device Storage** (SQLite / IndexedDB บนอุปกรณ์ สำหรับสร้าง แก้ไข และเล่นเกมพื้นฐานได้โดยไม่ต้องเปิดคอมพิวเตอร์)
     - **Secure Companion LAN Sync** (เชื่อมต่อกับ Desktop Studio ผ่าน Token + Encrypted LAN/TLS)
3. **Decoupled Game Runtime Layer (`src/modules/game-runtime/`)**
   - `runtimeRules.ts`: กฎการเล่น (Score, HP, Collectible, Damage, Win/Lose) แบบ Pure TypeScript ไม่ผูกกับ UI หรือ Backend
   - `Phaser2DRuntime.ts`: อ่าน Deep-cloned `SceneDefinition` (`ProjectSchema` v2) รองรับทั้ง Keyboard และ `VirtualInputState` (Touch) ทำให้รันได้ทั้งใน Studio Editor, Standalone Web Export, และ Mobile WebView/App
4. **Domain & Platform Adapter Layer (`src/shared/`, `src/adapters/`)**
   - Canonical `ProjectSchema` (v2) + `migrateProjectData` (`v0 -> v1 -> v2`) ใช้ร่วมกันทุกแพลตฟอร์ม
   - Platform Adapters แยกอิสระ: `WebAdapter` (Active V0.2), `RobloxAdapter` (V0.8), `UnityAdapter` (V0.8), และ Packaging Targets (`Windows EXE`, `Android APK`, `iOS/iPadOS` ใน V0.9+)
5. **Local Service, Security & Persistence Layer (`server/`)**
   - `projectService.ts`, `assetService.ts` (Magic-byte PNG/JPG/WEBP validation), `exportService.ts` (Standalone Web Build), `backupService.ts` (SHA-256 + Staged Restore), `pathGuard.ts` (Path Traversal + CSRF Guard)
