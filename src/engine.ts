// Bubble Shooter rules. Bubbles sit in a hex grid hanging from the ceiling. You fire one
// bubble at a time from the bottom; it bounces off the side walls and sticks where it lands.
// Three or more of one colour touching pop, and any bubbles left hanging from nothing fall.
// Every few shots a new row pushes in from the top. Don't let the bubbles reach the bottom line.

export const COLS = 11;          // bubbles in a full row
export const R = 1;              // bubble radius (world units)
export const ROW_H = Math.sqrt(3) * R;
export const WIDTH = COLS * 2 * R;
export const ROWS_MAX = 15;      // the danger line sits below this many rows
export const BOMB = 99;          // a bomb bubble pops everything near where it lands

export type Cell = number | null; // colour index, BOMB, or empty
export interface Landing { row: number; col: number; path: { x: number; y: number }[] }
export interface ShotResult { row: number; col: number; popped: { row: number; col: number; c: number }[]; dropped: { row: number; col: number; c: number }[]; points: number; pushed: boolean; over: boolean; cleared: boolean }

export interface SavedBoard { level: number; grid: Cell[][]; parity: number; score: number; shots: number; missLeft: number; current: number; next: number }

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export class Board {
  grid: Cell[][] = [];
  parity = 0;                  // which rows are shifted right by half a bubble
  colors: number;
  score = 0;
  shots = 0;
  level = 1;
  missesToPush: number;
  missLeft: number;
  current: number;
  next: number;
  over = false;
  private r: () => number;
  constructor(seed = Date.now(), level = 1) {
    this.r = rng(seed);
    this.level = level;
    this.colors = Math.min(6, 3 + Math.ceil(level / 2));
    this.missesToPush = Math.max(4, 8 - Math.floor(level / 2));
    this.missLeft = this.missesToPush;
    const rows = Math.min(9, 4 + level);
    for (let r = 0; r < rows; r++) this.grid.push(this.randomRow(r));
    this.current = this.pickColor(); this.next = this.pickColor();
  }
  /** Everything needed to carry on later. */
  save(): SavedBoard { return { level: this.level, grid: this.grid, parity: this.parity, score: this.score, shots: this.shots, missLeft: this.missLeft, current: this.current, next: this.next }; }
  /** A board from a save, or null if the save is damaged or already over. */
  static load(v: unknown, seed = Date.now()): Board | null {
    const s = v as SavedBoard | null, whole = (n: unknown, max: number) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= max;
    if (!s || !whole(s.level, 9999) || s.level < 1 || !whole(s.parity, 1) || !whole(s.score, 1e9) || !whole(s.shots, 1e9)) return null;
    const b = new Board(seed, s.level), colour = (c: unknown) => c === BOMB || whole(c, b.colors - 1);
    if (!whole(s.missLeft, b.missesToPush) || s.missLeft < 1 || !colour(s.current) || !colour(s.next)) return null;
    if (!Array.isArray(s.grid) || !s.grid.length || s.grid.length > ROWS_MAX || !s.grid.every(r => Array.isArray(r) && r.length <= COLS && r.every(c => c === null || colour(c)))) return null;
    b.grid = s.grid.map(r => [...r]); b.parity = s.parity; b.score = s.score; b.shots = s.shots;
    b.missLeft = s.missLeft; b.current = s.current; b.next = s.next;
    return b.count() ? b : null;
  }
  shifted(row: number) { return (row + this.parity) % 2 === 1; }
  rowLen(row: number) { return this.shifted(row) ? COLS - 1 : COLS; }
  pos(row: number, col: number) { return { x: R + col * 2 * R + (this.shifted(row) ? R : 0), y: R + row * ROW_H }; }
  get(row: number, col: number): Cell { return this.grid[row]?.[col] ?? null; }
  /** Rows the bubbles may not reach (the danger line). */
  get dangerY() { return R + ROWS_MAX * ROW_H; }
  private randomRow(row: number): Cell[] {
    // colours come in little clumps so there is something to aim at
    const out: Cell[] = [];
    for (let c = 0; c < COLS; c++) {
      if (c >= this.rowLen(row)) { out.push(null); continue; }
      const prev = out[c - 1], above = this.grid[row - 1]?.[c];
      const roll = this.r();
      out.push(prev != null && roll < 0.35 ? prev : above != null && roll < 0.55 ? above : Math.floor(this.r() * this.colors));
    }
    return out;
  }
  neighbours(row: number, col: number): [number, number][] {
    const s = this.shifted(row);
    const d = s ? [[0, -1], [0, 1], [-1, 0], [-1, 1], [1, 0], [1, 1]] : [[0, -1], [0, 1], [-1, -1], [-1, 0], [1, -1], [1, 0]];
    return d.map(([dr, dc]) => [row + dr, col + dc] as [number, number]).filter(([r, c]) => r >= 0 && c >= 0 && c < this.rowLen(r));
  }
  /** Colours still on the board (shots only use these, so you're never handed a useless colour). */
  colorsLeft() { const s = new Set<number>(); for (const row of this.grid) for (const c of row) if (c != null && c !== BOMB) s.add(c); return [...s]; }
  private pickColor() {
    const left = this.colorsLeft();
    // now and then a bomb, once you've scored a bit
    if (this.score > 1500 && this.r() < 0.05) return BOMB;
    return left.length ? left[Math.floor(this.r() * left.length)] : Math.floor(this.r() * this.colors);
  }
  swap() { [this.current, this.next] = [this.next, this.current]; }
  /** Where a shot fired at `angle` (radians, 0 = straight up, negative = left) lands, plus its path. */
  trace(angle: number, from = this.shooter()): Landing | null {
    let x = from.x, y = from.y, dx = Math.sin(angle), dy = -Math.cos(angle);
    if (dy > -0.08) return null;
    const path = [{ x, y }];
    const step = 0.12, hit = 2 * R * 0.86;
    for (let i = 0; i < 4000; i++) {
      x += dx * step; y += dy * step;
      if (x < R) { x = 2 * R - x; dx = -dx; path.push({ x: R, y }); }
      if (x > WIDTH - R) { x = 2 * (WIDTH - R) - x; dx = -dx; path.push({ x: WIDTH - R, y }); }
      let touching = y <= R;
      if (!touching) {
        const rApprox = Math.round((y - R) / ROW_H);
        for (let rr = Math.max(0, rApprox - 1); rr <= rApprox + 1 && !touching; rr++) {
          for (let c = 0; c < this.rowLen(rr); c++) {
            if (this.get(rr, c) == null) continue;
            const p = this.pos(rr, c);
            if ((p.x - x) ** 2 + (p.y - y) ** 2 < hit * hit) { touching = true; break; }
          }
        }
      }
      if (touching) {
        path.push({ x, y });
        const cell = this.snap(x, y);
        return cell ? { ...cell, path } : null;
      }
    }
    return null;
  }
  /** Nearest empty cell to a point that is attached to the ceiling or to a bubble. */
  snap(x: number, y: number) {
    let best: { row: number; col: number } | null = null, bd = Infinity;
    const rApprox = Math.round((y - R) / ROW_H);
    for (let row = Math.max(0, rApprox - 1); row <= rApprox + 1; row++) {
      for (let col = 0; col < this.rowLen(row); col++) {
        if (this.get(row, col) != null) continue;
        const attached = row === 0 || this.neighbours(row, col).some(([r, c]) => this.get(r, c) != null);
        if (!attached) continue;
        const p = this.pos(row, col), d = (p.x - x) ** 2 + (p.y - y) ** 2;
        if (d < bd) { bd = d; best = { row, col }; }
      }
    }
    return best;
  }
  shooter() { return { x: WIDTH / 2, y: this.dangerY + 2.6 * R }; }
  /** Fire the current bubble. Returns what happened, or null if the angle is too flat. */
  fire(angle: number): ShotResult | null {
    if (this.over) return null;
    const land = this.trace(angle); if (!land) return null;
    return this.place(land.row, land.col);
  }
  place(row: number, col: number): ShotResult {
    const c = this.current;
    while (this.grid.length <= row) this.grid.push(Array(COLS).fill(null));
    this.grid[row][col] = c;
    this.shots++;
    let popped: { row: number; col: number; c: number }[] = [];
    if (c === BOMB) {
      // the bomb and everything within two bubbles of it
      const p0 = this.pos(row, col);
      for (let r = 0; r < this.grid.length; r++) for (let k = 0; k < this.rowLen(r); k++) {
        const v = this.get(r, k); if (v == null) continue;
        const p = this.pos(r, k);
        if ((p.x - p0.x) ** 2 + (p.y - p0.y) ** 2 <= (4.2 * R) ** 2) popped.push({ row: r, col: k, c: v });
      }
    } else {
      const group = this.flood(row, col, v => v === c);
      if (group.length >= 3) popped = group.map(([r, k]) => ({ row: r, col: k, c }));
    }
    for (const p of popped) this.grid[p.row][p.col] = null;
    const dropped = popped.length ? this.dropFloating() : [];
    const points = popped.filter(p => p.c !== BOMB).length * 10 + dropped.length * 20 * (dropped.length >= 6 ? 2 : 1);
    this.score += points;
    let pushed = false;
    if (!popped.length) {
      this.missLeft--;
      if (this.missLeft <= 0) { this.pushRow(); pushed = true; this.missLeft = this.missesToPush; }
    }
    this.trim();
    const cleared = this.grid.every(r => r.every(v => v == null));
    this.current = this.next; this.next = this.pickColor();
    if (this.colorsLeft().length && this.current !== BOMB && !this.colorsLeft().includes(this.current)) this.current = this.pickColor();
    this.over = !cleared && this.lowestRow() >= ROWS_MAX;
    return { row, col, popped, dropped, points, pushed, over: this.over, cleared };
  }
  private flood(row: number, col: number, ok: (v: number) => boolean) {
    const seen = new Set([row * 100 + col]), q: [number, number][] = [[row, col]], out: [number, number][] = [];
    while (q.length) {
      const [r, c] = q.pop()!; out.push([r, c]);
      for (const [nr, nc] of this.neighbours(r, c)) {
        const v = this.get(nr, nc), k = nr * 100 + nc;
        if (v == null || seen.has(k) || !ok(v)) continue;
        seen.add(k); q.push([nr, nc]);
      }
    }
    return out;
  }
  private dropFloating() {
    const attached = new Set<number>();
    const q: [number, number][] = [];
    for (let c = 0; c < this.rowLen(0); c++) if (this.get(0, c) != null) { attached.add(c); q.push([0, c]); }
    while (q.length) {
      const [r, c] = q.pop()!;
      for (const [nr, nc] of this.neighbours(r, c)) { const k = nr * 100 + nc; if (this.get(nr, nc) != null && !attached.has(k)) { attached.add(k); q.push([nr, nc]); } }
    }
    const out: { row: number; col: number; c: number }[] = [];
    for (let r = 0; r < this.grid.length; r++) for (let c = 0; c < COLS; c++) {
      const v = this.get(r, c);
      if (v != null && !attached.has(r * 100 + c)) { out.push({ row: r, col: c, c: v }); this.grid[r][c] = null; }
    }
    return out;
  }
  pushRow() {
    this.parity = 1 - this.parity;
    this.grid.unshift([]);
    this.grid[0] = this.randomRow(0);
    // after the flip, odd rows shrink by one: drop anything in a column that no longer exists
    for (let r = 1; r < this.grid.length; r++) if (this.shifted(r)) this.grid[r][COLS - 1] = null;
  }
  private trim() { while (this.grid.length && this.grid[this.grid.length - 1].every(v => v == null)) this.grid.pop(); }
  lowestRow() { for (let r = this.grid.length - 1; r >= 0; r--) if (this.grid[r].some(v => v != null)) return r; return -1; }
  count() { let n = 0; for (const row of this.grid) for (const v of row) if (v != null) n++; return n; }
}

/** Simple aiming bot: tries angles and picks the shot that pops or drops the most. */
export function bestShot(b: Board, tries = 61): number {
  let best = 0, bestScore = -1;
  for (let i = 0; i < tries; i++) {
    const a = -1.35 + (2.7 * i) / (tries - 1);
    const land = b.trace(a); if (!land) continue;
    const c = b.current;
    let score: number;
    if (c === BOMB) score = 5;
    else {
      // count same-colour neighbours it would join
      const seen = new Set<number>(), q: [number, number][] = [[land.row, land.col]]; seen.add(land.row * 100 + land.col);
      let n = 0;
      while (q.length) { const [r, k] = q.pop()!; n++; for (const [nr, nk] of b.neighbours(r, k)) { const key = nr * 100 + nk; if (!seen.has(key) && b.get(nr, nk) === c) { seen.add(key); q.push([nr, nk]); } } }
      score = (n >= 3 ? 10 + n : n) - land.row * 0.05;
    }
    if (score > bestScore) { bestScore = score; best = a; }
  }
  return best;
}
