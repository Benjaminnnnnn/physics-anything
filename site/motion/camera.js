/** What the camera saw: the real frames with the measured path drawn on top, or for someone's own motion only the path. */
import { $, $$, clone, dots, line, n1, svg } from '../lib/dom.js';
import { clamp } from '../../src/physics/motion.ts';
import { FOOTAGE, isReal } from './footage.js';

const attributes = (el, values) => Object.entries(values).forEach(([key, value]) => el.setAttribute(key, value));
const frame = ([x, y, width, height]) => ({ x, y, width, height });
let made = 0;

/** What was measured in one frame: the rim of the coin, a line through many spots, or a ring on each thing. */
function mark(p, r) {
  if (p.length === 5) {
    const [x, y, turn, rx, ry] = p;
    const g = svg('g', { transform: `translate(${x} ${y}) rotate(${turn})` });
    g.append(svg('ellipse', { rx, ry }), svg('path', { 'stroke-dasharray': '3 4', d: `M-${rx + 22} 0H${rx + 22}` }));
    return [g];
  }
  const rings = p.map(([cx, cy]) => svg('circle', { cx, cy, r }));
  return p.length > 2 ? [svg('path', { d: line(p) }), ...rings] : rings;
}

function reel(m) {
  const {
    trace,
    box,
    size: [w, h],
    cols,
    count,
    src,
  } = FOOTAGE[m.id];
  const [bx, by, bw, bh] = box;
  const tall = bh > bw;
  const soft = tall || bw > bh * 2;
  const view = tall ? [bx + bw / 2 - (bh * 2) / 3, by, (bh * 4) / 3, bh] : soft ? [bx, by + bh / 2 - bw / 3.6, bw, bw / 1.8] : box;
  const r = n1(Math.min(bw, bh) * 0.032);
  const el = clone(soft ? 'reel-soft' : 'reel').firstElementChild;
  const at = (i) => `${(i % cols) * w} ${Math.floor(i / cols) * h} ${w} ${h}`;
  const film = $('.film', el);

  attributes(el, { viewBox: view.map(n1).join(' ') });
  attributes(film, { ...frame(box), viewBox: at(0) });
  for (const image of $$('image', el)) attributes(image, { href: src, width: cols * w, height: Math.ceil(count / cols) * h });
  attributes($('.live', el), { 'stroke-width': n1(r * 0.36) });
  attributes($('.trail', el), { 'stroke-width': n1(r * 0.7) });
  if (soft) {
    const n = ++made; // the same clip can be on the page twice
    attributes($('.back', el), { ...frame(view), viewBox: at(0) });
    attributes($('linearGradient', el), { id: `fade-${n}`, ...(tall ? {} : { x2: 0, y2: 1 }) });
    attributes($('mask', el), { id: `soft-${n}`, ...frame(box) });
    attributes($('mask rect', el), { ...frame(box), fill: `url(#fade-${n})` });
    attributes($('.soft', el), { mask: `url(#soft-${n})` });
  }
  const path = trace.map((p) => (p && p.length < 5 ? dots(p) : ''));
  return {
    el,
    count,
    draw(i) {
      const k = clamp(Math.floor(i), 0, count - 1);
      film.setAttribute('viewBox', at(k));
      $('.trail', el).setAttribute('d', path.slice(0, k + 1).join(''));
      $('.marks', el).replaceChildren(...(trace[k] ? mark(trace[k], r) : []));
    },
  };
}

function traced({ filmed: { trace, box } }) {
  const el = clone('traced').firstElementChild;
  const every = Math.max(1, Math.round(trace.length / 26));
  el.setAttribute('viewBox', box.join(' '));
  $('.path', el).append(...trace.filter((_, i) => i % every === 0).map(([cx, cy]) => svg('circle', { cx, cy, r: n1(box[3] / 26) })));
  const draw = (i) => {
    const [x, y] = trace[clamp(Math.floor(i), 0, trace.length - 1)];
    $('.live', el).setAttribute('transform', `translate(${x} ${y}) scale(${n1(box[3] / 22)})`);
  };
  draw(0);
  return { el, count: trace.length, draw };
}

/** `el` is the picture, `draw(i)` shows frame i of `count`. */
export const camera = (m) => (isReal(m) ? reel(m) : traced(m));

const fps = (m) => m.filmed?.fps ?? FOOTAGE[m.id].fps;
/** How long the camera's side runs, in ms: the clip's own length, up to `most`, and never less than the interface's motion. */
export const runs = (m, cam, durationMs, most = 2400) => Math.max(durationMs, Math.min(most, (cam.count / fps(m)) * 1000));

/** Which filmed frame belongs to time t. The coin stops when its interface piece stops, so its frames count back from there: 10 wobbles took 36.2 frames. */
export function frameAt(m, cam, t, durationMs, push, length) {
  if (m.id !== 'coin') return Math.min(t / length, 1) * (cam.count - 1);
  return 37 - 36.2 * m.keeps(push) ** (1 / FOOTAGE.coin.measured.numbers.quicken) * (1 - t / durationMs);
}
