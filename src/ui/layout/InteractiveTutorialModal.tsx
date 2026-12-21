import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Compass, Gamepad2, GitBranch, GraduationCap, Upload, X } from 'lucide-react';
import { useStudio } from '../../core/state/StudioContext.js';
import type { ScreenId } from '../../shared/types/contracts.js';

const TUTORIAL_STEPS: Array<{
  titleTh: string;
  descTh: string;
  screen: ScreenId;
  actionLabelTh: string;
  icon: React.ComponentType<{ size?: number; color?: string }>;
}> = [
  {
    titleTh: 'ขั้นที่ 1: เลือกเทมเพลตเกมที่ชอบ',
    descTh: 'เริ่มต้นจากหน้า "สร้างเกมใหม่" เลือกเกม 2D หรือ 3D สำเร็จรูป หรือเริ่มจากโปรเจกต์ว่างก็ได้ โดยไม่ต้องเขียนโค้ดเลย',
    screen: 'new-game',
    actionLabelTh: 'ไปหน้าสร้างเกมใหม่',
    icon: Gamepad2,
  },
  {
    titleTh: 'ขั้นที่ 2: สร้างโลกและฉากของคุณ',
    descTh: 'เปิด World Studio แล้วเลือกธีม (ป่า, หมู่บ้าน, ดันเจี้ยน) กด "สร้างโลกอัตโนมัติ" หรือวาดพื้น Tilemap และปั้นเนินเขา 3D ได้ทันที',
    screen: 'world-studio',
    actionLabelTh: 'เปิด World Studio',
    icon: Compass,
  },
  {
    titleTh: 'ขั้นที่ 3: เพิ่มตัวละคร สัตว์เลี้ยง และกติกาเกม',
    descTh: 'ใช้ Character Studio วางตัวละคร/สัตว์เลี้ยง และใช้ Visual Logic Studio ตั้งกฎง่ายๆ เช่น "เมื่อเก็บเหรียญ → เพิ่มคะแนน 10"',
    screen: 'visual-logic',
    actionLabelTh: 'เปิด Visual Logic',
    icon: GitBranch,
  },
  {
    titleTh: 'ขั้นที่ 4: กดทดลองเล่นและปรับแก้ทันใจ',
    descTh: 'ไปที่ Game Editor แล้วกดปุ่ม "ทดลองเล่น (Play)" เพื่อเดินเล่น เก็บของ และทดสอบหน้าจอ HUD จริง เมื่อกด Stop ฉากเดิมจะไม่ถูกแก้ไข',
    screen: 'game-editor',
    actionLabelTh: 'เปิด Game Editor',
    icon: CheckCircle2,
  },
  {
    titleTh: 'ขั้นที่ 5: ส่งออกเป็นเกมเว็บเล่นได้จริง',
    descTh: 'เมื่อพอใจแล้ว กดไปที่ Export Studio เพื่อส่งออกเป็นเกม HTML5 Standalone นำไปเปิดเล่นแยกจากโปรแกรมได้ทันที!',
    screen: 'export-studio',
    actionLabelTh: 'ไปหน้า Export Studio',
    icon: Upload,
  },
];

export function InteractiveTutorialModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { setScreen } = useStudio();
  const [stepIdx, setStepIdx] = useState<number>(() => {
    const saved = Number(localStorage.getItem('pop_tutorial_step') ?? 0);
    return Number.isInteger(saved) && saved >= 0 && saved < TUTORIAL_STEPS.length ? saved : 0;
  });

  if (!open) return null;

  const step = TUTORIAL_STEPS[stepIdx];
  const Icon = step.icon;

  const goStep = (next: number) => {
    const clamped = Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, next));
    setStepIdx(clamped);
    try {
      localStorage.setItem('pop_tutorial_step', String(clamped));
    } catch {
      // ignore
    }
  };

  return (
    <div
      data-testid="interactive-tutorial-modal"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(6, 8, 18, 0.75)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      onClick={onClose}
    >
      <div
        className="card"
        style={{ width: 'min(580px, 92vw)', border: '1px solid #22D3EE', boxShadow: '0 20px 60px rgba(0,0,0,0.7)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontSize: 18, display: 'flex', alignItems: 'center', gap: 8 }}>
            <GraduationCap size={20} color="#22D3EE" /> สอนสร้างเกมแรกใน 5 ขั้นตอน
          </h2>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="ปิด">
            <X size={14} />
          </button>
        </div>

        {/* Progress Pills */}
        <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
          {TUTORIAL_STEPS.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => goStep(idx)}
              style={{
                flex: 1,
                height: 8,
                borderRadius: 99,
                border: 'none',
                cursor: 'pointer',
                background: idx <= stepIdx ? '#A855F7' : '#1E293B',
              }}
              aria-label={`ขั้นตอนที่ ${idx + 1}`}
            />
          ))}
        </div>

        <div style={{ padding: 16, borderRadius: 12, background: '#0F1426', border: '1px solid #2A335A' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <Icon size={22} color="#22D3EE" />
            <h3 style={{ margin: 0, fontSize: 16 }}>{step.titleTh}</h3>
          </div>
          <p style={{ margin: 0, fontSize: 14, color: '#CBD5E1', lineHeight: 1.65 }}>{step.descTh}</p>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            style={{ marginTop: 14 }}
            onClick={() => {
              setScreen(step.screen);
              onClose();
            }}
          >
            {step.actionLabelTh} <ArrowRight size={14} />
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 16 }}>
          <span style={{ fontSize: 12, color: '#94A3B8' }}>
            ขั้นตอน {stepIdx + 1} / {TUTORIAL_STEPS.length}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-sm" disabled={stepIdx === 0} onClick={() => goStep(stepIdx - 1)}>
              ย้อนกลับ
            </button>
            {stepIdx < TUTORIAL_STEPS.length - 1 ? (
              <button
                type="button"
                data-testid="btn-tutorial-next"
                className="btn btn-primary btn-sm"
                onClick={() => goStep(stepIdx + 1)}
              >
                ถัดไป
              </button>
            ) : (
              <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
                เริ่มสร้างเกมเลย!
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
