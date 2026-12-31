import './style.css';
import { BOMB, Board, R, ROW_H, WIDTH, bestShot, type ShotResult } from './engine';
import { JAR, POWERS, type Power } from './powers';
import { FIRST_TIPS, TIPS, Tips, type Tip } from './tips';
import { getPrefs, setMusic, setPlaying, setSfx, sfx, unlock } from './audio';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const cv = $<HTMLCanvasElement>('scene');
const g = cv.getContext('2d')!;
const KEY = 'bubble-shooter';
const best = {
  get score() { return Number(localStorage.getItem(`${KEY}.best`) || 0); }, set score(v: number) { localStorage.setItem(`${KEY}.best`, String(v)); },
  get level() { return Number(localStorage.getItem(`${KEY}.bestLevel`) || 0); }, set level(v: number) { localStorage.setItem(`${KEY}.bestLevel`, String(v)); },
};

// anyone with a score from before the tips existed already knows the game
const tips = new Tips((() => { try { const v = JSON.parse(localStorage.getItem(`${KEY}.tips`) || 'null'); return Array.isArray(v) ? v : best.score ? [...FIRST_TIPS] : []; } catch { return []; } })());
const mouse = !matchMedia('(pointer: coarse)').matches;
let tip: Tip | 'say' | null = null, tipShots = 0;   // the tip on screen, and the shot it came up on

/** The run in progress, kept after every shot, so closing the page never loses it. */
const run = {
  save() { try { localStorage.setItem(`${KEY}.run`, JSON.stringify({ total: totalScore, board: board.save() })); } catch { /* storage full or blocked: play on */ } },
  load(): { total: number; board: Board } | null {
    try { const v = JSON.parse(localStorage.getItem(`${KEY}.run`) || 'null'), b = Board.load(v?.board); return b && Number.isInteger(v.total) && v.total >= 0 ? { total: v.total, board: b } : null; } catch { return null; }
  },
  clear() { localStorage.removeItem(`${KEY}.run`); },
};

type State = 'menu' | 'play' | 'paused' | 'over';
let state = 'menu' as State;
let board = new Board(11, 1);
let demo = true;
let totalScore = 0;          // score carried across levels
let angle = 0, aimKey = 0;
let shot: { path: { x: number; y: number }[]; seg: number; x: number; y: number; c: number; power: Power | null; row: number; col: number } | null = null;
let W = 0, H = 0, dpr = 1, K = 20, ox = 0, oy = 0, clock = 0, last = performance.now(), demoWait = 0, shake = 0;
const pops: { x: number; y: number; c: number; t: number }[] = [];
const falls: { x: number; y: number; vy: number; vx: number; c: number }[] = [];
const motes: { x: number; y: number; c: number; t: number }[] = [];   // popped colour on its way to a jar
let slide = 0;               // the bubbles glide to their new place when a row comes or goes
const texts: { x: number; y: number; s: string; t: number }[] = [];
const WORLD_H = () => board.shooter().y + 2.2;

