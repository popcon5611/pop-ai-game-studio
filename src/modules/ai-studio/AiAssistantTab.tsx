import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Image as ImageIcon,
  Send,
  ShieldCheck,
  Square,
  Sparkles,
} from 'lucide-react';
import { StudioBridge } from '../../core/bridge/StudioBridge.js';
import { useStudio } from '../../core/state/StudioContext.js';
import { applyAiProposal, previewAiProposal } from '../../shared/ai/aiPatchEngine.js';
import type { AiChatMessage, AiProviderConfig } from '../../shared/ai/gatewayContracts.js';
import type { GameProject } from '../../shared/schema/projectSchema.js';

const QUICK_THAI_PROMPTS = [
  'ช่วยออกแบบไอเท็มยาฟื้นพลัง ภารกิจเก็บเหรียญ และกฎ Visual Logic ให้เหมาะกับเกมนี้',
  'แนะนำวิธีปรับเกมให้เล่นลื่นบนมือถือและเพิ่มความสนุกให้ผู้เล่นใหม่',
  'สร้างบรรยากาศฉากตอนค่ำคืนพร้อมเพิ่มตัวแปรคะแนนโบนัส',
];

interface Props {
  providers: AiProviderConfig[];
  onAppliedSnapshot: (previous: GameProject) => void;
}

