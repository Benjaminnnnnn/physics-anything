/** Four ways to follow a thing through a clip, each starting from a click. */
import { blobs, grey, lum, med, peak, type Blob, type Frame, type Seed, type Track } from './pixels.js';

const empty = (frames: Frame[]): Track => Array(frames.length).fill(null);
const nearest = <T extends { cost: number }>(all: T[]): T | undefined => all.sort((a, b) => a.cost - b.cost)[0];

/** Follows the clicked bit of picture. Best for solid things that move as one piece. */
export function patch(frames: Frame[], w: number, h: number, seed: Seed, r = 15): Track {
  const G = frames.map((f) => grey(f.data, w * h));
  const N = (2 * r + 1) ** 2;
  type Look = { t: Float32Array; s: number };
  const cut = (g: Float32Array, x: number, y: number): Look => {
    const t = new Float32Array(N);
    let m = 0, k = 0, s = 0;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) m += t[k++] = g[(y + j) * w + x + i];
    m /= N;
    for (k = 0; k < N; k++) s += (t[k] -= m) ** 2;
    return { t, s: Math.sqrt(s) || 1 };
  };
  /** Normalised cross-correlation: 1 is the same picture, whatever its brightness. */
  const ncc = (g: Float32Array, look: Look, x: number, y: number): number => {
    if (x < r || y < r || x >= w - r || y >= h - r) return -1;
    let m = 0, q = 0, c = 0, k = 0;
    for (let j = -r; j <= r; j++) {
      let p = (y + j) * w + x - r;
      for (let i = -r; i <= r; i++) {
        const v = g[p++];
        m += v;
        q += v * v;
        c += v * look.t[k++];
      }
    }
    return c / (Math.sqrt(Math.max(1, q - (m * m) / N)) * look.s);
  };
  const sx = Math.max(r, Math.min(w - r - 1, seed.x | 0));
  const sy = Math.max(r, Math.min(h - r - 1, seed.y | 0));
  const first = cut(G[seed.f], sx, sy);
  const out = empty(frames);
  out[seed.f] = { x: sx, y: sy, q: 1 };
  for (const dir of [1, -1]) {
    let x = sx, y = sy, vx = 0, vy = 0, miss = 0, latest = first;
    for (let f = seed.f + dir; f >= 0 && f < frames.length; f += dir) {
      const R = 16 + miss * 6;
      const g = G[f];
      const px = Math.round(x + vx);
      const py = Math.round(y + vy);
      // The first look wins. The latest look helps through blur and turning.
      const score = (X: number, Y: number): number => Math.max(ncc(g, first, X, Y), ncc(g, latest, X, Y) - 0.06);
      let b = -1, bx = px, by = py;
      for (let Y = py - R; Y <= py + R; Y += 2)
        for (let X = px - R; X <= px + R; X += 2) {
          const s = score(X, Y) - 0.0015 * Math.hypot(X - px, Y - py);
          if (s > b) [b, bx, by] = [s, X, Y];
        }
      const cx = bx;
      const cy = by;
      b = -1;
      for (let Y = cy - 1; Y <= cy + 1; Y++)
        for (let X = cx - 1; X <= cx + 1; X++) {
          const s = score(X, Y);
          if (s > b) [b, bx, by] = [s, X, Y];
        }
      if (b < 0.55) {
        if (++miss > 6) break;
        vx = vy = 0;
        continue;
      }
      const fx = bx + peak(score(bx - 1, by), b, score(bx + 1, by));
      const fy = by + peak(score(bx, by - 1), b, score(bx, by + 1));
      vx = miss ? 0 : fx - x;
      vy = miss ? 0 : fy - y;
      x = fx;
      y = fy;
      miss = 0;
      out[f] = { x, y, q: b };
      if (b > 0.8 && bx >= r && by >= r && bx < w - r && by < h - r) latest = cut(g, bx, by);
    }
  }
  return out;
}

