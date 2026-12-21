import type { SceneAudio } from '../schema/projectSchema.js';

export interface RuntimeAudioDebugState {
  muted: boolean;
  lastBgmUrl: string | null;
  lastSfxUrl: string | null;
  bgmPlayCount: number;
  sfxPlayCount: number;
  events: string[];
}

export const DEFAULT_SFX_URLS: Record<string, string> = {
  coin: '/builtin-audio/sfx_coin.wav',
  collect: '/builtin-audio/sfx_coin.wav',
  jump: '/builtin-audio/sfx_jump.wav',
  hit: '/builtin-audio/sfx_hit.wav',
  damage: '/builtin-audio/sfx_hit.wav',
  attack: '/builtin-audio/sfx_click.wav',
  enemy_defeat: '/builtin-audio/sfx_coin.wav',
  boss_defeat: '/builtin-audio/sfx_win.wav',
  win: '/builtin-audio/sfx_win.wav',
  portal: '/builtin-audio/sfx_portal.wav',
  click: '/builtin-audio/sfx_click.wav',
  npc: '/builtin-audio/sfx_click.wav',
};

export class RuntimeAudioManager {
  private bgmEl: HTMLAudioElement | null = null;
  private muted = false;
  private lastBgmUrl: string | null = null;
  private lastSfxUrl: string | null = null;
  private bgmPlayCount = 0;
  private sfxPlayCount = 0;
  private events: string[] = [];

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.bgmEl) {
      this.bgmEl.muted = muted;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  playBgm(url: string | undefined, volume = 0.35, loop = true): void {
    if (!url) return;
    if (this.lastBgmUrl === url && this.bgmEl) return;
    this.stopBgm();
    this.lastBgmUrl = url;
    this.bgmPlayCount += 1;
    this.pushEvent(`bgm:${url}`);
    try {
      const el = new Audio(url);
      el.loop = loop;
      el.volume = Math.max(0, Math.min(1, volume));
      el.muted = this.muted;
      this.bgmEl = el;
      void el.play().catch(() => {
        // Autoplay policy or headless environment: ignore silently
      });
    } catch {
      this.bgmEl = null;
    }
  }

  stopBgm(): void {
    if (this.bgmEl) {
      try {
        this.bgmEl.pause();
        this.bgmEl.currentTime = 0;
      } catch {
        // ignore
      }
      this.bgmEl = null;
    }
    this.lastBgmUrl = null;
  }

  playSfx(url: string | undefined, volume = 0.45): void {
    if (!url || this.muted) return;
    this.lastSfxUrl = url;
    this.sfxPlayCount += 1;
    this.pushEvent(`sfx:${url}`);
    try {
      const el = new Audio(url);
      el.volume = Math.max(0, Math.min(1, volume));
      void el.play().catch(() => {
        // ignore in headless/muted environments
      });
    } catch {
      // ignore
    }
  }

  playEventSfx(sceneAudio: SceneAudio | undefined, eventKey: string, assetPrefix = ''): void {
    const customUrl = sceneAudio?.sfxMap?.[eventKey];
    let resolved = customUrl || DEFAULT_SFX_URLS[eventKey];
    if (!resolved) return;
    if (assetPrefix && resolved.startsWith('/builtin-audio/')) {
      const file = resolved.split('/').pop() || '';
      resolved = `${assetPrefix.replace(/\/$/, '')}/${file}`;
    }
    this.playSfx(resolved);
  }

  getDebugState(): RuntimeAudioDebugState {
    return {
      muted: this.muted,
      lastBgmUrl: this.lastBgmUrl,
      lastSfxUrl: this.lastSfxUrl,
      bgmPlayCount: this.bgmPlayCount,
      sfxPlayCount: this.sfxPlayCount,
      events: [...this.events],
    };
  }

  private pushEvent(ev: string): void {
    this.events.push(ev);
    if (this.events.length > 24) this.events.shift();
  }
}
