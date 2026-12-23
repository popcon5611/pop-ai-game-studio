# POP AI GAME STUDIO V2.3.0 Preview — World Reconstruction & VFX

**โปรแกรมสร้างเกม 2D / 2.5D / 3D แบบไม่เขียนโค้ด (Local-first, No-Code, AI-Ready, MCP-Enabled)**  
*Local-first no-code 2D / 2.5D / 3D game creation studio with POP VFX STUDIO (10 original presets), World3D Reconstruction Preview, Smart 2D Image-to-Game, optional Local AI & 78 MCP tools.*

> **MIT License** (source code) · **CC0-1.0** (owner-approved starter assets) · **Windows 11 Ready** · **0 Paid APIs required**

---

## Key Capabilities (V1.3.1 → V2.3.0 Preview)

> **V2.3.0 Preview Notes & Known Limitations:** See [`RELEASE_NOTES_v2.3.0.md`](./RELEASE_NOTES_v2.3.0.md). Core Studio & POP VFX STUDIO are ready; **World3D Reconstruction** and **Character3D** are labeled **Preview / Experimental**.

### 🇹🇭 ภาษาไทย / 🇬🇧 English
- **POP VFX STUDIO (Integrated — 10 Original Presets):** Live WebGL2 Preview, Multi-Layer Editor, Save/Import Effect JSON, Export Transparent PNG & 16-frame Flipbook, GPU Flipbook Atlas UV playback (`60.0 FPS` on GTX 1060 in 3D), Visual Logic `play_vfx`, and 4 VFX MCP tools (`78` MCP tools total).
- **World3D Reconstruction Preview:** Clean procedural ground albedo (no raw image pasted), stylized Blender houses/trees/bridges/stone walls, multi-cue `top_down`/`oblique` detection, **Confidence % + Uncertain (`Amber?`)** warnings, and inline Type reclassification before building.
- **Smart 2D Image-to-Game (Preview)** — *World Studio → แท็บ `Smart 2D (ภาพ→เกม)`*
  - ตรวจจับมุมภาพอัตโนมัติ: `Side View`, `Top-down`, `Isometric` (เปลี่ยนเองได้)
  - วิเคราะห์พื้นที่เดินได้ (`road` / `ground` / แยกแม่น้ำรอบช่องสะพาน) และสิ่งกีดขวาง (`water` / `cliff` / `house` / `tree`) ด้วย **Polygon ตามรูปทรงจริง**
  - **Preview Overlay ก่อนยืนยัน:** สีเขียว (เดินได้), สีแดง (Collider ฐานวัตถุ), สีน้ำเงิน (Occlusion), เส้นฟ้า (Y-Sort Anchor) พร้อมลากแก้ไขจุด Polygon ได้
  - **Smart Object Selection:** คลิกวัตถุในภาพเพื่อตัดเป็น Sprite PNG โปร่งใสตามรูปร่างจริง, แยก Layer อิสระ, ย้าย/หมุน/ย่อ/ขยาย/ทำสำเนา/ลบ, เติมพื้นหลังด้วย Local Inpainting และรองรับ Undo/Redo
  - **Feet-only Collision & Y-Sorting (Phaser 3.90):** เดินหน้า/หลังต้นไม้และสิ่งก่อสร้างได้จริง พร้อม Collider ฐานวัตถุที่ย้ายตาม Sprite
- **One-Click Image-to-Game & Image-to-World / Building / Character** — นำเข้าภาพเดียวหรือหลายภาพพร้อมกัน สร้างฉาก 2D/2.5D/3D และเชื่อม **TripoSR CUDA + Blender 5.2.5 LTS** (ถ้าติดตั้งภายนอก) เพื่อสร้าง `.glb` พร้อมลด Polygon และเก็บ Vertex Color (`GENERATED_FROM_IMAGE`) โดย**ไม่ Silent Fallback** เป็น Built-in
- **Terrain3D Real Albedo Texture** — คงและฉายภาพแผนที่ต้นฉบับลงบนพื้นผิว `Terrain3D` ทั้งใน Studio และ Web Export
- **MCP Server (HTTP `/mcp` & `stdio`)** — รองรับ **74 เครื่องมือ** สำหรับ AI ภายนอก (Codex, Antigravity, ChatGPT Desktop)
- **Standalone Web Export (2D / 2.5D / 3D)** — ส่งออกเกมเว็บที่เล่นได้แบบไม่พึ่ง Studio Backend

