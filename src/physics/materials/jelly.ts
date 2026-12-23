import { settle, TAU, youtube } from '../motion.js';
import type { Material } from '../types.js';

const DAMPING = 0.04;
/** A gentler push dies away sooner, so fewer wobbles are shown. 2 at full strength. */
const count = (push: number): number => 1 + Math.sqrt(push);

export const jelly: Material = {
  id: 'jelly',
  name: 'Slapped jelly',
  line: 'The wobble travels from one side to the other.',
  job: 'For rows and lists that react as a group.',
  fits: ['row', 'list', 'button'],
  ms: 900,
  min: 500,
  max: 1600,
  keeps: (push) => count(push) / 2,
  stagger: 0.35, // the wave needs about one wobble to cross
  source: youtube('OYwbouI8-Fg', 72, 'Luke Slow Mo'),
  facts: [
    ['Time to cross', 'about 1 wobble'],
    ['Height kept per wobble', 'about 78%'],
    ['Match to a pure wobble', '83%'],
    ['Real speed', 'unknown, slow motion'],
  ],
  how: 'We read the height of the surface at six places. The crest reaches them one after another at a steady speed. The real one wobbles for longer than ours.',
  parts: [
    {
      selector: '.item',
      pose: (t, D, push) => {
        const w = (TAU * count(push) * t) / D;
        return { y: t <= 0 ? 0 : 0.35 * Math.exp(-DAMPING * w) * Math.sin(w) * settle(t / D) };
      },
    },
  ],
};