/** Strongest edge along the column (axis 'y') or row (axis 'x') through the click. For soft things that change shape. */
export function edge(frames: Frame[], w: number, h: number, seed: Seed, axis: 'x' | 'y' = 'y', half = 5, win = 9): Track {
  const out = empty(frames);
  const L = axis === 'y' ? h : w;
  const line = (f: number): Float32Array => {
    const d = frames[f].data;
    const a = new Float32Array(L);
    for (let i = 0; i < L; i++) {
      let s = 0;
      for (let k = -half; k <= half; k++) {
        const x = axis === 'y' ? Math.min(w - 1, Math.max(0, (seed.x + k) | 0)) : i;
        const y = axis === 'y' ? i : Math.min(h - 1, Math.max(0, (seed.y + k) | 0));
        const p = (y * w + x) * 4;
        s += lum(d[p], d[p + 1], d[p + 2]);
      }
      a[i] = s / (2 * half + 1);
    }
    return a;
  };
  const slope = (a: Float32Array): Float32Array => {
    const g = new Float32Array(L);
    for (let i = 2; i < L - 2; i++) g[i] = (a[i + 1] + a[i + 2] - a[i - 1] - a[i - 2]) / 2;
    return g;
  };
  const s0 = (axis === 'y' ? seed.y : seed.x) | 0;
  const g0 = slope(line(seed.f));
  let at = s0;
  for (let i = s0 - 8; i <= s0 + 8; i++) if (Math.abs(g0[i] || 0) > Math.abs(g0[at])) at = i;
  const sign = Math.sign(g0[at]) || 1;
  const amp = Math.abs(g0[at]);
  for (const dir of [1, -1]) {
    let p = at, v = 0, miss = 0;
    for (let f = dir > 0 ? seed.f : seed.f - 1; f >= 0 && f < frames.length; f += dir) {
      const g = slope(line(f));
      const lo = Math.max(3, Math.round(p + v) - win - miss * 2);
      const hi = Math.min(L - 4, Math.round(p + v) + win + miss * 2);
      let b = 0, bi = -1;
      for (let i = lo; i <= hi; i++) {
        const s = g[i] * sign - 0.02 * amp * Math.abs(i - p - v);
        if (s > b) [b, bi] = [s, i];
      }
      if (bi < 0 || b < amp * 0.2) {
        if (++miss > 8) break;
        v = 0;
        continue;
      }
      const q = bi + peak(g[bi - 1] * sign, g[bi] * sign, g[bi + 1] * sign);
      v = miss ? 0 : (q - p) * 0.6;
      p = q;
      miss = 0;
      out[f] = { x: axis === 'y' ? seed.x : p, y: axis === 'y' ? p : seed.y, q: Math.min(1, b / amp) };
    }
  }
  return out;
}

/** Whatever differs from the still background, nearest to where the click was heading. For small, fast, blurry things. */
export function mover(frames: Frame[], w: number, h: number, seed: Seed, least = 48): Track {
  const pick = Array.from({ length: 15 }, (_, k) => frames[Math.round((k * (frames.length - 1)) / 14)].data);
  const still = new Uint8ClampedArray(w * h * 3);
  for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) still[i * 3 + c] = med(pick.map((d) => d[i * 4 + c]));
  const moving = (f: number): Blob[] => {
    const d = frames[f].data;
    const m = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++)
      m[i] = Math.abs(d[i * 4] - still[i * 3]) + Math.abs(d[i * 4 + 1] - still[i * 3 + 1]) + Math.abs(d[i * 4 + 2] - still[i * 3 + 2]) > least ? 1 : 0;
    return blobs(m, w, h).filter((b) => b.n > 5);
  };
  const near = (all: Blob[], x: number, y: number, n: number) => nearest(all.map((b) => ({ b, cost: Math.hypot(b.x - x, b.y - y) + 6 * Math.abs(Math.log(b.n / n)) })));
  const start = near(moving(seed.f), seed.x, seed.y, 60)?.b;
  const out = empty(frames);
  if (!start) return out;
  out[seed.f] = { x: start.x, y: start.y, q: 1, w: start.w, h: start.h };
  for (const dir of [1, -1]) {
    let p = start, vx = 0, vy = 0, miss = 0;
    for (let f = seed.f + dir; f >= 0 && f < frames.length; f += dir) {
      const z = near(moving(f), p.x + vx, p.y + vy, start.n);
      if (!z || z.cost > 22 + Math.hypot(vx, vy) * 1.6 + miss * 10) {
        if (++miss > 7) break;
        continue;
      }
      vx = miss ? 0 : z.b.x - p.x;
      vy = miss ? 0 : z.b.y - p.y;
      p = z.b;
      miss = 0;
      out[f] = { x: p.x, y: p.y, q: 1, w: p.w, h: p.h };
    }
  }
  return out;
}

