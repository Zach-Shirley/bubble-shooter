import { describe, it, expect } from 'vitest';
import { Board, COLS, FEW_ROWS, ROWS_MAX, R, WIDTH, bestShot } from '../src/engine';

function empty(seed = 1) { const b = new Board(seed); b.grid = []; return b; }
describe('Bubble Shooter', () => {
  it('starts with rows of bubbles and a shooter colour that is on the board', () => {
    const b = new Board(3);
    expect(b.grid.length).toBe(5);
    expect(b.colorsLeft()).toContain(b.current);
  });
  it('a straight-up shot into an empty board sticks to the ceiling in the middle', () => {
    const b = empty();
    const land = b.trace(0)!;
    expect(land.row).toBe(0); expect(land.col).toBe(Math.floor(COLS / 2));
  });
  it('a shot bounces off the side wall', () => {
    const b = empty();
    const land = b.trace(-1.1)!;
    expect(land.path.some(p => p.x === R)).toBe(true);
    expect(land.row).toBe(0);
  });
  it('three of a colour pop, and bubbles hanging below them fall', () => {
    const b = empty();
    b.grid = [[0, 0, null, null, null, null, null, null, null, null, null], [1, null, null, null, null, null, null, null, null, null, null]];
    // row 1 col 0 (shifted row) hangs from row 0 cols 0 and 1
    b.current = 0;
    const res = b.place(0, 2);
    expect(res.popped.length).toBe(3);
    expect(res.dropped.length).toBe(1);
    expect(b.count()).toBe(0); expect(res.cleared).toBe(true);
    expect(res.points).toBe(30 + 20);
  });
  it('misses push a new row in from the top', () => {
    const b = new Board(5); const rows = b.grid.length;
    for (let i = 0; i < b.missesToPush; i++) { b.current = 7; b.place(b.grid.length, 0); }
    expect(b.grid.length).toBeGreaterThanOrEqual(rows + 1);
  });
  it('level 1 runs out of new rows, later levels do not', () => {
    const miss = (b: Board, n: number) => { let rows = 0; for (let i = 0; i < n; i++) { b.grid = [b.grid[0] ?? []]; b.current = 7; if (b.place(3, 0).pushed) rows++; } return rows; };
    const one = new Board(5, 1);
    expect(miss(one, 80)).toBe(FEW_ROWS[0]); expect(one.rowsLeft).toBe(0); expect(one.missLeft).toBe(one.missesToPush);
    expect(miss(new Board(5, 2), 80)).toBe(FEW_ROWS[1]);
    expect(miss(new Board(5, 3), 70)).toBe(10);
  });
  it('bubbles reaching the danger line end the game', () => {
    const b = empty();
    for (let r = 0; r < ROWS_MAX; r++) b.grid.push(Array.from({ length: COLS }, (_, c) => (c < b.rowLen(r) ? (r + c) % 5 : null)));
    b.current = 9;
    const res = b.place(ROWS_MAX, 0);
    expect(res.over).toBe(true); expect(b.over).toBe(true);
  });
  it('snapping only picks cells attached to something', () => {
    const b = empty();
    expect(b.snap(WIDTH / 2, 6)).toBeNull();
    expect(b.snap(WIDTH / 2, 1)!.row).toBe(0);
  });
  it('an aiming bot clears boards and scores on early levels', () => {
    let cleared = 0, total = 0;
    for (let s = 1; s <= 8; s++) {
      const b = new Board(s * 31, 1);
      for (let i = 0; i < 120 && !b.over; i++) { const r = b.fire(bestShot(b)); if (r?.cleared) { cleared++; break; } }
      total += b.score;
    }
    console.log('bot cleared', cleared, '/ 8, avg score', Math.round(total / 8));
    expect(cleared).toBeGreaterThanOrEqual(4);
  }, 60000);
});
describe('saving a run', () => {
  it('a board saved partway carries on exactly as it was', () => {
    const b = new Board(9, 3);
    for (let i = 0; i < 12 && !b.over; i++) b.fire(bestShot(b, 25));
    const c = Board.load(JSON.parse(JSON.stringify(b.save())))!;
    expect(c.save()).toEqual(b.save()); expect(c.colors).toBe(b.colors); expect(c.missesToPush).toBe(b.missesToPush);
    const a = bestShot(b, 25), x = b.fire(a)!, y = c.fire(a)!;
    expect([y.row, y.col, y.points, y.popped.length]).toEqual([x.row, x.col, x.points, x.popped.length]);
  });
  it('the rows still to come are kept, and a run from before they were counted still opens', () => {
    const b = new Board(9, 1); b.rowsLeft = 1;
    expect(Board.load(JSON.parse(JSON.stringify(b.save())))!.rowsLeft).toBe(1);
    const old = b.save(); delete old.rowsLeft; expect(Board.load(old)!.rowsLeft).toBe(FEW_ROWS[0]);
    expect(Board.load(JSON.parse(JSON.stringify(new Board(9, 4).save())))!.rowsLeft).toBe(Infinity);
  });
  it('a damaged save is ignored', () => {
    const good = new Board(9, 3).save();
    for (const bad of [null, 5, {}, { ...good, grid: 'x' }, { ...good, grid: [] }, { ...good, grid: [[77]] }, { ...good, level: 0 }, { ...good, current: -1 }, { ...good, missLeft: 99 }]) expect(Board.load(bad)).toBeNull();
    expect(Board.load(good)).not.toBeNull();
  });
});
