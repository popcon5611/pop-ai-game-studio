import {
  Environment3D,
  GameProject,
  SceneDefinition,
  SceneEntity,
  Terrain3D,
  WorldAtmosphere,
  makeStableId,
} from '../schema/projectSchema.js';

export type ImageWorldMode = '2D' | '2.5D' | '3D';
export type ImageStyleHint =
  | 'auto'
  | 'drawing'
  | 'photo'
  | 'pixel_art'
  | 'anime'
  | 'map'
  | 'topdown'
  | 'isometric'
  | 'ai_art';

export type SemanticCellClass =
  | 'ground'
  | 'road'
  | 'water'
  | 'tree'
  | 'building'
  | 'mountain'
  | 'interactive';

export interface RgbaImageGrid {
  width: number;
  height: number;
  rgba: Uint8Array;
}

export interface ColorClassificationRule {
  hexColor: string;
  targetClass: SemanticCellClass;
  tolerance?: number; // 0..150 RGB euclidean distance
}

export interface ImageClusterObject {
  id: string;
  cls: SemanticCellClass;
  minCol: number;
  maxCol: number;
  minRow: number;
  maxRow: number;
  centroidCol: number;
  centroidRow: number;
  cellCount: number;
  avgDepth: number;
  matched2dAssetUrl: string;
  matched3dModelUrl: string;
  matched3dAssetId: string;
}

export interface StuckZoneWarning {
  col: number;
  row: number;
  reasonTh: string;
}

export interface ExtractedLightingInfo {
  timeOfDay: 'dawn' | 'day' | 'sunset' | 'night';
  weather: 'clear' | 'rain' | 'snow' | 'mist';
  ambientHex: string;
  skyHex: string;
  horizonHex: string;
  sunHex: string;
  sunIntensity: number;
}

export interface ImageWorldAnalysisResult {
  cols: number;
  rows: number;
  sourceWidth: number;
  sourceHeight: number;
  detectedStyle: ImageStyleHint;
  lighting: ExtractedLightingInfo;
  classes: SemanticCellClass[];
  walkable: boolean[];
  depthMap: number[];
  clusters: ImageClusterObject[];
  spawnCell: { col: number; row: number };
  goalCell: { col: number; row: number };
  pathCells: Array<{ col: number; row: number }>;
  stuckZones: StuckZoneWarning[];
  walkableRatio: number;
  classCounts: Record<SemanticCellClass, number>;
  confidenceScore: number;
  processingMs: number;
  multiViewCount: number;
}

export interface ImageAnalyzeOptions {
  cols?: number;
  rows?: number;
  styleHint?: ImageStyleHint;
  extraViewGrids?: RgbaImageGrid[];
  colorRules?: ColorClassificationRule[];
}

