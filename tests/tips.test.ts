import { describe, it, expect } from 'vitest';
import { TIPS, Tips, type Moment } from '../src/tips';

const quiet: Moment = { shots: 1, missed: false, dropped: 0, nearLine: false, bomb: false };
describe('tips', () => {
  it('says how to aim first, then each rule once when it matters', () => {
    const t = new Tips();
    expect(t.next({ ...quiet, shots: 0 })).toBe('aim');
    expect(t.next(quiet)).toBeNull();
    expect(t.next({ ...quiet, missed: true })).toBe('miss');
    expect(t.next({ ...quiet, missed: true })).toBeNull();
    expect(t.next({ ...quiet, shots: 5, dropped: 2 })).toBe('fall');
    expect(t.next({ ...quiet, shots: 6 })).toBe('swap');
    expect(t.next({ ...quiet, shots: 7 })).toBeNull();
  });
  it('the danger line comes before anything else', () => {
    expect(new Tips(['aim']).next({ shots: 9, missed: true, dropped: 3, nearLine: true, bomb: true })).toBe('line');
  });
  it('says when the last new row has come, once', () => {
    const t = new Tips(['aim', 'miss']);
    expect(t.next({ ...quiet, missed: true, lastRow: true })).toBe('last');
    expect(t.next({ ...quiet, missed: true, lastRow: true })).toBeNull();
  });
  it('a player who has seen them all is left alone', () => {
    expect(new Tips(Object.keys(TIPS)).next({ shots: 0, missed: true, dropped: 3, nearLine: true, bomb: true })).toBeNull();
  });
});
