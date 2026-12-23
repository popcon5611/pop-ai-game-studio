import type { VfxLayer, VfxProject } from '../schema/vfxProjectSchema.js';

let nextLayerCounter = 1;

export function createDefaultLayer(nameIndex: number): VfxLayer {
  const id = `layer_custom_${Date.now()}_${nextLayerCounter++}`;
  return {
    id,
    name: `Layer ${nameIndex}`,
    nameTh: `เลเยอร์ ${nameIndex}`,
    enabled: true,
    textureId: 'arcane_diamond',
    blendMode: 'screen',
    shaderId: 'standard_particle',
    emitterShape: 'cone',
    space: 'local',
    offsetX: 0,
    offsetY: 0,
    radius: 14,
    arcSweepDeg: 120,
    boxWidth: 30,
    boxHeight: 16,
    emissionRate: 28,
    burstCount: 0,
    burstTime: 0,
    lifetimeMin: 0.5,
    lifetimeMax: 1.0,
    speedMin: 40,
    speedMax: 110,
    tangentialSpeed: 0,
    radialAttract: 0,
    directionDeg: -90,
    spreadDeg: 55,
    gravityX: 0,
    gravityY: 40,
    windX: 0,
    windY: 0,
    acceleration: 0,
    drag: 0.5,
    turbulenceStrength: 24,
    turbulenceScale: 1.4,
    curlNoiseStrength: 20,
    startSize: 24,
    endSize: 4,
    sizeCurve: 'linear',
    alphaCurve: 'fade_out',
    velocityCurve: 'constant',
    startRotationDeg: 0,
    rotationJitterDeg: 180,
    angularVelocityMin: -120,
    angularVelocityMax: 120,
    alignToVelocity: false,
    startColor: '#7dd3fc',
    midColor: '#6366f1',
    endColor: '#1e1b4b',
    startAlpha: 0.9,
    peakAlpha: 1,
    endAlpha: 0,
    glow: 0.75,
    trailLength: 0,
    trailWidthScale: 0.5,
    delay: 0,
    duration: 2.0,
    loop: true,
    sizeAspectY: 1,
    zOrder: nameIndex,
  };
}

export function addLayer(project: VfxProject): { project: VfxProject; selectedId: string } {
  const layer = createDefaultLayer(project.layers.length + 1);
  return {
    project: { ...project, layers: [...project.layers, layer] },
    selectedId: layer.id,
  };
}

export function duplicateLayer(
  project: VfxProject,
  layerId: string
): { project: VfxProject; selectedId: string } {
  const idx = project.layers.findIndex((l) => l.id === layerId);
  if (idx < 0) return { project, selectedId: layerId };
  const orig = project.layers[idx];
  const copy: VfxLayer = {
    ...orig,
    id: `${orig.id}_copy_${nextLayerCounter++}`,
    name: `${orig.name} Copy`,
    nameTh: `${orig.nameTh} (สำเนา)`,
    zOrder: orig.zOrder + 1,
  };
  const next = [...project.layers];
  next.splice(idx + 1, 0, copy);
  return { project: { ...project, layers: next }, selectedId: copy.id };
}

export function removeLayer(
  project: VfxProject,
  layerId: string
): { project: VfxProject; selectedId: string } {
  if (project.layers.length <= 1) return { project, selectedId: layerId };
  const next = project.layers.filter((l) => l.id !== layerId);
  return { project: { ...project, layers: next }, selectedId: next[0].id };
}

export function moveLayer(
  project: VfxProject,
  layerId: string,
  direction: -1 | 1
): VfxProject {
  const idx = project.layers.findIndex((l) => l.id === layerId);
  const target = idx + direction;
  if (idx < 0 || target < 0 || target >= project.layers.length) return project;
  const next = [...project.layers];
  const [item] = next.splice(idx, 1);
  next.splice(target, 0, item);
  return {
    ...project,
    layers: next.map((l, i) => ({ ...l, zOrder: i })),
  };
}

export function updateLayer(
  project: VfxProject,
  layerId: string,
  patch: Partial<VfxLayer>
): VfxProject {
  return {
    ...project,
    layers: project.layers.map((l) => (l.id === layerId ? { ...l, ...patch } : l)),
  };
}