export interface BuildPlayableWorldOptions {
  mode: ImageWorldMode;
  sourceImageUrl: string;
  worldWidth?: number;
  worldHeight?: number;
  terrainSize3d?: number;
  terrainHeightScale?: number;
  preserveBackground2d?: boolean;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [128, 128, 128];
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

function sampleCellRgba(grid: RgbaImageGrid, col: number, row: number, cols: number, rows: number): [number, number, number, number] {
  const sx = Math.min(grid.width - 1, Math.max(0, Math.floor(((col + 0.5) / cols) * grid.width)));
  const sy = Math.min(grid.height - 1, Math.max(0, Math.floor(((row + 0.5) / rows) * grid.height)));
  const idx = (sy * grid.width + sx) * 4;
  return [
    grid.rgba[idx] ?? 0,
    grid.rgba[idx + 1] ?? 0,
    grid.rgba[idx + 2] ?? 0,
    grid.rgba[idx + 3] ?? 255,
  ];
}

function classifyPixel(
  r: number,
  g: number,
  b: number,
  rowNorm: number,
  edgeStrength: number,
  colorRules?: ColorClassificationRule[]
): SemanticCellClass {
  if (colorRules && colorRules.length > 0) {
    for (const rule of colorRules) {
      const [rr, rg, rb] = hexToRgb(rule.hexColor);
      const dist = Math.hypot(r - rr, g - rg, b - rb);
      if (dist <= (rule.tolerance ?? 55)) {
        return rule.targetClass;
      }
    }
  }

  const { h, s, v } = rgbToHsv(r, g, b);

  // Bright gold/yellow/magenta high-saturation -> interactive crystal/coin/beacon
  if (s >= 0.55 && v >= 0.65 && ((h >= 40 && h <= 62) || (h >= 285 && h <= 335))) {
    return 'interactive';
  }

  // Blue / Cyan -> Water
  if (h >= 180 && h <= 245 && s >= 0.25 && v >= 0.22 && b > r + 15) {
    return 'water';
  }

  // Dark/deep green or high-edge green -> Tree / Foliage obstacle
  if (h >= 80 && h <= 165 && s >= 0.28 && (v < 0.45 || edgeStrength > 0.22)) {
    return 'tree';
  }

  // Bright or soft green -> Grass / Ground
  if (h >= 65 && h <= 165 && s >= 0.16 && v >= 0.32) {
    return 'ground';
  }

  // Warm tan / brown / ochre with low edge -> Road / Path
  if (h >= 18 && h <= 52 && s >= 0.15 && s <= 0.68 && v >= 0.38 && edgeStrength < 0.25) {
    return 'road';
  }

  // High-contrast neutral/warm-roof/brick -> Building or Mountain
  if (v < 0.28 || (s < 0.2 && v > 0.72 && rowNorm < 0.45)) {
    return rowNorm < 0.35 ? 'mountain' : 'building';
  }
  if ((h < 22 || h > 340) && s >= 0.25 && edgeStrength > 0.16) {
    return 'building';
  }
  if (s < 0.22 && edgeStrength >= 0.18) {
    return rowNorm < 0.42 ? 'mountain' : 'building';
  }

  // Light neutral flat floor -> road/stone path
  if (s < 0.18 && v >= 0.42 && v <= 0.78) {
    return 'road';
  }

  return 'ground';
}

function isWalkableClass(cls: SemanticCellClass): boolean {
  return cls === 'ground' || cls === 'road' || cls === 'interactive';
}

function refineCluster3dAsset(
  cl: ImageClusterObject,
  lighting: ExtractedLightingInfo,
  index: number
): { assetId: string; modelUrl: string; scale: number } {
  const scale = Number(Math.max(0.85, Math.min(1.85, 0.75 + Math.sqrt(cl.cellCount) * 0.22)).toFixed(2));
  const spanW = cl.maxCol - cl.minCol + 1;
  const spanH = cl.maxRow - cl.minRow + 1;
  const isSquareish = Math.abs(spanW - spanH) <= 1;

  if (cl.cls === 'building') {
    if (cl.cellCount >= 9) return { assetId: 'ast3d_fantasy_cottage', modelUrl: '/builtin-models/fantasy_cottage.glb', scale };
    if (cl.cellCount >= 4) return { assetId: 'ast3d_market_shop', modelUrl: '/builtin-models/market_shop_stall.glb', scale };
    if (lighting.timeOfDay === 'night' || lighting.timeOfDay === 'sunset') {
      return { assetId: 'ast3d_street_lantern', modelUrl: '/builtin-models/street_lantern_3d.glb', scale };
    }
    return isSquareish
      ? { assetId: 'ast3d_stone_well', modelUrl: '/builtin-models/stone_well_3d.glb', scale }
      : { assetId: 'ast3d_wooden_barrel', modelUrl: '/builtin-models/wooden_barrel_3d.glb', scale };
  }
  if (cl.cls === 'tree') {
    return lighting.timeOfDay === 'night' || lighting.weather === 'mist' || cl.avgDepth > 0.68
      ? { assetId: 'ast3d_pine_tree', modelUrl: '/builtin-models/pine_tree_3d.glb', scale }
      : { assetId: 'ast3d_oak_tree', modelUrl: '/builtin-models/oak_tree_3d.glb', scale };
  }
  if (cl.cls === 'mountain') {
    return cl.cellCount >= 5
      ? { assetId: 'ast3d_mountain_peak', modelUrl: '/builtin-models/mountain_peak_3d.glb', scale }
      : { assetId: 'ast3d_mossy_boulder', modelUrl: '/builtin-models/mossy_boulder_3d.glb', scale };
  }
  if (cl.cls === 'interactive') {
    const picks = [
      { assetId: 'ast3d_crystal_gold', modelUrl: '/builtin-models/crystal_cluster_gold.glb' },
      { assetId: 'ast3d_crystal_cyan', modelUrl: '/builtin-models/crystal_cluster_cyan.glb' },
      { assetId: 'ast3d_treasure_chest', modelUrl: '/builtin-models/treasure_chest_3d.glb' },
    ];
    const p = picks[index % picks.length];
    return { ...p, scale: Math.min(1.25, scale) };
  }
  return { assetId: cl.matched3dAssetId, modelUrl: cl.matched3dModelUrl, scale };
}

function getAssetsForClass(cls: SemanticCellClass): { asset2d: string; asset3d: string; asset3dId: string } {
  switch (cls) {
    case 'tree':
      return {
        asset2d: '/builtin-assets/fantasy_tree.png',
        asset3d: '/builtin-models/oak_tree_3d.glb',
        asset3dId: 'ast3d_oak_tree',
      };
    case 'building':
      return {
        asset2d: '/builtin-assets/fantasy_house.png',
        asset3d: '/builtin-models/fantasy_cottage.glb',
        asset3dId: 'ast3d_fantasy_cottage',
      };
    case 'mountain':
      return {
        asset2d: '/builtin-assets/fantasy_rock.png',
        asset3d: '/builtin-models/mountain_peak_3d.glb',
        asset3dId: 'ast3d_mountain_peak',
      };
    case 'interactive':
      return {
        asset2d: '/builtin-assets/fantasy_coin_sheet.png',
        asset3d: '/builtin-models/crystal_cluster_gold.glb',
        asset3dId: 'ast3d_crystal_gold',
      };
    case 'water':
      return {
        asset2d: '/builtin-assets/crystal_sky_bg.png',
        asset3d: '/builtin-models/mossy_boulder_3d.glb',
        asset3dId: 'ast3d_mossy_boulder',
      };
    default:
      return {
        asset2d: '/builtin-assets/fantasy_grass_bg.png',
        asset3d: '/builtin-models/mossy_boulder_3d.glb',
        asset3dId: 'ast3d_mossy_boulder',
      };
  }
}

export function analyzeRgbaImageGrid(
  primaryGrid: RgbaImageGrid,
  options: ImageAnalyzeOptions = {}
): ImageWorldAnalysisResult {
  const start = Date.now();
  const cols = Math.min(Math.max(options.cols ?? 24, 8), 48);
  const rows = Math.min(Math.max(options.rows ?? 16, 8), 36);
  const total = cols * rows;

  const rgbSamples: Array<[number, number, number]> = new Array(total);
  const lumSamples = new Float32Array(total);

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let topR = 0;
  let topG = 0;
  let topB = 0;
  let topCount = 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const [red, green, blue] = sampleCellRgba(primaryGrid, c, r, cols, rows);
      rgbSamples[idx] = [red, green, blue];
      const lum = (0.299 * red + 0.587 * green + 0.114 * blue) / 255;
      lumSamples[idx] = lum;
      sumR += red;
      sumG += green;
      sumB += blue;
      if (r < Math.max(2, Math.floor(rows * 0.2))) {
        topR += red;
        topG += green;
        topB += blue;
        topCount++;
      }
    }
  }

  // Edge strength & semantic classification + multi-cue depth estimation
  const classes: SemanticCellClass[] = new Array(total);
  const walkable: boolean[] = new Array(total);
  const depthMap: number[] = new Array(total);
  const classCounts: Record<SemanticCellClass, number> = {
    ground: 0,
    road: 0,
    water: 0,
    tree: 0,
    building: 0,
    mountain: 0,
    interactive: 0,
  };

  for (let r = 0; r < rows; r++) {
    const rowNorm = r / Math.max(1, rows - 1);
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const [red, green, blue] = rgbSamples[idx];
      const lC = lumSamples[idx];
      const lR = c + 1 < cols ? lumSamples[idx + 1] : lC;
      const lD = r + 1 < rows ? lumSamples[idx + cols] : lC;
      const edge = Math.min(1, Math.abs(lC - lR) + Math.abs(lC - lD));

      const cls = classifyPixel(red, green, blue, rowNorm, edge, options.colorRules);
      classes[idx] = cls;
      classCounts[cls]++;
      walkable[idx] = isWalkableClass(cls);

      // Multi-cue depth estimation (0..1): perspective + semantic height + optional extra view fusion
      let baseDepth = (1 - rowNorm) * 0.35 + (1 - lC) * 0.15;
      if (cls === 'water') baseDepth = 0.08;
      else if (cls === 'ground' || cls === 'road') baseDepth = 0.22 + (1 - rowNorm) * 0.15;
      else if (cls === 'tree') baseDepth = 0.55 + edge * 0.2;
      else if (cls === 'building') baseDepth = 0.65 + edge * 0.2;
      else if (cls === 'mountain') baseDepth = 0.82 + (1 - rowNorm) * 0.15;

      if (options.extraViewGrids && options.extraViewGrids.length > 0) {
        let extraAccum = 0;
        for (const eg of options.extraViewGrids) {
          const [er, egc, eb] = sampleCellRgba(eg, c, r, cols, rows);
          const eLum = (0.299 * er + 0.587 * egc + 0.114 * eb) / 255;
          extraAccum += 1 - Math.abs(eLum - lC);
        }
        const multiCue = extraAccum / options.extraViewGrids.length;
        baseDepth = baseDepth * 0.75 + multiCue * 0.25;
      }

      depthMap[idx] = Number(Math.max(0.02, Math.min(1, baseDepth)).toFixed(3));
    }
  }

  // 3x3 majority-filter smoothing to remove single-cell shadow/noise speckles (preserves interactive items)
  const smoothed = [...classes];
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      const idx = r * cols + c;
      if (classes[idx] === 'interactive') continue;
      const tally = new Map<SemanticCellClass, number>();
      let bestCls = classes[idx];
      let bestCount = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nc = classes[(r + dr) * cols + (c + dc)];
          if (nc === 'interactive') continue;
          const cnt = (tally.get(nc) ?? 0) + 1;
          tally.set(nc, cnt);
          if (cnt > bestCount) {
            bestCount = cnt;
            bestCls = nc;
          }
        }
      }
      if (bestCount >= 5 && bestCls !== classes[idx]) {
        smoothed[idx] = bestCls;
      }
    }
  }
  for (let i = 0; i < total; i++) {
    classes[i] = smoothed[i];
    walkable[i] = isWalkableClass(smoothed[i]);
  }
  for (const k of Object.keys(classCounts) as SemanticCellClass[]) classCounts[k] = 0;
  for (const cls of classes) classCounts[cls]++;

  // Ensure at least a playable open corridor if image was overwhelmingly dark/solid
  let walkableCount = walkable.filter(Boolean).length;
  if (walkableCount < Math.max(8, Math.floor(total * 0.15))) {
    const midRow = Math.floor(rows * 0.6);
    for (let c = 1; c < cols - 1; c++) {
      for (let dr = -1; dr <= 1; dr++) {
        const rr = Math.min(rows - 1, Math.max(0, midRow + dr));
        const idx = rr * cols + c;
        if (!walkable[idx]) {
          walkable[idx] = true;
          classes[idx] = 'road';
          classCounts.road++;
          walkableCount++;
        }
      }
    }
  }

  // Connected-component clustering for non-ground obstacles & interactives
  const visited = new Uint8Array(total);
  const clusters: ImageClusterObject[] = [];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const startIdx = r * cols + c;
      const cls = classes[startIdx];
      if (visited[startIdx] || cls === 'ground' || cls === 'road') continue;

      const queue: number[] = [startIdx];
      visited[startIdx] = 1;
      let minCol = c;
      let maxCol = c;
      let minRow = r;
      let maxRow = r;
      let sumCol = 0;
      let sumRow = 0;
      let sumDepth = 0;
      let count = 0;

      while (queue.length > 0) {
        const cur = queue.shift()!;
        const cr = Math.floor(cur / cols);
        const cc = cur % cols;
        minCol = Math.min(minCol, cc);
        maxCol = Math.max(maxCol, cc);
        minRow = Math.min(minRow, cr);
        maxRow = Math.max(maxRow, cr);
        sumCol += cc;
        sumRow += cr;
        sumDepth += depthMap[cur];
        count++;

        for (const [dc, dr] of dirs) {
          const nc = cc + dc;
          const nr = cr + dr;
          if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
          const nIdx = nr * cols + nc;
          if (!visited[nIdx] && classes[nIdx] === cls) {
            visited[nIdx] = 1;
            queue.push(nIdx);
          }
        }
      }

      const assets = getAssetsForClass(cls);
      clusters.push({
        id: makeStableId('clu'),
        cls,
        minCol,
        maxCol,
        minRow,
        maxRow,
        centroidCol: Number((sumCol / count).toFixed(2)),
        centroidRow: Number((sumRow / count).toFixed(2)),
        cellCount: count,
        avgDepth: Number((sumDepth / count).toFixed(3)),
        matched2dAssetUrl: assets.asset2d,
        matched3dModelUrl: assets.asset3d,
        matched3dAssetId: assets.asset3dId,
      });
    }
  }

  // Pick open Spawn cell near lower-left / center and BFS to find farthest Goal cell
  let spawnIdx = -1;
  let bestSpawnScore = -1e9;
  for (let r = Math.floor(rows * 0.35); r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      if (!walkable[idx]) continue;
      let neighbors = 0;
      for (const [dc, dr] of dirs) {
        const nc = c + dc;
        const nr = r + dr;
        if (nc >= 0 && nc < cols && nr >= 0 && nr < rows && walkable[nr * cols + nc]) neighbors++;
      }
      const score = neighbors * 10 + (r / rows) * 4 - (c / cols) * 2;
      if (score > bestSpawnScore) {
        bestSpawnScore = score;
        spawnIdx = idx;
      }
    }
  }
  if (spawnIdx === -1) {
    spawnIdx = walkable.findIndex(Boolean);
    if (spawnIdx === -1) spawnIdx = 0;
  }

  // BFS for Navigation & Pathfinding + Stuck Zone detection
  const dist = new Int32Array(total).fill(-1);
  const parent = new Int32Array(total).fill(-1);
  const bfsQueue: number[] = [spawnIdx];
  dist[spawnIdx] = 0;
  let farthestIdx = spawnIdx;

  while (bfsQueue.length > 0) {
    const cur = bfsQueue.shift()!;
    if (dist[cur] > dist[farthestIdx]) farthestIdx = cur;
    const cr = Math.floor(cur / cols);
    const cc = cur % cols;
    for (const [dc, dr] of dirs) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const nIdx = nr * cols + nc;
      if (walkable[nIdx] && dist[nIdx] === -1) {
        dist[nIdx] = dist[cur] + 1;
        parent[nIdx] = cur;
        bfsQueue.push(nIdx);
      }
    }
  }

  const pathCells: Array<{ col: number; row: number }> = [];
  let cursor = farthestIdx;
  while (cursor !== -1) {
    pathCells.unshift({ col: cursor % cols, row: Math.floor(cursor / cols) });
    cursor = parent[cursor];
  }

  const stuckZones: StuckZoneWarning[] = [];
  for (let i = 0; i < total; i++) {
    if (walkable[i] && dist[i] === -1 && stuckZones.length < 12) {
      stuckZones.push({
        col: i % cols,
        row: Math.floor(i / cols),
        reasonTh: 'พื้นที่เดินถูกปิดล้อม ไม่สามารถเดินจากจุดเกิดมาถึงได้',
      });
    }
  }

  // Lighting extraction from top band & average brightness
  const avgLum = (0.299 * (sumR / total) + 0.587 * (sumG / total) + 0.114 * (sumB / total)) / 255;
  const avgTopR = topCount > 0 ? topR / topCount : 100;
  const avgTopG = topCount > 0 ? topG / topCount : 140;
  const avgTopB = topCount > 0 ? topB / topCount : 200;

  let timeOfDay: ExtractedLightingInfo['timeOfDay'] = 'day';
  if (avgLum < 0.28) timeOfDay = 'night';
  else if (avgTopR > avgTopB + 30 && avgLum < 0.55) timeOfDay = 'sunset';
  else if (avgLum > 0.45 && avgTopR > 160 && avgTopG > 140) timeOfDay = 'dawn';

  const weather: ExtractedLightingInfo['weather'] =
    classCounts.water > total * 0.25 && avgLum < 0.42 ? 'rain' : avgLum > 0.78 ? 'mist' : 'clear';

  const detectedStyle: ImageStyleHint =
    options.styleHint && options.styleHint !== 'auto'
      ? options.styleHint
      : primaryGrid.width <= 128
        ? 'pixel_art'
        : 'topdown';

  const walkableRatio = Number((walkableCount / total).toFixed(3));
  const reachRatio = walkableCount > 0 ? pathCells.length / Math.max(1, walkableCount) : 0;
  const confidenceScore = Number(
    Math.min(0.98, Math.max(0.45, 0.55 + (clusters.length > 0 ? 0.18 : 0) + (reachRatio > 0 ? 0.18 : 0))).toFixed(2)
  );

  return {
    cols,
    rows,
    sourceWidth: primaryGrid.width,
    sourceHeight: primaryGrid.height,
    detectedStyle,
    lighting: {
      timeOfDay,
      weather,
      ambientHex: rgbToHex(sumR / total, sumG / total, sumB / total),
      skyHex: rgbToHex(avgTopR, avgTopG, avgTopB),
      horizonHex: rgbToHex((avgTopR + sumR / total) * 0.5, (avgTopG + sumG / total) * 0.5, (avgTopB + sumB / total) * 0.5),
      sunHex: timeOfDay === 'sunset' ? '#FDBA74' : timeOfDay === 'night' ? '#93C5FD' : '#FEF3C7',
      sunIntensity: timeOfDay === 'night' ? 0.55 : timeOfDay === 'sunset' ? 1.1 : 1.4,
    },
    classes,
    walkable,
    depthMap,
    clusters,
    spawnCell: { col: spawnIdx % cols, row: Math.floor(spawnIdx / cols) },
    goalCell: { col: farthestIdx % cols, row: Math.floor(farthestIdx / cols) },
    pathCells,
    stuckZones,
    walkableRatio,
    classCounts,
    confidenceScore,
    processingMs: Math.max(1, Date.now() - start),
    multiViewCount: 1 + (options.extraViewGrids?.length ?? 0),
  };
}

