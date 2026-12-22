import type * as ThreeTypes from 'three';
import type { Terrain3D } from '../../shared/schema/projectSchema.js';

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
      mapTex.wrapS = THREE.ClampToEdgeWrapping;
      mapTex.wrapT = THREE.ClampToEdgeWrapping;
    } catch {
      mapTex = null;
    }
  }

  const mat = new THREE.MeshStandardMaterial({
    map: mapTex,
    vertexColors: !mapTex,
    roughness: 0.88,
    metalness: 0.04,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'WorldTerrain3D';
  return mesh;
}