---

## Quick Start (Windows)

```bat
1. Extract POP_AI_GAME_STUDIO_v2.2.0_Windows.zip
2. Run SETUP.cmd        (installs npm dependencies once; requires Node.js 20+)
3. Run LAUNCH.cmd       (opens http://127.0.0.1:4577)
```

> Optional local Python CV / Image-to-3D features look for `POP_PYTHON_EXE` (no AI weights or paid APIs are bundled).

## Documentation
- [USER_GUIDE_TH.md](./USER_GUIDE_TH.md) · [USER_GUIDE_EN.md](./USER_GUIDE_EN.md)
- [RELEASE_NOTES_v2.2.0.md](./RELEASE_NOTES_v2.2.0.md) · [V2.2.0_VERIFICATION_REPORT_TH.md](./V2.2.0_VERIFICATION_REPORT_TH.md)
- [CHANGELOG.md](./CHANGELOG.md) · [CHANGELOG_TH.md](./CHANGELOG_TH.md)
- [DEPENDENCIES_LICENSES.md](./DEPENDENCIES_LICENSES.md) · [ASSETS_LICENSE.md](./ASSETS_LICENSE.md)
- [MCP_AI_CONNECTION_GUIDE_TH_EN.md](./MCP_AI_CONNECTION_GUIDE_TH_EN.md)

## Real Screenshots (V2.2.0 Preview)
| Smart 2D Polygon Overlay | Contour Extraction & Inpainting |
| :---: | :---: |
| ![Overlay](docs/screenshots/v2.2.0/01_smart2d_polygon_overlay.png) | ![Inpaint](docs/screenshots/v2.2.0/02_smart2d_inpaint_and_sprite.png) |

| Y-Sort Occlusion Behind Tree | Crossing Bridge in `2D Isometric` |
| :---: | :---: |
| ![Occlusion](docs/screenshots/v2.2.0/03_smart2d_play_tree_occlusion.png) | ![Bridge](docs/screenshots/v2.2.0/04_smart2d_play_bridge_isometric.png) |

## Honest Limitations (Smart 2D Preview)
- **Smart 2D ยังเป็น Preview:** การตรวจจับกำแพงหิน (`wall`) และป้ายกำกับ `bridge` แยกหมวดยังไม่แม่นยำทุกภาพ (ผู้ใช้สามารถลากแก้กรอบ Polygon ก่อนยืนยันได้)
- **Local Inpainting:** ใช้วิธี OpenCV Telea + Navier-Stokes + subtle monochrome grain อาจยังเห็นร่องรอยเบลอบริเวณเงาเดิม
- **Image-to-3D:** โมเดลที่สร้างจากภาพเดี่ยวยังไม่รับประกันความเหมือนต้นฉบับ และสี Vertex Color อาจหม่นกว่าภาพ 2D ต้นฉบับ
- **Optional Local AI Weights:** SAM, MobileSAM, Florence-2, LaMa และ TripoSR **ไม่ได้บรรจุมาใน ZIP** — ผู้ใช้ต้องติดตั้งแยกเองตามสิทธิ์ของแต่ละโปรเจกต์
- **Hardware FPS:** การทดสอบอัตโนมัติใน Headless Edge ใช้ SwiftShader CPU WebGL จึงยังไม่รับประกัน Hardware FPS บน GTX 1060 จริงหากไม่ได้วัดบนหน้าต่างจริง
- **Export Targets:** รองรับ **Web Export** เท่านั้น; Windows EXE และ Android APK ยังไม่พร้อม
