import type { GameDimension } from '../schema/projectSchema.js';
import type { RgbaImageGrid } from '../world/imageToWorldEngine.js';

export const IMAGE_ASSET_CATEGORIES = [
  'world_map',
  'terrain',
  'building',
  'interior',
  'character',
  'npc',
  'monster',
  'boss',
  'pet',
  'weapon',
  'armor',
  'vehicle',
  'item',
  'furniture',
  'tree',
  'environment',
  'ui',
  'texture',
  'animation_ref',
  'game_screenshot',
] as const;

export type ImageAssetCategory = (typeof IMAGE_ASSET_CATEGORIES)[number];

export const MULTI_VIEW_ANGLES = [
  'front',
  'back',
  'left',
  'right',
  'top',
  'bottom',
  'angle_45',
  'single',
] as const;

export type MultiViewAngle = (typeof MULTI_VIEW_ANGLES)[number];

export const IMAGE_STYLE_PROFILES = [
  'pixel_art',
  'anime',
  'cartoon',
  'hand_drawn',
  'realistic',
  'isometric',
  'top_down',
  'side_view',
  'ui_screen',
] as const;

export type ImageStyleProfile = (typeof IMAGE_STYLE_PROFILES)[number];

export const CATEGORY_LABELS_TH: Record<ImageAssetCategory, string> = {
  world_map: 'แผนที่โลก / ฉากหลัก',
  terrain: 'ภูมิประเทศ / พื้นดิน',
  building: 'อาคาร / บ้าน / ร้านค้า',
  interior: 'ภายในอาคาร / ห้อง',
  character: 'ตัวละครหลัก (Player)',
  npc: 'NPC / ชาวบ้าน',
  monster: 'มอนสเตอร์ / ศัตรู',
  boss: 'บอส (Boss)',
  pet: 'สัตว์เลี้ยง / คู่หู',
  weapon: 'อาวุธ / อุปกรณ์โจมตี',
  armor: 'ชุดเกราะ / หมวก / โล่',
  vehicle: 'ยานพาหนะ / รถ / ยาน',
  item: 'ไอเท็ม / เหรียญ / ยา',
  furniture: 'เฟอร์นิเจอร์ / ของตกแต่ง',
  tree: 'ต้นไม้ / พืชพรรณ',
  environment: 'สิ่งแวดล้อม / หิน / น้ำ',
  ui: 'UI / HUD / เมนู',
  texture: 'เท็กซ์เจอร์ / ลวดลายพื้นผิว',
  animation_ref: 'Sprite Sheet / อนิเมชัน',
  game_screenshot: 'ภาพหน้าจอเกมตัวอย่าง',
};

export interface ClassifiedImageCandidate {
  category: ImageAssetCategory;
  confidence: number;
  reasonTh: string;
}

export interface ClassifiedImageRecord {
  id: string;
  fileName: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
  category: ImageAssetCategory;
  confidence: number;
  userOverridden?: boolean;
  topCandidates: ClassifiedImageCandidate[];
  style: ImageStyleProfile;
  recommendedDimension: GameDimension;
  viewAngle: MultiViewAngle;
  groupKey: string;
  hasTransparency: boolean;
  alphaRatio: number;
  edgeDensity: number;
  uniqueColorSample: number;
  dominantColors: string[];
  assumptionsTh: string[];
  assetId?: string;
  relativePath?: string;
}

export interface MultiViewGroup {
  groupKey: string;
  primaryCategory: ImageAssetCategory;
  views: Array<{
    imageId: string;
    fileName: string;
    viewAngle: MultiViewAngle;
  }>;
  hasMultiView: boolean;
  recommendedUseTh: string;
}

export const MAX_UNIVERSAL_IMAGE_BYTES = 10 * 1024 * 1024;

