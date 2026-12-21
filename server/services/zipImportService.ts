import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { StudioDatabase } from '../db/sqliteDb.js';
import { assertSafeChildPath, assertSafeId } from '../security/pathGuard.js';
import { ProjectService } from './projectService.js';

export const MAX_ZIP_FILES = 60;
export const MAX_ENTRY_BYTES = 8 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 25 * 1024 * 1024;

const BLOCKED_SCRIPT_EXTS = new Set([
  '.exe', '.bat', '.cmd', '.ps1', '.sh', '.js', '.mjs', '.cjs', '.vbs', '.dll', '.com', '.scr', '.msi',
]);

const ALLOWED_ASSET_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.glb', '.gltf']);
const ALLOWED_DOC_EXTS = new Set(['.txt', '.md', '.json']);

export type ZipEntryCategory = 'image' | 'model3d' | 'document_untrusted' | 'blocked_script' | 'blocked_path' | 'unsupported';

export interface ZipEntryReport {
  entryPath: string;
  category: ZipEntryCategory;
  uncompressedSize: number;
  accepted: boolean;
  reasonTh: string;
}

export interface ZipImportResult {
  mode: 'preview' | 'import';
  totalEntries: number;
  acceptedCount: number;
  blockedCount: number;
  entries: ZipEntryReport[];
  savedArchivePath?: string;
  extractedDir?: string;
  noteTh: string;
}

interface ParsedZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  externalAttr: number;
}

function parseCentralDirectory(buf: Buffer): ParsedZipEntry[] {
  // Find End of Central Directory signature 0x06054b50
  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('ไฟล์ ZIP ไม่สมบูรณ์ (ไม่พบ End of Central Directory)');
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  if (totalEntries > MAX_ZIP_FILES) {
    throw new Error(`ไฟล์ ZIP มีจำนวนไฟล์เกินกำหนด (สูงสุด ${MAX_ZIP_FILES} ไฟล์)`);
  }

  const entries: ParsedZipEntry[] = [];
  let cursor = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > buf.length || buf.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error('โครงสร้าง Central Directory ของ ZIP ไม่ถูกต้อง');
    }
    const method = buf.readUInt16LE(cursor + 10);
    const compressedSize = buf.readUInt32LE(cursor + 20);
    const uncompressedSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const externalAttr = buf.readUInt32LE(cursor + 38);
    const localHeaderOffset = buf.readUInt32LE(cursor + 42);
    const name = buf.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    cursor += 46 + nameLen + extraLen + commentLen;

    if (!name.endsWith('/')) {
      entries.push({ name, method, compressedSize, uncompressedSize, localHeaderOffset, externalAttr });
    }
  }
  return entries;
}

function isUnsafeZipPath(entryName: string): string | null {
  if (!entryName || entryName.includes('\0')) return 'ชื่อไฟล์มี null byte';
  if (entryName.startsWith('/') || entryName.startsWith('\\')) return 'ห้ามใช้ Absolute path';
  if (/^[a-zA-Z]:/.test(entryName)) return 'ห้ามระบุ Drive letter';
  const normalized = entryName.replace(/\\/g, '/');
  const segments = normalized.split('/');
  if (segments.some((s) => s === '..' || s === '.')) {
    return 'ตรวจพบ Path Traversal (Zip Slip) เช่น ..';
  }
  return null;
}

function extractEntryBuffer(buf: Buffer, entry: ParsedZipEntry): Buffer {
  if (entry.uncompressedSize > MAX_ENTRY_BYTES) {
    throw new Error(`ไฟล์ "${entry.name}" มีขนาดใหญ่เกิน ${MAX_ENTRY_BYTES / (1024 * 1024)} MB`);
  }
  const off = entry.localHeaderOffset;
  if (off + 30 > buf.length || buf.readUInt32LE(off) !== 0x04034b50) {
    throw new Error(`Local header ของ "${entry.name}" เสียหาย`);
  }
  const nameLen = buf.readUInt16LE(off + 26);
  const extraLen = buf.readUInt16LE(off + 28);
  const dataStart = off + 30 + nameLen + extraLen;
  const compressed = buf.subarray(dataStart, dataStart + entry.compressedSize);

  let out: Buffer;
  if (entry.method === 0) {
    out = Buffer.from(compressed);
  } else if (entry.method === 8) {
    out = zlib.inflateRawSync(compressed, { maxOutputLength: MAX_ENTRY_BYTES });
  } else {
    throw new Error(`ไม่รองรับวิธีบีบอัด method=${entry.method} ใน "${entry.name}"`);
  }
  if (out.length > MAX_ENTRY_BYTES) {
    throw new Error(`ไฟล์ "${entry.name}" แตกออกมามีขนาดเกินขีดจำกัด (Zip Bomb Guard)`);
  }
  return out;
}

export class ZipImportService {
  constructor(
    private readonly studioDb: StudioDatabase,
    private readonly projectService: ProjectService
  ) {}