let jarsBelow = false;       // the jars stand beside the board, or in a row under it on a tall phone
function resize() {
  dpr = Math.min(2, devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr; cv.style.width = `${W}px`; cv.style.height = `${H}px`;
  const top = 62; let foot = 8;
  const size = () => { K = Math.min((W - 16) / (WIDTH + 1), (H - top - foot) / WORLD_H()); ox = (W - WIDTH * K) / 2; };
  size(); jarsBelow = !demo && ox < 84;
  if (jarsBelow) { foot = 134; size(); }   // room for the jars and one tip
  oy = top + Math.max(0, (H - top - foot - WORLD_H() * K) / 2);
}
/** Where each jar stands. */
function jarAt(i: number) {
  const n = board.colors;
  if (jarsBelow) { const step = Math.min(66, (W - 12) / n), r = Math.min(23, step / 2 - 5); return { x: W / 2 + (i - (n - 1) / 2) * step, y: sy(WORLD_H()) + 34, r }; }
  const step = Math.min(76, (H - 80) / n), r = Math.min(26, step / 2 - 10);
  return { x: ox - 48, y: sy(WORLD_H()) - 14 - (n - 0.5 - i) * step, r };
}
function jarUnder(px: number, py: number) { for (let i = 0; i < board.colors; i++) { const j = jarAt(i); if (Math.hypot(px - j.x, py - j.y - 4) < j.r + 9) return i; } return -1; }
/** Say one line where the tips go. */
function say(text: string) { tip = 'say'; tipShots = board.shots; $('tip').hidden = false; $('tip').textContent = text; placeTip(); }
/** Tap a jar: a full one goes in the shooter, any other says what it will do. */
function useJar(i: number) {
  if (shot || i >= board.colors) return;
  const p = POWERS[i];
  if (board.load(i as Power)) { sfx('swap'); if (board.loaded != null) say(`${p.name}: ${p.does}.`); else { tip = null; $('tip').hidden = true; } run.save(); }
  else { const n = JAR - board.jars[i]; say(`${p.name}: ${p.does}. ${n} more ${p.colour} to fill it.`); }
}
/** Beside the board where there's room, otherwise just under it. */
function placeTip() {
  const el = $('tip'), right = ox + WIDTH * K + 22, beside = W - right > 180;
  el.classList.toggle('beside', beside);
  el.style.left = beside ? `${right}px` : ''; el.style.maxWidth = beside ? `${Math.min(260, W - right - 14)}px` : '';
  el.style.top = beside ? `${sy(board.dangerY) - 40}px` : `${Math.min(sy(WORLD_H()) + (jarsBelow ? 80 : 12), H - 52)}px`;
}
function showTip(last?: ShotResult) {
  if (demo) return;
  const t = tips.next({ shots: board.shots + (board.level - 1) * 99, missed: !!last && !last.popped.length, dropped: last?.dropped.length ?? 0, nearLine: board.lowestRow() >= 15 - 3, bomb: board.current === BOMB || board.next === BOMB, popped: !!last?.popped.length, lastRow: !!last?.pushed && !board.rowsLeft, full: board.jars.flatMap((n, i) => (n >= JAR ? [i] : [])) });
  if (t) { tip = t; tipShots = board.shots; localStorage.setItem(`${KEY}.tips`, JSON.stringify(tips.seen)); }
  else if (tip && (board.shots - tipShots >= 2 || board.shots < tipShots)) tip = null;   // each stays for two shots
  $('tip').hidden = !tip; if (tip !== 'say') $('tip').textContent = tip ? (mouse ? TIPS[tip].replace('let go', 'click').replace('Tap', 'Click') : TIPS[tip]) : '';
  if (tip) placeTip();
}
addEventListener('resize', () => { resize(); if (tip) placeTip(); }); resize();
const sx = (x: number) => ox + x * K, sy = (y: number) => oy + y * K;

// ---------- drawing ----------
const COLORS = ['#ff5f8f', '#ffd166', '#5ad1ff', '#6fe39a', '#b48cff', '#ff9a4d'];
const DARK = ['#c23a68', '#d9a530', '#2a9fd0', '#3aae69', '#8058d6', '#d06a20'];
function symbol(i: number, x: number, y: number, r: number) {
  // a small shape inside each colour, so colours can be told apart without colour
  g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath();
  if (i === 0) { g.moveTo(x, y + r * 0.35); g.bezierCurveTo(x - r * 0.6, y - r * 0.05, x - r * 0.3, y - r * 0.5, x, y - r * 0.2); g.bezierCurveTo(x + r * 0.3, y - r * 0.5, x + r * 0.6, y - r * 0.05, x, y + r * 0.35); }
  else if (i === 1) { for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * 0.18 : r * 0.42; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } }
  else if (i === 2) { g.moveTo(x, y - r * 0.42); g.quadraticCurveTo(x + r * 0.38, y + r * 0.05, x, y + r * 0.32); g.quadraticCurveTo(x - r * 0.38, y + r * 0.05, x, y - r * 0.42); }
  else if (i === 3) { g.ellipse(x, y, r * 0.18, r * 0.4, 0.7, 0, 7); }
  else if (i === 4) { g.moveTo(x, y - r * 0.4); g.lineTo(x + r * 0.32, y); g.lineTo(x, y + r * 0.4); g.lineTo(x - r * 0.32, y); }
  else { g.arc(x, y, r * 0.24, 0, 7); }
  g.closePath(); g.fill();
}
function bubble(x: number, y: number, c: number, scale = 1, alpha = 1) {
  const r = R * K * 0.96 * scale;
  g.globalAlpha = alpha;
  if (c === BOMB) {
    g.fillStyle = '#2a2440'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.strokeStyle = '#ffb347'; g.lineWidth = Math.max(2, r * 0.12); g.beginPath(); g.arc(x, y, r * 0.86, 0, 7); g.stroke();
    g.font = `${Math.round(r * 1.1)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('💣', x, y + r * 0.05);
    g.globalAlpha = 1; return;
  }
  const grd = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.25, COLORS[c]); grd.addColorStop(1, DARK[c]);
  g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  symbol(c, x, y + r * 0.08, r);
  g.fillStyle = 'rgba(255,255,255,0.75)'; g.beginPath(); g.ellipse(x - r * 0.38, y - r * 0.45, r * 0.22, r * 0.13, -0.6, 0, 7); g.fill();
  g.globalAlpha = 1;
}
/** What a special bubble does, as a picture. */
function icon(p: Power, x: number, y: number, r: number) {
  g.save(); g.translate(x, y); g.lineCap = 'round'; g.lineJoin = 'round'; g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = Math.max(1.5, r * 0.14);
  if (p === 0) { g.beginPath(); g.ellipse(0, -r * 0.22, r * 0.38, r * 0.46, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(0, r * 0.24); g.quadraticCurveTo(r * 0.2, r * 0.45, 0, r * 0.68); g.stroke(); }
  else if (p === 1) { ['#ff4f6e', '#fff', '#3f7bff'].forEach((c, i) => { g.strokeStyle = c; g.lineWidth = r * 0.17; g.beginPath(); g.arc(0, r * 0.32, r * (0.62 - i * 0.18), Math.PI, 0); g.stroke(); }); }
  else if (p === 2) { g.fillStyle = COLORS[board.paintColour()]; g.strokeStyle = '#fff'; g.lineWidth = Math.max(1.5, r * 0.1); g.beginPath(); for (let k = 0; k <= 24; k++) { const a = k / 24 * Math.PI * 2, q = r * (0.46 + 0.15 * Math.cos(a * 6)); g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); g.fill(); g.stroke(); }
  else if (p === 3) { g.beginPath(); g.moveTo(-r * 0.6, 0); g.lineTo(r * 0.6, 0); for (const s of [-1, 1]) { g.moveTo(s * r * 0.34, -r * 0.26); g.lineTo(s * r * 0.62, 0); g.lineTo(s * r * 0.34, r * 0.26); } g.stroke(); }
  else if (p === 4) { g.beginPath(); g.moveTo(0, -r * 0.66); g.lineTo(r * 0.38, r * 0.2); g.lineTo(-r * 0.38, r * 0.2); g.closePath(); g.fill(); g.fillRect(-r * 0.2, r * 0.28, r * 0.4, r * 0.3); g.strokeStyle = DARK[4]; g.lineWidth = r * 0.1; for (const k of [-0.22, 0.02]) { g.beginPath(); g.moveTo(-r * 0.3, r * (k + 0.12)); g.lineTo(r * 0.28, r * (k - 0.04)); g.stroke(); } }
  else { g.font = `${Math.round(r * 1.1)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('💣', 0, r * 0.05); }
  g.restore();
}
function special(x: number, y: number, p: Power, r = R * K * 0.96) {
  const grd = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r); grd.addColorStop(0, COLORS[p]); grd.addColorStop(1, DARK[p]);
  g.save(); g.shadowColor = '#fff'; g.shadowBlur = 12; g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.restore();
  g.strokeStyle = '#fff'; g.lineWidth = Math.max(1.5, r * 0.1); g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
  icon(p, x, y, r);
}
function drawJars() {
  for (let i = 0; i < board.colors; i++) {
    const j = jarAt(i), part = board.jars[i] / JAR, full = part >= 1, on = board.loaded === i, r = j.r * (full && !on ? 1 + 0.05 * Math.sin(clock * 5) : 1);
    g.fillStyle = 'rgba(20, 12, 44, 0.75)'; g.beginPath(); g.arc(j.x, j.y, r, 0, 7); g.fill();
    if (full && !on) special(j.x, j.y, i as Power, r);
    else {
      if (part > 0 && !on) {
        g.save(); g.beginPath(); g.arc(j.x, j.y, r - 2, 0, 7); g.clip(); g.fillStyle = COLORS[i]; g.beginPath(); g.moveTo(j.x - r, j.y + r);
        for (let k = 0; k <= 8; k++) g.lineTo(j.x - r + k * r / 4, j.y + r - part * 2 * r + Math.sin(clock * 2.5 + k + i) * 1.5);
        g.lineTo(j.x + r, j.y + r); g.fill(); g.restore();
      }
      g.strokeStyle = on ? '#fff' : COLORS[i]; g.lineWidth = on ? 3 : 2; g.beginPath(); g.arc(j.x, j.y, r, 0, 7); g.stroke();
      if (!on) symbol(i, j.x, j.y, r * 1.1);
    }
    if (full) { g.fillStyle = '#fff'; g.font = '800 12px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(on ? 'Loaded' : POWERS[i].name, j.x, j.y + j.r + 14); }
  }
  for (const m of motes) {
    if (m.t < 0) continue;
    const j = jarAt(m.c), k = m.t * m.t; g.fillStyle = COLORS[m.c]; g.beginPath(); g.arc(m.x + (j.x - m.x) * k, m.y + (j.y - m.y) * k, Math.max(3, K * 0.28), 0, 7); g.fill();
  }
}
function draw() {
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#241b4a'); bg.addColorStop(1, '#4a2a6e');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // soft hills
  g.fillStyle = 'rgba(255,140,220,0.08)'; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 20) g.lineTo(x, H * 0.82 + Math.sin(x / 90 + 1) * 24); g.lineTo(W, H); g.fill();
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,255,255,${0.15 + 0.2 * Math.abs(Math.sin(clock * 0.8 + i))})`; g.fillRect(((i * 7919) % 1000) / 1000 * W, ((i * 104729) % 1000) / 1000 * H * 0.7, 2, 2); }
  g.save();
  if (shake > 0) g.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  // playfield
  g.fillStyle = 'rgba(20, 12, 44, 0.55)'; g.beginPath(); g.roundRect(sx(0) - 6, sy(0) - 6, WIDTH * K + 12, WORLD_H() * K + 6, 18); g.fill();
  g.fillStyle = 'rgba(255, 143, 208, 0.5)'; g.fillRect(sx(0) - 6, sy(0) - 6, WIDTH * K + 12, 5);
  // danger line
  const dy = sy(board.dangerY + R * 0.2);
  const near = board.lowestRow() >= 15 - 3;
  g.strokeStyle = near ? `rgba(255, 90, 120, ${0.6 + 0.4 * Math.sin(clock * 8)})` : 'rgba(255,255,255,0.25)'; g.lineWidth = 2; g.setLineDash([8, 8]);
  g.beginPath(); g.moveTo(sx(0), dy); g.lineTo(sx(WIDTH), dy); g.stroke(); g.setLineDash([]);
  // bubbles
  for (let r = 0; r < board.grid.length; r++) for (let c = 0; c < board.rowLen(r); c++) {
    const v = board.get(r, c); if (v == null) continue;
    const p = board.pos(r, c);
    bubble(sx(p.x), sy(p.y + slide), v);
  }
  for (const p of pops) bubble(p.x, p.y, p.c, 1 + p.t * 0.6, Math.max(0, 1 - p.t));
  for (const f of falls) bubble(f.x, f.y, f.c, 1, 0.9);
  // aim guide
  const sh = board.shooter();
  if ((state === 'play' && !shot) || demo) {
    const land = board.trace(angle);
    if (land) {
      g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 3; g.setLineDash([2, 10]); g.lineCap = 'round';
      g.beginPath(); g.moveTo(sx(land.path[0].x), sy(land.path[0].y));
      for (const p of land.path.slice(1)) g.lineTo(sx(p.x), sy(p.y));
      g.lineDashOffset = -clock * 30; g.stroke(); g.setLineDash([]);
      const lp = board.pos(land.row, land.col);
      if (board.loaded !== 4) { g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 2; g.beginPath(); g.arc(sx(lp.x), sy(lp.y), R * K * 0.9, 0, 7); g.stroke(); }
      // a special bubble shows what it would change
      if (board.loaded != null) {
        g.strokeStyle = '#fff'; g.lineWidth = Math.max(2, K * 0.14); g.globalAlpha = 0.65 + 0.35 * Math.sin(clock * 7);
        for (const [r, c] of board.affected(board.loaded, land.row, land.col, land.path)) { const q = board.pos(r, c); g.beginPath(); g.arc(sx(q.x), sy(q.y), R * K * 0.86, 0, 7); g.stroke(); }
        g.globalAlpha = 1;
      }
    }
  }
  // shooter
  g.fillStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); g.arc(sx(sh.x), sy(sh.y), R * K * 1.6, 0, 7); g.fill();
  g.save(); g.translate(sx(sh.x), sy(sh.y)); g.rotate(angle);
  g.fillStyle = '#ff8fd0'; g.beginPath(); g.roundRect(-R * K * 0.35, -R * K * 2.3, R * K * 0.7, R * K * 1.4, 6); g.fill();
  g.restore();
  if (!shot) { if (board.loaded != null) special(sx(sh.x), sy(sh.y), board.loaded); else bubble(sx(sh.x), sy(sh.y), board.current); }
  // next bubble and the row countdown
  const nx = sx(sh.x - 4.2), ny = sy(sh.y + 0.4);
  g.fillStyle = 'rgba(255,255,255,0.6)'; g.font = `700 ${Math.max(10, K * 0.55)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillText('NEXT', nx, ny - R * K * 1.25);
  const beat = 0.5 + 0.5 * Math.sin(clock * 6);   // the thing a tip is about pulses
  if (tip === 'swap') { g.strokeStyle = `rgba(255, 240, 160, ${0.4 + 0.6 * beat})`; g.lineWidth = 3; g.beginPath(); g.arc(nx, ny, R * K * 1.05, 0, 7); g.stroke(); }
  bubble(nx, ny, board.next, 0.8);
  const dots = board.rowsLeft ? board.missesToPush : 0, left = board.missLeft;
  if (!dots) { g.fillStyle = tip === 'last' ? `rgba(255, 240, 160, ${0.6 + 0.4 * beat})` : 'rgba(255,255,255,0.6)'; g.font = `700 ${Math.max(11, K * 0.55)}px system-ui, sans-serif`; g.textAlign = 'left'; g.fillText('No more rows', sx(sh.x + 2.6), sy(sh.y + 0.5)); }
  for (let i = 0; i < dots; i++) {
    g.fillStyle = i < left ? 'rgba(255,255,255,0.7)' : 'rgba(255,90,120,0.8)';
    g.beginPath(); g.arc(sx(sh.x + 3) + i * K * 0.7, sy(sh.y + 0.3), K * (tip === 'miss' ? 0.2 + 0.1 * beat : 0.2), 0, 7); g.fill();
  }
  if (shot) { if (shot.power != null) special(sx(shot.x), sy(shot.y), shot.power); else bubble(sx(shot.x), sy(shot.y), shot.c); }
  if (!demo) drawJars();
  for (const t of texts) {
    g.globalAlpha = Math.max(0, 1 - t.t); g.fillStyle = '#fff'; g.font = `900 ${Math.max(14, K * 0.9)}px system-ui, sans-serif`; g.textAlign = 'center';
    g.fillText(t.s, t.x, t.y - t.t * 30); g.globalAlpha = 1;
  }
  g.restore();
}

