import { clamp, youtube } from '../motion.js';
import type { Material } from '../types.js';

const KICK = 1.8; // speed leaving, against speed landing
const DIP = 0.3;
const LAND = 0.2; // share of the length before the two hit

export const stack: Material = {
  id: 'stack',
  name: 'Ball on a ball',
  line: 'The small ball leaves 1.8 times faster than it landed.',
  job: 'For a little reward that pops off its button.',
  fits: ['like'],
  ms: 700,
  min: 350,
  max: 1400,
  falls: true,
  source: youtube('2W3bq16f1Cw', 40, 'Oliver Hector'),
  facts: [
    ['Speed leaving, against landing', '1.8 times'],
    ['Height it reaches', '3.2 times the drop'],
    ['Real speed', 'unknown, slow motion'],
  ],
  how: 'A tennis ball rides on a basketball. When they land, the big one hands its energy to the small one.',
  parts: [
    {
      selector: '.plus-one',
      pose: (t, D) => {
        const f = D * LAND;
        const q = (t - f) / f;
        if (t < f) return { y: -DIP * (t / f) ** 2, o: 0 };
        return { y: -DIP + DIP * (2 * KICK * Math.min(q, KICK) - Math.min(q, KICK) ** 2), o: clamp((D - t) / (D * 0.25)) };
      },
    },
    {
      selector: '.like',
      pose: (t, D) => {
        const f = D * LAND;
        return t < f ? { y: -DIP * (t / f) ** 2 } : { y: -DIP * (1 - clamp(((t - f) / (D - f)) * 2)) ** 3 };
      },
    },
  ],
};
