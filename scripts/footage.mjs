#!/usr/bin/env node
// Cuts the measured frames out of a clip into one picture, footage.avif: denoised, color corrected, sharpened, nothing drawn in.
// What to cut and which ffmpeg filters clean it up is in the material's measured.json.
//   node scripts/footage.mjs ball coin     needs ffmpeg with SVT-AV1 and the clips, see scripts/measure.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const sources = path.join(root, '.motion-lab/film-real/sources');
for (const id of process.argv.slice(2)) {
  const dir = path.join(root, 'src/physics/materials', id);
  const { read, footage: { box, from, count, every, size: [w, h], cols, filter } } = JSON.parse(fs.readFileSync(path.join(dir, 'measured.json'), 'utf8'));
  const k = read.crop[2] / read.size[0]; // pixels of the clip in one pixel of the points
  const cut = [box[2] * k, box[3] * k, read.crop[0] + box[0] * k, read.crop[1] + box[1] * k].map(Math.round).join(':');
  const pick = `select='between(n,${from},${from + (count - 1) * every})*not(mod(n-${from},${every}))'`;
  const clip = path.join(sources, fs.readdirSync(sources).find((f) => path.parse(f).name === id));
  const out = path.join(dir, 'footage.avif');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(read.start), '-i', clip, '-vf', [`fps=${read.fps}`, `crop=${cut}`, `scale=${w}:${h}:flags=lanczos`, filter, pick, `tile=${cols}x${Math.ceil(count / cols)}`, 'scale=out_color_matrix=bt709:out_range=pc,format=yuv420p'].join(','),
    '-frames:v', '1', '-c:v', 'libsvtav1', '-crf', '34', '-preset', '5', '-color_range', 'pc', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', out], { stdio: ['ignore', 'inherit', 'ignore'] });
  console.log(id, count, 'frames,', Math.round(fs.statSync(out).size / 1024), 'KB');
}
