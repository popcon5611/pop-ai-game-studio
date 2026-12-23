import React, { useState } from 'react';
import { Compass, FolderOpen, Gamepad2, GitBranch, Menu, Sparkles, Upload, Users, X } from 'lucide-react';
import { useStudio } from '../../core/state/StudioContext.js';
import type { ScreenId } from '../../shared/types/contracts.js';

const MOBILE_NAV_ITEMS: Array<{ id: ScreenId; labelTh: string; icon: typeof FolderOpen }> = [
  { id: 'projects', labelTh: 'โปรเจกต์', icon: FolderOpen },
  { id: 'game-editor', labelTh: 'แต่งฉาก', icon: Gamepad2 },
  { id: 'world-studio', labelTh: 'โลก', icon: Compass },
  { id: 'visual-logic', labelTh: 'ตรรกะ', icon: GitBranch },
];

const MORE_MOBILE_SCREENS: Array<{ id: ScreenId; labelTh: string; icon: typeof Sparkles }> = [
  { id: 'vfx-studio', labelTh: 'VFX Studio', icon: Sparkles },
  { id: 'ai-studio', labelTh: 'AI Studio', icon: Sparkles },
  { id: 'game-tester', labelTh: 'Game Tester & Co-op', icon: Users },
  { id: 'export-studio', labelTh: 'Export Studio', icon: Upload },
  { id: 'settings', labelTh: 'Settings', icon: Menu },
];

export function MobileBottomNav() {
  const { screen, setScreen } = useStudio();
  const [moreOpen, setMoreOpen] = useState(false);

  return (
    <>
      {moreOpen && (
        <div
          style={{
            position: 'fixed',
            bottom: 62,
            right: 10,
            zIndex: 950,
            background: '#121629',
            border: '1px solid #A855F7',
            borderRadius: 12,
            padding: 8,
            display: 'grid',
            gap: 6,
            boxShadow: '0 8px 24px rgba(0,0,0,0.6)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 4px' }}>
            <span style={{ fontSize: 11, color: '#94A3B8' }}>เมนูเพิ่มเติม</span>
            <button type="button" className="btn btn-sm" onClick={() => setMoreOpen(false)}><X size={12} /></button>
          </div>
          {MORE_MOBILE_SCREENS.map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                className={`btn btn-sm ${screen === m.id ? 'btn-primary' : ''}`}
                style={{ justifyContent: 'flex-start' }}
                onClick={() => {
                  setScreen(m.id);
                  setMoreOpen(false);
                }}
              >
                <Icon size={14} /> {m.labelTh}
              </button>
            );
          })}
        </div>
      )}
      <nav className="mobile-bottom-nav" data-testid="mobile-bottom-nav" aria-label="Mobile Navigation">
        {MOBILE_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = screen === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`mobile-nav-btn ${active ? 'active' : ''}`}
              onClick={() => {
                setScreen(item.id);
                setMoreOpen(false);
              }}
            >
              <Icon size={18} />
              <span>{item.labelTh}</span>
            </button>
          );
        })}
        <button
          type="button"
          className={`mobile-nav-btn ${moreOpen ? 'active' : ''}`}
          onClick={() => setMoreOpen((v) => !v)}
        >
          <Menu size={18} />
          <span>อื่นๆ</span>
        </button>
      </nav>
    </>
  );
}
