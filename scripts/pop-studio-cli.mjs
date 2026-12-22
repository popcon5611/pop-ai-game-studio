import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(process.env.POP_STUDIO_ROOT_DIR || path.join(__dirname, '..'));
const port = Number(process.env.POP_STUDIO_PORT || 4577);
const baseUrl = `http://127.0.0.1:${port}`;

function parseFlags(args) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = args[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = 'true';
      }
    } else {
      positional.push(a);
    }
  }
  return { positional, flags };
}

async function resolveToken(agentId) {
  if (process.env.POP_STUDIO_AGENT_TOKEN) {
    return process.env.POP_STUDIO_AGENT_TOKEN.trim();
  }
  const { resolveStudioPaths } = await import('../dist-server/server/db/sqliteDb.js');
  const { SecretStoreService } = await import('../dist-server/server/services/secretStoreService.js');
  const paths = resolveStudioPaths(rootDir);
  const store = new SecretStoreService(paths.dataDir);
  const existing = store.getSecret(`cli_token_${agentId}`);
  if (existing) return existing;
  throw new Error(`No token in POP_STUDIO_AGENT_TOKEN or DPAPI vault (cli_token_${agentId}). Run: POP_STUDIO_CLI.bat init-token --agent ${agentId}`);
}

async function callGatewayTool(token, toolName, args) {
  const res = await fetch(`${baseUrl}/api/v1/gateway/tools/${encodeURIComponent(toolName)}/call`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ args }),
  });
  const json = await res.json();
  return { status: res.status, json };
}

async function main() {
  const { positional, flags } = parseFlags(process.argv.slice(2));
  const cmd = positional[0] || 'help';
  const agentId = flags.agent || process.env.POP_STUDIO_AGENT_ID || 'agent_chatgpt';

  if (cmd === 'help') {
    console.log(
      JSON.stringify(
        {
          usage: 'POP_STUDIO_CLI.bat <command> [options]',
          commands: [
            'status',
            'start',
            'init-token [--agent agent_chatgpt]',
            'projects',
            'create --name "My Game" [--dimension 2D|3D] [--template tpl_empty_2d]',
            'summary --project proj_xxx',
            'tools',
            'call <toolName> --json "{...}"',
            'screenshot --project proj_xxx [--view editor|game|app]',
            'playtest --project proj_xxx',
            'backup --project proj_xxx [--label "Checkpoint"]',
            'export --project proj_xxx',
          ],
        },
        null,
        2
      )
    );
    return;
  }

  if (cmd === 'status') {
    const [hRes, mRes] = await Promise.all([
      fetch(`${baseUrl}/api/v1/system/health`),
      fetch(`${baseUrl}/api/v1/gateway/mcp-status`),
    ]);
    console.log(JSON.stringify({ ok: hRes.ok && mRes.ok, health: await hRes.json(), mcp: await mRes.json() }, null, 2));
    return;
  }

  if (cmd === 'start') {
    try {
      const h = await fetch(`${baseUrl}/api/v1/system/health`, { signal: AbortSignal.timeout(1200) });
      if (h.ok) {
        console.log(JSON.stringify({ ok: true, alreadyRunning: true, url: baseUrl }));
        return;
      }
    } catch {
      // Not running yet
    }
    const batPath = path.join(rootDir, 'START_STUDIO.bat');
    if (!fs.existsSync(batPath)) throw new Error(`Missing ${batPath}`);
    execFileSync('cmd.exe', ['/c', batPath, '--no-window'], { cwd: rootDir, stdio: 'ignore' });
    console.log(JSON.stringify({ ok: true, started: true, url: baseUrl }));
    return;
  }

  if (cmd === 'init-token') {
    const { StudioDatabase, resolveStudioPaths } = await import('../dist-server/server/db/sqliteDb.js');
    const { SecretStoreService } = await import('../dist-server/server/services/secretStoreService.js');
    const { GatewayAuthService } = await import('../dist-server/server/services/gatewayAuthService.js');
    const paths = resolveStudioPaths(rootDir);
    const db = new StudioDatabase(paths);
    const store = new SecretStoreService(paths.dataDir);
    const auth = new GatewayAuthService(db, store);
    try {
      const created = auth.createToken(agentId, `cli-${new Date().toISOString().slice(0, 10)}`);
      store.setSecret(`cli_token_${agentId}`, created.token);
      console.log(
        JSON.stringify(
          {
            ok: true,
            agentId,
            tokenPrefix: created.meta.tokenPrefix,
            storedInDpapiVault: true,
            vaultKey: `cli_token_${agentId}`,
            ...(flags['print-once'] === 'true' ? { token: created.token } : {}),
          },
          null,
          2
        )
      );
    } finally {
      db.close();
    }
    return;
  }

  if (cmd === 'tools') {
    const res = await fetch(`${baseUrl}/api/v1/gateway/tools`);
    console.log(JSON.stringify(await res.json(), null, 2));
    return;
  }

  const token = await resolveToken(agentId);

  if (cmd === 'projects') {
    const { json } = await callGatewayTool(token, 'project_list', { offset: 0, limit: 30 });
    console.log(JSON.stringify(json, null, 2));
    return;
  }

  if (cmd === 'create') {
    const { json } = await callGatewayTool(token, 'project_create', {
      name: flags.name || 'ChatGPT Game',
      dimension: flags.dimension || '2D',
      templateId: flags.template || (flags.dimension === '3D' ? 'tpl_empty_3d' : 'tpl_empty_2d'),
    });
    console.log(JSON.stringify(json, null, 2));
    return;
  }

  if (cmd === 'summary') {
    const { json } = await callGatewayTool(token, 'project_summary', { projectId: flags.project || positional[1] });
    console.log(JSON.stringify(json, null, 2));
    return;
  }

  if (cmd === 'screenshot') {
    const { json } = await callGatewayTool(token, 'visual_capture', {
      projectId: flags.project || undefined,
      view: flags.view || (flags.project ? 'editor' : 'app'),
    });
    // Strip huge base64 from CLI stdout so ChatGPT/Desktop Commander gets compact path + metadata
    if (json?.images) {
      json.images = json.images.map((i) => ({ mimeType: i.mimeType, path: i.path, caption: i.caption }));
    }
    console.log(JSON.stringify(json, null, 2));
    return;
  }

  if (cmd === 'playtest') {
    const { json } = await callGatewayTool(token, 'playtest_run', { projectId: flags.project || positional[1] });
    console.log(JSON.stringify(json, null, 2));
    return;
  }

  if (cmd === 'backup') {
    const { json } = await callGatewayTool(token, 'project_backup', {
      projectId: flags.project || positional[1],
      label: flags.label || 'CLI Checkpoint',
    });
    console.log(JSON.stringify(json, null, 2));
    return;
  }

  if (cmd === 'export') {
    const { json } = await callGatewayTool(token, 'build_export_web', { projectId: flags.project || positional[1] });
    console.log(JSON.stringify(json, null, 2));
    return;
  }

  if (cmd === 'call') {
    const toolName = positional[1];
    if (!toolName) throw new Error('Missing toolName: POP_STUDIO_CLI.bat call <toolName> --json "{...}"');
    const args = flags.json ? JSON.parse(flags.json) : {};
    const { json } = await callGatewayTool(token, toolName, args);
    if (json?.images) {
      json.images = json.images.map((i) => ({ mimeType: i.mimeType, path: i.path, caption: i.caption }));
    }
    console.log(JSON.stringify(json, null, 2));
    return;
  }

  throw new Error(`Unknown command: ${cmd}. Run POP_STUDIO_CLI.bat help`);
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
  process.exit(1);
});
