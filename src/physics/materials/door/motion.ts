import { clamp } from '../../motion.js';
import type { Material } from '../../types.js';
import measured from './measured.json' with { type: 'json' };

// Both are choices. How far the rush goes depends on the push: 0.3 to 0.5 of the way in the clip.
const RUSH = 0.55; // share of the way covered by the rush
const CATCH = 0.055; // how soon the damper has it, as a share of the length

export const door: Material = {
  id: 'door',
  name: 'Soft-close door',
  line: 'Rushes in, gets caught, then glides shut at one steady speed.',
  job: 'For things that slide in and stay: a document beside the chat, a sidebar.',
  fits: ['panel', 'card', 'row'],
  ms: 900,
  min: 500,
  max: 2400,
  falls: true,
  source: measured.clip,
  facts: [
    ['Way covered by the rush', 'about half'],
    ['Speed after that', 'steady, it does not ease out'],
    ['Match, two doors', '99% or better'],
    ['The same doors, ordinary ease-out', '95% and 97%'],
    ['Time to shut', 'a little over 2 s'],
  ],
  how: 'Two cupboard doors in two kitchens. We followed the front edge as the camera saw it. Both rush, then creep at a constant speed until they touch. Ordinary ease-out keeps slowing down and fits both worse. How far the rush goes depends on the push.',
  parts: [
    {
      pose: (t, D) => {
        const u = clamp(t / D);
        const end = Math.exp(-1 / CATCH);
        return { x: (1 - RUSH) * (1 - u) + (RUSH * (Math.exp(-u / CATCH) - end)) / (1 - end), o: clamp(u / 0.15) }; // fades in during the rush
      },
    },
  ],
};
