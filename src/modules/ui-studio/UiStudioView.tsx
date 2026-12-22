import React, { useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  ImagePlus,
  Layout,
  Monitor,
  Plus,
  Save,
  Smartphone,
  Tablet,
  Trash2,
} from 'lucide-react';
import { useStudio } from '../../core/state/StudioContext.js';
import { makeStableId, UiScreen, UiWidget } from '../../shared/schema/projectSchema.js';

type DeviceViewport = 'desktop' | 'tablet' | 'mobile_portrait' | 'mobile_landscape';

const VIEWPORT_DIMS: Record<DeviceViewport, { w: number; h: number; labelTh: string }> = {
  desktop: { w: 680, h: 382, labelTh: 'Desktop (16:9)' },
  tablet: { w: 540, h: 405, labelTh: 'Tablet (4:3)' },
  mobile_portrait: { w: 260, h: 460, labelTh: 'Mobile แนวตั้ง (9:16)' },
  mobile_landscape: { w: 520, h: 292, labelTh: 'Mobile แนวนอน (16:9)' },
};

export function UiStudioView() {
  const { activeProject, updateActiveProject, saveActiveProject, setScreen, showToast } = useStudio();
  const [viewport, setViewport] = useState<DeviceViewport>('desktop');
  const [selectedScreenId, setSelectedScreenId] = useState<string>('');
  const [selectedWidgetId, setSelectedWidgetId] = useState<string>('');

  const screens = activeProject?.uiLayout.screens ?? [];
  const activeScreen: UiScreen | null = useMemo(() => {
    if (screens.length === 0) return null;
    return screens.find((s) => s.id === selectedScreenId) ?? screens[0];
  }, [screens, selectedScreenId]);

  const activeWidget: UiWidget | null = useMemo(() => {
    if (!activeScreen || activeScreen.widgets.length === 0) return null;
    return activeScreen.widgets.find((w) => w.id === selectedWidgetId) ?? activeScreen.widgets[0];
  }, [activeScreen, selectedWidgetId]);

  if (!activeProject) {
    return (
      <div className="card" style={{ maxWidth: 640, margin: '40px auto', textAlign: 'center' }}>
        <h2>UI Studio (ออกแบบหน้าจอและ HUD)</h2>
        <p style={{ color: '#94A3B8' }}>กรุณาเปิดหรือสร้างโปรเจกต์ก่อนออกแบบ UI และ HUD</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 14 }}>
          <button className="btn btn-primary" onClick={() => setScreen('new-game')}>สร้างเกมใหม่</button>
          <button className="btn" onClick={() => setScreen('projects')}>คลังโปรเจกต์</button>
        </div>
      </div>
    );
  }

  const updateScreenWidgets = (updater: (widgets: UiWidget[]) => UiWidget[]) => {
    if (!activeScreen) return;
    updateActiveProject((proj) => ({
      ...proj,
      uiLayout: {
        screens: proj.uiLayout.screens.map((s) =>
          s.id === activeScreen.id ? { ...s, widgets: updater(s.widgets) } : s
        ),
      },
    }));
  };

  const handleInstallUiTemplate = (kind: UiScreen['kind']) => {
    const labelMap: Record<UiScreen['kind'], string> = {
      hud: 'HUD มาตรฐาน',
      main_menu: 'เมนูหลัก (Main Menu)',
      pause: 'หน้าจอหยุดเกม (Pause)',
      result: 'หน้าจอสรุปผล (Win/Lose)',
    };
    const widId = makeStableId('uiw');
    const newScreen: UiScreen = {
      id: makeStableId('uis'),
      nameTh: labelMap[kind],
      kind,
      widgets:
        kind === 'hud'
          ? [
              { id: widId, type: 'progress_bar', labelTh: 'พลังชีวิต', xPercent: 4, yPercent: 4, widthPx: 170, heightPx: 30, color: '#22C55E', bgColor: '#121629', bindingKey: 'hp', onClickEventTag: '', visible: true },
              { id: makeStableId('uiw'), type: 'text', labelTh: 'เหรียญทอง', xPercent: 4, yPercent: 14, widthPx: 140, heightPx: 28, color: '#FBBF24', bgColor: '#121629', bindingKey: 'gold', onClickEventTag: '', visible: true },
            ]
          : [
              { id: widId, type: 'panel', labelTh: labelMap[kind], xPercent: 25, yPercent: 20, widthPx: 260, heightPx: 160, color: '#F8FAFC', bgColor: '#121629', bindingKey: '', onClickEventTag: '', visible: true },
              { id: makeStableId('uiw'), type: 'button', labelTh: kind === 'main_menu' ? 'เริ่มเกม' : 'เล่นต่อ', xPercent: 35, yPercent: 48, widthPx: 140, heightPx: 38, color: '#FFFFFF', bgColor: '#A855F7', bindingKey: '', onClickEventTag: 'ui_action', visible: true },
            ],
    };
    updateActiveProject((proj) => ({
      ...proj,
      uiLayout: { screens: [...proj.uiLayout.screens, newScreen] },
    }));
    setSelectedScreenId(newScreen.id);
    setSelectedWidgetId(widId);
    showToast('success', `สร้างหน้าจอ "${labelMap[kind]}" เรียบร้อย`);
  };

  const handleImageToUiFile = async (file: File) => {
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error ?? new Error('อ่านไฟล์ไม่สำเร็จ'));
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/v1/one-click/image-to-ui', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Studio-Client': 'pop-ai-game-studio' },
        body: JSON.stringify({ imageBase64: dataUrl, screenNameTh: `UI จาก ${file.name}` }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'สร้าง UI จากรูปไม่สำเร็จ');
      const created = data.screen as UiScreen;
      updateActiveProject((proj) => ({
        ...proj,
        uiLayout: { screens: [...proj.uiLayout.screens, created] },
      }));
      setSelectedScreenId(created.id);
      setSelectedWidgetId(created.widgets[0]?.id ?? '');
      showToast('success', `สร้าง UI Widgets จริง ${created.widgets.length} ชิ้นจากรูปภาพแล้ว`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleAddWidget = (type: UiWidget['type']) => {
    if (!activeScreen) {
      handleInstallUiTemplate('hud');
      return;
    }
    const newWid: UiWidget = {
      id: makeStableId('uiw'),
      type,
      labelTh: type === 'button' ? 'ปุ่มใหม่' : type === 'progress_bar' ? 'แถบพลัง' : type === 'panel' ? 'กล่องพื้นหลัง' : 'ข้อความใหม่',
      xPercent: 10 + (activeScreen.widgets.length * 6) % 50,
      yPercent: 12 + (activeScreen.widgets.length * 8) % 60,
      widthPx: type === 'panel' ? 220 : 150,
      heightPx: type === 'panel' ? 120 : 36,
      color: '#F8FAFC',
      bgColor: type === 'button' ? '#A855F7' : '#121629',
      bindingKey: type === 'progress_bar' ? 'hp' : '',
      onClickEventTag: type === 'button' ? 'heal_btn' : '',
      visible: true,
    };
    updateScreenWidgets((w) => [...w, newWid]);
    setSelectedWidgetId(newWid.id);
  };

  const dim = VIEWPORT_DIMS[viewport];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Top Bar */}
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Layout size={20} color="#22D3EE" />
            UI Studio — ออกแบบ HUD &amp; เมนู ({activeProject.name})
          </h2>
          <div style={{ fontSize: 13, color: '#94A3B8', marginTop: 4 }}>
            หน้าจอ {screens.length} ชุด • รองรับ Responsive Desktop / Tablet / Mobile Safe Area
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" data-testid="ui-vp-desktop" className={`btn btn-sm ${viewport === 'desktop' ? 'btn-primary' : ''}`} onClick={() => setViewport('desktop')}>
            <Monitor size={13} /> Desktop
          </button>
          <button type="button" data-testid="ui-vp-tablet" className={`btn btn-sm ${viewport === 'tablet' ? 'btn-primary' : ''}`} onClick={() => setViewport('tablet')}>
            <Tablet size={13} /> Tablet
          </button>
          <button type="button" data-testid="ui-vp-mobile" className={`btn btn-sm ${viewport === 'mobile_portrait' ? 'btn-primary' : ''}`} onClick={() => setViewport('mobile_portrait')}>
            <Smartphone size={13} /> Mobile แนวตั้ง
          </button>
          <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
            <ImagePlus size={13} /> สร้าง UI จากรูปภาพ
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleImageToUiFile(f);
                e.target.value = '';
              }}
            />
          </label>
          <button type="button" className="btn btn-sm btn-primary" data-testid="btn-save-ui" onClick={() => void saveActiveProject()}>
            <Save size={13} /> บันทึก (Ctrl+S)
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '240px 1fr 290px', gap: 16 }}>
        {/* Left: Screens & Templates */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h3 style={{ margin: 0, fontSize: 14 }}>หน้าจอ UI (Screens)</h3>
          {screens.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`btn btn-sm ${activeScreen?.id === s.id ? 'btn-primary' : ''}`}
              style={{ justifyContent: 'space-between' }}
              onClick={() => setSelectedScreenId(s.id)}
            >
              <span>{s.nameTh}</span>
              <span style={{ fontSize: 11 }}>{s.widgets.length}</span>
            </button>
          ))}
          <div style={{ borderTop: '1px solid #2A335A', paddingTop: 10 }}>
            <div style={{ fontSize: 12, color: '#94A3B8', marginBottom: 6 }}>เพิ่มจากเทมเพลต:</div>
            <div style={{ display: 'grid', gap: 6 }}>
              <button type="button" className="btn btn-sm" onClick={() => handleInstallUiTemplate('hud')}>+ HUD มาตรฐาน</button>
              <button type="button" className="btn btn-sm" onClick={() => handleInstallUiTemplate('main_menu')}>+ เมนูหลัก</button>
              <button type="button" className="btn btn-sm" onClick={() => handleInstallUiTemplate('pause')}>+ หน้าจอหยุดเกม</button>
            </div>
          </div>
        </div>

        {/* Center: Responsive Safe-Area Preview */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" data-testid="btn-add-widget-text" className="btn btn-sm" onClick={() => handleAddWidget('text')}><Plus size={12} /> ข้อความ</button>
            <button type="button" data-testid="btn-add-widget-button" className="btn btn-sm" onClick={() => handleAddWidget('button')}><Plus size={12} /> ปุ่มกด</button>
            <button type="button" className="btn btn-sm" onClick={() => handleAddWidget('progress_bar')}><Plus size={12} /> แถบพลัง</button>
            <button type="button" className="btn btn-sm" onClick={() => handleAddWidget('panel')}><Plus size={12} /> กล่อง Panel</button>
          </div>

          <div
            data-testid="ui-preview-canvas"
            style={{
              width: dim.w,
              height: dim.h,
              maxWidth: '100%',
              position: 'relative',
              background: 'linear-gradient(135deg, #0B0D17 0%, #1A1F37 100%)',
              border: '2px solid #2A335A',
              borderRadius: 14,
              overflow: 'hidden',
            }}
          >
            {/* Safe Area Guide */}
            <div
              style={{
                position: 'absolute',
                inset: 10,
                border: '1px dashed rgba(34, 211, 238, 0.35)',
                pointerEvents: 'none',
                borderRadius: 8,
              }}
            />
            {activeScreen?.widgets.map((w) => (
              <div
                key={w.id}
                onClick={() => setSelectedWidgetId(w.id)}
                style={{
                  position: 'absolute',
                  left: `${w.xPercent}%`,
                  top: `${w.yPercent}%`,
                  width: Math.min(w.widthPx, dim.w - 20),
                  height: w.heightPx,
                  background: w.bgColor,
                  color: w.color,
                  border: activeWidget?.id === w.id ? '2px solid #22D3EE' : '1px solid #334155',
                  borderRadius: 8,
                  padding: '4px 10px',
                  display: w.visible ? 'flex' : 'none',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  userSelect: 'none',
                }}
              >
                {w.labelTh} {w.bindingKey ? `[${w.bindingKey}]` : ''}
              </div>
            ))}
          </div>
          <div style={{ fontSize: 12, color: '#94A3B8' }}>
            {dim.labelTh} • เส้นประสีฟ้าคือ Safe Area สำหรับมือถือ/แท็บเล็ต
          </div>
        </div>

        {/* Right: Widget Inspector */}
        <div className="card" data-testid="ui-widget-inspector">
          <h3 style={{ marginTop: 0, fontSize: 14 }}>ปรับแต่ง Widget</h3>
          {!activeWidget ? (
            <div style={{ fontSize: 13, color: '#94A3B8' }}>คลิกเลือก Widget บนหน้าจอเพื่อปรับค่า</div>
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              <div>
                <label style={{ fontSize: 12, color: '#94A3B8' }}>ข้อความ:</label>
                <input
                  type="text"
                  className="input"
                  value={activeWidget.labelTh}
                  onChange={(e) =>
                    updateScreenWidgets((ws) =>
                      ws.map((w) => (w.id === activeWidget.id ? { ...w, labelTh: e.target.value } : w))
                    )
                  }
                  style={{ width: '100%' }}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label style={{ fontSize: 12, color: '#94A3B8' }}>X (%):</label>
                  <input
                    type="number"
                    className="input"
                    min={0}
                    max={90}
                    value={activeWidget.xPercent}
                    onChange={(e) =>
                      updateScreenWidgets((ws) =>
                        ws.map((w) => (w.id === activeWidget.id ? { ...w, xPercent: Math.max(0, Math.min(90, Number(e.target.value) || 0)) } : w))
                      )
                    }
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, color: '#94A3B8' }}>Y (%):</label>
                  <input
                    type="number"
                    className="input"
                    min={0}
                    max={90}
                    value={activeWidget.yPercent}
                    onChange={(e) =>
                      updateScreenWidgets((ws) =>
                        ws.map((w) => (w.id === activeWidget.id ? { ...w, yPercent: Math.max(0, Math.min(90, Number(e.target.value) || 0)) } : w))
                      )
                    }
                    style={{ width: '100%' }}
                  />
                </div>
              </div>
              <div>
                <label style={{ fontSize: 12, color: '#94A3B8' }}>ผูกข้อมูลเกม (Data Binding):</label>
                <select
                  className="input"
                  value={activeWidget.bindingKey}
                  onChange={(e) =>
                    updateScreenWidgets((ws) =>
                      ws.map((w) => (w.id === activeWidget.id ? { ...w, bindingKey: e.target.value as UiWidget['bindingKey'] } : w))
                    )
                  }
                  style={{ width: '100%' }}
                >
                  <option value="">ไม่ผูกค่า</option>
                  <option value="hp">พลังชีวิต (HP)</option>
                  <option value="score">คะแนน (Score)</option>
                  <option value="gold">เหรียญ (Gold)</option>
                  <option value="level">เลเวล (Level)</option>
                </select>
              </div>
              {activeWidget.type === 'button' && (
                <div>
                  <label style={{ fontSize: 12, color: '#94A3B8' }}>ยิง Event Tag เมื่อคลิก:</label>
                  <input
                    type="text"
                    className="input"
                    value={activeWidget.onClickEventTag}
                    onChange={(e) =>
                      updateScreenWidgets((ws) =>
                        ws.map((w) => (w.id === activeWidget.id ? { ...w, onClickEventTag: e.target.value } : w))
                      )
                    }
                    placeholder="เช่น heal_btn"
                    style={{ width: '100%' }}
                  />
                </div>
              )}
              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    updateScreenWidgets((ws) =>
                      ws.map((w) => (w.id === activeWidget.id ? { ...w, visible: !w.visible } : w))
                    )
                  }
                >
                  {activeWidget.visible ? <Eye size={13} /> : <EyeOff size={13} />} {activeWidget.visible ? 'ซ่อน' : 'แสดง'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => updateScreenWidgets((ws) => ws.filter((w) => w.id !== activeWidget.id))}
                >
                  <Trash2 size={13} /> ลบ
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
