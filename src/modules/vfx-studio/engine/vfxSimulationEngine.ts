import {
  evaluateAlphaCurve,
  evaluateSizeCurve,
  evaluateVelocityFactor,
  hexToRgbNormalized,
  QUALITY_PARTICLE_CAP,
  type QualityTier,
  type VfxLayer,
  type VfxProject,
} from '../schema/vfxProjectSchema.js';
import { ParticleEmitter } from './particleEmitter.js';
import { ParticlePool } from './particlePool.js';
import { curlNoise2D, SeededRandom, turbulence2D } from './prng.js';
import { TimelineController } from './timelineController.js';

export interface SimulationStats {
  activeParticles: number;
  poolCapacity: number;
  elapsedTime: number;
  duration: number;
  totalSpawned: number;
  playing: boolean;
  seed: number;
  qualityTier: QualityTier;
  soloLayerId: string | null;
}

interface ColorStopRgb {
  t: number;
  r: number;
  g: number;
  b: number;
}

interface LayerRuntimeState {
  accumulator: number;
  burstFired: boolean;
  startRgb: [number, number, number];
  midRgb: [number, number, number];
  endRgb: [number, number, number];
  stops: ColorStopRgb[] | null;
}

export class VfxSimulationEngine {
  private project: VfxProject;
  private pool: ParticlePool;
  private readonly emitter = new ParticleEmitter();
  private readonly rng: SeededRandom;
  readonly timeline: TimelineController;
  private layerStates: LayerRuntimeState[] = [];
  private totalSpawned = 0;
  soloLayerId: string | null = null;

  constructor(project: VfxProject, qualityTier?: QualityTier) {
    this.project = structuredClone(project);
    const tier = qualityTier ?? project.qualityTier;
    this.project.qualityTier = tier;
    this.pool = new ParticlePool(QUALITY_PARTICLE_CAP[tier]);
    this.rng = new SeededRandom(project.seed);
    this.timeline = new TimelineController(project.duration, project.loop);
    this.rebuildLayerStates();
  }

  getProject(): VfxProject {
    return this.project;
  }

  getPool(): ParticlePool {
    return this.pool;
  }

  setSoloLayer(layerId: string | null): void {
    this.soloLayerId = layerId;
  }

  private buildLayerState(layer: VfxLayer): LayerRuntimeState {
    let stops: ColorStopRgb[] | null = null;
    if (layer.colorStops && layer.colorStops.length >= 2) {
      stops = [...layer.colorStops]
        .sort((a, b) => a.t - b.t)
        .map((cs) => {
          const [r, g, b] = hexToRgbNormalized(cs.color);
          return { t: cs.t, r, g, b };
        });
    }
    return {
      accumulator: 0,
      burstFired: false,
      startRgb: hexToRgbNormalized(layer.startColor),
      midRgb: hexToRgbNormalized(layer.midColor),
      endRgb: hexToRgbNormalized(layer.endColor),
      stops,
    };
  }

  private rebuildLayerStates(): void {
    this.layerStates = this.project.layers.map((layer) => this.buildLayerState(layer));
  }

  updateProject(project: VfxProject, resetIfSeedChanged = false): void {
    const prevTier = this.project.qualityTier;
    const prevSeed = this.project.seed;
    const prevLen = this.project.layers.length;
    const prevIds = this.project.layers.map((l) => l.id).join('|');
    const nextIds = project.layers.map((l) => l.id).join('|');

    this.project = structuredClone(project);
    this.timeline.duration = Math.max(0.1, project.duration);
    this.timeline.loop = project.loop;

    if (this.soloLayerId && !this.project.layers.some((l) => l.id === this.soloLayerId)) {
      this.soloLayerId = null;
    }

    const tierChanged = project.qualityTier !== prevTier;
    const lenChanged = prevLen !== project.layers.length;
    const idsChanged = prevIds !== nextIds;

    if (tierChanged) {
      this.pool = new ParticlePool(QUALITY_PARTICLE_CAP[project.qualityTier]);
    }

    if (tierChanged || lenChanged || idsChanged) {
      this.rebuildLayerStates();
      this.reset(project.seed);
      return;
    }

    for (let i = 0; i < project.layers.length; i++) {
      const layer = project.layers[i];
      const nextState = this.buildLayerState(layer);
      const st = this.layerStates[i];
      st.startRgb = nextState.startRgb;
      st.midRgb = nextState.midRgb;
      st.endRgb = nextState.endRgb;
      st.stops = nextState.stops;
    }

    if (resetIfSeedChanged && prevSeed !== project.seed) {
      this.reset(project.seed);
    }
  }

  reset(seed?: number): void {
    const nextSeed = seed ?? this.project.seed;
    this.project.seed = nextSeed;
    this.rng.setSeed(nextSeed);
    this.pool.reset();
    this.timeline.time = 0;
    this.totalSpawned = 0;
    for (const st of this.layerStates) {
      st.accumulator = 0;
      st.burstFired = false;
    }
  }