export function applyManualGridEdit(
  analysis: ImageWorldAnalysisResult,
  edits: Array<{ col: number; row: number; walkable?: boolean; cls?: SemanticCellClass; depthDelta?: number }>
): ImageWorldAnalysisResult {
  const next = structuredClone(analysis);
  for (const ed of edits) {
    if (ed.col < 0 || ed.col >= next.cols || ed.row < 0 || ed.row >= next.rows) continue;
    const idx = ed.row * next.cols + ed.col;
    if (ed.cls) {
      next.classes[idx] = ed.cls;
      next.walkable[idx] = isWalkableClass(ed.cls);
    }
    if (typeof ed.walkable === 'boolean') {
      next.walkable[idx] = ed.walkable;
    }
    if (typeof ed.depthDelta === 'number') {
      next.depthMap[idx] = Number(Math.max(0.02, Math.min(1, next.depthMap[idx] + ed.depthDelta)).toFixed(3));
    }
  }
  const walkCount = next.walkable.filter(Boolean).length;
  next.walkableRatio = Number((walkCount / Math.max(1, next.walkable.length)).toFixed(3));
  return next;
}

function buildTerrain3DFromDepthMap(analysis: ImageWorldAnalysisResult, terrainSize = 64, heightScale = 8): Terrain3D {
  const segments = 24;
  const heights: number[] = [];
  for (let row = 0; row <= segments; row++) {
    const ar = Math.min(analysis.rows - 1, Math.round((row / segments) * (analysis.rows - 1)));
    for (let col = 0; col <= segments; col++) {
      const ac = Math.min(analysis.cols - 1, Math.round((col / segments) * (analysis.cols - 1)));
      const idx = ar * analysis.cols + ac;
      const cls = analysis.classes[idx];
      let h = (analysis.depthMap[idx] - 0.25) * heightScale;
      if (cls === 'water') h = -1.2;
      else if (cls === 'ground' || cls === 'road') h = Math.max(-0.2, Math.min(1.4, h * 0.25));
      else if (cls === 'mountain') h = Math.max(2.5, h * 1.15);
      heights.push(Number(h.toFixed(2)));
    }
  }
  return {
    size: terrainSize,
    segments,
    heights,
    baseColor: analysis.lighting.timeOfDay === 'night' ? '#1E3A5F' : '#2E5945',
    peakColor: analysis.lighting.skyHex,
    seed: analysis.sourceWidth * 31 + analysis.sourceHeight,
  };
}

