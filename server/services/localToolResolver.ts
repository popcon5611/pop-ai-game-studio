import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface LocalToolPaths {
  cacheDir: string;
  smart2dTmpDir: string;
  pythonExe: string | null;
  blenderExe: string | null;
  triposrDir: string | null;
  triposrPythonExe: string | null;
  triposrCkpt: string | null;
  triposrConfig: string | null;
  hfHome: string | null;
  u2netHome: string | null;
  samDir: string | null;
  comfyuiDir: string | null;
}

function firstExisting(candidates: Array<string | undefined | null>): string | null {
  for (const raw of candidates) {
    const trimmed = raw?.trim();
    if (trimmed && fs.existsSync(trimmed)) return trimmed;
  }
  return null;
}

function whichExecutable(cmd: string): string | null {
  try {
    const finder = process.platform === 'win32' ? 'where.exe' : 'which';
    const out = execFileSync(finder, [cmd], {
      encoding: 'utf8',
      timeout: 1500,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const candidates = out
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .filter((p) => !/microsoft[\\/]+windowsapps/i.test(p));
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) return candidate;
    }
    return null;
  } catch {
    return null;
  }
}

export function resolveStudioCacheDir(rootDir = process.cwd()): string {
  const fromEnv = process.env.POP_STUDIO_CACHE_DIR?.trim();
  if (fromEnv) return path.resolve(fromEnv);
  return path.join(rootDir, 'data', 'asset-cache');
}

export function resolveSmart2dTmpDir(rootDir = process.cwd()): string {
  const fromEnv = process.env.POP_STUDIO_CACHE_DIR?.trim();
  if (fromEnv) return path.join(path.resolve(fromEnv), 'smart2d-tmp');
  return path.join(os.tmpdir(), 'pop-smart2d-tmp');
}

export function resolveLocalToolPaths(rootDir = process.cwd()): LocalToolPaths {
  const triposrDir = process.env.POP_TRIPOSR_DIR?.trim() || null;
  const triposrEnvPy = triposrDir
    ? path.join(
        triposrDir,
        process.platform === 'win32' ? path.join('env', 'Scripts', 'python.exe') : path.join('env', 'bin', 'python')
      )
    : null;

  const pythonExe =
    firstExisting([process.env.POP_PYTHON_EXE, triposrEnvPy]) ||
    whichExecutable(process.platform === 'win32' ? 'python' : 'python3');

  const blenderExe =
    firstExisting([
      process.env.POP_BLENDER_EXE,
      path.join('C:\\Program Files', 'Blender Foundation', 'Blender 4.3', 'blender.exe'),
      path.join('C:\\Program Files', 'Blender Foundation', 'Blender 4.2', 'blender.exe'),
      path.join('C:\\Program Files', 'Blender Foundation', 'Blender 4.1', 'blender.exe'),
    ]) || whichExecutable('blender');

  const triposrCkpt = firstExisting([
    process.env.POP_TRIPOSR_CKPT,
    triposrDir ? path.join(triposrDir, 'model.ckpt') : null,
  ]);

  const triposrConfig = firstExisting([
    process.env.POP_TRIPOSR_CONFIG,
    triposrDir ? path.join(triposrDir, 'config.yaml') : null,
  ]);

  const hfHome =
    process.env.HF_HOME?.trim() || (triposrDir ? path.join(triposrDir, 'hf_cache') : null);
  const u2netHome =
    process.env.U2NET_HOME?.trim() || (triposrDir ? path.join(triposrDir, 'u2net') : null);
  const samDir = process.env.POP_SAM_DIR?.trim() || null;
  const comfyuiDir = firstExisting([process.env.POP_COMFYUI_DIR]);

  return {
    cacheDir: resolveStudioCacheDir(rootDir),
    smart2dTmpDir: resolveSmart2dTmpDir(rootDir),
    pythonExe,
    blenderExe,
    triposrDir: triposrDir && fs.existsSync(triposrDir) ? triposrDir : null,
    triposrPythonExe: firstExisting([process.env.POP_TRIPOSR_PYTHON, process.env.POP_PYTHON_EXE, triposrEnvPy]),
    triposrCkpt,
    triposrConfig,
    hfHome,
    u2netHome,
    samDir: samDir && fs.existsSync(samDir) ? samDir : null,
    comfyuiDir,
  };
}