  /**
   * Fires t=0 bursts without shifting timeline.time significantly so Flipbook frame 0
   * of burst effects (e.g. Explosion, Ice Burst, Sword Slash) is never blank.
   */
  triggerInitialBurstStep(): void {
    for (let li = 0; li < this.project.layers.length; li++) {
      const layer = this.project.layers[li];
      const st = this.layerStates[li];
      if (!layer.enabled || layer.delay > 0) continue;
      if (this.soloLayerId && layer.id !== this.soloLayerId) continue;
      if (layer.burstCount > 0 && !st.burstFired && layer.burstTime <= 0.001) {
        st.burstFired = true;
        for (let b = 0; b < layer.burstCount; b++) {
          if (this.emitter.spawnOne(this.pool, layer, li, this.rng, 0)) {
            this.totalSpawned++;
          }
        }
      } else if (layer.emissionRate > 0) {
        const seedCount = Math.max(1, Math.min(4, Math.floor(layer.emissionRate * (1 / 60))));
        for (let s = 0; s < seedCount; s++) {
          if (this.emitter.spawnOne(this.pool, layer, li, this.rng, 0)) {
            this.totalSpawned++;
          }
        }
      }
    }
    // Run one tiny motion tick so streaks and trails appear naturally on frame 0
    const wasPlaying = this.timeline.playing;
    const savedTime = this.timeline.time;
    this.timeline.playing = true;
    this.step(1 / 120);
    this.timeline.time = savedTime;
    this.timeline.playing = wasPlaying;
  }

  seekDeterministic(targetTime: number, fixedDt = 1 / 60): void {
    const wasPlaying = this.timeline.playing;
    this.reset(this.project.seed);
    this.timeline.playing = true;
    const clamped = Math.max(0, Math.min(targetTime, this.project.duration));
    const steps = Math.floor(clamped / fixedDt);
    const rem = clamped - steps * fixedDt;
    for (let i = 0; i < steps; i++) {
      this.step(fixedDt);
    }
    if (rem > 1e-4) {
      this.step(rem);
    }
    this.timeline.playing = wasPlaying;
  }

  private sampleColor(st: LayerRuntimeState, u: number): [number, number, number] {
    if (st.stops && st.stops.length >= 2) {
      const stops = st.stops;
      if (u <= stops[0].t) return [stops[0].r, stops[0].g, stops[0].b];
      for (let i = 0; i < stops.length - 1; i++) {
        const a = stops[i];
        const b = stops[i + 1];
        if (u <= b.t) {
          const span = Math.max(1e-5, b.t - a.t);
          const k = (u - a.t) / span;
          return [
            a.r + (b.r - a.r) * k,
            a.g + (b.g - a.g) * k,
            a.b + (b.b - a.b) * k,
          ];
        }
      }
      const last = stops[stops.length - 1];
      return [last.r, last.g, last.b];
    }
    if (u < 0.5) {
      const k = u * 2;
      return [
        st.startRgb[0] + (st.midRgb[0] - st.startRgb[0]) * k,
        st.startRgb[1] + (st.midRgb[1] - st.startRgb[1]) * k,
        st.startRgb[2] + (st.midRgb[2] - st.startRgb[2]) * k,
      ];
    }
    const k = (u - 0.5) * 2;
    return [
      st.midRgb[0] + (st.endRgb[0] - st.midRgb[0]) * k,
      st.midRgb[1] + (st.endRgb[1] - st.midRgb[1]) * k,
      st.midRgb[2] + (st.endRgb[2] - st.midRgb[2]) * k,
    ];
  }

