import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const testDataDir = path.join(rootDir, 'test-results', 'v11-unit-data');
fs.rmSync(testDataDir, { recursive: true, force: true });
fs.mkdirSync(testDataDir, { recursive: true });
process.env.POP_STUDIO_DATA_DIR = testDataDir;

const { startStudioServer } = await import('../dist-server/server/index.js');
const { resolveStudioPaths, StudioDatabase } = await import('../dist-server/server/db/sqliteDb.js');
const { SecretStoreService } = await import('../dist-server/server/services/secretStoreService.js');

const port = 4651;
const server = await startStudioServer({ port, rootDir, writePidFile: false });
const baseUrl = `http://127.0.0.1:${port}`;
const uiHeaders = { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' };

test.after(async () => {
  await server.close();
});

test('1. Windows DPAPI SecretStore & Secret Redaction', () => {
  const paths = resolveStudioPaths(rootDir);
  const store = new SecretStoreService(paths.dataDir);
  const fakeKey = 'sk-' + 'test-secret-value-1234567890';
  store.setSecret('unit_test_key', fakeKey);
  assert.equal(store.hasSecret('unit_test_key'), true);
  assert.equal(store.getSecret('unit_test_key'), fakeKey);

  const vaultRaw = fs.readFileSync(path.join(paths.dataDir, 'secrets', 'vault.dpapi.json'), 'utf8');
  assert.equal(vaultRaw.includes(fakeKey), false, 'Plaintext secret must NEVER appear in DPAPI vault file');

  const fakeTok = 'pop_ag_' + '1234567890abcdef1234567890abcdef';
  const redacted = store.redactSecrets(`Authorization: Bearer ${fakeTok} key=${fakeKey}`);
  assert.equal(redacted.includes(fakeKey), false);
  assert.equal(redacted.includes('pop_' + 'ag_1234567890'), false);
  assert.equal(store.deleteSecret('unit_test_key'), true);
  assert.equal(store.hasSecret('unit_test_key'), false);
});

test('2. Gateway Auth, Scope Enforcement, Project Allowlist, Origin Guard & Revocation', async () => {
  // Missing token -> 401
  const noAuthRes = await fetch(`${baseUrl}/api/v1/gateway/tools/studio_status/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ args: {} }),
  });
  assert.equal(noAuthRes.status, 401);

  // Evil external Origin -> 403
  const evilOriginRes = await fetch(`${baseUrl}/api/v1/gateway/mcp-status`, {
    headers: { Origin: 'https://evil-attacker.example' },
  });
  assert.equal(evilOriginRes.status, 403);

  // Create scoped read-only agent restricted to proj_allowed_only
  const agentRes = await fetch(`${baseUrl}/api/v1/gateway/agents`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({
      id: 'agent_readonly_test',
      name: 'ReadOnly Tester',
      kind: 'custom',
      scopes: ['read'],
      allowedProjects: ['proj_allowed_only'],
      enabled: true,
    }),
  });
  assert.equal(agentRes.status, 200);

  const tokRes = await fetch(`${baseUrl}/api/v1/gateway/agents/agent_readonly_test/tokens`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({ label: 'unit-read' }),
  });
  assert.equal(tokRes.status, 201);
  const { token, meta } = await tokRes.json();

  // Read tool works
  const okRead = await fetch(`${baseUrl}/api/v1/gateway/tools/studio_status/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ args: {} }),
  });
  assert.equal(okRead.status, 200);

  // Mutating tool rejected with 403 FORBIDDEN (missing edit scope)
  const deniedEdit = await fetch(`${baseUrl}/api/v1/gateway/tools/project_create/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ args: { name: 'Should Fail' } }),
  });
  assert.equal(deniedEdit.status, 403);

  // Unauthorized project rejected with 403 FORBIDDEN
  const deniedProj = await fetch(`${baseUrl}/api/v1/gateway/tools/project_summary/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ args: { projectId: 'proj_other_secret' } }),
  });
  assert.equal(deniedProj.status, 403);

  // Revoke token -> subsequent call fails with 401
  const revRes = await fetch(`${baseUrl}/api/v1/gateway/tokens/${meta.id}`, {
    method: 'DELETE',
    headers: uiHeaders,
  });
  assert.equal(revRes.status, 200);

  const afterRevoke = await fetch(`${baseUrl}/api/v1/gateway/tools/studio_status/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ args: {} }),
  });
  assert.equal(afterRevoke.status, 401);
});

test('3. Concurrency Lock Conflict (409), OCC Revision Conflict (409) & Task Queue Handoff', async () => {
  // Provision two full agents
  await fetch(`${baseUrl}/api/v1/gateway/agents`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({ id: 'agent_a', name: 'Agent A', kind: 'codex' }),
  });
  await fetch(`${baseUrl}/api/v1/gateway/agents`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({ id: 'agent_b', name: 'Agent B', kind: 'chatgpt' }),
  });
  const tokA = (await (await fetch(`${baseUrl}/api/v1/gateway/agents/agent_a/tokens`, { method: 'POST', headers: uiHeaders, body: '{}' })).json()).token;
  const tokB = (await (await fetch(`${baseUrl}/api/v1/gateway/agents/agent_b/tokens`, { method: 'POST', headers: uiHeaders, body: '{}' })).json()).token;

  // Agent A creates project
  const createRes = await fetch(`${baseUrl}/api/v1/gateway/tools/project_create/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokA}` },
    body: JSON.stringify({ args: { name: 'Conflict Test Game', dimension: '2D' } }),
  });
  const created = await createRes.json();
  assert.equal(created.ok, true);
  const projectId = created.data.projectId;
  const rev1 = created.data.revision;

  // Agent A locks project
  const lockRes = await fetch(`${baseUrl}/api/v1/gateway/tools/lock_acquire/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokA}` },
    body: JSON.stringify({ args: { projectId, reason: 'Agent A editing' } }),
  });
  assert.equal(lockRes.status, 200);

  // Agent B tries to add entity while Agent A holds lock -> 409 CONFLICT
  const conflictRes = await fetch(`${baseUrl}/api/v1/gateway/tools/entity_add/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokB}` },
    body: JSON.stringify({ args: { projectId, name: 'IllegalEntity', kind: 'coin' } }),
  });
  assert.equal(conflictRes.status, 409);
  const conflictJson = await conflictRes.json();
  assert.equal(conflictJson.errorCode, 'CONFLICT');

  // Agent A releases lock, adds entity -> rev becomes 2
  await fetch(`${baseUrl}/api/v1/gateway/tools/lock_release/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokA}` },
    body: JSON.stringify({ args: { projectId } }),
  });
  const addOk = await (await fetch(`${baseUrl}/api/v1/gateway/tools/entity_add/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokA}` },
    body: JSON.stringify({ args: { projectId, name: 'Coin_1', kind: 'coin', expectedRevision: rev1 } }),
  })).json();
  assert.equal(addOk.ok, true);
  assert.equal(addOk.data.revision, rev1 + 1);

  // Agent B passes stale expectedRevision=1 -> 409 REVISION_CONFLICT
  const staleRes = await fetch(`${baseUrl}/api/v1/gateway/tools/entity_add/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokB}` },
    body: JSON.stringify({ args: { projectId, name: 'StaleCoin', kind: 'coin', expectedRevision: rev1 } }),
  });
  assert.equal(staleRes.status, 409);

  // Task Queue + Handoff
  const tRes = await fetch(`${baseUrl}/api/v1/gateway/tasks`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({ projectId, title: 'Build Boss Arena', assignedAgentId: 'agent_a', priority: 'high' }),
  });
  assert.equal(tRes.status, 201);
  const { task } = await tRes.json();
  const hRes = await fetch(`${baseUrl}/api/v1/gateway/tasks/${task.id}/handoff`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({ toAgentId: 'agent_b', handoffNote: 'Map done, add logic' }),
  });
  assert.equal(hRes.status, 200);
  const handed = (await hRes.json()).task;
  assert.equal(handed.assignedAgentId, 'agent_b');
});

test('4. Security Matrix: Malicious Safe Patch, Bad Args, Rate Limit & Oversized Body', async () => {
  const tok = (await (await fetch(`${baseUrl}/api/v1/gateway/agents/agent_a/tokens`, { method: 'POST', headers: uiHeaders, body: '{}' })).json()).token;
  const created = await (await fetch(`${baseUrl}/api/v1/gateway/tools/project_create/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
    body: JSON.stringify({ args: { name: 'Sec Matrix Game', dimension: '2D' } }),
  })).json();
  const projectId = created.data.projectId;

  // Malicious proposal rejected
  const badPatch = await fetch(`${baseUrl}/api/v1/gateway/tools/ai_safe_patch/call`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
    body: JSON.stringify({
      args: {
        projectId,
        proposalJson: JSON.stringify({ proposalVersion: 1, summaryTh: 'evil', operations: [{ op: 'run_shell', cmd: 'calc.exe' }] }),
        apply: true,
      },
    }),
  });
  assert.equal(badPatch.status, 400);

  // Oversized MCP /mcp body (>4MB) -> 413
  const bigStr = 'x'.repeat(4 * 1024 * 1024 + 512);
  const bigRes = await fetch(`${baseUrl}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
    body: bigStr,
  });
  assert.equal(bigRes.status, 413);

  // Rate Limit enforcement (>60 req/min for agent_b) -> 429
  const rateTok = (await (await fetch(`${baseUrl}/api/v1/gateway/agents/agent_b/tokens`, { method: 'POST', headers: uiHeaders, body: '{}' })).json()).token;
  let got429 = false;
  for (let i = 0; i < 65; i++) {
    const r = await fetch(`${baseUrl}/api/v1/gateway/tools/studio_version/call`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${rateTok}` },
      body: JSON.stringify({ args: {} }),
    });
    if (r.status === 429) {
      got429 = true;
      break;
    }
  }
  assert.equal(got429, true, 'Expected 429 rate limit after >60 req/min');
});

