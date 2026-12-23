export class TimelineController {
  time = 0;
  duration: number;
  loop: boolean;
  playing = true;
  playbackSpeed = 1.0;

  constructor(duration = 2.0, loop = true) {
    this.duration = Math.max(0.1, duration);
    this.loop = loop;
  }

  play(): void {
    this.playing = true;
  }

  pause(): void {
    this.playing = false;
  }

  stop(): void {
    this.playing = false;
    this.time = 0;
  }

  restart(): void {
    this.time = 0;
    this.playing = true;
  }

  advance(dt: number): { wrapped: boolean; finished: boolean; effectiveDt: number } {
    if (!this.playing) return { wrapped: false, finished: false, effectiveDt: 0 };
    const effectiveDt = Math.max(0, dt) * this.playbackSpeed;
    this.time += effectiveDt;
    if (this.time >= this.duration) {
      if (this.loop) {
        this.time = this.time % this.duration;
        return { wrapped: true, finished: false, effectiveDt };
      }
      this.time = this.duration;
      this.playing = false;
      return { wrapped: false, finished: true, effectiveDt };
    }
    return { wrapped: false, finished: false, effectiveDt };
  }
}
