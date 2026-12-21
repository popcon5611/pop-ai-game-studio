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
    sceneId?: string;
    view?: 'editor' | 'game' | 'app';
    width?: number;
    height?: number;
    label?: string;
    includeBase64?: boolean;
  }): Promise<RealCaptureResult> {
    const view = input.view ?? (input.projectId ? 'editor' : 'app');
    const width = Math.min(Math.max(input.width ?? 1280, 360), 1920);
    const height = Math.min(Math.max(input.height ?? 720, 360), 1080);

    let safeProjectId: string | null = null;
    if (input.projectId) {
      safeProjectId = assertSafeId(input.projectId, 'proj_');
      const proj = this.projectService.openProject(safeProjectId);
      if (input.sceneId && proj.scenes.some((s) => s.id === input.sceneId) && proj.activeSceneId !== input.sceneId) {
        this.projectService.saveProject(safeProjectId, { ...proj, activeSceneId: input.sceneId });
      }
    }

    const { baseUrl, cleanup } = await this.resolveLoopbackUrl();
    const browser = await chromium.launch({
      executablePath: findBrowserExecutable(),
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-gpu-sandbox',
        '--use-gl=angle',
        '--use-angle=swiftshader-webgl',
        '--enable-webgl',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
      ],
    });

    const consoleErrors: string[] = [];
    try {
      const ctx = await browser.newContext({ viewport: { width, height } });
      const page = await ctx.newPage();
      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          const text = msg.text();
          if (!text.toLowerCase().includes('favicon')) consoleErrors.push(text);
        }
      });

      await page.goto(baseUrl, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(500);

      if (safeProjectId && view !== 'app') {
        const navProjects = page.locator('[data-testid="nav-projects"]');
        if (await navProjects.isVisible().catch(() => false)) {
          await navProjects.click();
          await page.waitForTimeout(350);
        }
        const openBtn = page.locator(`[data-testid="btn-open-project-${safeProjectId}"]`);
        await openBtn.waitFor({ state: 'visible', timeout: 10000 });
        await openBtn.click();
        await page.waitForTimeout(500);

        const navEditor = page.locator('[data-testid="nav-game-editor"]');
        if (await navEditor.isVisible().catch(() => false)) {
          await navEditor.click();
          await page.waitForTimeout(700);
        }

        if (view === 'game') {
          const playBtn = page.getByTestId('btn-editor-play');
          await playBtn.waitFor({ state: 'visible', timeout: 10000 });
          await playBtn.click();
          await page.waitForTimeout(1000);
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
    sceneId?: string;
    durationMs?: number;
    keys?: string[];
    captureScreenshot?: boolean;
  }): Promise<AutomatedPlaytestResult> {
    const safeProjectId = assertSafeId(input.projectId, 'proj_');
    const beforeProj = this.projectService.openProject(safeProjectId);
    if (input.sceneId && beforeProj.scenes.some((s) => s.id === input.sceneId) && beforeProj.activeSceneId !== input.sceneId) {
      this.projectService.saveProject(safeProjectId, { ...beforeProj, activeSceneId: input.sceneId });
    }
    const checkBaseProj = this.projectService.openProject(safeProjectId);
    const beforeJson = JSON.stringify(checkBaseProj);
    const durationMs = Math.min(Math.max(input.durationMs ?? 1800, 500), 15000);
    const keys = Array.isArray(input.keys) && input.keys.length > 0 ? input.keys.slice(0, 12) : ['ArrowRight', 'Space', 'KeyD'];

    const { baseUrl, cleanup } = await this.resolveLoopbackUrl();
    const browser = await chromium.launch({
      executablePath: findBrowserExecutable(),
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-gpu-sandbox',
        '--use-gl=angle',
        '--use-angle=swiftshader-webgl',
        '--enable-webgl',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
      ],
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
        if (msg.type() === 'error') {
          const text = msg.text();
          if (!text.toLowerCase().includes('favicon')) consoleErrors.push(text);
        }
      });
      page.on('pageerror', (err) => pageErrors.push(err.message));

      await page.goto(baseUrl, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(500);

      const navProjects = page.locator('[data-testid="nav-projects"]');
      if (await navProjects.isVisible().catch(() => false)) {
        await navProjects.click();
        await page.waitForTimeout(350);
      }
      const openBtn = page.locator(`[data-testid="btn-open-project-${safeProjectId}"]`);
      await openBtn.waitFor({ state: 'visible', timeout: 10000 });
      await openBtn.click();
      await page.waitForTimeout(500);

      const navEditor = page.locator('[data-testid="nav-game-editor"]');
      if (await navEditor.isVisible().catch(() => false)) {
        await navEditor.click();
        await page.waitForTimeout(650);
      }

      const playBtn = page.getByTestId('btn-editor-play');
      await playBtn.waitFor({ state: 'visible', timeout: 10000 });
      await playBtn.click();
      playStarted = true;
      await page.waitForTimeout(450);

      const stepDelay = Math.max(120, Math.floor(durationMs / keys.length));
      for (const k of keys) {
        await page.keyboard.down(k);
        await page.waitForTimeout(Math.min(250, stepDelay));
        await page.keyboard.up(k);
      }
      await page.waitForTimeout(350);

      fpsText = await page
        .locator('[data-testid="runtime-fps"], [data-testid="runtime3d-fps"], .status-fps')
        .first()
        .textContent()
        .catch(() => null);
      hudText = await page
        .locator('[data-testid="runtime-hud"], [data-testid="runtime-score"], [data-testid="runtime3d-score"], .runtime-hud')
        .first()
        .textContent()
        .catch(() => null);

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
