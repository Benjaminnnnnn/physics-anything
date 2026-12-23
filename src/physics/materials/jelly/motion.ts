import { settle, TAU } from '../../motion.js';
import type { Material } from '../../types.js';
import measured from './measured.json' with { type: 'json' };

const DAMPING = measured.numbers.damping;
/** A gentler push dies away sooner, so fewer wobbles are shown. 2 at full strength. */
const count = (push: number): number => 1 + Math.sqrt(push);

export const jelly: Material = {
  id: 'jelly',
  name: 'Slapped jelly',
  line: 'The wobble travels from one side to the other.',
  job: 'For a group that reacts together: a voice bar, a list of sources.',
  fits: ['row', 'list', 'button'],
  ms: 900,
  min: 500,
  max: 1600,
  keeps: (push) => count(push) / 2,
  stagger: 0.35, // the wave needs about one wobble to cross
  source: measured.clip,
  facts: [
    ['Time to cross', 'about 1 wobble'],
    ['Height kept per wobble', 'about half'],
    ['Match to one travelling wave', '82%'],
    ['Real speed', 'unknown, slow motion'],
  ],
  how: 'We read the height of the surface at six places and fitted one wave to all of them. The crest reaches them one after another. The first splash leaves the picture, so we start just after it. Ours fades out after 1 or 2 wobbles, sooner than the real one.',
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
