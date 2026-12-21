import React, { useEffect, useMemo, useState } from 'react';
import { Command, Compass, HelpCircle, Layers, Save, Search, X } from 'lucide-react';
import { STUDIO_SCREENS } from '../../core/registry/moduleRegistry.js';
import { useStudio } from '../../core/state/StudioContext.js';
import type { ScreenId } from '../../shared/types/contracts.js';

interface CommandItem {
  id: string;
  labelTh: string;
  hintTh: string;
  category: string;
  run: () => void;
}

export function CommandPaletteModal({
  open,
  onClose,
  onOpenHelp,
}: {
  open: boolean;
  onClose: () => void;
  onOpenHelp: () => void;
}) {
  const { setScreen, activeProject, updateActiveProject, saveActiveProject } = useStudio();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const items: CommandItem[] = useMemo(() => {
    const list: CommandItem[] = [];

    for (const scr of STUDIO_SCREENS) {
      list.push({
        id: `scr_${scr.screenId}`,
        labelTh: `ไปหน้า: ${scr.titleTh}`,
        hintTh: scr.status === 'active' ? scr.descriptionTh : `[กำลังพัฒนา ${scr.milestone}] ${scr.descriptionTh}`,
        category: 'หน้าจอโปรแกรม',
        run: () => {
          setScreen(scr.screenId as ScreenId);
          onClose();
        },
      });
    }

    list.push({
      id: 'cmd_help',
      labelTh: 'เปิดคู่มือช่วยเหลือภาษาไทย (สำหรับผู้ไม่มีพื้นฐานโค้ด)',
      hintTh: 'อธิบายปุ่มและเครื่องมือต่างๆ แบบเข้าใจง่าย',
      category: 'ช่วยเหลือ',
      run: () => {
        onClose();
        onOpenHelp();
      },
    });

    if (activeProject) {
      list.push({
        id: 'cmd_save',
        labelTh: `บันทึกโปรเจกต์ "${activeProject.name}" (Ctrl+S)`,
        hintTh: 'บันทึกข้อมูลฉาก วัตถุ และสร้าง Backup อัตโนมัติ',
        category: 'คำสั่งด่วน',
        run: () => {
          void saveActiveProject();
          onClose();
        },
      });

      for (const sc of activeProject.scenes) {
        list.push({
          id: `scene_${sc.id}`,
          labelTh: `เปิดฉาก: ${sc.name}`,
          hintTh: `${sc.dimension} • ${sc.entities.length} วัตถุ`,
          category: 'ฉากในโปรเจกต์นี้',
          run: () => {
            updateActiveProject((proj) => ({ ...proj, activeSceneId: sc.id }));
            setScreen('game-editor');
            onClose();
          },
        });
      }
    }

    return list;
  }, [activeProject, onClose, onOpenHelp, saveActiveProject, setScreen, updateActiveProject]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 14);
    return items
      .filter(
        (it) =>
          it.labelTh.toLowerCase().includes(q) ||
          it.hintTh.toLowerCase().includes(q) ||
          it.category.toLowerCase().includes(q)
      )
      .slice(0, 14);
  }, [items, query]);

  if (!open) return null;

  return (
    <div
      data-testid="command-palette-modal"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(6, 8, 18, 0.72)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        paddingTop: 80,
      }}
      onClick={onClose}
    >
      <div
        className="card"
        style={{
          width: 'min(640px, 92vw)',
          padding: 0,
          overflow: 'hidden',
          border: '1px solid #A855F7',
          boxShadow: '0 20px 60px rgba(0,0,0,0.65)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '12px 16px',
            borderBottom: '1px solid #2A335A',
            background: '#0F1426',
          }}
        >
          <Search size={18} color="#22D3EE" />
          <input
            autoFocus
            type="text"
            data-testid="command-palette-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && filtered[0]) filtered[0].run();
            }}
            placeholder="พิมพ์ค้นหาเครื่องมือ หน้าจอ ฉาก หรือคำสั่ง... (เช่น World, บันทึก, ช่วยเหลือ)"
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              color: '#F8FAFC',
              fontSize: 15,
              outline: 'none',
            }}
          />
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="ปิด">
            <X size={14} />
          </button>
        </div>

        <div style={{ maxHeight: 380, overflowY: 'auto', padding: 8 }}>
          {filtered.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: '#94A3B8', fontSize: 14 }}>
              ไม่พบคำสั่งที่ตรงกับ &ldquo;{query}&rdquo;
            </div>
          ) : (
            filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={item.run}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'transparent',
                  border: 'none',
                  color: '#F8FAFC',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'rgba(168, 85, 247, 0.16)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'transparent';
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                    {item.id.startsWith('scene_') ? (
                      <Layers size={14} color="#22D3EE" />
                    ) : item.id === 'cmd_save' ? (
                      <Save size={14} color="#22C55E" />
                    ) : item.id === 'cmd_help' ? (
                      <HelpCircle size={14} color="#FBBF24" />
                    ) : item.id.includes('world') ? (
                      <Compass size={14} color="#A855F7" />
                    ) : (
                      <Command size={14} color="#94A3B8" />
                    )}
                    {item.labelTh}
                  </div>
                  <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 2 }}>{item.hintTh}</div>
                </div>
                <span style={{ fontSize: 11, color: '#A855F7', whiteSpace: 'nowrap' }}>
                  {item.category}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
