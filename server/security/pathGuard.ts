import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage } from 'node:http';
import { STABLE_ID_REGEX } from '../../src/shared/schema/projectSchema.js';

export class HttpError extends Error {
  readonly statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function assertSafeId(id: string, expectedPrefix?: string): string {
  if (typeof id !== 'string' || !STABLE_ID_REGEX.test(id)) {
    throw new HttpError(400, 'รหัสอ้างอิงไม่ถูกต้อง (Invalid ID format)');
  }
  if (expectedPrefix && !id.startsWith(expectedPrefix)) {
    throw new HttpError(400, `รหัสอ้างอิงต้องขึ้นต้นด้วย ${expectedPrefix}`);
  }
  return id;
}

export function assertSafeChildPath(rootDir: string, ...segments: string[]): string {
  for (const seg of segments) {
    if (!seg || seg.includes('..') || seg.includes('\0') || path.isAbsolute(seg)) {
      throw new HttpError(400, 'เส้นทางไฟล์ไม่ปลอดภัย (Path traversal rejected)');
    }
  }
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(resolvedRoot, ...segments);
  const prefix = resolvedRoot.endsWith(path.sep) ? resolvedRoot : resolvedRoot + path.sep;
  if (resolvedTarget !== resolvedRoot && !resolvedTarget.startsWith(prefix)) {
    throw new HttpError(403, 'ไม่อนุญาตให้เข้าถึงไฟล์นอกโฟลเดอร์ที่กำหนด');
  }

  // Reject symlinks/reparse points along existing path components
  let cursor = resolvedRoot;
  for (const seg of segments) {
    cursor = path.join(cursor, seg);
    if (fs.existsSync(cursor)) {
      const stat = fs.lstatSync(cursor);
      if (stat.isSymbolicLink()) {
        throw new HttpError(403, 'ไม่อนุญาตให้ใช้ Symlink/Reparse point');
      }
    }
  }
  return resolvedTarget;
}

export function writeFileAtomicSync(targetPath: string, content: string): void {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${targetPath}.tmp.${crypto.randomUUID()}`;
  const fd = fs.openSync(tmpPath, 'w', 0o666);
  try {
    fs.writeFileSync(fd, content, 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmpPath, targetPath);
}

export async function readJsonBody<T = unknown>(req: IncomingMessage, maxBytes = 2 * 1024 * 1024): Promise<T> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new HttpError(413, 'ขนาดข้อมูลเกินขีดจำกัด (2 MB)');
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    return {} as T;
  }

  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new HttpError(400, 'รูปแบบ JSON ไม่ถูกต้อง');
  }
}