test('5. AI Provider Error Matrix & LIVE Ollama qwen2.5:latest Verification', async () => {
  // LM Studio (not running) -> honest offline status
  const lmsTest = await (await fetch(`${baseUrl}/api/v1/ai/providers/prov_lmstudio/test`, {
    method: 'POST',
    headers: uiHeaders,
    body: '{}',
  })).json();
  assert.equal(lmsTest.ok, false);
  assert.equal(lmsTest.status, 'offline');

  // OpenAI without key -> not_configured
  const oaiTest = await (await fetch(`${baseUrl}/api/v1/ai/providers/prov_openai/test`, {
    method: 'POST',
    headers: uiHeaders,
    body: '{}',
  })).json();
  assert.equal(oaiTest.ok, false);
  assert.equal(oaiTest.status, 'not_configured');

  // Cloud API blocked by freeLocalOnly budget policy even when enabled
  await fetch(`${baseUrl}/api/v1/ai/providers/prov_openai`, {
    method: 'PUT',
    headers: uiHeaders,
    body: JSON.stringify({ enabled: true }),
  });
  const pRes = await (await fetch(`${baseUrl}/api/v1/projects`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({ name: 'Ollama Live Test', dimension: '2D', templateId: 'tpl_empty_2d' }),
  })).json();
  const projectId = pRes.project.id;

  const blockedCloud = await fetch(`${baseUrl}/api/v1/ai/chat`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({ projectId, providerId: 'prov_openai', message: 'Hello' }),
  });
  assert.equal(blockedCloud.status, 403);

  // Live Ollama verification
  const ollamaTest = await (await fetch(`${baseUrl}/api/v1/ai/providers/prov_ollama/test`, {
    method: 'POST',
    headers: uiHeaders,
    body: '{}',
  })).json();
  assert.equal(ollamaTest.ok, true, `Expected Ollama to be running locally: ${ollamaTest.messageTh}`);
  assert.equal(ollamaTest.models.includes('qwen2.5:latest'), true);

  // Invalid model on Ollama -> clean error (not crash)
  const badModelRes = await fetch(`${baseUrl}/api/v1/ai/chat`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({ projectId, providerId: 'prov_ollama', model: 'nonexistent-model-xyz', message: 'Hi' }),
  });
  assert.equal(badModelRes.status >= 400, true);

  // Live Thai chat on Ollama qwen2.5:latest (allow 90s for cold VRAM load on GTX 1060)
  await fetch(`${baseUrl}/api/v1/ai/providers/prov_ollama`, {
    method: 'PUT',
    headers: uiHeaders,
    body: JSON.stringify({ timeoutMs: 90000 }),
  });

  // Cancel test (fire chat + cancel immediately)
  const slowReq = fetch(`${baseUrl}/api/v1/ai/chat`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({ projectId, providerId: 'prov_ollama', model: 'qwen2.5:latest', message: 'เขียนอธิบายยาวๆ' }),
  });
  await new Promise((r) => setTimeout(r, 80));
  const cancelRes = await (await fetch(`${baseUrl}/api/v1/ai/chat/cancel`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({ projectId }),
  })).json();
  assert.equal(cancelRes.cancelled, true);
  await slowReq.catch(() => {});

  const chatRes = await fetch(`${baseUrl}/api/v1/ai/chat`, {
    method: 'POST',
    headers: uiHeaders,
    body: JSON.stringify({
      projectId,
      providerId: 'prov_ollama',
      model: 'qwen2.5:latest',
      message: 'ตอบสั้นๆ 1 ประโยคว่าพร้อมช่วยสร้างเกมภาษาไทยแล้ว',
    }),
  });
  assert.equal(chatRes.status, 200);
  const chatJson = await chatRes.json();
  assert.ok(chatJson.assistantMessage.content.length > 0);
  console.log('[LIVE OLLAMA REPLY]', chatJson.assistantMessage.content.slice(0, 120));
});
