import { $, calm, clone, copy, show } from '../lib/dom.js';
import { find, shelf } from '../lib/store.js';
import { pushOf } from '../../src/physics/css.ts';
import { MATERIALS } from '../../src/physics/index.ts';
import { camera, frameAt, runs } from '../motion/camera.js';
import { lengthsOf, rig, seek, SHOWN } from '../motion/rig.js';
import { demo } from './demo.js';
import { today } from './guess.js';
import { showcase } from './showcase.js';

const ASK = 'Make the "task finished" notice land like a rubber ball.';

/** A material in the gallery. It plays when it comes into view, and when someone points at it. */
function tile(m) {
  const el = clone('tile', { name: m.name, line: m.line }).firstElementChild;
  el.href = `#${m.id}`;
  const cam = camera(m);
  $('.pic', el).prepend(cam.el);
  const { ms } = lengthsOf(m, SHOWN);
  const push = pushOf(m, SHOWN);
  const length = runs(m, cam, ms);
  const parts = rig($('.ui', el), m, m.fits[0], ms, SHOWN);
  const rest = () => seek(parts, m.loop ? 0 : 1e5);
  let frame = 0,
    start = 0;
  const step = (now) => {
    const t = now - start;
    const wanted = m.loop && el.matches(':hover, :focus-visible');
    if (t > length + 150 && !wanted) {
      frame = 0;
      return rest();
    }
    seek(parts, t);
    cam.draw(t > length && m.loop ? ((t % length) / length) * cam.count : frameAt(m, cam, t, ms, push, length));
    frame = requestAnimationFrame(step);
  };
  const play = () => {
    if (frame) return;
    start = performance.now();
    frame = requestAnimationFrame(step);
  };
  el.addEventListener('pointerenter', play);
  el.addEventListener('focus', play);
  cam.draw(cam.count - 1);
  rest();
  return { el, play, stop: () => cancelAnimationFrame(frame) };
}

export function home() {
  const view = show('view-home');
  const tiles = MATERIALS.map(tile);
  $('#materials').prepend(...tiles.map((t) => t.el));

  const quiz = today();
  if (quiz.done) {
    $('.ask [data-text=title]', view).textContent = `You got ${quiz.right} of 5 today`;
    $('.ask [data-text=note]', view).textContent = 'A new set comes tomorrow. You can practise until then.';
  }
  const own = shelf().map(tile);
  $('#own').hidden = !own.length;
  $('#own .wall').append(...own.map((t) => t.el));
  tiles.push(...own);

  const endDemo = demo($('#agent-demo'));
  $('#askc').addEventListener('click', (e) => copy(e.currentTarget, ASK));
  const endShow = showcase([find('coin'), ...MATERIALS.filter((m) => m.id !== 'coin')]);

  const waiting = [];
  const seen = new IntersectionObserver(
    (entries) =>
      entries
        .filter((e) => e.isIntersecting)
        .forEach((e, i) => {
          seen.unobserve(e.target);
          waiting.push(setTimeout(tiles.find((t) => t.el === e.target).play, 250 + i * 160));
        }),
    { threshold: 0.5 },
  );
  if (!calm) tiles.forEach((t) => seen.observe(t.el));

  return () => {
    endShow();
    endDemo();
    seen.disconnect();
    waiting.forEach(clearTimeout);
    tiles.forEach((t) => t.stop());
  };
}
