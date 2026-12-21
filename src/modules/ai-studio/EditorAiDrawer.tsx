import React, { useState } from 'react';
import { Bot, ChevronRight, Send, Sparkles, X } from 'lucide-react';
import { StudioBridge } from '../../core/bridge/StudioBridge.js';
import { useStudio } from '../../core/state/StudioContext.js';
import { applyAiProposal, previewAiProposal } from '../../shared/ai/aiPatchEngine.js';

interface Props {
  selectedEntityId: string | null;
}

export function EditorAiDrawer({ selectedEntityId }: Props) {
  const { activeProject, updateActiveProject, saveActiveProject, showToast } = useStudio();
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [proposalJson, setProposalJson] = useState<string | null>(null);

  if (!activeProject) return null;

  if (!open) {
    return (
      <button
        type="button"
        className="btn btn-sm"
        data-testid="btn-toggle-editor-ai"
        onClick={() => setOpen(true)}
        title="เปิดหน้าต่าง AI ผู้ช่วย (พับเก็บได้)"
      >
        <Sparkles size={13} color="#A855F7" /> AI ผู้ช่วย
      </button>
    );
  }

  async function handleAsk() {
    if (!activeProject || !prompt.trim() || busy) return;
    setBusy(true);
    try {
      const res = await StudioBridge.sendAiChat({
        projectId: activeProject.id,
        providerId: 'prov_ollama',
        message: prompt.trim(),
        includeProjectContext: true,
        selectedEntityId,
      });
      setReplyText(res.assistantMessage.content);
      setProposalJson(res.assistantMessage.proposalJson);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'AI ไม่พร้อมใช้งาน (ใช้โหมดออฟไลน์ต่อได้ตามปกติ)');
    } finally {
      setBusy(false);
    }
  }

  const preview = proposalJson ? previewAiProposal(activeProject, proposalJson) : null;

  return (
    <div
      data-testid="editor-ai-drawer"
      style={{
        position: 'fixed',
        right: 16,
        bottom: 42,
        width: 340,
        maxWidth: '92vw',
        zIndex: 60,
        background: '#121629',
        border: '1px solid #3B4675',
        borderRadius: 12,
        padding: 12,
        boxShadow: '0 12px 32px rgba(0,0,0,0.55)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <strong style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
          <Bot size={15} color="#A855F7" /> AI ผู้ช่วยในฉาก
        </strong>
        <button type="button" className="btn btn-sm" onClick={() => setOpen(false)}>
          <X size={13} /> พับเก็บ
        </button>
      </div>
      <div style={{ fontSize: 11, color: '#94A3B8', marginBottom: 8 }}>
        {selectedEntityId ? `แนบ Context วัตถุ: ${selectedEntityId}` : 'แนบ Context ฉากปัจจุบันอัตโนมัติ (Local Ollama)'}
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        <input
          className="input"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="เช่น เพิ่มไอเท็มยาฟื้นพลัง..."
          style={{ flex: 1, fontSize: 12 }}
        />
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void handleAsk()}>
          <Send size={13} />
        </button>
      </div>
      {replyText && (
        <div style={{ marginTop: 8, maxHeight: 160, overflowY: 'auto', fontSize: 12, color: '#E2E8F0', background: '#090C18', padding: 8, borderRadius: 6 }}>
          {replyText}
        </div>
      )}
      {preview?.ok && preview.proposal && (
        <button
          type="button"
          className="btn btn-primary btn-sm"
          style={{ marginTop: 8, width: '100%' }}
          onClick={() => {
            const applied = applyAiProposal(activeProject, preview.proposal!);
            updateActiveProject(() => applied.nextProject);
            void saveActiveProject();
            showToast('success', `นำเข้า ${applied.appliedCount} รายการแล้ว`);
            setProposalJson(null);
          }}
        >
          <ChevronRight size={13} /> ยืนยันนำ Safe Patch ไปใช้
        </button>
      )}
    </div>
  );
}
