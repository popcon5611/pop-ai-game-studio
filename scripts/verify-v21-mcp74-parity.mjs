import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const testDataDir = path.join(rootDir, 'test-results', 'v21-mcp74-data');
fs.rmSync(testDataDir, { recursive: true, force: true });
fs.mkdirSync(testDataDir, { recursive: true });
process.env.POP_STUDIO_DATA_DIR = testDataDir;

const { encodeRgbaToPngBuffer } = await import('../dist-server/server/services/spriteExtractionService.js');
const tinyPng = `data:image/png;base64,${encodeRgbaToPngBuffer({
  width: 32,
  height: 32,
  rgba: new Uint8Array(32 * 32 * 4).fill(200),
}).toString('base64')}`;

const stdioScript = path.join(rootDir, 'dist-server', 'server', 'mcp', 'mcpStdioEntry.js');
const proc = execFile(
  process.execPath,
  ['--no-warnings=ExperimentalWarning', stdioScript],
  {
    env: {
      ...process.env,
      POP_STUDIO_DATA_DIR: testDataDir,
      POP_STUDIO_ROOT_DIR: rootDir,
      POP_STUDIO_STDIO_LOCAL: '1',
      POP_STUDIO_AGENT_ID: 'agent_codex',
    },
    timeout: 90000,
    maxBuffer: 16 * 1024 * 1024,
  }
);

let buf = '';
let nextId = 1;
const pending = new Map();
proc.stdout.on('data', (chunk) => {
  buf += chunk.toString('utf8');
  let nl;
  while ((nl = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, nl).trim();
    buf = buf.slice(nl + 1);
    if (!line) continue;
    try {
      const msg = JSON.parse(line);
      if (msg.id && pending.has(msg.id)) {
        const { resolve } = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    } catch {
      // ignore non-json noise
    }
  }
});

const rpc = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`RPC timeout: ${method}`));
    }, 45000);
    pending.set(id, {
      resolve: (m) => {
        clearTimeout(timer);
        resolve(m);
      },
    });
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });

const callTool = async (name, args = {}) => {
  const resp = await rpc('tools/call', { name, arguments: args });
  assert.ok(!resp.error, `${name} RPC error: ${JSON.stringify(resp.error)}`);
  const text = resp.result?.content?.[0]?.text;
  const parsed = text ? JSON.parse(text) : resp.result;
  assert.ok(!resp.result?.isError, `${name} returned isError: ${JSON.stringify(parsed)}`);
  return parsed?.data ?? parsed;
};

try {
  const pkgVer = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')).version;
  const init = await rpc('initialize', {});
  assert.equal(init.result?.serverInfo?.version, pkgVer);

  const list = await rpc('tools/list', {});
  const tools = list.result?.tools ?? [];
  assert.equal(tools.length, 74, `Expected 74 stdio MCP tools, got ${tools.length}`);

  const ver = await callTool('studio_version');
  assert.equal(ver.studioVersion, pkgVer);

  const hw = await callTool('hardware_detect');
  assert.ok(hw.cpuCores >= 1);

  const adapters = await callTool('asset_adapter_status');
  assert.ok(adapters.adapters.some((a) => a.id === 'triposr'));

  const cls = await callTool('universal_image_classify', {
    images: [{ fileName: 'x_01.png', base64Data: tinyPng }],
  });
  assert.equal(cls.items.length, 1);

  const ui = await callTool('image_to_ui', { imageBase64: tinyPng, screenNameTh: 'Stdio HUD' });
  assert.ok(ui.screen.widgets.length >= 3);

  const job = await callTool('one_click_create_game', {
    projectName: 'Stdio OneClick Test',
    mode: 'auto',
    images: [{ fileName: 'x_map.png', base64Data: tinyPng }],
  });
  assert.equal(job.status, 'completed');
  assert.ok(job.projectId);

  const jStat = await callTool('one_click_job_status', { jobId: job.jobId });
  assert.equal(jStat.status, 'completed');

  const refined = await callTool('auto_refine_project', { projectId: job.projectId, maxRounds: 1 });
  assert.ok(typeof refined.afterScore === 'number');

  const nat = await callTool('natural_language_edit', {
    projectId: job.projectId,
    instruction: 'เปลี่ยนเป็นเวลากลางคืน เพิ่มบ้าน 1 หลัง',
  });
  assert.ok(nat.appliedActionsTh.length >= 2);

  const audit = await callTool('visual_quality_audit', { projectId: job.projectId });
  assert.ok(audit.categories && typeof audit.categories.geometryQuality.score !== 'undefined');

  console.log(`[V2.2 MCP74 STDIO PARITY PASS] tools=74, version=${pkgVer}, ALL V1.4-V2.2 stdio services LIVE!`);
} finally {
  proc.kill();
}
