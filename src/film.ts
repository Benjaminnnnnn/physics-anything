/**
 * Turns a clip into a motion you can use again. Runs the reader inside materials.html, so the website and
 * this command always agree. Motions are saved as small JSON files in the user's project.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { launchChromium } from './core/browser.js';
import { MATERIALS } from './physics/index.js';
import type { Material, Pose } from './physics/index.js';

export const MOTIONS_DIR = 'motions';
const PAGE = fileURLToPath(new URL('../materials.html', import.meta.url));
export const READERS = ['colour', 'patch', 'mover', 'edge'] as const;

export interface FilmOptions {
  /** Seconds into the clip to start reading. Five seconds are read. */
  start?: number;
  /** The thing to follow, in the pixels printed on the sheet. Leave out to get a sheet to choose from. */
  at?: [number, number];
  /** Frame that `at` refers to. */
  frame?: number;
  follow?: (typeof READERS)[number];
  name?: string;
  dir?: string;
  /** Save even when the reading may be wrong. */
  force?: boolean;
}

export interface SavedMotion {
  id: string;
  name: string;
  line: string;
  axis: 'x' | 'y';
  /** 1 is furthest from home, 0 is home. */
  curve: number[];
  ms: number;
  min: number;
  max: number;
  facts: [string, string][];
  how?: string;
  /** Why the reading may be wrong. Only present when it was saved with `force`. */
  doubt?: string;
  /** What was read, so it can be done again. */
  read: { clip: string; start: number; frame: number; at: [number, number]; follow: string };
}

export interface FilmResult {
  status: 'choose' | 'saved' | 'unsure' | 'nothing';
  message: string;
  /** JPEG. With a reading, the red circle shows what was followed. */
  sheet?: Buffer;
  width: number;
  height: number;
  frames: number;
  file?: string;
  motion?: SavedMotion;
  /** Every reading that found something, best first. */
  readings?: { follow: string; seen: string; warning: string }[];
}

type Read = Omit<FilmResult, 'sheet' | 'status' | 'message' | 'file' | 'motion'> & {
  sheet: string;
  follow?: string;
  motion?: Omit<SavedMotion, 'read' | 'id' | 'name'>;
};

/** Runs in the page, next to its own functions. A string, so TypeScript does not need to know them. */
const READ = `async ({ start, at, frame, follow }) => {
  const url = URL.createObjectURL(document.querySelector('#clip').files[0]), v = await openVideo(url);
  if (v.duration - start < .4) throw new Error('short');
  const clip = await videoFrames(v, start, SECS, () => true), { frames, w, h } = clip, n = frames.length;
  let track = null, extra = {};
  if (at) {
    const R = {};
    for (const [k] of READ) { const q = readOne(k, clip, { f: Math.min(n - 1, frame), x: at[0], y: at[1] }); if (q) R[k] = q; }
    const order = suggest(R, scene(frames, w, h).busy), k = follow ? (R[follow] && follow) : order[0];
    extra.readings = order.map(o => ({ follow: o, seen: Math.round(R[o].J.ok.length / n * 100) + '%', warning: R[o].doubt }));
    if (k) {
      const { line, axis, curve, ms, min, max, facts, how } = toMaterial(R[k].J, '', FPS, 0);
      track = R[k].p; extra.follow = k; extra.motion = { line, axis, curve, ms, min, max, facts, how };
    }
  }
  const cols = w > h ? 3 : 6, N = 12, c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = cols * (w + 6); c.height = Math.ceil(N / cols) * (h + 24); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.font = '600 13px sans-serif';
  for (let i = 0; i < N; i++) {
    const f = Math.round(i * (n - 1) / (N - 1)), X = i % cols * (w + 6), Y = (i / cols | 0) * (h + 24) + 20;
    g.fillStyle = '#000'; g.fillText('frame ' + f, X, Y - 6); g.putImageData(frames[f], X, Y);
    if (track) { const p = track[f]; if (p) for (const [s, l] of [['#fff', 5], ['#ff2a10', 2]]) { g.strokeStyle = s; g.lineWidth = l; g.beginPath(); g.arc(X + p.x, Y + p.y, 9, 0, 7); g.stroke(); } else { g.fillStyle = '#ff2a10'; g.fillText('lost', X + 6, Y + 16); } continue; }
    g.font = '10px sans-serif'; g.lineWidth = 1;
    for (let x = 0; x < w; x += 50) { g.strokeStyle = '#ffffff66'; g.beginPath(); g.moveTo(X + x + .5, Y); g.lineTo(X + x + .5, Y + h); g.stroke(); g.lineWidth = 2; g.strokeStyle = '#000'; g.strokeText(x, X + x + 2, Y + 10); g.lineWidth = 1; g.fillStyle = '#fff'; g.fillText(x, X + x + 2, Y + 10); }
    for (let y = 50; y < h; y += 50) { g.strokeStyle = '#ffffff66'; g.beginPath(); g.moveTo(X, Y + y + .5); g.lineTo(X + w, Y + y + .5); g.stroke(); g.lineWidth = 2; g.strokeStyle = '#000'; g.strokeText(y, X + 2, Y + y - 2); g.lineWidth = 1; g.fillStyle = '#fff'; g.fillText(y, X + 2, Y + y - 2); }
    g.font = '600 13px sans-serif';
  }
  return { width: w, height: h, frames: n, sheet: c.toDataURL('image/jpeg', .85).split(',')[1], ...extra };
}`;

