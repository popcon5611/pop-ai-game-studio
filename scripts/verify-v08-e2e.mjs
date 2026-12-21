import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const rootDir = path.resolve(process.cwd());
const e2eDataDir = path.join(rootDir, 'test-results', 'e2e-v08-data');
const screenshotDir = path.join(rootDir, 'test-results', 'screenshots', 'v08');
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

const port = 4630;
const server = await startStudioServer({ port, rootDir, writePidFile: false });
const baseUrl = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({
  executablePath: findBrowserExecutable(),
  headless: true,
  args: ['--no-sandbox', '--headless=new', '--enable-webgl', '--ignore-gpu-blocklist'],
});

const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];

try {
  const headers = { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' };
  const pRes = await fetch(`${baseUrl}/api/v1/projects`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'V08 AI & MP Demo', templateId: 'tpl_fantasy_adventure_2d', dimension: '2D' }),
  });
  assert.equal(pRes.status, 201);

  // Context 1 (Desktop)
  const ctx1 = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page1 = await ctx1.newPage();
  page1.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page1.on('pageerror', (err) => pageErrors.push(err.message));
  page1.on('requestfailed', (req) => failedRequests.push(`${req.method()} ${req.url()}`));

  await page1.goto(baseUrl, { waitUntil: 'networkidle' });
  await page1.getByText('V08 AI & MP Demo').first().click();
  await page1.waitForTimeout(700);

  // 1. AI Studio Prompt Builder
  await page1.locator('.header-tab', { hasText: 'AI Studio' }).click();
  await page1.waitForSelector('[data-testid="btn-build-prompt"]');
  await page1.getByTestId('btn-build-prompt').click();
  await page1.waitForSelector('[data-testid="ai-generated-prompt"]');
  await page1.screenshot({ path: path.join(screenshotDir, 'v08-01-ai-prompt-builder.png') });

  // 2. AI Studio Safe Proposal Diff & Apply
  await page1.getByTestId('btn-load-sample-proposal').click();
  await page1.getByTestId('btn-preview-proposal').click();
  await page1.waitForSelector('[data-testid="ai-proposal-diff"]');
  await page1.getByTestId('btn-apply-proposal').click();
  await page1.waitForSelector('[data-testid="btn-rollback-proposal"]');
  await page1.screenshot({ path: path.join(screenshotDir, 'v08-02-ai-proposal-diff.png') });

  // 3. Malicious AI Proposal Blocked
  await page1.getByTestId('input-ai-proposal').fill('{"proposalVersion":1,"summaryTh":"evil","operations":[{"op":"exec_shell","cmd":"whoami"}]}');
  await page1.getByTestId('btn-preview-proposal').click();
  await page1.waitForSelector('[data-testid="ai-proposal-error"]');
  await page1.screenshot({ path: path.join(screenshotDir, 'v08-03-ai-malicious-blocked.png') });

  // 4. Local Co-op Host Room in Context 1
  await page1.getByText('Game Tester').first().click();
  await page1.waitForSelector('[data-testid="btn-mp-host"]');
  await page1.getByTestId('btn-mp-host').click();
  await page1.waitForSelector('[data-testid="mp-room-code"]');
  const codeText = await page1.getByTestId('mp-room-code').textContent();
  const roomCode = (codeText || '').replace('Room Code:', '').trim();
  assert.ok(roomCode.length >= 4);
  await page1.screenshot({ path: path.join(screenshotDir, 'v08-04-mp-host-room.png') });

  // 5. Context 2 joins with Room Code & collects coin authoritatively
  const ctx2 = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page2 = await ctx2.newPage();
  page2.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page2.on('pageerror', (err) => pageErrors.push(err.message));

  await page2.goto(baseUrl, { waitUntil: 'networkidle' });
  await page2.getByText('Game Tester').first().click();
  await page2.waitForSelector('[data-testid="input-mp-code"]');
  await page2.getByTestId('input-mp-code').fill(roomCode);
  await page2.getByTestId('btn-mp-join').click();
  await page2.waitForSelector('[data-testid="btn-mp-collect"]');
  await page2.getByTestId('btn-mp-move-right').click();
  await page2.getByTestId('btn-mp-collect').click();
  await page2.waitForTimeout(400);
  await page2.screenshot({ path: path.join(screenshotDir, 'v08-05-mp-two-players-sync.png') });
  await ctx2.close();

  // 6. Mobile Portrait 360x800
  await page1.setViewportSize({ width: 360, height: 800 });
  await page1.waitForSelector('[data-testid="mobile-bottom-nav"]');
  await page1.waitForTimeout(300);
  await page1.screenshot({ path: path.join(screenshotDir, 'v08-06-mobile-portrait-360x800.png') });

  // 7. Mobile Landscape 800x360
  await page1.setViewportSize({ width: 800, height: 360 });
  await page1.waitForTimeout(300);
  await page1.screenshot({ path: path.join(screenshotDir, 'v08-07-mobile-landscape-800x360.png') });

  // 8. Tablet 768x1024
  await page1.setViewportSize({ width: 768, height: 1024 });
  await page1.waitForTimeout(300);
  await page1.screenshot({ path: path.join(screenshotDir, 'v08-08-tablet-768x1024.png') });

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join('; ')}`);

  console.log('V0.8 E2E PASS: 8/8 screenshots captured with 0 console errors, 0 page errors.');
} finally {
  await browser.close();
  await server.close();
}
