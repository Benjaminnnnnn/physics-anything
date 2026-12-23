#!/usr/bin/env node
// Reads a clip again and writes the points into a material's measured.json. Everything it needs to know is in that file.
//   node scripts/measure.mjs ball        needs ffmpeg and the clip at .motion-lab/film-real/sources/ball.*
//   (a cut of the clip works too: read.cutFrom says at which second of the clip it starts)
//   node scripts/measure.mjs ball --look  also saves a sheet with the reading drawn on the frames, to check by eye
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(import.meta.dirname, '..');
const [id, ...flags] = process.argv.slice(2);
const file = path.join(root, 'src/physics/materials', id ?? '', 'measured.json');
if (!id || !fs.existsSync(file)) throw new Error('Give the name of a folder in src/physics/materials that has a measured.json.');
const M = JSON.parse(fs.readFileSync(file, 'utf8'));
const sources = path.join(root, '.motion-lab/film-real/sources');
const clip = fs.readdirSync(sources).find((f) => path.parse(f).name === id);
if (!clip) throw new Error(`Put the clip at ${sources}/${id}.mp4 first. It comes from ${M.clip.url}`);

// The website's own readers, so a material is read the way "Film your own" would read it.
const html = fs.readFileSync(path.join(root, 'materials.html'), 'utf8');
const readers = vm.runInNewContext(`${html.slice(html.indexOf('const med='), html.indexOf('/* ---------- physics'))};({colour,patch,mover,edge})`, { Math, Float32Array, Uint8Array, Uint8ClampedArray, Array });

if (!M.read.follow) throw new Error(`${id} was not read by this script: ${M.read.by}`);
const { start, seconds, fps, crop, size: [w, h], follow } = M.read;
const filter = `fps=${fps},crop=${crop[2]}:${crop[3]}:${crop[0]}:${crop[1]},scale=${w}:${h}:flags=area`;
const grab = (extra = '') => execFileSync('ffmpeg', ['-v', 'error', '-ss', String(start), '-t', String(seconds), '-i', path.join(sources, clip), '-vf', filter + extra, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 4e9 });
const raw = grab();
const n = Math.floor(raw.length / w / h / 4);
const frames = Array.from({ length: n }, (_, i) => ({ data: new Uint8ClampedArray(raw.buffer, raw.byteOffset + i * w * h * 4, w * h * 4) }));

/** Whatever differs from the still picture inside a box, each frame on its own. For things that leave and come back. */
const inBox = ([x0, y0, x1, y1], least, dim) => {
  const sample = frames.filter((_, i) => i % Math.ceil(n / 25) === 0);
  const still = new Uint8Array(w * h);
  const grey = (d, i) => 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) still[y * w + x] = sample.map((f) => grey(f.data, y * w + x)).sort((a, b) => a - b)[sample.length >> 1];
  return frames.map(({ data }) => {
    let c = 0, sx = 0, sy = 0, cut = 0; // cut: how much of it is at the side of the box, so partly out of it
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (Math.abs(still[y * w + x] - grey(data, y * w + x)) > (dim ?? 45)) { c++; sx += x; sy += y; if (x === x0 || x === x1 - 1) cut++; }
    return c >= least && cut < 5 ? { x: sx / c, y: sy / c } : null;
  });
};
const round = (v) => +v.toFixed(1);
/** One thing to follow gives one list of [x, y] (or a single number for an edge), null where it was not seen. */
const read = ({ how, at: [x, y] = [], frame = 0, axis = 'y', reach = 22, radius = 15, box, least = 40, dim }) => {
  if (how === 'box') return inBox(box, least, dim).map((p) => p && [round(p.x), round(p.y)]);
  const seed = { f: frame, x, y };
  if (how === 'edge') return readers.edge(frames, w, h, seed, axis, 5, reach).map((p) => p && [round(p[axis])]);
  return readers[how](frames, w, h, seed, how === 'patch' ? radius : undefined).map((p) => p && [round(p.x), round(p.y)]);
};
const tracks = follow.map(read);
M.points = frames.map((_, i) => (tracks.length > 1 && follow[0].how === 'box' ? tracks.find((t) => t[i])?.[i] ?? null : tracks.every((t) => t[i]) ? tracks.flatMap((t) => t[i]) : null));
// Frames the readers cannot follow, such as a blurred first fall, can be marked by eye.
for (const [f, p] of Object.entries(M.read.marks ?? {})) M.points[f] = p;
const { points, ...rest } = M;
fs.writeFileSync(file, JSON.stringify(rest, null, 2).replace(/\n}$/, `,\n  "points": [\n    ${points.map((p) => JSON.stringify(p)).join(',\n    ')}\n  ]\n}\n`).replace(/\[\s+([-\d.,\s]+?)\s+\]/g, (_, v) => `[${v.replace(/\s+/g, ' ')}]`));
console.log(`${id}: ${n} frames, seen in ${points.filter(Boolean).length}`);

if (flags.includes('--look')) {
  const pick = Array.from({ length: Math.min(30, n) }, (_, i) => Math.round((i * (n - 1)) / (Math.min(30, n) - 1)));
  const sheet = Buffer.alloc(w * 6 * h * 5 * 4);
  pick.forEach((f, k) => {
    const F = Buffer.from(frames[f].data);
    const dot = (x, y) => { for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const X = Math.round(x) + i, Y = Math.round(y) + j; if (X >= 0 && Y >= 0 && X < w && Y < h && (Math.abs(i) < 2 || Math.abs(j) < 2)) F.set([255, 40, 20, 255], (Y * w + X) * 4); } };
    tracks.forEach((t, q) => { const p = t[f]; if (!p) return; const s = follow[q]; if (p.length === 2) dot(p[0], p[1]); else if (s.axis === 'x') dot(p[0], s.at[1]); else dot(s.at[0], p[0]); });
    for (let y = 0; y < h; y++) F.copy(sheet, ((Math.floor(k / 6) * h + y) * w * 6 + (k % 6) * w) * 4, y * w * 4, (y + 1) * w * 4);
  });
  const out = path.join(root, '.motion-lab', `look-${id}.jpg`);
  execFileSync('ffmpeg', ['-v', 'fatal', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w * 6}x${h * 5}`, '-i', '-', '-vf', 'scale=1500:-2', out], { input: sheet });
  console.log(out);
}
