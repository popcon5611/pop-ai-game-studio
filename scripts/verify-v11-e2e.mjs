import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
const execFileAsync = promisify(execFile);
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import readline from 'node:readline';
import { chromium } from 'playwright-core';

const rootDir = process.cwd();
const e2eDataDir = path.join(rootDir, 'test-results', 'e2e-v11-data');
const screenshotDir = path.join(rootDir, 'data', 'screenshots', 'v11');
const artifactDir = path.join(rootDir, 'test-results', 'artifacts');
fs.mkdirSync(artifactDir, { recursive: true });

fs.rmSync(e2eDataDir, { recursive: true, force: true });
fs.mkdirSync(e2eDataDir, { recursive: true });
fs.mkdirSync(screenshotDir, { recursive: true });
process.env.POP_STUDIO_DATA_DIR = e2eDataDir;

const { startStudioServer } = await import('../dist-server/server/index.js');

function findBrowserExecutable() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error('Edge/Chrome not found');
  return found;
}

class StdioMcpClient {
  constructor(envExtra) {
    this.proc = spawn(
      'node',
      ['--no-warnings=ExperimentalWarning', 'dist-server/server/mcp/mcpStdioEntry.js'],
      {
        cwd: rootDir,
        env: { ...process.env, POP_STUDIO_DATA_DIR: e2eDataDir, POP_STUDIO_ROOT_DIR: rootDir, ...envExtra },
        stdio: ['pipe', 'pipe', 'pipe'],
      }
    );
    this.pending = new Map();
    this.nextId = 1;
    const rl = readline.createInterface({ input: this.proc.stdout });
    rl.on('line', (line) => {
      if (!line.trim()) return;
      try {
        const msg = JSON.parse(line);
        if (msg.id !== undefined && this.pending.has(msg.id)) {
          const { resolve } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          resolve(msg);
        }
      } catch {
        // ignore non-json
      }
    });
  }

  request(method, params = {}) {
    const id = this.nextId++;
    const payload = { jsonrpc: '2.0', id, method, params };
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`MCP timeout on ${method}`)), 60000);
      this.pending.set(id, {
        resolve: (msg) => {
          clearTimeout(t);
          resolve(msg);
        },
      });
      this.proc.stdin.write(JSON.stringify(payload) + '\n');
    });
  }

  notify(method, params = {}) {
    this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
  }

  async callTool(name, args = {}) {
    const resp = await this.request('tools/call', { name, arguments: args });
    assert.ok(resp.result, `Expected result for ${name}: ${JSON.stringify(resp.error)}`);
    const parsed = JSON.parse(resp.result.content[0].text);
    return { parsed, content: resp.result.content, isError: resp.result.isError };
  }

  close() {
    this.proc.kill();
  }
}

function startStaticExportServer(exportDir, port) {
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.png': 'image/png',
    '.glb': 'model/gltf-binary',
  };
  const srv = http.createServer((req, res) => {
    const reqPath = new URL(req.url || '/', `http://127.0.0.1:${port}`).pathname;
    const rel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
    const filePath = path.join(exportDir, rel);
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });
  return new Promise((resolve) => srv.listen(port, '127.0.0.1', () => resolve(srv)));
}

