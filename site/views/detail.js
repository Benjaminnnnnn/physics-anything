/** One material: the clip beside the interface, the settings, and what to copy. */
import { $, $$, calm, clone, copy, dots, line, n1, press, select, show, svg } from '../lib/dom.js';
import { forget, shelf } from '../lib/store.js';
import { COMPONENTS, materialCss, materialPrompt, PUSH, pushOf } from '../../src/physics/css.ts';
import { MATERIALS } from '../../src/physics/index.ts';
import { clamp } from '../../src/physics/motion.ts';
import { camera, frameAt, runs } from '../motion/camera.js';
import { curveOf, seenAt } from '../motion/chart.js';
import { credit, isReal } from '../motion/footage.js';
import { lengthsOf, rig, seek } from '../motion/rig.js';
import { linkTo } from '../share/link.js';
import { saveVideo } from '../share/video.js';

const ISSUES = 'https://github.com/Benjaminnnnnn/physics-anything/issues/new';
const STRENGTHS = {
  subtle: 'For everyday interface: notices, menus, buttons.',
  clear: 'For a moment that matters.',
  full: 'The whole motion. For play and celebration.',
};
/** What the visitor chose. It stays while they look at other materials. */
const chosen = { kind: {}, ms: {}, strength: 'subtle', format: 'CSS' };
const title = (s) => s[0].toUpperCase() + s.slice(1);

/** Takes settings from a link. Anything it does not know is ignored, and the length is held to what is allowed. */
export function prefer(m, query) {
  const kind = query.get('on'),
    strength = query.get('how'),
    ms = Math.round(query.get('ms') / 10) * 10;
  if (m.fits.includes(kind)) chosen.kind[m.id] = kind;
  if (Object.hasOwn(PUSH, strength)) chosen.strength = strength;
  const { min, max } = lengthsOf(m, chosen.strength);
  if (ms) chosen.ms[m.id + chosen.strength] = clamp(ms, min, max);
  else if (m.shared) delete chosen.ms[m.id + chosen.strength];
}

/** One curve is only possible when a single value moves. */
function curveCss(m, options) {
  try {
    return materialCss(m, { ...options, format: 'linear' });
  } catch {
    return null;
  }
}

function indexLink(m, current) {
  const a = document.createElement('a');
  a.href = `#${m.id}`;
  if (m.id === current.id) a.setAttribute('aria-current', 'true');
  a.append(Object.assign(document.createElement('b'), { textContent: m.name }));
  if (m.job) a.append(Object.assign(document.createElement('small'), { textContent: title(m.job.replace(/^For /, '')) }));
  return a;
}

/** Fills in everything that does not change with the settings. */
function describe(m, own) {
  const view = show('view-detail', {
    name: m.name,
    line: `${m.line} ${m.job}`,
    seen: isReal(m) ? 'Real footage, measured' : 'The path in your video',
    doubt: m.doubt,
    how: m.how,
    by: `${m.source.by}, ${m.source.license}`,
  });
  const mine = shelf();
  $('.index .own').hidden = !mine.length;
  $('.index .own').before(...MATERIALS.map((q) => indexLink(q, m)));
  $('.index').append(...mine.map((q) => indexLink(q, m)));
  $('#doubt').hidden = !m.doubt;
  $('#facts').append(...m.facts.map(([label, value]) => clone('fact', { label, value })));
  $('#clip-credit').hidden = !isReal(m);
  if (isReal(m)) $('#clip-credit a').href = m.source.url;
  $('#strength').hidden = !!m.fixed;
  $('#suggest').hidden = $('#drop').hidden = !own;
  if (own) {
    $('#suggest a').href = `${ISSUES}?${new URLSearchParams({ template: 'material.yml', title: `material: ${m.name}` })}`;
    $('#sharep').textContent = 'The link holds the motion and its name, never your video.';
  }
  $('#kinds').append(
    ...m.fits.map((kind) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: title(COMPONENTS[kind].name) });
      b.dataset.k = kind;
      return b;
    }),
  );
  return view;
}