export function validateImageMagicBytes(bytes: Uint8Array): {
  valid: boolean;
  mimeType?: 'image/png' | 'image/jpeg' | 'image/webp';
  error?: string;
} {
  if (!bytes || bytes.length < 12) {
    return { valid: false, error: 'ไฟล์ภาพมีขนาดเล็กเกินไปหรือไม่สมบูรณ์' };
  }
  if (bytes.length > MAX_UNIVERSAL_IMAGE_BYTES) {
    return {
      valid: false,
      error: `ไฟล์ภาพใหญ่เกินขีดจำกัด (${(bytes.length / 1024 / 1024).toFixed(2)} MB > 10 MB)`,
    };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { valid: true, mimeType: 'image/png' };
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { valid: true, mimeType: 'image/jpeg' };
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { valid: true, mimeType: 'image/webp' };
  }
  return { valid: false, error: 'รูปแบบไฟล์ไม่รองรับ (รองรับเฉพาะ PNG, JPG/JPEG, WebP ที่ Magic Bytes ถูกต้อง)' };
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`.toUpperCase();
}

export function detectMultiViewAngle(fileName: string): { angle: MultiViewAngle; baseKey: string } {
  const stem = fileName.replace(/\.[^.]+$/, '').toLowerCase().trim();
  const patterns: Array<{ angle: MultiViewAngle; re: RegExp }> = [
    { angle: 'angle_45', re: /(?:^|[_\-\s])(45|45deg|iso|threequarter|3q|diag)(?:$|[_\-\s])/i },
    { angle: 'front', re: /(?:^|[_\-\s])(front|ด้านหน้า|หน้า)(?:$|[_\-\s])/i },
    { angle: 'back', re: /(?:^|[_\-\s])(back|rear|ด้านหลัง|หลัง)(?:$|[_\-\s])/i },
    { angle: 'left', re: /(?:^|[_\-\s])(left|side_l|ด้านซ้าย|ซ้าย)(?:$|[_\-\s])/i },
    { angle: 'right', re: /(?:^|[_\-\s])(right|side_r|ด้านขวา|ขวา)(?:$|[_\-\s])/i },
    { angle: 'top', re: /(?:^|[_\-\s])(top|overhead|bird|ด้านบน|บน)(?:$|[_\-\s])/i },
    { angle: 'bottom', re: /(?:^|[_\-\s])(bottom|under|ด้านล่าง|ล่าง)(?:$|[_\-\s])/i },
  ];
  for (const p of patterns) {
    if (p.re.test(stem)) {
      const cleaned = stem.replace(p.re, '_').replace(/[_-]+/g, '_').replace(/^_|_$/g, '');
      return { angle: p.angle, baseKey: cleaned || stem };
    }
  }
  const normalized = stem.replace(/\s+/g, '_').replace(/[^a-z0-9_\u0E00-\u0E7F-]/gi, '') || 'image';
  return { angle: 'single', baseKey: normalized };
}

const KEYWORD_RULES: Array<{ category: ImageAssetCategory; score: number; re: RegExp; reasonTh: string }> = [
  { category: 'animation_ref', score: 0.08, re: /(spritesheet|sprite[_\-\s]?sheet|anim|walk[_\-\s]?cycle|frame)/i, reasonTh: 'คำใบ้ชื่อไฟล์: Sprite Sheet (น้ำหนักต่ำ)' },
  { category: 'game_screenshot', score: 0.07, re: /(screenshot|screen[_\-\s]?shot|gameplay|capture|ภาพหน้าจอ)/i, reasonTh: 'คำใบ้ชื่อไฟล์: ภาพหน้าจอเกม (น้ำหนักต่ำ)' },
  { category: 'ui', score: 0.08, re: /(^|[_\-\s])(ui|hud|menu|panel|button|hp[_\-\s]?bar|healthbar|inventory|shop[_\-\s]?ui|เมนู|ปุ่ม)($|[_\-\s])/i, reasonTh: 'คำใบ้ชื่อไฟล์: UI / HUD (น้ำหนักต่ำ)' },
  { category: 'boss', score: 0.08, re: /(boss|dragon|golem|king|lord|บอส|มังกร)/i, reasonTh: 'คำใบ้ชื่อไฟล์: บอส (น้ำหนักต่ำ)' },
  { category: 'monster', score: 0.07, re: /(monster|enemy|slime|goblin|skeleton|zombie|orc|demon|มอน|ศัตรู)/i, reasonTh: 'คำใบ้ชื่อไฟล์: มอนสเตอร์ (น้ำหนักต่ำ)' },
  { category: 'npc', score: 0.06, re: /(npc|merchant|elder|villager|keeper|trader|ชาวบ้าน|พ่อค้า)/i, reasonTh: 'คำใบ้ชื่อไฟล์: NPC (น้ำหนักต่ำ)' },
  { category: 'pet', score: 0.07, re: /(pet|cat|dog|companion|fox|fairy|สัตว์เลี้ยง|คู่หู)/i, reasonTh: 'คำใบ้ชื่อไฟล์: สัตว์เลี้ยง (น้ำหนักต่ำ)' },
  { category: 'character', score: 0.07, re: /(hero|player|char|character|knight|mage|archer|warrior|anime[_\-\s]?girl|ตัวละคร|ผู้เล่น|อัศวิน)/i, reasonTh: 'คำใบ้ชื่อไฟล์: ตัวละคร (น้ำหนักต่ำ)' },
  { category: 'weapon', score: 0.08, re: /(sword|blade|axe|bow|gun|rifle|staff|weapon|dagger|spear|อาวุธ|ดาบ|ปืน|ธนู)/i, reasonTh: 'คำใบ้ชื่อไฟล์: อาวุธ (น้ำหนักต่ำ)' },
  { category: 'armor', score: 0.07, re: /(armor|armour|helmet|shield|boots|chestplate|ชุดเกราะ|โล่|หมวก)/i, reasonTh: 'คำใบ้ชื่อไฟล์: ชุดเกราะ (น้ำหนักต่ำ)' },
  { category: 'vehicle', score: 0.08, re: /(car|vehicle|truck|bike|motorcycle|plane|aircraft|ship|spaceship|boat|รถ|ยาน|เครื่องบิน)/i, reasonTh: 'คำใบ้ชื่อไฟล์: ยานพาหนะ (น้ำหนักต่ำ)' },
  { category: 'interior', score: 0.08, re: /(interior|room|bedroom|living|kitchen|inside|indoor|lobby|ห้อง|ภายใน)/i, reasonTh: 'คำใบ้ชื่อไฟล์: ภายในอาคาร (น้ำหนักต่ำ)' },
  { category: 'building', score: 0.07, re: /(house|building|shop|castle|tower|temple|inn|factory|hospital|school|hut|barn|cabin|city[_\-\s]?block|skyscraper|บ้าน|อาคาร|ร้าน|ปราสาท|โรงงาน)/i, reasonTh: 'คำใบ้ชื่อไฟล์: อาคาร (น้ำหนักต่ำ)' },
  { category: 'furniture', score: 0.06, re: /(chair|table|bed|desk|sofa|bookshelf|chest|lamp|furniture|โต๊ะ|เก้าอี้|เตียง|หีบ)/i, reasonTh: 'คำใบ้ชื่อไฟล์: เฟอร์นิเจอร์ (น้ำหนักต่ำ)' },
  { category: 'tree', score: 0.07, re: /(tree|pine|oak|palm|bush|plant|flower|forest[_\-\s]?prop|ต้นไม้|พุ่มไม้)/i, reasonTh: 'คำใบ้ชื่อไฟล์: ต้นไม้ (น้ำหนักต่ำ)' },
  { category: 'item', score: 0.06, re: /(coin|gem|crystal|potion|key|ore|gold|diamond|item|pickup|เหรียญ|คริสตัล|ไอเท็ม|ยา)/i, reasonTh: 'คำใบ้ชื่อไฟล์: ไอเท็ม (น้ำหนักต่ำ)' },
  { category: 'texture', score: 0.07, re: /(texture|tileable|seamless|normal[_\-\s]?map|albedo|roughness|brick|wood[_\-\s]?tex|เท็กซ์เจอร์|พื้นผิว)/i, reasonTh: 'คำใบ้ชื่อไฟล์: เท็กซ์เจอร์ (น้ำหนักต่ำ)' },
  { category: 'terrain', score: 0.06, re: /(terrain|heightmap|mountain|hill|valley|desert|island|cliff|ภูมิประเทศ|ภูเขา|หุบเขา)/i, reasonTh: 'คำใบ้ชื่อไฟล์: ภูมิประเทศ (น้ำหนักต่ำ)' },
  { category: 'world_map', score: 0.07, re: /(map|world|village|town|city|dungeon|stage|level|platformer|side|overworld|แผนที่|เมือง|หมู่บ้าน|ดันเจี้ยน)/i, reasonTh: 'คำใบ้ชื่อไฟล์: แผนที่โลก (น้ำหนักต่ำ)' },
  { category: 'environment', score: 0.05, re: /(rock|stone|river|lake|water|road|sky|cloud|env|environment|หิน|แม่น้ำ|ถนน)/i, reasonTh: 'คำใบ้ชื่อไฟล์: สิ่งแวดล้อม (น้ำหนักต่ำ)' },
];

export function classifyImageRgba(
  grid: RgbaImageGrid,
  fileName: string,
  sizeBytes = 0,
  mimeType = 'image/png',
  hintCategory?: ImageAssetCategory,
  idOverride?: string
): ClassifiedImageRecord {
  const { width, height, rgba } = grid;
  const totalPx = Math.max(1, width * height);
  const step = Math.max(1, Math.floor(Math.sqrt(totalPx / 2500)));

  let sampled = 0;
  let transparentCount = 0;
  let borderSampled = 0;
  let borderTransparent = 0;
  let edgeHits = 0;
  let topR = 0, topG = 0, topB = 0, topN = 0;
  let botR = 0, botG = 0, botB = 0, botN = 0;
  let greenN = 0, blueN = 0, darkN = 0;
  const quantized = new Map<string, number>();
  const colorBuckets = new Map<number, { r: number; g: number; b: number; n: number }>();

  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      const r = rgba[i] ?? 0;
      const g = rgba[i + 1] ?? 0;
      const b = rgba[i + 2] ?? 0;
      const a = rgba[i + 3] ?? 255;
      sampled++;

      const isBorder = x < step * 2 || y < step * 2 || x >= width - step * 2 || y >= height - step * 2;
      if (isBorder) {
        borderSampled++;
        if (a < 32) borderTransparent++;
      }
      if (a < 32) {
        transparentCount++;
        continue;
      }

      if (y < height * 0.28) {
        topR += r; topG += g; topB += b; topN++;
      } else if (y > height * 0.65) {
        botR += r; botG += g; botB += b; botN++;
      }

      if (g > r + 18 && g > b + 12) greenN++;
      if (b > r + 20 && b > g + 10) blueN++;
      if (r < 48 && g < 48 && b < 58) darkN++;

      // Simple local horizontal edge check
      if (x + step < width) {
        const j = (y * width + (x + step)) * 4;
        const diff = Math.abs(r - rgba[j]) + Math.abs(g - rgba[j + 1]) + Math.abs(b - rgba[j + 2]);
        if (diff > 110) edgeHits++;
      }

      const qKey = `${r >> 5},${g >> 5},${b >> 5}`;
      quantized.set(qKey, (quantized.get(qKey) ?? 0) + 1);

      const bKey = ((r >> 6) << 4) | ((g >> 6) << 2) | (b >> 6);
      const entry = colorBuckets.get(bKey) ?? { r: 0, g: 0, b: 0, n: 0 };
      entry.r += r; entry.g += g; entry.b += b; entry.n += 1;
      colorBuckets.set(bKey, entry);
    }
  }

  const alphaRatio = transparentCount / Math.max(1, sampled);
  const borderAlphaRatio = borderTransparent / Math.max(1, borderSampled);
  const edgeDensity = edgeHits / Math.max(1, sampled);
  const uniqueColorSample = quantized.size;
  const aspect = width / Math.max(1, height);
  const greenRatio = greenN / Math.max(1, sampled - transparentCount);
  const blueRatio = blueN / Math.max(1, sampled - transparentCount);
  const darkRatio = darkN / Math.max(1, sampled - transparentCount);
  const hasSkyBand = topN > 0 && botN > 0 && (topB / topN > topR / topN + 12) && (botG / botN + botR / botN) / 2 > (topB / topN) * 0.45;
  const hasTransparency = alphaRatio > 0.05 || borderAlphaRatio > 0.35;

  const dominantColors = Array.from(colorBuckets.values())
    .sort((a, b) => b.n - a.n)
    .slice(0, 4)
    .map((c) => rgbToHex(c.r / c.n, c.g / c.n, c.b / c.n));

  // Score categories
  const scores = new Map<ImageAssetCategory, { score: number; reasonTh: string }>();
  const bump = (cat: ImageAssetCategory, delta: number, reasonTh: string) => {
    const prev = scores.get(cat) ?? { score: 0.08, reasonTh };
    scores.set(cat, {
      score: Math.min(0.98, prev.score + delta),
      reasonTh: delta > 0.25 ? reasonTh : prev.reasonTh,
    });
  };

  for (const rule of KEYWORD_RULES) {
    if (rule.re.test(fileName)) {
      bump(rule.category, rule.score, rule.reasonTh);
    }
  }

  // Visual heuristics when filename has weak/no cue
  if (hasTransparency && aspect >= 0.65 && aspect <= 1.45) {
    bump('character', 0.28, 'ภาพพื้นหลังโปร่งใส สัดส่วนเหมาะกับ Sprite ตัวละคร/วัตถุ');
    bump('item', 0.2, 'ภาพโปร่งใสขนาดกะทัดรัด');
    bump('monster', 0.16, 'ภาพโปร่งใสอาจเป็นศัตรู/มอนสเตอร์');
  }
  if (aspect >= 2.2 && hasTransparency) {
    bump('animation_ref', 0.46, 'ภาพแนวกว้างมากพร้อมพื้นหลังโปร่งใส คล้าย Sprite Sheet');
  }
  if (aspect >= 1.25 && !hasTransparency) {
    if (hasSkyBand || greenRatio > 0.22 || blueRatio > 0.18) {
      bump('world_map', 0.34, 'ภาพแนวนอนไม่โปร่งใส มีสัดส่วนสีพื้นดิน/ท้องฟ้า/น้ำ คล้ายฉากหรือแผนที่');
      bump('terrain', 0.22, 'สีธรรมชาติหลายโทนคล้ายภูมิประเทศ');
    } else if (darkRatio > 0.38 && edgeDensity > 0.12) {
      bump('ui', 0.28, 'โทนสีเข้มพร้อมขอบสี่เหลี่ยมคมชัด คล้าย UI/HUD หรือเมนู');
    } else {
      bump('world_map', 0.22, 'สัดส่วนแนวนอนเหมาะกับฉาก/แผนที่เกม');
    }
  }
  if (Math.abs(aspect - 1) < 0.18 && !hasTransparency && edgeDensity < 0.24) {
    bump('texture', 0.18, 'ภาพสี่เหลี่ยมจัตุรัสทึบ เหมาะกับเท็กซ์เจอร์หรือไทล์');
  }
  if (aspect < 0.8 && hasTransparency) {
    bump('character', 0.24, 'สัดส่วนแนวตั้งโปร่งใส คล้ายตัวละคร');
    bump('building', 0.18, 'สัดส่วนแนวตั้ง คล้ายอาคารหรือต้นไม้');
  }

  const topCandidates: ClassifiedImageCandidate[] = Array.from(scores.entries())
    .sort((a, b) => b[1].score - a[1].score)
    .slice(0, 4)
    .map(([category, v]) => ({
      category,
      confidence: Number(Math.min(0.99, Math.max(0.15, v.score)).toFixed(2)),
      reasonTh: v.reasonTh,
    }));

  if (topCandidates.length === 0) {
    topCandidates.push({
      category: 'world_map',
      confidence: 0.35,
      reasonTh: 'ไม่พบคำใบ้ชื่อไฟล์ชัดเจน ใช้ค่าเริ่มต้นเป็นแผนที่โลก/ฉากหลัก (แก้ไขได้)',
    });
  }

  const chosen = hintCategory ? hintCategory : topCandidates[0].category;
  const chosenConf = hintCategory ? 1 : topCandidates[0].confidence;

  // Style detection
  let style: ImageStyleProfile = 'cartoon';
  const lower = fileName.toLowerCase();
  if (chosen === 'ui') {
    style = 'ui_screen';
  } else if (/pixel|8bit|16bit|rpgmaker|retro|พิกเซล/.test(lower) || (uniqueColorSample <= 24 && Math.max(width, height) <= 320)) {
    style = 'pixel_art';
  } else if (/iso|isometric|2\.5d|ไอโซ/.test(lower)) {
    style = 'isometric';
  } else if (/platformer|side|scroller|2d/.test(lower)) {
    style = 'side_view';
  } else if (/top[_\-\s]?down|overhead|bird/.test(lower)) {
    style = 'top_down';
  } else if (/anime|manga|อนิเมะ/.test(lower)) {
    style = 'anime';
  } else if (/sketch|draw|hand|วาด/.test(lower)) {
    style = 'hand_drawn';
  } else if (/photo|real|3d|city|valley|modern|จริง/.test(lower) || uniqueColorSample >= 120) {
    style = 'realistic';
  }

  // Recommended dimension
  let recommendedDimension: GameDimension = '2D';
  if (/3d|valley|mountain|modern[_\-\s]?city|city|race|racing|car|skyscraper/.test(lower)) {
    recommendedDimension = '3D';
  } else if (/2\.5d|iso|isometric|dungeon|fantasy[_\-\s]?village/.test(lower)) {
    recommendedDimension = '2.5D';
  } else if (style === 'isometric') {
    recommendedDimension = '2.5D';
  } else if (style === 'realistic' && (chosen === 'world_map' || chosen === 'terrain' || chosen === 'vehicle' || chosen === 'building')) {
    recommendedDimension = '3D';
  }

  const { angle: viewAngle, baseKey } = detectMultiViewAngle(fileName);
  const assumptionsTh: string[] = [];
  if (!hintCategory && chosenConf < 0.65) {
    assumptionsTh.push(`ความมั่นใจปานกลาง (${Math.round(chosenConf * 100)}%) — สามารถเปลี่ยนหมวดหมู่ได้ก่อนสร้างเกม`);
  }
  if (hasTransparency) {
    assumptionsTh.push('ตรวจพบพื้นหลังโปร่งใส (Alpha) พร้อมใช้งานเป็น Sprite 2D/2.5D ทันที');
  }
  if (viewAngle !== 'single') {
    assumptionsTh.push(`จัดกลุ่มมุมมองหลายด้าน (${viewAngle}) ในกลุ่ม "${baseKey}"`);
  }

  return {
    id: idOverride ?? `img_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
    fileName,
    mimeType,
    width,
    height,
    sizeBytes,
    category: chosen,
    confidence: chosenConf,
    userOverridden: Boolean(hintCategory),
    topCandidates,
    style,
    recommendedDimension,
    viewAngle,
    groupKey: baseKey,
    hasTransparency,
    alphaRatio: Number(alphaRatio.toFixed(3)),
    edgeDensity: Number(edgeDensity.toFixed(3)),
    uniqueColorSample,
    dominantColors: dominantColors.length ? dominantColors : ['#334155'],
    assumptionsTh,
  };
}

export function groupMultiViewImages(items: ClassifiedImageRecord[]): MultiViewGroup[] {
  const map = new Map<string, ClassifiedImageRecord[]>();
  for (const item of items) {
    const key = item.groupKey || item.id;
    const arr = map.get(key) ?? [];
    arr.push(item);
    map.set(key, arr);
  }
  return Array.from(map.entries()).map(([groupKey, list]) => {
    const primary = list[0];
    const hasMultiView = list.length > 1;
    return {
      groupKey,
      primaryCategory: primary.category,
      views: list.map((i) => ({
        imageId: i.id,
        fileName: i.fileName,
        viewAngle: i.viewAngle,
      })),
      hasMultiView,
      recommendedUseTh: hasMultiView
        ? `ใช้ข้อมูลหลายมุม (${list.length} ภาพ) เพื่อสร้างวัตถุ/อาคาร 3D หรือ Sprite หลายทิศทาง`
        : 'ใช้ภาพเดี่ยวพร้อมระบุส่วนที่ AI ประมาณการอย่างโปร่งใส',
    };
  });
}
