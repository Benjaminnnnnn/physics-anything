/** A replay of a real run on our sample clip. Every number was printed by the tools, and the bounce is the one they saved. */
import { $, $$, calm, clone, dots, line } from '../lib/dom.js';
import { tracks, transform } from '../../src/physics/css.ts';
import { clamp } from '../../src/physics/motion.ts';
import { toMaterial } from '../../src/physics/saved.ts';
import { clean } from '../../src/reader/fit.ts';
import sample from '../assets/sample-ball.mp4';

/** Where the ball was in each frame, in px (0: not seen), the frame it lets go, and how many frames the bounce lasts. */
const SEEN = [
  34, 34, 34, 34, 34, 34, 34, 34.7, 36.5, 39.8, 44.1, 49.9, 57, 65.3, 75.1, 85.9, 97.9, 111.5, 126.2, 142.2, 159.5, 178.3, 0, 156.2, 147, 139.4, 132.8, 127.5,
  123.5, 120.8, 119.5, 119.3, 120.5, 122.9, 126.7, 131.6, 137.9, 145.6, 154.3, 164.6, 176.3, 171.6, 164.3, 158.2, 153.3, 150, 147.7, 146.9, 147.2, 149, 151.8,
  156, 161.6, 168.3, 176.4, 172.6, 167.9, 163.8, 161, 159.5, 159.2, 160.3, 162.7, 166.2, 171.4, 177.1, 173.8, 170.6, 167.8, 166.8, 166.8, 168.4, 170.8, 175.2,
  176.9, 173.7, 172, 171.5, 171.5, 172.9, 176.1, 175.4, 173.1, 172.5, 172.6, 174.9, 175.4, 173.9, 173.9, 174.9,
];
const LETS_GO = 5.65,
  LASTS = 77.08,
  FLOOR = 178.3,
  DROP = 144.3,
  FPS = 30;
const CURVE = clean([0.629, 0.711, 0.752]).curve;
const BOUNCE = toMaterial({ id: 'bounce', axis: 'y', curve: CURVE, read: { clip: '' } });

const SCRIPT = [
  { ask: 'Make the "finished" notice land like the ball in bounce.mp4' },
  { tool: 'film_motion(bounce.mp4)', out: '*90* frames on a sheet', then: 'clip', works: 'dclip' },
  { tool: 'film_motion(follow the ball at 151, 34)', out: 'Keeps *63%* of its speed, then *71%*', then: 'track', works: 'dclip', pause: 3300 },
  {
    tool: 'get_physics_motion(bounce, card, full, 900 ms)',
    out: '*70* keyframes, down to the floor on every hit',
    then: 'curve',
    works: 'dcurve',
    pause: 1500,
  },
  { tool: 'Edit(notice.css)', out: 'Moves *transform* only, stops for reduced motion', then: 'app', works: 'dapp', pause: 3300 },
  { tool: 'inspect_motion(localhost:3000)', out: '*60* frames a second, nothing else shifts', works: 'dapp' },
  { say: 'The notice now lands like your ball: same rhythm, same loss at each hit. It is plain CSS, so there is nothing to install.' },
  { ask: 'Now use it across the app' },
  { tool: 'get_physics_motion(bounce, row and button)', out: 'Same bounce, sized for each part', before: 'lay' },
  { tool: 'Edit(6 components)', out: 'One motion, *6* places', then: 'fill', pause: 2600 },
  { say: 'Six parts, one bounce. It is saved in motions/bounce.json, so the next request can use it too.' },
];
/** Text with *bold* words, as elements. */
const rich = (text) => text.split('*').map((q, i) => (i % 2 ? Object.assign(document.createElement('b'), { textContent: q }) : q));

