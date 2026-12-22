import zlib from 'node:zlib';
import type { RgbaImageGrid } from '../../src/shared/world/imageToWorldEngine.js';

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

export function encodeRgbaToPngBuffer(grid: RgbaImageGrid): Buffer {
  const { width, height, rgba } = grid;
  const stride = width * 4;
  const raw = Buffer.alloc(height * (1 + stride));
  for (let y = 0; y < height; y++) {
    const outRow = y * (1 + stride);
    raw[outRow] = 0; // filter None
    const inRow = y * stride;
    Buffer.from(rgba.buffer, rgba.byteOffset + inRow, stride).copy(raw, outRow + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export interface SpriteExtractionResult {
  grid: RgbaImageGrid;
  removedBgPixels: number;
  croppedBounds: { x: number; y: number; w: number; h: number };
}

function colorDistSq(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return dr * dr + dg * dg + db * db;
}

export function extractTransparentSprite(grid: RgbaImageGrid, tolerance = 34): SpriteExtractionResult {
  const { width, height } = grid;
  const rgba = new Uint8Array(grid.rgba);
  const tolSq = tolerance * tolerance * 3;
  let removedBgPixels = 0;

  // Check if borders are already mostly transparent
  let borderAlpha = 0;
  let borderTotal = 0;
  for (let x = 0; x < width; x++) {
    borderTotal += 2;
    if (rgba[x * 4 + 3] < 32) borderAlpha++;
    if (rgba[((height - 1) * width + x) * 4 + 3] < 32) borderAlpha++;
  }
  const alreadyTransparent = borderAlpha / Math.max(1, borderTotal) > 0.6;

  if (!alreadyTransparent) {
    // Seed BFS flood fill from the 4 corners using corner average color
    const corners = [
      [0, 0],
      [width - 1, 0],
      [0, height - 1],
      [width - 1, height - 1],
    ];
    let bgR = 0, bgG = 0, bgB = 0;
    for (const [cx, cy] of corners) {
      const idx = (cy * width + cx) * 4;
      bgR += rgba[idx];
      bgG += rgba[idx + 1];
      bgB += rgba[idx + 2];
    }
    bgR /= 4; bgG /= 4; bgB /= 4;

    const visited = new Uint8Array(width * height);
    const queue: number[] = [];
    const push = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= width || y >= height) return;
      const p = y * width + x;
      if (visited[p]) return;
      visited[p] = 1;
      const i = p * 4;
      if (rgba[i + 3] < 32 || colorDistSq(rgba[i], rgba[i + 1], rgba[i + 2], bgR, bgG, bgB) <= tolSq) {
        queue.push(p);
      }
    };

    for (let x = 0; x < width; x++) {
      push(x, 0);
      push(x, height - 1);
    }
    for (let y = 0; y < height; y++) {
      push(0, y);
      push(width - 1, y);
    }

    let head = 0;
    while (head < queue.length) {
      const p = queue[head++];
      const x = p % width;
      const y = (p - x) / width;
      const i = p * 4;
      if (rgba[i + 3] >= 32) {
        rgba[i + 3] = 0;
        removedBgPixels++;
      }
      push(x + 1, y);
      push(x - 1, y);
      push(x, y + 1);
      push(x, y - 1);
    }
  }

  // Tight alpha bounding box crop with 2px padding
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = rgba[(y * width + x) * 4 + 3];
      if (a > 24) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return {
      grid: { width, height, rgba },
      removedBgPixels,
      croppedBounds: { x: 0, y: 0, w: width, h: height },
    };
  }

  const pad = 2;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad);
  maxY = Math.min(height - 1, maxY + pad);
  const outW = maxX - minX + 1;
  const outH = maxY - minY + 1;
  const cropped = new Uint8Array(outW * outH * 4);

  for (let y = 0; y < outH; y++) {
    const srcStart = ((minY + y) * width + minX) * 4;
    const dstStart = y * outW * 4;
    cropped.set(rgba.subarray(srcStart, srcStart + outW * 4), dstStart);
  }

  return {
    grid: { width: outW, height: outH, rgba: cropped },
    removedBgPixels,
    croppedBounds: { x: minX, y: minY, w: outW, h: outH },
  };
}
