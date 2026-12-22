import type { StudioToolContext, StudioToolRegistry } from '../services/studioToolRegistry.js';
import type { ProjectService } from '../services/projectService.js';
import { getStudioVersion } from '../services/appVersion.js';

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export class McpProtocolHandler {
  constructor(
    private readonly toolRegistry: StudioToolRegistry,
    private readonly projectService: ProjectService
  ) {}

  async handleMessage(
    msg: JsonRpcRequest,
    ctx: StudioToolContext
  ): Promise<JsonRpcResponse | null> {
    const id = msg.id ?? null;
    const isNotification = msg.id === undefined;

    try {
      switch (msg.method) {
        case 'initialize': {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              protocolVersion: '2025-03-26',
              capabilities: {
                tools: { listChanged: false },
                resources: { subscribe: false, listChanged: false },
              },
              serverInfo: {
                name: 'pop-ai-game-studio-mcp',
                version: getStudioVersion(),
              },
            },
          };
        }

        case 'notifications/initialized':
        case 'notifications/cancelled':
          return null;

        case 'ping':
          return isNotification ? null : { jsonrpc: '2.0', id, result: {} };

        case 'tools/list': {
          const defs = this.toolRegistry.listDefinitions();
          return {
            jsonrpc: '2.0',
            id,
            result: {
              tools: defs.map((d) => ({
                name: d.name,
                description: `[${d.category} | scope:${d.requiredScope}] ${d.description}`,
                inputSchema: d.inputSchema,
              })),
            },
          };
        }

        case 'tools/call': {
          const params = msg.params ?? {};
          const toolName = typeof params.name === 'string' ? params.name : '';
          const args =
            params.arguments && typeof params.arguments === 'object'
              ? (params.arguments as Record<string, unknown>)
              : {};
          const res = await this.toolRegistry.invoke(toolName, args, ctx);
          const content: Array<Record<string, unknown>> = [
            {
              type: 'text',
              text: JSON.stringify(
                { ok: res.ok, toolName: res.toolName, data: res.data, error: res.error, errorCode: res.errorCode, durationMs: res.durationMs },
                null,
                2
              ),
            },
          ];
          if (res.images) {
            for (const img of res.images) {
              content.push({
                type: 'image',
                data: img.dataBase64,
                mimeType: img.mimeType,
              });
            }
          }
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content,
              isError: !res.ok,
            },
          };
        }

        case 'resources/list': {
          const projects = this.projectService.listProjects();
          return {
            jsonrpc: '2.0',
            id,
            result: {
              resources: projects.slice(0, 30).map((p) => ({
                uri: `popstudio://projects/${p.id}/summary`,
                name: `${p.name} (${p.dimension})`,
                mimeType: 'application/json',
              })),
            },
          };
        }

        case 'resources/read': {
          const uri = typeof msg.params?.uri === 'string' ? msg.params.uri : '';
          const match = uri.match(/^popstudio:\/\/projects\/([^/]+)\/summary$/);
          if (!match) {
            return {
              jsonrpc: '2.0',
              id,
              error: { code: -32602, message: `Unsupported resource URI: ${uri}` },
            };
          }
          const summaryRes = await this.toolRegistry.invoke(
            'project_summary',
            { projectId: match[1] },
            ctx
          );
          return {
            jsonrpc: '2.0',
            id,
            result: {
              contents: [
                {
                  uri,
                  mimeType: 'application/json',
                  text: JSON.stringify(summaryRes.data ?? { error: summaryRes.error }, null, 2),
                },
              ],
            },
          };
        }

        default:
          if (isNotification) return null;
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32601, message: `Method not found: ${msg.method}` },
          };
      }
    } catch (err) {
      if (isNotification) return null;
      return {
        jsonrpc: '2.0',
        id,
        error: {
          code: -32000,
          message: err instanceof Error ? err.message : 'Internal MCP error',
        },
      };
    }
  }
}
