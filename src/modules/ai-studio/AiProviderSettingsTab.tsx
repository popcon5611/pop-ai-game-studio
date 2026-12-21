import React, { useState } from 'react';
import { CheckCircle2, Cpu, KeyRound, RefreshCw, Shield, Trash2, WifiOff } from 'lucide-react';
import { StudioBridge } from '../../core/bridge/StudioBridge.js';
import { useStudio } from '../../core/state/StudioContext.js';
import type { AiBudgetPolicy, AiProviderConfig, AiUsageSummary } from '../../shared/ai/gatewayContracts.js';

interface Props {
  providers: AiProviderConfig[];
  usage: AiUsageSummary | null;
  onRefresh: () => Promise<void>;
}

export function AiProviderSettingsTab({ providers, usage, onRefresh }: Props) {
  const { showToast } = useStudio();
  const [selectedId, setSelectedId] = useState(providers[0]?.id ?? 'prov_ollama');
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [modelsCache, setModelsCache] = useState<Record<string, string[]>>({});
  const [testResult, setTestResult] = useState<{ ok: boolean; status: string; messageTh: string } | null>(null);
  const [testing, setTesting] = useState(false);

  const selected = providers.find((p) => p.id === selectedId) ?? providers[0];
  const policy: AiBudgetPolicy | undefined = usage?.policy;

  if (!selected) return null;

  async function handleTest(id: string) {
    setTesting(true);
    try {
      const res = await StudioBridge.testAiProvider(id);
      setTestResult(res);
      if (res.models.length > 0) {
        setModelsCache((prev) => ({ ...prev, [id]: res.models }));
      }
      showToast(res.ok ? 'success' : 'info', res.messageTh);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'ทดสอบการเชื่อมต่อไม่สำเร็จ');
    } finally {
      setTesting(false);
    }
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
      {/* Provider List & Editor */}
      <div className="card" data-testid="ai-provider-settings-panel">
        <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Cpu size={16} color="#38BDF8" /> ตั้งค่า AI Provider (Local &amp; Cloud)
        </h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
          {providers.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`btn btn-sm ${p.id === selected.id ? 'btn-primary' : ''}`}
              data-testid={`btn-select-provider-${p.kind}`}
              onClick={() => {
                setSelectedId(p.id);
                setTestResult(null);
              }}
            >
              {p.name}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={selected.enabled}
              onChange={(e) => {
                void StudioBridge.updateAiProvider(selected.id, { enabled: e.target.checked }).then(onRefresh);
              }}
            />
            เปิดใช้งาน {selected.name}
          </label>

          <div>
            <div style={{ fontSize: 12, color: '#94A3B8', marginBottom: 4 }}>Endpoint URL</div>
            <input
              className="input"
              defaultValue={selected.endpoint}
              key={`ep-${selected.id}`}
              onBlur={(e) => {
                if (e.target.value !== selected.endpoint) {
                  void StudioBridge.updateAiProvider(selected.id, { endpoint: e.target.value }).then(onRefresh);
                }
              }}
              style={{ width: '100%' }}
            />
          </div>

          <div>
            <div style={{ fontSize: 12, color: '#94A3B8', marginBottom: 4 }}>ชื่อโมเดล (เลือกจากรายการหรือพิมพ์เอง)</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="input"
                data-testid="input-provider-model"
                defaultValue={selected.model}
                key={`mdl-${selected.id}-${selected.model}`}
                onBlur={(e) => {
                  if (e.target.value !== selected.model) {
                    void StudioBridge.updateAiProvider(selected.id, { model: e.target.value }).then(onRefresh);
                  }
                }}
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className="btn btn-sm"
                data-testid="btn-test-provider"
                disabled={testing}
                onClick={() => void handleTest(selected.id)}
              >
                <RefreshCw size={13} /> {testing ? 'กำลังตรวจ...' : 'ทดสอบ & ดึงโมเดล'}
              </button>
            </div>
            {(modelsCache[selected.id] ?? []).length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }} data-testid="provider-model-chips">
                {modelsCache[selected.id].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`btn btn-sm ${selected.model === m ? 'btn-primary' : ''}`}
                    onClick={() => void StudioBridge.updateAiProvider(selected.id, { model: m }).then(onRefresh)}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            <div>
              <div style={{ fontSize: 11, color: '#94A3B8' }}>Context Limit</div>
              <input
                type="number"
                className="input"
                defaultValue={selected.contextLimit}
                key={`ctx-${selected.id}`}
                onBlur={(e) => void StudioBridge.updateAiProvider(selected.id, { contextLimit: Number(e.target.value) }).then(onRefresh)}
                style={{ width: '100%' }}
              />
            </div>
            <div>
              <div style={{ fontSize: 11, color: '#94A3B8' }}>Output Limit</div>
              <input
                type="number"
                className="input"
                defaultValue={selected.outputLimit}
                key={`out-${selected.id}`}
                onBlur={(e) => void StudioBridge.updateAiProvider(selected.id, { outputLimit: Number(e.target.value) }).then(onRefresh)}
                style={{ width: '100%' }}
              />
            </div>
            <div>
              <div style={{ fontSize: 11, color: '#94A3B8' }}>Timeout (ms)</div>
              <input
                type="number"
                className="input"
                defaultValue={selected.timeoutMs}
                key={`to-${selected.id}`}
                onBlur={(e) => void StudioBridge.updateAiProvider(selected.id, { timeoutMs: Number(e.target.value) }).then(onRefresh)}
                style={{ width: '100%' }}
              />
            </div>
          </div>

          {selected.kind !== 'ollama' && selected.kind !== 'lmstudio' && (
            <div style={{ padding: 10, borderRadius: 8, background: '#090C18', border: '1px solid #2A335A' }}>
              <div style={{ fontSize: 12, color: '#CBD5E1', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                <KeyRound size={13} color="#FBBF24" />
                API Key (เข้ารหัสด้วย Windows DPAPI — ไม่บันทึกลง Project JSON/Log):{' '}
                <strong style={{ color: selected.hasApiKey ? '#4ADE80' : '#94A3B8' }}>
                  {selected.hasApiKey ? 'บันทึกไว้แล้ว' : 'ยังไม่ตั้งค่า'}
                </strong>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="password"
                  className="input"
                  value={apiKeyDraft}
                  onChange={(e) => setApiKeyDraft(e.target.value)}
                  placeholder="วาง API Key ที่นี่..."
                  style={{ flex: 1 }}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    if (!apiKeyDraft.trim()) return;
                    void StudioBridge.setAiProviderSecret(selected.id, apiKeyDraft).then(() => {
                      setApiKeyDraft('');
                      showToast('success', 'บันทึก API Key ลง Windows DPAPI Vault แล้ว');
                      return onRefresh();
                    });
                  }}
                >
                  บันทึก Key
                </button>
                {selected.hasApiKey && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => {
                      void StudioBridge.deleteAiProviderSecret(selected.id).then(() => {
                        showToast('info', 'ลบ API Key แล้ว');
                        return onRefresh();
                      });
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          )}

          {testResult && (
            <div
              data-testid="provider-test-result"
              style={{
                padding: 10,
                borderRadius: 8,
                fontSize: 12,
                background: testResult.ok ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)',
                border: `1px solid ${testResult.ok ? '#22C55E' : '#EF4444'}`,
                color: testResult.ok ? '#4ADE80' : '#FCA5A5',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              {testResult.ok ? <CheckCircle2 size={15} /> : <WifiOff size={15} />}
              <span>{testResult.messageTh}</span>
            </div>
          )}
        </div>
      </div>

      {/* Budget & Hardware Guardrails */}
      <div className="card">
        <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Shield size={16} color="#22C55E" /> การควบคุมค่าใช้จ่ายและทรัพยากร (GTX 1060 6GB)
        </h3>
        {policy && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="checkbox"
                checked={policy.freeLocalOnly}
                onChange={(e) => void StudioBridge.updateAiBudget({ freeLocalOnly: e.target.checked }).then(onRefresh)}
              />
              <span>โหมด Free / Local Only (บล็อก Cloud API เสียเงินอัตโนมัติ)</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="checkbox"
                checked={policy.allowCloudApi}
                onChange={(e) => void StudioBridge.updateAiBudget({ allowCloudApi: e.target.checked }).then(onRefresh)}
              />
              <span>อนุญาตเรียก Cloud AI API เมื่อตั้งค่า API Key แล้ว</span>
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div>
                <div style={{ fontSize: 11, color: '#94A3B8' }}>จำกัดคำขอ/วัน</div>
                <input
                  type="number"
                  className="input"
                  defaultValue={policy.maxDailyRequests}
                  onBlur={(e) => void StudioBridge.updateAiBudget({ maxDailyRequests: Number(e.target.value) }).then(onRefresh)}
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <div style={{ fontSize: 11, color: '#94A3B8' }}>จำกัด Token/วัน</div>
                <input
                  type="number"
                  className="input"
                  defaultValue={policy.maxDailyTokens}
                  onBlur={(e) => void StudioBridge.updateAiBudget({ maxDailyTokens: Number(e.target.value) }).then(onRefresh)}
                  style={{ width: '100%' }}
                />
              </div>
            </div>
            <div style={{ padding: 10, borderRadius: 8, background: '#090C18', border: '1px solid #2A335A', fontSize: 12 }}>
              <div>การใช้งานวันนี้: {usage?.todayRequests ?? 0} คำขอ | {usage?.todayTokens ?? 0} tokens</div>
              <div style={{ color: '#94A3B8', marginTop: 4 }}>
                ค่าใช้จ่ายประมาณการวันนี้: \${usage?.todayEstimatedUsd ?? 0} (Local AI = ฟรี 0 บาท)
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
