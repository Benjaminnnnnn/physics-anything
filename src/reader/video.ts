/** Gets the pictures out of a video file, in the browser. */
import type { Frame } from './pixels.js';

/** Longest side of a frame, frames read each second, and how many seconds. */
export const WIDTH = 360;
export const FPS = 30;
export const SECONDS = 5;

export interface Clip {
  frames: Frame[];
  w: number;
  h: number;
}

/** Rejects with "open" when the browser cannot read the file, and "slow" when it takes too long. */
export async function openVideo(url: string): Promise<HTMLVideoElement> {
  const v = document.createElement('video');
  v.muted = v.playsInline = true;
  v.preload = 'auto';
  await new Promise((ok, no) => {
    v.onloadeddata = ok;
    v.onerror = () => no(new Error('open'));
    setTimeout(() => no(new Error('slow')), 10000);
    v.src = url;
    v.load(); // without this, iPhone Safari stops at the video's size and never loads a picture
  });
  if (!isFinite(v.duration)) {
    await new Promise((ok) => {
      v.onseeked = ok;
      v.currentTime = 1e7;
    });
    v.onseeked = null;
  }
  return v;
}

/** Null when `progress` returns false, which stops it. */
export async function videoFrames(v: HTMLVideoElement, start: number, seconds: number, progress: (share: number) => boolean | void = () => {}): Promise<(Clip & { frames: ImageData[] }) | null> {
  const seeked = (move?: () => void): Promise<void> =>
    new Promise((ok, no) => {
      const late = setTimeout(() => no(new Error('slow')), 8000);
      v.addEventListener('seeked', () => { clearTimeout(late); ok(); }, { once: true });
      move?.();
    });
  // "seeked" can come before the new picture is ready to draw, so also wait for the picture. It never comes when two samples share a frame, hence the limit.
  const go = async (at: number): Promise<void> => {
    const shown = 'requestVideoFrameCallback' in v && new Promise((ok) => v.requestVideoFrameCallback(ok));
    await seeked(() => { v.currentTime = at; });
    if (shown) await Promise.race([shown, new Promise((ok) => setTimeout(ok, 150))]);
  };
  const k = WIDTH / Math.max(v.videoWidth, v.videoHeight);
  const w = Math.round(v.videoWidth * k);
  const h = Math.round(v.videoHeight * k);
  const n = Math.floor(Math.min(seconds, v.duration - start) * FPS);
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  if (v.seeking) await seeked();
  // iPhone Safari stops after 30 frames if the video is scrolled out of sight, and at once if it leaves the page. So pin it to a corner and show the frames in its place.
  v.before(canvas);
  v.style.cssText = 'position:fixed;top:0;left:0;width:2px;height:2px;opacity:.01';
  const frames: ImageData[] = [];
  for (let i = 0; i < n; i++) {
    const at = Math.min(v.duration - 0.001, start + (i + 0.5) / FPS);
    if (Math.abs(v.currentTime - at) > 1e-4) await go(at);
    g.drawImage(v, 0, 0, w, h);
    frames.push(g.getImageData(0, 0, w, h));
    if (i % 6 === 0 && progress(i / n) === false) return null;
  }
  return { w, h, frames };
}
