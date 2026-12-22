import React, { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  Cpu,
  FileCode2,
  RotateCcw,
  Server,
  Sparkles,
  Users,
} from 'lucide-react';
import { StudioBridge } from '../../core/bridge/StudioBridge.js';
import { useStudio } from '../../core/state/StudioContext.js';
import type {
  AgentTaskRecord,
  AiProviderConfig,
  AiUsageSummary,
  GatewayAgentRecord,
  GatewayAuditLogEntry,
  GatewayTokenMeta,
  ProjectLockRecord,
} from '../../shared/ai/gatewayContracts.js';
import type { GameProject } from '../../shared/schema/projectSchema.js';
import { AiAssistantTab } from './AiAssistantTab.js';
import { AiOfflinePatchTab } from './AiOfflinePatchTab.js';
import { AiProviderSettingsTab } from './AiProviderSettingsTab.js';
import { CollaborationCenterTab } from './CollaborationCenterTab.js';
import { McpGatewayTab } from './McpGatewayTab.js';
import { AssetAdaptersTab } from './AssetAdaptersTab.js';

type AiStudioTab = 'assistant' | 'offline' | 'providers' | 'mcp' | 'collab' | 'adapters';

export function AiStudioView() {
  const { activeProject, updateActiveProject, setScreen, showToast } = useStudio();
  const [tab, setTab] = useState<AiStudioTab>('offline');
  const [rollbackSnapshot, setRollbackSnapshot] = useState<GameProject | null>(null);
  const [providers, setProviders] = useState<AiProviderConfig[]>([]);
  const [usage, setUsage] = useState<AiUsageSummary | null>(null);
  const [mcpStatus, setMcpStatus] = useState<{
    studioVersion: string;
    loopbackOnly: boolean;
    httpMcpUrl: string;
    localApiUrl: string;
    stdioCommand: string;
    toolCount: number;
    activeLocks: number;
  } | null>(null);
  const [agents, setAgents] = useState<GatewayAgentRecord[]>([]);
  const [tokens, setTokens] = useState<GatewayTokenMeta[]>([]);
  const [locks, setLocks] = useState<ProjectLockRecord[]>([]);
  const [tasks, setTasks] = useState<AgentTaskRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<GatewayAuditLogEntry[]>([]);

  const refreshGatewayData = useCallback(async () => {
    try {
      const [provs, usg, mcp, ags, lks, tks, aud] = await Promise.all([
        StudioBridge.getAiProviders(),
        StudioBridge.getAiUsage(),
        StudioBridge.getGatewayMcpStatus(),
        StudioBridge.listGatewayAgents(),
        StudioBridge.listLocks(activeProject?.id),
        StudioBridge.listTasks(activeProject?.id),
        StudioBridge.listGatewayAudit(40),
      ]);
      setProviders(provs);
      setUsage(usg);
      setMcpStatus(mcp);
      setAgents(ags.agents);
      setTokens(ags.tokens);
      setLocks(lks);
      setTasks(tks);
      setAuditLogs(aud);
    } catch {
      // Keep UI responsive even if a poll fails
    }
  }, [activeProject?.id]);

  useEffect(() => {
    setRollbackSnapshot(null);
    void refreshGatewayData();
  }, [activeProject?.id, refreshGatewayData]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Header Bar */}
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={20} color="#A855F7" />
            AI Studio &amp; Multi-Agent Gateway V1.1
            {activeProject ? ` (${activeProject.name})` : ''}
          </h2>
          <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 4 }}>
            รองรับทั้งโหมดออฟไลน์ฟรี (Safe Patch), Local AI (Ollama/LM Studio), Cloud API, MCP Server และ ChatGPT Desktop Commander
          </div>
        </div>
        {rollbackSnapshot && (
          <button
            type="button"
            className="btn btn-sm btn-danger"
            data-testid="btn-rollback-proposal"
            onClick={() => {
              updateActiveProject(() => rollbackSnapshot);
              setRollbackSnapshot(null);
              showToast('info', 'ย้อนกลับ (Rollback) การเปลี่ยนแปลงล่าสุดแล้ว');
            }}
          >
            <RotateCcw size={14} /> ย้อนกลับก่อนใช้ AI Patch
          </button>
        )}
      </div>

      {/* Sub-Tabs */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'assistant' ? 'btn-primary' : ''}`}
          data-testid="tab-ai-assistant"
          onClick={() => setTab('assistant')}
        >
          <Bot size={14} /> AI Assistant (แชทจริง)
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'adapters' ? 'btn-primary' : ''}`}
          data-testid="tab-ai-adapters"
          onClick={() => setTab('adapters')}
        >
          <Cpu size={14} /> Hardware &amp; Adapters
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'offline' ? 'btn-primary' : ''}`}
          data-testid="tab-ai-offline"
          onClick={() => setTab('offline')}
        >
          <FileCode2 size={14} /> Offline Prompt &amp; Safe Patch
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'providers' ? 'btn-primary' : ''}`}
          data-testid="tab-ai-providers"
          onClick={() => setTab('providers')}
        >
          <Cpu size={14} /> ตั้งค่า AI Provider
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'mcp' ? 'btn-primary' : ''}`}
          data-testid="tab-ai-mcp"
          onClick={() => setTab('mcp')}
        >
          <Server size={14} /> MCP Server &amp; Security
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'collab' ? 'btn-primary' : ''}`}
          data-testid="tab-ai-collab"
          onClick={() => setTab('collab')}
        >
          <Users size={14} /> AI Collaboration ({agents.filter((a) => a.status === 'connected' || a.status === 'working').length} Active)
        </button>
      </div>

      {/* Tab Content */}
      {(tab === 'assistant' || tab === 'offline') && !activeProject ? (
        <div className="card" style={{ maxWidth: 640, margin: '24px auto', textAlign: 'center' }}>
          <h3>กรุณาเปิดหรือสร้างโปรเจกต์ก่อนใช้งาน AI Assistant</h3>
          <p style={{ color: '#94A3B8', fontSize: 13 }}>
            คุณยังสามารถตั้งค่า AI Provider, MCP Server และสร้าง Token ในแท็บอื่นได้ตามปกติ
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 12 }}>
            <button className="btn btn-primary" onClick={() => setScreen('new-game')}>สร้างเกมใหม่</button>
            <button className="btn" onClick={() => setScreen('projects')}>คลังโปรเจกต์</button>
          </div>
        </div>
      ) : null}

      {tab === 'assistant' && activeProject && (
        <AiAssistantTab providers={providers} onAppliedSnapshot={setRollbackSnapshot} />
      )}
      {tab === 'offline' && activeProject && (
        <AiOfflinePatchTab onAppliedSnapshot={setRollbackSnapshot} />
      )}
      {tab === 'providers' && (
        <AiProviderSettingsTab providers={providers} usage={usage} onRefresh={refreshGatewayData} />
      )}
      {tab === 'mcp' && (
        <McpGatewayTab
          mcpStatus={mcpStatus}
          agents={agents}
          tokens={tokens}
          auditLogs={auditLogs}
          onRefresh={refreshGatewayData}
        />
      )}
      {tab === 'collab' && (
        <CollaborationCenterTab
          agents={agents}
          locks={locks}
          tasks={tasks}
          onRefresh={refreshGatewayData}
        />
      )}
      {tab === 'adapters' && <AssetAdaptersTab />}
    </div>
  );
}