export function demo(mount) {
  mount.replaceWith(clone('agent-demo-view'));
  const root = $('#demo'),
    terminal = $('.term', root),
    log = $('.log', root),
    typed = $('.in span', root),
    video = $('video', root),
    button = $('#dhold');
  const [clipBoard, appBoard, curveBoard] = ['dclip', 'dapp', 'dcurve'].map((id) => document.getElementById(id));
  const six = $$('.six .art', root);

  // Everything runs on one clock that only moves while the demo is in view, so pausing pauses all of it.
  let clock = 0,
    last = 0,
    frame = 0;
  let waiting = []; // [time, resolve]
  let held = calm,
    inView = false,
    begun = false,
    ended = false,
    fast = false,
    run = 0;
  let filming = false,
    loopStart = 0; // the clip goes round while it is on the board
  let follow = 0; // 1: draw the path as the clip plays. 2: all of it was seen
  let moving = []; // { a, sync } follows the clip, { a, from } starts at a time

  const wait = (ms) => (fast ? Promise.resolve() : new Promise((ok) => waiting.push([clock + ms, ok])));
  const rewind = () => {
    loopStart = clock;
    if (!fast) video.currentTime = 0;
  };
  /** Drops an element from above the board. */
  function drop(el, ms) {
    const [{ frames }] = tracks({ ...BOUNCE, stagger: 0 }, 'card', ms, 1).parts;
    const height = (el.offsetTop + el.offsetHeight) / -frames[0].y;
    const a = el.animate(
      frames.map((k) => ({ offset: k.u, transform: transform({ ...k, y: k.y * height }) })),
      { duration: ms, fill: 'both' },
    );
    a.pause();
    a.currentTime = ms;
    return a;
  }

  function draw() {
    const now = filming && !video.paused && video.readyState > 1 ? video.currentTime : Math.min((clock - loopStart) / 1000, 2.97);
    const f = clamp(Math.round(now * FPS), 0, SEEN.length - 1);
    if (filming && video.paused && !video.seeking && Math.abs(video.currentTime - now) > 0.06) video.currentTime = now; // autoplay refused: step through it
    if (filming && clock - loopStart >= 3300) {
      rewind();
      if (!held) video.play().catch(() => {});
    }
    if (follow) {
      if (f >= 88) follow = 2;
      const until = follow > 1 ? 89 : f;
      $$('#dtrack circle').forEach((c) => c.setAttribute('cy', SEEN[f] || SEEN[f - 1]));
      $('#dtrack path').setAttribute('d', dots(SEEN.slice(0, f + 1).flatMap((y, i) => (y && i % 2 ? [[150, y]] : []))));
      const share = (i) => ((i - LETS_GO) / LASTS) * 1000;
      $('#ddots').setAttribute(
        'd',
        dots(SEEN.flatMap((y, i) => (y && i >= LETS_GO && i <= until && share(i) <= 1000 ? [[share(i), (1 - (FLOOR - y) / DROP) * 100]] : []))),
      );
    }
    for (const { a, sync, from } of moving)
      a.currentTime = sync ? Math.max(0, ((now * FPS - LETS_GO) / FPS) * 1000) : clock - from > 9000 ? 1e5 : Math.max(0, (clock - from) % 3000);
  }
  function tick(now) {
    clock += Math.min(60, now - last);
    last = now;
    waiting = waiting.filter(([t, ok]) => t > clock || void ok());
    draw();
    frame = requestAnimationFrame(tick);
  }
  /** Starts or stops the clock. */
  function power() {
    const on = inView && !held;
    cancelAnimationFrame(frame);
    root.classList.toggle('off', !on);
    button.textContent = ended ? 'Replay' : held ? 'Play' : 'Pause';
    if (!on) return video.pause();
    last = performance.now();
    frame = requestAnimationFrame(tick);
    if (filming) video.play().catch(() => {});
  }

  const BOARD = {
    clip() {
      clipBoard.classList.add('in');
      appBoard.classList.add('in');
      filming = true;
      rewind();
      if (!fast) video.play().catch(() => {});
    },
    track() {
      clipBoard.classList.add('follow');
      curveBoard.classList.add('in');
      follow = 1;
      rewind();
    },
    curve: () => curveBoard.classList.add('drawn'),
    app() {
      const el = $('.p', appBoard);
      el.style.opacity = 1;
      moving = [{ a: drop(el, (LASTS / FPS) * 1000), sync: true }];
      rewind();
    },
    lay() {
      root.classList.add('wide');
      filming = false;
      video.pause();
      follow = 0;
      moving = [];
      six.forEach((a) => a.classList.add('in', 'busy'));
    },
    fill() {
      six.forEach((board, i) => {
        board.classList.remove('busy');
        $$('.p', board).forEach((el, k) => {
          el.style.opacity = 1;
          moving.push({ a: drop(el, 900), from: clock + i * 170 + k * 70 });
        });
      });
    },
  };

  /** Once the terminal is full, new lines push the old ones up. */
  const fit = () => log.scrollHeight > log.clientHeight + 2 && terminal.classList.remove('short');
  function print(className, ...content) {
    const p = Object.assign(document.createElement('p'), { className });
    p.append(...content);
    log.append(p);
    fit();
    return p;
  }

  /** Each line returns false when another run has taken over. */
  const LINE = {
    async ask({ ask }, live) {
      for (const c of ask) {
        typed.textContent += c;
        await wait(26);
        if (!live()) return;
      }
      await wait(500);
      if (!live()) return;
      typed.textContent = '';
      print('u', ask);
      await wait(450);
    },
    async say({ say: words }, live) {
      const p = print('');
      for (const word of words.split(' ')) {
        p.textContent += (p.textContent ? ' ' : '') + word;
        fit();
        await wait(45);
        if (!live()) return;
      }
      await wait(1500);
    },
    async tool({ tool, out, works, before, then, pause = 900 }, live) {
      const result = Object.assign(document.createElement('span'), { textContent: 'Running' });
      const p = print('t run', tool, result);
      const board = works && document.getElementById(works);
      board?.classList.add('in', 'busy');
      BOARD[before]?.();
      await wait(900);
      if (!live()) return;
      p.classList.remove('run');
      result.replaceChildren(...rich(out));
      board?.classList.remove('busy');
      BOARD[then]?.();
      await wait(pause);
    },
  };

  async function play() {
    const me = ++run;
    const live = () => me === run;
    moving.forEach((o) => o.a.cancel());
    [waiting, moving, ended, filming, follow] = [[], [], false, false, 0];
    video.pause();
    root.classList.remove('wide');
    $$('.art', root).forEach((a) => a.classList.remove('in', 'busy', 'follow', 'drawn'));
    $$('.p', root).forEach((p) => (p.style.opacity = 0));
    $('#ddots').setAttribute('d', '');
    log.replaceChildren();
    typed.textContent = '';
    terminal.classList.add('short');
    power();
    await wait(500);
    for (const entry of SCRIPT) {
      if (!live()) return;
      await LINE[entry.ask ? 'ask' : entry.say ? 'say' : 'tool'](entry, live);
    }
    if (!live()) return;
    ended = true;
    button.textContent = 'Replay';
  }
  /** For reduced motion: the finished board, with nothing moving. */
  async function finish() {
    fast = true;
    await play();
    fast = false;
    moving.forEach((o) => (o.a.currentTime = 1e5));
    moving = [];
    held = true;
    power();
  }

  $('#dline').setAttribute('d', line(CURVE.map((v, i) => [i / 0.24, (1 - v) * 100])));
  video.src = sample;
  button.addEventListener('click', () => {
    held = ended ? false : !held;
    if (ended) play();
    else power();
  });
  const seen = new IntersectionObserver(
    ([e]) => {
      inView = e.isIntersecting;
      if (e.intersectionRatio >= 0.35 && !begun && !calm) {
        begun = true;
        play();
      } else power();
    },
    { threshold: [0, 0.35] },
  );
  seen.observe(root);
  if (calm) finish();
  return () => {
    run++;
    waiting = [];
    seen.disconnect();
    cancelAnimationFrame(frame);
    video.pause();
  };
}
