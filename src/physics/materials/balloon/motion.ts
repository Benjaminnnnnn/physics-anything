import { settle, TAU } from '../../motion.js';
import type { Material } from '../../types.js';
import measured from './measured.json' with { type: 'json' };

const DAMPING = measured.numbers.damping;
/** A gentler push dies away sooner, so fewer swings are shown. 3 at full strength. */
const count = (push: number): number => 1 + 2 * Math.sqrt(push);

export const balloon: Material = {
  id: 'balloon',
  name: 'Nudged balloon',
  line: 'Swings from its top and is slow to give up.',
  job: 'For things that hang: an attached file, a context tag, a tooltip.',
  fits: ['tag', 'card', 'button'],
  ms: 900,
  min: 500,
  max: 2400,
  hangs: true,
  keeps: (push) => count(push) / 3,
  source: measured.clip,
  facts: [
    ['Swings per second', '1.0'],
    ['Swing kept each time', '86%'],
    ['Match to a pure swing', '98%'],
  ],
  how: 'The real one swings for much longer. We keep the first three swings and bring it to rest.',
  parts: [
    {
      pose: (t, D, push) => {
        const w = (TAU * count(push) * t) / D;
        return { r: 12 * Math.exp(-DAMPING * w) * Math.cos(w) * settle(t / D) };
      },
    },
  ],
};
