import React, { useState } from 'react';
import { ArrowRightLeft, Lock, Play, Plus, RotateCcw, Unlock, Users, XCircle } from 'lucide-react';
import { StudioBridge } from '../../core/bridge/StudioBridge.js';
import { useStudio } from '../../core/state/StudioContext.js';
import type {
  AgentStatus,
  AgentTaskRecord,
  GatewayAgentRecord,
  ProjectLockRecord,
} from '../../shared/ai/gatewayContracts.js';

const STATUS_BADGE: Record<AgentStatus, { label: string; color: string }> = {
  connected: { label: 'Connected', color: '#22C55E' },
  idle: { label: 'Idle', color: '#38BDF8' },
  working: { label: 'Working', color: '#A855F7' },
  waiting: { label: 'Waiting', color: '#FBBF24' },
  disconnected: { label: 'Disconnected', color: '#94A3B8' },
  error: { label: 'Error', color: '#EF4444' },
  not_configured: { label: 'Not Configured', color: '#64748B' },
  not_tested: { label: 'Not Tested', color: '#F59E0B' },
};

interface Props {
  agents: GatewayAgentRecord[];
  locks: ProjectLockRecord[];
  tasks: AgentTaskRecord[];
  onRefresh: () => Promise<void>;
}

export function CollaborationCenterTab({ agents, locks, tasks, onRefresh }: Props) {
  const { activeProject, showToast } = useStudio();
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [assignedAgent, setAssignedAgent] = useState('agent_codex');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Connected Agents Grid */}
      <div className="card" data-testid="connected-agents-grid">
        <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Users size={16} color="#38BDF8" /> AI Collaboration Center — สถานะ Agent ตามหลักฐานจริง
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
          {agents.map((a) => {
            const badge = STATUS_BADGE[a.status];
            return (
              <div
                key={a.id}
                data-testid={`agent-card-${a.id}`}
                style={{
                  padding: 10,
                  borderRadius: 8,
                  background: '#090C18',
                  border: '1px solid #2A335A',
                  fontSize: 12,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <strong>{a.name}</strong>
                  <span
                    style={{
                      padding: '2px 7px',
                      borderRadius: 999,
                      fontSize: 10,
                      fontWeight: 700,
                      background: `${badge.color}22`,
                      color: badge.color,
                    }}
                  >
                    {badge.label}
                  </span>
                </div>
                <div style={{ color: '#94A3B8', fontSize: 11 }}>
                  Lock: {a.activeLockCount} · งานค้าง: {a.activeTaskCount}
                </div>
                <div style={{ color: '#64748B', fontSize: 10, marginTop: 2 }}>
                  {a.lastSeenAt ? `ล่าสุด: ${new Date(a.lastSeenAt).toLocaleTimeString('th-TH')}` : 'ยังไม่เคยเชื่อมต่อ'}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Project Locks */}
      <div className="card" data-testid="project-locks-card">
        <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Lock size={16} color="#F59E0B" /> Project / Scene Locks ({locks.length})
        </h3>
        {locks.length === 0 ? (
          <div style={{ fontSize: 12, color: '#64748B' }}>ไม่มี Lock ที่ค้างอยู่ โปรเจกต์พร้อมสำหรับการแก้ไข</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {locks.map((l) => (
              <div
                key={l.lockKey}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '6px 10px',
                  borderRadius: 6,
                  background: '#090C18',
                  fontSize: 12,
                }}
              >
                <span>
                  <code>{l.lockKey}</code> · โดย <strong>{l.ownerAgentId}</strong> ({l.reason})
                </span>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => void StudioBridge.forceUnlock(l.lockKey).then(onRefresh)}
                >
                  <Unlock size={12} /> ปลดล็อก
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Task Queue */}
      <div className="card" data-testid="task-queue-card">
        <h3 style={{ marginTop: 0 }}>Task Queue และการแบ่งงาน / Handoff</h3>
        {activeProject && (
          <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
            <input
              className="input"
              data-testid="input-new-task-title"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="ชื่องาน เช่น สร้างแผนที่หมู่บ้าน..."
              style={{ flex: 1, minWidth: 200 }}
            />
            <select
              className="input"
              value={assignedAgent}
              onChange={(e) => setAssignedAgent(e.target.value)}
              style={{ width: 200 }}
            >
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              data-testid="btn-add-task"
              onClick={() => {
                if (!newTaskTitle.trim()) return;
                void StudioBridge.createTask({
                  projectId: activeProject.id,
                  title: newTaskTitle.trim(),
                  assignedAgentId: assignedAgent,
                  priority: 'high',
                }).then(() => {
                  setNewTaskTitle('');
                  showToast('success', 'เพิ่มงานเข้าคิวแล้ว');
                  return onRefresh();
                });
              }}
            >
              <Plus size={13} /> เพิ่มงาน
            </button>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {tasks.length === 0 ? (
            <div style={{ fontSize: 12, color: '#64748B' }}>ยังไม่มีงานในคิว</div>
          ) : (
            tasks.map((t) => (
              <div
                key={t.id}
                style={{
                  padding: 10,
                  borderRadius: 8,
                  background: '#090C18',
                  border: '1px solid #2A335A',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                  fontSize: 12,
                }}
              >
                <div>
                  <strong>{t.title}</strong> · <span style={{ color: '#38BDF8' }}>{t.status}</span> · มอบหมาย:{' '}
                  <span>{t.assignedAgentId || 'ยังไม่ระบุ'}</span>
                  {t.handoffNote && <div style={{ color: '#94A3B8', fontSize: 11 }}>Handoff: {t.handoffNote}</div>}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {t.status === 'pending' && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void StudioBridge.updateTask(t.id, { status: 'in_progress' }).then(onRefresh)}
                    >
                      <Play size={12} /> เริ่ม
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      void StudioBridge.handoffTask(t.id, {
                        toAgentId: t.assignedAgentId === 'agent_codex' ? 'agent_chatgpt' : 'agent_codex',
                        handoffNote: 'ส่งต่อจาก AI Collaboration Center',
                      }).then(onRefresh)
                    }
                  >
                    <ArrowRightLeft size={12} /> ส่งต่อ
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void StudioBridge.retryTask(t.id).then(onRefresh)}
                  >
                    <RotateCcw size={12} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => void StudioBridge.cancelTask(t.id).then(onRefresh)}
                  >
                    <XCircle size={12} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
