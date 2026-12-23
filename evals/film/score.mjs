#!/usr/bin/env node
// Scores "Film your own" against rendered clips whose motion is known. Runs the page's own code, cut out of materials.html.
//   node evals/film/score.mjs            tuning clips, one line each, then totals
//   node evals/film/score.mjs --hidden   hidden clips. Do not tune on these.
//   node evals/film/score.mjs --real     real clips, against positions marked by eye
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../..');
const clips = path.join(root, '.motion-lab/film-clips');
const spec = JSON.parse(fs.readFileSync(path.join(here, 'cases.json'), 'utf8'));
const cases = spec.cases.map(c => ({ ...spec.defaults, ...(c.clip ? spec.cases.find(q => q.id === c.clip) : {}), ...c }));
const arg = process.argv.slice(2), set = arg.includes('--real') ? 'real' : arg.includes('--hidden') ? 'hidden' : 'tune';
for (const c of JSON.parse(fs.readFileSync(path.join(here, 'real.json'), 'utf8')).cases) cases.push({ ...c, id: 'real/' + c.id, set: 'real', good: true });
const fileOf = c => c.set === 'real' ? path.join(root, '.motion-lab/film-real', c.id.slice(5) + '.webm') : path.join(clips, (c.clip ?? c.id) + '.json');

function page() {
  const h = fs.readFileSync(path.join(root, 'materials.html'), 'utf8');
  const cut = (a, b) => { const i = h.indexOf(a), j = h.indexOf(b, i); if (i < 0 || j < 0) throw new Error(`materials.html changed: cannot find "${a}"`); return h.slice(i, j); };
  const c = vm.createContext({ Math, Float32Array, Float64Array, Uint8ClampedArray, Uint8Array, Array, Date, Object, console });
  vm.runInContext(cut('const med=', '/* ---------- materials') + 'const TAU=2*Math.PI,clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),n1=v=>+v.toFixed(1);'
    + cut('function hops(', 'const POSE=') + cut('const FW=', 'async function openVideo') + cut('const READ=', 'let clip=null')
    + ';this.S={colour,hits,wobble,patch,mover,edge,judge,suggest,toMaterial,scene,FW,FPS,SECS}', c);
  return c.S;
}

const pc = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };

