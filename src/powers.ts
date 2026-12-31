// Every colour has its own jar. Popping and dropping bubbles of a colour fills it, and a full jar
// can be loaded as a special bubble at any moment. So each shot is also a choice of which jar to fill.
export const JAR = 20;           // bubbles to fill a jar
export type Power = 0 | 1 | 2 | 3 | 4 | 5;   // the same numbers as the colours
export const POWERS: { name: string; does: string; colour: string }[] = [
  { name: 'Balloon', does: 'takes off the top row and lifts everything up', colour: 'pink' },
  { name: 'Rainbow', does: 'pops every group it touches', colour: 'yellow' },
  { name: 'Paint', does: 'turns the bubbles around it into your colour', colour: 'blue' },
  { name: 'Sweep', does: 'clears the whole row it lands in', colour: 'green' },
  { name: 'Drill', does: 'goes straight through everything', colour: 'purple' },
  { name: 'Bomb', does: 'clears everything near where it lands', colour: 'orange' },
];
