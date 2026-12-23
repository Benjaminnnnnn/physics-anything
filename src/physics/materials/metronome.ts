import { TAU, youtube } from '../motion.js';
import type { Material } from '../types.js';

export const metronome: Material = {
  id: 'metro',
  name: 'Metronome',
  line: 'Slows at each end and never settles.',
  job: 'For waiting: something is still going.',
  fits: ['wait'],
  ms: 860,
  min: 500,
  max: 2000,
  loop: true,
  fixed: true, // it has to cross its whole track
  source: youtube('7k9N7CpLPY4', 4, 'Alexander Refsum Jensenius'),
  facts: [
    ['Swings per second', '1.16'],
    ['Swing lost each time', 'none'],
    ['Match to a pure swing', '96%'],
  ],
  how: 'A clockwork keeps feeding it energy, so it is the one motion here that is meant to loop.',
  parts: [{ pose: (t, D) => ({ x: Math.cos((TAU * t) / D) }) }],
};