async function readClip(file: string, args: object): Promise<Read> {
  const browser = await launchChromium();
  try {
    const page = await browser.newPage();
    await page.goto(`file://${PAGE}#use`);
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<input type="file" id="clip">'));
    await page.setInputFiles('#clip', file);
    return await page.evaluate(`(${READ})(${JSON.stringify(args)})`);
  } finally {
    await browser.close();
  }
}

const slug = (s: string): string =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^[-0-9]+|-+$/g, '') || 'motion';

export async function filmMotion(clip: string, options: FilmOptions = {}): Promise<FilmResult> {
  const { start = 0, at, frame = 0, follow, dir = MOTIONS_DIR, force } = options;
  if (!fs.existsSync(clip)) throw new Error(`There is no file at ${clip}. Give the path of a video on this computer.`);
  if (follow && !READERS.includes(follow)) throw new Error(`Cannot follow "${follow}". Use one of: ${READERS.join(', ')}.`);
  if (![start, frame, ...(at ?? [])].every((n) => Number.isFinite(n) && n >= 0)) throw new Error('start, frame and at must be numbers from 0 up.');
  const name = options.name ?? path.parse(clip).name;
  const id = slug(name);
  if (MATERIALS.some((m) => m.id === id)) throw new Error(`"${id}" is a built-in material. Choose another name.`);

  const args = { start, at, frame, follow };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'physics-anything-'));
  let r: Read;
  try {
    r = await readClip(clip, args).catch(async (err: Error) => {
      if (/\bshort\b/.test(err.message)) throw new Error('There is less than half a second of video after that start.');
      if (!/\bopen\b|\bslow\b/.test(err.message)) throw err;
      // iPhones save HEVC, which most Chromium builds cannot read.
      const mp4 = path.join(tmp, 'clip.mp4');
      try {
        await promisify(execFile)('ffmpeg', ['-v', 'error', '-ss', String(start), '-t', '5.5', '-i', path.resolve(clip), '-an', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '16', mp4]);
      } catch {
        throw new Error('This video format needs ffmpeg. Install it, or export the clip as MP4 (H.264).');
      }
      return readClip(mp4, { ...args, start: 0 });
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  const { sheet, follow: used, motion: found, ...rest } = r;
  const out = { ...rest, sheet: Buffer.from(sheet, 'base64') };
  if (!at) return { ...out, status: 'choose', message: 'Look at the sheet. Pick a frame where the moving thing is sharp, and give its position with "at" and "frame".' };
  if (!found || !used)
    return { ...out, status: 'nothing', message: follow ? `Following "${follow}" lost it. Leave "follow" out, or try another spot.` : 'Nothing there moved enough. Point at the moving thing itself, on a frame where it is sharp.' };
  const doubt = r.readings?.find((q) => q.follow === used)?.warning;
  const motion: SavedMotion = { id, name, ...found, ...(doubt ? { doubt } : {}), read: { clip: path.basename(clip), start, frame, at, follow: used } };
  if (doubt && !force)
    return { ...out, motion, status: 'unsure', message: `Not saved: ${doubt} Check the red circle on the sheet. Try another spot or "follow", or film it again. Only use force if the circle stays on the thing in every frame.` };
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${id}.json`);
  fs.writeFileSync(file, JSON.stringify(motion, null, 1).replace(/\n\s+(-?[\d.]+,?)(?=\n)/g, ' $1') + '\n');
  return { ...out, motion, file, status: 'saved', message: `Saved to ${file}. Check that the red circle stays on the thing in every frame before you use it.` };
}

/** A saved motion as a material, so everything that takes a material takes it too. */
export function toMaterial(m: SavedMotion): Material {
  if (!/^[a-z][a-z0-9-]*$/.test(m?.id) || !Array.isArray(m.curve) || m.curve.length < 2 || !m.curve.every(Number.isFinite) || !['x', 'y'].includes(m.axis))
    throw new Error('This is not a motion saved by "physics-anything film".');
  const last = m.curve.length - 1;
  const pose = (t: number, durationMs: number): Pose => {
    const u = Math.min(1, Math.max(0, t / durationMs));
    const i = Math.floor(u * last);
    const v = m.curve[i] + ((m.curve[i + 1] ?? m.curve[i]) - m.curve[i]) * (u * last - i);
    return { [m.axis]: v * (u > 0.8 ? 1 - ((u - 0.8) / 0.2) ** 2 : 1) }; // always ends at home
  };
  return {
    id: m.id, name: m.name, line: m.line, job: 'Filmed for this project.', fits: ['card', 'row', 'button'],
    ms: m.ms, min: m.min, max: m.max, falls: true, facts: m.facts,
    how: [m.doubt && `The reading may be wrong: ${m.doubt}`, m.how].filter(Boolean).join(' '),
    source: { url: m.read.clip, by: 'this project', license: 'check the clip' },
    parts: [{ pose }],
  };
}

/** The motions saved in this project. */
export function savedMotions(dir = MOTIONS_DIR): Material[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().flatMap((f) => {
    try {
      return [toMaterial(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))];
    } catch {
      return []; // someone else's JSON
    }
  });
}

/** Built-in materials and this project's own, by id. */
export function findMaterial(id: string, dir = MOTIONS_DIR): Material {
  const all = [...MATERIALS, ...savedMotions(dir)];
  const m = all.find((q) => q.id === id);
  if (!m) throw new Error(`No material called "${id}". Available: ${all.map((q) => q.id).join(', ')}.`);
  return m;
}
