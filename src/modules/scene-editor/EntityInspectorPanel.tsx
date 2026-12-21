import { useState } from 'react';
import { Eye, EyeOff, Lock, Plus, Trash2, Unlock } from 'lucide-react';
import { wouldCreateParentCycle, type EntityComponents, type EntityKind, type SceneEntity, type SceneGroup } from '../../shared/schema/projectSchema.js';

interface EntityInspectorPanelProps {
  entity: SceneEntity | null;
  allEntities: SceneEntity[];
  groups: SceneGroup[];
  dimension: '2D' | '2.5D' | '3D';
  isTh: boolean;
  isEasy: boolean;
  onPatch: (patch: Partial<SceneEntity>) => void;
  onDelete: () => void;
  onCycleRejected?: (msg: string) => void;
}

type ComponentKey = keyof EntityComponents;

const COMPONENT_LABELS: Array<{ key: ComponentKey; labelTh: string; labelEn: string }> = [
  { key: 'spriteRenderer', labelTh: 'Sprite Renderer (ภาพ/สไปรต์)', labelEn: 'Sprite Renderer' },
  { key: 'collider', labelTh: 'Collider (ขอบเขตการชน)', labelEn: 'Collider' },
  { key: 'physicsBody', labelTh: 'Physics Body (แรงโน้มถ่วง/การเคลื่อนที่)', labelEn: 'Physics Body' },
  { key: 'playerController', labelTh: 'Player Controller (ควบคุมตัวละคร)', labelEn: 'Player Controller' },
  { key: 'cameraFollow', labelTh: 'Camera Follow (กล้องติดตาม)', labelEn: 'Camera Follow' },
  { key: 'collectible', labelTh: 'Collectible (เก็บไอเท็ม/คะแนน)', labelEn: 'Collectible' },
  { key: 'health', labelTh: 'Health (พลังชีวิต HP)', labelEn: 'Health' },
  { key: 'damage', labelTh: 'Damage (สิ่งกีดขวาง/ดาเมจ)', labelEn: 'Damage' },
  { key: 'score', labelTh: 'Score (ระบบนับคะแนน)', labelEn: 'Score' },
  { key: 'winCondition', labelTh: 'Win Condition (เงื่อนไขชนะ)', labelEn: 'Win Condition' },
  { key: 'textRenderer', labelTh: 'Text Renderer (ข้อความในฉาก)', labelEn: 'Text Renderer' },
  { key: 'meshRenderer', labelTh: 'Mesh Renderer 3D (โมเดล/รูปทรง)', labelEn: 'Mesh Renderer 3D' },
  { key: 'material3d', labelTh: 'Material 3D (สี/โลหะ/ความเงา)', labelEn: 'Material 3D' },
  { key: 'collider3d', labelTh: 'Collider 3D (ขอบเขตชน 3 มิติ)', labelEn: 'Collider 3D' },
  { key: 'rigidbody3d', labelTh: 'Rigidbody 3D (ฟิสิกส์ 3 มิติ)', labelEn: 'Rigidbody 3D' },
  { key: 'characterController3d', labelTh: 'Character Controller 3D', labelEn: 'Character Controller 3D' },
  { key: 'light3d', labelTh: 'Light 3D (แสงสว่าง)', labelEn: 'Light 3D' },
  { key: 'interactable3d', labelTh: 'Interactable 3D (ขุด/คุย/โต้ตอบ)', labelEn: 'Interactable 3D' },
];

