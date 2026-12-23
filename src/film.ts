/**
 * Turns a clip into a motion you can use again. Runs src/reader in a browser, as the website does, so
 * the two always agree. Motions are saved as small JSON files in the user's project.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { launchChromium } from './core/browser.js';
import { MATERIALS } from './physics/index.js';
import type { Material } from './physics/index.js';
import { toMaterial, type SavedMotion } from './physics/saved.js';
import type { SheetOptions, SheetResult } from './reader/sheet.js';

export { toMaterial, type SavedMotion };

export const MOTIONS_DIR = 'motions';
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

/** The page the reader runs in. Nothing is on the network: every request is answered from this package's own files. */
const READER = 'http://reader.localhost/';
const HERE = fileURLToPath(new URL('.', import.meta.url));

async function readClip(file: string, options: SheetOptions): Promise<SheetResult> {
  const browser = await launchChromium();
  try {
    const page = await browser.newPage();
    await page.route('**/*', (route) => {
      const name = new URL(route.request().url()).pathname.slice(1);
      if (!name) return route.fulfill({ contentType: 'text/html', body: '<!doctype html><input type="file">' });
      return /^(reader|physics)\/[\w/-]+\.js$/.test(name) ? route.fulfill({ contentType: 'text/javascript', path: path.join(HERE, name) }) : route.abort();
    });
    await page.goto(READER);
    await page.setInputFiles('input', file);
    return await page.evaluate(async (opts) => {
      const reader = '/reader/index.js'; // a name, so TypeScript does not look for it on this computer
      const { readSheet } = await import(reader);
      return readSheet(document.querySelector('input')!.files![0], opts);
    }, options);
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
  let r: SheetResult;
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
