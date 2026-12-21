import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const rootDir = path.resolve(process.cwd());
const e2eDataDir = path.join(rootDir, 'test-results', 'e2e-data');
const screenshotDir = path.join(rootDir, 'test-results', 'screenshots');
fs.rmSync(e2eDataDir, { recursive: true, force: true });
fs.mkdirSync(e2eDataDir, { recursive: true });
fs.mkdirSync(screenshotDir, { recursive: true });
process.env.POP_STUDIO_DATA_DIR = e2eDataDir;

const { startStudioServer } = await import('../dist-server/server/index.js');

function findBrowserExecutables() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ];
  const found = candidates.filter((p) => fs.existsSync(p));
  if (found.length === 0) {
    throw new Error('Neither Chrome nor Edge executable found');
  }
  return found;
}

async function launchAvailableBrowser(candidates) {
  let lastErr;
  for (const exe of candidates) {
    try {
      const b = await chromium.launch({
        executablePath: exe,
        headless: true,
        args: ['--no-sandbox', '--disable-gpu-sandbox', '--headless=new'],
      });
      return { browser: b, browserExe: exe };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

const port = 4588;
const baseUrl = `http://127.0.0.1:${port}`;
const browserCandidates = findBrowserExecutables();
const tStart = performance.now();
let server = await startStudioServer({ port, rootDir, writePidFile: false });
const startupMs = Math.round(performance.now() - tStart);

const consoleErrors = [];
const pageErrors = [];

const { browser, browserExe } = await launchAvailableBrowser(browserCandidates);

try {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  // 1. Open Program at 1920x1080
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=ยินดีต้อนรับสู่ POP AI GAME STUDIO');
  await page.screenshot({ path: path.join(screenshotDir, '01-home-1920x1080.png') });

  // 2. Create Project 1: เหมืองลึกแฟนตาซี (Deep Mine) (3D RPG)
  await page.getByTestId('nav-new-game').click();
  await page.getByTestId('input-project-name').fill('เหมืองลึกแฟนตาซี (Deep Mine)');
  await page.getByTestId('input-project-desc').fill('เกมผจญภัยขุดเหมือง 3 มิติ');
  await page.getByTestId('template-tpl_rpg_3d').click();
  await page.getByTestId('btn-create-project').click();

  await page.waitForSelector('[data-testid="btn-save-project"]');
  await page.getByTestId('input-new-entity-name').fill('Crystal_Gate');
  await page.getByTestId('btn-add-entity').click();
  await page.getByTestId('input-pos-x').fill('12');
  await page.getByTestId('input-pos-z').fill('-8.5');
  await page.getByTestId('btn-save-project').click();
  await page.waitForSelector('[data-testid="studio-toast"]');
  await page.screenshot({ path: path.join(screenshotDir, '02-editor-easy-mode-1920x1080.png') });

  // Switch to Advanced Mode & capture screenshot
  await page.getByTestId('toggle-editor-mode').click();
  await page.waitForSelector('text=Stable ID:');
  await page.screenshot({ path: path.join(screenshotDir, '03-editor-advanced-mode-1920x1080.png') });
  // Switch back to Easy Mode for consistency
  await page.getByTestId('toggle-editor-mode').click();

  // 3. Create Project 2: คณิตพิชิตอวกาศ (Math Rush) (2D Arcade)
  await page.getByTestId('nav-new-game').click();
  await page.getByTestId('input-project-name').fill('คณิตพิชิตอวกาศ (Math Rush)');
  await page.getByTestId('input-project-desc').fill('เกมอาร์เคด 2D ตอบคำถามคณิตศาสตร์');
  await page.getByTestId('template-tpl_arcade_2d').click();
  await page.getByTestId('btn-create-project').click();

  await page.waitForSelector('[data-testid="btn-save-project"]');
  await page.getByTestId('input-new-entity-name').fill('Quiz_Ship_2D');
  await page.getByTestId('btn-add-entity').click();
  await page.getByTestId('input-pos-x').fill('120');
  await page.getByTestId('input-pos-y').fill('64');
  await page.getByTestId('btn-save-project').click();
  await page.waitForSelector('[data-testid="studio-toast"]');

  // Open Project Library & capture screenshot
  await page.getByTestId('nav-projects').click();
  await page.waitForSelector('text=เหมืองลึกแฟนตาซี (Deep Mine)');
  await page.waitForSelector('text=คณิตพิชิตอวกาศ (Math Rush)');
  await page.screenshot({ path: path.join(screenshotDir, '04-project-library-1920x1080.png') });

  // 4. Close and Reopen Studio Server (Real Persistence & Cross-Project Isolation check)
  await server.close();
  server = await startStudioServer({ port, rootDir, writePidFile: false });
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('nav-projects').click();
  await page.waitForSelector('text=เหมืองลึกแฟนตาซี (Deep Mine)');

  const projectsListRes = await fetch(`${baseUrl}/api/v1/projects`);
  const { projects: listed } = await projectsListRes.json();
  const deepMineSummary = listed.find((p) => p.name.includes('Deep Mine'));
  const mathRushSummary = listed.find((p) => p.name.includes('Math Rush'));
  assert.ok(deepMineSummary && mathRushSummary);

  // Reopen Project 1 & check Crystal_Gate exists and Quiz_Ship_2D does NOT
  await page.getByTestId(`btn-open-project-${deepMineSummary.id}`).click();
  await page.waitForSelector('[data-testid="entity-item-Crystal_Gate"]');
  assert.equal(await page.getByTestId('entity-item-Quiz_Ship_2D').count(), 0);

  // Reopen Project 2 & check Quiz_Ship_2D exists and Crystal_Gate does NOT
  await page.getByTestId('nav-projects').click();
  await page.getByTestId(`btn-open-project-${mathRushSummary.id}`).click();
  await page.waitForSelector('[data-testid="entity-item-Quiz_Ship_2D"]');
  assert.equal(await page.getByTestId('entity-item-Crystal_Gate').count(), 0);

  // 5. Backup & Staged Restore via Real UI on Project 1
  await page.getByTestId('nav-projects').click();
  await page.getByTestId(`btn-open-project-${deepMineSummary.id}`).click();
  await page.waitForSelector('[data-testid="entity-item-Crystal_Gate"]');

  await page.getByTestId('nav-settings').click();
  await page.getByTestId('input-backup-label').fill('Checkpoint ก่อนแก้ไข');
  await page.getByTestId('btn-create-backup').click();
  await page.waitForSelector('text=Checkpoint ก่อนแก้ไข');

  // Mutate Project 1 by adding Temp_Mutated_Prop and saving
  await page.getByTestId('nav-game-editor').click();
  await page.getByTestId('input-new-entity-name').fill('Temp_Mutated_Prop');
  await page.getByTestId('btn-add-entity').click();
  await page.getByTestId('btn-save-project').click();
  await page.waitForSelector('[data-testid="entity-item-Temp_Mutated_Prop"]');

  // Restore "Checkpoint ก่อนแก้ไข"
  await page.getByTestId('nav-settings').click();
  await page.waitForSelector('text=Checkpoint ก่อนแก้ไข');
  const bkpListRes = await fetch(`${baseUrl}/api/v1/projects/${deepMineSummary.id}/backups`);
  const { backups } = await bkpListRes.json();
  const targetBkp = backups.find((b) => b.label === 'Checkpoint ก่อนแก้ไข');
  assert.ok(targetBkp);

  await page.getByTestId(`btn-restore-backup-${targetBkp.id}`).click();
  await page.waitForSelector('text=สำรองอัตโนมัติก่อนกู้คืน');
  await page.screenshot({ path: path.join(screenshotDir, '05-settings-backup-1920x1080.png') });

  // Verify Temp_Mutated_Prop is gone after restore
  await page.getByTestId('nav-game-editor').click();
  await page.waitForSelector('[data-testid="entity-item-Crystal_Gate"]');
  assert.equal(await page.getByTestId('entity-item-Temp_Mutated_Prop').count(), 0);

  // 6. Visit Export Studio & Visual Logic & Game Tester
  await page.getByTestId('nav-export-studio').click();
  await page.waitForSelector('[data-testid="adapter-card-web"]');
  await page.screenshot({ path: path.join(screenshotDir, '06-export-adapters-1920x1080.png') });

  await page.getByTestId('nav-visual-logic').click();
  await page.waitForSelector('[data-testid="planned-milestone-badge"]');

  await page.getByTestId('nav-game-tester').click();
  await page.getByTestId('btn-run-self-check').click();
  await page.waitForSelector('text=PASS');

  // 7. Responsive 1366x768 check on Game Editor
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.getByTestId('nav-game-editor').click();
  await page.waitForSelector('[data-testid="entity-item-Crystal_Gate"]');
  const overflowX = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(overflowX, false, 'Expected no horizontal overflow at 1366x768');
  await page.screenshot({ path: path.join(screenshotDir, '07-editor-responsive-1366x768.png') });

  // Collect health telemetry
  const healthRes = await fetch(`${baseUrl}/api/v1/system/health`);
  const health = await healthRes.json();

  assert.equal(consoleErrors.length, 0, `Browser console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Uncaught page errors: ${pageErrors.join('; ')}`);

  const report = {
    timestamp: new Date().toISOString(),
    browserExecutable: browserExe,
    startupMs,
    consoleErrorCount: consoleErrors.length,
    pageErrorCount: pageErrors.length,
    health,
    screenshots: fs.readdirSync(screenshotDir),
  };
  fs.writeFileSync(
    path.join(rootDir, 'test-results', 'foundation-verification-report.json'),
    JSON.stringify(report, null, 2),
    'utf8'
  );
  console.log('[E2E Verification] ALL CHECKS PASSED:', JSON.stringify(report, null, 2));
} finally {
  await browser.close();
  await server.close();
}
