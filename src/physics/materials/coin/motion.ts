import { clamp, TAU } from '../../motion.js';
import type { Material } from '../../types.js';
import measured from './measured.json' with { type: 'json' };

/** Wobbles left before it stops go with (time left) to this power. The average of four spins: 0.53, 0.54, 0.56 and 0.61. */
const QUICKEN = measured.numbers.quicken;
/** A smaller spin has fewer wobbles left: 3 at subtle, 6 at clear, 10 at full. */
const count = (push: number): number => Math.round(10 * push ** 0.85);

export const coin: Material = {
  id: 'coin',
  name: 'Spinning coin',
  line: 'Rattles faster and faster, then stops dead.',
  job: 'For long work that comes to rest: an agent finishing its task.',
  fits: ['badge', 'button', 'card'],
  ms: 1200,
  min: 600,
  max: 2400,
  keeps: (push) => count(push) / 10,
  source: measured.clip,
  facts: [
    ['Wobbles left', 'time left to the power 0.56'],
    ['Same in four spins', '0.53 to 0.61'],
    ['Match to that rule', '99.9%'],
    ['Lean with ten wobbles left', 'about 8°'],
    ['Real speed', 'unknown, slow motion'],
  ],
  how: 'We timed every turn in four spins, then traced the rim through the end of one. Most things slow down as they stop. A coin speeds up, while its lean fades with the time left. The last few wobbles are too quick for the clip, so there we carry the same rule on. Yours leans twice as far as the coin, or a small badge would hardly show it.',
  parts: [
    {
      pose: (t, D, push) => {
        const left = 1 - clamp(t / D);
        return { r: -16 * left * Math.cos(TAU * count(push) * left ** QUICKEN) };
      },
    },
  ],
};
