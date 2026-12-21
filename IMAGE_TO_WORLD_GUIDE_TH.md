# คู่มือระบบ Image to Playable World (`V1.2.0`)

## 1. Easy Mode (5 ขั้นตอนสำหรับผู้ใช้ทั่วไป)
เปิด **World Studio** &rarr; แท็บ **ภาพเป็นโลก (Image to World)**:
1. ลากภาพธรรมดา (PNG/JPG/WEBP) เข้าโปรแกรม — รองรับภาพวาด ภาพถ่าย Pixel Art Anime แผนที่ มุมสูง Isometric และภาพจาก AI
2. เลือกโหมด **2D**, **2.5D** หรือ **3D** (ในโหมด 3D สามารถเพิ่มภาพมุมอื่นได้สูงสุด 3 ภาพ)
3. กด **สร้างแผนที่อัตโนมัติ** (`btn-i2w-generate`)
4. ตรวจ **ภาพ Preview** พื้นที่เดินได้ (เขียว), Collision (แดง/น้ำเงิน), วัตถุโต้ตอบ (เหลือง), จุดเกิด/เป้าหมาย และเส้นทาง BFS Pathfinding (ฟ้า)
5. กด **เปิดเล่นทันที (Play)** (`btn-i2w-play`) เพื่อทดลองเดินด้วยคีย์บอร์ดหรือปุ่ม Touch บนมือถือ

## 2. ความแตกต่างของแต่ละโหมด
- **2D Mode:** รักษาภาพต้นฉบับไว้เป็นพื้นหลังหลัก แยกพื้นที่เดินไม่ได้เป็น Invisible Solid Collider อัตโนมัติ พร้อมจุดเก็บไอเท็มและจุดชนะ
- **2.5D Mode:** สร้าง Depth Layer, `isometric` coordinates, Dynamic Y-Sorting และ Collider เฉพาะฐานล่าง 35% ให้ตัวละครเดินผ่านด้านหน้าและด้านหลังต้นไม้/อาคารได้จริง
- **3D Mode:** สร้าง `Terrain3D` heightmap จริง + วางโมเดล 3D `.glb` พร้อม Rapier 3D Collider + ตัวละคร 3D + แสง/หมอก/ผิวน้ำตามสีของภาพ (ไม่ใช้ระนาบภาพแบนหลอกว่าเป็น 3D)

## 3. Advanced Mode & MCP
- **แปรงแก้ไขบน Preview:** วาดทางเดิน, วาด Collision, ยก/ลดความสูง
- **โหมดไม่ใช้ AI:** กำหนดกฎสี (`hexColor` + `targetClass` + `tolerance`)
- **ขยายขอบแผนที่ (`expandSceneFromEdges`):** ขยายจากขอบ North/South/East/West พร้อมติด Tag `ExtrapolatedRegion` (`properties.extrapolated = true`)
- **เชื่อมหลายแผนที่ (`linkTwoScenesWithPortals`):** สร้างประตู `sceneTransition` เชื่อมระหว่างฉาก
- **MCP Tools (6 ตัว):** `image_world_import`, `image_world_analyze`, `image_world_generate`, `image_world_edit`, `image_world_preview`, `image_world_playtest` + Specialist Skill `pop-studio-image-to-world`