// ---------- loop ----------
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt;
  if (slide) slide = Math.abs(slide) < 0.02 ? 0 : slide * Math.exp(-dt * 14);
  for (const m of motes) m.t += dt * 1.8;
  for (let i = motes.length - 1; i >= 0; i--) if (motes[i].t >= 1) motes.splice(i, 1);
  if (shake > 0) shake = Math.max(0, shake - dt * 40);
  for (const p of pops) p.t += dt * 3.5;
  while (pops.length && pops[0].t >= 1) pops.shift();
  for (const f of falls) { f.vy += 1600 * dt * K / 30; f.y += f.vy * dt; f.x += f.vx * dt; }
  for (let i = falls.length - 1; i >= 0; i--) if (falls[i].y > H + 60) falls.splice(i, 1);
  for (const t of texts) t.t += dt * 0.9;
  while (texts.length && texts[0].t >= 1) texts.shift();
  if (state === 'play' || demo) {
    if (state === 'play' && aimKey) angle = Math.max(-1.4, Math.min(1.4, angle + aimKey * dt * 1.4));
    if (shot) moveShot(dt);
    else if (demo) { demoWait -= dt; const target = bestShot(board, 41); angle += (target - angle) * Math.min(1, dt * 4); if (demoWait <= 0) { fire(); demoWait = 1.1; } }
  }
  draw();
  requestAnimationFrame(frame);
}
function fire() {
  if (shot || board.over) return;
  const land = board.trace(angle); if (!land) return;
  const sh = board.shooter();
  shot = { path: land.path, seg: 0, x: sh.x, y: sh.y, c: board.current, power: board.loaded, row: land.row, col: land.col };
  if (!demo) sfx('fire');
}
function moveShot(dt: number) {
  if (!shot) return;
  let dist = 34 * dt;
  while (dist > 0 && shot) {
    const tgt = shot.path[shot.seg + 1];
    if (!tgt) { land(); return; }
    const dx = tgt.x - shot.x, dy = tgt.y - shot.y, d = Math.hypot(dx, dy);
    if (d <= dist) { shot.x = tgt.x; shot.y = tgt.y; shot.seg++; dist -= d; }
    else { shot.x += dx / d * dist; shot.y += dy / d * dist; dist = 0; }
  }
}
function land() {
  if (!shot) return;
  const { row, col, path } = shot; shot = null;
  const before = [...board.jars], res = board.place(row, col, path);
  if (!demo && board.jars.some((n, i) => n >= JAR && before[i] < JAR)) setTimeout(() => sfx('full'), 450);
  handle(res);
  if (!demo && state === 'play') { if (score() > best.score) best.score = score(); if (board.level > best.level) best.level = board.level; run.save(); }
}
function handle(res: ShotResult) {
  const quiet = demo;
  slide = res.pushed ? -ROW_H : res.lifted ? ROW_H : 0;
  if (!quiet) [...res.popped, ...res.dropped].slice(0, 30).forEach((p, i) => { if (p.c < 6) { const q = board.pos(p.row, p.col); motes.push({ x: sx(q.x), y: sy(q.y), c: p.c, t: -i * 0.03 }); } });
  res.painted.forEach((p, i) => { const q = board.pos(p.row, p.col); pops.push({ x: sx(q.x), y: sy(q.y), c: p.c, t: -i * 0.03 }); });
  if (res.power != null && !quiet) sfx(res.power === 5 ? 'bomb' : 'power');
  if (res.power === 5) shake = 10;
  if (!res.popped.length && !res.painted.length) { if (!quiet) sfx('stick'); }
  // a lifted board has already moved up, so its old top row is drawn half a bubble across
  const was = (p: { row: number; col: number }) => { const q = board.pos(p.row, p.col); return res.lifted ? { x: R + p.col * 2 * R + (board.shifted(0) ? 0 : R), y: R } : q; };
  res.popped.forEach((p, i) => { const q = was(p); pops.push({ x: sx(q.x), y: sy(q.y), c: p.c, t: -i * 0.04 }); if (!quiet) setTimeout(() => sfx('pop', i), i * 35); });
  if (res.popped.some(p => p.c === BOMB) && !quiet) { sfx('bomb'); shake = 10; }
  res.dropped.forEach((p, i) => { const q = board.pos(p.row, p.col); falls.push({ x: sx(q.x), y: sy(q.y), vy: -60 - Math.random() * 80, vx: (Math.random() - 0.5) * 80, c: p.c }); if (!quiet && i < 8) setTimeout(() => sfx('drop', i), 120 + i * 40); });
  if (res.points && !quiet) { const q = board.pos(res.row, res.col); texts.push({ x: sx(q.x), y: sy(q.y), s: `+${res.points}`, t: 0 }); }
  if (res.pushed) { if (!quiet) sfx('push'); shake = Math.max(shake, 6); }
  else if (!res.popped.length && res.power == null && board.missLeft === 1 && !quiet) sfx('warn');
  if (demo) { if (res.over || res.cleared) board = new Board((Math.random() * 1e9) | 0, 1 + Math.floor(Math.random() * 3)); return; }
  hud();
  if (res.cleared) {
    const bonus = 500 + board.level * 250;
    totalScore += board.score + bonus;
    sfx('clear'); banner(`Board clear! +${bonus}`);
    const lv = board.level + 1, jars = board.jars, had = board.colors;
    board = new Board((Math.random() * 1e9) | 0, lv); board.jars = jars; motes.length = 0; resize();   // what you saved up comes along
    setTimeout(() => banner(`Level ${lv}`), 1500);
    hud(); showTip();
    if (board.colors > had) { const p = POWERS[had]; say(`New colour, new jar: the ${p.colour} one makes a ${p.name}. It ${p.does}.`); }
  } else if (res.over) gameOver();
  else showTip(res);
}
let bestBefore = 0;          // the high score when this run began, to say "new high score" at the end
const score = () => totalScore + board.score;
function hud() { $('h-score').textContent = score().toLocaleString(); $('h-level').textContent = String(board.level); }
function banner(text: string) { const b = $('banner'); b.textContent = text; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }

