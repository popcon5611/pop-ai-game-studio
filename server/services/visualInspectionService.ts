import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import type { StudioDatabase } from '../db/sqliteDb.js';
import { HttpError, assertSafeId } from '../security/pathGuard.js';
import type { ProjectService } from './projectService.js';

export type ResolveLoopbackUrl = () => Promise<{ baseUrl: string; cleanup?: () => Promise<void> }>;

function findBrowserExecutable(): string {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) {
    throw new HttpError(500, 'ไม่พบ Microsoft Edge หรือ Google Chrome สำหรับถ่ายภาพหน้าจอจริง');
  }
  return found;
}

export interface RealCaptureResult {
  filePath: string;
  fileName: string;
  width: number;
  height: number;
  sizeBytes: number;
  mimeType: 'image/png';
  dataBase64: string;
  view: 'editor' | 'game' | 'app';
  projectId: string | null;
  consoleErrorCount: number;
  capturedAt: string;
}

export interface AutomatedPlaytestResult {
  projectId: string;
  projectName: string;
  dimension: string;
  durationMs: number;
  consoleErrors: string[];
  pageErrors: string[];
  fpsText: string | null;
  hudText: string | null;
  playStarted: boolean;
  stoppedCleanly: boolean;
  originalUntouched: boolean;
  passed: boolean;
  screenshotPath: string | null;
}

export class VisualInspectionService {
  private readonly capturesDir: string;

  constructor(
    private readonly studioDb: StudioDatabase,
    private readonly projectService: ProjectService,
    private readonly resolveLoopbackUrl: ResolveLoopbackUrl
  ) {
    this.capturesDir = path.join(this.studioDb.paths.dataDir, 'captures');
    fs.mkdirSync(this.capturesDir, { recursive: true });
  }

  async captureRealScreenshot(input: {
    projectId?: string;
    view?: 'editor' | 'game' | 'app';
    width?: number;
    height?: number;
    label?: string;
    includeBase64?: boolean;
  }): Promise<RealCaptureResult> {
    const view = input.view ?? (input.projectId ? 'editor' : 'app');
    const width = Math.min(Math.max(input.width ?? 1280, 360), 1920);
    const height = Math.min(Math.max(input.height ?? 720, 360), 1080);

    let projectName: string | null = null;
    let safeProjectId: string | null = null;
    if (input.projectId) {
      safeProjectId = assertSafeId(input.projectId, 'proj_');
      const proj = this.projectService.openProject(safeProjectId);
      projectName = proj.name;
    }

    const { baseUrl, cleanup } = await this.resolveLoopbackUrl();
    const browser = await chromium.launch({
      executablePath: findBrowserExecutable(),
      headless: true,
      args: ['--no-sandbox', '--headless=new', '--enable-webgl', '--ignore-gpu-blocklist'],
    });

    const consoleErrors: string[] = [];
    try {
      const ctx = await browser.newContext({ viewport: { width, height } });
      const page = await ctx.newPage();
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });

      await page.goto(baseUrl, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(450);

      if (projectName && view !== 'app') {
        const card = page.getByText(projectName).first();
        if (await card.isVisible().catch(() => false)) {
          await card.click();
          await page.waitForTimeout(650);
        }
        if (view === 'game') {
          const playBtn = page.getByTestId('btn-editor-play');
          if (await playBtn.isVisible().catch(() => false)) {
            await playBtn.click();
            await page.waitForTimeout(900);
          }
        }
      }

      const safeLabel = (input.label ?? `${view}-${safeProjectId ?? 'studio'}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
      const fileName = `cap_${Date.now()}_${safeLabel}.png`;
      const filePath = path.join(this.capturesDir, fileName);
      const pngBuffer = await page.screenshot({ path: filePath, type: 'png' });

      if (view === 'game') {
        const stopBtn = page.getByTestId('btn-editor-stop');
        if (await stopBtn.isVisible().catch(() => false)) {
          await stopBtn.click();
          await page.waitForTimeout(250);
        }
      }

      return {
        filePath,
        fileName,
        width,
        height,
        sizeBytes: pngBuffer.length,
        mimeType: 'image/png',
        dataBase64: input.includeBase64 === false ? '' : pngBuffer.toString('base64'),
        view,
        projectId: safeProjectId,
        consoleErrorCount: consoleErrors.length,
        capturedAt: new Date().toISOString(),
      };
    } finally {
      await browser.close();
      if (cleanup) await cleanup();
    }
  }

  async runAutomatedPlaytest(input: {
    projectId: string;
    durationMs?: number;
    keys?: string[];
    captureScreenshot?: boolean;
  }): Promise<AutomatedPlaytestResult> {
    const safeProjectId = assertSafeId(input.projectId, 'proj_');
    const beforeProj = this.projectService.openProject(safeProjectId);
    const beforeJson = JSON.stringify(beforeProj);
    const durationMs = Math.min(Math.max(input.durationMs ?? 1800, 500), 15000);
    const keys = Array.isArray(input.keys) && input.keys.length > 0 ? input.keys.slice(0, 12) : ['ArrowRight', 'Space', 'KeyD'];

    const { baseUrl, cleanup } = await this.resolveLoopbackUrl();
    const browser = await chromium.launch({
      executablePath: findBrowserExecutable(),
      headless: true,
      args: ['--no-sandbox', '--headless=new', '--enable-webgl', '--ignore-gpu-blocklist'],
    });

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    let playStarted = false;
    let stoppedCleanly = false;
    let fpsText: string | null = null;
    let hudText: string | null = null;
    let screenshotPath: string | null = null;

    try {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });
      page.on('pageerror', (err) => pageErrors.push(err.message));

      await page.goto(baseUrl, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(450);

      await page.getByText(beforeProj.name).first().click();
      await page.waitForTimeout(600);

      const playBtn = page.getByTestId('btn-editor-play');
      await playBtn.waitFor({ state: 'visible', timeout: 10000 });
      await playBtn.click();
      playStarted = true;

      const stepDelay = Math.max(120, Math.floor(durationMs / keys.length));
      for (const k of keys) {
        await page.keyboard.down(k);
        await page.waitForTimeout(Math.min(250, stepDelay));
        await page.keyboard.up(k);
      }
      await page.waitForTimeout(350);

      fpsText = await page.locator('[data-testid="runtime-fps"], .status-fps').first().textContent().catch(() => null);
      hudText = await page.locator('[data-testid="runtime-hud"], .runtime-hud').first().textContent().catch(() => null);

      if (input.captureScreenshot !== false) {
        const fileName = `playtest_${safeProjectId}_${Date.now()}.png`;
        screenshotPath = path.join(this.capturesDir, fileName);
        await page.screenshot({ path: screenshotPath, type: 'png' });
      }

      const stopBtn = page.getByTestId('btn-editor-stop');
      if (await stopBtn.isVisible().catch(() => false)) {
        await stopBtn.click();
        await page.waitForTimeout(300);
        stoppedCleanly = true;
      }
    } finally {
      await browser.close();
      if (cleanup) await cleanup();
    }

    const afterProj = this.projectService.openProject(safeProjectId);
    const originalUntouched = JSON.stringify(afterProj) === beforeJson;
    const passed = playStarted && stoppedCleanly && originalUntouched && consoleErrors.length === 0 && pageErrors.length === 0;

    return {
      projectId: safeProjectId,
      projectName: beforeProj.name,
      dimension: beforeProj.dimension,
      durationMs,
      consoleErrors,
      pageErrors,
      fpsText,
      hudText,
      playStarted,
      stoppedCleanly,
      originalUntouched,
      passed,
      screenshotPath,
    };
  }
}
