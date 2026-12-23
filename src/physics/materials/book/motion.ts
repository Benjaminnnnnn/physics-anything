import { clamp } from '../../motion.js';
import type { Material } from '../../types.js';
import measured from './measured.json' with { type: 'json' };

const { slide: SLIDE, ease: EASE, land: LAND } = measured.numbers;

export const book: Material = {
  id: 'book',
  name: 'Dropped book',
  line: 'Speeds up, stops dead, slides a little.',
  job: 'For things that are final: a plan approved, a memory saved.',
  fits: ['card', 'row', 'button'],
  ms: 360,
  min: 240,
  max: 900,
  falls: true,
  source: measured.clip,
  facts: [
    ['Bounce', 'none seen'],
    ['Slide after landing', 'a third of the drop'],
    ['Real length', '0.7 s'],
  ],
  how: 'No bounce at all, which is what makes it feel heavy. We marked one corner by eye in every frame. It slides a third of the drop before it stops. Yours slides about half that, so it still lands where you expect.',
  parts: [
    {
      pose: (t, D) => {
        const f = D * LAND;
        const u = clamp(t / f);
        const v = clamp((t - f) / (D - f));
        return { y: 1 - u * u, x: SLIDE * (1 - v) ** EASE, o: u }; // fades in while it falls
      },
    },
  ],
};
