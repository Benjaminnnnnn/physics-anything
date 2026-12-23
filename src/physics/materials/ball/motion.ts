import { bounce, clamp, falls } from '../../motion.js';
import type { Material } from '../../types.js';
import measured from './measured.json' with { type: 'json' };

/** Share of speed kept at each bounce. The last one repeats. */
const SPEED_KEPT = measured.numbers.kept;

export const ball: Material = {
  id: 'ball',
  name: 'Rubber ball',
  line: 'Hard hits cost it more than soft ones.',
  job: 'For things that drop in: a finished task, a new message.',
  fits: ['card', 'row', 'button'],
  ms: 900,
  min: 450,
  max: 1600,
  falls: true,
  keeps: (push) => falls(SPEED_KEPT, push) / falls(SPEED_KEPT, 1),
  source: measured.clip,
  facts: [
    ['Speed kept, first bounce', '64%'],
    ['Second bounce', '73%'],
    ['Third and fourth', '78%'],
  ],
  how: 'Filmed against a plain wall. We fitted a gravity arc to each flight and compared one to the next. A single bounce setting would miss that the first hit loses the most.',
  parts: [{ pose: (t, D, push) => ({ y: bounce(clamp(t / D), SPEED_KEPT, push), o: clamp((t / D) * falls(SPEED_KEPT, push)) }) }], // fades in while it falls
};
