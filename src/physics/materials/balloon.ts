import { settle, TAU, youtube } from '../motion.js';
import type { Material } from '../types.js';

const DAMPING = 0.0244;

export const balloon: Material = {
  id: 'balloon',
  name: 'Nudged balloon',
  line: 'Swings from its top and is slow to give up.',
  job: 'For things that hang: tags, badges, tooltips.',
  fits: ['tag', 'card', 'button'],
  ms: 900,
  min: 500,
  max: 2400,
  source: youtube('hvnT9CFuxvU', 3, 'Knock On Stuff'),
  facts: [
    ['Swings per second', '1.0'],
    ['Swing kept each time', '86%'],
    ['Match to a pure swing', '98.5%'],
  ],
  how: 'The real one swings for much longer. We keep the first three swings and bring it to rest.',
  parts: [
    {
      pose: (t, D) => {
        const w = (TAU * 3 * t) / D;
        return { r: 12 * Math.exp(-DAMPING * w) * Math.cos(w) * settle(t / D) };
      },
    },
  ],
};
