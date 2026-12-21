import React, { useState } from 'react';
import { Copy, Key, Lock, Server, ShieldAlert, Trash2 } from 'lucide-react';
import { StudioBridge } from '../../core/bridge/StudioBridge.js';
import { useStudio } from '../../core/state/StudioContext.js';
import type {
  GatewayAgentRecord,
  GatewayAuditLogEntry,
  GatewayTokenMeta,
} from '../../shared/ai/gatewayContracts.js';

interface Props {
  mcpStatus: {
    studioVersion: string;
    loopbackOnly: boolean;
    httpMcpUrl: string;
    localApiUrl: string;
    stdioCommand: string;
    toolCount: number;
    activeLocks: number;
  } | null;
  agents: GatewayAgentRecord[];
  tokens: GatewayTokenMeta[];
  auditLogs: GatewayAuditLogEntry[];
  onRefresh: () => Promise<void>;
}

export function McpGatewayTab({ mcpStatus, agents, tokens, auditLogs, onRefresh }: Props) {
  const { showToast } = useStudio();
  const [selectedAgentId, setSelectedAgentId] = useState(agents[0]?.id ?? 'agent_chatgpt');
  const [createdPlainToken, setCreatedPlainToken] = useState<string | null>(null);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Server Status */}
      <div className="card" data-testid="mcp-server-status-card">
        <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Server size={16} color="#A855F7" /> POP AI GAME STUDIO MCP Server &amp; Local API
        </h3>
        {mcpStatus && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, fontSize: 12 }}>
            <div style={{ padding: 10, borderRadius: 8, background: '#090C18', border: '1px solid #2A335A' }}>
              <div style={{ color: '#94A3B8' }}>Streamable HTTP MCP (Loopback Only)</div>
              <div style={{ color: '#38BDF8', fontFamily: 'monospace', marginTop: 4 }}>{mcpStatus.httpMcpUrl}</div>
            </div>
            <div style={{ padding: 10, borderRadius: 8, background: '#090C18', border: '1px solid #2A335A' }}>
              <div style={{ color: '#94A3B8' }}>Local CLI / ChatGPT Desktop Commander</div>
              <div style={{ color: '#4ADE80', fontFamily: 'monospace', marginTop: 4 }}>POP_STUDIO_CLI.bat</div>
            </div>
            <div style={{ padding: 10, borderRadius: 8, background: '#090C18', border: '1px solid #2A335A' }}>
              <div style={{ color: '#94A3B8' }}>จำนวนเครื่องมือ MCP ที่พร้อมใช้งาน</div>
              <div style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>{mcpStatus.toolCount} เครื่องมือ</div>
            </div>
          </div>
        )}
      </div>

      {/* Token Provisioning & Revocation */}
      <div className="card" data-testid="gateway-security-card">
        <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Key size={16} color="#FBBF24" /> จัดการสิทธิ์ Agent &amp; Token ความปลอดภัย
        </h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 10 }}>
          <select
            className="input"
            value={selectedAgentId}
            onChange={(e) => setSelectedAgentId(e.target.value)}
            style={{ width: 240 }}
          >
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.id})
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            data-testid="btn-create-agent-token"
            onClick={() => {
              void StudioBridge.createAgentToken(selectedAgentId, 'manual-ui').then((res) => {
                setCreatedPlainToken(res.token);
                showToast('success', 'สร้าง Agent Token ใหม่แล้ว (แสดงครั้งเดียว)');
                return onRefresh();
              });
            }}
          >
            สร้าง Bearer Token
          </button>
        </div>

        {createdPlainToken && (
          <div
            data-testid="created-token-banner"
            style={{
              padding: 10,
              borderRadius: 8,
              background: 'rgba(245,158,11,0.12)',
              border: '1px solid #F59E0B',
              marginBottom: 10,
              fontSize: 12,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <span>
              Token (คัดลอกเก็บไว้ตอนนี้เท่านั้น): <code style={{ color: '#FDE68A' }}>{createdPlainToken}</code>
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                void navigator.clipboard?.writeText(createdPlainToken);
                showToast('info', 'คัดลอก Token แล้ว');
              }}
            >
              <Copy size={12} /> คัดลอก
            </button>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {tokens.slice(0, 8).map((t) => (
            <div
              key={t.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '6px 10px',
                borderRadius: 6,
                background: '#090C18',
                fontSize: 12,
              }}
            >
              <span>
                <strong>{t.agentId}</strong> · <code>{t.tokenPrefix}...</code> · {t.label}{' '}
                {t.revokedAt ? <span style={{ color: '#EF4444' }}>(เพิกถอนแล้ว)</span> : <span style={{ color: '#4ADE80' }}>(ใช้งานได้)</span>}
              </span>
              {!t.revokedAt && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => void StudioBridge.revokeAgentToken(t.id).then(onRefresh)}
                >
                  <Trash2 size={12} /> เพิกถอน
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Audit Log */}
      <div className="card">
        <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <ShieldAlert size={16} color="#38BDF8" /> บันทึกการเข้าถึงและตรวจสอบความปลอดภัย (Audit Log)
        </h3>
        <div style={{ maxHeight: 220, overflowY: 'auto', fontSize: 12 }}>
          {auditLogs.length === 0 ? (
            <div style={{ color: '#64748B' }}>ยังไม่มีประวัติคำสั่งจาก Agent ภายนอก</div>
          ) : (
            auditLogs.slice(0, 25).map((log) => (
              <div
                key={log.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '5px 8px',
                  borderBottom: '1px solid #1E293B',
                }}
              >
                <span>
                  <strong style={{ color: log.status === 'ok' ? '#4ADE80' : log.status === 'conflict' ? '#FBBF24' : '#F87171' }}>
                    [{log.status.toUpperCase()}]
                  </strong>{' '}
                  {log.agentId} · {log.transport} · {log.toolName || log.action}
                </span>
                <span style={{ color: '#94A3B8' }}>{log.detailRedacted.slice(0, 60)}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
