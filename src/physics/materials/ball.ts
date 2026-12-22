import { bounce, clamp, youtube } from '../motion.js';
import type { Material } from '../types.js';

const SPEED_KEPT = [0.64, 0.73, 0.78];

export const ball: Material = {
  id: 'ball',
  name: 'Rubber ball',
  line: 'Hard hits cost it more than soft ones.',
  job: 'For things that drop in: notices, new cards.',
  fits: ['card', 'row', 'button'],
  ms: 900,
  min: 450,
  max: 1600,
  source: youtube('HfnXBDOhGE0', 1, 'lookang AI'),
  facts: [
    ['Speed kept, first bounce', '64%'],
    ['Second bounce', '73%'],
    ['Third and fourth', '78%'],
  ],
  how: 'Filmed against a plain wall. We fitted a gravity arc to each flight and compared one to the next. A single bounce setting would miss that the first hit loses the most.',
  parts: [{ pose: (t, D) => ({ y: bounce(clamp(t / D), SPEED_KEPT) }) }],
};
