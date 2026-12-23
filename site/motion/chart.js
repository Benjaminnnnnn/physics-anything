/** The one line drawn in the chart, and the measured points behind it. 1 is furthest from home, 0 is home. */
import { falls } from '../../src/physics/motion.ts';
import { lsq } from '../../src/reader/fit.ts';
import { FOOTAGE } from './footage.js';

/** What to draw for each material: the value that moves most, and the clip's points as [share of the full motion's length, position]. */
const CHARTS = {
  coin: { value: (p) => -p.r / 16, seen: ({ more }) => more.lean },
  balloon: { value: (p) => p.r / 12, seen: (m) => swings(m, 0, 3) },
  cradle: {
    value: (p) => p.x,
    seen({ points }) {
      const from = 65,
        half = 37.8;
      return points.map((p, i) => p && i >= from && [(i - from) / (3.5 * half), (p[0] - (p[0] < 200 ? 142 : 251)) / 95]);
    },
  },
  metro: {
    value: (p) => p.x,
    seen({ points, read, numbers }) {
      const x = points.map((p) => p[0]),
        hi = Math.max(...x),
        lo = Math.min(...x),
        one = read.fps / numbers.hz,
        first = x.indexOf(hi);
      return points.map((p, i) => i >= first && i < first + one && [(i - first) / one, (2 * (p[0] - lo)) / (hi - lo) - 1]);
    },
  },
  spring: { value: (p) => p.y / 0.3, seen: (m) => swings(m, 0, 5) },
  book: {
    value: (p) => p.y,
    seen({ points }) {
      const y = points.map((p) => p[1]),
        hit = y.indexOf(Math.max(...y));
      return y.map((v, i) => i >= 5 && i <= hit + 12 && [(i - 4.5) / 21.5, Math.max(0, (y[hit] - v) / (y[hit] - y[0]) - (i > hit ? 1 : 0))]);
    },
  },
  door: { value: (p) => p.x, seen: ({ points }) => points.map((p, i) => i >= 5 && i <= 63 && [(i - 5) / 58, (p[0] - 167) / (points[5][0] - 167)]) },
  jelly: {
    value: (p) => p.y / 0.35,
    seen({ points, numbers: { wobble, damping } }) {
      // The fourth place, which the wave crosses in full view.
      const from = 180,
        w = (2 * Math.PI) / wobble,
        q = points
          .slice(from)
          .map((p, i) => [i, p?.[3]])
          .filter(([, v]) => v > 23);
      const c = lsq(
        q.map(([t]) => [1, t / 225, Math.exp(-damping * w * t) * Math.cos(w * t), Math.exp(-damping * w * t) * Math.sin(w * t)]),
        q.map(([, v]) => v),
      );
      const size = Math.hypot(c[2], c[3]),
        turn = (Math.atan2(-c[2], -c[3]) / 2 / Math.PI + 1) % 1; // where in its wobble it is at frame `from`
      return q.map(([t, v]) => {
        const u = t / wobble + turn - 1;
        return u >= 0 && u <= 2 && [(u / 2) * 0.65, ((c[0] + (c[1] * t) / 225 - v) / size) * Math.exp(damping * w * (1 - turn) * wobble)];
      });
    },
  },
  ball: {
    value: (p) => p.y,
    seen({ points, numbers: { kept } }) {
      const floor = 333,
        fall = 16.07,
        start = -2.9,
        drop = 297;
      return points.map((p, i) => p && [(i - start) / (fall * falls(kept)), (floor - p[1]) / drop]);
    },
  },
  stack: {
    value: (p) => p.y,
    seen({ points }) {
      // The clip is too short to show the fall curving, so the drop's size is unknown. The scale is set by the landing speed alone (3 drops of 0.3
      // in the time of the whole motion). What the dots do show is how much faster it leaves.
      const y = points.map((p) => p[1]),
        hit = y.indexOf(Math.max(...y)),
        px = 0.18 / (y[hit] - y[hit - 64]),
        speed = (y[hit] - y[hit - 32]) / 32;
      return y.map((v, i) => i >= hit - 64 && [0.2 + ((i - hit) * speed * px) / 3, -0.3 + (y[hit] - v) * px]);
    },
  },
};
function swings({ points, read: { fps }, numbers: { hz } }, col, count) {
  const one = fps / hz,
    whole = points.findIndex((_, i) => points.slice(i, i + Math.ceil(one * count)).every(Boolean)); // begin where a whole stretch was seen
  const q = points.map((p, i) => [i, p?.[col]]).filter(([i, v]) => v != null && i >= whole);
  const tail = q.slice(-Math.round(one * 2)),
    rest = (Math.max(...tail.map((p) => p[1])) + Math.min(...tail.map((p) => p[1]))) / 2;
  const first = q.slice(0, Math.ceil(one * 1.5)).reduce((a, b) => (Math.abs(b[1] - rest) > Math.abs(a[1] - rest) ? b : a));
  return q.map(([i, v]) => i >= first[0] && [(i - first[0]) / one / count, (v - rest) / (first[1] - rest)]);
}

/** The line, as a function of the share of the length. */
export function curveOf(m, durationMs, push = 1) {
  const value = CHARTS[m.id]?.value ?? ((p) => p[m.filmed.axis]);
  const each = durationMs * (1 - (m.stagger ?? 0));
  if (m.id === 'cradle') return (u) => m.parts.reduce((x, part) => x + value(part.pose(u * each, each, push)), 0); // the two ends take turns
  return (u) => value({ r: 0, x: 0, y: 0, ...m.parts[0].pose(u * durationMs, each, push) });
}

/** The filmed points that belong to a motion of this strength. A lower drop follows the same path and stops sooner. A coin is the other way round: a smaller spin is only the end of a big one. */
export function seenAt(m, push) {
  const all = m.filmed?.dots ?? CHARTS[m.id].seen(FOOTAGE[m.id].measured).filter((q) => q && q[0] >= 0 && q[0] <= 1);
  const kept = m.keeps?.(push) ?? 1;
  if (m.id !== 'coin') return all.map(([u, v]) => [u / kept, v]).filter(([u]) => u <= 1);
  const w = kept ** (1 / FOOTAGE.coin.measured.numbers.quicken);
  return all.map(([u, v]) => [1 - (1 - u) / w, v / w]).filter(([u]) => u >= 0);
}
