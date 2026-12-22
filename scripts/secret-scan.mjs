import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
let scanDir = process.cwd();
let strictPortable = false;
let useFilesystem = false;
let jsonOutput = false;

for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--dir' && args[i + 1]) {
    scanDir = path.resolve(args[++i]);
    useFilesystem = true;
  } else if (a === '--fs') {
    useFilesystem = true;
  } else if (a === '--strict-portable') {
    strictPortable = true;
  } else if (a === '--json') {
    jsonOutput = true;
  }
}

function walkDir(dir, base = dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(base, full).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      walkDir(full, base, out);
    } else if (entry.isFile()) {
      out.push(rel);
    }
  }
  return out;
}

let files = [];
if (!useFilesystem && fs.existsSync(path.join(scanDir, '.git'))) {
  files = execSync('git ls-files', { cwd: scanDir, encoding: 'utf8' })
    .split(/\r?\n/)
    .map((f) => f.trim())
    .filter(Boolean);
} else {
  files = walkDir(scanDir);
}

const FORBIDDEN_PATH_PATTERNS = [
  { name: 'SQLite database file', re: /\.sqlite(-wal|-shm)?$/i },
  { name: 'DPAPI vault file', re: /vault\.dpapi\.json$/i },
  { name: 'Dotenv file', re: /(^|\/)\.env(\.|$)/i },
  { name: 'Backups directory', re: /(^|\/)backups\//i },
  { name: 'Test results directory', re: /^test-results\//i },
  { name: 'TsubuNova private file', re: /tsubunova/i },
  { name: 'AI model weight file', re: /\.(ckpt|pth|pt|onnx|safetensors|bin)$/i },
  { name: 'Python bytecode cache', re: /(^|\/)__pycache__\//i },
  { name: 'Compiled Python file', re: /\.pyc$/i },
];

const SECRET_PATTERNS = [
  { name: 'OpenAI-like API key', re: /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/g },
  { name: 'Anthropic API key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g },
  { name: 'Google AI API key', re: /\bAIza[0-9A-Za-z_-]{30,}\b/g },
  { name: 'POP Gateway token', re: /\bpop_ag_[A-Za-z0-9_-]{12,}\b/g },
  { name: 'GitHub classic token', re: /\bghp_[A-Za-z0-9]{20,}\b/g },
  { name: 'GitHub fine-grained token', re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g },
  { name: 'AWS access key', re: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: 'Slack token', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { name: 'Private key block', re: /BEGIN [A-Z ]*PRIVATE KEY/g },
  { name: 'Hardcoded password assignment', re: /(?:password|passwd|client_secret|api_key)\s*[:=]\s*["'](?!<|YOUR_|REPLACE_|env\.|\$|process\.env|\{\{)[A-Za-z0-9!@#$%^&*_.-]{8,}["']/gi },
  { name: 'Personal Windows account path', re: /C:(?:\\\\|\\|\/)Users(?:\\\\|\\|\/)popco\b/gi },
  { name: 'Antigravity brain path', re: /\.gemini(?:\\\\|\\|\/)antigravity(?:\\\\|\\|\/)brain\b/gi },
  { name: 'Personal Drive D project/cache path', re: /D:(?:\\\\|\\|\/)(?:AntigravityCache|AntigravityDownloads|POP_DevTools)\b/gi },
];

const STRICT_PORTABLE_PATTERNS = [
  { name: 'Hardcoded POP_AI_GAME_STUDIO absolute path', re: /[A-Z]:(?:\\\\|\\|\/)POP_AI_GAME_STUDIO(?:\\\\|\\|\/|\b)/gi },
  { name: 'Hardcoded AI3D absolute path', re: /[A-Z]:(?:\\\\|\\|\/)AI3D(?:\\\\|\\|\/|\b)/gi },
  { name: 'Hardcoded POP_AI_GAME_STUDIO_TESTS absolute path', re: /[A-Z]:(?:\\\\|\\|\/)POP_AI_GAME_STUDIO_TESTS(?:\\\\|\\|\/|\b)/gi },
];

const TEXT_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.mjs', '.cjs', '.json', '.md', '.html', '.css',
  '.bat', '.cmd', '.ps1', '.txt', '.yml', '.yaml', '.toml', '.py', '.sh',
  '.env', '.ini', '.cfg', '.xml', '.svg',
]);

const findings = [];
const activeSecretPatterns = strictPortable
  ? [...SECRET_PATTERNS, ...STRICT_PORTABLE_PATTERNS]
  : SECRET_PATTERNS;

for (const rel of files) {
  const normalized = rel.replace(/\\/g, '/');
  for (const fp of FORBIDDEN_PATH_PATTERNS) {
    if (fp.re.test(normalized)) {
      findings.push({ file: normalized, type: fp.name, detail: 'Forbidden path' });
    }
  }

  // Skip scanning the scanner & its unit test fixture definitions (they contain test patterns).
  if (normalized === 'scripts/secret-scan.mjs' || normalized === 'scripts/test-secret-scan.mjs') {
    continue;
  }

  const full = path.join(scanDir, rel);
  if (!fs.existsSync(full)) continue;
  const stat = fs.statSync(full);
  if (!stat.isFile() || stat.size > 4 * 1024 * 1024) continue;
  const ext = path.extname(rel).toLowerCase();
  const base = path.basename(rel);
  if (!TEXT_EXTENSIONS.has(ext) && base !== '.gitignore' && base !== 'LICENSE') continue;

  const content = fs.readFileSync(full, 'utf8');
  for (const sp of activeSecretPatterns) {
    sp.re.lastIndex = 0;
    const match = sp.re.exec(content);
    if (match) {
      findings.push({
        file: normalized,
        type: sp.name,
        detail: `Matched near offset ${match.index}`,
      });
    }
  }
}

if (jsonOutput) {
  console.log(JSON.stringify({
    scanDir,
    strictPortable,
    filesScanned: files.length,
    findingsCount: findings.length,
    findings,
  }, null, 2));
} else {
  console.log(`[secret-scan] Scanned ${files.length} files in ${scanDir}${strictPortable ? ' (strict-portable)' : ''}.`);
  if (findings.length === 0) {
    console.log('[secret-scan] PASS — 0 findings.');
  } else {
    console.error(`[secret-scan] FAIL — ${findings.length} finding(s):`);
    for (const f of findings) {
      console.error(`  - [${f.type}] ${f.file}: ${f.detail}`);
    }
  }
}

process.exit(findings.length === 0 ? 0 : 1);
