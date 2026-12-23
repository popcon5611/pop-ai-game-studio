import { hexToRgbNormalized, type VfxLayer } from '../schema/vfxProjectSchema.js';
import type { ParticlePool } from './particlePool.js';
import type { SeededRandom } from './prng.js';

const DEG_TO_RAD = Math.PI / 180;

export class ParticleEmitter {
  spawnOne(
    pool: ParticlePool,
    layer: VfxLayer,
    layerIndex: number,
    rng: SeededRandom,
    timeSec = 0
  ): boolean {
    const idx = pool.allocate();
    if (idx < 0) return false;

    let sx = layer.offsetX;
    let sy = layer.offsetY;
    let dirRad = layer.directionDeg * DEG_TO_RAD;
    const spreadRad = layer.spreadDeg * DEG_TO_RAD;

    if (layer.emitterShape === 'cone' || layer.emitterShape === 'point') {
      dirRad += rng.range(-spreadRad * 0.5, spreadRad * 0.5);
      if (layer.radius > 0) {
        const a = rng.range(0, Math.PI * 2);
        const rr = Math.sqrt(rng.next()) * layer.radius;
        sx += Math.cos(a) * rr;
        sy += Math.sin(a) * rr;
      }
    } else if (layer.emitterShape === 'ring') {
      const a = rng.range(0, Math.PI * 2);
      sx += Math.cos(a) * layer.radius;
      sy += Math.sin(a) * layer.radius;
      dirRad = a + rng.range(-spreadRad * 0.5, spreadRad * 0.5);
    } else if (layer.emitterShape === 'arc') {
      const halfArc = (layer.arcSweepDeg * DEG_TO_RAD) * 0.5;
      const a = dirRad + rng.range(-halfArc, halfArc);
      sx += Math.cos(a) * layer.radius;
      sy += Math.sin(a) * layer.radius;
      dirRad = a + rng.range(-spreadRad * 0.5, spreadRad * 0.5);
    } else if (layer.emitterShape === 'box') {
      sx += rng.range(-layer.boxWidth * 0.5, layer.boxWidth * 0.5);
      sy += rng.range(-layer.boxHeight * 0.5, layer.boxHeight * 0.5);
      dirRad += rng.range(-spreadRad * 0.5, spreadRad * 0.5);
    } else if (layer.emitterShape === 'line') {
      const frac = rng.next() - 0.5;
      sx += frac * layer.boxWidth;
      sy += rng.range(-layer.boxHeight * 0.15, layer.boxHeight * 0.15);
      dirRad += rng.range(-spreadRad * 0.5, spreadRad * 0.5);
    } else if (layer.emitterShape === 'spiral') {
      const arms = 3;
      const arm = Math.floor(rng.next() * arms);
      const phase = timeSec * 3.8 + (arm / arms) * Math.PI * 2 + rng.range(-0.18, 0.18);
      const rr = layer.radius * (0.25 + 0.75 * rng.next());
      sx += Math.cos(phase) * rr;
      sy += Math.sin(phase) * rr;
      dirRad = phase + rng.range(-spreadRad * 0.5, spreadRad * 0.5);
    }

    const speed = rng.range(
      Math.min(layer.speedMin, layer.speedMax),
      Math.max(layer.speedMin, layer.speedMax)
    );
    const radialX = Math.cos(dirRad);
    const radialY = Math.sin(dirRad);
    const tangX = -radialY;
    const tangY = radialX;

    const lifeMin = Math.min(layer.lifetimeMin, layer.lifetimeMax);
    const lifeMax = Math.max(layer.lifetimeMin, layer.lifetimeMax);
    const lifetime = Math.max(0.05, rng.range(lifeMin, lifeMax));

    const [sr, sg, sb] =
      layer.colorStops && layer.colorStops.length > 0
        ? hexToRgbNormalized(layer.colorStops[0].color)
        : hexToRgbNormalized(layer.startColor);

    pool.layerIndex[idx] = layerIndex;
    pool.x[idx] = sx;
    pool.y[idx] = sy;
    pool.vx[idx] = radialX * speed + tangX * layer.tangentialSpeed;
    pool.vy[idx] = radialY * speed + tangY * layer.tangentialSpeed;
    pool.baseSpeed[idx] = Math.hypot(pool.vx[idx], pool.vy[idx]);
    pool.age[idx] = 0;
    pool.lifetime[idx] = lifetime;
    pool.progress[idx] = 0;
    pool.rotation[idx] =
      (layer.startRotationDeg + rng.range(-layer.rotationJitterDeg, layer.rotationJitterDeg)) *
      DEG_TO_RAD;
    pool.angularVel[idx] =
      rng.range(
        Math.min(layer.angularVelocityMin, layer.angularVelocityMax),
        Math.max(layer.angularVelocityMin, layer.angularVelocityMax)
      ) * DEG_TO_RAD;
    pool.size[idx] = layer.startSize;
    pool.alpha[idx] = layer.startAlpha;
    pool.r[idx] = sr;
    pool.g[idx] = sg;
    pool.b[idx] = sb;
    pool.glow[idx] = layer.glow;
    pool.seedOffset[idx] = rng.next() * 100;

    if (layer.trailLength > 0) {
      pool.pushTrailPoint(idx, sx, sy, layer.trailLength);
    }

    return true;
  }
}