// ---------- states ----------
function start(saved: { total: number; board: Board } | null = null) {
  bestBefore = saved ? Number(localStorage.getItem(`${KEY}.before`) || 0) : best.score;
  if (!saved) localStorage.setItem(`${KEY}.before`, String(bestBefore));
  demo = false; totalScore = saved?.total ?? 0; board = saved?.board ?? new Board((Math.random() * 1e9) | 0, 1); shot = null; angle = 0;
  pops.length = 0; falls.length = 0; texts.length = 0; motes.length = 0; slide = 0; resize();
  state = 'play'; hideAll(); $('hud').hidden = false; setPlaying(true); hud();
  banner(`Level ${board.level}`); tip = null; showTip(); run.save();
}
function gameOver() {
  state = 'over'; setPlaying(false); sfx('over'); tip = null; $('tip').hidden = true;
  const s = score(), prev = bestBefore, rec = s > prev;
  run.clear();
  if (rec) best.score = s;
  if (board.level > best.level) best.level = board.level;
  setTimeout(() => {
    $('end-title').textContent = rec ? 'New high score!' : 'Game over';
    $('end-score').textContent = s.toLocaleString();
    $('end-text').textContent = `You reached level ${board.level}. ` + (rec ? (prev ? `Beat your old best of ${prev.toLocaleString()}!` : 'Your first high score!') : prev ? `High score ${prev.toLocaleString()}.` : 'Tip: join 3 of a colour, and bank shots off the walls.');
    $('hud').hidden = true; show('end');
  }, 900);
}
function saveRun() { if (demo) return; const s = score(); if (s > best.score) best.score = s; if (board.level > best.level) best.level = board.level; }
function pause() { if (state !== 'play') return; state = 'paused'; setPlaying(false); show('paused'); (document.activeElement as HTMLElement | null)?.blur(); }
function resume() { if (state !== 'paused') return; state = 'play'; hideAll(); setPlaying(true); last = performance.now(); }
const OVERLAYS = ['menu', 'how', 'paused', 'end'];
function show(id: string) { for (const o of OVERLAYS) $(o).hidden = o !== id; $(id).querySelector<HTMLElement>('.btn.primary')?.focus({ preventScroll: true }); }
function hideAll() { for (const o of OVERLAYS) $(o).hidden = true; }
function syncToggles() { const p = getPrefs(); $('music-btn').setAttribute('aria-pressed', String(p.music)); $('sfx-btn').setAttribute('aria-pressed', String(p.sfx)); }
function openMenu() {
  state = 'menu'; demo = true; tip = null; $('tip').hidden = true; setPlaying(false); shot = null;
  board = new Board((Math.random() * 1e9) | 0, 2); resize();
  const kept = run.load();
  $('continue').hidden = !kept; $('play').classList.toggle('primary', !kept); $('play').textContent = kept ? 'New game' : 'Play';
  if (kept) $('continue').textContent = `Continue: level ${kept.board.level}, ${(kept.total + kept.board.score).toLocaleString()} points`;
  $('hud').hidden = true;
  $('records').textContent = best.score ? `High score ${best.score.toLocaleString()} · best level ${best.level}` : '';
  syncToggles(); show('menu');
}

