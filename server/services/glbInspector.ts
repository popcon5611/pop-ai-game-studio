import fs from 'node:fs';

export interface GlbRigMetadata {
  valid: boolean;
  meshCount: number;
  triangleCount: number;
  vertexCount: number;
  hasVertexColors: boolean;
  skinCount: number;
  jointCount: number;
  animationNames: string[];
  hasBaseColorTexture: boolean;
  error?: string;
}

export function inspectGlbBuffer(buf: Buffer): GlbRigMetadata {
  if (!buf || buf.length < 20 || buf.toString('ascii', 0, 4) !== 'glTF') {
    return {
      valid: false,
      meshCount: 0,
      triangleCount: 0,
      vertexCount: 0,
      hasVertexColors: false,
      skinCount: 0,
      jointCount: 0,
      animationNames: [],
      hasBaseColorTexture: false,
      error: 'Invalid GLB magic header',
    };
  }
  const version = buf.readUInt32LE(4);
  if (version !== 2) {
    return {
      valid: false,
      meshCount: 0,
      triangleCount: 0,
      vertexCount: 0,
      hasVertexColors: false,
      skinCount: 0,
      jointCount: 0,
      animationNames: [],
      hasBaseColorTexture: false,
      error: `Unsupported glTF version ${version}`,
    };
  }
  const chunkLen = buf.readUInt32LE(12);
  const chunkType = buf.toString('ascii', 16, 20);
  if (chunkType !== 'JSON' || 20 + chunkLen > buf.length) {
    return {
      valid: false,
      meshCount: 0,
      triangleCount: 0,
      vertexCount: 0,
      hasVertexColors: false,
      skinCount: 0,
      jointCount: 0,
      animationNames: [],
      hasBaseColorTexture: false,
      error: 'Missing JSON chunk in GLB',
    };
  }
  try {
    const json = JSON.parse(buf.subarray(20, 20 + chunkLen).toString('utf8')) as {
      meshes?: Array<{ primitives?: Array<{ indices?: number; attributes?: Record<string, number> }> }>;
      accessors?: Array<{ count?: number }>;
      skins?: Array<{ joints?: number[] }>;
      animations?: Array<{ name?: string }>;
      materials?: Array<{ pbrMetallicRoughness?: { baseColorTexture?: unknown } }>;
    };
    const accessors = json.accessors ?? [];
    let triangleCount = 0;
    let vertexCount = 0;
    let hasVertexColors = false;
    for (const m of json.meshes ?? []) {
      for (const p of m.primitives ?? []) {
        if (typeof p.indices === 'number' && accessors[p.indices]?.count) {
          triangleCount += Math.floor((accessors[p.indices].count ?? 0) / 3);
        }
        const posIdx = p.attributes?.POSITION;
        if (typeof posIdx === 'number' && accessors[posIdx]?.count) {
          vertexCount += accessors[posIdx].count ?? 0;
        }
        if (p.attributes && ('COLOR_0' in p.attributes || 'COLOR_1' in p.attributes)) {
          hasVertexColors = true;
        }
      }
    }
    const skins = json.skins ?? [];
    const jointCount = skins.reduce((acc, s) => acc + (s.joints?.length ?? 0), 0);
    const animationNames = (json.animations ?? []).map((a, i) => a.name || `anim_${i}`);
    const hasBaseColorTexture = (json.materials ?? []).some((m) => Boolean(m.pbrMetallicRoughness?.baseColorTexture));

    return {
      valid: true,
      meshCount: json.meshes?.length ?? 0,
      triangleCount,
      vertexCount,
      hasVertexColors,
      skinCount: skins.length,
      jointCount,
      animationNames,
      hasBaseColorTexture,
    };
  } catch (err) {
    return {
      valid: false,
      meshCount: 0,
      triangleCount: 0,
      vertexCount: 0,
      hasVertexColors: false,
      skinCount: 0,
      jointCount: 0,
      animationNames: [],
      hasBaseColorTexture: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function inspectGlbFile(filePath: string): GlbRigMetadata {
  if (!fs.existsSync(filePath)) {
    return {
      valid: false,
      meshCount: 0,
      triangleCount: 0,
      vertexCount: 0,
      hasVertexColors: false,
      skinCount: 0,
      jointCount: 0,
      animationNames: [],
      hasBaseColorTexture: false,
      error: 'File not found',
    };
  }
  return inspectGlbBuffer(fs.readFileSync(filePath));
}