  step(rawDt: number): void {
    const dt = Math.min(0.05, Math.max(0, rawDt));
    const adv = this.timeline.advance(dt);
    if (adv.effectiveDt <= 0) return;

    if (adv.wrapped) {
      for (const st of this.layerStates) {
        st.burstFired = false;
        st.accumulator = 0;
      }
    }

    const effDt = adv.effectiveDt;
    const t = this.timeline.time;

    // 1. Spawn from enabled layers (respecting solo filter)
    for (let li = 0; li < this.project.layers.length; li++) {
      const layer = this.project.layers[li];
      const st = this.layerStates[li];
      if (!layer.enabled) continue;
      if (this.soloLayerId && layer.id !== this.soloLayerId) continue;
      if (t < layer.delay) continue;
      const localT = t - layer.delay;
      const inWindow = layer.loop || localT <= layer.duration;
      if (!inWindow) continue;

      if (layer.burstCount > 0 && !st.burstFired && localT >= layer.burstTime) {
        st.burstFired = true;
        for (let b = 0; b < layer.burstCount; b++) {
          if (this.emitter.spawnOne(this.pool, layer, li, this.rng, t)) {
            this.totalSpawned++;
          }
        }
      }

      if (layer.emissionRate > 0) {
        st.accumulator += layer.emissionRate * effDt;
        const count = Math.floor(st.accumulator);
        if (count > 0) {
          st.accumulator -= count;
          for (let s = 0; s < count; s++) {
            if (this.emitter.spawnOne(this.pool, layer, li, this.rng, t)) {
              this.totalSpawned++;
            }
          }
        }
      }
    }

    // 2. Integrate active particles (zero heap allocations)
    const pool = this.pool;
    const cap = pool.capacity;
    const layers = this.project.layers;
    const states = this.layerStates;

    for (let i = 0; i < cap; i++) {
      if (pool.alive[i] === 0) continue;
      const li = pool.layerIndex[i];
      const layer: VfxLayer | undefined = layers[li];
      if (!layer) {
        pool.release(i);
        continue;
      }

      const age = pool.age[i] + effDt;
      const life = pool.lifetime[i];
      if (age >= life) {
        pool.release(i);
        continue;
      }

      pool.age[i] = age;
      const u = age / life;
      pool.progress[i] = u;

      let vx = pool.vx[i];
      let vy = pool.vy[i];

      // Forces: gravity + wind + radial attraction (Portal vortex!)
      vx += (layer.gravityX + layer.windX) * effDt;
      vy += (layer.gravityY + layer.windY) * effDt;

      if (layer.radialAttract !== 0) {
        const dx = layer.offsetX - pool.x[i];
        const dy = layer.offsetY - pool.y[i];
        const dist = Math.hypot(dx, dy);
        if (dist > 4) {
          vx += (dx / dist) * layer.radialAttract * effDt;
          vy += (dy / dist) * layer.radialAttract * effDt;
        }
      }

      if (layer.acceleration !== 0) {
        const len = Math.hypot(vx, vy);
        if (len > 1e-4) {
          vx += (vx / len) * layer.acceleration * effDt;
          vy += (vy / len) * layer.acceleration * effDt;
        }
      }

      if (layer.turbulenceStrength > 0) {
        const [tx, ty] = turbulence2D(
          pool.x[i] + pool.seedOffset[i] * 7.1,
          pool.y[i] - pool.seedOffset[i] * 5.3,
          t,
          layer.turbulenceScale,
          this.project.seed
        );
        vx += tx * layer.turbulenceStrength * effDt;
        vy += ty * layer.turbulenceStrength * effDt;
      }

      if (layer.curlNoiseStrength > 0) {
        const [cx, cy] = curlNoise2D(
          pool.x[i] + pool.seedOffset[i] * 4.3,
          pool.y[i] - pool.seedOffset[i] * 3.7,
          t,
          layer.turbulenceScale,
          this.project.seed ^ 0x45d9f3b
        );
        vx += cx * layer.curlNoiseStrength * effDt;
        vy += cy * layer.curlNoiseStrength * effDt;
      }

      if (layer.drag > 0) {
        const damp = Math.exp(-layer.drag * effDt);
        vx *= damp;
        vy *= damp;
      }

      const velMul = evaluateVelocityFactor(u, layer.velocityCurve);
      pool.vx[i] = vx;
      pool.vy[i] = vy;
      pool.x[i] += vx * velMul * effDt;
      pool.y[i] += vy * velMul * effDt;

      if (layer.trailLength > 0) {
        pool.pushTrailPoint(i, pool.x[i], pool.y[i], layer.trailLength);
      }

      if (layer.alignToVelocity) {
        const speedSq = vx * vx + vy * vy;
        if (speedSq > 4) {
          pool.rotation[i] = Math.atan2(vy, vx);
        }
      } else {
        pool.rotation[i] += pool.angularVel[i] * effDt;
      }

      // Size curve over lifetime (0 = startSize, 1 = endSize — no inversion!)
      const sizeMix = evaluateSizeCurve(u, layer.sizeCurve);
      pool.size[i] = layer.startSize + (layer.endSize - layer.startSize) * sizeMix;

      // Color gradient over lifetime
      const st = states[li];
      const [cr, cg, cb] = this.sampleColor(st, u);
      pool.r[i] = cr;
      pool.g[i] = cg;
      pool.b[i] = cb;

      // Alpha curve over lifetime
      pool.alpha[i] = evaluateAlphaCurve(
        u,
        layer.alphaCurve,
        layer.startAlpha,
        layer.peakAlpha,
        layer.endAlpha
      );

      pool.glow[i] = layer.glow * (1 - u * 0.25);
    }
  }

  getStats(): SimulationStats {
    return {
      activeParticles: this.pool.activeCount,
      poolCapacity: this.pool.capacity,
      elapsedTime: this.timeline.time,
      duration: this.timeline.duration,
      totalSpawned: this.totalSpawned,
      playing: this.timeline.playing,
      seed: this.project.seed,
      qualityTier: this.project.qualityTier,
      soloLayerId: this.soloLayerId,
    };
  }
}
