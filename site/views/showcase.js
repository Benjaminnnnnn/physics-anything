/** The big frame on the front page: one material after another, until someone picks one or pauses. */
import { $, $$, calm, dots, line, n1, press } from '../lib/dom.js';
import { clamp } from '../../src/physics/motion.ts';
import { COMPONENTS, pushOf } from '../../src/physics/css.ts';
import { camera, frameAt, runs } from '../motion/camera.js';
import { curveOf, seenAt } from '../motion/chart.js';
import { credit } from '../motion/footage.js';
import { lengthsOf, rig, seek, SHOWN } from '../motion/rig.js';

export function showcase(materials) {
  let m,
    cam,
    parts,
    length,
    ms,
    push,
    start = 0,
    frame = 0,
    held = calm,
    picked = false;

  const tabs = materials.map((q) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: q.name });
    b.dataset.s = q.id;
    b.addEventListener('click', () => {
      picked = true;
      load(q);
      hold(false);
    });
    return b;
  });
  $('.tabs').prepend(...tabs);

  function plot() {
    const f = curveOf(m, ms, push);
    const curve = Array.from({ length: 301 }, (_, i) => [i / 300, f(i / 300)]);
    const seen = seenAt(m, push);
    const all = [...curve, ...seen].map(([, v]) => v);
    const lo = Math.min(...all),
      hi = Math.max(...all);
    const place = ([u, v]) => [u * 1000, ((hi - v) / (hi - lo || 1)) * 100];
    $('#sdots').setAttribute('d', dots(seen.map(place)));
    $('#sline').setAttribute('d', line(curve.map(place)));
  }
  function draw(t) {
    seek(parts, t);
    cam.draw(frameAt(m, cam, t, ms, push, length));
    $('#sline').style.clipPath = `inset(-9px ${n1(100 - clamp(t / ms) * 100)}% -9px -9px)`;
  }
  function load(material) {
    m = material;
    const strength = m.id === 'coin' ? 'full' : SHOWN;
    const kind = m.fits[0];
    push = pushOf(m, strength);
    ms = lengthsOf(m, strength).ms;
    cam = camera(m);
    length = runs(m, cam, ms);
    $('#scam').replaceChildren(cam.el);
    parts = rig($('#sui'), m, kind, ms, strength);
    plot();
    $('#cap1').textContent = `Real footage, ${cam.count} frames`;
    $('#cap2').textContent = `${COMPONENTS[kind].name}, ${ms} ms`;
    $('#filmby').textContent = `Footage: ${credit(m)}`;
    press(tabs, 's', m.id);
    start = performance.now() + 350;
    draw(held ? ms : 0);
  }
  function step(now) {
    const t = now - start;
    draw(Math.max(0, t));
    if (t > length + 1100) {
      if (picked) start = now + 200;
      else load(materials[(materials.indexOf(m) + 1) % materials.length]);
    }
    frame = requestAnimationFrame(step);
  }
  function hold(on) {
    held = on;
    $('#hold').textContent = on ? 'Play' : 'Pause';
    cancelAnimationFrame(frame);
    if (on) return;
    start = performance.now() + 200;
    frame = requestAnimationFrame(step);
  }
  $('#hold').addEventListener('click', () => hold(!held));
  load(materials[0]);
  hold(held);
  return () => cancelAnimationFrame(frame);
}
