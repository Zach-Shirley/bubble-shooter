// All sound is synthesised with Web Audio: no audio files.
// Music: an original, bouncy bubble-pop tune in F major with a plucky bass.

let ctx: AudioContext | null = null;
let master: GainNode, sfxBus: GainNode, musicBus: GainNode, verb: ConvolverNode;
const KEY = 'bubble-shooter';
const prefs = { music: localStorage.getItem(`${KEY}.music`) !== '0', sfx: localStorage.getItem(`${KEY}.sfx`) !== '0' };
const MUSIC_VOL = 0.32;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.85; master.connect(ctx.destination);
  verb = ctx.createConvolver();
  const len = ctx.sampleRate * 2.5, buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5); }
  verb.buffer = buf;
  const wet = ctx.createGain(); wet.gain.value = 0.4; verb.connect(wet).connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = prefs.sfx ? 0.8 : 0; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = prefs.music ? MUSIC_VOL : 0; musicBus.connect(master); musicBus.connect(verb);
  return ctx;
}
export function unlock() {
  const c = ensure();
  if (c && c.state === 'suspended') c.resume();
  if (c && !timer) startMusic();
}
export const getPrefs = () => ({ ...prefs });
export function setMusic(on: boolean) {
  prefs.music = on; localStorage.setItem(`${KEY}.music`, on ? '1' : '0');
  if (ctx) musicBus.gain.setTargetAtTime(on ? MUSIC_VOL : 0, ctx.currentTime, 0.1);
}
export function setSfx(on: boolean) {
  prefs.sfx = on; localStorage.setItem(`${KEY}.sfx`, on ? '1' : '0');
  if (ctx) sfxBus.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.05);
}

const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);
function tone(bus: AudioNode, t: number, f: number, vol: number, dur: number, type: OscillatorType = 'sine', f2?: number) {
  const c = ctx!;
  const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.05);
}
// music-box tine: sine plus a bright, fast-decaying overtone
function tine(bus: AudioNode, t: number, f: number, vol: number) {
  tone(bus, t, f, vol, 1.4, 'sine');
  tone(bus, t, f * 4.02, vol * 0.25, 0.25, 'sine');
}
function noiseHit(t: number, vol: number, dur: number, freq: number) {
  const c = ctx!;
  const b = c.createBuffer(1, c.sampleRate * dur, c.sampleRate);
  const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = c.createBufferSource(); n.buffer = b;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq;
  const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(f).connect(g).connect(sfxBus); n.start(t);
}


export type Sfx = 'fire' | 'stick' | 'pop' | 'drop' | 'bomb' | 'push' | 'clear' | 'over' | 'swap' | 'click' | 'warn' | 'full' | 'power';
export function sfx(kind: Sfx, x = 0) {
  const c = ensure(); if (!c || !prefs.sfx) return;
  const t = c.currentTime + 0.005;
  switch (kind) {
    case 'fire': tone(sfxBus, t, 520, 0.04, 0.12, 'sine', 900); break;
    case 'stick': tone(sfxBus, t, 260, 0.05, 0.08, 'triangle', 200); break;
    case 'pop': tone(sfxBus, t, mtof(72 + Math.min(14, x)), 0.06, 0.09, 'sine', mtof(84 + Math.min(14, x))); noiseHit(t, 0.02, 0.03, 5000); break;
    case 'drop': tone(sfxBus, t, mtof(79 - Math.min(10, x)), 0.035, 0.18, 'triangle', mtof(67 - Math.min(10, x))); break;
    case 'bomb': noiseHit(t, 0.2, 0.5, 300); tone(sfxBus, t, 120, 0.15, 0.5, 'sine', 40); break;
    case 'push': tone(sfxBus, t, 90, 0.1, 0.4, 'sawtooth', 60); noiseHit(t, 0.06, 0.3, 200); break;
    case 'warn': tone(sfxBus, t, mtof(76), 0.04, 0.1, 'square'); break;
    case 'clear': [77, 81, 84, 89, 93].forEach((m, i) => tine(sfxBus, t + i * 0.08, mtof(m), 0.07)); break;
    case 'over': [72, 69, 65, 60].forEach((m, i) => tone(sfxBus, t + i * 0.2, mtof(m), 0.07, 0.3, 'triangle')); break;
    case 'swap': tone(sfxBus, t, mtof(79), 0.04, 0.05, 'sine'); tone(sfxBus, t + 0.05, mtof(84), 0.04, 0.05, 'sine'); break;
    case 'full': tine(sfxBus, t, mtof(84), 0.05); tine(sfxBus, t + 0.09, mtof(91), 0.05); break;
    case 'power': tone(sfxBus, t, mtof(60), 0.08, 0.35, 'triangle', mtof(79)); noiseHit(t, 0.05, 0.25, 1800); break;
    case 'click': tone(sfxBus, t, mtof(84), 0.04, 0.06, 'square'); break;
  }
}

// ---- music: F major, eighth notes at 116 BPM ----
let timer = 0, step = 0, next = 0, playing = false;
const BPM = 116;
export function setPlaying(on: boolean) { playing = on; }
function pluck(t: number, f: number, vol: number) { tone(musicBus, t, f, vol, 0.2, 'triangle'); }
function bubble(t: number, f: number, vol: number) { tone(musicBus, t, f, vol, 0.18, 'sine', f * 1.5); }
// F – Dm – Bb – C
const ROOTS = [41, 38, 46, 48];
const MEL = [[77, -1, 81, -1, 84, 81, -1, 77], [74, -1, 77, -1, 81, -1, 79, 77], [74, -1, 77, 82, -1, 81, 77, -1], [76, 79, -1, 84, -1, 79, 76, 72]];
function scheduleStep(t: number, s: number) {
  const bar = Math.floor(s / 8) % 4, pos = s % 8, cyc = Math.floor(s / 32);
  const r = ROOTS[bar];
  if (pos % 2 === 0) pluck(t, mtof(r - 12 + (pos === 4 ? 7 : 0)), 0.09);
  if (pos === 2 || pos === 6) { for (const iv of [12, 16, 19]) tone(musicBus, t, mtof(r + iv + (bar === 1 && iv === 16 ? -1 : 0)), 0.014, 0.14, 'triangle'); }
  const n = MEL[bar][pos];
  if (n > 0 && (playing || cyc % 2 === 1)) bubble(t, mtof(n), 0.035);
  if (playing && pos % 2 === 1) noiseHit(t, 0.01, 0.03, 8000);
}
function startMusic() {
  const c = ctx!;
  next = c.currentTime + 0.1;
  timer = window.setInterval(() => {
    if (c.state !== 'running') return;
    while (next < c.currentTime + 0.25) { scheduleStep(next, step++); next += 60 / BPM / 2; }
  }, 40);
}
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend(); else { ctx.resume(); next = ctx.currentTime + 0.1; }
});
