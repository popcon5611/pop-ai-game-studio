import {
  SHADER_ID_INDEX,
  type ProceduralTextureId,
  type VfxProject,
} from '../schema/vfxProjectSchema.js';
import {
  BLUR_FRAGMENT_SHADER,
  BRIGHT_PASS_FRAGMENT_SHADER,
  COMPOSITE_FRAGMENT_SHADER,
  FULLSCREEN_VERTEX_SHADER,
  PARTICLE_FRAGMENT_SHADER,
  PARTICLE_VERTEX_SHADER,
  TRAIL_FRAGMENT_SHADER,
  TRAIL_VERTEX_SHADER,
} from './originalShaders.js';
import { MAX_TRAIL_POINTS } from './particlePool.js';
import { getProceduralTextureLibrary } from './proceduralTextures.js';
import type { VfxSimulationEngine } from './vfxSimulationEngine.js';

export interface GpuInfo {
  backend: 'webgl2' | 'canvas2d';
  vendor: string;
  renderer: string;
  isSoftware: boolean;
}

export interface VfxRendererOptions {
  maxInstances?: number;
  forceCanvas2d?: boolean;
}

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Failed to create WebGL2 shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const msg = gl.getShaderInfoLog(shader) || 'Unknown shader error';
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${msg}`);
  }
  return shader;
}

function createProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  if (!prog) throw new Error('Failed to create WebGL2 program');
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const msg = gl.getProgramInfoLog(prog) || 'Unknown link error';
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${msg}`);
  }
  return prog;
}

interface FboTarget {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}

function createFbo(gl: WebGL2RenderingContext, w: number, h: number): FboTarget | null {
  const tex = gl.createTexture();
  const fbo = gl.createFramebuffer();
  if (!tex || !fbo) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return { fbo, tex, w, h };
}

function destroyFbo(gl: WebGL2RenderingContext, target: FboTarget | null): void {
  if (!target) return;
  gl.deleteFramebuffer(target.fbo);
  gl.deleteTexture(target.tex);
}

export class VfxRenderer {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;

  // Instanced particle pipeline
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private quadBuf: WebGLBuffer | null = null;
  private instBuf: WebGLBuffer | null = null;
  private textures = new Map<ProceduralTextureId, WebGLTexture>();
  private instData: Float32Array;
  private uResolution: WebGLUniformLocation | null = null;
  private uTexture: WebGLUniformLocation | null = null;
  private uIsAdditive: WebGLUniformLocation | null = null;
  private uTime: WebGLUniformLocation | null = null;
  private uShaderId: WebGLUniformLocation | null = null;

  // Ribbon trail pipeline
  private trailProg: WebGLProgram | null = null;
  private trailVao: WebGLVertexArrayObject | null = null;
  private trailBuf: WebGLBuffer | null = null;
  private trailData: Float32Array;
  private uTrailRes: WebGLUniformLocation | null = null;

  // Post-FX (Bloom + Heat Haze Distortion) pipeline
  private fsVao: WebGLVertexArrayObject | null = null;
  private fsBuf: WebGLBuffer | null = null;
  private brightProg: WebGLProgram | null = null;
  private blurProg: WebGLProgram | null = null;
  private compProg: WebGLProgram | null = null;
  private sceneFbo: FboTarget | null = null;
  private bloomFboA: FboTarget | null = null;
  private bloomFboB: FboTarget | null = null;

  // Reusable Canvas2D tinting scratch canvas (CP01 Fix A2)
  private tintCanvas: HTMLCanvasElement | null = null;
  private tintCtx: CanvasRenderingContext2D | null = null;

  private gpuInfo: GpuInfo;
  private maxInstances: number;

