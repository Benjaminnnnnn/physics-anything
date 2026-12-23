// Every number a material uses must come out of the points in its own folder.
import { pageData, sourcesTable } from '../scripts/materials.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { MATERIALS } from '../dist/index.js';

const dir = new URL('../src/physics/materials/', import.meta.url);
const load = (id) => JSON.parse(fs.readFileSync(new URL(`${id}/measured.json`, dir), 'utf8'));
const html = fs.readFileSync(new URL('../materials.html', import.meta.url), 'utf8');
const { wobble, lsq } = vm.runInNewContext(html.slice(html.indexOf('// Least squares for k'), html.indexOf('const FILM=')) + ';({wobble,lsq})', { Math, Float64Array });

const near = (got, want, share, what) => assert.ok(Math.abs(got - want) <= Math.abs(want) * share, `${what}: the points give ${got.toFixed(4)}, the folder says ${want}`);
/** [frame, value] for the frames that were seen. */
const column = (m, c, from = 0, to = Infinity) => m.points.map((p, i) => [i, p?.[c]]).filter(([i, v]) => v != null && i >= from && i <= to);
const swing = (m, c) => { const q = column(m, c); return wobble(q.map(([i]) => i / m.read.fps), q.map(([, v]) => v)); };
const fit = (rows, y) => {
  const c = lsq(rows, y), mean = y.reduce((a, b) => a + b) / y.length;
  const miss = rows.reduce((s, r, i) => s + (y[i] - r.reduce((q, v, k) => q + v * c[k], 0)) ** 2, 0);
  return { c, match: 1 - miss / y.reduce((s, v) => s + (v - mean) ** 2, 0), miss };
};
const line = (pairs) => fit(pairs.map(([i]) => [1, i]), pairs.map(([, v]) => v)).c[1];

