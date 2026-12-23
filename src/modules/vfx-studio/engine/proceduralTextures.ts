import type { ProceduralTextureId } from '../schema/vfxProjectSchema.js';
import { fbm2D, valueNoise2D } from './prng.js';

export interface GeneratedTextureEntry {
  id: ProceduralTextureId;
  label: string;
  labelTh: string;
  canvas: HTMLCanvasElement;
  previewUrl: string;
}

const TEX_SIZE = 256;

function createCanvas(size = TEX_SIZE): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable for procedural texture generator');
  return [c, ctx];
}

function buildFlameTongue(): HTMLCanvasElement {
  const [c, ctx] = createCanvas();
  const img = ctx.createImageData(TEX_SIZE, TEX_SIZE);
  const d = img.data;
  for (let y = 0; y < TEX_SIZE; y++) {
    const ny = (y / (TEX_SIZE - 1)) * 2 - 1; // -1 top, +1 bottom
    for (let x = 0; x < TEX_SIZE; x++) {
      const nx = (x / (TEX_SIZE - 1)) * 2 - 1;
      const n1 = fbm2D(nx * 2.4 + 4.1, ny * 2.8 + 2.7, 101, 5);
      const n2 = fbm2D(nx * 5.2 - 1.3, ny * 4.5 + 8.4, 211, 4);
      // Organic wide teardrop base tapering to flickering wispy tongue
      const taper = Math.max(0.14, 0.64 + ny * 0.44 - Math.pow(Math.max(0, -ny), 1.6) * 0.25);
      const sway = (n1 - 0.5) * 0.55 * Math.pow(Math.max(0, 0.85 - ny * 0.45), 1.15);
      const dx = (nx - sway) / taper;
      const dy = (ny - 0.2) / 0.86;
      const dist = Math.hypot(dx * 1.18, dy);
      const edge = Math.max(0, 1 - Math.max(0, (dist - 0.12) / 0.82));
      const filament = 0.58 + 0.56 * n1 + 0.24 * (n2 - 0.5);
      const alpha = Math.min(1, Math.max(0, Math.pow(edge, 1.4) * filament));
      // Keep neutral-warm luminance so per-layer colors stay rich (no baked #FFFFFF clipping!)
      const core = Math.pow(Math.max(0, 1 - dist * 1.32), 1.9);
      const idx = (y * TEX_SIZE + x) * 4;
      d[idx] = Math.min(255, Math.round(255 * (0.76 + core * 0.24)));
      d[idx + 1] = Math.min(255, Math.round(255 * (0.58 + core * 0.42)));
      d[idx + 2] = Math.min(255, Math.round(255 * (0.36 + core * 0.58)));
      d[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function buildSmokeBillow(): HTMLCanvasElement {
  const [c, ctx] = createCanvas();
  const img = ctx.createImageData(TEX_SIZE, TEX_SIZE);
  const d = img.data;
  for (let y = 0; y < TEX_SIZE; y++) {
    const ny = (y / (TEX_SIZE - 1)) * 2 - 1;
    for (let x = 0; x < TEX_SIZE; x++) {
      const nx = (x / (TEX_SIZE - 1)) * 2 - 1;
      // Domain-warped coordinates so smoke breaks into organic curling cumulus lobes
      const warpX = fbm2D(nx * 2.1 + 3.7, ny * 2.1 - 2.3, 307, 3) - 0.5;
      const warpY = fbm2D(nx * 2.1 - 5.1, ny * 2.1 + 4.9, 409, 3) - 0.5;
      const wx = nx + warpX * 0.42;
      const wy = ny + warpY * 0.42;

      // Multi-lobe puff silhouette (replaces boring single circle!)
      const lobe1 = Math.max(0, 1 - Math.hypot(wx + 0.24, wy - 0.08) / 0.68);
      const lobe2 = Math.max(0, 1 - Math.hypot(wx - 0.26, wy + 0.14) / 0.64);
      const lobe3 = Math.max(0, 1 - Math.hypot(wx - 0.05, wy - 0.26) / 0.66);
      const lobe4 = Math.max(0, 1 - Math.hypot(wx + 0.08, wy + 0.28) / 0.58);
      const shape = Math.max(lobe1, lobe2, lobe3, lobe4);

      const detail = fbm2D(wx * 3.8 + 8.3, wy * 3.8 + 1.9, 503, 5);
      const billow = shape * (0.48 + 0.72 * detail);
      const alpha = Math.min(1, Math.pow(Math.max(0, billow), 1.32) * 0.88);
      // Top-lit volumetric shading for cumulus curl readability
      const topLight = 0.62 + 0.34 * Math.max(0, 0.7 - wy * 0.65) * (0.6 + 0.5 * detail);
      const rim = Math.min(1, topLight);
      const v = Math.round(rim * 255);
      const idx = (y * TEX_SIZE + x) * 4;
      d[idx] = v;
      d[idx + 1] = v;
      d[idx + 2] = v;
      d[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function buildSparkStreak(): HTMLCanvasElement {
  const [c, ctx] = createCanvas();
  const img = ctx.createImageData(TEX_SIZE, TEX_SIZE);
  const d = img.data;
  for (let y = 0; y < TEX_SIZE; y++) {
    const ny = (y / (TEX_SIZE - 1)) * 2 - 1;
    for (let x = 0; x < TEX_SIZE; x++) {
      const nx = (x / (TEX_SIZE - 1)) * 2 - 1;
      const tail = nx < 0.25 ? Math.max(0, 1 + (nx - 0.25) * 0.82) : Math.max(0, 1 - (nx - 0.25) * 2.1);
      const widthScale = 0.065 + 0.1 * Math.max(0, 1 - Math.abs(nx - 0.25) * 1.4);
      const coreY = Math.exp(-(ny * ny) / (widthScale * widthScale));
      const haloY = Math.exp(-(ny * ny) / (0.32 * 0.32));
      const alpha = Math.min(1, tail * (coreY * 0.96 + haloY * 0.34));
      const idx = (y * TEX_SIZE + x) * 4;
      d[idx] = 255;
      d[idx + 1] = Math.round(220 + 35 * coreY);
      d[idx + 2] = Math.round(180 + 75 * coreY);
      d[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function buildShockwaveRing(): HTMLCanvasElement {
  const [c, ctx] = createCanvas();
  const img = ctx.createImageData(TEX_SIZE, TEX_SIZE);
  const d = img.data;
  for (let y = 0; y < TEX_SIZE; y++) {
    const ny = (y / (TEX_SIZE - 1)) * 2 - 1;
    for (let x = 0; x < TEX_SIZE; x++) {
      const nx = (x / (TEX_SIZE - 1)) * 2 - 1;
      const r = Math.hypot(nx, ny);
      const n = fbm2D(nx * 5.0 + 2.0, ny * 5.0 + 3.0, 405, 4);
      const ringDist = Math.abs(r - (0.76 + (n - 0.5) * 0.05));
      const sharp = Math.exp(-(ringDist * ringDist) / (0.048 * 0.048));
      const soft = Math.exp(-(ringDist * ringDist) / (0.16 * 0.16)) * 0.35;
      const alpha = Math.min(1, (sharp + soft) * (r < 0.99 ? 1 : 0));
      const idx = (y * TEX_SIZE + x) * 4;
      d[idx] = 255;
      d[idx + 1] = Math.round(230 + 25 * sharp);
      d[idx + 2] = Math.round(200 + 55 * sharp);
      d[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function buildSlashCrescent(): HTMLCanvasElement {
  const [c, ctx] = createCanvas();
  const cx = TEX_SIZE * 0.5;
  const cy = TEX_SIZE * 0.5;
  ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Soft translucent body smear (keeps vertex/tint hue vibrant!)
  const bodyGrad = ctx.createRadialGradient(cx, cy, TEX_SIZE * 0.24, cx, cy, TEX_SIZE * 0.47);
  bodyGrad.addColorStop(0, 'rgba(255,255,255,0)');
  bodyGrad.addColorStop(0.55, 'rgba(255,255,255,0.28)');
  bodyGrad.addColorStop(0.84, 'rgba(255,255,255,0.78)');
  bodyGrad.addColorStop(1, 'rgba(255,255,255,0)');

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, TEX_SIZE * 0.45, -Math.PI * 0.66, Math.PI * 0.66, false);
  ctx.arc(cx - TEX_SIZE * 0.16, cy, TEX_SIZE * 0.38, Math.PI * 0.58, -Math.PI * 0.58, true);
  ctx.closePath();
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Sharp razor leading edge (thin enough to stay crisp without blowing out the smear!)
  ctx.beginPath();
  ctx.arc(cx, cy, TEX_SIZE * 0.445, -Math.PI * 0.62, Math.PI * 0.62, false);
  ctx.arc(cx - TEX_SIZE * 0.045, cy, TEX_SIZE * 0.422, Math.PI * 0.59, -Math.PI * 0.59, true);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fill();

  // Sweeping energy motion striations
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.arc(
      cx - i * 8,
      cy,
      TEX_SIZE * (0.415 - i * 0.022),
      -Math.PI * (0.48 - i * 0.055),
      Math.PI * (0.48 - i * 0.055)
    );
    ctx.stroke();
  }
  ctx.restore();
  return c;
}

function buildMagicCircleOuter(): HTMLCanvasElement {
  const [c, ctx] = createCanvas();
  const cx = TEX_SIZE * 0.5;
  const cy = TEX_SIZE * 0.5;
  ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';

  ctx.globalAlpha = 0.22;
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(0, 0, 102, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 0.95;
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.arc(0, 0, 112, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.arc(0, 0, 90, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 0.72;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, 80, 0, Math.PI * 2);
  ctx.stroke();

  // 16 original geometric rune glyphs between rings
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    ctx.globalAlpha = i % 4 === 0 ? 1 : 0.8;
    ctx.lineWidth = i % 4 === 0 ? 3.2 : 2.0;
    ctx.beginPath();
    ctx.moveTo(90, 0);
    ctx.lineTo(112, 0);
    ctx.stroke();

    // Original rune diamond/chevron
    ctx.beginPath();
    ctx.moveTo(101, -6.5);
    ctx.lineTo(107.5, 0);
    ctx.lineTo(101, 6.5);
    ctx.lineTo(94.5, 0);
    ctx.closePath();
    if (i % 4 === 0) ctx.fill();
    else ctx.stroke();

    // Inner compass notch
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.moveTo(72, -5);
    ctx.lineTo(80, 0);
    ctx.lineTo(72, 5);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
  return c;
}

function buildMagicCircleInner(): HTMLCanvasElement {
  const [c, ctx] = createCanvas();
  const cx = TEX_SIZE * 0.5;
  const cy = TEX_SIZE * 0.5;
  ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';

  ctx.globalAlpha = 0.9;
  ctx.lineWidth = 3.2;
  for (let t = 0; t < 2; t++) {
    ctx.save();
    ctx.rotate(t * (Math.PI / 3));
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(a) * 88;
      const y = Math.sin(a) * 88;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.stroke();

  // Inner 12-point star core
  ctx.globalAlpha = 0.98;
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r = i % 2 === 0 ? 30 : 11;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  return c;
}

function buildArcaneDiamond(): HTMLCanvasElement {
  const [c, ctx] = createCanvas();
  const cx = TEX_SIZE * 0.5;
  const cy = TEX_SIZE * 0.5;
  ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);

  const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 102);
  glow.addColorStop(0, 'rgba(255,255,255,0.95)');
  glow.addColorStop(0.24, 'rgba(255,255,255,0.52)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  const pts = [
    [0, -110], [16, -20], [110, 0], [16, 20],
    [0, 110], [-16, 20], [-110, 0], [-16, -20],
  ];
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  return c;
}

function buildDebrisShard(): HTMLCanvasElement {
  const [c, ctx] = createCanvas();
  const cx = TEX_SIZE * 0.5;
  const cy = TEX_SIZE * 0.5;
  ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  const poly = [
    [-68, -36], [-16, -84], [56, -56], [84, 8], [36, 76], [-48, 68], [-80, 16],
  ];
  poly.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  const g = ctx.createLinearGradient(-68, -76, 68, 76);
  g.addColorStop(0, '#f5f5f5');
  g.addColorStop(0.55, '#9ca3af');
  g.addColorStop(1, '#374151');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
  return c;
}

// === NEW CP02 ORIGINAL PROCEDURAL TEXTURES ===

function buildLightningBolt(): HTMLCanvasElement {
  const [c, ctx] = createCanvas();
  ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawJagged = (x0: number, y0: number, x1: number, y1: number, segs: number, jitter: number, seed: number) => {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const bx = x0 + (x1 - x0) * t;
      const by = y0 + (y1 - y0) * t;
      const env = Math.sin(t * Math.PI);
      const off = (valueNoise2D(t * 7.5, seed * 3.1, 701) * 2 - 1) * jitter * env;
      pts.push([bx + off, by]);
    }
    return pts;
  };

  const mainPts = drawJagged(128, 8, 128, 248, 16, 46, 1.3);
  const branchA = drawJagged(mainPts[5][0], mainPts[5][1], 56, 148, 8, 24, 3.7);
  const branchB = drawJagged(mainPts[8][0], mainPts[8][1], 202, 198, 8, 22, 6.2);

  const strokePath = (pts: Array<[number, number]>, width: number, alpha: number) => {
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctx.lineWidth = width;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
  };

  // Outer plasma halo -> bright inner filament -> crisp white core
  strokePath(mainPts, 22, 0.2);
  strokePath(mainPts, 10, 0.55);
  strokePath(mainPts, 4, 1.0);
  strokePath(branchA, 10, 0.18);
  strokePath(branchA, 3, 0.85);
  strokePath(branchB, 10, 0.18);
  strokePath(branchB, 3, 0.85);
  ctx.restore();
  return c;
}

function buildIceCrystal(): HTMLCanvasElement {
  const [c, ctx] = createCanvas();
  const cx = TEX_SIZE * 0.5;
  const cy = TEX_SIZE * 0.5;
  ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
  ctx.save();
  ctx.translate(cx, cy);

  // Faceted elongated diamond ice shard
  ctx.beginPath();
  ctx.moveTo(0, -112);
  ctx.lineTo(36, -18);
  ctx.lineTo(14, 108);
  ctx.lineTo(-14, 108);
  ctx.lineTo(-36, -18);
  ctx.closePath();

  const g = ctx.createLinearGradient(-36, -110, 36, 108);
  g.addColorStop(0, 'rgba(255,255,255,0.98)');
  g.addColorStop(0.45, 'rgba(220,248,255,0.88)');
  g.addColorStop(1, 'rgba(155,215,255,0.72)');
  ctx.fillStyle = g;
  ctx.fill();

  // Internal bevel facet lines
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(0, -112);
  ctx.lineTo(0, 108);
  ctx.moveTo(-36, -18);
  ctx.lineTo(36, -18);
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();
  return c;
}

function buildHealCrossLeaf(): HTMLCanvasElement {
  const [c, ctx] = createCanvas();
  const cx = TEX_SIZE * 0.5;
  const cy = TEX_SIZE * 0.5;
  ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);

  const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 98);
  glow.addColorStop(0, 'rgba(255,255,255,0.9)');
  glow.addColorStop(0.35, 'rgba(255,255,255,0.38)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#ffffff';
  // Rounded healing cross emblem
  const r = 16;
  ctx.beginPath();
  ctx.roundRect(-20, -68, 40, 136, r);
  ctx.roundRect(-68, -20, 136, 40, r);
  ctx.fill();
  ctx.restore();
  return c;
}

function buildHexShieldCell(): HTMLCanvasElement {
  const [c, ctx] = createCanvas();
  const cx = TEX_SIZE * 0.5;
  const cy = TEX_SIZE * 0.5;
  ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
  ctx.save();
  ctx.translate(cx, cy);

  // Subtle fresnel sphere glow
  const fresnel = ctx.createRadialGradient(0, 0, 26, 0, 0, 118);
  fresnel.addColorStop(0, 'rgba(255,255,255,0.06)');
  fresnel.addColorStop(0.68, 'rgba(255,255,255,0.22)');
  fresnel.addColorStop(0.9, 'rgba(255,255,255,0.85)');
  fresnel.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = fresnel;
  ctx.beginPath();
  ctx.arc(0, 0, 118, 0, Math.PI * 2);
  ctx.fill();

  // Clip hexagonal energy lattice inside sphere
  ctx.beginPath();
  ctx.arc(0, 0, 108, 0, Math.PI * 2);
  ctx.clip();

  ctx.strokeStyle = 'rgba(255,255,255,0.58)';
  ctx.lineWidth = 2.6;
  const hexR = 26;
  const dx = hexR * 1.5;
  const dy = hexR * Math.sqrt(3);
  for (let row = -4; row <= 4; row++) {
    for (let col = -4; col <= 4; col++) {
      const hx = col * dx;
      const hy = row * dy + (Math.abs(col) % 2 === 1 ? dy * 0.5 : 0);
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const px = hx + Math.cos(a) * hexR;
        const py = hy + Math.sin(a) * hexR;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }
  ctx.restore();

  // Outer shield rim highlight
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 108, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  return c;
}

function buildPortalVortex(): HTMLCanvasElement {
  const [c, ctx] = createCanvas();
  const img = ctx.createImageData(TEX_SIZE, TEX_SIZE);
  const d = img.data;
  for (let y = 0; y < TEX_SIZE; y++) {
    const ny = (y / (TEX_SIZE - 1)) * 2 - 1;
    for (let x = 0; x < TEX_SIZE; x++) {
      const nx = (x / (TEX_SIZE - 1)) * 2 - 1;
      const r = Math.hypot(nx, ny);
      const a = Math.atan2(ny, nx);
      const swirl = a + Math.pow(r, 0.85) * 7.2;
      const arms = Math.pow(0.5 + 0.5 * Math.sin(swirl * 3.0), 2.2);
      const n = fbm2D(nx * 3.2 + 1.5, ny * 3.2 + 2.8, 911, 4);
      const ringEnv = Math.sin(Math.min(1, r) * Math.PI) * (r > 0.14 && r < 0.98 ? 1 : 0);
      const alpha = Math.min(1, ringEnv * (0.28 + 0.95 * arms * (0.55 + 0.55 * n)));
      const idx = (y * TEX_SIZE + x) * 4;
      d[idx] = 255;
      d[idx + 1] = Math.round(205 + 50 * arms);
      d[idx + 2] = 255;
      d[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function buildLightPillar(): HTMLCanvasElement {
  const [c, ctx] = createCanvas();
  const img = ctx.createImageData(TEX_SIZE, TEX_SIZE);
  const d = img.data;
  for (let y = 0; y < TEX_SIZE; y++) {
    const vy = y / (TEX_SIZE - 1); // 0 top, 1 bottom
    const vertEnv = Math.pow(vy, 0.65) * Math.min(1, (1 - vy) * 8.0);
    for (let x = 0; x < TEX_SIZE; x++) {
      const nx = (x / (TEX_SIZE - 1)) * 2 - 1;
      const horiz = Math.exp(-(nx * nx) / (0.26 * 0.26));
      const rays = 0.72 + 0.28 * valueNoise2D(nx * 8.0 + 3.0, vy * 1.4, 809);
      const alpha = Math.min(1, horiz * vertEnv * rays);
      const idx = (y * TEX_SIZE + x) * 4;
      d[idx] = 255;
      d[idx + 1] = 255;
      d[idx + 2] = 255;
      d[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

let cachedLibrary: Record<ProceduralTextureId, GeneratedTextureEntry> | null = null;

export function getProceduralTextureLibrary(): Record<ProceduralTextureId, GeneratedTextureEntry> {
  if (cachedLibrary) return cachedLibrary;
  const defs: Array<{ id: ProceduralTextureId; label: string; labelTh: string; fn: () => HTMLCanvasElement }> = [
    { id: 'flame_tongue', label: 'Flame Tongue', labelTh: 'เปลวไฟ', fn: buildFlameTongue },
    { id: 'smoke_billow', label: 'Smoke Billow', labelTh: 'ลอนควัน', fn: buildSmokeBillow },
    { id: 'spark_streak', label: 'Spark Streak', labelTh: 'สะเก็ดไฟเส้น', fn: buildSparkStreak },
    { id: 'shockwave_ring', label: 'Shockwave Ring', labelTh: 'คลื่นกระแทก', fn: buildShockwaveRing },
    { id: 'slash_crescent', label: 'Slash Crescent', labelTh: 'คลื่นดาบ', fn: buildSlashCrescent },
    { id: 'magic_circle_outer', label: 'Rune Ring Outer', labelTh: 'วงเวทนอก', fn: buildMagicCircleOuter },
    { id: 'magic_circle_inner', label: 'Rune Sigil Inner', labelTh: 'ตราเวทใน', fn: buildMagicCircleInner },
    { id: 'arcane_diamond', label: 'Arcane Star', labelTh: 'ประกายดาวเวท', fn: buildArcaneDiamond },
    { id: 'debris_shard', label: 'Debris Shard', labelTh: 'เศษหิน/สะเก็ด', fn: buildDebrisShard },
    { id: 'lightning_bolt', label: 'Lightning Bolt', labelTh: 'สายฟ้าฟาด', fn: buildLightningBolt },
    { id: 'ice_crystal', label: 'Ice Crystal', labelTh: 'ผลึกน้ำแข็ง', fn: buildIceCrystal },
    { id: 'heal_cross_leaf', label: 'Heal Cross', labelTh: 'สัญลักษณ์ฮีล', fn: buildHealCrossLeaf },
    { id: 'hex_shield_cell', label: 'Hex Shield', labelTh: 'โล่หกเหลี่ยม', fn: buildHexShieldCell },
    { id: 'portal_vortex', label: 'Portal Vortex', labelTh: 'วังวนมิติ', fn: buildPortalVortex },
    { id: 'light_pillar', label: 'Light Pillar', labelTh: 'เสาแสง', fn: buildLightPillar },
  ];

  const out = {} as Record<ProceduralTextureId, GeneratedTextureEntry>;
  for (const def of defs) {
    const canvas = def.fn();
    out[def.id] = {
      id: def.id,
      label: def.label,
      labelTh: def.labelTh,
      canvas,
      previewUrl: canvas.toDataURL('image/png'),
    };
  }
  cachedLibrary = out;
  return out;
}
