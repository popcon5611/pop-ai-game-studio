import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  Database,
  Egg,
  Package,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings2,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStudio } from '../../core/state/StudioContext.js';
import { formatFriendlyThaiError, FriendlyThaiError } from '../../core/errors/errorGuidance.js';
import {
  GAME_MODULE_CATALOG,
  getModuleManifest,
  installModuleWithDependencies,
  ModuleCategory,
  uninstallModuleSafely,
} from '../../shared/modules/moduleCatalog.js';
import {
  advanceQuestProgress,
  buyShopItem,
  claimQuestReward,
  craftRecipe,
  createInitialModuleSession,
  GachaPoolEntry,
  parseRuntimeSaveSlot,
  rollVirtualGacha,
  RuntimeModuleSession,
  serializeRuntimeSaveSlot,
} from '../../shared/modules/moduleRuntimeEngine.js';
import { makeStableId, validateProjectDataTables } from '../../shared/schema/projectSchema.js';

const CATEGORY_LABELS: Record<ModuleCategory | 'all', string> = {
  all: 'ทั้งหมด',
  core: 'ระบบหลัก (Core)',
  economy: 'ร้านค้า & คราฟต์',
  world: 'ขุดแร่ & โลก',
  companion: 'สัตว์เลี้ยง & กาชา',
  progression: 'ภารกิจ & ความสำเร็จ',
};

