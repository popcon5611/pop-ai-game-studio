# คู่มือเครื่องมือ MCP & Local API (58 เครื่องมือ — V1.1.0)

| หมวดหมู่ | เครื่องมือ | สิทธิ์ (Scope) | หน้าที่หลัก |
|---|---|---|---|
| **Studio** | `studio_status`, `studio_version`, `studio_capabilities`, `studio_active_project` | `read` | ตรวจสุขภาพ Studio, เวอร์ชัน, Engine, Lock และโปรเจกต์ล่าสุด |
| **Project & Token Saver** | `project_list`, `project_create`, `project_open`, `project_summary`, `project_read_section`, `project_duplicate`, `project_backup`, `project_restore` | `read` / `edit` / `backup` / `restore` | สร้าง/เปิด/สรุปข้อมูลแบบประหยัด Token, แบ่งหน้า, สำรองและกู้คืน |
| **Scene Editor** | `scene_list`, `scene_create`, `scene_open`, `scene_hierarchy`, `entity_get`, `entity_add`, `entity_transform`, `entity_duplicate`, `entity_update_component`, `entity_set_parent_or_group`, `entity_update_material_lighting`, `entity_delete` | `read` / `edit` | จัดการฉาก 2D/3D, วัตถุ, Transform, Parent/Group (กัน Cycle), Material/Light |
| **World Studio** | `world_generate`, `world_set_environment`, `world_check_walkable` | `edit` / `read` | สร้างแผนที่ 2D Tilemap / 3D Heightmap ตาม Seed & Biome, สภาพอากาศ, ตรวจทางเดิน |
| **Asset Management** | `asset_search`, `asset_get`, `asset_import`, `asset_audit`, `asset_place_in_scene` | `read` / `asset_import` / `edit` | ค้นหา/นำเข้า/ตรวจลิขสิทธิ์และ Polygon/วาง Asset ลงฉาก |
| **Game Modules** | `module_list`, `module_install`, `module_uninstall`, `module_configure`, `module_manage_content` | `read` / `edit` | จัดการ 12 ระบบเกมสำเร็จรูป + ตัวละคร/NPC/มอนสเตอร์/ไอเท็ม/ร้านค้า/ภารกิจ/สัตว์เลี้ยง |
| **Visual Logic** | `logic_catalog`, `logic_rule_create`, `logic_rule_update`, `logic_validate`, `logic_simulate` | `read` / `edit` / `playtest` | สร้าง/แก้/ตรวจ/จำลอง Event-Condition-Action ที่ปลอดภัย |
| **UI Studio** | `ui_screen_create`, `ui_widget_add`, `ui_widget_update`, `ui_mobile_audit` | `edit` / `read` | สร้างหน้าจอ HUD/Menu และตรวจปุ่มสัมผัสมือถือ |
| **Playtest & Visual** | `playtest_run`, `visual_capture` | `playtest` / `screenshot` | ทดลองเล่นจริงด้วย Headless Edge (FPS/Errors/Stop) และถ่ายภาพ PNG จริง |
| **Build Studio** | `build_readiness_check`, `build_toolchains`, `build_export_web`, `build_list_artifacts` | `read` / `build` | ตรวจความพร้อม ตรวจ Toolchain และส่งออก Standalone Web |
| **Collaboration & Batch** | `lock_acquire`, `lock_release`, `task_list`, `task_update`, `ai_safe_patch`, `batch_execute` | `edit` | ล็อกงานกันเขียนชนกัน, Task Handoff, Safe Patch, Batch สูงสุด 15 คำสั่ง |
