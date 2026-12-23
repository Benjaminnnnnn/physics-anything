/** Finds the physics in a list of positions: swings, bounces and floor hits. */
import { bounce, hops } from '../physics/motion.js';
import { med, sum } from './pixels.js';

/** Least squares for k unknowns. Null when the rows do not settle all of them. */
export function lsq(rows: number[][], y: number[]): number[] | null {
  const k = rows[0].length;
  const A = Array.from({ length: k }, () => new Float64Array(k + 1));
  rows.forEach((r, n) => {
    for (let i = 0; i < k; i++) {
      for (let j = 0; j < k; j++) A[i][j] += r[i] * r[j];
      A[i][k] += r[i] * y[n];
    }
  });
  for (let i = 0; i < k; i++) {
    let p = i;
    for (let j = i + 1; j < k; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
    [A[i], A[p]] = [A[p], A[i]];
    if (Math.abs(A[i][i]) < 1e-12) return null;
    for (let j = 0; j < k; j++)
      if (j !== i) {
        const f = A[j][i] / A[i][i];
        for (let c = i; c <= k; c++) A[j][c] -= f * A[i][c];
      }
  }
  return A.map((r, i) => r[k] / r[i]);
}

export interface Wobble {
  hz: number;
  /** Damping ratio: 0 never dies away. */
  zeta: number;
  /** 1 is a perfect match. */
  r2: number;
  amp: number;
  c: number[];
  cycles: number;
}

/** Damped oscillation: v = c + drift*t + e^(-zwt)(a cos wd t + b sin wd t). Searches w and z, solves the rest exactly. */
export function wobble(t: number[], v: number[]): Wobble | null {
  const n = v.length;
  const mean = sum(v) / n;
  const total = v.reduce((s, q) => s + (q - mean) ** 2, 0) || 1;
  const T = t[n - 1] - t[0];
  const dt = T / (n - 1);
  const t0 = t[0];
  interface Try { f: number; z: number; c: number[]; r2: number }
  const go = (f: number, z: number): Try | null => {
    const w = 2 * Math.PI * f;
    const wd = w * Math.sqrt(Math.max(1e-6, 1 - z * z));
    const rows = t.map((at) => {
      const q = at - t0;
      const e = Math.exp(-z * w * q);
      return [1, q / T, e * Math.cos(wd * q), e * Math.sin(wd * q)];
    });
    const c = lsq(rows, v);
    if (!c) return null;
    let miss = 0;
    rows.forEach((r, i) => (miss += (v[i] - r[0] * c[0] - r[1] * c[1] - r[2] * c[2] - r[3] * c[3]) ** 2));
    return { f, z, c, r2: 1 - miss / total };
  };
  let best: Try | null = null;
  for (let f = 0.8 / T; f < 0.45 / dt; f *= 1.02)
    for (const z of [0, 0.01, 0.02, 0.04, 0.07, 0.11, 0.17, 0.25, 0.35, 0.5, 0.7, 0.9]) {
      const q = go(f, z);
      if (q && (!best || q.r2 > best.r2)) best = q;
    }
  if (!best) return null;
  for (let sf = 0.01, sz = 0.3, k = 0; k < 40; k++) {
    let up = false;
    for (const [df, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const q = go(best.f * (1 + df * sf), Math.max(0, Math.min(0.98, best.z * (1 + dz * sz) + dz * 0.001)));
      if (q && q.r2 > best.r2 + 1e-9) [best, up] = [q, true];
    }
    if (!up) {
      sf /= 2;
      sz /= 2;
    }
  }
  return { hz: best.f, zeta: best.z, r2: best.r2, amp: Math.hypot(best.c[2], best.c[3]), c: best.c, cycles: best.f * T };
}

export interface Hits {
  s: number;
  /** Share of the time in the air kept from one flight to the next. */
  e: number[];
  /** Frames between floor hits. */
  gaps: number[];
  from: number;
}

/** Floor hits as sharp turns from down to up. Only their timing is used, and time in the air goes with speed, so a moving camera does not matter. */
export function hits(seen: { i: number; y: number }[]): Hits | null {
  const at = new Map(seen.map((q) => [q.i, q.y]));
  const line = (I: number[]): { m: number; b: number } | null => {
    const p = I.filter((i) => at.has(i)).map((i) => [i, at.get(i)!]);
    if (p.length < 2) return null;
    const mx = p.reduce((s, q) => s + q[0], 0) / p.length;
    const my = p.reduce((s, q) => s + q[1], 0) / p.length;
    const m = p.reduce((s, q) => s + (q[0] - mx) * (q[1] - my), 0) / p.reduce((s, q) => s + (q[0] - mx) ** 2, 0);
    return { m, b: my - m * mx };
  };
  const turns: { i: number; k: number; t: number }[] = [];
  for (const { i } of seen) {
    const a = line([i - 2, i - 1, i]);
    const b = line([i + 1, i + 2, i + 3]);
    if (!a || !b) continue;
    const t = (b.b - a.b) / (a.m - b.m);
    turns.push({ i, k: a.m - b.m, t: t > i - 1 && t < i + 2 ? t : i + 0.5 });
  }
  const top = Math.max(...turns.map((q) => q.k));
  const T = turns
    .filter((q) => q.k > Math.max(3, top * 0.1) && turns.every((z) => Math.abs(z.i - q.i) > 3 || z.k <= q.k))
    .map((q) => {
      const near = turns.filter((z) => Math.abs(z.i - q.i) < 2 && z.k > q.k * 0.4);
      return near.reduce((s, z) => s + z.t * z.k, 0) / near.reduce((s, z) => s + z.k, 0);
    });
  const gaps = T.slice(1).map((t, i) => t - T[i]);
  let best: Hits | null = null;
  // Real bounces get shorter by about the same share each time. Keep the longest run that does.
  for (let a = 0; a < gaps.length; a++)
    for (let b = a + 4; b <= gaps.length; b++) {
      const e = gaps.slice(a + 1, b).map((g, i) => g / gaps[a + i]);
      if (e.some((q) => q < 0.3 || q > 0.95)) break;
      const wide = Math.max(...e) - Math.min(...e);
      if (wide < 0.1 && (!best || e.length - 10 * wide > best.s)) best = { s: e.length - 10 * wide, e, gaps: gaps.slice(a, b), from: T[a] };
    }
  return best;
}

export interface Drop {
  floor: number;
  /** Speed kept at each hit. */
  e: number[];
  hit: number[];
}

/** Falls, hits the same floor at least twice, ends on it. Null when it does not. */
export function bounces(v: number[]): Drop | null {
  const n = v.length;
  const floor = Math.max(...v);
  const R = floor - Math.min(...v);
  if (floor - med(v.slice(-Math.max(3, (n * 0.12) | 0))) > R * 0.15) return null;
  const hit: number[] = [];
  for (let i = 1; i < n - 1; i++) {
    if (!(v[i] >= v[i - 1] && v[i] >= v[i + 1] && v[i] > floor - R * 0.17)) continue;
    const l = hit.at(-1);
    if (l !== undefined && Math.max(v[l], v[i]) - Math.min(...v.slice(l, i + 1)) < R * 0.035) {
      if (v[i] > v[l]) hit[hit.length - 1] = i;
    } else hit.push(i);
  }
  if (hit.length < 2) return null;
  const tops = [floor - Math.min(...v.slice(0, hit[0] + 1))];
  for (let k = 1; k < hit.length; k++) tops.push(floor - Math.min(...v.slice(hit[k - 1], hit[k] + 1)));
  const e = tops.slice(1).map((q, k) => Math.sqrt(q / tops[k]));
  return tops[0] > R * 0.8 && e.slice(0, 2).every((q) => q < 0.97) ? { floor, e, hit } : null;
}

/** A bounce rebuilt from the speed kept. Frames miss the moment of contact, so copying them leaves the thing hanging above the floor. Here every hit is on a sample, at exactly 0. */
export function clean(kept: number[], N = 240): { curve: number[]; all: number } {
  const speeds = hops(kept);
  const all = 1 + 2 * sum(speeds);
  const curve = Array.from({ length: N + 1 }, (_, i) => +bounce(i / N, kept).toFixed(3));
  let q = 1;
  for (const s of [0, ...speeds]) {
    q += 2 * s;
    curve[Math.round((q / all) * N)] = 0;
  }
  return { curve, all };
}

export type Dots = [number, number][];

/** Fits that bounce to a drop: hits are 1, 1+2a, 1+2a+2ab... fall times after letting go. Null if the footage does not look like it. */
export function fitDrop(drop: Drop, t: (i: number) => number, curve: Dots): { curve: number[]; len: number; dots: Dots; off: number } | null {
  const kept: number[] = [];
  const gap = (k: number): number => t(drop.hit[k + 1]) - t(drop.hit[k]);
  let s = 1;
  for (const [k, q] of drop.e.entries()) {
    if (k && (s * s < 0.04 || gap(k) >= gap(k - 1))) break; // too small to trust, or a longer flight: we missed a hit
    s *= q;
    kept.push(Math.min(q, 0.9));
  }
  const U = [1];
  for (const q of hops(kept)) U.push(U.at(-1)! + 2 * q);
  const H = drop.hit.slice(0, kept.length + 1).map((i) => t(i));
  const n = H.length;
  const mu = sum(U.slice(0, n)) / n;
  const mh = sum(H) / n;
  let fall = Math.max(1, H.reduce((a, h, k) => a + (h - mh) * (U[k] - mu), 0) / H.reduce((a, _, k) => a + (U[k] - mu) ** 2, 0));
  let t0 = mh - fall * mu;
  const c = clean(kept);
  // The hits give a first guess. Then line it up with every point, because smoothing moves a hit by a frame or two.
  const miss = (f: number, o: number): number => {
    const q = curve.filter(([i]) => i >= o && i <= o + f * c.all);
    return Math.sqrt(q.reduce((a, [i, v]) => a + (v - bounce((i - o) / f / c.all, kept)) ** 2, 0) / q.length);
  };
  let off = miss(fall, t0);
  for (let d = 1; d > 0.02; ) {
    const next = [[d, 0], [-d, 0], [0, d], [0, -d], [d, -d], [-d, d]].map(([a, b]) => [miss(fall + a, t0 + b), fall + a, t0 + b]).sort((a, b) => a[0] - b[0])[0];
    if (next[0] < off - 1e-6) [off, fall, t0] = next;
    else d /= 2;
  }
  const len = fall * c.all;
  const dots = curve.map(([i, v]): [number, number] => [+((i - t0) / len).toFixed(3), v]).filter((q) => q[0] >= 0 && q[0] <= 1);
  return fall > 1 && off < 0.08 ? { curve: c.curve, len, dots, off } : null;
}
