/** What `physics-anything film` runs in a browser: reads a clip and draws the sheet an agent looks at. */
import { FOLLOWERS, readOne, scene, suggest, type Follower, type Readings } from './judge.js';
import { toMotion, type FilmedMotion } from './motion.js';
import type { Track } from './pixels.js';
import { FPS, openVideo, SECONDS, videoFrames } from './video.js';

export interface SheetOptions {
  start: number;
  at?: [number, number];
  frame: number;
  follow?: Follower;
}
export interface SheetResult {
  width: number;
  height: number;
  frames: number;
  /** JPEG, base64. */
  sheet: string;
  follow?: Follower;
  motion?: Pick<FilmedMotion, 'line' | 'axis' | 'curve' | 'ms' | 'min' | 'max' | 'facts' | 'how'>;
  /** Every reading that found something, best first. */
  readings?: { follow: string; seen: string; warning: string }[];
}

const RED = '#ff2a10';
const PICTURES = 12;

export async function readSheet(file: Blob, { start, at, frame, follow }: SheetOptions): Promise<SheetResult> {
  const v = await openVideo(URL.createObjectURL(file));
  if (v.duration - start < 0.4) throw new Error('short');
  document.body.append(v);
  const clip = (await videoFrames(v, start, SECONDS))!;
  const { frames, w, h } = clip;
  const n = frames.length;
  const found: Partial<SheetResult> = {};
  let track: Track | undefined;
  if (at) {
    const all: Readings = {};
    for (const k of Object.keys(FOLLOWERS) as Follower[]) {
      const reading = readOne(k, clip, { f: Math.min(n - 1, frame), x: at[0], y: at[1] });
      if (reading) all[k] = reading;
    }
    const order = suggest(all, scene(frames, w, h).busy);
    const pick = follow ?? order[0];
    found.readings = order.map((k) => ({ follow: k, seen: `${Math.round((all[k]!.J.ok.length / n) * 100)}%`, warning: all[k]!.doubt! }));
    if (all[pick]) {
      const { line, axis, curve, ms, min, max, facts, how } = toMotion(all[pick].J, '', FPS);
      track = all[pick].p;
      Object.assign(found, { follow: pick, motion: { line, axis, curve, ms, min, max, facts, how } });
    }
  }

  const cols = w > h ? 3 : 6;
  const canvas = Object.assign(document.createElement('canvas'), { width: cols * (w + 6), height: Math.ceil(PICTURES / cols) * (h + 24) });
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < PICTURES; i++) {
    const f = Math.round((i * (n - 1)) / (PICTURES - 1));
    const X = (i % cols) * (w + 6);
    const Y = ((i / cols) | 0) * (h + 24) + 20;
    g.font = '600 13px sans-serif';
    g.fillStyle = '#000';
    g.fillText(`frame ${f}`, X, Y - 6);
    g.putImageData(frames[f], X, Y);
    if (track) ring(g, track[f], X, Y);
    else grid(g, X, Y, w, h);
  }
  return { width: w, height: h, frames: n, sheet: canvas.toDataURL('image/jpeg', 0.85).split(',')[1], ...found };
}

/** What was followed, or the word "lost". */
function ring(g: CanvasRenderingContext2D, p: Track[number], X: number, Y: number): void {
  if (!p) {
    g.fillStyle = RED;
    g.fillText('lost', X + 6, Y + 16);
    return;
  }
  for (const [color, width] of [['#fff', 5], [RED, 2]] as const) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.arc(X + p.x, Y + p.y, 9, 0, 7);
    g.stroke();
  }
}

/** Pixel numbers every 50, to point with. */
function grid(g: CanvasRenderingContext2D, X: number, Y: number, w: number, h: number): void {
  g.font = '10px sans-serif';
  const rule = (x0: number, y0: number, x1: number, y1: number, label: number, x: number, y: number): void => {
    g.lineWidth = 1;
    g.strokeStyle = '#ffffff66';
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    g.lineWidth = 2;
    g.strokeStyle = '#000';
    g.strokeText(String(label), x, y);
    g.fillStyle = '#fff';
    g.fillText(String(label), x, y);
  };
  for (let x = 0; x < w; x += 50) rule(X + x + 0.5, Y, X + x + 0.5, Y + h, x, X + x + 2, Y + 10);
  for (let y = 50; y < h; y += 50) rule(X, Y + y + 0.5, X + w, Y + y + 0.5, y, X + 2, Y + y - 2);
}
