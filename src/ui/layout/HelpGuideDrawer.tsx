import React, { useEffect } from 'react';
import { BookOpen, Compass, Gamepad2, HelpCircle, Keyboard, Package, Upload, X } from 'lucide-react';

const HELP_SECTIONS = [
  {
    icon: Gamepad2,
    title: 'Game Editor (หน้าแต่งฉากและทดลองเล่น)',
    body: 'ใช้สำหรับวางตัวละคร ฉากหลัง เหรียญ และสิ่งของต่างๆ คุณสามารถคลิกลากเพื่อย้ายตำแหน่ง ปรับขนาดในช่องด้านขวา (Inspector) แล้วกดปุ่ม "ทดลองเล่น" เพื่อเล่นเกมได้ทันทีโดยไม่ต้องเขียนโค้ด',
  },
  {
    icon: Compass,
    title: 'World Studio (สร้างโลกและหลายด่าน)',
    body: 'อยากได้ฉากป่า หมู่บ้าน หรือดันเจี้ยนแบบรวดเร็ว ให้เลือกธีมแล้วกด "สร้างโลกอัตโนมัติ" ได้เลย ส่วนในโหมดขั้นสูงสามารถวาดพื้น Tilemap 2D ปั้นภูเขา 3D และสร้างประตูเชื่อมไปด่านต่อไปได้',
  },
  {
    icon: Package,
    title: 'Model Studio & Asset Library (คลังโมเดลและรูปภาพ)',
    body: 'รวมโมเดล 3D สำเร็จรูป 22 แบบ และรูปภาพ 2D คุณสามารถนำเข้าไฟล์รูป (.png, .jpg) หรือโมเดล (.glb) ของตัวเอง แล้วคลิกใส่เข้าไปในฉากได้เลย',
  },
  {
    icon: Upload,
    title: 'Export Studio (ส่งออกเป็นเกมจริง)',
    body: 'เมื่อทำเกมเสร็จแล้ว กดส่งออกเป็น Web Build จะได้โฟลเดอร์เกมที่เปิดเล่นบนเบราว์เซอร์ได้ทันทีโดยไม่ต้องเปิดโปรแกรมสร้างเกม',
  },
];

export function HelpGuideDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      data-testid="help-guide-drawer"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9998,
        background: 'rgba(6, 8, 18, 0.55)',
        display: 'flex',
        justifyContent: 'flex-end',
      }}
      onClick={onClose}
    >
      <aside
        style={{
          width: 'min(440px, 92vw)',
          height: '100%',
          background: '#121629',
          borderLeft: '1px solid #2A335A',
          padding: 20,
          overflowY: 'auto',
          boxShadow: '-12px 0 40px rgba(0,0,0,0.6)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <h2 style={{ margin: 0, fontSize: 18, display: 'flex', alignItems: 'center', gap: 8 }}>
            <HelpCircle size={20} color="#22D3EE" /> คู่มือภาษาไทยเข้าใจง่าย
          </h2>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="ปิดคู่มือ">
            <X size={14} />
          </button>
        </div>

        <p style={{ fontSize: 13, color: '#CBD5E1', lineHeight: 1.6, marginTop: 0 }}>
          <strong>POP AI GAME STUDIO</strong> ออกแบบมาให้คุณสร้างเกมได้โดยไม่จำเป็นต้องเขียนโค้ดและไม่ต้องต่ออินเทอร์เน็ต
          เริ่มจากเลือกเทมเพลต แต่งฉาก กดเล่นทดสอบ และส่งออกได้ทันที
        </p>

        <div style={{ display: 'grid', gap: 12, marginTop: 14 }}>
          {HELP_SECTIONS.map((sec) => {
            const Icon = sec.icon;
            return (
              <div
                key={sec.title}
                style={{
                  padding: 12,
                  borderRadius: 10,
                  background: '#0F1426',
                  border: '1px solid #2A335A',
                }}
              >
                <div style={{ fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', gap: 8, color: '#F8FAFC' }}>
                  <Icon size={16} color="#A855F7" /> {sec.title}
                </div>
                <div style={{ fontSize: 13, color: '#94A3B8', marginTop: 6, lineHeight: 1.55 }}>
                  {sec.body}
                </div>
              </div>
            );
          })}
        </div>

        <div
          style={{
            marginTop: 16,
            padding: 12,
            borderRadius: 10,
            background: 'rgba(34, 211, 238, 0.08)',
            border: '1px solid rgba(34, 211, 238, 0.3)',
          }}
        >
          <div style={{ fontWeight: 600, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, color: '#22D3EE' }}>
            <Keyboard size={15} /> ปุ่มลัดสำคัญ (Shortcuts)
          </div>
          <ul style={{ margin: '8px 0 0 18px', padding: 0, fontSize: 13, color: '#CBD5E1', lineHeight: 1.7 }}>
            <li>
              <code>Ctrl + K</code> — เปิดช่องค้นหาเครื่องมือและคำสั่งด่วน
            </li>
            <li>
              <code>Ctrl + S</code> — บันทึกโปรเจกต์และสำรองข้อมูล
            </li>
            <li>
              <code>Ctrl + Z</code> / <code>Ctrl + Y</code> — ย้อนกลับ / ทำซ้ำในฉาก
            </li>
            <li>
              <code>W / A / S / D</code> หรือปุ่มลูกศร — เดินตัวละครตอนทดลองเล่น
            </li>
          </ul>
        </div>

        <div style={{ marginTop: 14, fontSize: 12, color: '#64748B', display: 'flex', alignItems: 'center', gap: 6 }}>
          <BookOpen size={13} /> ข้อมูลทั้งหมดจัดเก็บในเครื่องของคุณ (Local-first)
        </div>
      </aside>
    </div>
  );
}