const checks = {
  ball(m, { kept }) {
    const floor = 333, tops = [[14, 32], [35, 46], [48, 57]].map(([a, b]) => floor - Math.min(...column(m, 1, a, b).map(([, v]) => v)));
    // The hand still holds it in frame 0, so its height before the fall comes from a parabola through the fall.
    const fall = column(m, 1, 0, 13), p = fit(fall.map(([i]) => [1, i, i * i]), fall.map(([, v]) => v)).c;
    const heights = [floor - (p[0] - p[1] ** 2 / 4 / p[2]), ...tops];
    kept.forEach((k, i) => near(Math.sqrt(heights[i + 1] / heights[i]), k, 0.08, `bounce ${i + 1}`));
  },
  balloon(m, n) { const q = swing(m, 0); near(q.hz, n.hz, 0.02, 'swings a second'); near(q.zeta, n.damping, 0.1, 'damping'); assert.ok(q.r2 > 0.98); },
  spring(m, n) { const q = swing(m, 0); near(q.hz, n.hz, 0.01, 'wobbles a second'); near(q.zeta, n.damping, 0.1, 'damping'); assert.ok(q.r2 > 0.98); },
  metro(m, n) { const q = swing(m, 0); near(q.hz, n.hz, 0.01, 'swings a second'); assert.equal(q.zeta, 0); assert.ok(q.r2 > 0.98); },
  stack(m, { kick }) {
    const y = column(m, 1), hit = y.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
    near(-line(column(m, 1, hit + 4, hit + 14)) / line(column(m, 1, hit - 14, hit - 4)), kick, 0.05, 'speed leaving against landing');
  },
  cradle(m, { kept }) {
    const home = 142, left = column(m, 0).filter(([, x]) => x < 200), tops = [];
    left.forEach((p, k) => { if (!k || p[0] - left[k - 1][0] > 5) tops.push(p); else if (p[1] < tops.at(-1)[1]) tops[tops.length - 1] = p; });
    assert.ok(tops.length >= 4, 'at least four swings on the left');
    near(((home - tops.at(-1)[1]) / (home - tops[0][1])) ** (1 / (tops.length - 1)), kept, 0.02, 'swing kept');
    const gaps = tops.slice(1).map((p, i) => p[0] - tops[i][0]);
    assert.ok(Math.max(...gaps) - Math.min(...gaps) <= 2, `round trips take ${gaps.join(', ')} frames`);
  },
  coin(m, { quicken }) {
    const powers = m.more.rows.map((turns) => {
      let best = { match: 0 };
      for (let q = 0.3; q < 1.2; q += 0.01) { const f = fit(turns.map((t) => [1, t ** q]), turns.map((_, i) => i / 2)); if (f.match > best.match) best = { q, match: f.match }; }
      assert.ok(best.match > 0.999, 'the rule fits every spin');
      return best.q;
    });
    near(powers.reduce((a, b) => a + b) / powers.length, quicken, 0.02, 'power');
  },
  jelly(m, n) {
    // One wave through all six places: same wobble, same damping, each place with its own delay. Readings at 23 or less touch the top of the picture.
    const from = 180, places = m.points[from].map((_, c) => column(m, c, from).filter(([, v]) => v > 23));
    let best = { miss: Infinity };
    for (let period = 90; period <= 150; period += 2) for (let z = 0; z < 0.25; z += 0.01) {
      const w = (2 * Math.PI) / period;
      const fits = places.map((q) => fit(q.map(([i]) => { const t = i - from, d = Math.exp(-z * w * t); return [1, t / 225, d * Math.cos(w * t), d * Math.sin(w * t)]; }), q.map(([, v]) => v)));
      const miss = fits.reduce((s, f) => s + f.miss, 0);
      if (miss < best.miss) best = { miss, period, z, fits };
    }
    near(best.period, n.wobble, 0.05, 'frames per wobble');
    near(best.z, n.damping, 0.15, 'damping');
    let last; const delay = best.fits.map(({ c }) => { let d = Math.atan2(c[3], c[2]) / 2 / Math.PI; while (last != null && d < last - 0.3) d++; return (last = d); });
    near(delay.at(-1) - delay[0], n.cross, 0.1, 'wobbles between the first and last place');
  },
  book(m, { slide, ease, land }) {
    const x = m.points.map((p) => p[0]), y = m.points.map((p) => p[1]), hit = y.indexOf(Math.max(...y)), drop = y[hit] - y[0];
    assert.ok(y.slice(hit).every((v, i, a) => !i || v <= a[i - 1] + 2) && Math.min(...y.slice(hit)) > y[hit] - drop * 0.05, 'it does not bounce');
    near((x[hit] - x.at(-1)) / drop, slide, 0.05, 'slide');
    const left = x.slice(hit, hit + 12).map((v) => (v - x.at(-1)) / (x[hit] - x.at(-1)));
    near(left.reduce((a, b) => a + b) / 12, (1 + 1 / 24) / (ease + 1), 0.08, 'how it slows down');
    const go = y.findIndex((v) => v > y[0] + 12);
    near((hit - go + 2) / (hit - go + 2 + 12), land, 0.1, 'when it lands');
  },
  door(m) {
    const doors = [column(m, 0, 5, 62), m.more.rows[0].map((v, i) => [i, v]).filter(([i, v]) => v != null && i >= 10 && i <= 62)];
    for (const q of doors) {
      const best = (steady) => { let b = 0; for (let tau = 0.8; tau < 60; tau *= 1.03) b = Math.max(b, fit(q.map(([i]) => (steady ? [1, i, Math.exp(-(i - q[0][0]) / tau)] : [1, Math.exp(-(i - q[0][0]) / tau)])), q.map(([, v]) => v)).match); return b; };
      assert.ok(best(true) > 0.99 && 1 - best(false) > 10 * (1 - best(true)), `rush then steady ${best(true).toFixed(4)}, ease-out ${best(false).toFixed(4)}`);
    }
  },
};

for (const { id, source } of MATERIALS)
  test(`${id}: the numbers come from the points`, () => {
    const m = load(id);
    assert.ok(m.clip.title && m.clip.by && /^https:\/\//.test(m.clip.url) && /^CC (BY|BY-SA|0)\b/.test(m.clip.license), 'the clip has a link, an author and an open licence');
    assert.deepEqual(source, m.clip);
    checks[id](m, m.numbers);
  });

test('every material shows real frames, and the page and the docs hold what the folders hold', () => {
  for (const { id } of MATERIALS) assert.ok(fs.statSync(new URL(`../src/physics/materials/${id}/footage.avif`, import.meta.url)).size > 1e4, `${id} has no footage`);
  for (const [file, make] of [['materials.html', pageData], ['docs/materials-sources.md', sourcesTable]]) {
    const now = fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.ok(make(now) === now, `${file} is out of date. Run: npm run materials`);
  }
});
