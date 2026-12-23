/**
 * Canonical public release include/exclude filter shared by:
 * - scripts/build-release-zip.mjs (Windows ZIP)
 * - OSS release candidate sync (oss-repo-rc)
 * Ensures strict parity with zero private/dev/cache leakage.
 */
import fs from 'node:fs';
import path from 'node:path';

export const EXTRA_PUBLIC_FILES = [
  'SETUP.cmd',
  'LAUNCH.cmd',
  'README.md',
  'README_TH.md',
  'START_HERE_TH_EN.md',
  'INSTALL.md',
  'CHANGELOG.md',
  'CHANGELOG_TH.md',
  'RELEASE_NOTES_v2.2.0.md',
  'RELEASE_NOTES_v2.3.0.md',
  'USER_GUIDE_TH.md',
  'USER_GUIDE_EN.md',
  'V2.2.0_VERIFICATION_REPORT_TH.md',
  'DEPENDENCIES_LICENSES.md',
  'THIRD_PARTY_NOTICES.md',
  'ASSET_LICENSE.md',
  'ASSETS_LICENSE.md',
  'ASSET_MANIFEST.json',
  'SECURITY.md',
  'CONTRIBUTING.md',
  'LICENSE',
  'launch-studio.mjs',
  'MCP_AI_CONNECTION_GUIDE_TH_EN.md',
  'MCP_TOOLS_REFERENCE_TH.md',
  'AI_GAME_PROMPTS_EXAMPLES.md',
  'scripts/verify-v220-release.mjs',
  'scripts/release-public-filter.mjs',
  'scripts/test-secret-scan.mjs',
  'docs/screenshots/v2.2.0/01_smart2d_polygon_overlay.png',
  'docs/screenshots/v2.2.0/02_smart2d_inpaint_and_sprite.png',
  'docs/screenshots/v2.2.0/03_smart2d_play_tree_occlusion.png',
  'docs/screenshots/v2.2.0/04_smart2d_play_bridge_isometric.png',
  'docs/screenshots/v2.3.0/01_vfx_studio_10_presets.png',
  'docs/screenshots/v2.3.0/02_world3d_fresh_mountain.png',
  'docs/screenshots/v2.3.0/03_gameplay_vfx_exports.png',
];

export const INTERNAL_DEV_FILES = new Set([
  'HANDOFF_TH.md',
  'CURRENT_STATUS_TH.md',
  'PROJECT_MEMORY_TH.md',
  'PROJECT_ACTIVITY_LOG_TH.md',
  'OVERNIGHT_REPORT_TH.md',
  'NEXT_TASK_TH.md',
  'PROGRESS_REPORT_TH.html',
  'ACCEPTANCE_TEST_TH.md',
  'V1.3.0_VERIFICATION_REPORT_TH.md',
  'V1.3.1_VERIFICATION_REPORT_TH.md',
  'V1.4_TO_V2.0_ARCHITECTURE_PLAN_TH.md',
  'V2.0.0_VERIFICATION_REPORT_TH.md',
  'V2.1.0_VERIFICATION_REPORT_TH.md',
  'IMAGE_TO_WORLD_ACCEPTANCE_REPORT_TH.md',
  'AI_GATEWAY_TEST_REPORT_TH.md',
  'AI_SECURITY_REPORT_TH.md',
  'RELEASE_BLOCKER_FIX_REPORT_TH.md',
  'INDEPENDENT_RELEASE_AUDIT_TH.md',
  'INDEPENDENT_RELEASE_REAUDIT_TH.md',
  'ROADMAP_TH.md',
  'KNOWN_ISSUES_TH.md',
  'WORLD3D_CP01_REPORT_TH.md',
  'WORLD3D_CP02_REPORT_TH.md',
  'WORLD3D_CP03_REPORT_TH.md',
  'WORLD3D_CP05_REPORT_TH.md',
  'WORLD3D_KNOWN_ISSUES_TH.md',
  'WORLD3D_ROADMAP_TH.md',
  'CHARACTER3D_CP04_REPORT_TH.md',
  'CHARACTER3D_CP04_1_REPORT_TH.md',
  'VFX_INTEGRATION_CP06_REPORT_TH.md',
  'CP07_GAMEPLAY_VERIFICATION_REPORT_TH.md',
  'CP08_INDEPENDENT_RELEASE_AUDIT_TH.md',
  'V2.3.0_RC1_REPORT_TH.md',
  'START_STUDIO.bat',
  'STOP_STUDIO.bat',
]);

export const FORBIDDEN_PATTERNS = [
  /\.sqlite(-wal|-shm)?$/i,
  /vault\.dpapi\.json$/i,
  /(^|\/)\.env(\.|$)/i,
  /^data\//i,
  /^test-results\//i,
  /^\.runtime\//i,
  /^\.cache\//i,
  /^node_modules\//i,
  /(^|\/)__pycache__\//i,
  /\.pyc$/i,
  /tsubunova/i,
  /\.(ckpt|pth|pt|onnx|safetensors|bin)$/i,
  /(^|\/)backups\//i,
  /^scripts\/verify-(world3d|character3d|vfx|cp0|smart2d|v230|v220-rc2|v211|v21|v20|v131|v13|v12|v11|v10|v0\d|foundation).+\.mjs$/i,
];

export function isPublicReleaseFile(relPath) {
  const norm = relPath.replace(/\\/g, '/').replace(/^\.\//, '');
  if (!norm) return false;
  if (INTERNAL_DEV_FILES.has(norm)) return false;
  if (INTERNAL_DEV_FILES.has(path.basename(norm)) && !norm.includes('/')) return false;
  if (FORBIDDEN_PATTERNS.some((re) => re.test(norm))) return false;
  return true;
}

export function collectPublicFiles(rootDir, trackedFiles) {
  const set = new Set();
  for (const rel of trackedFiles) {
    const norm = rel.replace(/\\/g, '/');
    if (isPublicReleaseFile(norm)) set.add(norm);
  }
  for (const rel of EXTRA_PUBLIC_FILES) {
    const norm = rel.replace(/\\/g, '/');
    if (isPublicReleaseFile(norm) && fs.existsSync(path.join(rootDir, norm))) {
      set.add(norm);
    }
  }
  return [...set].sort();
}
