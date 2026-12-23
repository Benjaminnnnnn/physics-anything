import { settle, TAU } from '../../motion.js';
import type { Material } from '../../types.js';
import measured from './measured.json' with { type: 'json' };

const DAMPING = measured.numbers.damping;
/** A gentler push dies away sooner, so fewer wobbles are shown. 5 at full strength. */
const count = (push: number): number => 1 + 4 * Math.sqrt(push);

export const spring: Material = {
  id: 'spring',
  name: 'Steel spring',
  line: 'Buzzes ten times a second.',
  job: 'For a quick "no": an action that is not allowed, a locked button.',
  fits: ['button', 'card', 'row'],
  ms: 490,
  min: 350,
  max: 1200,
  keeps: (push) => count(push) / 5,
  source: measured.clip,
  facts: [
    ['Wobbles per second', '10.2'],
    ['Wobble kept each time', '89%'],
    ['Match to a pure spring', '98%'],
  ],
  how: 'The real one rings for seconds. Ours fades out after 2 to 5 wobbles, much faster than the 89% above. An ordinary spring setting gives you the same motion, so you do not need this one from us. The clip is 30 frames a second, so an even faster buzz could look the same.',
  parts: [
    {
      pose: (t, D, push) => {
        const w = (TAU * count(push) * t) / D;
        return { y: 0.3 * Math.exp(-DAMPING * w) * Math.cos(w) * settle(t / D) };
      },
    },
  ],
};