/** Follows the colour under the click, so it works when the camera moves too. */
export function colour(frames: Frame[], w: number, h: number, seed: Seed): Track {
  const D = frames[seed.f].data;
  const under: number[] = [];
  for (let j = -2; j <= 2; j++)
    for (let i = -2; i <= 2; i++) {
      const x = (seed.x | 0) + i;
      const y = (seed.y | 0) + j;
      if (x >= 0 && y >= 0 && x < w && y < h) under.push((y * w + x) * 4);
    }
  type RGB = [number, number, number];
  const first = [0, 1, 2].map((k) => med(under.map((i) => D[i + k]))) as RGB;
  const vivid = Math.max(...first) - Math.min(...first) > 60;
  let c = first;
  let cy = lum(...c);
  // Leans on hue, so shading and highlights stay part of the object.
  const far = (d: Uint8ClampedArray, i: number): number => {
    const y = lum(d[i], d[i + 1], d[i + 2]);
    return Math.hypot(d[i] - y - c[0] + cy, d[i + 2] - y - c[2] + cy, (y - cy) * 0.45);
  };
  // The cut-off is halfway between the object and a typical bit of the picture.
  const all: number[] = [];
  for (let i = 0; i < w * h; i += 7) all.push(far(D, i * 4));
  const most = Math.max(10, Math.min(45, med(all) * 0.5));
  const find = (f: number): Blob[] => {
    const d = frames[f].data;
    const m = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) m[i] = far(d, i * 4) < most ? 1 : 0;
    return blobs(m, w, h).filter((b) => b.n > 8);
  };
  // The light on a thing changes as it moves, so let the colour drift a little towards what was just matched. Only for vivid things: grey would drift on to anything.
  const learn = (f: number, b: Blob): void => {
    const d = frames[f].data;
    const q: number[][] = [[], [], []];
    const R = (Math.sqrt(b.n / 3.14) * 0.6) | 0;
    for (let y = -R; y <= R; y += 2)
      for (let x = -R; x <= R; x += 2) {
        const i = (((b.y + y) | 0) * w + ((b.x + x) | 0)) * 4;
        if (i >= 0 && i < d.length && far(d, i) < most) for (let k = 0; k < 3; k++) q[k].push(d[i + k]);
      }
    if (q[0].length > 5) {
      c = c.map((v, k) => v + (med(q[k]) - v) * 0.2) as RGB;
      cy = lum(...c);
    }
  };
  const out = empty(frames);
  const start = nearest(find(seed.f).map((b) => ({ b, cost: Math.hypot(b.x - seed.x, b.y - seed.y) - Math.sqrt(b.n / 3.14) })))?.b;
  if (!start) return out;
  out[seed.f] = { x: start.x, y: start.y, q: 1, n: start.n };
  for (const dir of [1, -1]) {
    let p = start, vx = 0, vy = 0, miss = 0;
    c = first;
    cy = lum(...c);
    for (let f = seed.f + dir; f >= 0 && f < frames.length; f += dir) {
      const z = nearest(
        find(f).map((b) => {
          const onward = Math.hypot(b.x - p.x - vx, b.y - p.y - vy);
          const turned = Math.hypot(b.x - p.x, b.y - p.y) + 3;
          return { b, cost: Math.min(onward, turned) + 14 * Math.abs(Math.log(b.n / p.n)) };
        })
      );
      if (!z || z.cost > (vivid ? Math.max(30, Math.sqrt(start.n) * 1.5) : 30) + Math.hypot(vx, vy) * 1.2 + miss * 10) {
        if (++miss > 7) break;
        continue;
      }
      vx = miss ? 0 : z.b.x - p.x;
      vy = miss ? 0 : z.b.y - p.y;
      p = z.b;
      miss = 0;
      if (vivid) learn(f, p);
      out[f] = { x: p.x, y: p.y, q: 1, n: p.n };
    }
  }
  return out;
}
