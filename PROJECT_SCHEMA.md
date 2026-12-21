# PROJECT SCHEMA SPECIFICATION (v2)

- **ไฟล์ต้นฉบับ:** `src/shared/schema/projectSchema.ts`
- **ตัวอัปเกรดเวอร์ชัน:** `src/shared/schema/migrations.ts` (`CURRENT_SCHEMA_VERSION = 2`)

## สิ่งที่เพิ่มใน Schema v2
1. **12 Entity Kinds (2D):** `sprite`, `player`, `npc`, `enemy`, `tile`, `platform`, `item`, `coin`, `background`, `spawn_point`, `trigger_zone`, `text` (รองรับ kind เดิมจาก v1 ด้วย)
2. **11 Typed Components (`EntityComponentsSchema`):**
   - `spriteRenderer`, `collider`, `physicsBody`, `playerController`, `cameraFollow`, `collectible`, `health`, `damage`, `score`, `winCondition`, `textRenderer` (พร้อม Transform `position/rotation/scale/width/height` บน `SceneEntity`)
3. **Scene Editor & Grouping Metadata:** `worldWidth`, `worldHeight`, `backgroundColor`, `gridSize`, `snapToGrid`, `showGrid`, `groups[]` (`id`, `name`, `visible`, `locked`, `collapsed`), `zIndex`, `groupId`
4. **Asset Metadata:** `mimeType`, `isSpriteSheet`, `frameWidth`, `frameHeight`, `frameCount`, `source`, `license`, `tags[]`
5. **Chained Migration:** `migrateProjectData()` อัปเกรดอัตโนมัติ `v0 -> v1 -> v2` โดยคง Stable IDs (`proj_`, `scn_`, `ent_`, `ast_`, `grp_`, `bkp_`) ครบถ้วน
