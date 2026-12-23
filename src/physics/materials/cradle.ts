import { clamp, youtube } from '../motion.js';
import type { Material } from '../types.js';

const KEPT = 0.97; // speed kept per round trip
/** Half swings after the first hit. The real one goes on for minutes. */
const swings = (push: number): number => (push < 0.5 ? 1 : push < 1 ? 2 : 3);

/** One pendulum, below 0 on the near side and above 0 on the far side. The balls between never join in. */
function swing(t: number, D: number, push: number): number {
  const n = swings(push);
  const q = clamp(t / D) * (n + 0.5);
  const k = Math.min(n, Math.floor(q + 0.5));
  return -Math.cos(Math.PI * q) * (k ? KEPT ** (k / 2) * (1 - (k - 1) / n) : 1);
}

export const cradle: Material = {
  id: 'cradle',
  name: "Newton's cradle",
  line: 'One end hits, the other end leaves. The middle stays still.',
  job: 'For something joining a row: a new face, a new tab.',
  fits: ['row'],
  ms: 1400,
  min: 700,
  max: 2800,
  keeps: (push) => (swings(push) + 0.5) / 3.5,
  source: youtube('Fmtktph0Eqw', 0, 'Self-Inquiring Universe'),
  facts: [
    ['Speed kept per round trip', '97%'],
    ['Time per round trip', 'the same within 1%'],
    ['Match to a pure swing', '99%'],
    ['Real speed', 'about 1000 frames a second, says its author'],
  ],
  how: 'We timed the far ball across fixed lines on seven swings. At its highest it leaves the picture, so the top of the swing comes from the fit. The real one clicks on for minutes. Ours fades out after one to three.',
  parts: [
    { selector: '.item:first-child', pose: (t, D, push) => ({ x: Math.min(0, swing(t, D, push)), o: clamp((t / D) * (swings(push) + 0.5) * 2) }) }, // fades in on its way to the first hit
    { selector: '.item:last-child', pose: (t, D, push) => ({ x: Math.max(0, swing(t, D, push)) }) },
  ],
};
