import { settle, TAU, youtube } from '../motion.js';
import type { Material } from '../types.js';

const DAMPING = 0.0164;

export const spring: Material = {
  id: 'spring',
  name: 'Steel spring',
  line: 'Buzzes ten times a second.',
  job: 'For a quick "no": a wrong code, a locked button.',
  fits: ['button', 'card', 'row'],
  ms: 490,
  min: 350,
  max: 1200,
  source: youtube('0lWG2yzqnSs', 28, 'Forrest Charnock'),
  facts: [
    ['Wobbles per second', '10.2'],
    ['Wobble kept each time', '90%'],
    ['Match to a pure spring', '98%'],
  ],
  how: 'An ordinary spring setting gives you the same motion, so you do not need this one from us. The clip is 30 frames a second, so an even faster buzz could look the same.',
  parts: [
    {
      pose: (t, D) => {
        const w = (TAU * 5 * t) / D;
        return { y: 0.3 * Math.exp(-DAMPING * w) * Math.cos(w) * settle(t / D) };
      },
    },
  ],
};
