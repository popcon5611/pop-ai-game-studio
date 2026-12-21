import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

// Minimal FileReader polyfill for Node.js GLTFExporter binary mode
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class {
    onloadend = null;
    result = null;
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = buf;
        if (this.onloadend) this.onloadend({ target: this });
      });
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then((buf) => {
        const b64 = Buffer.from(buf).toString('base64');
        this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
        if (this.onloadend) this.onloadend({ target: this });
      });
    }
  };
}

const outDir = path.resolve(process.cwd(), 'public', 'builtin-models');
fs.mkdirSync(outDir, { recursive: true });

function mat(color, roughness = 0.7, metalness = 0.1, emissive = 0x000000, emissiveIntensity = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive, emissiveIntensity });
}

function addPart(group, geo, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  group.add(m);
  return m;
}

const builders = {
  fantasy_cottage() {
    const g = new THREE.Group();
    addPart(g, new THREE.BoxGeometry(3.4, 0.25, 3.4), mat(0x64748b, 0.9), 0, 0.125, 0); // foundation
    addPart(g, new THREE.BoxGeometry(3.0, 2.0, 3.0), mat(0xfef3c7, 0.8), 0, 1.25, 0); // walls
    addPart(g, new THREE.ConeGeometry(2.6, 1.7, 4), mat(0xdc2626, 0.65), 0, 3.1, 0, 0, Math.PI / 4); // roof
    addPart(g, new THREE.BoxGeometry(0.45, 1.2, 0.45), mat(0x475569, 0.85), 0.9, 3.2, -0.6); // chimney
    addPart(g, new THREE.BoxGeometry(0.8, 1.35, 0.12), mat(0x78350f, 0.75), 0, 0.92, 1.52); // door
    addPart(g, new THREE.BoxGeometry(0.6, 0.6, 0.12), mat(0xfde047, 0.3, 0.1, 0xf59e0b, 0.6), -0.9, 1.35, 1.52);
    addPart(g, new THREE.BoxGeometry(0.6, 0.6, 0.12), mat(0xfde047, 0.3, 0.1, 0xf59e0b, 0.6), 0.9, 1.35, 1.52);
    return g;
  },
  market_shop_stall() {
    const g = new THREE.Group();
    addPart(g, new THREE.BoxGeometry(2.8, 0.9, 1.2), mat(0x92400e, 0.8), 0, 0.45, 0.4); // counter
    for (const px of [-1.25, 1.25]) {
      for (const pz of [-0.6, 0.8]) {
        addPart(g, new THREE.CylinderGeometry(0.08, 0.08, 2.3, 8), mat(0x78350f, 0.8), px, 1.15, pz);
      }
    }
    addPart(g, new THREE.BoxGeometry(3.1, 0.18, 2.0), mat(0xf59e0b, 0.6), 0, 2.35, 0.1, 0.2, 0, 0); // awning
    addPart(g, new THREE.BoxGeometry(0.4, 0.3, 0.4), mat(0x22c55e, 0.6), -0.6, 1.05, 0.4);
    addPart(g, new THREE.SphereGeometry(0.2, 10, 10), mat(0xef4444, 0.5), 0.2, 1.1, 0.4);
    addPart(g, new THREE.OctahedronGeometry(0.22, 0), mat(0x38bdf8, 0.2, 0.3, 0x06b6d4, 0.4), 0.8, 1.12, 0.4);
    return g;
  },
  oak_tree_3d() {
    const g = new THREE.Group();
    addPart(g, new THREE.CylinderGeometry(0.28, 0.42, 2.1, 10), mat(0x78350f, 0.9), 0, 1.05, 0);
    addPart(g, new THREE.IcosahedronGeometry(1.35, 1), mat(0x15803d, 0.75), 0, 2.75, 0);
    addPart(g, new THREE.IcosahedronGeometry(0.95, 1), mat(0x22c55e, 0.75), -0.7, 2.35, 0.4);
    addPart(g, new THREE.IcosahedronGeometry(0.95, 1), mat(0x16a34a, 0.75), 0.75, 2.4, -0.3);
    return g;
  },
  pine_tree_3d() {
    const g = new THREE.Group();
    addPart(g, new THREE.CylinderGeometry(0.22, 0.32, 1.4, 8), mat(0x713f12, 0.9), 0, 0.7, 0);
    addPart(g, new THREE.ConeGeometry(1.35, 1.6, 8), mat(0x166534, 0.8), 0, 1.9, 0);
    addPart(g, new THREE.ConeGeometry(1.05, 1.45, 8), mat(0x15803d, 0.8), 0, 2.8, 0);
    addPart(g, new THREE.ConeGeometry(0.7, 1.2, 8), mat(0x22c55e, 0.8), 0, 3.6, 0);
    return g;
  },
  mossy_boulder_3d() {
    const g = new THREE.Group();
    addPart(g, new THREE.DodecahedronGeometry(0.95, 1), mat(0x64748b, 0.9), 0, 0.65, 0);
    addPart(g, new THREE.DodecahedronGeometry(0.55, 0), mat(0x475569, 0.9), 0.65, 0.4, 0.3);
    addPart(g, new THREE.SphereGeometry(0.45, 8, 6), mat(0x4ade80, 0.85), -0.2, 1.2, 0.15);
    return g;
  },
  mountain_peak_3d() {
    const g = new THREE.Group();
    addPart(g, new THREE.ConeGeometry(4.6, 7.5, 7), mat(0x475569, 0.95), 0, 3.75, 0);
    addPart(g, new THREE.ConeGeometry(1.75, 2.8, 7), mat(0xf8fafc, 0.6), 0, 6.1, 0);
    addPart(g, new THREE.ConeGeometry(3.0, 4.2, 6), mat(0x334155, 0.95), 2.5, 2.1, 1.2);
    return g;
  },
  crystal_cluster_cyan() {
    const g = new THREE.Group();
    const cm = mat(0x06b6d4, 0.15, 0.35, 0x22d3ee, 0.7);
    addPart(g, new THREE.OctahedronGeometry(0.55, 0), cm, 0, 0.95, 0, 0, 0, 0.05);
    addPart(g, new THREE.OctahedronGeometry(0.4, 0), cm, -0.4, 0.65, 0.2, 0.2, 0, 0.4);
    addPart(g, new THREE.OctahedronGeometry(0.38, 0), cm, 0.42, 0.6, -0.15, -0.2, 0, -0.35);
    addPart(g, new THREE.DodecahedronGeometry(0.65, 0), mat(0x334155, 0.9), 0, 0.25, 0);
    return g;
  },
  crystal_cluster_purple() {
    const g = new THREE.Group();
    const cm = mat(0xa855f7, 0.15, 0.35, 0xc084fc, 0.75);
    addPart(g, new THREE.OctahedronGeometry(0.6, 0), cm, 0, 1.0, 0);
    addPart(g, new THREE.OctahedronGeometry(0.42, 0), cm, -0.42, 0.7, 0.15, 0.15, 0, 0.4);
    addPart(g, new THREE.OctahedronGeometry(0.36, 0), cm, 0.42, 0.62, -0.15, -0.15, 0, -0.4);
    addPart(g, new THREE.DodecahedronGeometry(0.68, 0), mat(0x1e293b, 0.9), 0, 0.25, 0);
    return g;
  },
  crystal_cluster_gold() {
    const g = new THREE.Group();
    const cm = mat(0xf59e0b, 0.2, 0.65, 0xfbbf24, 0.65);
    addPart(g, new THREE.OctahedronGeometry(0.65, 0), cm, 0, 1.05, 0);
    addPart(g, new THREE.OctahedronGeometry(0.45, 0), cm, 0.45, 0.72, 0.2, 0.2, 0, -0.35);
    addPart(g, new THREE.DodecahedronGeometry(0.7, 0), mat(0x334155, 0.9), 0, 0.25, 0);
    return g;
  },
  wooden_fence_3d() {
    const g = new THREE.Group();
    const wm = mat(0x92400e, 0.85);
    addPart(g, new THREE.BoxGeometry(0.18, 1.1, 0.18), wm, -0.9, 0.55, 0);
    addPart(g, new THREE.BoxGeometry(0.18, 1.1, 0.18), wm, 0.9, 0.55, 0);
    addPart(g, new THREE.BoxGeometry(2.1, 0.14, 0.1), wm, 0, 0.82, 0);
    addPart(g, new THREE.BoxGeometry(2.1, 0.14, 0.1), wm, 0, 0.42, 0);
    return g;
  },
  arch_bridge_3d() {
    const g = new THREE.Group();
    addPart(g, new THREE.BoxGeometry(3.4, 0.3, 6.2), mat(0x94a3b8, 0.85), 0, 0.25, 0);
    addPart(g, new THREE.BoxGeometry(0.25, 0.8, 6.2), mat(0x78350f, 0.8), -1.6, 0.75, 0);
    addPart(g, new THREE.BoxGeometry(0.25, 0.8, 6.2), mat(0x78350f, 0.8), 1.6, 0.75, 0);
    return g;
  },
  treasure_chest_3d() {
    const g = new THREE.Group();
    addPart(g, new THREE.BoxGeometry(1.1, 0.65, 0.75), mat(0x78350f, 0.75), 0, 0.325, 0);
    addPart(g, new THREE.CylinderGeometry(0.375, 0.375, 1.1, 10, 1, false, 0, Math.PI), mat(0x92400e, 0.7), 0, 0.65, 0, 0, 0, Math.PI / 2);
    addPart(g, new THREE.BoxGeometry(0.18, 0.25, 0.1), mat(0xfbbf24, 0.2, 0.85), 0, 0.6, 0.4);
    return g;
  },
  street_lantern_3d() {
    const g = new THREE.Group();
    addPart(g, new THREE.CylinderGeometry(0.14, 0.22, 0.3, 8), mat(0x334155, 0.6, 0.6), 0, 0.15, 0);
    addPart(g, new THREE.CylinderGeometry(0.08, 0.1, 2.5, 8), mat(0x1e293b, 0.6, 0.7), 0, 1.4, 0);
    addPart(g, new THREE.BoxGeometry(0.45, 0.5, 0.45), mat(0xfef08a, 0.2, 0.1, 0xf59e0b, 1.2), 0, 2.8, 0);
    addPart(g, new THREE.ConeGeometry(0.4, 0.35, 4), mat(0x1e293b, 0.6, 0.7), 0, 3.22, 0, 0, Math.PI / 4);
    return g;
  },
  hero_adventurer_3d() {
    const g = new THREE.Group();
    addPart(g, new THREE.BoxGeometry(0.24, 0.55, 0.24), mat(0x1e293b, 0.8), -0.16, 0.28, 0);
    addPart(g, new THREE.BoxGeometry(0.24, 0.55, 0.24), mat(0x1e293b, 0.8), 0.16, 0.28, 0);
    addPart(g, new THREE.BoxGeometry(0.62, 0.72, 0.36), mat(0x2563eb, 0.6), 0, 0.9, 0); // tunic
    addPart(g, new THREE.BoxGeometry(0.2, 0.62, 0.2), mat(0x3b82f6, 0.6), -0.42, 0.9, 0);
    addPart(g, new THREE.BoxGeometry(0.2, 0.62, 0.2), mat(0x3b82f6, 0.6), 0.42, 0.9, 0);
    addPart(g, new THREE.SphereGeometry(0.28, 12, 12), mat(0xfed7aa, 0.7), 0, 1.54, 0); // head
    addPart(g, new THREE.ConeGeometry(0.32, 0.36, 8), mat(0x7c3aed, 0.6), 0, 1.84, 0); // adventurer cap
    return g;
  },
  npc_villager_3d() {
    const g = new THREE.Group();
    addPart(g, new THREE.ConeGeometry(0.45, 1.15, 10), mat(0x7e22ce, 0.7), 0, 0.58, 0); // robe
    addPart(g, new THREE.SphereGeometry(0.26, 12, 12), mat(0xfed7aa, 0.7), 0, 1.38, 0);
    addPart(g, new THREE.ConeGeometry(0.42, 0.55, 10), mat(0x581c87, 0.7), 0, 1.78, 0); // wizard hat
    addPart(g, new THREE.CylinderGeometry(0.04, 0.04, 1.7, 6), mat(0x78350f, 0.8), 0.48, 0.85, 0.15); // staff
    addPart(g, new THREE.SphereGeometry(0.11, 8, 8), mat(0x22d3ee, 0.2, 0.3, 0x22d3ee, 1.1), 0.48, 1.75, 0.15);
    return g;
  },
  mine_cart_3d() {
    const g = new THREE.Group();
    addPart(g, new THREE.BoxGeometry(1.2, 0.65, 1.6), mat(0x475569, 0.5, 0.75), 0, 0.55, 0);
    addPart(g, new THREE.OctahedronGeometry(0.35, 0), mat(0x22d3ee, 0.2, 0.3, 0x06b6d4, 0.8), 0, 0.92, 0);
    for (const wx of [-0.55, 0.55]) {
      for (const wz of [-0.5, 0.5]) {
        addPart(g, new THREE.CylinderGeometry(0.2, 0.2, 0.12, 10), mat(0x1e293b, 0.5, 0.8), wx, 0.2, wz, 0, 0, Math.PI / 2);
      }
    }
    return g;
  },
  mine_support_arch() {
    const g = new THREE.Group();
    const tm = mat(0x78350f, 0.85);
    addPart(g, new THREE.BoxGeometry(0.4, 3.6, 0.4), tm, -2.4, 1.8, 0);
    addPart(g, new THREE.BoxGeometry(0.4, 3.6, 0.4), tm, 2.4, 1.8, 0);
    addPart(g, new THREE.BoxGeometry(5.6, 0.45, 0.45), tm, 0, 3.65, 0);
    return g;
  },
  mine_rail_track() {
    const g = new THREE.Group();
    const rm = mat(0x94a3b8, 0.35, 0.85);
    addPart(g, new THREE.BoxGeometry(0.1, 0.1, 6.0), rm, -0.55, 0.08, 0);
    addPart(g, new THREE.BoxGeometry(0.1, 0.1, 6.0), rm, 0.55, 0.08, 0);
    for (let z = -2.5; z <= 2.5; z += 1.0) {
      addPart(g, new THREE.BoxGeometry(1.5, 0.07, 0.22), mat(0x78350f, 0.9), 0, 0.035, z);
    }
    return g;
  },
  stone_well_3d() {
    const g = new THREE.Group();
    addPart(g, new THREE.CylinderGeometry(0.9, 0.95, 0.85, 12), mat(0x64748b, 0.9), 0, 0.425, 0);
    addPart(g, new THREE.CylinderGeometry(0.7, 0.7, 0.1, 12), mat(0x0ea5e9, 0.2, 0.2), 0, 0.82, 0);
    addPart(g, new THREE.BoxGeometry(0.14, 1.3, 0.14), mat(0x78350f, 0.8), -0.75, 1.4, 0);
    addPart(g, new THREE.BoxGeometry(0.14, 1.3, 0.14), mat(0x78350f, 0.8), 0.75, 1.4, 0);
    addPart(g, new THREE.ConeGeometry(1.15, 0.75, 4), mat(0xb45309, 0.75), 0, 2.35, 0, 0, Math.PI / 4);
    return g;
  },
  victory_portal_arch() {
    const g = new THREE.Group();
    addPart(g, new THREE.TorusGeometry(1.4, 0.22, 10, 24, Math.PI), mat(0x64748b, 0.8), 0, 1.4, 0);
    addPart(g, new THREE.BoxGeometry(0.5, 1.5, 0.5), mat(0x475569, 0.85), -1.4, 0.75, 0);
    addPart(g, new THREE.BoxGeometry(0.5, 1.5, 0.5), mat(0x475569, 0.85), 1.4, 0.75, 0);
    addPart(g, new THREE.CylinderGeometry(1.15, 1.15, 0.08, 20), mat(0xa855f7, 0.2, 0.3, 0x22d3ee, 1.1), 0, 1.4, 0, Math.PI / 2, 0, 0);
    return g;
  },
  wooden_barrel_3d() {
    const g = new THREE.Group();
    addPart(g, new THREE.CylinderGeometry(0.42, 0.38, 0.95, 12), mat(0x92400e, 0.8), 0, 0.475, 0);
    addPart(g, new THREE.CylinderGeometry(0.44, 0.44, 0.08, 12), mat(0x334155, 0.4, 0.8), 0, 0.25, 0);
    addPart(g, new THREE.CylinderGeometry(0.44, 0.44, 0.08, 12), mat(0x334155, 0.4, 0.8), 0, 0.72, 0);
    return g;
  },
  village_signpost_3d() {
    const g = new THREE.Group();
    addPart(g, new THREE.CylinderGeometry(0.08, 0.1, 1.6, 8), mat(0x78350f, 0.85), 0, 0.8, 0);
    addPart(g, new THREE.BoxGeometry(1.2, 0.45, 0.1), mat(0xb45309, 0.75), 0.1, 1.35, 0);
    return g;
  },
};