export function AiAssistantTab({ providers, onAppliedSnapshot }: Props) {
  const { activeProject, updateActiveProject, saveActiveProject, showToast } = useStudio();
  const [selectedProviderId, setSelectedProviderId] = useState('prov_ollama');
  const [modelOverride, setModelOverride] = useState('');
  const [includeContext, setIncludeContext] = useState(true);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [inputMsg, setInputMsg] = useState('');
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [streamingText, setStreamingText] = useState('');
  const [pendingToolCall, setPendingToolCall] = useState<{
    toolName: string;
    args: Record<string, unknown>;
    reasonTh: string;
  } | null>(null);
  const [sending, setSending] = useState(false);

  const activeProvider = providers.find((p) => p.id === selectedProviderId) ?? providers[0];

  useEffect(() => {
    if (!activeProject) return;
    void StudioBridge.getAiChatHistory(activeProject.id)
      .then(setMessages)
      .catch(() => setMessages([]));
  }, [activeProject?.id]);

  if (!activeProject) return null;

  const isLocal = activeProvider?.kind === 'ollama' || activeProvider?.kind === 'lmstudio';

  async function handleSend() {
    if (!activeProject || !activeProvider || !inputMsg.trim() || sending) return;
    setSending(true);
    setStreamingText('');
    setPendingToolCall(null);
    try {
      const res = await StudioBridge.streamAiChat(
        {
          projectId: activeProject.id,
          providerId: activeProvider.id,
          model: modelOverride.trim() || activeProvider.model,
          message: inputMsg.trim(),
          includeProjectContext: includeContext,
          imageBase64,
        },
        (delta) => setStreamingText((prev) => prev + delta)
      );
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      setPendingToolCall(res.proposedToolCall ?? null);
      setInputMsg('');
      setImageBase64(null);
      setStreamingText('');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'ส่งข้อความไม่สำเร็จ');
      setStreamingText('');
    } finally {
      setSending(false);
    }
  }

  async function handleCancel() {
    if (!activeProject) return;
    await StudioBridge.cancelAiChat(activeProject.id).catch(() => {});
    setSending(false);
    showToast('info', 'ยกเลิกคำขอ AI แล้ว');
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Top Controls & Outbound Disclosure */}
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <label style={{ fontSize: 12, color: '#94A3B8' }}>Provider:</label>
          <select
            className="input"
            data-testid="select-ai-provider"
            value={selectedProviderId}
            onChange={(e) => {
              setSelectedProviderId(e.target.value);
              setModelOverride('');
            }}
            style={{ width: 210 }}
          >
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} {p.enabled ? '' : '(ปิดอยู่)'}
              </option>
            ))}
          </select>
          <input
            className="input"
            data-testid="input-ai-model-override"
            value={modelOverride}
            onChange={(e) => setModelOverride(e.target.value)}
            placeholder={activeProvider?.model || 'ชื่อโมเดล'}
            style={{ width: 180 }}
          />
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, color: '#CBD5E1' }}>
            <input
              type="checkbox"
              checked={includeContext}
              onChange={(e) => setIncludeContext(e.target.checked)}
            />
            ส่ง Context ฉากปัจจุบัน
          </label>
        </div>
        <div
          style={{
            fontSize: 12,
            padding: '4px 10px',
            borderRadius: 6,
            background: isLocal ? 'rgba(34,197,94,0.12)' : 'rgba(245,158,11,0.12)',
            color: isLocal ? '#4ADE80' : '#FBBF24',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <ShieldCheck size={14} />
          {isLocal
            ? 'Local AI: ข้อมูลทำงานภายในเครื่อง (127.0.0.1)'
            : 'Cloud AI: จะส่งเฉพาะข้อความและ Context ฉากที่เลือกเท่านั้น (ไม่ส่ง API Key/ไฟล์อื่น)'}
        </div>
      </div>

      {/* Quick Prompts */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {QUICK_THAI_PROMPTS.map((q, idx) => (
          <button
            key={idx}
            type="button"
            className="btn btn-sm"
            onClick={() => setInputMsg(q)}
          >
            <Sparkles size={12} /> {q.slice(0, 42)}...
          </button>
        ))}
      </div>

      {/* Chat History */}
      <div
        className="card"
        data-testid="ai-chat-history"
        style={{ minHeight: 240, maxHeight: 380, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}
      >
        {messages.length === 0 ? (
          <div style={{ color: '#64748B', textAlign: 'center', padding: 36, fontSize: 13 }}>
            พิมพ์คำสั่งภาษาไทยเพื่อคุยกับ AI (รองรับ Ollama บนเครื่องฟรี หรือ Cloud Provider ที่เปิดใช้งาน)
          </div>
        ) : (
          messages.map((m) => {
            const preview = m.proposalJson ? previewAiProposal(activeProject, m.proposalJson) : null;
            return (
              <div
                key={m.id}
                style={{
                  alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: '85%',
                  background: m.role === 'user' ? 'rgba(139,92,246,0.18)' : '#0B1020',
                  border: `1px solid ${m.role === 'user' ? '#7C3AED' : '#2A335A'}`,
                  borderRadius: 10,
                  padding: 10,
                }}
              >
                <div style={{ fontSize: 11, color: '#94A3B8', marginBottom: 4, display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span>{m.role === 'user' ? 'คุณ' : `AI (${m.model})`}</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '2px 6px', fontSize: 11 }}
                    onClick={() => {
                      void navigator.clipboard?.writeText(m.content);
                      showToast('info', 'คัดลอกข้อความแล้ว');
                    }}
                  >
                    <Copy size={11} />
                  </button>
                </div>
                <div style={{ whiteSpace: 'pre-wrap', fontSize: 13, color: '#F1F5F9' }}>{m.content}</div>
                {preview?.ok && preview.proposal && (
                  <div style={{ marginTop: 8, padding: 8, borderRadius: 6, background: 'rgba(34,197,94,0.08)', border: '1px solid #22C55E' }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: '#4ADE80', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <CheckCircle2 size={13} /> ข้อเสนอ Safe Patch: {preview.proposal.summaryTh}
                    </div>
                    <ul style={{ margin: '4px 0', paddingLeft: 18, fontSize: 12 }}>
                      {preview.diffLinesTh.map((d, i) => (
                        <li key={i}>{d}</li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        const applied = applyAiProposal(activeProject, preview.proposal!);
                        onAppliedSnapshot(applied.previousProject);
                        updateActiveProject(() => applied.nextProject);
                        void saveActiveProject();
                        showToast('success', `สร้าง Checkpoint และอัปเดต ${applied.appliedCount} รายการแล้ว`);
                      }}
                    >
                      สร้างจุดสำรอง &amp; นำไปใช้จริง
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Live Streaming Bubble */}
      {streamingText && (
        <div className="card" style={{ borderColor: '#7C3AED', fontSize: 13, whiteSpace: 'pre-wrap' }}>
          <div style={{ fontSize: 11, color: '#C084FC', marginBottom: 4 }}>กำลังสตรีมคำตอบจาก AI...</div>
          {streamingText}
        </div>
      )}

      {/* Safe Tool Call Explicit Approval Card */}
      {pendingToolCall && (
        <div className="card" data-testid="ai-tool-approval-card" style={{ borderColor: '#38BDF8', background: 'rgba(56,189,248,0.08)' }}>
          <div style={{ fontWeight: 600, fontSize: 13, color: '#38BDF8' }}>
            AI เสนอเรียกใช้เครื่องมือ: <code>{pendingToolCall.toolName}</code>
          </div>
          <div style={{ fontSize: 12, color: '#CBD5E1', margin: '4px 0' }}>{pendingToolCall.reasonTh}</div>
          <pre style={{ background: '#090C18', padding: 8, borderRadius: 6, fontSize: 11, margin: '6px 0' }}>
            {JSON.stringify(pendingToolCall.args, null, 2)}
          </pre>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              data-testid="btn-approve-ai-tool"
              onClick={() => {
                void StudioBridge.executeApprovedAiTool(activeProject.id, pendingToolCall.toolName, pendingToolCall.args).then(async (res) => {
                  if (res.ok) {
                    const refreshed = await StudioBridge.openProject(activeProject.id);
                    updateActiveProject(() => refreshed);
                    showToast('success', `รันเครื่องมือ ${pendingToolCall.toolName} สำเร็จ!`);
                  } else {
                    showToast('error', res.error || 'รันเครื่องมือไม่สำเร็จ');
                  }
                  setPendingToolCall(null);
                });
              }}
            >
              อนุมัติและรันเครื่องมือนี้ (Approve Tool)
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setPendingToolCall(null)}>
              ยกเลิก
            </button>
          </div>
        </div>
      )}

      {/* Input Bar */}
      <div className="card" style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
        <textarea
          className="input"
          data-testid="input-ai-chat"
          rows={2}
          value={inputMsg}
          onChange={(e) => setInputMsg(e.target.value)}
          placeholder="สั่ง AI เป็นภาษาไทย เช่น เพิ่มยาฟื้นพลัง และภารกิจเก็บเหรียญ..."
          style={{ flex: 1 }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleSend();
            }
          }}
        />
        <label className="btn btn-sm" title="แนบภาพอ้างอิง (ถ้าโมเดลรองรับ Vision)" style={{ cursor: 'pointer' }}>
          <ImageIcon size={14} /> {imageBase64 ? 'แนบแล้ว' : 'แนบภาพ'}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => setImageBase64(typeof reader.result === 'string' ? reader.result : null);
              reader.readAsDataURL(file);
            }}
          />
        </label>
        {sending ? (
          <button type="button" className="btn btn-danger btn-sm" onClick={() => void handleCancel()}>
            <Square size={14} /> หยุด
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            data-testid="btn-send-ai-chat"
            onClick={() => void handleSend()}
          >
            <Send size={14} /> ส่งคำสั่ง
          </button>
        )}
      </div>
    </div>
  );
}