export function GameModulesView() {
  const { activeProject, updateActiveProject, saveActiveProject, setScreen, showToast } = useStudio();
  const [tab, setTab] = useState<'library' | 'tables' | 'playground'>('library');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<ModuleCategory | 'all'>('all');
  const [selectedModuleKey, setSelectedModuleKey] = useState<string>('mod_player_stats');
  const [guidedError, setGuidedError] = useState<FriendlyThaiError | null>(null);

  // Data Table quick form states
  const [newItemName, setNewItemName] = useState('');
  const [newItemPrice, setNewItemPrice] = useState(30);
  const [newQuestTitle, setNewQuestTitle] = useState('');
  const [jsonImportText, setJsonImportText] = useState('');

  // Playground state
  const [session, setSession] = useState<RuntimeModuleSession | null>(null);

  const tableIssues = useMemo(
    () => (activeProject ? validateProjectDataTables(activeProject) : []),
    [activeProject]
  );

  if (!activeProject) {
    return (
      <div className="card" style={{ maxWidth: 640, margin: '40px auto', textAlign: 'center' }}>
        <h2>Game Modules (ระบบเกมสำเร็จรูป)</h2>
        <p style={{ color: '#94A3B8' }}>กรุณาเปิดหรือสร้างโปรเจกต์ก่อนติดตั้งและตั้งค่าโมดูลเกม</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 14 }}>
          <button className="btn btn-primary" onClick={() => setScreen('new-game')}>สร้างเกมใหม่</button>
          <button className="btn" onClick={() => setScreen('projects')}>คลังโปรเจกต์</button>
        </div>
      </div>
    );
  }

  const activeSession = session && session.projectId === activeProject.id
    ? session
    : createInitialModuleSession(activeProject);

  const enabledMap = new Map(activeProject.modules.map((m) => [m.moduleKey, m]));
  const filteredCatalog = GAME_MODULE_CATALOG.filter((m) => {
    if (category !== 'all' && m.category !== category) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      m.nameTh.toLowerCase().includes(q) ||
      m.nameEn.toLowerCase().includes(q) ||
      m.descriptionTh.toLowerCase().includes(q)
    );
  });

  const selectedManifest = getModuleManifest(selectedModuleKey) ?? GAME_MODULE_CATALOG[0];
  const selectedAttachment = enabledMap.get(selectedManifest.key);

  const handleInstall = (moduleKey: string) => {
    setGuidedError(null);
    const res = installModuleWithDependencies(activeProject, moduleKey);
    if (!res.ok) {
      setGuidedError(formatFriendlyThaiError(res.errorTh));
      showToast('error', res.errorTh ?? 'ติดตั้งโมดูลไม่สำเร็จ');
      return;
    }
    updateActiveProject(() => res.project);
    setSelectedModuleKey(moduleKey);
    showToast('success', `เปิดใช้งาน ${getModuleManifest(moduleKey)?.nameTh ?? moduleKey} แล้ว (รวมโมดูลพึ่งพา ${res.installedKeys.length} รายการ)`);
  };

  const handleUninstall = (moduleKey: string) => {
    setGuidedError(null);
    const res = uninstallModuleSafely(activeProject, moduleKey);
    if (!res.ok) {
      setGuidedError(formatFriendlyThaiError(res.errorTh));
      showToast('error', res.errorTh ?? 'ไม่สามารถถอนการติดตั้งโมดูลนี้ได้');
      return;
    }
    updateActiveProject(() => res.project);
    showToast('info', `ปิดใช้งาน ${getModuleManifest(moduleKey)?.nameTh ?? moduleKey} แล้ว`);
  };

  const handleConfigChange = (moduleKey: string, fieldKey: string, val: string | number | boolean) => {
    updateActiveProject((proj) => ({
      ...proj,
      modules: proj.modules.map((m) =>
        m.moduleKey === moduleKey ? { ...m, config: { ...m.config, [fieldKey]: val } } : m
      ),
    }));
  };

  const handleResetModuleConfig = (moduleKey: string) => {
    const manifest = getModuleManifest(moduleKey);
    if (!manifest) return;
    updateActiveProject((proj) => ({
      ...proj,
      modules: proj.modules.map((m) =>
        m.moduleKey === moduleKey ? { ...m, config: { ...manifest.defaultConfig } } : m
      ),
    }));
    showToast('info', `รีเซ็ตค่า "${manifest.nameTh}" เป็นค่าเริ่มต้นแล้ว`);
  };

  const handleAddItem = () => {
    const clean = newItemName.trim();
    if (!clean) {
      setGuidedError(formatFriendlyThaiError('Schema validation: กรุณาระบุชื่อไอเท็ม'));
      return;
    }
    const safePrice = Math.max(0, Math.trunc(newItemPrice || 0));
    const itemId = makeStableId('itm');
    updateActiveProject((proj) => ({
      ...proj,
      dataTables: {
        ...proj.dataTables,
        items: [
          ...proj.dataTables.items,
          {
            id: itemId,
            nameTh: clean,
            category: 'consumable',
            price: safePrice,
            maxStack: 99,
            healHp: 1,
            attackBonus: 0,
            descriptionTh: 'ไอเท็มที่สร้างจาก Data Tables',
          },
        ],
        shops: [
          ...proj.dataTables.shops,
          { id: makeStableId('shp'), itemId, price: safePrice, stock: -1 },
        ],
      },
    }));
    setNewItemName('');
    setGuidedError(null);
    showToast('success', `เพิ่มไอเท็ม "${clean}" และเพิ่มลงร้านค้าเรียบร้อย`);
  };

  const handleAddQuest = () => {
    const clean = newQuestTitle.trim();
    if (!clean) return;
    updateActiveProject((proj) => ({
      ...proj,
      dataTables: {
        ...proj.dataTables,
        quests: [
          ...proj.dataTables.quests,
          {
            id: makeStableId('qst'),
            titleTh: clean,
            targetType: 'collect',
            targetCount: 3,
            rewardGold: 50,
            rewardExp: 30,
            rewardItemId: proj.dataTables.items[0]?.id ?? null,
          },
        ],
      },
    }));
    setNewQuestTitle('');
    showToast('success', `เพิ่มภารกิจ "${clean}" เรียบร้อย`);
  };

  const handleImportItemsJson = () => {
    setGuidedError(null);
    try {
      const parsed = JSON.parse(jsonImportText);
      if (!Array.isArray(parsed)) {
        throw new Error('JSON import validation failed: ข้อมูลต้องเป็น Array ของไอเท็ม');
      }
      const imported = parsed.map((row) => {
        if (!row || typeof row !== 'object' || Array.isArray(row)) {
          throw new Error('JSON import validation failed: แต่ละรายการต้องเป็น Object');
        }
        const rec = row as Record<string, unknown>;
        const rawPrice = Number(rec.price ?? 10);
        return {
          id: makeStableId('itm'),
          nameTh: String(rec.nameTh || rec.name || 'Imported Item').slice(0, 120),
          category: 'material' as const,
          price: Number.isFinite(rawPrice) ? Math.max(0, Math.trunc(rawPrice)) : 10,
          maxStack: 99,
          healHp: 0,
          attackBonus: 0,
          descriptionTh: String(rec.descriptionTh || 'นำเข้าจาก JSON').slice(0, 300),
        };
      });
      updateActiveProject((proj) => ({
        ...proj,
        dataTables: {
          ...proj.dataTables,
          items: [...proj.dataTables.items, ...imported],
        },
      }));
      setJsonImportText('');
      showToast('success', `นำเข้าไอเท็ม ${imported.length} รายการสำเร็จ`);
    } catch (err) {
      setGuidedError(formatFriendlyThaiError(err));
    }
  };

  const gachaPool: GachaPoolEntry[] = [
    { petId: 'pet_slime', nameTh: 'สไลม์น้อย', rarity: 'common', chancePercent: 60 },
    { petId: 'pet_fox', nameTh: 'จิ้งจอกคริสตัล', rarity: 'rare', chancePercent: 30 },
    { petId: 'pet_dragon', nameTh: 'มังกรทองคำ', rarity: 'legendary', chancePercent: 10 },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header */}
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Package size={20} color="#A855F7" />
            Game Modules &amp; Data Tables ({activeProject.name})
          </h2>
          <div style={{ fontSize: 13, color: '#94A3B8', marginTop: 4 }}>
            เปิดใช้งานแล้ว {activeProject.modules.filter((m) => m.enabled).length}/{GAME_MODULE_CATALOG.length} โมดูล • ไอเท็ม {activeProject.dataTables.items.length} • ภารกิจ {activeProject.dataTables.quests.length}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${tab === 'library' ? 'btn-primary' : ''}`}
            data-testid="tab-modules-library"
            onClick={() => setTab('library')}
          >
            <Package size={14} /> คลังโมดูลเกม
          </button>
          <button
            type="button"
            className={`btn btn-sm ${tab === 'tables' ? 'btn-primary' : ''}`}
            data-testid="tab-modules-tables"
            onClick={() => setTab('tables')}
          >
            <Database size={14} /> ตารางข้อมูล (Data Tables)
          </button>
          <button
            type="button"
            className={`btn btn-sm ${tab === 'playground' ? 'btn-primary' : ''}`}
            data-testid="tab-modules-playground"
            onClick={() => setTab('playground')}
          >
            <Play size={14} /> ทดสอบระบบโมดูล
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            data-testid="btn-save-modules"
            onClick={() => void saveActiveProject()}
          >
            <Save size={14} /> บันทึก (Ctrl+S)
          </button>
        </div>
      </div>

      {/* Plain-Thai Error Guidance Banner (Addition #4) */}
      {guidedError && (
        <div
          className="card"
          data-testid="plain-thai-error-guidance"
          style={{ borderColor: '#EF4444', background: 'rgba(239,68,68,0.12)' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <strong style={{ color: '#FCA5A5', display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShieldAlert size={16} /> {guidedError.titleTh}
            </strong>
            <button type="button" className="btn btn-sm" onClick={() => setGuidedError(null)}>ปิด</button>
          </div>
          <div style={{ fontSize: 12, color: '#FECACA', marginTop: 4 }}>สาเหตุ: {guidedError.causeTh}</div>
          <ul style={{ margin: '6px 0 0 18px', fontSize: 13, color: '#F8FAFC' }}>
            {guidedError.fixStepsTh.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Data Table Integrity Warning */}
      {tableIssues.length > 0 && (
        <div className="card" style={{ borderColor: '#F59E0B', background: 'rgba(245,158,11,0.1)' }}>
          <div style={{ color: '#FBBF24', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
            <AlertTriangle size={15} /> ตรวจพบการอ้างอิง Data Table ไม่ครบ ({tableIssues.length} รายการ)
          </div>
          <ul style={{ margin: '6px 0 0 18px', fontSize: 12, color: '#FDE68A' }}>
            {tableIssues.map((iss, idx) => (
              <li key={idx}>{iss.reasonTh}</li>
            ))}
          </ul>
        </div>
      )}

      {/* TAB 1: MODULE LIBRARY & CONFIG */}
      {tab === 'library' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 16 }}>
          <div className="card">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 200 }}>
                <Search size={15} color="#94A3B8" />
                <input
                  type="text"
                  className="input"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ค้นหาโมดูล เช่น ร้านค้า ภารกิจ สัตว์เลี้ยง..."
                  style={{ width: '100%' }}
                />
              </div>
              <select
                className="input"
                value={category}
                onChange={(e) => setCategory(e.target.value as ModuleCategory | 'all')}
              >
                {(Object.keys(CATEGORY_LABELS) as Array<ModuleCategory | 'all'>).map((cat) => (
                  <option key={cat} value={cat}>{CATEGORY_LABELS[cat]}</option>
                ))}
              </select>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 10 }}>
              {filteredCatalog.map((mod) => {
                const attached = enabledMap.get(mod.key);
                const isEnabled = Boolean(attached?.enabled);
                const isSelected = selectedModuleKey === mod.key;
                return (
                  <div
                    key={mod.key}
                    data-testid={`module-card-${mod.key}`}
                    onClick={() => setSelectedModuleKey(mod.key)}
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      cursor: 'pointer',
                      background: isSelected ? 'rgba(168,85,247,0.16)' : '#0F1426',
                      border: `1px solid ${isSelected ? '#A855F7' : isEnabled ? '#22C55E' : '#2A335A'}`,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                        <strong style={{ fontSize: 13 }}>{mod.nameTh}</strong>
                        {isEnabled && <CheckCircle2 size={15} color="#22C55E" />}
                      </div>
                      <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 4 }}>{mod.descriptionTh}</div>
                      {mod.dependencies.length > 0 && (
                        <div style={{ fontSize: 11, color: '#22D3EE', marginTop: 4 }}>
                          ต้องใช้ร่วมกับ: {mod.dependencies.map((d) => getModuleManifest(d)?.nameEn ?? d).join(', ')}
                        </div>
                      )}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                      <span style={{ fontSize: 11, color: '#64748B' }}>v{mod.version} • {mod.supportedDimensions.join('/')}</span>
                      {isEnabled ? (
                        <button
                          type="button"
                          data-testid={`btn-uninstall-${mod.key}`}
                          className="btn btn-sm btn-danger"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleUninstall(mod.key);
                          }}
                        >
                          ปิดใช้งาน
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-testid={`btn-install-${mod.key}`}
                          className="btn btn-sm btn-primary"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleInstall(mod.key);
                          }}
                        >
                          ติดตั้ง
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Config Inspector */}
          <div className="card" data-testid="module-config-panel">
            <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Settings2 size={16} color="#22D3EE" /> ตั้งค่าโมดูล
            </h3>
            <div style={{ fontWeight: 700, fontSize: 15 }}>{selectedManifest.nameTh}</div>
            <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 4 }}>
              {selectedManifest.descriptionTh} • สิทธิ์ใช้งาน: {selectedManifest.license}
            </div>

            {!selectedAttachment?.enabled ? (
              <div style={{ marginTop: 18, padding: 14, borderRadius: 10, background: '#0F1426', border: '1px dashed #2A335A' }}>
                <div style={{ fontSize: 13, color: '#CBD5E1' }}>โมดูลนี้ยังไม่ถูกติดตั้งในโปรเจกต์</div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ marginTop: 10 }}
                  onClick={() => handleInstall(selectedManifest.key)}
                >
                  ติดตั้งพร้อมโมดูลที่ต้องใช้
                </button>
              </div>
            ) : (
              <div style={{ marginTop: 16, display: 'grid', gap: 12 }}>
                {selectedManifest.settingsFields.map((field) => {
                  const val = selectedAttachment.config[field.key] ?? selectedManifest.defaultConfig[field.key];
                  return (
                    <div key={field.key}>
                      <label style={{ display: 'block', fontSize: 13, color: '#CBD5E1', marginBottom: 4 }}>
                        {field.labelTh}
                      </label>
                      {field.type === 'boolean' ? (
                        <input
                          type="checkbox"
                          checked={Boolean(val)}
                          onChange={(e) => handleConfigChange(selectedManifest.key, field.key, e.target.checked)}
                        />
                      ) : field.type === 'number' ? (
                        <input
                          type="number"
                          className="input"
                          min={field.min}
                          max={field.max}
                          step={field.step ?? 1}
                          value={Number(val)}
                          onChange={(e) => handleConfigChange(selectedManifest.key, field.key, Number(e.target.value) || 0)}
                          style={{ width: '100%' }}
                        />
                      ) : (
                        <input
                          type="text"
                          className="input"
                          value={String(val)}
                          onChange={(e) => handleConfigChange(selectedManifest.key, field.key, e.target.value)}
                          style={{ width: '100%' }}
                        />
                      )}
                    </div>
                  );
                })}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => handleResetModuleConfig(selectedManifest.key)}
                >
                  <RotateCcw size={13} /> รีเซ็ตเป็นค่าเริ่มต้น
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: DATA TABLES */}
      {tab === 'tables' && (
        <div data-testid="data-tables-editor" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
          <div className="card">
            <h3 style={{ marginTop: 0 }}>ตารางไอเท็ม &amp; ร้านค้า ({activeProject.dataTables.items.length})</h3>
            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              <input
                type="text"
                data-testid="input-new-item-name"
                className="input"
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                placeholder="ชื่อไอเท็มใหม่ เช่น ดาบคริสตัล"
                style={{ flex: 1 }}
              />
              <input
                type="number"
                className="input"
                value={newItemPrice}
                onChange={(e) => setNewItemPrice(Math.max(0, Math.trunc(Number(e.target.value) || 0)))}
                style={{ width: 85 }}
                title="ราคา (เหรียญ)"
              />
              <button type="button" className="btn btn-primary btn-sm" data-testid="btn-add-item" onClick={handleAddItem}>
                <Plus size={14} /> เพิ่ม
              </button>
            </div>
            <div style={{ display: 'grid', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
              {activeProject.dataTables.items.map((item) => (
                <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', background: '#0F1426', borderRadius: 8, fontSize: 13 }}>
                  <div>
                    <strong>{item.nameTh}</strong> <span style={{ color: '#FBBF24' }}>({item.price} เหรียญ)</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() =>
                      updateActiveProject((proj) => ({
                        ...proj,
                        dataTables: {
                          ...proj.dataTables,
                          items: proj.dataTables.items.filter((i) => i.id !== item.id),
                          shops: proj.dataTables.shops.filter((s) => s.itemId !== item.id),
                          recipes: proj.dataTables.recipes.filter(
                            (r) => r.inputItemId !== item.id && r.outputItemId !== item.id
                          ),
                          quests: proj.dataTables.quests.map((q) =>
                            q.rewardItemId === item.id ? { ...q, rewardItemId: null } : q
                          ),
                        },
                      }))
                    }
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>

            <div style={{ marginTop: 14, borderTop: '1px solid #2A335A', paddingTop: 12 }}>
              <div style={{ fontSize: 12, color: '#94A3B8', marginBottom: 6 }}>นำเข้าไอเท็มแบบ JSON (ตรวจสอบโครงสร้างอัตโนมัติ):</div>
              <textarea
                className="input"
                data-testid="input-import-json"
                rows={2}
                value={jsonImportText}
                onChange={(e) => setJsonImportText(e.target.value)}
                placeholder='[{"nameTh":"โล่เหล็ก","price":45}]'
                style={{ width: '100%' }}
              />
              <button type="button" className="btn btn-sm" style={{ marginTop: 6 }} data-testid="btn-import-json" onClick={handleImportItemsJson}>
                <Upload size={13} /> นำเข้า JSON
              </button>
            </div>
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>ตารางภารกิจ (Quests: {activeProject.dataTables.quests.length})</h3>
            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              <input
                type="text"
                className="input"
                value={newQuestTitle}
                onChange={(e) => setNewQuestTitle(e.target.value)}
                placeholder="ชื่อภารกิจใหม่..."
                style={{ flex: 1 }}
              />
              <button type="button" className="btn btn-primary btn-sm" onClick={handleAddQuest}>
                <Plus size={14} /> เพิ่มภารกิจ
              </button>
            </div>
            <div style={{ display: 'grid', gap: 6, marginBottom: 16 }}>
              {activeProject.dataTables.quests.map((q) => (
                <div key={q.id} style={{ padding: '8px 10px', background: '#0F1426', borderRadius: 8, fontSize: 13 }}>
                  <strong>{q.titleTh}</strong> — เป้าหมาย {q.targetCount} • รางวัล {q.rewardGold} เหรียญ / {q.rewardExp} EXP
                </div>
              ))}
            </div>

            <h3 style={{ marginTop: 0 }}>สัตว์เลี้ยง &amp; สูตรคราฟต์</h3>
            <div style={{ fontSize: 12, color: '#CBD5E1', display: 'grid', gap: 6 }}>
              {activeProject.dataTables.pets.map((p) => (
                <div key={p.id} style={{ padding: 6, background: '#0F1426', borderRadius: 6 }}>
                  สัตว์เลี้ยง: <strong>{p.nameTh}</strong> ({p.rarity}) • โบนัสเหรียญ +{p.bonusCoinsPercent}%
                </div>
              ))}
              {activeProject.dataTables.recipes.map((r) => (
                <div key={r.id} style={{ padding: 6, background: '#0F1426', borderRadius: 6 }}>
                  สูตรคราฟต์: <strong>{r.nameTh}</strong> (ใช้วัตถุดิบ {r.inputQty} → ได้ {r.outputQty})
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: LIVE MODULE PLAYGROUND */}
      {tab === 'playground' && (
        <div className="card" data-testid="module-playground">
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <div style={{ display: 'flex', gap: 14, fontWeight: 700, fontSize: 14 }}>
              <span style={{ color: '#FBBF24', display: 'flex', alignItems: 'center', gap: 5 }}>
                <Coins size={16} /> {activeSession.gold} เหรียญ
              </span>
              <span>HP: {activeSession.hp}/{activeSession.maxHp}</span>
              <span>Lv.{activeSession.level} (EXP {activeSession.exp})</span>
              <span>กระเป๋า: {activeSession.inventory.length} ช่อง</span>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  localStorage.setItem(`pop_pg_save_${activeProject.id}`, serializeRuntimeSaveSlot(activeSession));
                  setSession({ ...activeSession, lastMessageTh: 'เซฟสถานะทดสอบลง Runtime Slot สำเร็จ' });
                }}
              >
                <Save size={13} /> เซฟทดสอบ
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  const raw = localStorage.getItem(`pop_pg_save_${activeProject.id}`);
                  if (!raw) return;
                  const res = parseRuntimeSaveSlot(raw, activeProject.id);
                  if (res.ok && res.session) setSession(res.session);
                }}
              >
                โหลดเซฟทดสอบ
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setSession(createInitialModuleSession(activeProject))}
              >
                <RotateCcw size={13} /> รีเซ็ต
              </button>
            </div>
          </div>

          <div style={{ padding: 10, borderRadius: 8, background: 'rgba(34,211,238,0.1)', color: '#22D3EE', fontSize: 13, marginBottom: 14 }}>
            สถานะล่าสุด: {activeSession.lastMessageTh}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
            <div style={{ padding: 12, background: '#0F1426', borderRadius: 10 }}>
              <h4 style={{ marginTop: 0 }}>1. ทดสอบร้านค้า (Shop)</h4>
              {activeProject.dataTables.shops.map((s) => {
                const def = activeProject.dataTables.items.find((i) => i.id === s.itemId);
                return (
                  <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <span style={{ fontSize: 13 }}>{def?.nameTh ?? s.itemId} ({s.price} เหรียญ)</span>
                    <button
                      type="button"
                      data-testid={`pg-buy-${s.itemId}`}
                      className="btn btn-sm btn-primary"
                      onClick={() => {
                        const res = buyShopItem(activeSession, activeProject, s.itemId);
                        setSession(res.session);
                      }}
                    >
                      <ShoppingBag size={12} /> ซื้อ
                    </button>
                  </div>
                );
              })}
            </div>

            <div style={{ padding: 12, background: '#0F1426', borderRadius: 10 }}>
              <h4 style={{ marginTop: 0 }}>2. ทดสอบภารกิจ (Quest)</h4>
              {activeProject.dataTables.quests.map((q) => {
                const cur = activeSession.questProgress[q.id] ?? 0;
                const claimed = activeSession.claimedQuestIds.includes(q.id);
                return (
                  <div key={q.id} style={{ marginBottom: 8 }}>
                    <div style={{ fontSize: 13 }}>{q.titleTh} ({cur}/{q.targetCount})</div>
                    <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={claimed}
                        onClick={() => setSession(advanceQuestProgress(activeSession, activeProject, q.targetType, 1))}
                      >
                        +1 ความคืบหน้า
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        disabled={claimed || cur < q.targetCount}
                        onClick={() => setSession(claimQuestReward(activeSession, activeProject, q.id).session)}
                      >
                        {claimed ? 'รับแล้ว' : 'รับรางวัล'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ padding: 12, background: '#0F1426', borderRadius: 10 }}>
              <h4 style={{ marginTop: 0 }}>3. ทดสอบสุ่มไข่สัตว์เลี้ยง (Virtual Gacha)</h4>
              <div style={{ fontSize: 12, color: '#94A3B8', marginBottom: 8 }}>
                โอกาส: 60% Common / 30% Rare / 10% Legendary (รวม 100%, ใช้เหรียญในเกมเท่านั้น)
              </div>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => setSession(rollVirtualGacha(activeSession, 50, gachaPool).session)}
              >
                <Egg size={13} /> สุ่มไข่ (50 เหรียญ)
              </button>
              <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 8 }}>
                สัตว์เลี้ยงที่สวมใส่: {activeSession.equippedPetId ?? 'ไม่มี'} (มี {activeSession.ownedPetIds.length} ตัว)
              </div>
              {activeProject.dataTables.recipes.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className="btn btn-sm"
                  style={{ marginTop: 8 }}
                  onClick={() => setSession(craftRecipe(activeSession, activeProject, r.id).session)}
                >
                  <Sparkles size={12} /> คราฟต์ {r.nameTh}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