function measureGroup(group) {
  let triangles = 0;
  let vertices = 0;
  group.traverse((obj) => {
    if (obj.isMesh && obj.geometry) {
      const pos = obj.geometry.getAttribute('position');
      if (pos) vertices += pos.count;
      const idx = obj.geometry.getIndex();
      triangles += idx ? idx.count / 3 : pos ? pos.count / 3 : 0;
    }
  });
  const box = new THREE.Box3().setFromObject(group);
  const size = new THREE.Vector3();
  box.getSize(size);
  return {
    triangleCount: Math.round(triangles),
    vertexCount: Math.round(vertices),
    boundingBox: {
      x: Number(size.x.toFixed(2)),
      y: Number(size.y.toFixed(2)),
      z: Number(size.z.toFixed(2)),
    },
  };
}

const exporter = new GLTFExporter();
const catalog = [];

for (const [name, buildFn] of Object.entries(builders)) {
  const group = buildFn();
  const metrics = measureGroup(group);
  const glbBuffer = await new Promise((resolve, reject) => {
    exporter.parse(
      group,
      (res) => resolve(Buffer.from(res)),
      (err) => reject(err),
      { binary: true }
    );
  });
  const filePath = path.join(outDir, `${name}.glb`);
  fs.writeFileSync(filePath, glbBuffer);
  catalog.push({ name, file: `${name}.glb`, bytes: glbBuffer.length, ...metrics });
}

console.log(`Generated ${catalog.length} 3D GLB models in ${outDir}`);
console.log(JSON.stringify(catalog.slice(0, 5), null, 2));
