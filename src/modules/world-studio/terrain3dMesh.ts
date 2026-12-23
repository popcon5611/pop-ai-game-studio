import type * as ThreeTypes from 'three';
import type { Terrain3D } from '../../shared/schema/projectSchema.js';

let cachedGroundBump: ThreeTypes.CanvasTexture | null = null;
let cachedWaterBump: ThreeTypes.CanvasTexture | null = null;

function makeProceduralBumpTexture(
  THREE: typeof ThreeTypes,
  seed: number,
  repeat: number,
  waterWave = false
): ThreeTypes.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(size, size);
  let s = seed >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v: number;
      if (waterWave) {
        const u = (x / size) * Math.PI * 2;
        const w = (y / size) * Math.PI * 2;
        v =
          128 +
          Math.sin(u * 4 + Math.cos(w * 2) * 1.4) * 34 +
          Math.sin(w * 6 - u * 2) * 26 +
          Math.cos((u + w) * 8) * 14 +
          (rand() - 0.5) * 16;
      } else {
        const u = (x / size) * Math.PI * 2;
        const w = (y / size) * Math.PI * 2;
        v =
          128 +
          Math.sin(u * 3 + w * 2) * 22 +
          Math.cos(u * 7 - w * 5) * 14 +
          (rand() - 0.5) * 52;
      }
      const c = Math.max(0, Math.min(255, Math.round(v)));
      const idx = (y * size + x) * 4;
      img.data[idx] = c;
      img.data[idx + 1] = c;
      img.data[idx + 2] = c;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  return tex;
}

export function getGroundMicroBumpTexture(THREE: typeof ThreeTypes): ThreeTypes.CanvasTexture | null {
  if (!cachedGroundBump) {
    cachedGroundBump = makeProceduralBumpTexture(THREE, 9137, 16, false);
  }
  return cachedGroundBump;
}

export function getWaterRippleBumpTexture(THREE: typeof ThreeTypes): ThreeTypes.CanvasTexture | null {
  if (!cachedWaterBump) {
    cachedWaterBump = makeProceduralBumpTexture(THREE, 4242, 10, true);
  }
  return cachedWaterBump;
}

export function buildTerrain3DMesh(
  THREE: typeof ThreeTypes,
  terrain: Terrain3D
): ThreeTypes.Mesh {
  const geo = new THREE.PlaneGeometry(
    terrain.size,
    terrain.size,
    terrain.segments,
    terrain.segments
  );
  geo.rotateX(-Math.PI / 2);

  const posAttr = geo.attributes.position as ThreeTypes.BufferAttribute;
  const count = posAttr.count;
  const colors = new Float32Array(count * 3);
  const baseCol = new THREE.Color(terrain.baseColor);
  const peakCol = new THREE.Color(terrain.peakColor);
  const tmpCol = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const h = terrain.heights[i] ?? 0;
    posAttr.setY(i, h);
    const t = Math.max(0, Math.min(1, (h + 1) / 5));
    tmpCol.copy(baseCol).lerp(peakCol, t);
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  let mapTex: ThreeTypes.Texture | null = null;
  if (terrain.albedoTextureUrl) {
    try {
      const loader = new THREE.TextureLoader();
      mapTex = loader.load(terrain.albedoTextureUrl);
      mapTex.colorSpace = THREE.SRGBColorSpace;
      mapTex.anisotropy = 8;
      mapTex.wrapS = THREE.ClampToEdgeWrapping;
      mapTex.wrapT = THREE.ClampToEdgeWrapping;
    } catch {
      mapTex = null;
    }
  }

  const bumpTex = getGroundMicroBumpTexture(THREE);
  const mat = new THREE.MeshStandardMaterial({
    map: mapTex,
    bumpMap: bumpTex,
    bumpScale: bumpTex ? 0.16 : 0,
    vertexColors: !mapTex,
    roughness: 0.90,
    metalness: 0.02,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'WorldTerrain3D';
  return mesh;
}
