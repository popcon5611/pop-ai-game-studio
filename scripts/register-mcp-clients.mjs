import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(process.env.POP_STUDIO_ROOT_DIR || path.join(scriptDir, '..'));
const backupRoot = path.join(rootDir, 'data', 'config-backups', new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(backupRoot, { recursive: true });

const homeDir = os.homedir();
const codexPath = process.env.CODEX_CONFIG_PATH || path.join(homeDir, '.codex', 'config.toml');
const agyPath = process.env.ANTIGRAVITY_MCP_CONFIG_PATH || path.join(homeDir, '.gemini', 'config', 'mcp_config.json');
const stdioEntry = path.join(rootDir, 'dist-server', 'server', 'mcp', 'mcpStdioEntry.js');
const tomlEsc = (p) => p.replace(/\\/g, '\\\\');

const report = { backupRoot, codex: 'skipped', antigravity: 'skipped' };

// 1. Codex config.toml (non-destructive append)
if (fs.existsSync(codexPath)) {
  const raw = fs.readFileSync(codexPath, 'utf8');
  fs.writeFileSync(path.join(backupRoot, 'codex_config.toml.bak'), raw, 'utf8');
  if (!raw.includes('[mcp_servers.pop_ai_game_studio]')) {
    const block = [
      '',
      '[mcp_servers.pop_ai_game_studio]',
      'command = "node"',
      `args = ["--no-warnings=ExperimentalWarning", "${tomlEsc(stdioEntry)}"]`,
      '',
      '[mcp_servers.pop_ai_game_studio.env]',
      'POP_STUDIO_STDIO_LOCAL = "1"',
      `POP_STUDIO_ROOT_DIR = "${tomlEsc(rootDir)}"`,
      'POP_STUDIO_AGENT_ID = "agent_codex"',
      '',
    ].join('\n');
    fs.writeFileSync(codexPath, raw.trimEnd() + '\n' + block, 'utf8');
    report.codex = 'added';
  } else {
    report.codex = 'already_present';
  }
}

// 2. Antigravity mcp_config.json (non-destructive JSON merge)
if (fs.existsSync(agyPath)) {
  const raw = fs.readFileSync(agyPath, 'utf8');
  fs.writeFileSync(path.join(backupRoot, 'antigravity_mcp_config.json.bak'), raw, 'utf8');
  const parsed = JSON.parse(raw);
  parsed.mcpServers = parsed.mcpServers || {};
  if (!parsed.mcpServers.pop_ai_game_studio) {
    parsed.mcpServers.pop_ai_game_studio = {
      command: 'node',
      args: [
        '--no-warnings=ExperimentalWarning',
        stdioEntry,
      ],
      env: {
        POP_STUDIO_STDIO_LOCAL: '1',
        POP_STUDIO_ROOT_DIR: rootDir,
        POP_STUDIO_AGENT_ID: 'agent_neon',
      },
    };
    fs.writeFileSync(agyPath, JSON.stringify(parsed, null, 2) + '\n', 'utf8');
    report.antigravity = 'added';
  } else {
    report.antigravity = 'already_present';
  }
}

console.log(JSON.stringify(report, null, 2));