// Real clip: right means within 10% of the travel, or 2.5 px, at the marked frames. Marks are only good to about 2 px.
function runReal(c, S) {
  const file = fileOf(c), [iw, ih] = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]).toString().trim().split(',').map(Number);
  const k = S.FW / Math.max(iw, ih), w = Math.round(iw * k), h = Math.round(ih * k), buf = execFileSync('ffmpeg', ['-loglevel', 'error', '-t', String(S.SECS), '-i', file, '-vf', `fps=${S.FPS},scale=${w}:${h}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 4e9 });
  const n = Math.floor(buf.length / w / h / 4), frames = [...Array(n)].map((_, i) => ({ data: new Uint8ClampedArray(buf.buffer, buf.byteOffset + i * w * h * 4, w * h * 4) })), M = c.marks, m0 = M[c.click ?? 0], busy = S.scene(frames, w, h).busy;
  return [[0, 0], [.2, -.15], [-.2, .12]].map(([ox, oy]) => {
    const R = read(S, frames, w, h, { f: m0[0], x: m0[1] + ox * c.size, y: m0[2] + oy * (c.soft ? 10 : c.size) }), order = S.suggest(R, busy), out = {}, span = j => Math.max(...M.map(q => q[j])) - Math.min(...M.map(q => q[j]));
    for (const q of order) {
      const { J } = R[q], j = J.k === 'x' ? 1 : 2, at = new Map(J.ok.map(z => [z.i, z[J.k]])), d = M.filter(z => at.has(z[0])).map(z => at.get(z[0]) - z[j]), mid = pc(d, .5), err = d.length ? Math.max(...d.map(v => Math.abs(v - mid))) : 1e3;
      const m = S.toMaterial(J, 'x', S.FPS, 0), f = g => { const z = m.facts.find(a => a[0].startsWith(g)); return z && parseFloat(z[1]); }, said = f('Speed kept') !== undefined ? 'bounce' : f('Swings per') !== undefined ? 'swing' : 'path', num = c.kept && said === 'bounce' ? Math.abs((f('Second bounce') ?? f('Speed kept')) / 100 / c.kept[0] - 1) : null;
      const why = span(3 - j) > span(j) * 1.2 ? 'wrong direction' : err > Math.max(2.5, span(j) * .1) ? 'left the object' : d.length < M.length * .8 ? 'lost part of it' : c.kind && said !== c.kind ? `called it a ${said}` : num > .1 ? `number out by ${Math.round(num * 100)}%` : '';
      out[q] = { why, err: err / c.size, span: err / span(j), num, warn: R[q].doubt };
    }
    return { pick: order[0] ?? null, out };
  });
}
function read(S, frames, w, h, s) {
  const R = {}, r = Math.max(6, Math.min(16, Math.min(w, h) / 12 | 0));
  for (const [q, p] of Object.entries({ colour: S.colour(frames, w, h, s), patch: S.patch(frames, w, h, s, r), mover: S.mover(frames, w, h, s), edge: S.edge(frames, w, h, s, 'y', 5, 22) })) { const J = S.judge(p, frames.length); if (J) { J.n = frames.length; R[q] = { p, J }; } }
  return R;
}

function run(c, S) {
  if (c.set === 'real') return runReal(c, S);
  const file = path.join(clips, `${c.clip ?? c.id}`), T = JSON.parse(fs.readFileSync(file + '.json', 'utf8'));
  const k = S.FW / Math.max(T.w, T.h), w = Math.round(T.w * k), h = Math.round(T.h * k), size = T.size * k;
  const n = Math.floor(Math.min(S.SECS, T.truth.length / T.fps) * S.FPS), at = i => Math.min(T.truth.length - 1, Math.floor((i + .5) / S.FPS * T.fps)); // same frames the page asks the browser for
  let frames, busy;
  const load = () => { if (frames) return; const buf = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file + '.webm', '-vf', `scale=${w}:${h}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 4e9 }); frames = [...Array(n)].map((_, i) => ({ data: new Uint8ClampedArray(buf.buffer, buf.byteOffset + at(i) * w * h * 4, w * h * 4) })); };
  const soft = c.motion === 'foam' || c.motion === 'jelly', truth = [...Array(n)].map((_, i) => { const t = T.truth[at(i)]; return { x: t[0] * k, y: (soft ? t[2] : t[1]) * k }; });
  const want = c.motion === 'bounce' ? 'bounce' : ['swing', 'bob', 'jelly'].includes(c.motion) ? 'swing' : c.motion === 'still' ? 'nothing' : 'path';
  const known = want === 'bounce' ? [c.e[0]] : want === 'swing' ? [c.hz, Math.exp(-2 * Math.PI * c.zeta / Math.sqrt(1 - c.zeta ** 2))] : [];
  return [[0, 0], [.2, -.15], [-.2, .12]].map(([ox, oy]) => {       // three people, three slightly different clicks
    const f = 3, s = c.click === 'wall' ? { f, x: w * .82 + ox * 40, y: h * .3 + oy * 40 } : { f, x: truth[f].x + ox * size, y: truth[f].y + oy * (soft ? 20 : size) };
    const R = {}, r = Math.max(6, Math.min(16, Math.min(w, h) / 12 | 0));
    // The slow part, kept until the clip, the click or the readers change.
    const key = path.join(clips, 'cache', createHash('sha1').update(JSON.stringify([file, fs.statSync(file + '.json').mtimeMs, s]) + S.colour + S.patch + S.mover + S.edge + S.scene).digest('hex') + '.json');
    let raw; try { raw = JSON.parse(fs.readFileSync(key, 'utf8')); } catch {
      load(); raw = { p: { colour: S.colour(frames, w, h, s), patch: S.patch(frames, w, h, s, r), mover: S.mover(frames, w, h, s), edge: S.edge(frames, w, h, s, 'y', 5, 22) } };
      raw.busy = (busy ??= S.scene(frames, w, h).busy);
      fs.mkdirSync(path.dirname(key), { recursive: true }); fs.writeFileSync(key, JSON.stringify(raw)); }
    for (const [q, p] of Object.entries(raw.p)) { const J = S.judge(p, n); if (J) { J.n = n; R[q] = { p, J }; } }
    const order = S.suggest(R, raw.busy), out = {};
    for (const q of order) {
      const { J } = R[q], m = S.toMaterial(J, 'x', S.FPS, 0), off = pc(J.ok.map(z => z[J.k] - truth[z.i][J.k]), .5);
      const span = Math.max(...truth.map(z => z[J.k])) - Math.min(...truth.map(z => z[J.k])), other = J.k === 'x' ? 'y' : 'x', spanO = Math.max(...truth.map(z => z[other])) - Math.min(...truth.map(z => z[other]));
      const err = pc(J.ok.map(z => Math.abs(z[J.k] - truth[z.i][J.k] - off)), .95), fact = g => { const z = m.facts.find(a => a[0].startsWith(g)); return z && parseFloat(z[1]); };
      const said = fact('Speed kept') !== undefined ? 'bounce' : fact('Swings per') !== undefined ? 'swing' : 'path';
      const nums = said === 'bounce' ? [fact('Speed kept') / 100] : said === 'swing' ? [fact('Swings per'), fact('Swing kept') / 100] : [];
      const off100 = said === want ? nums.map((v, i) => Math.abs(v / known[i] - 1)) : [];
      // Wrong if it follows something else, says the wrong kind of motion, or gives a number more than 10% out.
      const why = want === 'nothing' ? 'nothing moved' : spanO > span * 1.2 ? 'wrong direction' : err > span * .1 && !(fact('Floor hits') && known.length) ? 'left the object' : J.ok.length < n * .8 && c.motion !== 'slide' ? 'lost part of it' : said !== want ? `called it a ${said}` : off100.some(v => v > .1) ? 'number out by ' + Math.round(Math.max(...off100) * 100) + '%' : '';
      out[q] = { why, err: err / size, span: err / (span || 1), num: off100.length ? Math.max(...off100) : null, warn: R[q].doubt };
    }
    return { pick: order[0] ?? null, out };
  });
}

