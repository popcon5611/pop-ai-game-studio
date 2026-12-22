import { execFileSync, execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { collectPublicFiles } from './release-public-filter.mjs';

const rootDir = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const version = pkg.version || '2.2.0';
const tagVer = `v${version}`;
const cacheRoot = process.env.POP_STUDIO_CACHE_DIR?.trim() || os.tmpdir();
const stageBase = path.join(cacheRoot, `pop-${tagVer}-zip-stage`);
const stageDir = path.join(stageBase, `POP_AI_GAME_STUDIO_${tagVer}`);
const releaseDir = path.join(rootDir, 'data', `release-${tagVer}`);
const zipPath = path.join(releaseDir, `POP_AI_GAME_STUDIO_${tagVer}_Windows.zip`);
const manifestPath = path.join(releaseDir, `RELEASE_MANIFEST_${tagVer}.json`);

fs.rmSync(stageBase, { recursive: true, force: true });
fs.mkdirSync(stageDir, { recursive: true });
fs.mkdirSync(releaseDir, { recursive: true });

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

// 1. Copy canonical public release files (shared with OSS RC repo)
const tracked = execSync('git ls-files', { cwd: rootDir, encoding: 'utf8' })
  .split(/\r?\n/)
  .map((f) => f.trim())
  .filter(Boolean);

const publicFiles = collectPublicFiles(rootDir, tracked);
const zipFileHashes = {};

for (const norm of publicFiles) {
  const src = path.join(rootDir, norm);
  if (!fs.existsSync(src) || !fs.statSync(src).isFile()) continue;
  const dst = path.join(stageDir, norm);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  zipFileHashes[norm] = sha256File(dst);
}

// 2. Include pre-built dist/ and dist-server/ for fast instant startup
function copyDirWithHashes(srcDir, dstDir, relPrefix) {
  if (!fs.existsSync(srcDir)) return;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const s = path.join(srcDir, entry.name);
    const d = path.join(dstDir, entry.name);
    const r = `${relPrefix}/${entry.name}`;
    if (entry.isDirectory()) {
      fs.mkdirSync(d, { recursive: true });
      copyDirWithHashes(s, d, r);
    } else if (entry.isFile()) {
      fs.mkdirSync(path.dirname(d), { recursive: true });
      fs.copyFileSync(s, d);
      zipFileHashes[r] = sha256File(d);
    }
  }
}
copyDirWithHashes(path.join(rootDir, 'dist'), path.join(stageDir, 'dist'), 'dist');
copyDirWithHashes(path.join(rootDir, 'dist-server'), path.join(stageDir, 'dist-server'), 'dist-server');

// 3. Compress using PowerShell Compress-Archive (avoid single-quote issues via env vars)
if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
execFileSync(
  'powershell.exe',
  [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-Command',
    'Compress-Archive -Path $env:POP_STAGE_DIR -DestinationPath $env:POP_ZIP_PATH -CompressionLevel Optimal -Force',
  ],
  {
    stdio: 'inherit',
    env: { ...process.env, POP_STAGE_DIR: stageDir, POP_ZIP_PATH: zipPath },
  }
);

// 4. Verify zero forbidden files, no duplicate entries, and no path traversal
const entries = execFileSync(
  'powershell.exe',
  [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-Command',
    'Add-Type -AssemblyName System.IO.Compression.FileSystem; $z = [System.IO.Compression.ZipFile]::OpenRead($env:POP_ZIP_PATH); try { $z.Entries.FullName } finally { $z.Dispose() }',
  ],
  {
    encoding: 'utf8',
    env: { ...process.env, POP_ZIP_PATH: zipPath },
  }
)
  .split(/\r?\n/)
  .map((e) => e.trim())
  .filter(Boolean);

const leaked = entries.filter((e) =>
  /\.sqlite|vault\.dpapi\.json|\/\.env(\b|$)|node_modules\/|__pycache__\/|\.pyc$|tsubunova|\.(ckpt|pth|pt|onnx|safetensors)$/i.test(e)
);
if (leaked.length > 0) {
  console.error('[ZIP ERROR] Forbidden entries detected:', leaked);
  process.exit(1);
}
const traversal = entries.filter((e) => e.includes('..') || /^[A-Za-z]:/.test(e) || e.startsWith('/') || e.startsWith('\\'));
if (traversal.length > 0) {
  console.error('[ZIP ERROR] Path traversal entries detected:', traversal);
  process.exit(1);
}
const uniqueEntries = new Set(entries);
if (uniqueEntries.size !== entries.length) {
  console.error(`[ZIP ERROR] Duplicate entries detected: total=${entries.length} unique=${uniqueEntries.size}`);
  process.exit(1);
}

// 5. Emit RELEASE_MANIFEST_v2.2.0.json (OSS RC parity checked later in audit script)
const zipBuf = fs.readFileSync(zipPath);
const zipSha256 = crypto.createHash('sha256').update(zipBuf).digest('hex');
const sizeMB = (zipBuf.length / (1024 * 1024)).toFixed(2);
const zipOnlyFiles = Object.keys(zipFileHashes).filter((k) => k.startsWith('dist/') || k.startsWith('dist-server/')).sort();

const manifest = {
  version,
  generatedAt: new Date().toISOString(),
  zipFileName: path.basename(zipPath),
  zipSizeBytes: zipBuf.length,
  zipSha256,
  totalZipEntries: entries.length,
  publicSourceFileCount: publicFiles.length,
  zipOnlyBuildFileCount: zipOnlyFiles.length,
  zipOnlyRationale: 'dist/ and dist-server/ are pre-compiled build outputs included only in the Windows ZIP for instant first-time startup without running Vite/TypeScript during LAUNCH.cmd.',
  files: zipFileHashes,
};
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

console.log(`[ZIP OK] ${zipPath}`);
console.log(`[ZIP INFO] Entries=${entries.length}, PublicSource=${publicFiles.length}, Prebuilt=${zipOnlyFiles.length}, Size=${sizeMB} MB (${zipBuf.length} bytes), SHA256=${zipSha256}`);
console.log(`[MANIFEST OK] ${manifestPath}`);

fs.rmSync(stageBase, { recursive: true, force: true });
