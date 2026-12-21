import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const files = execSync('git ls-files', { cwd: rootDir, encoding: 'utf8' })
  .split(/\r?\n/)
  .map((f) => f.trim())
  .filter(Boolean);

const FORBIDDEN_PATH_PATTERNS = [
  { name: 'SQLite database file', re: /\.sqlite(-wal|-shm)?$/i },
  { name: 'DPAPI vault file', re: /vault\.dpapi\.json$/i },
  { name: 'Dotenv file', re: /(^|\/)\.env(\.|$)/i },
  { name: 'Backups directory', re: /(^|\/)backups\//i },
  { name: 'Test results directory', re: /^test-results\//i },
];

const SECRET_PATTERNS = [
  { name: 'OpenAI-like API key', re: /\bsk-[A-Za-z0-9_-]{20,}\b/g },
  { name: 'Google AI API key', re: /\bAIza[0-9A-Za-z_-]{30,}\b/g },
  { name: 'POP Gateway token', re: /\bpop_ag_[A-Za-z0-9_-]{12,}\b/g },
  { name: 'GitHub classic token', re: /\bghp_[A-Za-z0-9]{20,}\b/g },
  { name: 'GitHub fine-grained token', re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g },
  { name: 'Private key block', re: /BEGIN [A-Z ]*PRIVATE KEY/g },
  { name: 'Hardcoded Windows user path (backslash)', re: /C:\\Users\\popco/gi },
  { name: 'Hardcoded Windows user path (slash)', re: /C:\/Users\/popco/gi },
];

const TEXT_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.mjs', '.cjs', '.json', '.md', '.html', '.css', '.bat', '.cmd', '.ps1', '.txt', '.yml', '.yaml',
]);

const findings = [];

for (const rel of files) {
  const normalized = rel.replace(/\\/g, '/');
  for (const fp of FORBIDDEN_PATH_PATTERNS) {
    if (fp.re.test(normalized)) {
      findings.push({ file: normalized, type: fp.name, detail: 'Forbidden tracked path' });
    }
  }

  if (normalized === 'scripts/secret-scan.mjs') continue;

  const full = path.join(rootDir, rel);
  if (!fs.existsSync(full)) continue;
  const stat = fs.statSync(full);
  if (!stat.isFile() || stat.size > 2 * 1024 * 1024) continue;
  const ext = path.extname(rel).toLowerCase();
  if (!TEXT_EXTENSIONS.has(ext) && path.basename(rel) !== '.gitignore') continue;

  const content = fs.readFileSync(full, 'utf8');
  for (const sp of SECRET_PATTERNS) {
    sp.re.lastIndex = 0;
    const match = sp.re.exec(content);
    if (match) {
      findings.push({
        file: normalized,
        type: sp.name,
        detail: `Matched pattern near offset ${match.index}`,
      });
    }
  }
}

console.log(`[secret-scan] Scanned ${files.length} tracked files.`);
if (findings.length === 0) {
  console.log('[secret-scan] PASS — 0 findings.');
  process.exit(0);
}

console.error(`[secret-scan] FAIL — ${findings.length} finding(s):`);
for (const f of findings) {
  console.error(`  - [${f.type}] ${f.file}: ${f.detail}`);
}
process.exit(1);
