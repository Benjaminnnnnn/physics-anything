import { clamp } from '../../motion.js';
import type { Material } from '../../types.js';
import measured from './measured.json' with { type: 'json' };

const KEPT = measured.numbers.kept; // share of the swing kept per round trip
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
  job: 'For work passed along a row: one agent hands over to the next.',
  fits: ['row'],
  ms: 1400,
  min: 700,
  max: 2800,
  keeps: (push) => (swings(push) + 0.5) / 3.5,
  source: measured.clip,
  facts: [
    ['Swing kept per round trip', '92%'],
    ['Time per round trip', 'the same within 1%'],
    ['Real speed', 'unknown, slow motion'],
  ],
  how: 'We followed the end balls each time they swung clear of the frame. The clip slows down partway through, so we only use the slow part. The real one clicks on for minutes. Ours fades out after one to three swings.',
  parts: [
    { selector: '.item:first-child', pose: (t, D, push) => ({ x: Math.min(0, swing(t, D, push)), o: clamp((t / D) * (swings(push) + 0.5) * 2) }) }, // fades in on its way to the first hit
    { selector: '.item:last-child', pose: (t, D, push) => ({ x: Math.max(0, swing(t, D, push)) }) },
  ],
};
