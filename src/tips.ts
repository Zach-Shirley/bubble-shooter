// The rules, one line at a time, each shown once at the moment it first matters.
export type Tip = 'aim' | 'miss' | 'fall' | 'swap' | 'line' | 'bomb';
export const TIPS: Record<Tip, string> = {
  aim: 'Aim at bubbles of your colour and let go. Join 3 to pop them!',
  miss: 'No pop. When all the dots turn red, a new row pushes in.',
  fall: 'Bubbles left hanging fall for double points!',
  swap: 'Tap the NEXT bubble to swap it with yours.',
  line: 'Careful! If bubbles reach the dashed line, the game ends.',
  bomb: 'A bomb! It clears everything near where it lands.',
};
/** What is true right now, as far as the tips care. */
export interface Moment { shots: number; missed: boolean; dropped: number; nearLine: boolean; bomb: boolean }

export class Tips {
  constructor(public seen: string[] = []) {}
  /** The tip for this moment, most urgent first, or null. Marks it as seen. */
  next(m: Moment): Tip | null {
    const order: [Tip, boolean][] = [['aim', m.shots === 0], ['line', m.nearLine], ['bomb', m.bomb], ['fall', m.dropped > 0], ['miss', m.missed], ['swap', m.shots >= 4]];
    const t = order.find(([k, now]) => now && !this.seen.includes(k))?.[0] ?? null;
    if (t) this.seen.push(t);
    return t;
  }
}
