import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const rootArg = process.argv.find((a) => a.startsWith('--root='));
const baseRootDir = path.resolve(process.cwd());
const runtimeRootDir = rootArg ? path.resolve(baseRootDir, rootArg.split('=')[1]) : baseRootDir;

const soakDataDir = path.join(baseRootDir, 'test-results', 'soak-data-2d');
fs.rmSync(soakDataDir, { recursive: true, force: true });
fs.mkdirSync(soakDataDir, { recursive: true });
process.env.POP_STUDIO_DATA_DIR = soakDataDir;

const minutesArg = process.argv.find((a) => a.startsWith('--minutes='));
const secondsArg = process.argv.find((a) => a.startsWith('--seconds='));
const durationSec = minutesArg ? Number(minutesArg.split('=')[1]) * 60 : secondsArg ? Number(secondsArg.split('=')[1]) : 30;
const logPath = path.join(baseRootDir, 'test-results', durationSec >= 1800 ? 'soak-2d-30m.log' : 'soak-2d.log');
const reportPath = path.join(
  baseRootDir,
  'test-results',
  durationSec >= 1800 ? 'soak-2d-30m-report.json' : 'soak-report.json'
);

const serverEntryUrl = pathToFileURL(path.join(runtimeRootDir, 'dist-server', 'server', 'index.js')).href;
const { startStudioServer } = await import(serverEntryUrl);

function findEdge() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ];
  const exe = candidates.find((p) => fs.existsSync(p));
  if (!exe) throw new Error('Edge/Chrome not found');
  return exe;
}

function appendLog(line) {
  const stamped = `[${new Date().toISOString()}] ${line}\n`;
  fs.appendFileSync(logPath, stamped, 'utf8');
  console.log(stamped.trimEnd());
}

fs.writeFileSync(logPath, '', 'utf8');
appendLog(`Starting 2D Soak Test: duration=${durationSec}s, runtimeRoot=${runtimeRootDir}`);

const port = 4596;
const baseUrl = `http://127.0.0.1:${port}`;
const server = await startStudioServer({ port, rootDir: runtimeRootDir, writePidFile: false });
const browser = await chromium.launch({
  executablePath: findEdge(),
  headless: true,
  args: ['--no-sandbox', '--headless=new'],
});

const consoleErrors = [];
const pageErrors = [];
const fpsSamples = [];
const frameTimeSamples = [];
let restarts = 0;

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => pageErrors.push(e.message));

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.getByTestId('nav-new-game').click();
  await page.getByTestId('input-project-name').fill('Soak Test Crystal 2D');
  await page.getByTestId('template-tpl_crystal_platformer_2d').click();
  await page.getByTestId('btn-create-project').click();
  await page.waitForSelector('[data-testid="btn-editor-play"]');
  await page.getByTestId('btn-editor-play').click();
  await page.waitForSelector('[data-testid="phaser-play-viewport"]');
  await page.waitForFunction(() => Boolean(window.__POP_RUNTIME__));

  const startHeap = (await page.evaluate(() => performance.memory?.usedJSHeapSize || 0)) / 1024 ** 2;
  let midHeap = startHeap;
  let midRecorded = false;
  const startTime = Date.now();
  const endTime = startTime + durationSec * 1000;
  let nextLogAt = startTime + 300_000; // every 5 min
  let nextRestartAt = startTime + 180_000; // every 3 min

  while (Date.now() < endTime) {
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(450);
    await page.keyboard.press('Space');
    await page.waitForTimeout(350);
    await page.keyboard.up('ArrowRight');
    await page.keyboard.down('ArrowLeft');
    await page.waitForTimeout(450);
    await page.keyboard.up('ArrowLeft');

    const rt = await page.evaluate(() => window.__POP_RUNTIME__);
    if (rt?.fps) fpsSamples.push(rt.fps);
    if (rt?.frameTimeMs) frameTimeSamples.push(rt.frameTimeMs);

    const now = Date.now();
    if (!midRecorded && now - startTime >= (durationSec * 1000) / 2) {
      midHeap = (await page.evaluate(() => performance.memory?.usedJSHeapSize || 0)) / 1024 ** 2;
      midRecorded = true;
    }

    if (now >= nextRestartAt) {
      await page.getByTestId('btn-restart-game').click();
      await page.waitForTimeout(300);
      restarts += 1;
      nextRestartAt = now + 180_000;
    }

    if (now >= nextLogAt) {
      const curHeap = ((await page.evaluate(() => performance.memory?.usedJSHeapSize || 0)) / 1024 ** 2).toFixed(1);
      const curAvg = fpsSamples.length ? Math.round(fpsSamples.reduce((a, b) => a + b, 0) / fpsSamples.length) : 0;
      appendLog(
        `Checkpoint elapsed=${Math.round((now - startTime) / 1000)}s avgFps=${curAvg} heapMB=${curHeap} restarts=${restarts} errors=${consoleErrors.length + pageErrors.length}`
      );
      nextLogAt = now + 300_000;
    }
  }

  const endHeap = (await page.evaluate(() => performance.memory?.usedJSHeapSize || 0)) / 1024 ** 2;
  const healthRes = await fetch(`${baseUrl}/api/v1/system/health`);
  const health = await healthRes.json();

  const elapsedSec = Math.round((Date.now() - startTime) / 1000);
  const avgFps = fpsSamples.length ? Math.round(fpsSamples.reduce((a, b) => a + b, 0) / fpsSamples.length) : 0;
  const minFps = fpsSamples.length ? Math.min(...fpsSamples) : 0;
  const avgFrameTimeMs = frameTimeSamples.length
    ? Number((frameTimeSamples.reduce((a, b) => a + b, 0) / frameTimeSamples.length).toFixed(2))
    : 0;

  const summary = {
    durationRequestedSec: durationSec,
    elapsedSec,
    samples: fpsSamples.length,
    avgFps,
    minFps,
    avgFrameTimeMs,
    startHeapMB: Number(startHeap.toFixed(1)),
    midHeapMB: Number(midHeap.toFixed(1)),
    endHeapMB: Number(endHeap.toFixed(1)),
    serverRssMB: health.memory.rssMB,
    restarts,
    consoleErrorCount: consoleErrors.length,
    pageErrorCount: pageErrors.length,
    consoleErrors: consoleErrors.slice(0, 10),
    pageErrors: pageErrors.slice(0, 10),
  };
  fs.writeFileSync(reportPath, JSON.stringify(summary, null, 2), 'utf8');
  appendLog(`Completed 2D Soak Test: ${JSON.stringify(summary)}`);
  if (consoleErrors.length > 0 || pageErrors.length > 0) {
    process.exitCode = 1;
  }
} finally {
  await browser.close();
  await server.close();
}
