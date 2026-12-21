# POP AI GAME STUDIO V1.1 — Local REST & MCP API Documentation

Base URL (Loopback Only): `http://127.0.0.1:4577`

## 1. Streamable HTTP MCP Endpoint
- `GET /mcp` — Server capabilities & tool count (`Authorization: Bearer pop_ag_*`)
- `POST /mcp` — JSON-RPC 2.0 (`initialize`, `tools/list`, `tools/call`, `resources/list`, `resources/read`)
- `DELETE /mcp` — Close MCP session

## 2. External Agent Local REST API (`Authorization: Bearer pop_ag_*`)
- `GET /api/v1/gateway/tools` — List all 58 schema-validated tools
- `POST /api/v1/gateway/tools/:toolName/call` — Body `{ "args": { ... } }`
- `POST /api/v1/gateway/batch` — Body `{ "projectId": "proj_...", "calls": [...] }` (max 15 calls)

## 3. Studio UI Management APIs (`X-Studio-Client: pop-ai-game-studio` on mutations)
- `GET /api/v1/gateway/mcp-status`
- `GET|POST /api/v1/gateway/agents`
- `POST /api/v1/gateway/agents/:agentId/tokens`
- `DELETE /api/v1/gateway/tokens/:tokenId`
- `GET|POST /api/v1/gateway/locks` & `DELETE /api/v1/gateway/locks/:lockKey`
- `GET|POST /api/v1/gateway/tasks`, `PUT /api/v1/gateway/tasks/:taskId`, `POST /api/v1/gateway/tasks/:taskId/(handoff|retry|cancel)`
- `GET /api/v1/gateway/audit`
- `GET /api/v1/ai/providers`, `PUT /api/v1/ai/providers/:id`, `PUT|DELETE /api/v1/ai/providers/:id/secret`, `POST /api/v1/ai/providers/:id/test`, `GET /api/v1/ai/providers/:id/models`
- `GET|PUT /api/v1/ai/budget`, `GET /api/v1/ai/usage`, `GET|POST /api/v1/ai/chat`, `POST /api/v1/ai/chat/cancel`
