/** Saves the camera and the interface side by side as a video. Every frame is drawn first, then played into the recorder, so a slow computer still gives a smooth one. */
import { $, $$, clone } from '../lib/dom.js';
import { pushOf } from '../../src/physics/css.ts';
import { camera, frameAt, runs } from '../motion/camera.js';
import { credit, isReal } from '../motion/footage.js';
import { rig } from '../motion/rig.js';

const [WIDTH, HEIGHT] = [1080, 540];
const TYPES = ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
const xml = (node) => new XMLSerializer().serializeToString(node);

/** A web page as a picture. An SVG picture cannot reach outside itself, so it carries the styles and drawings along. */
async function picture(box) {
  const styles = $$('style').map(xml).join('') + '<style>.vid{left:0}</style>';
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">${styles}${xml($('#drawings'))}<foreignObject width="${WIDTH}" height="${HEIGHT}">${xml(box)}</foreignObject></svg>`,
  )}`;
  await image.decode();
  return image;
}

async function drawFrames(m, kind, durationMs, strength, g, progress) {
  const cam = camera(m);
  const length = runs(m, cam, durationMs, 2600);
  const box = clone('video', { name: m.name, by: isReal(m) ? `Footage: ${credit(m)}` : 'Measured from a phone video' }).firstElementChild;
  $('div', box).append(cam.el);
  document.body.append(box);
  const frames = [];
  try {
    const moving = rig($('.ui', box), m, kind, durationMs, strength);
    const step = Math.max(1000 / 60, durationMs / 70);
    for (let t = 0; t <= length; t += t < durationMs ? step : 1000 / 30) {
      for (const a of moving) {
        a.currentTime = m.loop ? t : Math.min(t, durationMs);
        a.commitStyles();
      }
      cam.draw(m.loop ? (t / length) * cam.count : frameAt(m, cam, t, durationMs, pushOf(m, strength), length));
      g.drawImage(await picture(box), 0, 0);
      frames.push({ t, image: await createImageBitmap(g.canvas) });
      progress(t / length);
    }
  } finally {
    box.remove();
  }
  return { frames, length };
}

async function record(g, frames, each, type) {
  const recorder = new MediaRecorder(g.canvas.captureStream(60), { mimeType: type, videoBitsPerSecond: 5e6 });
  const chunks = [];
  recorder.ondataavailable = (e) => chunks.push(e.data);
  const done = new Promise((ok, no) => {
    recorder.onstop = ok;
    recorder.onerror = no;
  });
  const all = each * Math.max(2, Math.ceil(4000 / each));
  const start = performance.now();
  g.drawImage(frames[0].image, 0, 0);
  recorder.start();
  await new Promise((ok) => {
    const step = (now) => {
      const t = now - start;
      if (t >= all) return ok();
      const next = frames.findIndex((f) => f.t > t % each);
      g.drawImage(frames.at(next < 0 ? -1 : Math.max(0, next - 1)).image, 0, 0);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  recorder.stop();
  await done;
  return new Blob(chunks, { type });
}

export async function saveVideo(m, kind, durationMs, strength, progress) {
  const type = TYPES.find((t) => window.MediaRecorder?.isTypeSupported(t));
  if (!type) throw new Error('This browser cannot record video.');
  const g = Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT }).getContext('2d');
  const { frames, length } = await drawFrames(m, kind, durationMs, strength, g, progress);
  const file = await record(g, frames, length + (m.loop ? 0 : 800), type);
  frames.forEach((f) => f.image.close());
  const url = URL.createObjectURL(file);
  const name =
    m.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'motion';
  Object.assign(document.createElement('a'), { href: url, download: `${name}${type.includes('mp4') ? '.mp4' : '.webm'}` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
