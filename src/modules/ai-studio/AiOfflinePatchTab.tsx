import React, { useState } from 'react';
import { CheckCircle2, Copy, FileCode2, ShieldAlert } from 'lucide-react';
import { useStudio } from '../../core/state/StudioContext.js';
import {
  AiChangeProposal,
  applyAiProposal,
  buildProjectPrompt,
  previewAiProposal,
} from '../../shared/ai/aiPatchEngine.js';
import { GameProject } from '../../shared/schema/projectSchema.js';

const SAMPLE_PROPOSAL_JSON = JSON.stringify(
  {
    proposalVersion: 1,
    summaryTh: 'เพิ่มยาฟื้นพลัง โบนัสคะแนน และภารกิจเก็บเหรียญ',
    operations: [
      { op: 'add_item', nameTh: 'ยาสมุนไพรวิเศษ', price: 20, healHp: 3 },
      { op: 'add_quest', titleTh: 'สะสมเหรียญนำโชค 5 เหรียญ', targetType: 'collect', targetCount: 5, rewardGold: 80 },
      { op: 'add_logic_rule', nameTh: 'เมื่อเก็บเหรียญ -> +15 คะแนน', eventType: 'on_collect', actionType: 'add_score', actionValue: 15 },
    ],
  },
  null,
  2
);

interface Props {
  onAppliedSnapshot: (previous: GameProject) => void;
}

export function AiOfflinePatchTab({ onAppliedSnapshot }: Props) {
  const { activeProject, updateActiveProject, saveActiveProject, showToast } = useStudio();
  const [goalTh, setGoalTh] = useState('เพิ่มไอเท็มฟื้นพลังและภารกิจสำหรับผู้เล่นใหม่');
  const [promptOut, setPromptOut] = useState('');
  const [proposalJson, setProposalJson] = useState('');
  const [previewResult, setPreviewResult] = useState<{
    ok: boolean;
    proposal?: AiChangeProposal;
    diffLinesTh: string[];
    errorTh?: string;
  } | null>(null);

  if (!activeProject) return null;

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
      <div className="card">
        <h3 style={{ marginTop: 0 }}>1. สร้างคำสั่ง Prompt (ไม่เสียโควต้า)</h3>
        <textarea
          className="input"
          rows={2}
          value={goalTh}
          onChange={(e) => setGoalTh(e.target.value)}
          placeholder="พิมพ์สิ่งที่อยากเพิ่มในเกม..."
          style={{ width: '100%', marginBottom: 10 }}
        />
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            data-testid="btn-build-prompt"
            onClick={() => {
              setPromptOut(buildProjectPrompt(activeProject, goalTh));
              showToast('success', 'สร้าง Prompt พร้อมโครงสร้างโปรเจกต์แล้ว');
            }}
          >
            <FileCode2 size={14} /> สร้าง Prompt
          </button>
          {promptOut && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                void navigator.clipboard?.writeText(promptOut);
                showToast('info', 'คัดลอก Prompt แล้ว');
              }}
            >
              <Copy size={14} /> คัดลอก
            </button>
          )}
        </div>
        {promptOut && (
          <pre
            data-testid="ai-generated-prompt"
            style={{
              background: '#090C18',
              padding: 10,
              borderRadius: 8,
              fontSize: 12,
              color: '#CBD5E1',
              whiteSpace: 'pre-wrap',
              border: '1px solid #2A335A',
              margin: 0,
            }}
          >
            {promptOut}
          </pre>
        )}
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>2. นำเข้า &amp; ตรวจสอบ Diff ก่อนใช้งานจริง</h3>
        <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm"
            data-testid="btn-load-sample-proposal"
            onClick={() => {
              setProposalJson(SAMPLE_PROPOSAL_JSON);
              setPreviewResult(null);
            }}
          >
            โหลดตัวอย่าง Proposal ที่ปลอดภัย
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            data-testid="btn-preview-proposal"
            onClick={() => setPreviewResult(previewAiProposal(activeProject, proposalJson))}
          >
            ตรวจสอบ Diff
          </button>
        </div>
        <textarea
          className="input"
          data-testid="input-ai-proposal"
          rows={7}
          value={proposalJson}
          onChange={(e) => {
            setProposalJson(e.target.value);
            setPreviewResult(null);
          }}
          placeholder="วาง JSON Proposal ที่นี่..."
          style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }}
        />

        {previewResult && (
          <div
            data-testid="ai-preview-box"
            style={{
              marginTop: 10,
              padding: 10,
              borderRadius: 8,
              background: previewResult.ok ? 'rgba(34,197,94,0.08)' : 'rgba(239,68,68,0.1)',
              border: `1px solid ${previewResult.ok ? '#22C55E' : '#EF4444'}`,
            }}
          >
            {previewResult.ok && previewResult.proposal ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#4ADE80', fontWeight: 600 }}>
                  <CheckCircle2 size={15} /> {previewResult.proposal.summaryTh}
                </div>
                <ul style={{ margin: '6px 0', paddingLeft: 18, fontSize: 12, color: '#E2E8F0' }}>
                  {previewResult.diffLinesTh.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  data-testid="btn-apply-proposal"
                  onClick={() => {
                    const res = applyAiProposal(activeProject, previewResult.proposal!);
                    onAppliedSnapshot(res.previousProject);
                    updateActiveProject(() => res.nextProject);
                    void saveActiveProject();
                    showToast('success', `นำเข้า ${res.appliedCount} รายการจาก AI Proposal และบันทึกแล้ว`);
                  }}
                >
                  ยืนยันการเปลี่ยนแปลง (Apply Safe Patch)
                </button>
              </>
            ) : (
              <div style={{ color: '#FCA5A5', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                <ShieldAlert size={15} /> {previewResult.errorTh}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
