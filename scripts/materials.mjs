#!/usr/bin/env node
// Copies every material from its folder into materials.html and docs/materials-sources.md.   npm run materials
// npm test fails when either is out of date.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { MATERIALS } from '../dist/index.js';

const root = path.resolve(import.meta.dirname, '..');
const r = (v, n = 3) => +v.toFixed(n);
const read = (id) => JSON.parse(fs.readFileSync(path.join(root, 'src/physics/materials', id, 'measured.json'), 'utf8'));

/** The measured points as [share of the full motion's length, position], to draw behind the interface's own curve. */
const seen = {
  ball({ points, numbers: { kept } }, { falls }) {
    const floor = 333, fall = 16.07, start = -2.9, drop = 297;
    return points.map((p, i) => p && [(i - start) / (fall * falls(kept)), (floor - p[1]) / drop]);
  },
  balloon: (m) => swings(m, 0, 3),
  spring: (m) => swings(m, 0, 5),
  metro({ points, read, numbers }) {
    const x = points.map((p) => p[0]), hi = Math.max(...x), lo = Math.min(...x), one = read.fps / numbers.hz, first = x.indexOf(hi);
    return points.map((p, i) => i >= first && i < first + one && [(i - first) / one, (2 * (p[0] - lo)) / (hi - lo) - 1]);
  },
  stack({ points }) {
    // The clip is too short to show the fall curving, so the drop's size is unknown. The scale is set by the landing speed alone (3 drops of 0.3
    // in the time of the whole motion). What the dots do show is how much faster it leaves.
    const y = points.map((p) => p[1]), hit = y.indexOf(Math.max(...y)), px = 0.18 / (y[hit] - y[hit - 64]), speed = (y[hit] - y[hit - 32]) / 32;
    return y.map((v, i) => i >= hit - 64 && [0.2 + ((i - hit) * speed * px) / 3, -0.3 + (y[hit] - v) * px]);
  },
  cradle({ points }) {
    const from = 65, half = 37.8;
    return points.map((p, i) => p && i >= from && [(i - from) / (3.5 * half), (p[0] - (p[0] < 200 ? 142 : 251)) / 95]);
  },
  coin: ({ more }) => more.lean,
  door: ({ points }) => points.map((p, i) => i >= 5 && i <= 63 && [(i - 5) / 58, (p[0] - 167) / (points[5][0] - 167)]),
  book({ points }) {
    const y = points.map((p) => p[1]), hit = y.indexOf(Math.max(...y));
    return y.map((v, i) => i >= 5 && i <= hit + 12 && [(i - 4.5) / 21.5, Math.max(0, (y[hit] - v) / (y[hit] - y[0]) - (i > hit ? 1 : 0))]);
  },
  jelly({ points, numbers: { wobble, damping } }, { lsq }) {
    // The fourth place, which the wave crosses in full view.
    const from = 180, w = (2 * Math.PI) / wobble, q = points.slice(from).map((p, i) => [i, p?.[3]]).filter(([, v]) => v > 23);
    const c = lsq(q.map(([t]) => [1, t / 225, Math.exp(-damping * w * t) * Math.cos(w * t), Math.exp(-damping * w * t) * Math.sin(w * t)]), q.map(([, v]) => v));
    const size = Math.hypot(c[2], c[3]), turn = (Math.atan2(-c[2], -c[3]) / 2 / Math.PI + 1) % 1; // where in its wobble it is at frame `from`
    return q.map(([t, v]) => { const u = t / wobble + turn - 1; return u >= 0 && u <= 2 && [(u / 2) * 0.65, ((c[0] + (c[1] * t) / 225 - v) / size) * Math.exp(damping * w * (1 - turn) * wobble)]; });
  },
};
function swings({ points, read: { fps }, numbers: { hz } }, col, count) {
  const one = fps / hz, whole = points.findIndex((_, i) => points.slice(i, i + Math.ceil(one * count)).every(Boolean)); // begin where a whole stretch was seen
  const q = points.map((p, i) => [i, p?.[col]]).filter(([i, v]) => v != null && i >= whole);
  const tail = q.slice(-Math.round(one * 2)), rest = (Math.max(...tail.map((p) => p[1])) + Math.min(...tail.map((p) => p[1]))) / 2;
  const first = q.slice(0, Math.ceil(one * 1.5)).reduce((a, b) => (Math.abs(b[1] - rest) > Math.abs(a[1] - rest) ? b : a));
  return q.map(([i, v]) => i >= first[0] && [(i - first[0]) / one / count, (v - rest) / (first[1] - rest)]);
}

