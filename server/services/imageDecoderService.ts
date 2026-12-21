import fs from 'node:fs';
import zlib from 'node:zlib';
import { chromium } from 'playwright-core';
import type { RgbaImageGrid } from '../../src/shared/world/imageToWorldEngine.js';
import { HttpError } from '../security/pathGuard.js';

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function findBrowserExecutable(): string {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new HttpError(500, 'ไม่พบ Edge/Chrome สำหรับถอดรหัสภาพ JPG/WEBP');
  return found;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function tryDecodePngNative(buf: Buffer): RgbaImageGrid | null {
  if (buf.length < 24 || !buf.subarray(0, 8).equals(PNG_SIG)) return null;

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  let interlace = 0;
  const idatChunks: Buffer[] = [];
  let palette: Buffer | null = null;

  while (offset + 8 <= buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > buf.length) break;

    const chunkData = buf.subarray(dataStart, dataEnd);
    if (type === 'IHDR' && chunkData.length >= 13) {
      width = chunkData.readUInt32BE(0);
      height = chunkData.readUInt32BE(4);
      bitDepth = chunkData[8];
      colorType = chunkData[9];
      interlace = chunkData[12];
    } else if (type === 'PLTE') {
      palette = chunkData;
    } else if (type === 'IDAT') {
      idatChunks.push(chunkData);
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }

  if (!width || !height || width > 4096 || height > 4096 || width * height > 16_777_216 || bitDepth !== 8 || interlace !== 0 || idatChunks.length === 0) {
    return null;
  }

  const channels =
    colorType === 0 ? 1 : colorType === 2 ? 3 : colorType === 3 ? 1 : colorType === 4 ? 2 : colorType === 6 ? 4 : 0;
  if (!channels) return null;

  const expectedOutLen = height * (width * channels + 1);
  const inflated = zlib.inflateSync(Buffer.concat(idatChunks), { maxOutputLength: expectedOutLen });
  const stride = width * channels;
  const raw = new Uint8Array(height * stride);

  for (let y = 0; y < height; y++) {
    const filter = inflated[y * (stride + 1)];
    const rowInStart = y * (stride + 1) + 1;
    const rowOutStart = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = inflated[rowInStart + x];
      const a = x >= channels ? raw[rowOutStart + x - channels] : 0;
      const b = y > 0 ? raw[rowOutStart - stride + x] : 0;
      const c = y > 0 && x >= channels ? raw[rowOutStart - stride + x - channels] : 0;
      let recon = val;
      if (filter === 1) recon = (val + a) & 0xff;
      else if (filter === 2) recon = (val + b) & 0xff;
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) recon = (val + paethPredictor(a, b, c)) & 0xff;
      raw[rowOutStart + x] = recon;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const dst = i * 4;
    if (colorType === 6) {
      rgba[dst] = raw[dst];
      rgba[dst + 1] = raw[dst + 1];
      rgba[dst + 2] = raw[dst + 2];
      rgba[dst + 3] = raw[dst + 3];
    } else if (colorType === 2) {
      const src = i * 3;
      rgba[dst] = raw[src];
      rgba[dst + 1] = raw[src + 1];
      rgba[dst + 2] = raw[src + 2];
      rgba[dst + 3] = 255;
    } else if (colorType === 0) {
      const g = raw[i];
      rgba[dst] = g;
      rgba[dst + 1] = g;
      rgba[dst + 2] = g;
      rgba[dst + 3] = 255;
    } else if (colorType === 4) {
      const src = i * 2;
      const g = raw[src];
      rgba[dst] = g;
      rgba[dst + 1] = g;
      rgba[dst + 2] = g;
      rgba[dst + 3] = raw[src + 1];
    } else if (colorType === 3 && palette) {
      const pIdx = raw[i] * 3;
      rgba[dst] = palette[pIdx] ?? 0;
      rgba[dst + 1] = palette[pIdx + 1] ?? 0;
      rgba[dst + 2] = palette[pIdx + 2] ?? 0;
      rgba[dst + 3] = 255;
    }
  }

  return { width, height, rgba };
}

export async function decodeImageBufferToRgba(buf: Buffer, mimeType = 'image/png'): Promise<RgbaImageGrid> {
  if (buf.subarray(0, 8).equals(PNG_SIG)) {
    const native = tryDecodePngNative(buf);
    if (native) return native;
  }

  // Fallback to Headless Edge Canvas for JPEG/WEBP/interlaced PNG
  const browser = await chromium.launch({
    executablePath: findBrowserExecutable(),
    headless: true,
    args: ['--no-sandbox', '--headless=new'],
  });
  try {
    const page = await browser.newPage();
    const dataUri = `data:${mimeType};base64,${buf.toString('base64')}`;
    const decoded = await page.evaluate(async (uri: string) => {
      const img = new Image();
      img.src = uri;
      await img.decode();
      const maxDim = 256;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(8, Math.round(img.width * scale));
      const h = Math.max(8, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;
      return { width: w, height: h, rgba: Array.from(data) };
    }, dataUri);
    return {
      width: decoded.width,
      height: decoded.height,
      rgba: new Uint8Array(decoded.rgba),
    };
  } finally {
    await browser.close();
  }
}
