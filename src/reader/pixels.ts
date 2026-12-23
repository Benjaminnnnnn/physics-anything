/** One picture of the clip: red, green, blue and alpha for each pixel. */
export interface Frame {
  data: Uint8ClampedArray;
}
/** Where the thing was in one frame. Null where it was not seen. */
export interface Spot {
  x: number;
  y: number;
  /** How well it matched, 0 to 1. */
  q: number;
  /** Its size in pixels, for the followers that know it. */
  n?: number;
  w?: number;
  h?: number;
}
export type Track = (Spot | null)[];
/** What was clicked: a frame and a place in it. */
export interface Seed {
  f: number;
  x: number;
  y: number;
}
export interface Blob {
  n: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export const med = (values: ArrayLike<number>): number => {
  const s = Array.from(values).sort((a, b) => a - b);
  return s[s.length >> 1];
};
export const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0);
export const n1 = (v: number): number => +v.toFixed(1);
export const lum = (r: number, g: number, b: number): number => 0.3 * r + 0.59 * g + 0.11 * b;

export function grey(d: Uint8ClampedArray, n: number): Float32Array {
  const g = new Float32Array(n);
  for (let i = 0; i < n; i++) g[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2];
  return g;
}

/** How far between samples the top of a peak lies, from the sample before, at and after it. */
export function peak(a: number, b: number, c: number): number {
  const d = a - 2 * b + c;
  return Math.abs(d) < 1e-9 ? 0 : Math.max(-0.5, Math.min(0.5, (a - c) / (2 * d)));
}

/** Every connected patch of a mask, with its middle and rough size. */
export function blobs(mask: Uint8Array, w: number, h: number): Blob[] {
  const seen = new Uint8Array(w * h);
  const out: Blob[] = [];
  const todo: number[] = [];
  const visit = (i: number): void => {
    if (!mask[i] || seen[i]) return;
    seen[i] = 1;
    todo.push(i);
  };
  for (let start = 0; start < w * h; start++) {
    visit(start);
    if (!todo.length) continue;
    let n = 0, sx = 0, sy = 0, xx = 0, yy = 0;
    while (todo.length) {
      const i = todo.pop()!;
      const x = i % w;
      const y = (i / w) | 0;
      n++;
      sx += x;
      sy += y;
      xx += x * x;
      yy += y * y;
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (y > 0) visit(i - w);
      if (y < h - 1) visit(i + w);
    }
    const mx = sx / n;
    const my = sy / n;
    out.push({ n, x: mx, y: my, w: 4 * Math.sqrt(Math.max(0.1, xx / n - mx * mx)), h: 4 * Math.sqrt(Math.max(0.1, yy / n - my * my)) });
  }
  return out;
}