function createDefaultComponent(key: ComponentKey): EntityComponents[ComponentKey] {
  switch (key) {
    case 'spriteRenderer':
      return {
        textureUrl: '/builtin-assets/fantasy_rock.png',
        tint: '#FFFFFF',
        opacity: 1,
        flipX: false,
        flipY: false,
        tileRepeat: false,
        isSpriteSheet: false,
        frameRate: 8,
      };
    case 'collider':
      return { shape: 'box', isTrigger: false };
    case 'physicsBody':
      return {
        bodyType: 'static',
        useGravity: false,
        bounce: 0,
        drag: 0,
        collideWorldBounds: true,
        patrolDistance: 0,
        patrolSpeed: 70,
      };
    case 'playerController':
      return { controlScheme: 'topdown_4way', moveSpeed: 220, runMultiplier: 1.4, jumpForce: 480 };
    case 'cameraFollow':
      return { enabled: true, lerp: 0.15 };
    case 'collectible':
      return { points: 10, healAmount: 0, requiredForWin: false };
    case 'health':
      return { current: 3, max: 3, invulnerableMs: 1000 };
    case 'damage':
      return { amount: 1, knockback: 200, respawnOnHit: false };
    case 'score':
      return { initialScore: 0, labelTh: 'คะแนน' };
    case 'winCondition':
      return { rule: 'reach_trigger', targetScore: 50, winMessageTh: 'ยินดีด้วย! คุณผ่านด่านสำเร็จ' };
    case 'textRenderer':
      return { text: 'ข้อความใหม่', fontSize: 18, color: '#F8FAFC' };
    case 'meshRenderer':
      return { primitive: 'box', castShadow: true, receiveShadow: true };
    case 'material3d':
      return { color: '#A855F7', metalness: 0.2, roughness: 0.65, emissive: '#000000', emissiveIntensity: 0, opacity: 1 };
    case 'collider3d':
      return { shape: 'box', isTrigger: false, size: { x: 1, y: 1, z: 1 }, radius: 0.5, height: 1.6 };
    case 'rigidbody3d':
      return { bodyType: 'static', mass: 1, useGravity: true, friction: 0.5, restitution: 0.1, lockRotations: true };
    case 'characterController3d':
      return { moveSpeed: 6.5, runMultiplier: 1.5, jumpForce: 7.5, cameraMode: 'third_person', interactRange: 3.5 };
    case 'light3d':
      return { lightType: 'point', color: '#FEF3C7', intensity: 3, distance: 20, castShadow: false };
    case 'interactable3d':
      return { actionType: 'mine', hitsRequired: 2, rewardScore: 25, labelTh: 'กด E เพื่อขุด', respawnSec: 0 };
    case 'animationPlayer3d':
      return { clipName: 'Idle', autoplay: true, loop: true, speed: 1 };
  }
}

