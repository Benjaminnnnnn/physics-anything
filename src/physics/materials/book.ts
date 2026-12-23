import { clamp, youtube } from '../motion.js';
import type { Material } from '../types.js';

const SLIDE = 0.13; // share of the drop

export const book: Material = {
  id: 'book',
  name: 'Dropped book',
  line: 'Speeds up, stops dead, slides a little.',
  job: 'For things that are final: saved, sent, locked.',
  fits: ['card', 'row', 'button'],
  ms: 360,
  min: 240,
  max: 900,
  falls: true,
  source: youtube('QwCq9-kImZk', 41, 'ElyriaHighPhysics'),
  facts: [
    ['Bounce', 'none seen'],
    ['Slide after landing', '13% of the drop'],
    ['Real length', '0.8 s'],
  ],
  how: 'No bounce at all, which is what makes it feel heavy. The slide is measured too.',
  parts: [
    {
      pose: (t, D) => {
        const f = D * 0.42;
        const u = clamp(t / f);
        const v = clamp((t - f) / (D - f));
        return { y: 1 - u * u, x: SLIDE * (1 - v) ** 3, o: u }; // fades in while it falls
      },
    },
  ],
};