  constructor(canvas: HTMLCanvasElement, options: number | VfxRendererOptions = 4096) {
    this.canvas = canvas;
    const opts = typeof options === 'number' ? { maxInstances: options } : options;
    this.maxInstances = opts.maxInstances ?? 4096;
    // 11 floats per instance: x, y, rot, aspectY, size, glow, progress, r, g, b, alpha
    this.instData = new Float32Array(this.maxInstances * 11);
    // Trail vertices: up to 16000 segments * 6 floats (x,y,r,g,b,a)
    this.trailData = new Float32Array(18000 * 6);

    const gl = opts.forceCanvas2d
      ? null
      : canvas.getContext('webgl2', {
          alpha: true,
          premultipliedAlpha: true,
          antialias: true,
          preserveDrawingBuffer: true,
        });

    if (gl) {
      this.gl = gl;
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const vendor = dbg ? String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL)) : String(gl.getParameter(gl.VENDOR));
      const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
      this.gpuInfo = {
        backend: 'webgl2',
        vendor,
        renderer,
        isSoftware: /swiftshader|llvmpipe|software/i.test(renderer),
      };
      this.initWebGL(gl);
    } else {
      this.ctx2d = canvas.getContext('2d');
      this.tintCanvas = document.createElement('canvas');
      this.tintCanvas.width = 256;
      this.tintCanvas.height = 256;
      this.tintCtx = this.tintCanvas.getContext('2d');
      this.gpuInfo = {
        backend: 'canvas2d',
        vendor: 'Browser',
        renderer: 'Canvas2D Fallback',
        isSoftware: true,
      };
    }
  }

  getGpuInfo(): GpuInfo {
    return this.gpuInfo;
  }

  private initWebGL(gl: WebGL2RenderingContext): void {
    // 1. Instanced particles
    this.program = createProgram(gl, PARTICLE_VERTEX_SHADER, PARTICLE_FRAGMENT_SHADER);
    this.uResolution = gl.getUniformLocation(this.program, 'u_resolution');
    this.uTexture = gl.getUniformLocation(this.program, 'u_texture');
    this.uIsAdditive = gl.getUniformLocation(this.program, 'u_isAdditive');
    this.uTime = gl.getUniformLocation(this.program, 'u_time');
    this.uShaderId = gl.getUniformLocation(this.program, 'u_shaderId');

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);

    this.quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]), gl.STATIC_DRAW);
    const locQuad = gl.getAttribLocation(this.program, 'a_quadPos');
    gl.enableVertexAttribArray(locQuad);
    gl.vertexAttribPointer(locQuad, 2, gl.FLOAT, false, 0, 0);

    this.instBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.instData.byteLength, gl.DYNAMIC_DRAW);

    const stride = 44; // 11 floats * 4 bytes
    const locPosRot = gl.getAttribLocation(this.program, 'a_instPosRot');
    gl.enableVertexAttribArray(locPosRot);
    gl.vertexAttribPointer(locPosRot, 4, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(locPosRot, 1);

    const locSizeGlowP = gl.getAttribLocation(this.program, 'a_instSizeGlowP');
    gl.enableVertexAttribArray(locSizeGlowP);
    gl.vertexAttribPointer(locSizeGlowP, 3, gl.FLOAT, false, stride, 16);
    gl.vertexAttribDivisor(locSizeGlowP, 1);

    const locColor = gl.getAttribLocation(this.program, 'a_instColor');
    gl.enableVertexAttribArray(locColor);
    gl.vertexAttribPointer(locColor, 4, gl.FLOAT, false, stride, 28);
    gl.vertexAttribDivisor(locColor, 1);
    gl.bindVertexArray(null);

    // 2. Ribbon trail pipeline
    this.trailProg = createProgram(gl, TRAIL_VERTEX_SHADER, TRAIL_FRAGMENT_SHADER);
    this.uTrailRes = gl.getUniformLocation(this.trailProg, 'u_resolution');
    this.trailVao = gl.createVertexArray();
    gl.bindVertexArray(this.trailVao);
    this.trailBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.trailBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.trailData.byteLength, gl.DYNAMIC_DRAW);
    const tPos = gl.getAttribLocation(this.trailProg, 'a_pos');
    gl.enableVertexAttribArray(tPos);
    gl.vertexAttribPointer(tPos, 2, gl.FLOAT, false, 24, 0);
    const tCol = gl.getAttribLocation(this.trailProg, 'a_color');
    gl.enableVertexAttribArray(tCol);
    gl.vertexAttribPointer(tCol, 4, gl.FLOAT, false, 24, 8);
    gl.bindVertexArray(null);

    // 3. Post-FX fullscreen quad & programs
    this.fsVao = gl.createVertexArray();
    gl.bindVertexArray(this.fsVao);
    this.fsBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fsBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const locFs = 0;
    gl.enableVertexAttribArray(locFs);
    gl.vertexAttribPointer(locFs, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.brightProg = createProgram(gl, FULLSCREEN_VERTEX_SHADER, BRIGHT_PASS_FRAGMENT_SHADER);
    this.blurProg = createProgram(gl, FULLSCREEN_VERTEX_SHADER, BLUR_FRAGMENT_SHADER);
    this.compProg = createProgram(gl, FULLSCREEN_VERTEX_SHADER, COMPOSITE_FRAGMENT_SHADER);

    // 4. Upload all 15 original procedural textures
    const lib = getProceduralTextureLibrary();
    for (const entry of Object.values(lib)) {
      const tex = gl.createTexture();
      if (!tex) continue;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, entry.canvas);
      gl.generateMipmap(gl.TEXTURE_2D);
      this.textures.set(entry.id, tex);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  private ensureFbos(gl: WebGL2RenderingContext, w: number, h: number): void {
    const bw = Math.max(64, Math.floor(w / 2));
    const bh = Math.max(64, Math.floor(h / 2));
    if (!this.sceneFbo || this.sceneFbo.w !== w || this.sceneFbo.h !== h) {
      destroyFbo(gl, this.sceneFbo);
      this.sceneFbo = createFbo(gl, w, h);
    }
    if (!this.bloomFboA || this.bloomFboA.w !== bw || this.bloomFboA.h !== bh) {
      destroyFbo(gl, this.bloomFboA);
      destroyFbo(gl, this.bloomFboB);
      this.bloomFboA = createFbo(gl, bw, bh);
      this.bloomFboB = createFbo(gl, bw, bh);
    }
  }

  private applyBlendMode(gl: WebGL2RenderingContext, mode: string): number {
    if (mode === 'additive') {
      gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      return 1.0;
    }
    if (mode === 'screen') {
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      return 0.55;
    }
    if (mode === 'soft_glow') {
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      return 0.78;
    }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    return 0.0;
  }

  render(engine: VfxSimulationEngine, clearAlpha = true, viewScale = 1.0): void {
    const project = engine.getProject();
    if (this.gl && this.program && this.vao && this.instBuf) {
      this.renderWebGL(this.gl, engine, project, clearAlpha, viewScale);
    } else if (this.ctx2d) {
      this.renderCanvas2D(this.ctx2d, engine, project, viewScale);
    }
  }

  private drawTrails(
    gl: WebGL2RenderingContext,
    engine: VfxSimulationEngine,
    layerIndex: number,
    trailLen: number,
    widthScale: number,
    resW: number,
    resH: number
  ): void {
    if (trailLen < 2 || !this.trailProg || !this.trailVao || !this.trailBuf) return;
    const pool = engine.getPool();
    const cap = pool.capacity;
    let vCount = 0;
    const maxVerts = this.trailData.length / 6;
    const out = this.trailData;

    for (let i = 0; i < cap; i++) {
      if (pool.alive[i] === 0 || pool.layerIndex[i] !== layerIndex) continue;
      const cnt = Math.min(trailLen, pool.trailCount[i]);
      if (cnt < 2) continue;
      const head = pool.trailHead[i];
      const base = i * MAX_TRAIL_POINTS;
      const r = pool.r[i];
      const g = pool.g[i];
      const b = pool.b[i];
      const aBase = pool.alpha[i] * 0.72;
      const baseW = Math.max(1.2, pool.size[i] * 0.16 * widthScale);

      for (let s = 0; s < cnt - 1; s++) {
        if (vCount + 6 > maxVerts) break;
        const idx0 = (head - cnt + s + MAX_TRAIL_POINTS * 2) % MAX_TRAIL_POINTS;
        const idx1 = (idx0 + 1) % MAX_TRAIL_POINTS;
        const x0 = pool.trailX[base + idx0];
        const y0 = pool.trailY[base + idx0];
        const x1 = pool.trailX[base + idx1];
        const y1 = pool.trailY[base + idx1];
        const dx = x1 - x0;
        const dy = y1 - y0;
        const len = Math.hypot(dx, dy);
        if (len < 0.05) continue;
        const nx = -dy / len;
        const ny = dx / len;
        const f0 = s / (cnt - 1);
        const f1 = (s + 1) / (cnt - 1);
        const w0 = baseW * f0;
        const w1 = baseW * f1;
        const a0 = aBase * f0 * f0;
        const a1 = aBase * f1 * f1;

        const x0L = x0 - nx * w0;
        const y0L = y0 - ny * w0;
        const x0R = x0 + nx * w0;
        const y0R = y0 + ny * w0;
        const x1L = x1 - nx * w1;
        const y1L = y1 - ny * w1;
        const x1R = x1 + nx * w1;
        const y1R = y1 + ny * w1;

        let o = vCount * 6;
        out[o] = x0L; out[o + 1] = y0L; out[o + 2] = r; out[o + 3] = g; out[o + 4] = b; out[o + 5] = a0; o += 6;
        out[o] = x0R; out[o + 1] = y0R; out[o + 2] = r; out[o + 3] = g; out[o + 4] = b; out[o + 5] = a0; o += 6;
        out[o] = x1L; out[o + 1] = y1L; out[o + 2] = r; out[o + 3] = g; out[o + 4] = b; out[o + 5] = a1; o += 6;
        out[o] = x0R; out[o + 1] = y0R; out[o + 2] = r; out[o + 3] = g; out[o + 4] = b; out[o + 5] = a0; o += 6;
        out[o] = x1R; out[o + 1] = y1R; out[o + 2] = r; out[o + 3] = g; out[o + 4] = b; out[o + 5] = a1; o += 6;
        out[o] = x1L; out[o + 1] = y1L; out[o + 2] = r; out[o + 3] = g; out[o + 4] = b; out[o + 5] = a1;
        vCount += 6;
      }
    }

    if (vCount === 0) return;
    gl.useProgram(this.trailProg);
    gl.uniform2f(this.uTrailRes, resW, resH);
    gl.bindVertexArray(this.trailVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.trailBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, out.subarray(0, vCount * 6));
    gl.drawArrays(gl.TRIANGLES, 0, vCount);
    gl.bindVertexArray(null);
  }

  private drawSceneGeometry(
    gl: WebGL2RenderingContext,
    engine: VfxSimulationEngine,
    project: VfxProject,
    w: number,
    h: number,
    viewScale: number
  ): void {
    const resW = w / viewScale;
    const resH = h / viewScale;
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);

    const pool = engine.getPool();
    const cap = pool.capacity;
    const order = project.layers
      .map((layer, index) => ({ layer, index }))
      .sort((a, b) => a.layer.zOrder - b.layer.zOrder);

    for (const { layer, index } of order) {
      if (!layer.enabled) continue;
      if (engine.soloLayerId && layer.id !== engine.soloLayerId) continue;

      const isAdd = this.applyBlendMode(gl, layer.blendMode);

      // 1. Optional Ribbon Trails pass
      if (layer.trailLength >= 2) {
        this.drawTrails(gl, engine, index, layer.trailLength, layer.trailWidthScale, resW, resH);
      }

      // 2. Instanced Particle Sprites pass
      let count = 0;
      const out = this.instData;
      for (let i = 0; i < cap; i++) {
        if (pool.alive[i] === 0 || pool.layerIndex[i] !== index) continue;
        if (count >= this.maxInstances) break;
        const off = count * 11;
        out[off] = pool.x[i];
        out[off + 1] = pool.y[i];
        out[off + 2] = pool.rotation[i];
        out[off + 3] = layer.sizeAspectY;
        out[off + 4] = pool.size[i];
        out[off + 5] = pool.glow[i];
        out[off + 6] = pool.progress[i];
        out[off + 7] = pool.r[i];
        out[off + 8] = pool.g[i];
        out[off + 9] = pool.b[i];
        out[off + 10] = pool.alpha[i];
        count++;
      }
      if (count === 0) continue;

      const tex = this.textures.get(layer.textureId);
      if (!tex) continue;

      gl.useProgram(this.program);
      gl.uniform2f(this.uResolution, resW, resH);
      gl.uniform1i(this.uTexture, 0);
      gl.uniform1f(this.uIsAdditive, isAdd);
      gl.uniform1f(this.uTime, engine.timeline.time);
      gl.uniform1i(this.uShaderId, SHADER_ID_INDEX[layer.shaderId] ?? 0);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, out.subarray(0, count * 11));
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    }
    gl.bindVertexArray(null);
  }

  private renderWebGL(
    gl: WebGL2RenderingContext,
    engine: VfxSimulationEngine,
    project: VfxProject,
    clearAlpha: boolean,
    viewScale: number
  ): void {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const usePostFx =
      project.qualityTier !== 'low' &&
      (project.bloomIntensity > 0.02 || project.distortionStrength > 0.01) &&
      this.brightProg &&
      this.blurProg &&
      this.compProg &&
      this.fsVao;

    if (!usePostFx) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.drawSceneGeometry(gl, engine, project, w, h, viewScale);
      return;
    }

    this.ensureFbos(gl, w, h);
    if (!this.sceneFbo || !this.bloomFboA || !this.bloomFboB) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.drawSceneGeometry(gl, engine, project, w, h, viewScale);
      return;
    }

    // 1. Render particles + trails into sceneFbo
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo.fbo);
    this.drawSceneGeometry(gl, engine, project, w, h, viewScale);

    // 2. Bright pass -> bloomFboA
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboA.fbo);
    gl.viewport(0, 0, this.bloomFboA.w, this.bloomFboA.h);
    gl.useProgram(this.brightProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneFbo.tex);
    gl.uniform1i(gl.getUniformLocation(this.brightProg!, 'u_tex'), 0);
    gl.uniform1f(gl.getUniformLocation(this.brightProg!, 'u_threshold'), project.bloomThreshold);
    gl.bindVertexArray(this.fsVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 3. Separable Gaussian blur (Horizontal -> bloomFboB, Vertical -> bloomFboA)
    gl.useProgram(this.blurProg);
    const uBlurTex = gl.getUniformLocation(this.blurProg!, 'u_tex');
    const uBlurDir = gl.getUniformLocation(this.blurProg!, 'u_dir');
    gl.uniform1i(uBlurTex, 0);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboB.fbo);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomFboA.tex);
    gl.uniform2f(uBlurDir, 1.5 / this.bloomFboA.w, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboA.fbo);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomFboB.tex);
    gl.uniform2f(uBlurDir, 0, 1.5 / this.bloomFboA.h);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 4. Composite scene + bloom (+ optional heat haze distortion) onto canvas
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, clearAlpha ? 0 : 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.compProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneFbo.tex);
    gl.uniform1i(gl.getUniformLocation(this.compProg!, 'u_scene'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomFboA.tex);
    gl.uniform1i(gl.getUniformLocation(this.compProg!, 'u_bloom'), 1);
    gl.uniform1f(gl.getUniformLocation(this.compProg!, 'u_bloomIntensity'), project.bloomIntensity);
    gl.uniform1f(
      gl.getUniformLocation(this.compProg!, 'u_distortion'),
      project.qualityTier === 'high' ? project.distortionStrength : project.distortionStrength * 0.5
    );
    gl.uniform1f(gl.getUniformLocation(this.compProg!, 'u_time'), engine.timeline.time);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  /**
   * Upgraded Canvas2D fallback (CP01 Fix A2):
   * - Respects zOrder ascending
   * - Real RGB particle tinting via offscreen scratch canvas
   * - Supports glow halo, additive/screen/alpha blend modes & trail polylines
   */
  private renderCanvas2D(
    ctx: CanvasRenderingContext2D,
    engine: VfxSimulationEngine,
    project: VfxProject,
    viewScale: number
  ): void {
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);
    const lib = getProceduralTextureLibrary();
    const pool = engine.getPool();
    const cap = pool.capacity;
    const tCanvas = this.tintCanvas;
    const tCtx = this.tintCtx;

    const order = project.layers
      .map((layer, index) => ({ layer, index }))
      .sort((a, b) => a.layer.zOrder - b.layer.zOrder);

    for (const { layer, index } of order) {
      if (!layer.enabled) continue;
      if (engine.soloLayerId && layer.id !== engine.soloLayerId) continue;
      const tex = lib[layer.textureId]?.canvas;
      if (!tex) continue;

      ctx.save();
      ctx.globalCompositeOperation =
        layer.blendMode === 'additive'
          ? 'lighter'
          : layer.blendMode === 'screen' || layer.blendMode === 'soft_glow'
          ? 'screen'
          : 'source-over';

      // Draw trails in Canvas2D
      if (layer.trailLength >= 2) {
        for (let i = 0; i < cap; i++) {
          if (pool.alive[i] === 0 || pool.layerIndex[i] !== index) continue;
          const cnt = Math.min(layer.trailLength, pool.trailCount[i]);
          if (cnt < 2) continue;
          const head = pool.trailHead[i];
          const base = i * MAX_TRAIL_POINTS;
          const cr = Math.round(Math.min(1, pool.r[i]) * 255);
          const cg = Math.round(Math.min(1, pool.g[i]) * 255);
          const cb = Math.round(Math.min(1, pool.b[i]) * 255);
          ctx.beginPath();
          for (let s = 0; s < cnt; s++) {
            const idx = (head - cnt + s + MAX_TRAIL_POINTS * 2) % MAX_TRAIL_POINTS;
            const px = w * 0.5 + pool.trailX[base + idx] * viewScale;
            const py = h * 0.5 + pool.trailY[base + idx] * viewScale;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.strokeStyle = `rgba(${cr},${cg},${cb},${Math.max(0, Math.min(1, pool.alpha[i] * 0.55))})`;
          ctx.lineWidth = Math.max(1, pool.size[i] * 0.14 * layer.trailWidthScale * viewScale);
          ctx.lineCap = 'round';
          ctx.stroke();
        }
      }

      for (let i = 0; i < cap; i++) {
        if (pool.alive[i] === 0 || pool.layerIndex[i] !== index) continue;
        const size = pool.size[i] * viewScale;
        const drawH = size * layer.sizeAspectY;
        const cr = Math.round(Math.min(1, pool.r[i]) * 255);
        const cg = Math.round(Math.min(1, pool.g[i]) * 255);
        const cb = Math.round(Math.min(1, pool.b[i]) * 255);

        let drawSource: CanvasImageSource = tex;
        if (tCanvas && tCtx) {
          tCtx.globalCompositeOperation = 'source-over';
          tCtx.clearRect(0, 0, tCanvas.width, tCanvas.height);
          tCtx.drawImage(tex, 0, 0, tCanvas.width, tCanvas.height);
          tCtx.globalCompositeOperation = 'source-in';
          tCtx.fillStyle = `rgb(${cr},${cg},${cb})`;
          tCtx.fillRect(0, 0, tCanvas.width, tCanvas.height);
          drawSource = tCanvas;
        }

        ctx.save();
        ctx.translate(w * 0.5 + pool.x[i] * viewScale, h * 0.5 + pool.y[i] * viewScale);
        ctx.rotate(pool.rotation[i]);
        ctx.globalAlpha = Math.max(0, Math.min(1, pool.alpha[i]));
        if (pool.glow[i] > 0.1) {
          ctx.shadowColor = `rgba(${cr},${cg},${cb},${Math.min(0.85, pool.glow[i] * 0.5)})`;
          ctx.shadowBlur = Math.min(24, pool.glow[i] * 10 * viewScale);
        }
        ctx.drawImage(drawSource, -size * 0.5, -drawH * 0.5, size, drawH);
        ctx.restore();
      }
      ctx.restore();
    }
  }

  dispose(): void {
    const gl = this.gl;
    if (!gl) return;
    destroyFbo(gl, this.sceneFbo);
    destroyFbo(gl, this.bloomFboA);
    destroyFbo(gl, this.bloomFboB);
    for (const tex of this.textures.values()) gl.deleteTexture(tex);
    this.textures.clear();
    if (this.quadBuf) gl.deleteBuffer(this.quadBuf);
    if (this.instBuf) gl.deleteBuffer(this.instBuf);
    if (this.vao) gl.deleteVertexArray(this.vao);
    if (this.trailBuf) gl.deleteBuffer(this.trailBuf);
    if (this.trailVao) gl.deleteVertexArray(this.trailVao);
    if (this.fsBuf) gl.deleteBuffer(this.fsBuf);
    if (this.fsVao) gl.deleteVertexArray(this.fsVao);
    if (this.program) gl.deleteProgram(this.program);
    if (this.trailProg) gl.deleteProgram(this.trailProg);
    if (this.brightProg) gl.deleteProgram(this.brightProg);
    if (this.blurProg) gl.deleteProgram(this.blurProg);
    if (this.compProg) gl.deleteProgram(this.compProg);
    this.gl = null;
  }
}
