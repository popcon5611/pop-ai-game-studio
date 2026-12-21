import type { StudioLocale } from '../../shared/types/api.js';

export const TRANSLATIONS = {
  th: {
    brandTitle: 'POP AI GAME STUDIO',
    brandSubtitle: 'สร้างเกมได้ทุกคน แบบออฟไลน์ ไม่ต้องเขียนโค้ด',
    localFirstBadge: 'Local-first • ใช้งานออฟไลน์ได้ 100%',
    easyMode: 'Easy Mode (ไม่ต้องเขียนโค้ด)',
    advancedMode: 'Advanced Mode',
    saveProject: 'บันทึกโปรเจกต์',
    saving: 'กำลังบันทึก...',
    saved: 'บันทึกแล้ว',
    unsavedChanges: 'มีการแก้ไขที่ยังไม่บันทึก',
    noProjectOpen: 'ยังไม่ได้เปิดโปรเจกต์',
    createNewGame: 'สร้างเกมใหม่',
    openProjectLibrary: 'คลังโปรเจกต์',
    closeStudio: 'ปิดโปรแกรม',
    statusReady: 'พร้อมใช้งาน',
    plannedBadge: 'ยังไม่เปิดใช้งานใน V0.1',
    foundationBadge: 'Foundation V0.1',
    activeBadge: 'ใช้งานจริง',
    diskSpaceLabel: 'พื้นที่เก็บข้อมูล',
    ramLabel: 'RAM',
    modeLabel: 'โหมด',
  },
  en: {
    brandTitle: 'POP AI GAME STUDIO',
    brandSubtitle: 'Game Creator for Everyone • Local-First & No-Code',
    localFirstBadge: 'Local-first • 100% Offline Ready',
    easyMode: 'Easy Mode (No-Code)',
    advancedMode: 'Advanced Mode',
    saveProject: 'Save Project',
    saving: 'Saving...',
    saved: 'Saved',
    unsavedChanges: 'Unsaved changes',
    noProjectOpen: 'No project open',
    createNewGame: 'Create New Game',
    openProjectLibrary: 'Project Library',
    closeStudio: 'Close Studio',
    statusReady: 'Ready',
    plannedBadge: 'Planned (Not Active in V0.1)',
    foundationBadge: 'Foundation V0.1',
    activeBadge: 'Active',
    diskSpaceLabel: 'Storage',
    ramLabel: 'RAM',
    modeLabel: 'Mode',
  },
} as const;

export function t(locale: StudioLocale, key: keyof typeof TRANSLATIONS.th): string {
  return TRANSLATIONS[locale][key];
}
