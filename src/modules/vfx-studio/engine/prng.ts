/**
 * Deterministic Mulberry32 PRNG + 2D smooth value noise, fBM & divergence-free curl noise.
 */
export class SeededRandom {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  setSeed(seed: number): void {
    this.state = seed >>> 0;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }
}

function hash2D(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed | 0, 1442695041);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

export function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = fade(x - ix);
  const fy = fade(y - iy);
  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

export function fbm2D(x: number, y: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, y * freq, seed + i * 37) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return sum / norm;
}

export function turbulence2D(
  x: number,
  y: number,
  t: number,
  scale: number,
  seed: number
): [number, number] {
  const sx = x * 0.015 * scale + t * 0.85;
  const sy = y * 0.015 * scale - t * 0.6;
  const nx = valueNoise2D(sx, sy, seed) * 2 - 1;
  const ny = valueNoise2D(sx + 17.3, sy - 9.7, seed ^ 0x9e3779b9) * 2 - 1;
  return [nx, ny];
}

/**
 * Divergence-free 2D curl noise derived from finite differences of smooth value noise.
 * Creates realistic swirling eddies for smoke, fire tongues, magic wisps & portal flow.
 */
export function curlNoise2D(
  x: number,
  y: number,
  t: number,
  scale: number,
  seed: number
): [number, number] {
  const eps = 0.12;
  const sx = x * 0.012 * scale + t * 0.45;
  const sy = y * 0.012 * scale - t * 0.32;
  const n1 = valueNoise2D(sx, sy + eps, seed);
  const n2 = valueNoise2D(sx, sy - eps, seed);
  const n3 = valueNoise2D(sx + eps, sy, seed);
  const n4 = valueNoise2D(sx - eps, sy, seed);
  const dNdy = (n1 - n2) / (2 * eps);
  const dNdx = (n3 - n4) / (2 * eps);
  return [dNdy, -dNdx];
}