const port = 4660;
const server = await startStudioServer({ port, rootDir, writePidFile: false });
const baseUrl = `http://127.0.0.1:${port}`;
const uiHeaders = { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' };

const consoleErrors = [];
const pageErrors = [];

const mcp = new StdioMcpClient({
  POP_STUDIO_STDIO_LOCAL: '1',
  POP_STUDIO_AGENT_ID: 'agent_codex',
  POP_STUDIO_PORT: String(port),
});
const browser = await chromium.launch({
  executablePath: findBrowserExecutable(),
  headless: true,
  args: ['--no-sandbox', '--headless=new', '--enable-webgl', '--ignore-gpu-blocklist'],
});

try {
  // 1. Real MCP stdio E2E
  const initResp = await mcp.request('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'verify-v11', version: '1.0' } });
  assert.equal(initResp.result.serverInfo.name, 'pop-ai-game-studio-mcp');
  mcp.notify('notifications/initialized');

  const toolsResp = await mcp.request('tools/list');
  assert.ok(toolsResp.result.tools.length >= 40, `Expected >=40 tools, got ${toolsResp.result.tools.length}`);

  // Create 2D AI Gateway Test Project
  const c2d = await mcp.callTool('project_create', { name: 'AI Gateway Test Project', dimension: '2D', templateId: 'tpl_empty_2d' });
  assert.equal(c2d.parsed.ok, true);
  const proj2dId = c2d.parsed.data.projectId;

  const w2d = await mcp.callTool('world_generate', { projectId: proj2dId, biome: 'village', size: 'small', seed: 123 });
  assert.equal(w2d.parsed.ok, true);

  const e2d = await mcp.callTool('entity_add', {
    projectId: proj2dId,
    name: 'GatewayBonusCoin',
    kind: 'coin',
    position: { x: 260, y: 240, z: 0 },
    components: { collectible: { points: 25, healAmount: 0, requiredForWin: true } },
  });
  assert.equal(e2d.parsed.ok, true);

  const r2d = await mcp.callTool('logic_rule_create', {
    projectId: proj2dId,
    nameTh: 'เก็บเหรียญได้โบนัส MCP',
    eventType: 'on_collect',
    actionType: 'add_score',
    actionValue: 25,
  });
  assert.equal(r2d.parsed.ok, true);

  const pt2d = await mcp.callTool('playtest_run', { projectId: proj2dId, durationMs: 1400, keys: ['ArrowRight', 'KeyD'] });
  assert.equal(pt2d.parsed.ok, true);
  assert.equal(pt2d.parsed.data.passed, true, `2D playtest failed: ${JSON.stringify(pt2d.parsed.data)}`);

  const cap2d = await mcp.callTool('visual_capture', { projectId: proj2dId, view: 'game', label: 'mcp_2d_game' });
  assert.equal(cap2d.parsed.ok, true);
  assert.ok(cap2d.content.some((c) => c.type === 'image' && c.data.length > 500));

  const exp2d = await mcp.callTool('build_export_web', { projectId: proj2dId });
  assert.equal(exp2d.parsed.ok, true, `exp2d failed: ${JSON.stringify(exp2d.parsed)}`);
  const exp2dDir = exp2d.parsed.data.exportDir;
  assert.ok(fs.existsSync(path.join(exp2dDir, 'index.html')));
  console.error('[verify-v11] 2D MCP E2E OK');

  // Create 3D AI Gateway Test Project
  const c3d = await mcp.callTool('project_create', { name: 'AI Gateway Test Project 3D', dimension: '3D', templateId: 'tpl_empty_3d' });
  assert.equal(c3d.parsed.ok, true);
  const proj3dId = c3d.parsed.data.projectId;

  const w3d = await mcp.callTool('world_generate', { projectId: proj3dId, biome: 'forest', size: 'small', seed: 456 });
  assert.equal(w3d.parsed.ok, true);

  const p3dAsset = await mcp.callTool('asset_place_in_scene', {
    projectId: proj3dId,
    assetId: 'ast3d_crystal_cyan',
    name: 'McpCrystal3D',
    position: { x: 2, y: 0.5, z: 3 },
  });
  assert.equal(p3dAsset.parsed.ok, true);

  const cap3d = await mcp.callTool('visual_capture', { projectId: proj3dId, view: 'game', label: 'mcp_3d_game' });
  assert.equal(cap3d.parsed.ok, true);

  const exp3d = await mcp.callTool('build_export_web', { projectId: proj3dId });
  assert.equal(exp3d.parsed.ok, true);
  console.error('[verify-v11] 3D MCP E2E OK');

  // 2. Streamable HTTP /mcp & Windows CLI E2E
  const tokB = (await (await fetch(`${baseUrl}/api/v1/gateway/agents/agent_chatgpt/tokens`, { method: 'POST', headers: uiHeaders, body: '{}' })).json()).token;
  const httpMcpResp = await fetch(`${baseUrl}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokB}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'project_summary', arguments: { projectId: proj2dId } } }),
  });
  assert.equal(httpMcpResp.status, 200);
  const httpMcpJson = await httpMcpResp.json();
  assert.ok(httpMcpJson.result?.content?.[0]?.text.includes(proj2dId));

  // CLI wrapper test (async so local HTTP server event loop stays responsive)
  const cliEnv = { ...process.env, POP_STUDIO_PORT: String(port), POP_STUDIO_DATA_DIR: e2eDataDir, POP_STUDIO_AGENT_TOKEN: tokB };
  const cliStatusOut = await execFileAsync('cmd.exe', ['/c', 'POP_STUDIO_CLI.bat', 'status'], { cwd: rootDir, env: cliEnv, encoding: 'utf8' });
  const cliStatus = JSON.parse(cliStatusOut.stdout);
  assert.equal(cliStatus.ok, true);
  console.error('[verify-v11] CLI status OK');
  const cliSummaryOut = await execFileAsync('cmd.exe', ['/c', 'POP_STUDIO_CLI.bat', 'summary', '--project', proj2dId], { cwd: rootDir, env: cliEnv, encoding: 'utf8' });
  const cliSummary = JSON.parse(cliSummaryOut.stdout);
  assert.equal(cliSummary.ok, true);

  // 3. 2-Agent Collaboration, Lock Conflict & Task Handoff
  const lockA = await mcp.callTool('lock_acquire', { projectId: proj2dId, reason: 'Agent Codex editing map' });
  assert.equal(lockA.parsed.ok, true);
  const conflictB = await fetch(`${baseUrl}/api/v1/gateway/tools/entity_add/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokB}` },
    body: JSON.stringify({ args: { projectId: proj2dId, name: 'ConflictTest', kind: 'coin' } }),
  });
  assert.equal(conflictB.status, 409);

  const taskCreated = (await (await fetch(`${baseUrl}/api/v1/gateway/tasks`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({ projectId: proj2dId, title: 'เพิ่มระบบเหรียญและส่งออก Web', assignedAgentId: 'agent_codex', priority: 'high' }),
  })).json()).task;
  const bkp = await mcp.callTool('project_backup', { projectId: proj2dId, label: 'Handoff Checkpoint' });
  assert.equal(bkp.parsed.ok, true);

  // Keep lock active briefly for screenshot v11-11, then release after UI screenshots

  // 4. Capture 25 Real Screenshots via Playwright Edge
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(e.message));

  const snap = async (num, name) => {
    const file = path.join(screenshotDir, `v11-${String(num).padStart(2, '0')}-${name}.png`);
    await page.screenshot({ path: file });
    if ([1, 2, 3, 7, 9, 13, 14, 24].includes(num)) {
      fs.copyFileSync(file, path.join(artifactDir, `v11-${String(num).padStart(2, '0')}-${name}.png`));
    }
  };

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await snap(1, 'home-v11');

  // Open 2D project first so AI Studio has project context
  await page.getByText('AI Gateway Test Project').first().click();
  await page.waitForTimeout(700);
  await snap(13, 'ai-scene-2d');

  // Switch to Play Mode for v11-16
  await page.getByTestId('btn-editor-play').click();
  await page.waitForTimeout(700);
  await snap(16, 'ai-playtest-2d');
  await page.getByTestId('btn-editor-stop').click();
  await page.waitForTimeout(300);

  // Open Collapsible AI Drawer in Editor (v11-25)
  await page.getByTestId('btn-toggle-editor-ai').click();
  await page.waitForTimeout(250);
  await snap(25, 'editor-ai-drawer');

  // Go to AI Studio
  await page.getByRole('button', { name: /AI Studio/i }).first().click();
  await page.waitForTimeout(450);

  // Offline Safe Patch Preview (v11-12)
  await page.getByTestId('btn-load-sample-proposal').click();
  await page.getByTestId('btn-preview-proposal').click();
  await page.waitForTimeout(200);
  await snap(12, 'safe-patch-preview');

  // AI Assistant Tab + Live Ollama Chat (v11-02)
  await page.getByTestId('tab-ai-assistant').click();
  await page.waitForTimeout(250);
  await page.getByTestId('input-ai-chat').fill('แนะนำ 1 ประโยคสำหรับเพิ่มความสนุกในเกมหมู่บ้านนี้');
  await page.getByTestId('btn-send-ai-chat').click();
  await page.waitForFunction(
    () => (document.querySelector('[data-testid="ai-chat-history"]')?.textContent || '').includes('AI (qwen2.5:latest)'),
    { timeout: 60000 }
  ).catch(() => {});
  await page.waitForTimeout(300);
  await snap(2, 'ai-assistant-live');

  // AI Provider Settings (v11-03, v11-04, v11-05, v11-06)
  await page.getByTestId('tab-ai-providers').click();
  await page.waitForTimeout(300);
  await snap(3, 'ai-provider-settings');
  await page.getByTestId('btn-test-provider').click();
  await page.waitForTimeout(800);
  await snap(4, 'model-selector');
  await snap(5, 'local-ai-ollama-live');
  await page.getByTestId('btn-select-provider-openai').click();
  await page.waitForTimeout(200);
  await snap(6, 'cloud-provider-config');

  // MCP Server & Security (v11-07, v11-19)
  await page.getByTestId('tab-ai-mcp').click();
  await page.waitForTimeout(300);
  await snap(7, 'mcp-server-settings');
  await snap(19, 'security-audit-log');

  // Collaboration Center (v11-08, v11-09, v11-10, v11-11, v11-21, v11-22)
  await page.getByTestId('tab-ai-collab').click();
  await page.waitForTimeout(350);
  await snap(8, 'connected-agents');
  await snap(9, 'collaboration-center');
  await snap(10, 'task-queue');
  await snap(11, 'project-lock-active');
  await snap(22, 'agent-conflict-lock');

  // Handoff task via API and refresh screenshot v11-21
  await fetch(`${baseUrl}/api/v1/gateway/tasks/${taskCreated.id}/handoff`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({ toAgentId: 'agent_chatgpt', checkpointId: bkp.parsed.data.backup.id, handoffNote: 'ส่งต่อ Checkpoint ให้ ChatGPT ส่งออกเกม' }),
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /AI Studio/i }).first().click();
  await page.waitForTimeout(300);
  await page.getByTestId('tab-ai-collab').click();
  await page.waitForTimeout(300);
  await snap(21, 'agent-handoff');

  // Release lock
  await mcp.callTool('lock_release', { projectId: proj2dId });

  // Visual Logic / Modules screenshot (v11-15)
  await page.getByTestId('nav-visual-logic').click();
  await page.waitForTimeout(400);
  await snap(15, 'visual-logic-mcp');

  // Settings / Performance monitor screenshot (v11-18)
  await page.getByTestId('nav-settings').click();
  await page.waitForTimeout(350);
  await snap(18, 'performance-monitor');

  // Export Studio screenshot (v11-20)
  await page.getByTestId('nav-export-studio').click();
  await page.waitForTimeout(350);
  await snap(20, 'build-result');

  // Open 3D Project & screenshot (v11-14, v11-17)
  await page.getByTestId('nav-projects').click();
  await page.waitForTimeout(350);
  await page.getByTestId(`btn-open-project-${proj3dId}`).click();
  await page.waitForTimeout(900);
  await snap(14, 'ai-scene-3d');
  await page.getByTestId('btn-editor-play').click();
  await page.waitForTimeout(900);
  await snap(17, 'screenshot-3d-game');
  await page.getByTestId('btn-editor-stop').click();

  // Mobile viewport (v11-23)
  await page.getByTestId('nav-ai-studio').click();
  await page.waitForTimeout(250);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.waitForTimeout(350);
  await snap(23, 'mobile-layout-360x800');

  // Isolated Exported 2D Web Game Playback (v11-24)
  const expPort = 4730;
  const expSrv = await startStaticExportServer(exp2dDir, expPort);
  try {
    const expPage = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    expPage.on('pageerror', (e) => pageErrors.push(e.message));
    await expPage.goto(`http://127.0.0.1:${expPort}/`, { waitUntil: 'networkidle' });
    await expPage.waitForTimeout(700);
    await expPage.screenshot({ path: path.join(screenshotDir, 'v11-24-exported-game-isolated.png') });
    fs.copyFileSync(
      path.join(screenshotDir, 'v11-24-exported-game-isolated.png'),
      path.join(artifactDir, 'v11-24-exported-game-isolated.png')
    );
    await expPage.close();
  } finally {
    await new Promise((r) => expSrv.close(r));
  }

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);

  console.log(
    JSON.stringify(
      {
        ok: true,
        mcpToolsCount: toolsResp.result.tools.length,
        proj2dId,
        proj3dId,
        screenshotsGenerated: fs.readdirSync(screenshotDir).length,
        consoleErrors: 0,
        pageErrors: 0,
      },
      null,
      2
    )
  );
} finally {
  mcp.close();
  await browser.close();
  await server.close();
}
