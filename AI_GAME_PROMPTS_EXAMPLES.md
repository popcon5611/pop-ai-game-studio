# AI Game Creation Prompt Examples (TH / EN)

ตัวอย่างคำสั่งภาษาไทยและอังกฤษสำหรับสั่งงานผ่าน **AI Assistant** ภายในโปรแกรม หรือผ่าน **MCP Client** (Codex / Antigravity / Claude / ChatGPT Desktop Commander)

---

## 1. สร้างเกม RPG 2.5D สไตล์ Eldoria (2 ฉาก + บอส + ร้านค้า + เสียง)

**ภาษาไทย:**
> สร้างเกม 2.5D จากโปรเจกต์ว่างชื่อ "Eldoria: Crown of Crystals" ใช้ `batch_execute` สร้างหมู่บ้าน (`world_generate` biome `village`, dimension `2.5D`, BGM `/builtin-audio/bgm_village_loop.wav`) ใส่ NPC ผู้เฒ่าพร้อมบทสนทนาและปุ่มเปิดร้านค้า, ดาบคริสตัลในร้านค้า, ภารกิจปราบก็อบลิน 1 ตัว, ก็อบลินที่ตายแล้วดรอปทอง/ดาบ, ประตูวาร์ปไปฉาก `Boss_Sanctuary` (BGM `bgm_dungeon_loop.wav`) ที่มีราชาโกเลมคริสตัล (`winOnDefeat: true`) จากนั้นรัน `playtest_run`, `visual_capture` และ `build_export_web`

**English:**
> Create a 2.5D RPG from an empty project using `batch_execute`: generate a `village` tilemap (never `terrain3d`), attach `bgm_village_loop.wav`, add an Elder NPC with dialogue + quest + openShop, a goblin enemy with loot drop, and a portal to a `Boss_Sanctuary` scene (`bgm_dungeon_loop.wav`) with a Crystal Golem boss (`winOnDefeat: true`). Verify with `playtest_run`, `visual_capture`, and `build_export_web`.

## 2. เกม 2D Platformer
> สร้างเกม 2D Platformer จากเทมเพลต `tpl_v13_sky_runner_2d` เพิ่มคริสตัลเก็บคะแนน 3 จุด, เพิ่มกฎ Visual Logic เมื่อเก็บเหรียญให้เล่นเสียง `sfx_coin.wav` และส่งออกเป็น Web Standalone

## 3. เกม 3D Adventure
> สร้างเกม 3D จากเทมเพลต `tpl_v13_crystal_citadel_3d` ปรับบรรยากาศเป็น `sunset` เพิ่มมอนสเตอร์และ NPC เฝ้าป้อม ตรวจพื้นที่เดินได้ด้วย `world_check_walkable` แล้วส่งออก Web Build

## 4. Image-to-World (สร้างฉากจากภาพเดียว)
> นำเข้าภาพแผนที่ด้วย `image_world_import` แล้ววิเคราะห์ด้วย `image_world_analyze` จากนั้นสร้างเป็นฉาก `2.5D` หรือ `3D` ด้วย `image_world_generate` ขยายขอบแผนที่ด้วย `image_world_edit` และทดลองเล่นด้วย `image_world_playtest`