if (arg[0] === '--one') { const S = page(); for (const id of arg.slice(1)) console.log(JSON.stringify({ id, r: run(cases.find(c => c.id === id), S) })); }
else {
  const ids = cases.filter(c => c.set === set && fs.existsSync(fileOf(c))).map(c => c.id), missing = cases.filter(c => c.set === set).length - ids.length;
  if (!ids.length) { console.error('No clips. Render them first, see evals/film/README.md'); process.exit(1); }
  const N = Math.min(5, os.cpus().length - 1), res = {};
  await Promise.all([...Array(N)].map((_, k) => new Promise((y, x) => { const mine = ids.filter((_, i) => i % N === k); if (!mine.length) return y(); let s = ''; const p = spawn(process.execPath, [fileURLToPath(import.meta.url), '--one', ...mine], { stdio: ['ignore', 'pipe', 'inherit'] }); p.stdout.on('data', d => s += d); p.on('close', e => { if (e) return x(new Error('scoring failed')); s.trim().split('\n').forEach(l => { const o = JSON.parse(l); res[o.id] = o.r; }); y(); }); })));
  const t = { shown: 0, follow: 0, followN: 0, num: 0, numN: 0, bad: 0, silent: 0, fine: 0, crying: 0, pick: 0, pickN: 0, bad3: 0, silent3: 0, fine3: 0, crying3: 0 }, p1 = v => (v * 100).toFixed(0).padStart(3) + '%';
  for (const id of ids) {
    const c = cases.find(q => q.id === id), rows = res[id];
    for (const { pick, out } of rows) {
      for (const o of Object.values(out)) { if (o.why) { t.bad3++; if (!o.warn) t.silent3++; } else { t.fine3++; if (o.warn) t.crying3++; } }
      if (c.good && Object.values(out).some(o => !o.why)) { t.pickN++; if (!out[pick].why) t.pick++; }
      if (c.good) { t.followN++; if (pick && out[pick].err <= .03) t.follow++; t.numN++; if (pick && !out[pick].why && (out[pick].num ?? 0) <= .05) t.num++; }
      if (!pick) continue; const o = out[pick]; t.shown++;
      if (o.why) { t.bad++; if (!o.warn) t.silent++; } else { t.fine++; if (o.warn) t.crying++; }
    }
    console.log(`${id.padEnd(23)}`, rows.map(({ pick, out }) => pick ? `${pick.padEnd(5)} ${p1(out[pick].err)} ${(out[pick].why || 'right').padEnd(18).slice(0, 18)}${out[pick].warn ? '(warned)' : '        '}` : 'refused'.padEnd(37)).join(' | '));
    if (arg.includes('-v')) for (const [q, o] of Object.entries(rows[0].out)) console.log('     ', q.padEnd(6), p1(o.err), 'of size,', p1(o.span), 'of travel', o.why || 'right', o.warn ? '| warned: ' + o.warn : '');
  }
  const f = (a, b) => b ? `${a} of ${b} (${Math.round(a / b * 100)}%)` : 'none';
  console.log(`\n${set} clips: ${ids.length}${missing ? `, ${missing} NOT RENDERED` : ''}. Three clicks each.\n`
    + `Stays on the object (within 3% of its size, 95% of frames): ${f(t.follow, t.followN)}\nKind and numbers right (within 5%): ${f(t.num, t.numN)}\nSuggested reading was right when one was: ${f(t.pick, t.pickN)}\n`
    + `Wrong and shown without a warning, suggested reading: ${f(t.silent, t.bad)}   any reading: ${f(t.silent3, t.bad3)}\nRight but warned about, suggested reading: ${f(t.crying, t.fine)}   any reading: ${f(t.crying3, t.fine3)}`);
}