  processZipImport(
    projectId: string,
    input: { fileName: string; dataBase64: string; mode: 'preview' | 'import' }
  ): ZipImportResult {
    const safeProjectId = assertSafeId(projectId);
    this.projectService.openProject(safeProjectId);
    const projectDir = assertSafeChildPath(this.studioDb.paths.projectsDir, safeProjectId);
    const zipBuffer = Buffer.from(input.dataBase64, 'base64');
    if (zipBuffer.length === 0 || zipBuffer.length > MAX_TOTAL_BYTES) {
      throw new Error('ขนาดไฟล์ ZIP ไม่ถูกต้อง หรือเกิน 25 MB');
    }

    const parsedEntries = parseCentralDirectory(zipBuffer);
    let totalAcceptedBytes = 0;
    const reports: ZipEntryReport[] = [];
    const safeToExtract: Array<{ entry: ParsedZipEntry; relPath: string; data: Buffer }> = [];

    for (const entry of parsedEntries) {
      const pathViolation = isUnsafeZipPath(entry.name);
      if (pathViolation) {
        reports.push({
          entryPath: entry.name,
          category: 'blocked_path',
          uncompressedSize: entry.uncompressedSize,
          accepted: false,
          reasonTh: `ถูกบล็อก: ${pathViolation}`,
        });
        continue;
      }

      const unixMode = (entry.externalAttr >>> 16) & 0o170000;
      if (unixMode === 0o120000) {
        reports.push({
          entryPath: entry.name,
          category: 'blocked_path',
          uncompressedSize: entry.uncompressedSize,
          accepted: false,
          reasonTh: 'ถูกบล็อก: ห้ามนำเข้า Symlink จาก ZIP',
        });
        continue;
      }

      const ext = path.extname(entry.name).toLowerCase();
      if (BLOCKED_SCRIPT_EXTS.has(ext)) {
        reports.push({
          entryPath: entry.name,
          category: 'blocked_script',
          uncompressedSize: entry.uncompressedSize,
          accepted: false,
          reasonTh: `ถูกบล็อกเพื่อความปลอดภัย: ไม่อนุญาตไฟล์สคริปต์/รันได้ (${ext})`,
        });
        continue;
      }

      const isAsset = ALLOWED_ASSET_EXTS.has(ext);
      const isDoc = ALLOWED_DOC_EXTS.has(ext);
      if (!isAsset && !isDoc) {
        reports.push({
          entryPath: entry.name,
          category: 'unsupported',
          uncompressedSize: entry.uncompressedSize,
          accepted: false,
          reasonTh: `ไม่รองรับนามสกุลไฟล์ (${ext || 'none'})`,
        });
        continue;
      }

      const data = extractEntryBuffer(zipBuffer, entry);
      totalAcceptedBytes += data.length;
      if (totalAcceptedBytes > MAX_TOTAL_BYTES) {
        throw new Error(`ขนาดไฟล์รวมหลังแตกเกินขีดจำกัด ${MAX_TOTAL_BYTES / (1024 * 1024)} MB`);
      }

      const category: ZipEntryCategory = isDoc
        ? 'document_untrusted'
        : ext === '.glb' || ext === '.gltf'
          ? 'model3d'
          : 'image';

      reports.push({
        entryPath: entry.name,
        category,
        uncompressedSize: data.length,
        accepted: true,
        reasonTh: isDoc
          ? 'เอกสารอ้างอิง (นำเข้าเป็นไฟล์ข้อความธรรมดา ไม่รันคำสั่งอัตโนมัติ)'
          : 'ไฟล์ Asset ที่ปลอดภัย',
      });
      safeToExtract.push({ entry, relPath: entry.name.replace(/\\/g, '/'), data });
    }

    const result: ZipImportResult = {
      mode: input.mode,
      totalEntries: reports.length,
      acceptedCount: reports.filter((r) => r.accepted).length,
      blockedCount: reports.filter((r) => !r.accepted).length,
      entries: reports,
      noteTh:
        'ระบบตรวจสอบ Zip Slip, Symlink, Zip Bomb และบล็อกไฟล์สคริปต์อัตโนมัติ เอกสารใน ZIP จะไม่ถูกตีความเป็นคำสั่งระบบ',
    };

    if (input.mode === 'import' && safeToExtract.length > 0) {
      const batchId = `zip_${Date.now()}`;
      const importsRoot = assertSafeChildPath(projectDir, 'imports');
      fs.mkdirSync(importsRoot, { recursive: true });
      const archivePath = assertSafeChildPath(importsRoot, `${batchId}.zip`);
      fs.writeFileSync(archivePath, zipBuffer);

      const batchDir = assertSafeChildPath(importsRoot, batchId);
      fs.mkdirSync(batchDir, { recursive: true });
      for (const item of safeToExtract) {
        const outPath = assertSafeChildPath(batchDir, ...item.relPath.split('/'));
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, item.data);
      }
      result.savedArchivePath = `imports/${batchId}.zip`;
      result.extractedDir = `imports/${batchId}`;
    }

    return result;
  }
}