/** The curve over time with the measured points behind it. Drawn in real pixels, so it is redrawn when its size changes. */
function drawChart(m, ms, push) {
  const el = $('#chart');
  const W = el.clientWidth,
    H = el.clientHeight;
  const f = curveOf(m, ms, push);
  const curve = Array.from({ length: 401 }, (_, i) => [i / 400, f(i / 400)]);
  const seen = seenAt(m, push);
  const all = [...curve, ...seen].map(([, v]) => v);
  const lo = Math.min(...all),
    hi = Math.max(...all);
  const X = (u) => 20 + u * (W - 40);
  const place = ([u, v]) => [X(u), 34 + ((hi - v) / (hi - lo || 1)) * (H - 68)];
  const word = (x, y, text, more) => Object.assign(svg('text', { x, y, ...more }), { textContent: text });
  const parts = [];
  const gap = [50, 100, 200, 500].find((g) => ms / g <= 7) ?? 500;
  for (let t = 0; t <= ms; t += gap) {
    parts.push(svg('path', { d: `M${X(t / ms)} 30V${H - 24}`, stroke: 'var(--line)' }));
    parts.push(word(X(t / ms), H - 8, t ? t : '0 ms', { fill: 'var(--ink2)', 'text-anchor': t ? 'middle' : 'start' }));
  }
  parts.push(
    svg('path', { d: dots(seen.map(place)), stroke: 'var(--red)', 'stroke-width': 5.2, 'stroke-linecap': 'round' }),
    svg('path', { d: line(curve.map(place)), fill: 'none', stroke: 'var(--blue)', 'stroke-width': 2 }),
    svg('path', { id: 'pin', d: `M0 28V${H - 22}`, stroke: 'var(--ink)', 'stroke-width': 2 }),
  );
  for (const [x, name, color] of [
    [W - 214, 'Measured', 'var(--red)'],
    [W - 120, 'Your interface', 'var(--blue)'],
  ])
    parts.push(svg('circle', { cx: x, cy: 15, r: 4, fill: color }), word(x + 10, 19.5, name, { fill: color }));
  el.setAttribute('viewBox', `0 0 ${W} ${H}`);
  el.replaceChildren(...parts);
}

