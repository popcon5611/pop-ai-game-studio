import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const rootDir = path.resolve(process.cwd());
const e2eDataDir = path.join(rootDir, 'test-results', 'e2e-v07-data');
const screenshotDir = path.join(rootDir, 'test-results', 'screenshots', 'v07');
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

function buildStoredZip(files) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;
  for (const f of files) {
    const nameBuf = Buffer.from(f.name, 'utf8');
    const dataBuf = Buffer.from(f.data, 'utf8');
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt32LE(dataBuf.length, 18);
    lfh.writeUInt32LE(dataBuf.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    localParts.push(lfh, nameBuf, dataBuf);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt32LE(dataBuf.length, 20);
    cd.writeUInt32LE(dataBuf.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    cdParts.push(cd, nameBuf);

    offset += 30 + nameBuf.length + dataBuf.length;
  }
  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, cdBuf, eocd]);
}

const port = 4625;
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
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('requestfailed', (req) => failedRequests.push(`${req.method()} ${req.url()}`));

  const headers = { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' };
  const pRes = await fetch(`${baseUrl}/api/v1/projects`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'V07 UI & Char Demo', templateId: 'tpl_fantasy_adventure_2d', dimension: '2D' }),
  });
  assert.equal(pRes.status, 201);

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.getByText('V07 UI & Char Demo').first().click();
  await page.waitForTimeout(700);

  // 1. UI Studio Desktop
  await page.locator('.header-tab', { hasText: 'UI Studio' }).click();
  await page.waitForSelector('[data-testid="ui-preview-canvas"]');
  await page.getByTestId('btn-add-widget-text').click();
  await page.getByTestId('btn-save-ui').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(screenshotDir, 'v07-01-ui-studio-desktop.png') });

  // 2. UI Studio Mobile Portrait
  await page.getByTestId('ui-vp-mobile').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v07-02-ui-studio-mobile.png') });

  // 3. Character Studio: create Pet & spawn into active scene
  await page.locator('.header-tab', { hasText: 'Character Studio' }).click();
  await page.waitForSelector('[data-testid="character-inspector"]');
  await page.getByTestId('input-char-name').fill('ลูกมังกร V07');
  await page.getByTestId('btn-add-character').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v07-03-character-studio.png') });

  await page.getByTestId('btn-spawn-character').click();
  await page.getByTestId('btn-save-characters').click();
  await page.waitForTimeout(400);

  // 4. Verify spawned character in Game Editor
  await page.locator('.header-tab', { hasText: 'Game Studio' }).click();
  await page.waitForSelector('[data-testid="btn-editor-play"]');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(screenshotDir, 'v07-04-character-spawned.png') });

  // 5. Play Mode with Custom UI Studio HUD button
  await page.getByTestId('btn-editor-play').click();
  await page.waitForSelector('[data-testid="custom-hud-btn-heal_btn"]');
  await page.getByTestId('custom-hud-btn-heal_btn').click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(screenshotDir, 'v07-05-play-custom-hud.png') });
  await page.getByTestId('btn-editor-stop').click();
  await page.waitForTimeout(400);

  // 6. Safe ZIP Design Pack Import Preview in Asset Library
  const zipPath = path.join(e2eDataDir, 'sample-design-pack.zip');
  fs.writeFileSync(
    zipPath,
    buildStoredZip([
      { name: 'design/GDD.md', data: '# Untrusted Note' },
      { name: '../traversal.txt', data: 'bad' },
      { name: 'evil.bat', data: 'echo bad' },
    ])
  );
  await page.getByText('Asset Library').first().click();
  await page.waitForSelector('[data-testid="zip-import-panel"]');
  await page.getByTestId('input-zip-file').setInputFiles(zipPath);
  await page.waitForSelector('[data-testid="zip-preview-table"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v07-06-zip-import-preview.png') });

  // 7. Interactive Tutorial Modal
  await page.getByTestId('btn-interactive-tutorial').click();
  await page.waitForSelector('[data-testid="interactive-tutorial-modal"]');
  await page.getByTestId('btn-tutorial-next').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v07-07-interactive-tutorial.png') });
  await page.locator('[data-testid="interactive-tutorial-modal"] button[aria-label="ปิด"]').click();
  await page.waitForTimeout(200);

  // 8. Settings Declarative Plugins Panel
  await page.getByText('Settings').first().click();
  await page.waitForSelector('[data-testid="declarative-plugins-panel"]');
  await page.getByTestId('declarative-plugins-panel').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, 'v07-08-declarative-plugins.png') });

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join('; ')}`);

  console.log('V0.7 E2E PASS: 8/8 screenshots captured with 0 console errors, 0 page errors.');
} finally {
  await browser.close();
  await server.close();
}
