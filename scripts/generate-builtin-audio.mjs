import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve('public', 'builtin-audio');
fs.mkdirSync(outDir, { recursive: true });

const SAMPLE_RATE = 22050;

function writeWav(fileName, samples) {
  const numSamples = samples.length;
  const buf = Buffer.alloc(44 + numSamples * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + numSamples * 2, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(numSamples * 2, 40);
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  fs.writeFileSync(path.join(outDir, fileName), buf);
}

function synth(durationSec, fn) {
  const len = Math.floor(SAMPLE_RATE * durationSec);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    out[i] = fn(t, durationSec);
  }
  return out;
}

// 1. Coin pickup (bright two-tone chime)
writeWav('sfx_coin.wav', synth(0.22, (t, d) => {
  const freq = t < 0.08 ? 880 : 1318.5;
  const env = Math.max(0, 1 - t / d);
  return Math.sin(2 * Math.PI * freq * t) * env * 0.45;
}));

// 2. Jump (rising sweep)
writeWav('sfx_jump.wav', synth(0.2, (t, d) => {
  const freq = 220 + (t / d) * 440;
  const env = Math.max(0, 1 - t / d);
  return Math.sin(2 * Math.PI * freq * t) * env * 0.38;
}));

// 3. Hit / Damage (low crunch)
writeWav('sfx_hit.wav', synth(0.18, (t, d) => {
  const env = Math.max(0, 1 - t / d);
  const wave = Math.sign(Math.sin(2 * Math.PI * 110 * t));
  const noise = Math.sin(t * 9876) * 0.3;
  return (wave * 0.5 + noise) * env * 0.4;
}));

// 4. Win fanfare (C-E-G-C arpeggio)
writeWav('sfx_win.wav', synth(0.65, (t, d) => {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  const idx = Math.min(3, Math.floor((t / d) * 4));
  const env = Math.max(0, 1 - (t / d) * 0.7);
  return (Math.sin(2 * Math.PI * notes[idx] * t) + 0.3 * Math.sin(4 * Math.PI * notes[idx] * t)) * env * 0.32;
}));

// 5. Portal warp (shimmer sweep)
writeWav('sfx_portal.wav', synth(0.42, (t, d) => {
  const env = Math.sin((t / d) * Math.PI);
  const f = 320 + Math.sin(t * 26) * 140 + (t / d) * 260;
  return Math.sin(2 * Math.PI * f * t) * env * 0.35;
}));

// 6. UI Click
writeWav('sfx_click.wav', synth(0.06, (t, d) => {
  const env = Math.max(0, 1 - t / d);
  return Math.sin(2 * Math.PI * 1050 * t) * env * env * 0.35;
}));

// 7. Village BGM Loop (gentle 2.4s major melody loop)
writeWav('bgm_village_loop.wav', synth(2.4, (t) => {
  const seq = [261.63, 329.63, 392.0, 329.63, 293.66, 349.23, 392.0, 329.63];
  const step = Math.floor((t / 2.4) * seq.length) % seq.length;
  const f = seq[step];
  const bass = step < 4 ? 130.81 : 146.83;
  const localT = (t % 0.3) / 0.3;
  const env = Math.min(1, localT * 10) * Math.max(0.15, 1 - localT * 0.7);
  return (Math.sin(2 * Math.PI * f * t) * 0.22 + Math.sin(2 * Math.PI * bass * t) * 0.14) * env;
}));

// 8. Dungeon BGM Loop (moody 2.4s minor ambient loop)
writeWav('bgm_dungeon_loop.wav', synth(2.4, (t) => {
  const seq = [220.0, 261.63, 246.94, 196.0, 220.0, 174.61, 164.81, 196.0];
  const step = Math.floor((t / 2.4) * seq.length) % seq.length;
  const f = seq[step];
  const drone = Math.sin(2 * Math.PI * 110 * t) * 0.12;
  return (Math.sin(2 * Math.PI * f * t) * 0.16 + drone) * 0.75;
}));

console.log('Generated 8 CC0 WAV assets in', outDir);