export function detail(m) {
  const own = !!m.filmed && !m.shared;
  const view = describe(m, own);
  const cam = camera(m);
  $('#sb').append(cam.el);
  const [kinds, strengths, formats] = ['#kinds', '#hows', '#fmt'].map((q) => $$('button', $(q)));

  let kind,
    strength,
    ms,
    push,
    parts = [];
  let t = 0,
    last = 0,
    frame = 0,
    playing = false;
  const length = () => runs(m, cam, ms, 2600);
  const options = () => ({ component: kind, strength, durationMs: ms });

  function pin() {
    $('#pin')?.setAttribute('transform', `translate(${20 + (t / ms) * ($('#chart').clientWidth - 40)} 0)`);
  }
  function draw() {
    seek(parts, Math.min(t, ms));
    cam.draw(m.loop ? (t / length()) * cam.count : frameAt(m, cam, t, ms, push, length()));
    pin();
    $('#scrub').value = clamp(t / ms) * 1000;
    $('#now').value = `${Math.round(Math.min(t, ms))} of ${ms} ms`;
  }
  function chart() {
    drawChart(m, ms, push);
    pin();
  }
  /** Everything that follows from the settings. */
  function build() {
    kind = chosen.kind[m.id] ?? m.fits[0];
    strength = chosen.strength;
    push = pushOf(m, strength);
    const { min, ms: usual, max } = lengthsOf(m, strength);
    ms = chosen.ms[m.id + strength] ?? usual;
    t = Math.min(t, ms);
    Object.assign($('#len'), { min, max, value: ms });
    $('#lenv').value = `${ms} ms`;
    $('#howp').textContent = STRENGTHS[strength];
    $('#piece').textContent = title(COMPONENTS[kind].name);
    parts = rig($('#ui'), m, kind, ms, strength);

    const curve = curveCss(m, options());
    const format = chosen.format === 'Curve' && !curve ? 'CSS' : chosen.format;
    $('[data-f=Curve]', view).hidden = !curve;
    $('#code').textContent = format === 'Curve' ? curve : format === 'CSS' ? materialCss(m, options()) : materialPrompt(m, options());
    press(kinds, 'k', kind);
    press(strengths, 'h', strength);
    press(formats, 'f', format);
    chart();
    draw();
  }

  function pause() {
    playing = false;
    cancelAnimationFrame(frame);
    $('#play').textContent = 'Play';
  }
  function step(now) {
    t += (now - last) * ($('#slow').checked ? 0.2 : 1);
    last = now;
    const again = $('#loop').checked;
    const end = m.loop ? ms : length() + (again ? 500 : 0);
    if (t >= end) {
      if (again) t = m.loop ? t % ms : 0;
      else {
        t = length();
        draw();
        return pause();
      }
    }
    draw();
    frame = requestAnimationFrame(step);
  }
  function play() {
    cancelAnimationFrame(frame);
    if (t >= ms) t = 0;
    playing = true;
    last = performance.now();
    $('#play').textContent = 'Pause';
    frame = requestAnimationFrame(step);
  }
  function restart() {
    t = 0;
    play();
  }
  /** Buttons that change one setting, then show the result. */
  const choose = (buttons, set) =>
    buttons.forEach((b) =>
      b.addEventListener('click', () => {
        set(b.dataset);
        build();
        restart();
      }),
    );

  $('#play').addEventListener('click', () => (playing ? pause() : play()));
  $('#scrub').addEventListener('input', (e) => {
    pause();
    t = (e.target.value / 1000) * ms;
    draw();
  });
  $('#len').addEventListener('input', (e) => {
    chosen.ms[m.id + strength] = +e.target.value;
    build();
  });
  $('#len').addEventListener('change', restart);
  choose(kinds, ({ k }) => (chosen.kind[m.id] = k));
  choose(strengths, ({ h }) => (chosen.strength = h));
  formats.forEach((b) =>
    b.addEventListener('click', () => {
      chosen.format = b.dataset.f;
      build();
    }),
  );

  $('#copy').addEventListener('click', (e) =>
    copy(e.currentTarget, $('#code').textContent, () => {
      select($('#code'));
      return 'Selected, press Ctrl or Cmd + C';
    }),
  );
  $('#link').addEventListener('click', (e) => {
    const link = linkTo(m, kind, ms, strength);
    copy(e.currentTarget, link, () => {
      prompt('Copy this link', link);
      return 'Copy link';
    });
  });
  $('#vid').addEventListener('click', async ({ currentTarget: button }) => {
    const status = $('#sharep');
    button.disabled = true;
    pause();
    try {
      await saveVideo(m, kind, ms, strength, (share) => (status.textContent = share < 0.97 ? `Drawing it, ${Math.round(share * 100)}%` : 'Recording it'));
      status.textContent = 'Saved. It was made in this browser, nothing was uploaded.';
    } catch (error) {
      console.warn(error);
      status.textContent = 'This browser could not make the video. Try Chrome.';
    }
    button.disabled = false;
  });
  $('#drop').addEventListener('click', () => {
    forget(m.id);
    location.hash = 'all';
  });

  $('#loop').checked = !!m.loop;
  build();
  const resized = new ResizeObserver(chart);
  resized.observe($('#chart'));
  if (calm) {
    t = ms;
    draw();
  } else play();
  return () => {
    cancelAnimationFrame(frame);
    resized.disconnect();
  };
}
