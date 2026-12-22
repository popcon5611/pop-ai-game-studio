import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const rootDir = path.resolve(process.cwd());
const startBat = path.join(rootDir, 'START_STUDIO.bat');
const stopBat = path.join(rootDir, 'STOP_STUDIO.bat');

console.log('[Launcher Test] Starting START_STUDIO.bat --no-window...');
execFileSync('cmd.exe', ['/c', startBat, '--no-window'], { cwd: rootDir, stdio: 'inherit' });

const healthRes = await fetch('http://127.0.0.1:4577/api/v1/system/health');
assert.equal(healthRes.status, 200);
const health = await healthRes.json();
assert.equal(health.status, 'healthy');
console.log(`[Launcher Test] Health OK: PID=${health.pid}, RSS=${health.memory.rssMB} MB`);

console.log('[Launcher Test] Stopping STOP_STUDIO.bat...');
execFileSync('cmd.exe', ['/c', stopBat], { cwd: rootDir, stdio: 'inherit' });

await new Promise((r) => setTimeout(r, 600));
let stopped = false;
try {
  await fetch('http://127.0.0.1:4577/api/v1/system/health');
} catch {
  stopped = true;
}
assert.equal(stopped, true, 'Expected server on port 4577 to be stopped after STOP_STUDIO.bat');
console.log('[Launcher Test] PASS: START_STUDIO.bat and STOP_STUDIO.bat lifecycle verified.');