/** Every measured spot in a frame as x, y, x, y... An edge was read along one line, so its other number is where that line is. */
const spots = ({ read: { follow } }, p) => p && (follow?.some((f) => f.how === 'edge') ? p.flatMap((v, i) => (follow[i].axis === 'x' ? [v, follow[i].at[1]] : [follow[i].at[0], v])) : p);

/** The value that moves most. It is the one line in the chart. */
const main = (pose, ms) => ['x', 'y', 'r'].map((q) => { const v = Array.from({ length: 50 }, (_, i) => pose((i / 49) * ms, ms, 1)[q] ?? 0); return [q, Math.max(...v) - Math.min(...v)]; }).sort((a, b) => b[1] - a[1])[0][0];

export function pageData(html) {
  const maths = vm.runInNewContext(html.slice(html.indexOf('// Least squares for k'), html.indexOf('// Damped oscillation')) + html.slice(html.indexOf('function hops('), html.indexOf('function bounce(')) + ';({lsq,falls})', { Math, Float64Array });
  const film = {}, meas = {};
  for (const { id } of MATERIALS) {
    const m = read(id), { box, from, count, every, size, cols } = m.footage;
    const strip = fs.readFileSync(path.join(root, 'src/physics/materials', id, 'footage.avif')).toString('base64');
    meas[id] = m.numbers;
    film[id] = {
      fps: m.read.fps / every, box, size, cols, count, 
      trace: Array.from({ length: count }, (_, i) => spots(m, m.points[from + i * every]) ?? null),
      dots: seen[id](m, maths).filter((q) => q && q[0] >= 0 && q[0] <= 1).map((q) => q.map((v) => r(v))),
      src: `data:image/avif;base64,${strip}`,
    };
  }
  const mats = MATERIALS.map(({ id, name, line, job, ms, min, max, loop, source, facts, how, parts }) => ({ id, name, line, job, ms, min, max, main: main(parts[0].pose, ms), ...(loop && { loop }), src: source, facts, how }));
  return html
    .replace(/^const MEAS=.*$/m, () => `const MEAS=${JSON.stringify(meas)};`)
    .replace(/^const FILM=.*$/m, () => `const FILM=${JSON.stringify(film)};`)
    .replace(/^const MATS=\[[\s\S]*?^\];/m, () => `const MATS=[\n${mats.map((m) => ` ${JSON.stringify(m)}`).join(',\n')}\n];`);
}

export function sourcesTable(md) {
  const rows = MATERIALS.map(({ id, name, facts }) => { const { clip } = read(id); return `| [${name}](../src/physics/materials/${id}) | [${clip.title.replace(/\|/g, '/')}](${clip.url}) | ${clip.by} | ${clip.license} | ${facts.map(([l, v]) => `${l.toLowerCase()}: ${v}`).join('; ')} |`; });
  return md.replace(/(<!-- materials -->\n)[\s\S]*?(\n<!-- \/materials -->)/, (_, a, b) => `${a}| Material | Clip | By | License | Measured |\n| --- | --- | --- | --- | --- |\n${rows.join('\n')}${b}`);
}

if (process.argv[1] === import.meta.filename)
  for (const [file, make] of [['materials.html', pageData], ['docs/materials-sources.md', sourcesTable]]) {
    const at = path.join(root, file), before = fs.readFileSync(at, 'utf8'), after = make(before);
    if (after !== before) fs.writeFileSync(at, after);
    console.log(file, after === before ? 'is up to date' : 'updated');
  }
