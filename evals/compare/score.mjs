#!/usr/bin/env node
// Presses Run on every page run.mjs kept, reads the motion off the element, and sets it beside what the footage shows.
//   node evals/compare/score.mjs
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchChromium, MATERIALS } from '../../dist/index.js';

const dir = path.join(import.meta.dirname, 'runs');
const numbers = (id) => JSON.parse(fs.readFileSync(new URL(`../../src/physics/materials/${id}/measured.json`, import.meta.url))).numbers;

/** Where the element is, in small steps: [ms, x px, y px, lean in degrees]. Animations are moved through time by hand. A page that draws every frame itself gets a clock we turn. */
async function trace(browser, file, reducedMotion) {
  const p = await browser.newPage({ reducedMotion });
  const read = () => {
    const s = getComputedStyle(document.querySelector('#target')), m = new DOMMatrix(s.transform === 'none' ? '' : s.transform);
    const [tx = 0, ty = 0] = s.translate === 'none' ? [] : s.translate.split(' ').map(parseFloat);
    // Tipped in 3D: how far its face looks sideways. Flat: how far it is turned.
    const tipped = Math.hypot(m.m31, m.m32) > 1e-6, deg = 180 / Math.PI;
    return [m.m41 + tx, m.m42 + ty, tipped ? Math.asin(m.m31 / Math.hypot(m.m31, m.m32, m.m33)) * deg : Math.atan2(m.b, m.a) * deg + (parseFloat(s.rotate) || 0), tipped ? Math.acos(m.m33 / Math.hypot(m.m31, m.m32, m.m33)) * deg : 0];
  };
  await p.clock.install({ time: 0 });
  await p.goto(pathToFileURL(file).href);
  await p.clock.pauseAt(100000);
  const got = await p.evaluate((source) => {
    const read = (window.read = eval(source));
    document.querySelector('#run').click();
    const all = document.getAnimations();
    const length = Math.max(0, ...all.map((a) => a.effect.getComputedTiming().endTime));
    const properties = [...new Set(all.flatMap((a) => a.effect.getKeyframes().flatMap((k) => Object.keys(k))))].filter((k) => !['offset', 'computedOffset', 'easing', 'composite'].includes(k));
    all.forEach((a) => a.pause());
    const points = [];
    for (let t = 0; t < length; t += 1) {
      all.forEach((a) => (a.currentTime = t));
      points.push([t, ...read()]);
    }
    return { length: Math.round(length), properties, points };
  }, `(${read})`);
  if (!got.points.length) {
    for (let t = 0; t < 4000; t += 16) {
      got.points.push([t, ...(await p.evaluate(() => window.read()))]);
      await p.clock.runFor(16);
    }
    const last = got.points.findLastIndex((q) => q.slice(1).some((v) => Math.abs(v) > 0.05));
    got.points = got.points.slice(0, last + 2);
    got.length = last < 0 ? 0 : got.points.at(-1)[0];
    got.properties = ['drawn frame by frame'];
  }
  await p.close();
  return got;
}

/** Times and sizes of the turning points of a line that swings around 0. */
function turns(line) {
  const out = [];
  for (let i = 1; i < line.length - 1; i++) {
    const [t, v] = line[i];
    if (Math.abs(v) > 0.02 && (v - line[i - 1][1]) * (line[i + 1][1] - v) <= 0 && v !== line[i - 1][1]) out.push([t, Math.abs(v), Math.sign(v)]);
  }
  return out;
}
const n = (v, d = 0) => (Number.isFinite(v) ? v.toFixed(d) : '-');
const READ = {
  ball(points) {
    const y = points.map((p) => -p[2]), high = [y[0]];
    for (let i = 1; i < y.length - 1; i++) if (y[i] > 0.5 && y[i] > y[i - 1] && y[i] >= y[i + 1]) high.push(y[i]);
    return { 'speed kept, bounce 1': `${n(100 * Math.sqrt(high[1] / high[0]))}%`, 'bounce 2': `${n(100 * Math.sqrt(high[2] / high[1]))}%`, falls: `${n(high[0])} px` };
  },
  coin(points) {
    const all = turns(points.map((p) => [p[0], p[3]])).filter(([, v]) => v > 0.3), gap = all.slice(1).map((q, i) => q[0] - all[i][0]);
    return { 'first half wobble': `${n(gap[0])} ms`, last: `${n(gap.at(-1))} ms`, 'biggest lean': `${n(Math.max(...points.map((p) => p[4] || Math.abs(p[3]))))}°` };
  },
  door(points) {
    const x = points.map((p) => p[1]), at = (u) => x[Math.round(u * (x.length - 1))], speed = (a, b) => (at(a) - at(b)) / (b - a);
    return { 'speed near the end, against the middle': `${n(100 * (speed(0.85, 0.95) / speed(0.5, 0.6)))}%`, 'way covered in the first third': `${n(100 * (1 - at(1 / 3) / at(0)))}%` };
  },
  spring(points) {
    const by = [1, 2, 3].reduce((a, b) => (Math.max(...points.map((p) => Math.abs(p[b]))) > Math.max(...points.map((p) => Math.abs(p[a]))) ? b : a)), all = turns(points.map((p) => [p[0], p[by]]));
    const last = Math.min(all.length - 1, 5);
    return { 'wobbles a second': n((500 * last) / (all[last][0] - all[0][0]), 1), 'kept each wobble': `${n(100 * (all[last][1] / all[0][1]) ** (2 / last))}%`, 'biggest move': `${n(Math.max(...points.map((p) => Math.abs(p[by]))), 1)} ${by === 3 ? '°' : 'px'}` };
  },
};

const browser = await launchChromium();
const rows = await Promise.all(fs.readdirSync(dir).filter((d) => fs.existsSync(path.join(dir, d, 'run.json'))).map(async (name) => {
  const [id, side, run] = name.split('-'), file = path.join(dir, name, 'index.html');
  const [full, calm] = await Promise.all([trace(browser, file, 'no-preference'), trace(browser, file, 'reduce')]);
  const still = calm.points.every((p) => p.slice(1).every((v) => Math.abs(v) < 0.5));
  return { id, side, run: +run, length: full.length, still, properties: full.properties, read: full.points.length ? READ[id](full.points) : {} };
}));
await browser.close();
for (const { id, name } of MATERIALS.filter((m) => rows.some((r) => r.id === m.id))) {
  console.log(`\n${name}. In the footage: ${JSON.stringify(numbers(id))}`);
  for (const r of rows.filter((q) => q.id === id).sort((a, b) => a.side.localeCompare(b.side) || a.run - b.run)) console.log(`  ${r.side.padEnd(8)}${r.run}  ${String(r.length).padStart(4)} ms  ${r.still ? 'still when asked' : 'IGNORES reduced motion'}  ${Object.entries(r.read).map(([k, v]) => `${k} ${v}`).join(', ')}  [${r.properties}]`);
}
