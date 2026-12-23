/** Which reading to offer first, and whether to believe it. */
import { colour, edge, mover, patch } from './followers.js';
import { hits, wobble } from './fit.js';
import { lum, med, type Frame, type Seed, type Spot, type Track } from './pixels.js';
import { FPS, type Clip } from './video.js';

export const FOLLOWERS = {
  colour: { name: 'Follow the colour', best: 'Best for one thing in a colour of its own.' },
  patch: { name: 'Follow the spot', best: 'Best for solid things that move as one piece.' },
  mover: { name: 'Follow what moves', best: 'Best for small or fast things in front of a still background.' },
  edge: { name: 'Follow the edge', best: 'Best for soft things that bulge, dip or ripple.' },
} as const;
export type Follower = keyof typeof FOLLOWERS;

/** A track with its worth. */
export interface Judged {
  /** The frames it was seen in. */
  ok: (Spot & { i: number })[];
  /** The way it moves most, and how far. */
  k: 'x' | 'y';
  r: number;
  /** Lower is better. */
  cost: number;
  /** Frames in the clip. */
  n: number;
  /** Share of the picture that changes. */
  busy: number;
}
export interface Reading {
  p: Track;
  J: Judged;
  /** Why it may be wrong, in words, or ''. */
  doubt?: string;
}
export type Readings = Partial<Record<Follower, Reading>>;

/** Smooth, long and big enough to be a real motion? Null if not. */
export function judge(p: Track, n: number): Judged | null {
  const ok = p.flatMap((q, i) => (q ? [{ ...q, i }] : []));
  if (ok.length < Math.max(8, n * 0.3)) return null;
  const range = (k: 'x' | 'y'): number => Math.max(...ok.map((q) => q[k])) - Math.min(...ok.map((q) => q[k]));
  const k = range('x') > range('y') ? 'x' : 'y';
  const r = range(k);
  if (r < 5) return null;
  const { total, count } = jerks(ok, k);
  return { ok, k, r, cost: total / Math.max(1, count) / r + (1 - ok.length / n) * 0.15 + (r < 9 ? 0.05 : 0), n, busy: 0 };
}

/** How sharply it changes speed from frame to frame. */
function jerks(ok: Judged['ok'], k: 'x' | 'y'): { total: number; count: number; worst: number } {
  let total = 0, count = 0, worst = 0;
  for (let i = 2; i < ok.length; i++) {
    if (ok[i].i - ok[i - 2].i !== 2) continue;
    const j = Math.abs(ok[i][k] - 2 * ok[i - 1][k] + ok[i - 2][k]);
    total += j;
    count++;
    worst = Math.max(worst, j);
  }
  return { total, count, worst };
}

export function readOne(how: Follower, { frames, w, h }: Clip, seed: Seed): Reading | null {
  const p =
    how === 'colour' ? colour(frames, w, h, seed)
    : how === 'patch' ? patch(frames, w, h, seed, Math.max(6, Math.min(16, (Math.min(w, h) / 12) | 0)))
    : how === 'mover' ? mover(frames, w, h, seed)
    : edge(frames, w, h, seed, 'y', 5, 22);
  const J = judge(p, frames.length);
  return J && { p, J };
}

/** Share of the picture that changes, so camera shake and changing light show up. */
export function scene(frames: Frame[], w: number, h: number): { busy: number } {
  const pick = Array.from({ length: 15 }, (_, k) => frames[Math.round((k * (frames.length - 1)) / 14)].data);
  const still = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) still[i] = med(pick.map((d) => lum(d[i * 4], d[i * 4 + 1], d[i * 4 + 2])));
  const [C, R] = [8, 5];
  const cells: number[] = [];
  for (let f = 0; f < frames.length; f += 3) {
    const d = frames[f].data;
    const n = new Uint16Array(C * R);
    for (let y = 0; y < h; y += 2)
      for (let x = 0; x < w; x += 2) {
        const i = y * w + x;
        if (Math.abs(lum(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) - still[i]) > 12) n[(((y * R) / h) | 0) * C + (((x * C) / w) | 0)]++;
      }
    cells.push(n.filter((q) => q > ((w * h) / 4 / C / R) * 0.04).length / C / R);
  }
  return { busy: med(cells) };
}

/** Why this reading may be wrong, in words, or ''. Limits were set on the "tune" and real clips in evals/film; score a change there first. */
function doubt(how: Follower, all: Readings, busy: number): string {
  const { J } = all[how]!;
  const { ok, k } = J;
  const sizes = ok.map((q) => q.n).filter((n): n is number => !!n);
  const size = med(sizes);
  const jump = jerks(ok, k).worst / J.r;
  const seen = ok.length / J.n;
  const agrees = (other: Reading): boolean => {
    const at = new Map(other.J.ok.map((q) => [q.i, q[k]]));
    const d = ok.filter((q) => at.has(q.i)).map((q) => q[k] - at.get(q.i)!);
    if (d.length < ok.length * 0.6) return false;
    const c = med(d);
    return d.map((q) => Math.abs(q - c)).sort((a, b) => a - b)[(d.length * 0.95) | 0] < J.r * 0.05;
  };
  if (jump > 0.8) return 'It moves too fast for this video. Film it in slow motion.';
  if (k === 'y' && hits(ok)) return '';
  if (busy > 0.4) return 'The whole picture moves. Stand the phone on something and keep the light steady.';
  if (seen < 0.8) return 'It lost sight of the object for part of the clip.';
  // The same patch of colour, the same size, all the way.
  if (how === 'colour' && seen > 0.95 && jump < 0.25 && J.r > 25 && sizes.filter((q) => q > size * 1.5 || q < size / 1.5).length < sizes.length * 0.1) return '';
  if (Object.entries(all).some(([o, reading]) => o !== how && agrees(reading))) return '';
  const w = wobble(ok.map((q) => q.i / FPS), ok.map((q) => q[k]));
  return w && w.r2 > 0.96 && w.cycles > 2.5 && w.zeta < 0.3 ? '' : 'The other readings do not agree with this one.';
}

/** Fills in the doubts and gives the readings to offer, best first: the ones without a doubt lead. */
export function suggest(all: Readings, busy: number): Follower[] {
  const names = Object.keys(all) as Follower[];
  const top = Math.max(...names.map((k) => all[k]!.J.r));
  // ponytail: a hint, not a decision. A reading that barely moves is probably stuck on the background. The person picks.
  const cost = (k: Follower): number => all[k]!.J.cost + 0.04 * (1 - all[k]!.J.r / top);
  names.sort((a, b) => cost(a) - cost(b));
  for (const k of names) all[k]!.J.busy = busy;
  for (const k of names) all[k]!.doubt = doubt(k, all, busy);
  return names.sort((a, b) => +!!all[a]!.doubt - +!!all[b]!.doubt);
}
