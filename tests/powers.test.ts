import { describe, expect, it } from 'vitest';
import { Board, COLS, R, ROWS_MAX, bestShot } from '../src/engine';
import { JAR, POWERS, type Power } from '../src/powers';

/** A board of `rows` full rows; colours never make a group of three by themselves. */
function board(rows: number, p: Power | null = null) {
  const b = new Board(5, 1);
  b.grid = Array.from({ length: rows }, (_, r) => Array.from({ length: COLS }, (_, c) => (c < b.rowLen(r) ? (c + r * 2) % 4 : null)));
  b.current = 0; b.next = 1; b.score = 0;
  if (p != null) { b.jars[p] = JAR; expect(b.load(p)).toBe(true); }
  return b;
}

describe('jars', () => {
  it('fill with the colour that pops or falls, and stop when full', () => {
    const b = new Board(5, 1);
    b.grid = [[2, 2, null, null, null, null, null, null, null, null, null], [3, null, null, null, null, null, null, null, null, null, null]]; b.current = 2;
    const r = b.place(0, 2);
    expect(r.popped.length).toBe(3); expect(r.dropped.length).toBe(1);
    expect(b.jars).toEqual([0, 0, 3, 1, 0, 0]);
    b.jars[2] = JAR - 1; b.grid = [[2, 2, null, null, null, null, null, null, null, null, null]]; b.current = 2; b.place(0, 2);
    expect(b.jars[2]).toBe(JAR);
  });
  it('load only when full, come back out for free, and empty when fired', () => {
    const b = board(4);
    expect(b.load(1)).toBe(false);
    b.jars[1] = JAR;
    b.load(1); b.load(1); expect(b.loaded).toBeNull(); expect(b.jars[1]).toBe(JAR);
    b.load(1); const held = [b.current, b.next], miss = b.missLeft; b.fire(0);
    expect(b.loaded).toBeNull(); expect(b.jars[1]).toBeLessThan(JAR); expect(b.missLeft).toBe(miss);
    expect(b.next).toBe(held[1]);
  });
  it('an ordinary shot scores exactly as before', () => {
    const b = board(1); b.grid = [[2, 2, null, 0, null, null, null, null, null, null, null], [null, null, 1, null, null, null, null, null, null, null, null]]; b.current = 2;
    b.grid[1] = [null, 1, null, null, null, null, null, null, null, null, null];
    expect(b.place(0, 2).points).toBe(30 + (b.get(1, 1) === null ? 20 : 0));
  });
});

describe('special bubbles', () => {
  it('Balloon takes off the top row and lifts the rest', () => {
    const b = board(5, 0), second = [...b.grid[1]], n = b.count(), x = b.pos(1, 0).x;
    const r = b.fire(0)!;
    expect(r.popped.length).toBe(COLS); expect(b.grid[0]).toEqual(second); expect(b.pos(0, 0).x).toBe(x); expect(b.count()).toBe(n - COLS);
  });
  it('Rainbow pops every group it touches', () => {
    const b = board(4, 1), l = b.trace(0)!, want = b.affected(1, l.row, l.col).length;
    expect(want).toBeGreaterThanOrEqual(2); expect(b.fire(0)!.popped.length).toBe(want);
  });
  it('Paint sets up your next shot', () => {
    const b = board(4, 2); b.current = 3; const n = b.count(), r = b.fire(0)!;
    expect(r.popped.length).toBe(0); expect(b.count()).toBe(n + 1); expect(r.painted.length).toBeGreaterThan(3); expect(b.current).toBe(3);
    expect(b.fire(0)!.popped.length).toBeGreaterThan(r.painted.length);
  });
  it('Sweep clears its row', () => {
    const b = board(4, 4); b.grid[3] = b.grid[3].map((v, c) => (c === 5 || c === 4 ? null : v)); const r = b.place(3, 5);
    expect(r.popped.every(p => p.row === 3)).toBe(true); expect(r.popped.length).toBe(b.rowLen(3) - 2);
  });
  it('Sweep fired at the bottom of the board clears the row it strikes', () => {
    for (const a of [-0.6, 0, 0.4]) { const b = board(4, 4), r = b.fire(a)!; expect(r.row).toBe(4); expect(r.popped.length).toBe(b.rowLen(3)); expect(r.popped.every(p => p.row === 3)).toBe(true); }
  });
  it('one that hits nothing keeps its jar', () => {
    const b = board(1, 1); b.grid = [Array.from({ length: COLS }, (_, c) => (c === 0 ? 0 : null))];
    expect(b.place(0, 8).popped.length).toBe(0); expect(b.jars[1]).toBe(JAR); expect(b.loaded).toBeNull();
  });
  it('Drill is one of the jars you have from the first level', () => { expect(POWERS.slice(0, new Board(1, 1).colors).map(p => p.name)).toContain('Drill'); });
  it('Drill goes through to the top', () => {
    const b = board(7, 3), l = b.trace(0.1)!;
    expect(l.path[l.path.length - 1].y).toBeLessThanOrEqual(R);
    expect(new Set(b.fire(0.1)!.popped.map(p => p.row)).size).toBe(7);
  });
  it('Bomb clears what is near', () => { expect(board(6, 5).fire(0)!.popped.length).toBeGreaterThan(5); });
  it('every one of them can clear the last bubbles, and none can end a game by itself', () => {
    for (let p = 0; p < POWERS.length; p++) {
      const b = board(1, p as Power); b.grid = [Array.from({ length: COLS }, (_, c) => (c === 5 ? 0 : null))]; b.current = 0;
      const r = b.place(p === 4 ? 0 : 1, p === 4 ? 4 : 5, [{ x: b.pos(0, 5).x, y: 30 }, { x: b.pos(0, 5).x, y: 1 }]);
      if (p !== 2) expect(r.cleared).toBe(true);
      const low = board(ROWS_MAX, p as Power); if (p !== 2) expect(low.place(ROWS_MAX, 5, [{ x: 11, y: 30 }, { x: 11, y: 1 }]).over).toBe(false);
    }
  });
});

describe('saving', () => {
  it('keeps the jars and a loaded bubble; a run from before the jars still opens', () => {
    const b = board(4, 1); b.jars[3] = 7;
    const c = Board.load(JSON.parse(JSON.stringify(b.save())))!;
    expect(c.jars).toEqual(b.jars); expect(c.loaded).toBe(1);
    const { jars: _j, loaded: _l, ...old } = b.save();
    const d = Board.load(old)!; expect(d.jars).toEqual([0, 0, 0, 0, 0, 0]); expect(d.loaded).toBeNull();
    expect(Board.load({ ...old, loaded: 4 })!.loaded).toBeNull();
    d.fire(bestShot(d, 21));
  });
});
