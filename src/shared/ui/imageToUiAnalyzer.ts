import type { RgbaImageGrid } from '../world/imageToWorldEngine.js';
import { type UiScreen, type UiWidget, makeStableId } from '../schema/projectSchema.js';

export interface ImageToUiResult {
  screen: UiScreen;
  detectedRegions: number;
  paletteHex: string[];
  notesTh: string[];
}

function rgbHex(r: number, g: number, b: number): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`.toUpperCase();
}

export function analyzeImageToUiScreen(
  grid: RgbaImageGrid,
  screenNameTh = 'HUD จากรูปภาพ'
): ImageToUiResult {
  const { width, height, rgba } = grid;
  const sampleRegionAvg = (x0f: number, y0f: number, x1f: number, y1f: number) => {
    const x0 = Math.max(0, Math.floor(x0f * width));
    const y0 = Math.max(0, Math.floor(y0f * height));
    const x1 = Math.min(width, Math.max(x0 + 1, Math.floor(x1f * width)));
    const y1 = Math.min(height, Math.max(y0 + 1, Math.floor(y1f * height)));
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = y0; y < y1; y += 2) {
      for (let x = x0; x < x1; x += 2) {
        const i = (y * width + x) * 4;
        if ((rgba[i + 3] ?? 255) < 32) continue;
        r += rgba[i]; g += rgba[i + 1]; b += rgba[i + 2]; n++;
      }
    }
    if (!n) return { r: 30, g: 41, b: 59, hex: '#1E293B', luma: 40 };
    const ar = r / n, ag = g / n, ab = b / n;
    return { r: ar, g: ag, b: ab, hex: rgbHex(ar, ag, ab), luma: ar * 0.299 + ag * 0.587 + ab * 0.114 };
  };

  const topLeft = sampleRegionAvg(0.02, 0.02, 0.35, 0.16);
  const topRight = sampleRegionAvg(0.65, 0.02, 0.98, 0.16);
  const bottomCenter = sampleRegionAvg(0.3, 0.78, 0.7, 0.96);
  const center = sampleRegionAvg(0.25, 0.25, 0.75, 0.75);

  const hpColor = topLeft.r > topLeft.g + 25 ? '#EF4444' : '#22C55E';
  const accentColor = topRight.luma > 130 ? topRight.hex : '#FACC15';
  const btnBg = bottomCenter.luma > 55 ? bottomCenter.hex : '#7C3AED';
  const panelBg = center.luma < 90 ? center.hex : '#0F172A';

  const widgets: UiWidget[] = [
    {
      id: makeStableId('wdg'),
      type: 'progress_bar',
      labelTh: 'พลังชีวิต (HP)',
      xPercent: 3,
      yPercent: 3,
      widthPx: 190,
      heightPx: 30,
      color: hpColor,
      bgColor: panelBg,
      bindingKey: 'hp',
      onClickEventTag: '',
      visible: true,
    },
    {
      id: makeStableId('wdg'),
      type: 'text',
      labelTh: 'คะแนน',
      xPercent: 72,
      yPercent: 3,
      widthPx: 150,
      heightPx: 32,
      color: accentColor,
      bgColor: panelBg,
      bindingKey: 'score',
      onClickEventTag: '',
      visible: true,
    },
    {
      id: makeStableId('wdg'),
      type: 'text',
      labelTh: 'เหรียญทอง',
      xPercent: 72,
      yPercent: 12,
      widthPx: 150,
      heightPx: 30,
      color: '#FBBF24',
      bgColor: panelBg,
      bindingKey: 'gold',
      onClickEventTag: '',
      visible: true,
    },
    {
      id: makeStableId('wdg'),
      type: 'button',
      labelTh: 'เปิดกระเป๋า / ร้านค้า',
      xPercent: 3,
      yPercent: 84,
      widthPx: 170,
      heightPx: 44,
      color: '#FFFFFF',
      bgColor: btnBg,
      bindingKey: '',
      onClickEventTag: 'open_inventory',
      visible: true,
    },
  ];

  const paletteHex = Array.from(new Set([hpColor, accentColor, btnBg, panelBg]));
  const screen: UiScreen = {
    id: makeStableId('scr_ui'),
    nameTh: screenNameTh,
    kind: 'hud',
    widgets,
  };

  return {
    screen,
    detectedRegions: widgets.length,
    paletteHex,
    notesTh: [
      'สร้าง UI Widgets จริงที่แก้ไขได้ใน UI Studio (ไม่ใช่วางปุ่มโปร่งใสทับรูปภาพ)',
      'กำหนดความสูงปุ่ม ≥ 44px เพื่อรองรับหน้าจอมือถือ',
      'ดึงโทนสีหลักจากภาพ UI ต้นฉบับอัตโนมัติ',
    ],
  };
}