export function EntityInspectorPanel({
  entity,
  allEntities,
  groups,
  dimension,
  isTh,
  isEasy,
  onPatch,
  onDelete,
  onCycleRejected,
}: EntityInspectorPanelProps) {
  const [componentToAdd, setComponentToAdd] = useState<ComponentKey>('collectible');

  if (!entity) {
    return (
      <div style={{ color: 'var(--text-secondary)', fontSize: '13px', padding: '12px' }}>
        {isTh ? 'คลิกเลือกวัตถุบนฉาก หรือจาก Hierarchy เพื่อปรับแต่งค่าและ Component' : 'Select an object to inspect.'}
      </div>
    );
  }

  const updateComponent = <K extends ComponentKey>(key: K, patch: Partial<NonNullable<EntityComponents[K]>>) => {
    const current = (entity.components[key] ?? createDefaultComponent(key)) as NonNullable<EntityComponents[K]>;
    onPatch({
      components: {
        ...entity.components,
        [key]: { ...current, ...patch },
      },
    });
  };

  const removeComponent = (key: ComponentKey) => {
    const next = { ...entity.components };
    delete next[key];
    onPatch({ components: next });
  };

  const addComponent = () => {
    if (entity.components[componentToAdd]) return;
    onPatch({
      components: {
        ...entity.components,
        [componentToAdd]: createDefaultComponent(componentToAdd),
      },
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      {/* Name & Quick Toggles */}
      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
        <input
          className="input"
          data-testid="input-entity-name"
          value={entity.name}
          onChange={(e) => onPatch({ name: e.target.value })}
        />
        <button
          type="button"
          className="btn btn-sm"
          data-testid="btn-toggle-entity-visible"
          onClick={() => onPatch({ visible: !entity.visible })}
          title={isTh ? 'ซ่อน/แสดงวัตถุ' : 'Toggle Visibility'}
        >
          {entity.visible ? <Eye size={14} /> : <EyeOff size={14} />}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          data-testid="btn-toggle-entity-lock"
          onClick={() => onPatch({ locked: !entity.locked })}
          title={isTh ? 'ล็อก/ปลดล็อกวัตถุ' : 'Lock/Unlock'}
        >
          {entity.locked ? <Lock size={14} color="#F59E0B" /> : <Unlock size={14} />}
        </button>
        <button type="button" className="btn btn-danger btn-sm" data-testid="btn-delete-entity" onClick={onDelete}>
          <Trash2 size={14} />
        </button>
      </div>

      {!isEasy && (
        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
          ID: {entity.id}
        </div>
      )}

      {/* Kind, Group, Z-Index */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
        <div>
          <label style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>{isTh ? 'ประเภท (Kind)' : 'Kind'}</label>
          <select
            className="select"
            value={entity.kind}
            onChange={(e) => onPatch({ kind: e.target.value as EntityKind })}
          >
            {(['sprite', 'player', 'npc', 'enemy', 'tile', 'platform', 'item', 'coin', 'background', 'spawn_point', 'trigger_zone', 'text', 'mesh_3d', 'light_3d', 'terrain', 'prop'] as const).map(
              (k) => (
                <option key={k} value={k}>{k}</option>
              )
            )}
          </select>
        </div>
        <div>
          <label style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>{isTh ? 'ลำดับชั้น (Z-Index)' : 'Z-Order'}</label>
          <input
            type="number"
            className="input"
            data-testid="input-entity-zindex"
            value={entity.zIndex}
            onChange={(e) => onPatch({ zIndex: Number(e.target.value) || 0 })}
          />
        </div>
      </div>

      {groups.length > 0 && (
        <div>
          <label style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>{isTh ? 'กลุ่ม (Group)' : 'Group'}</label>
          <select
            className="select"
            data-testid="select-entity-group"
            value={entity.groupId ?? ''}
            onChange={(e) => onPatch({ groupId: e.target.value || null })}
          >
            <option value="">{isTh ? '(ไม่มีกลุ่ม)' : '(No Group)'}</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
        </div>
      )}

      {dimension === '3D' && (
        <div>
          <label style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>{isTh ? 'วัตถุแม่ (Parent Entity)' : 'Parent Entity'}</label>
          <select
            className="select"
            data-testid="select-entity-parent"
            value={entity.parentId ?? ''}
            onChange={(e) => {
              const cand = e.target.value || null;
              if (wouldCreateParentCycle(allEntities, entity.id, cand)) {
                onCycleRejected?.('ไม่สามารถเชื่อม Parent-Child แบบวนลูปได้');
                return;
              }
              onPatch({ parentId: cand });
            }}
          >
            <option value="">{isTh ? '(อิสระ — Root)' : '(Root)'}</option>
            {allEntities
              .filter((e) => e.id !== entity.id)
              .map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
          </select>
        </div>
      )}

      {/* Transform Component */}
      <div className="card-elevated" style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <div style={{ fontSize: '12px', fontWeight: 700 }}>Transform</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
          <div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Pos X</span>
            <input
              type="number"
              className="input"
              data-testid="input-pos-x"
              value={entity.position.x}
              onChange={(e) => onPatch({ position: { ...entity.position, x: Number(e.target.value) || 0 } })}
            />
          </div>
          <div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Pos Y</span>
            <input
              type="number"
              className="input"
              data-testid="input-pos-y"
              value={entity.position.y}
              onChange={(e) => onPatch({ position: { ...entity.position, y: Number(e.target.value) || 0 } })}
            />
          </div>
          <div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Pos Z</span>
            <input
              type="number"
              className="input"
              data-testid="input-pos-z"
              value={entity.position.z}
              onChange={(e) => onPatch({ position: { ...entity.position, z: Number(e.target.value) || 0 } })}
            />
          </div>
          <div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Rotate Y (°)</span>
            <input
              type="number"
              className="input"
              data-testid="input-rot-y"
              value={entity.rotation.y}
              onChange={(e) => onPatch({ rotation: { ...entity.rotation, y: Number(e.target.value) || 0 } })}
            />
          </div>
          <div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Width</span>
            <input
              type="number"
              className="input"
              data-testid="input-entity-width"
              value={entity.width}
              onChange={(e) => onPatch({ width: Math.max(8, Number(e.target.value) || 48) })}
            />
          </div>
          <div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Height</span>
            <input
              type="number"
              className="input"
              data-testid="input-entity-height"
              value={entity.height}
              onChange={(e) => onPatch({ height: Math.max(8, Number(e.target.value) || 48) })}
            />
          </div>
          <div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Rotate (°)</span>
            <input
              type="number"
              className="input"
              data-testid="input-rot-z"
              value={entity.rotation.z}
              onChange={(e) => onPatch({ rotation: { ...entity.rotation, z: Number(e.target.value) || 0 } })}
            />
          </div>
          <div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Scale X/Y</span>
            <input
              type="number"
              step="0.1"
              className="input"
              data-testid="input-scale-x"
              value={entity.scale.x}
              onChange={(e) => {
                const v = Math.max(0.1, Number(e.target.value) || 1);
                onPatch({ scale: { x: v, y: v, z: dimension === '3D' ? v : 1 } });
              }}
            />
          </div>
        </div>
      </div>

      {/* Add Component Selector */}
      <div style={{ display: 'flex', gap: '6px' }}>
        <select
          className="select"
          data-testid="select-add-component"
          value={componentToAdd}
          onChange={(e) => setComponentToAdd(e.target.value as ComponentKey)}
        >
          {COMPONENT_LABELS.map((c) => (
            <option key={c.key} value={c.key}>
              {isTh ? c.labelTh : c.labelEn}
            </option>
          ))}
        </select>
        <button type="button" className="btn btn-primary btn-sm" data-testid="btn-add-component" onClick={addComponent}>
          <Plus size={14} />
          {isTh ? 'เพิ่ม' : 'Add'}
        </button>
      </div>

      {/* Active Component Editors */}
      {entity.components.spriteRenderer && (
        <div className="card-elevated" style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700 }}>
            <span>Sprite Renderer</span>
            <button type="button" className="btn btn-sm" onClick={() => removeComponent('spriteRenderer')}>×</button>
          </div>
          <input
            className="input"
            value={entity.components.spriteRenderer.textureUrl}
            onChange={(e) => updateComponent('spriteRenderer', { textureUrl: e.target.value })}
          />
          <label style={{ fontSize: '12px', display: 'flex', gap: '6px', alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={entity.components.spriteRenderer.tileRepeat}
              onChange={(e) => updateComponent('spriteRenderer', { tileRepeat: e.target.checked })}
            />
            Tile Repeat (ปูพื้นซ้ำ)
          </label>
        </div>
      )}

      {entity.components.collider && (
        <div className="card-elevated" style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700 }}>
            <span>Collider</span>
            <button type="button" className="btn btn-sm" onClick={() => removeComponent('collider')}>×</button>
          </div>
          <label style={{ fontSize: '12px', display: 'flex', gap: '6px', alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={entity.components.collider.isTrigger}
              onChange={(e) => updateComponent('collider', { isTrigger: e.target.checked })}
            />
            Is Trigger (เดินผ่านเพื่อเก็บ/ชนะ)
          </label>
        </div>
      )}

      {entity.components.physicsBody && (
        <div className="card-elevated" style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700 }}>
            <span>Physics Body</span>
            <button type="button" className="btn btn-sm" onClick={() => removeComponent('physicsBody')}>×</button>
          </div>
          <label style={{ fontSize: '12px', display: 'flex', gap: '6px', alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={entity.components.physicsBody.useGravity}
              onChange={(e) => updateComponent('physicsBody', { useGravity: e.target.checked })}
            />
            Use Gravity (ใช้แรงโน้มถ่วง)
          </label>
        </div>
      )}

      {entity.components.playerController && (
        <div className="card-elevated" style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700 }}>
            <span>Player Controller</span>
            <button type="button" className="btn btn-sm" onClick={() => removeComponent('playerController')}>×</button>
          </div>
          <select
            className="select"
            value={entity.components.playerController.controlScheme}
            onChange={(e) =>
              updateComponent('playerController', {
                controlScheme: e.target.value as 'topdown_4way' | 'platformer_side',
              })
            }
          >
            <option value="topdown_4way">Top-Down 4 ทิศทาง</option>
            <option value="platformer_side">Side Platformer (เดิน/กระโดด)</option>
          </select>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
            <div>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Speed</span>
              <input
                type="number"
                className="input"
                data-testid="input-player-speed"
                value={entity.components.playerController.moveSpeed}
                onChange={(e) => updateComponent('playerController', { moveSpeed: Math.max(20, Number(e.target.value) || 220) })}
              />
            </div>
            <div>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Jump Force</span>
              <input
                type="number"
                className="input"
                value={entity.components.playerController.jumpForce}
                onChange={(e) => updateComponent('playerController', { jumpForce: Math.max(0, Number(e.target.value) || 480) })}
              />
            </div>
          </div>
        </div>
      )}

      {entity.components.collectible && (
        <div className="card-elevated" style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700 }}>
            <span>Collectible</span>
            <button type="button" className="btn btn-sm" onClick={() => removeComponent('collectible')}>×</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
            <div>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Points</span>
              <input
                type="number"
                className="input"
                data-testid="input-collectible-points"
                value={entity.components.collectible.points}
                onChange={(e) => updateComponent('collectible', { points: Number(e.target.value) || 0 })}
              />
            </div>
            <div>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Heal HP</span>
              <input
                type="number"
                className="input"
                value={entity.components.collectible.healAmount}
                onChange={(e) => updateComponent('collectible', { healAmount: Math.max(0, Number(e.target.value) || 0) })}
              />
            </div>
          </div>
        </div>
      )}

      {entity.components.health && (
        <div className="card-elevated" style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700 }}>
            <span>Health (HP)</span>
            <button type="button" className="btn btn-sm" onClick={() => removeComponent('health')}>×</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
            <input
              type="number"
              className="input"
              value={entity.components.health.current}
              onChange={(e) => updateComponent('health', { current: Math.max(1, Number(e.target.value) || 1) })}
            />
            <input
              type="number"
              className="input"
              value={entity.components.health.max}
              onChange={(e) => updateComponent('health', { max: Math.max(1, Number(e.target.value) || 3) })}
            />
          </div>
        </div>
      )}

      {entity.components.damage && (
        <div className="card-elevated" style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700 }}>
            <span>Damage</span>
            <button type="button" className="btn btn-sm" onClick={() => removeComponent('damage')}>×</button>
          </div>
          <input
            type="number"
            className="input"
            value={entity.components.damage.amount}
            onChange={(e) => updateComponent('damage', { amount: Math.max(1, Number(e.target.value) || 1) })}
          />
        </div>
      )}

      {entity.components.winCondition && (
        <div className="card-elevated" style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700 }}>
            <span>Win Condition</span>
            <button type="button" className="btn btn-sm" onClick={() => removeComponent('winCondition')}>×</button>
          </div>
          <select
            className="select"
            value={entity.components.winCondition.rule}
            onChange={(e) =>
              updateComponent('winCondition', {
                rule: e.target.value as 'collect_all' | 'reach_trigger' | 'score_target',
              })
            }
          >
            <option value="reach_trigger">ถึงจุดเส้นชัย (Reach Trigger)</option>
            <option value="collect_all">เก็บไอเท็มหลักครบ (Collect All)</option>
            <option value="score_target">คะแนนถึงเป้าหมาย (Score Target)</option>
          </select>
          <input
            className="input"
            value={entity.components.winCondition.winMessageTh}
            onChange={(e) => updateComponent('winCondition', { winMessageTh: e.target.value })}
          />
        </div>
      )}

      {entity.components.textRenderer && (
        <div className="card-elevated" style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700 }}>
            <span>Text Renderer</span>
            <button type="button" className="btn btn-sm" onClick={() => removeComponent('textRenderer')}>×</button>
          </div>
          <input
            className="input"
            value={entity.components.textRenderer.text}
            onChange={(e) => updateComponent('textRenderer', { text: e.target.value })}
          />
        </div>
      )}

      {entity.components.material3d && (
        <div className="card-elevated" style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700 }}>
            <span>Material 3D</span>
            <button type="button" className="btn btn-sm" onClick={() => removeComponent('material3d')}>×</button>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <input
              type="color"
              data-testid="input-material3d-color"
              value={entity.components.material3d.color}
              onChange={(e) => updateComponent('material3d', { color: e.target.value })}
            />
            <span style={{ fontSize: '11px' }}>Rough: {entity.components.material3d.roughness}</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={entity.components.material3d.roughness}
              onChange={(e) => updateComponent('material3d', { roughness: Number(e.target.value) })}
            />
          </div>
        </div>
      )}

      {entity.components.interactable3d && (
        <div className="card-elevated" style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700 }}>
            <span>Interactable 3D</span>
            <button type="button" className="btn btn-sm" onClick={() => removeComponent('interactable3d')}>×</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
            <div>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Hits</span>
              <input
                type="number"
                className="input"
                value={entity.components.interactable3d.hitsRequired}
                onChange={(e) => updateComponent('interactable3d', { hitsRequired: Math.max(1, Number(e.target.value) || 1) })}
              />
            </div>
            <div>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Score</span>
              <input
                type="number"
                className="input"
                data-testid="input-interactable-score"
                value={entity.components.interactable3d.rewardScore}
                onChange={(e) => updateComponent('interactable3d', { rewardScore: Math.max(0, Number(e.target.value) || 0) })}
              />
            </div>
          </div>
        </div>
      )}

      {entity.components.light3d && (
        <div className="card-elevated" style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700 }}>
            <span>Light 3D</span>
            <button type="button" className="btn btn-sm" onClick={() => removeComponent('light3d')}>×</button>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <input
              type="color"
              value={entity.components.light3d.color}
              onChange={(e) => updateComponent('light3d', { color: e.target.value })}
            />
            <input
              type="number"
              step="0.2"
              className="input"
              value={entity.components.light3d.intensity}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                updateComponent('light3d', { intensity: Number.isFinite(parsed) ? Math.max(0, parsed) : 1 });
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
