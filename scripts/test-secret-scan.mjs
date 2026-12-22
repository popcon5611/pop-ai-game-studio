import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const scannerPath = path.join(scriptDir, 'secret-scan.mjs');

function runScanner(dir, strictPortable = true) {
  const args = [scannerPath, '--dir', dir, '--fs', '--json'];
  if (strictPortable) args.push('--strict-portable');
  try {
    const out = execFileSync(process.execPath, args, { encoding: 'utf8' });
    return { status: 0, report: JSON.parse(out) };
  } catch (err) {
    const out = err.stdout || '{}';
    return { status: err.status || 1, report: JSON.parse(out) };
  }
}

const tempRoot = fs.mkdtempSync(path.join(process.env.POP_STUDIO_TEST_TMP || os.tmpdir(), 'pop-sec-test-'));
try {
  // Positive cases: must be detected (FAIL)
  const posDir = path.join(tempRoot, 'positive');
  fs.mkdirSync(path.join(posDir, 'scripts', '__pycache__'), { recursive: true });
  const tokA = 'sk-' + '1234567890abcdefghij1234';
  const tokB = 'ghp_' + '1234567890abcdefghij1234';
  const tokC = 'AIza' + '1234567890abcdefghij1234567890ab';
  const userSingle = ['C:', 'Users', 'popco', '.codex', 'config.toml'].join('\\');
  const userDouble = ['C:', 'Users', 'popco', '.codex', 'config.toml'].join('\\\\');
  const userSlash = ['C:', 'Users', 'popco', '.gemini', 'antigravity', 'brain', 'abc'].join('/');
  const hardD = ['D:', 'POP_AI_GAME_STUDIO', 'dist-server'].join('\\');
  const hardAI = ['D:', 'AI3D', 'TripoSR'].join('\\');
  const privKey = '-----' + 'BEGIN RSA PRIVATE KEY' + '-----';
  const pwdLine = 'password = "' + 'SuperSecret99!' + '"';

  fs.writeFileSync(path.join(posDir, 'config.toml'), `path = "${userDouble}"\napi = "${tokA}"\n`, 'utf8');
  fs.writeFileSync(path.join(posDir, 'worker.py'), `p = r"${userSingle}"\nai = r"${hardAI}"\n`, 'utf8');
  fs.writeFileSync(path.join(posDir, 'note.md'), `see ${userSlash} and ${hardD}\n`, 'utf8');
  fs.writeFileSync(path.join(posDir, 'keys.json'), JSON.stringify({ g: tokB, k: tokC, p: privKey }), 'utf8');
  fs.writeFileSync(path.join(posDir, 'run.cmd'), `echo ${pwdLine}\n`, 'utf8');
  fs.writeFileSync(path.join(posDir, 'scripts', '__pycache__', 'mod.pyc'), 'binary', 'utf8');
  fs.writeFileSync(path.join(posDir, 'model.safetensors'), 'fake', 'utf8');

  const pos = runScanner(posDir, true);
  assert.equal(pos.status, 1, 'Expected positive fixture to FAIL');
  const posTypes = new Set(pos.report.findings.map((f) => f.type));
  for (const expected of [
    'OpenAI-like API key',
    'GitHub classic token',
    'Google AI API key',
    'Private key block',
    'Personal Windows account path',
    'Antigravity brain path',
    'Hardcoded POP_AI_GAME_STUDIO absolute path',
    'Hardcoded AI3D absolute path',
    'Hardcoded password assignment',
    'Python bytecode cache',
    'AI model weight file',
  ]) {
    assert.ok(posTypes.has(expected), `Missing expected detection: ${expected} (got: ${[...posTypes].join(', ')})`);
  }

  // Negative cases: clean portable files must PASS (0 findings)
  const negDir = path.join(tempRoot, 'negative');
  fs.mkdirSync(negDir, { recursive: true });
  fs.writeFileSync(
    path.join(negDir, 'config.toml'),
    'root = "<STUDIO_INSTALL_DIR>"\nconfig = "%USERPROFILE%\\.codex\\config.toml"\n',
    'utf8'
  );
  fs.writeFileSync(
    path.join(negDir, 'worker.py'),
    'import os\nroot = os.environ.get("POP_TRIPOSR_DIR", "")\n',
    'utf8'
  );
  fs.writeFileSync(
    path.join(negDir, 'README.md'),
    'Set `POP_PYTHON_EXE` or use relative path `./scripts/launch.mjs`.\npassword = "<YOUR_PASSWORD>"\n',
    'utf8'
  );

  const neg = runScanner(negDir, true);
  assert.equal(neg.status, 0, `Expected negative fixture to PASS, got: ${JSON.stringify(neg.report.findings)}`);
  assert.equal(neg.report.findingsCount, 0);

  console.log(`[test-secret-scan] PASS — Positive detected ${pos.report.findingsCount} findings across ${posTypes.size} rules; Negative had 0 findings.`);
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
