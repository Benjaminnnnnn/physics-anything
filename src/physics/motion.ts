/** Small shared formulas for the materials. */
export const TAU = 2 * Math.PI;
export const clamp = (v: number, a = 0, b = 1): number => Math.max(a, Math.min(b, v));
/** Fades a wobble out so it ends exactly at rest. */
export const settle = (u: number): number => (u >= 1 ? 0 : (1 - u) ** 1.6);

/** Speeds after each hit. `kept` is the share of speed kept per bounce; the last value repeats. Bounces nobody would see (about 3 px on a card) are left out, so a lower drop has fewer. */
function hops(kept: number[], push: number): number[] {
  const out: number[] = [];
  for (let s = kept[0], k = 1; s * s > 0.027 / push; k++) {
    out.push(s);
    s *= kept[Math.min(k, kept.length - 1)];
  }
  return out;
}

/** Length of the whole bounce, counted in first falls. */
export const falls = (kept: number[], push: number): number => 1 + 2 * hops(kept, push).reduce((a, b) => a + b, 0);

/** Height (1 to 0) of a dropped thing at share `u` of its whole motion. */
export function bounce(u: number, kept: number[], push: number): number {
  const speeds = hops(kept, push);
  let q = u * falls(kept, push);
  if (q < 1) return 1 - q * q;
  q -= 1;
  for (const s of speeds) {
    if (q < 2 * s) return q * (2 * s - q);
    q -= 2 * s;
  }
  return 0;
}

export const youtube = (id: string, startSeconds: number, by: string) => ({
  url: `https://www.youtube.com/watch?v=${id}&t=${startSeconds}s`,
  by,
  license: 'CC BY',
});