const click = (id: string, fn: () => void) => $(id).addEventListener('click', () => { unlock(); sfx('click'); fn(); });
click('play', () => start());
click('continue', () => start(run.load()));
click('how-btn', () => show('how'));
click('how-close', openMenu);
click('pause', pause);
click('resume', resume);
click('restart', () => { saveRun(); start(); });
click('quit', () => { saveRun(); openMenu(); });
click('end-primary', () => start());
click('end-secondary', openMenu);
click('music-btn', () => { setMusic(!getPrefs().music); syncToggles(); });
click('sfx-btn', () => { setSfx(!getPrefs().sfx); syncToggles(); });

// pointer: aim while moving / dragging, fire on release; tap the NEXT bubble to swap
function aimAt(px: number, py: number) {
  const sh = board.shooter();
  const wx = (px - ox) / K, wy = (py - oy) / K;
  const a = Math.atan2(wx - sh.x, sh.y - wy);
  if (wy < sh.y - 0.5) angle = Math.max(-1.4, Math.min(1.4, a));
}
function onNext(px: number, py: number) { const sh = board.shooter(); return Math.hypot(px - sx(sh.x - 4.2), py - sy(sh.y + 0.4)) < K * 1.4; }
function onShooter(px: number, py: number) { const sh = board.shooter(); return Math.hypot(px - sx(sh.x), py - sy(sh.y)) < K * 1.6; }
let pressing = false;
cv.addEventListener('pointermove', e => { if (state === 'play' && (e.pointerType === 'mouse' || pressing)) aimAt(e.clientX, e.clientY); });
cv.addEventListener('pointerdown', e => {
  unlock(); if (state !== 'play') return;
  const jar = jarUnder(e.clientX, e.clientY); if (jar >= 0) return useJar(jar);
  if (board.loaded != null && onShooter(e.clientX, e.clientY)) return useJar(board.loaded);
  if (onNext(e.clientX, e.clientY) || onShooter(e.clientX, e.clientY)) { if (!shot) { board.swap(); sfx('swap'); } return; }
  pressing = true; aimAt(e.clientX, e.clientY);
});
cv.addEventListener('pointerup', e => {
  if (!pressing || state !== 'play') { pressing = false; return; }
  pressing = false; aimAt(e.clientX, e.clientY); fire();
});
cv.addEventListener('pointercancel', () => { pressing = false; });
addEventListener('keydown', e => {
  unlock();
  if (e.code === 'Escape' || e.code === 'KeyP') { if (state === 'play') return pause(); if (state === 'paused') return resume(); if (!$('how').hidden) return openMenu(); }
  if (state !== 'play') { if (state === 'over' && e.code === 'Enter' && !$('end').hidden && document.activeElement === document.body) start(); return; }
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') { aimKey = -1; e.preventDefault(); }
  if (e.code === 'ArrowRight' || e.code === 'KeyD') { aimKey = 1; e.preventDefault(); }
  if ((e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') && !e.repeat) { e.preventDefault(); fire(); }
  if (/^Digit[1-6]$/.test(e.code) && !e.repeat) useJar(+e.code[5] - 1);
  if ((e.code === 'KeyX' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat && !shot) { board.swap(); sfx('swap'); }
});
addEventListener('keyup', e => { if ((e.code === 'ArrowLeft' || e.code === 'KeyA') && aimKey < 0) aimKey = 0; if ((e.code === 'ArrowRight' || e.code === 'KeyD') && aimKey > 0) aimKey = 0; });
addEventListener('blur', () => { aimKey = 0; pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
(window as unknown as Record<string, unknown>).__bubbles = { get state() { return state; }, get board() { return board; }, get angle() { return angle; }, get shot() { return shot; }, get layout() { return { K, ox, oy }; }, bestShot: () => bestShot(board), score };

openMenu();
requestAnimationFrame(frame);