export function buildPlayableSceneFromImageAnalysis(
  baseScene: SceneDefinition,
  analysis: ImageWorldAnalysisResult,
  options: BuildPlayableWorldOptions
): SceneDefinition {
  const worldWidth = options.worldWidth ?? 1280;
  const worldHeight = options.worldHeight ?? 768;
  const cellW = worldWidth / analysis.cols;
  const cellH = worldHeight / analysis.rows;

  const atmosphere: WorldAtmosphere = {
    timeOfDay: analysis.lighting.timeOfDay,
    weather: analysis.lighting.weather,
    weatherIntensity: analysis.lighting.weather === 'clear' ? 0 : 0.45,
  };

  if (options.mode === '3D') {
    const terrainSize = options.terrainSize3d ?? 64;
    const terrain3d = buildTerrain3DFromDepthMap(analysis, terrainSize, options.terrainHeightScale ?? 4.2);
    if (options.sourceImageUrl) {
      terrain3d.albedoTextureUrl = options.sourceImageUrl;
    }
    const entities: SceneEntity[] = [];

    const to3DCoord = (col: number, row: number) => {
      const x = Number((((col + 0.5) / analysis.cols - 0.5) * terrainSize * 0.85).toFixed(2));
      const z = Number((((row + 0.5) / analysis.rows - 0.5) * terrainSize * 0.85).toFixed(2));
      const tCol = Math.min(terrain3d.segments, Math.round((col / analysis.cols) * terrain3d.segments));
      const tRow = Math.min(terrain3d.segments, Math.round((row / analysis.rows) * terrain3d.segments));
      const y = terrain3d.heights[tRow * (terrain3d.segments + 1) + tCol] ?? 0;
      return { x, y, z };
    };

    const spawn3d = to3DCoord(analysis.spawnCell.col, analysis.spawnCell.row);
    entities.push({
      id: makeStableId('ent'),
      name: 'Player_Hero_3D',
      kind: 'player',
      tag: 'Player',
      visible: true,
      locked: false,
      color: '#22D3EE',
      position: { x: spawn3d.x, y: spawn3d.y + 1.4, z: spawn3d.z },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      width: 1,
      height: 1,
      zIndex: 30,
      groupId: null,
      parentId: null,
      components: {
        meshRenderer: { assetId: 'ast3d_hero_adventurer', modelUrl: '/builtin-models/hero_adventurer_3d.glb', castShadow: true, receiveShadow: false },
        material3d: { color: '#22D3EE', metalness: 0.2, roughness: 0.5, emissive: '#000000', emissiveIntensity: 0, opacity: 1 },
        collider3d: { shape: 'capsule', isTrigger: false, size: { x: 0.9, y: 1.8, z: 0.9 }, radius: 0.45, height: 1.8 },
        rigidbody3d: { bodyType: 'dynamic', mass: 1, useGravity: true, friction: 0.5, restitution: 0.05, lockRotations: true },
        characterController3d: { moveSpeed: 6.8, runMultiplier: 1.5, jumpForce: 7.5, cameraMode: 'third_person', interactRange: 3.5 },
        health: { current: 5, max: 5, invulnerableMs: 1000 },
        score: { initialScore: 0, labelTh: 'คะแนน' },
      },
      properties: { source: 'image-to-world-3d' },
    });

    // Place real 3D GLB assets for detected clusters (capped at 28 for GTX 1060 60 FPS)
    const solidOrInteractive = analysis.clusters.filter((cl) => cl.cls !== 'water').slice(0, 28);
    let interactiveIdx = 0;
    for (const cl of solidOrInteractive) {
      const pos = to3DCoord(cl.centroidCol, cl.centroidRow);
      const isInteractive = cl.cls === 'interactive';
      const refined = refineCluster3dAsset(cl, analysis.lighting, isInteractive ? interactiveIdx++ : 0);
      entities.push({
        id: makeStableId('ent'),
        name: `I2W_${cl.cls}_${cl.id.slice(-4)}`,
        kind: isInteractive ? 'coin' : 'prop',
        tag: 'ImageToWorld3D',
        visible: true,
        locked: false,
        color: isInteractive ? '#FBBF24' : '#22C55E',
        position: { x: pos.x, y: isInteractive ? pos.y + 0.7 : pos.y, z: pos.z },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: refined.scale, y: refined.scale, z: refined.scale },
        width: 1,
        height: 1,
        zIndex: 10,
        groupId: null,
        parentId: null,
        components: {
          meshRenderer: { assetId: refined.assetId, modelUrl: refined.modelUrl, castShadow: true, receiveShadow: true },
          material3d: { color: '#FFFFFF', metalness: 0.15, roughness: 0.7, emissive: isInteractive ? '#F59E0B' : '#000000', emissiveIntensity: isInteractive ? 0.35 : 0, opacity: 1 },
          ...(isInteractive
            ? {
                collider3d: { shape: 'sphere', isTrigger: true, size: { x: 1.5, y: 1.5, z: 1.5 }, radius: 0.9, height: 1.2 },
                collectible: { points: 25, healAmount: 0, requiredForWin: false },
              }
            : {
                collider3d: { shape: 'box', isTrigger: false, size: { x: 2.2 * refined.scale, y: 2.8 * refined.scale, z: 2.2 * refined.scale }, radius: 1, height: 2 },
                rigidbody3d: { bodyType: 'static', mass: 1, useGravity: false, friction: 0.8, restitution: 0, lockRotations: true },
              }),
        },
        properties: { semanticClass: cl.cls, avgDepth: cl.avgDepth, autoScale: refined.scale },
      });
    }

    const goal3d = to3DCoord(analysis.goalCell.col, analysis.goalCell.row);
    entities.push({
      id: makeStableId('ent'),
      name: 'Goal_Portal_3D',
      kind: 'trigger_zone',
      tag: 'Goal',
      visible: true,
      locked: false,
      color: '#A855F7',
      position: { x: goal3d.x, y: goal3d.y + 0.5, z: goal3d.z },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      width: 2,
      height: 2,
      zIndex: 20,
      groupId: null,
      parentId: null,
      components: {
        meshRenderer: { assetId: 'ast3d_victory_portal', modelUrl: '/builtin-models/victory_portal_arch.glb', castShadow: true, receiveShadow: true },
        collider3d: { shape: 'box', isTrigger: true, size: { x: 2.6, y: 3, z: 2.6 }, radius: 1.3, height: 3 },
        winCondition: { rule: 'reach_trigger', targetScore: 0, winMessageTh: 'สำรวจโลก 3D จากภาพสำเร็จ!' },
      },
      properties: { source: 'image-to-world-3d' },
    });

    const environment3d: Environment3D = {
      skyColor: analysis.lighting.skyHex,
      horizonColor: analysis.lighting.horizonHex,
      fogEnabled: true,
      fogColor: analysis.lighting.horizonHex,
      fogNear: 24,
      fogFar: 110,
      ambientColor: analysis.lighting.ambientHex,
      ambientIntensity: analysis.lighting.timeOfDay === 'night' ? 0.45 : 0.75,
      sunColor: analysis.lighting.sunHex,
      sunIntensity: analysis.lighting.sunIntensity,
      sunPosition: { x: 24, y: 38, z: 18 },
      shadowsEnabled: true,
      waterEnabled: analysis.classCounts.water > 4,
      waterLevel: -0.6,
    };

    return {
      ...baseScene,
      dimension: '3D',
      worldAtmosphere: atmosphere,
      environment3d,
      terrain3d,
      entities,
    };
  }

  // 2D and 2.5D Playable World Generation
  const entities: SceneEntity[] = [];

  if (options.preserveBackground2d !== false && options.sourceImageUrl) {
    entities.push({
      id: makeStableId('ent'),
      name: 'Source_World_Image',
      kind: 'background',
      tag: 'ImageWorldBackground',
      visible: true,
      locked: true,
      color: '#FFFFFF',
      position: { x: worldWidth / 2, y: worldHeight / 2, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      width: worldWidth,
      height: worldHeight,
      zIndex: 1,
      groupId: null,
      parentId: null,
      components: {
        spriteRenderer: {
          textureUrl: options.sourceImageUrl,
          tint: '#FFFFFF',
          opacity: 1,
          flipX: false,
          flipY: false,
          tileRepeat: false,
          isSpriteSheet: false,
          frameRate: 8,
        },
      },
      properties: { sourceImage: true },
    });
  }

  if (options.mode === '2D') {
    // Merge horizontal runs of non-walkable cells into invisible solid Collision rectangles
    for (let r = 0; r < analysis.rows; r++) {
      let c = 0;
      while (c < analysis.cols) {
        const idx = r * analysis.cols + c;
        if (analysis.walkable[idx]) {
          c++;
          continue;
        }
        const startC = c;
        while (c < analysis.cols && !analysis.walkable[r * analysis.cols + c]) {
          c++;
        }
        const runLen = c - startC;
        const boxW = Math.round(runLen * cellW);
        const boxH = Math.round(cellH);
        entities.push({
          id: makeStableId('ent'),
          name: `Collider_R${r}_C${startC}`,
          kind: 'tile',
          tag: 'AutoCollider',
          visible: true,
          locked: false,
          color: '#EF4444',
          position: { x: Math.round((startC + runLen / 2) * cellW), y: Math.round((r + 0.5) * cellH), z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
          width: boxW,
          height: boxH,
          zIndex: 5,
          groupId: null,
          parentId: null,
          components: {
            collider: { shape: 'box', isTrigger: false, width: boxW, height: boxH },
          },
          properties: { autoGenerated: true },
        });
      }
    }
  } else {
    // 2.5D Mode: Y-Sorted Depth Occluder Props + Isometric coordinate metadata
    for (const cl of analysis.clusters.slice(0, 32)) {
      const px = Math.round((cl.centroidCol + 0.5) * cellW);
      const py = Math.round((cl.centroidRow + 0.5) * cellH);
      const isInteractive = cl.cls === 'interactive';
      const propW = Math.max(40, Math.min(96, Math.round(cellW * 1.4)));
      const propH = Math.max(48, Math.min(112, Math.round(cellH * 1.7)));
      entities.push({
        id: makeStableId('ent'),
        name: `Depth_${cl.cls}_${cl.id.slice(-4)}`,
        kind: isInteractive ? 'coin' : 'prop',
        tag: isInteractive ? 'InteractiveObject' : 'DepthOccluder',
        visible: true,
        locked: false,
        color: '#FFFFFF',
        position: { x: px, y: py, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        width: propW,
        height: propH,
        zIndex: 100 + py,
        groupId: null,
        parentId: null,
        components: {
          spriteRenderer: {
            textureUrl: cl.matched2dAssetUrl,
            tint: '#FFFFFF',
            opacity: 1,
            flipX: false,
            flipY: false,
            tileRepeat: false,
            isSpriteSheet: cl.cls === 'interactive',
            frameWidth: cl.cls === 'interactive' ? 32 : undefined,
            frameHeight: cl.cls === 'interactive' ? 32 : undefined,
            frameRate: 8,
          },
          ...(isInteractive
            ? {
                collider: { shape: 'circle', isTrigger: true, width: 28, height: 28 },
                collectible: { points: 25, healAmount: 0, requiredForWin: false },
              }
            : {
                collider: { shape: 'box', isTrigger: false, width: Math.round(propW * 0.7), height: Math.round(propH * 0.35) },
              }),
        },
        properties: {
          ySort: true,
          depthLayer: Math.round(cl.avgDepth * 10),
          isoX: Number((cl.centroidCol - cl.centroidRow).toFixed(2)),
          isoY: Number(((cl.centroidCol + cl.centroidRow) * 0.5).toFixed(2)),
        },
      });
    }
  }

  // Interactive Collectibles along clusters in 2D
  if (options.mode === '2D') {
    for (const cl of analysis.clusters.filter((c) => c.cls === 'interactive').slice(0, 8)) {
      entities.push({
        id: makeStableId('ent'),
        name: `Crystal_${cl.id.slice(-4)}`,
        kind: 'coin',
        tag: 'InteractiveObject',
        visible: true,
        locked: false,
        color: '#FBBF24',
        position: { x: Math.round((cl.centroidCol + 0.5) * cellW), y: Math.round((cl.centroidRow + 0.5) * cellH), z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        width: 30,
        height: 30,
        zIndex: 25,
        groupId: null,
        parentId: null,
        components: {
          spriteRenderer: {
            textureUrl: '/builtin-assets/fantasy_coin_sheet.png',
            tint: '#FBBF24',
            opacity: 1,
            flipX: false,
            flipY: false,
            tileRepeat: false,
            isSpriteSheet: true,
            frameWidth: 32,
            frameHeight: 32,
            frameRate: 10,
          },
          collider: { shape: 'circle', isTrigger: true, width: 24, height: 24 },
          collectible: { points: 20, healAmount: 0, requiredForWin: false },
        },
        properties: { autoGenerated: true },
      });
    }
  }

  // Player Spawn + Controller (PC & Mobile Touch)
  const spawnX = Math.round((analysis.spawnCell.col + 0.5) * cellW);
  const spawnY = Math.round((analysis.spawnCell.row + 0.5) * cellH);
  entities.push({
    id: makeStableId('ent'),
    name: 'Player_Hero',
    kind: 'player',
    tag: 'Player',
    visible: true,
    locked: false,
    color: '#22D3EE',
    position: { x: spawnX, y: spawnY, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    width: 42,
    height: 42,
    zIndex: options.mode === '2.5D' ? 100 + spawnY : 40,
    groupId: null,
    parentId: null,
    components: {
      spriteRenderer: {
        textureUrl: '/builtin-assets/fantasy_hero_sheet.png',
        tint: '#FFFFFF',
        opacity: 1,
        flipX: false,
        flipY: false,
        tileRepeat: false,
        isSpriteSheet: true,
        frameWidth: 48,
        frameHeight: 48,
        frameRate: 8,
      },
      collider: { shape: 'box', isTrigger: false, width: 26, height: 26 },
      physicsBody: { bodyType: 'dynamic', useGravity: false, bounce: 0, drag: 10, collideWorldBounds: true, patrolDistance: 0, patrolSpeed: 70 },
      playerController: { controlScheme: 'topdown_4way', moveSpeed: 230, runMultiplier: 1.4, jumpForce: 0 },
      cameraFollow: { enabled: true, lerp: 0.16 },
      health: { current: 5, max: 5, invulnerableMs: 1000 },
      score: { initialScore: 0, labelTh: 'คะแนน' },
    },
    properties: { ySort: options.mode === '2.5D', source: 'image-to-world' },
  });

  // Goal Trigger Zone
  const goalX = Math.round((analysis.goalCell.col + 0.5) * cellW);
  const goalY = Math.round((analysis.goalCell.row + 0.5) * cellH);
  entities.push({
    id: makeStableId('ent'),
    name: 'Goal_Portal',
    kind: 'trigger_zone',
    tag: 'Goal',
    visible: true,
    locked: false,
    color: '#A855F7',
    position: { x: goalX, y: goalY, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    width: 48,
    height: 48,
    zIndex: 35,
    groupId: null,
    parentId: null,
    components: {
      spriteRenderer: {
        textureUrl: '/builtin-assets/fantasy_portal.png',
        tint: '#C084FC',
        opacity: 0.92,
        flipX: false,
        flipY: false,
        tileRepeat: false,
        isSpriteSheet: false,
        frameRate: 8,
      },
      collider: { shape: 'circle', isTrigger: true, width: 38, height: 38 },
      winCondition: { rule: 'reach_trigger', targetScore: 0, winMessageTh: 'สำรวจแผนที่จากภาพสำเร็จ!' },
    },
    properties: { source: 'image-to-world' },
  });

  return {
    ...baseScene,
    dimension: options.mode,
    ambientColor: analysis.lighting.ambientHex,
    backgroundColor: '#0B0D17',
    worldWidth,
    worldHeight,
    gravity: 0,
    worldAtmosphere: atmosphere,
    entities,
  };
}

export function expandSceneFromEdges(
  scene: SceneDefinition,
  directions: Array<'north' | 'south' | 'east' | 'west'>,
  marginPx = 320
): SceneDefinition {
  const next = structuredClone(scene);
  if (scene.dimension === '3D') {
    const span = scene.terrain3d?.size ?? 64;
    const offset = span * 0.48;
    const dirOffsets: Record<'north' | 'south' | 'east' | 'west', { x: number; z: number }> = {
      north: { x: 0, z: -offset },
      south: { x: 0, z: offset },
      east: { x: offset, z: 0 },
      west: { x: -offset, z: 0 },
    };
    for (const dir of directions) {
      const d = dirOffsets[dir];
      for (let i = 0; i < 3; i++) {
        next.entities.push({
          id: makeStableId('ent'),
          name: `Extrapolated_${dir}_${i + 1}`,
          kind: 'prop',
          tag: 'ExtrapolatedRegion',
          visible: true,
          locked: false,
          color: '#64748B',
          position: { x: Number((d.x + (i - 1) * 6).toFixed(2)), y: 0, z: Number((d.z + (i - 1) * 4).toFixed(2)) },
          rotation: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
          width: 1,
          height: 1,
          zIndex: 10,
          groupId: null,
          parentId: null,
          components: {
            meshRenderer: { assetId: 'ast3d_pine_tree', modelUrl: '/builtin-models/pine_tree_3d.glb', castShadow: true, receiveShadow: true },
            collider3d: { shape: 'box', isTrigger: false, size: { x: 2, y: 3, z: 2 }, radius: 1, height: 3 },
            rigidbody3d: { bodyType: 'static', mass: 1, useGravity: false, friction: 0.7, restitution: 0, lockRotations: true },
          },
          properties: { extrapolated: true, direction: dir },
        });
      }
    }
    return next;
  }

  let shiftX = 0;
  let shiftY = 0;
  if (directions.includes('west')) {
    shiftX += marginPx;
    next.worldWidth += marginPx;
  }
  if (directions.includes('east')) {
    next.worldWidth += marginPx;
  }
  if (directions.includes('north')) {
    shiftY += marginPx;
    next.worldHeight += marginPx;
  }
  if (directions.includes('south')) {
    next.worldHeight += marginPx;
  }

  if (shiftX > 0 || shiftY > 0) {
    for (const ent of next.entities) {
      ent.position.x += shiftX;
      ent.position.y += shiftY;
    }
  }

  for (const dir of directions) {
    const px = dir === 'west' ? marginPx / 2 : dir === 'east' ? next.worldWidth - marginPx / 2 : next.worldWidth / 2;
    const py = dir === 'north' ? marginPx / 2 : dir === 'south' ? next.worldHeight - marginPx / 2 : next.worldHeight / 2;
    next.entities.push({
      id: makeStableId('ent'),
      name: `Extrapolated_Zone_${dir}`,
      kind: 'prop',
      tag: 'ExtrapolatedRegion',
      visible: true,
      locked: false,
      color: '#475569',
      position: { x: px, y: py, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      width: 64,
      height: 64,
      zIndex: 8,
      groupId: null,
      parentId: null,
      components: {
        spriteRenderer: {
          textureUrl: '/builtin-assets/fantasy_rock.png',
          tint: '#94A3B8',
          opacity: 0.85,
          flipX: false,
          flipY: false,
          tileRepeat: false,
          isSpriteSheet: false,
          frameRate: 8,
        },
        collider: { shape: 'box', isTrigger: false, width: 48, height: 48 },
      },
      properties: { extrapolated: true, direction: dir },
    });
  }
  return next;
}

export function linkTwoScenesWithPortals(
  project: GameProject,
  sourceSceneId: string,
  targetSceneId: string,
  labelTh = 'ประตูเชื่อมแผนที่ถัดไป'
): GameProject {
  const next = structuredClone(project);
  const src = next.scenes.find((s) => s.id === sourceSceneId);
  const tgt = next.scenes.find((s) => s.id === targetSceneId);
  if (!src || !tgt) return next;

  src.entities.push({
    id: makeStableId('ent'),
    name: `Portal_To_${tgt.name}`,
    kind: 'trigger_zone',
    tag: 'Portal',
    visible: true,
    locked: false,
    color: '#38BDF8',
    position: src.dimension === '3D' ? { x: 4, y: 0.5, z: 4 } : { x: Math.round(src.worldWidth * 0.85), y: Math.round(src.worldHeight * 0.5), z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    width: src.dimension === '3D' ? 2 : 48,
    height: src.dimension === '3D' ? 2 : 48,
    zIndex: 30,
    groupId: null,
    parentId: null,
    components: {
      ...(src.dimension === '3D'
        ? {
            meshRenderer: { assetId: 'ast3d_victory_portal', modelUrl: '/builtin-models/victory_portal_arch.glb', castShadow: true, receiveShadow: true },
            collider3d: { shape: 'box', isTrigger: true, size: { x: 2.5, y: 3, z: 2.5 }, radius: 1.2, height: 3 },
          }
        : {
            spriteRenderer: { textureUrl: '/builtin-assets/fantasy_portal.png', tint: '#38BDF8', opacity: 1, flipX: false, flipY: false, tileRepeat: false, isSpriteSheet: false, frameRate: 8 },
            collider: { shape: 'circle', isTrigger: true, width: 38, height: 38 },
          }),
      sceneTransition: {
        targetSceneId: tgt.id,
        targetSpawnName: 'Player_Hero',
        triggerLabelTh: labelTh,
      },
    },
    properties: { linkedSceneId: tgt.id },
  });

  return next;
}
