/**
 * Zero-allocation Struct-of-Arrays (SoA) particle pool with fixed-size trail history ring buffer.
 */
export const MAX_TRAIL_POINTS = 16;

export class ParticlePool {
  readonly capacity: number;
  activeCount = 0;

  readonly alive: Uint8Array;
  readonly layerIndex: Int16Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly age: Float32Array;
  readonly lifetime: Float32Array;
  readonly rotation: Float32Array;
  readonly angularVel: Float32Array;
  readonly size: Float32Array;
  readonly alpha: Float32Array;
  readonly r: Float32Array;
  readonly g: Float32Array;
  readonly b: Float32Array;
  readonly glow: Float32Array;
  readonly seedOffset: Float32Array;
  readonly baseSpeed: Float32Array;
  readonly progress: Float32Array;

  // Fixed-capacity per-particle trail ring buffers (zero heap allocation during stepping)
  readonly trailX: Float32Array;
  readonly trailY: Float32Array;
  readonly trailCount: Uint8Array;
  readonly trailHead: Uint8Array;

  private freeList: Int32Array;
  private freeTop: number;

  constructor(capacity: number) {
    this.capacity = Math.max(64, capacity | 0);
    this.alive = new Uint8Array(this.capacity);
    this.layerIndex = new Int16Array(this.capacity);
    this.x = new Float32Array(this.capacity);
    this.y = new Float32Array(this.capacity);
    this.vx = new Float32Array(this.capacity);
    this.vy = new Float32Array(this.capacity);
    this.age = new Float32Array(this.capacity);
    this.lifetime = new Float32Array(this.capacity);
    this.rotation = new Float32Array(this.capacity);
    this.angularVel = new Float32Array(this.capacity);
    this.size = new Float32Array(this.capacity);
    this.alpha = new Float32Array(this.capacity);
    this.r = new Float32Array(this.capacity);
    this.g = new Float32Array(this.capacity);
    this.b = new Float32Array(this.capacity);
    this.glow = new Float32Array(this.capacity);
    this.seedOffset = new Float32Array(this.capacity);
    this.baseSpeed = new Float32Array(this.capacity);
    this.progress = new Float32Array(this.capacity);

    this.trailX = new Float32Array(this.capacity * MAX_TRAIL_POINTS);
    this.trailY = new Float32Array(this.capacity * MAX_TRAIL_POINTS);
    this.trailCount = new Uint8Array(this.capacity);
    this.trailHead = new Uint8Array(this.capacity);

    this.freeList = new Int32Array(this.capacity);
    this.freeTop = 0;
    this.reset();
  }

  allocate(): number {
    if (this.freeTop <= 0) return -1;
    const idx = this.freeList[--this.freeTop];
    this.alive[idx] = 1;
    this.trailCount[idx] = 0;
    this.trailHead[idx] = 0;
    this.progress[idx] = 0;
    this.activeCount++;
    return idx;
  }

  pushTrailPoint(idx: number, px: number, py: number, maxLen: number): void {
    const cap = Math.min(MAX_TRAIL_POINTS, Math.max(0, maxLen | 0));
    if (cap <= 0) return;
    const head = this.trailHead[idx] % MAX_TRAIL_POINTS;
    const base = idx * MAX_TRAIL_POINTS;
    this.trailX[base + head] = px;
    this.trailY[base + head] = py;
    this.trailHead[idx] = (head + 1) % MAX_TRAIL_POINTS;
    if (this.trailCount[idx] < cap) {
      this.trailCount[idx]++;
    } else if (this.trailCount[idx] > cap) {
      this.trailCount[idx] = cap;
    }
  }

  release(idx: number): void {
    if (this.alive[idx] === 0) return;
    this.alive[idx] = 0;
    this.trailCount[idx] = 0;
    this.freeList[this.freeTop++] = idx;
    this.activeCount--;
  }

  reset(): void {
    this.alive.fill(0);
    this.trailCount.fill(0);
    this.trailHead.fill(0);
    this.activeCount = 0;
    this.freeTop = this.capacity;
    for (let i = 0; i < this.capacity; i++) {
      this.freeList[i] = this.capacity - 1 - i;
    }
  }
}
