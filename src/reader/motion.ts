/** Footage to motion: 1 is the furthest point from rest, 0 is rest. */
import { clamp, TAU } from '../physics/motion.js';
import { bounces, clean, fitDrop, hits, wobble, type Dots, type Hits } from './fit.js';
import type { Judged } from './judge.js';
import { med, n1, sum } from './pixels.js';

/** A motion read from someone's own clip. It holds numbers only, never the video. */
export interface FilmedMotion {
  id: string;
  name: string;
  line: string;
  how?: string;
  axis: 'x' | 'y';
  curve: number[];
  ms: number;
  min: number;
  max: number;
  facts: [string, string][];
  fps: number;
  /** Where it was in each frame, in pixels, and the box around that. */
  trace: [number, number][];
  box: number[];
  /** The measured points as [share of the length, position]. */
  dots: Dots;
}

const percent = (q: number): string => `${Math.round(q * 100)}%`;
/** Interface motion is shorter than the real thing: just under half its length, from 0.3 to 1.2 s. */
const length = (ms: number): number => Math.round(clamp(ms * 0.45, 300, 1200) / 10) * 10;
const PAD = 18;
export function boxAround(path: [number, number][]): number[] {
  const X = path.map((p) => p[0]);
  const Y = path.map((p) => p[1]);
  const [x, y] = [Math.min(...X), Math.min(...Y)];
  return [x - PAD, y - PAD, Math.max(...X) - x + 2 * PAD, Math.max(...Y) - y + 2 * PAD].map(n1);
}
const common = (name: string, fps: number) => ({ id: `my-${Date.now().toString(36)}`, name, min: 250, max: 2400, fps });

/** Rebuilds a bounce from the time between hits: height goes with time squared. Starts at the top of the first whole bounce. After the last hit we saw, the same loss repeats. */
function fromHits({ gaps, e, from }: Hits, J: Judged, name: string, fps: number): FilmedMotion {
  const keep = sum(e) / e.length;
  const c = clean([...e.map((q) => Math.min(q, 0.9)), keep]);
  const N = Math.ceil((gaps[0] / 2) * c.all);
  let h = gaps[0] / 2;
  const floor = [h, ...gaps.slice(1).map((g) => (h += g))]; // the only thing we timed, so the only dots
  const f0 = from + gaps[0] / 2;
  const seen = J.ok.filter((q) => q.i >= f0 - 1);
  const trace = Array.from({ length: N + 1 }, (_, i): [number, number] => {
    const q = seen.find((z) => z.i >= f0 + i) || seen.at(-1)!;
    return [n1(q.x), n1(q.y)];
  });
  return {
    ...common(name, fps),
    line: `Bounces, and keeps about ${percent(keep)} of its speed each time.`,
    how: 'Worked out from the time between floor hits, so moving the phone does not change it. The last small bounces repeat the average.',
    axis: 'y',
    curve: c.curve,
    ms: length((N / fps) * 1000),
    facts: [['Floor hits timed', String(gaps.length + 1)], ['Speed kept, bounce by bounce', e.map(percent).join(', ')]],
    trace,
    box: boxAround(trace),
    dots: floor.map((q) => [+(q / N).toFixed(3), 0]),
  };
}

export function toMotion(J: Judged, name: string, fps: number): FilmedMotion {
  const v = J.ok.map((q) => q[J.k]);
  const n = v.length;
  const smooth = v.map((_, i) => med(v.slice(Math.max(0, i - 1), i + 2)));
  const drop = J.k === 'y' ? bounces(smooth) : null;
  const timed = J.k === 'y' && (J.busy > 0.4 || !drop) ? hits(J.ok) : null;
  if (timed) return fromHits(timed, J, name, fps);

  const from = Math.max(0, v.findIndex((q) => Math.abs(q - v[0]) > J.r * 0.04) - 1);
  const w = drop ? null : wobble(J.ok.slice(from).map((q) => q.i / fps), v.slice(from));
  const swing = w && w.r2 > 0.8 && w.cycles > 1.5 && w.zeta < 0.6 ? w : null;
  const rest = drop ? drop.floor : swing ? swing.c[0] : med(smooth.slice(-Math.max(3, (n * 0.12) | 0)));

  // Start where it is furthest from rest, and stay there until it lets go.
  let m = 0;
  smooth.forEach((q, i) => { if (Math.abs(q - rest) > Math.abs(smooth[m] - rest)) m = i; });
  const A = smooth[m] - rest || 1;
  while (m < n - 6 && Math.abs(smooth[m + 1] - rest) > Math.abs(A) * 0.97) m++;

  const cut = swing ? Math.min(n, Math.round(m + (fps / swing.hz) * 4)) : n;
  const curve = smooth.slice(m, cut).map((q) => +((q - rest) / A).toFixed(3));
  const len = (curve.length / fps) * 1000;
  const trace = J.ok.slice(m, cut).map((q): [number, number] => [n1(q.x), n1(q.y)]);
  const ideal = drop && fitDrop(drop, (h) => J.ok[h].i - J.ok[m].i, curve.map((q, i) => [J.ok[m + i].i - J.ok[m].i, q]));

  const facts: [string, string][] =
    drop ? [['Bounces seen', String(drop.e.length)], ['Speed kept, first bounce', percent(drop.e[0])], ...(drop.e[1] ? [['Second bounce', percent(drop.e[1])] as [string, string]] : [])]
    : swing ? [['Swings per second', swing.hz.toFixed(1)], ['Swing kept each time', percent(Math.exp((-TAU * swing.zeta) / Math.sqrt(1 - swing.zeta ** 2)))], ['Match to a pure swing', percent(swing.r2)]]
    : [['Length in the clip', `${(len / 1000).toFixed(1)} s`], ['Frames read', percent(J.ok.length / J.n)]];
  return {
    ...common(name, fps),
    line:
      drop ? (drop.e[0] < 0.3 ? 'Lands and stays down.' : `Bounces, and keeps ${percent(drop.e[0])} of its speed the first time.`)
      : swing ? `Swings about ${swing.hz.toFixed(1)} times a second.`
      : 'The path from your video, made shorter.',
    how: ideal ? `Rebuilt from the speed kept at each hit, so it touches the floor every time. On average it is ${percent(ideal.off)} of the drop away from your footage.` : undefined,
    axis: J.k,
    curve: ideal ? ideal.curve : curve,
    ms: length(ideal ? (ideal.len / fps) * 1000 : len),
    facts,
    trace,
    box: boxAround(trace),
    dots: ideal ? ideal.dots : curve.map((q, i) => [+(i / (curve.length - 1)).toFixed(3), q]),
  };
}
