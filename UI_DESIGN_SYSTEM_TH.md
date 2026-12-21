# UI DESIGN SYSTEM — POP AI GAME STUDIO (TH)

- **ไฟล์ CSS หลัก:** `src/ui/styles/design-system.css`
- **แนวทางการออกแบบ:** Dark Premium Professional รองรับทั้ง `1920×1080` (Full Layout) และ `1366×768` (Compact Layout)

## 1. Color Tokens
| Token | Hex | การใช้งาน |
|---|---|---|
| `--bg-base` | `#0B0D17` | พื้นหลังหลักของโปรแกรม |
| `--bg-surface` | `#121629` | แผง Sidebar, Header, Card หลัก |
| `--bg-elevated` | `#1A1F37` | แผงย่อย, ปุ่ม, Inspector Header |
| `--border-subtle` | `#2A335A` | เส้นขอบทั้งหมด |
| `--purple-primary` | `#A855F7` | ปุ่มหลัก (Primary CTA) และ Active State |
| `--purple-neon` | `#C084FC` | ไฮไลต์ Focus และไอคอนหลัก |
| `--blue-primary` | `#3B82F6` | Gradient ร่วมกับม่วง |
| `--blue-neon` | `#22D3EE` | Badge Foundation / Telemetry |
| `--status-success` | `#22C55E` | สถานะพร้อมใช้งาน / PASS |
| `--status-warning` | `#F59E0B` | ยังไม่บันทึก / รอพัฒนา V0.x |
| `--status-danger` | `#EF4444` | ลบ / ปิดโปรแกรม / Error |

## 2. Spacing & Typography
- **Spacing Scale (8px Grid):** `4px`, `8px`, `16px`, `24px`, `32px`, `48px`
- **Font Stack (Offline-Safe):** `'Noto Sans Thai', 'Prompt', 'Inter', 'Segoe UI', system-ui, sans-serif`
- **โหมดการแสดงผล:**
  - **Easy Mode:** ซ่อนรหัส Stable ID และ Rotation/Scale เชิงลึก แสดงเฉพาะชื่อ สี การมองเห็น และตำแหน่ง XYZ
  - **Advanced Mode:** แสดง Stable IDs, Tag, Position, Rotation, Scale และ Telemetry ครบถ้วน
