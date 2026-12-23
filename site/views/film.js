/** Film your own: choose a video, point at the thing, pick the reading that stays on it. Everything happens in this browser. */
import { $, $$, calm, clone, line, show } from '../lib/dom.js';
import { keep } from '../lib/store.js';
import { clamp } from '../../src/physics/motion.ts';
import { FOLLOWERS, readOne, scene, suggest } from '../../src/reader/judge.ts';
import { toMotion } from '../../src/reader/motion.ts';
import { FPS, openVideo, SECONDS, videoFrames } from '../../src/reader/video.ts';
import sample from '../assets/sample-ball.mp4';

const RED = '#ff5a45';
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

export function film() {
  show('view-film');
  const screen = $('#scr'),
    steps = $('#st'),
    file = $('#file');
  let job = 0; // starting anything new, or leaving, makes every older job stop
  let url = '';
  let clip;

  const step = (id, text) => steps.replaceChildren(clone(id, text));
  const on = (id, event, act) => $(id).addEventListener(event, act);

  function choose(problem) {
    screen.replaceChildren(clone('film-choose'));
    if (problem) {
      $('.drop p', screen).hidden = true;
      Object.assign($('.err', screen), { hidden: false, textContent: problem });
    }
    on('#pick', 'click', () => file.click());
    on('#demo', 'click', async () => open(new File([await (await fetch(sample)).blob()], 'Sample ball.mp4', { type: 'video/mp4' }), true));
    step('film-tips');
  }

  async function open(video, isSample = false) {
    const me = ++job;
    URL.revokeObjectURL(url);
    url = URL.createObjectURL(video);
    screen.replaceChildren(clone('film-opening'));
    let v;
    try {
      v = await openVideo(url);
    } catch (e) {
      if (me !== job) return;
      if (e.message === 'slow') return choose(`${video.name} took too long to open. Try again, or trim it to a few seconds first.`);
      const phone = /\.(mov|hevc)$/i.test(video.name);
      return choose(
        `This browser cannot open ${video.name}. ${phone ? 'iPhones save a format that some browsers lack. Open this page in Safari, or export the clip as MP4 (H.264).' : 'Try an MP4 (H.264) file.'}`,
      );
    }
    if (me !== job) return;
    if (v.duration < 0.4) return choose('That video is too short. Half a second is the least we can read.');
    screen.replaceChildren(v);
    v.currentTime = 0.01;
    step('film-start');
    $('#from').max = Math.max(0, v.duration - 0.5).toFixed(2);
    on('#from', 'input', (e) => {
      v.currentTime = +e.target.value;
      $('#fromv').value = `${(+e.target.value).toFixed(1)} s`;
    });
    on('#other', 'click', () => file.click());
    on('#read', 'click', () => read(v, +$('#from').value, { isSample, name: video.name.replace(/\.[^.]*$/, '') }));
  }

  async function read(v, from, about) {
    const me = ++job;
    step('film-busy', { title: 'Reading the video' });
    const bar = $('progress', steps);
    try {
      const found = await videoFrames(v, from, SECONDS, (share) => {
        bar.value = share;
        return me === job;
      });
      if (!found || me !== job) return;
      if (found.frames.length < 10) return choose('There is less than half a second left after that point. Start earlier.');
      clip = { ...found, ...about };
      point();
    } catch {
      if (me === job) choose('Reading that video failed part way. Try an MP4 file.');
    }
  }

  /** Draws a frame, and rings on where the thing was: big on this frame, small on the others. */
  function draw(canvas, i, track = []) {
    const g = canvas.getContext('2d');
    g.putImageData(clip.frames[i], 0, 0);
    g.lineWidth = 1.5;
    g.strokeStyle = RED;
    track.forEach((q, k) => {
      if (!q) return;
      g.globalAlpha = k === i ? 1 : 0.3;
      g.beginPath();
      g.arc(q.x, q.y, k === i ? 7 : 2, 0, 7);
      g.stroke();
    });
    g.globalAlpha = 1;
    return g;
  }

  function point() {
    const { w, h, frames, isSample } = clip;
    screen.replaceChildren(clone('film-frame'));
    const canvas = Object.assign($('canvas', screen), { width: w, height: h });
    let i = 0,
      x = (w / 2) | 0,
      y = (h / 2) | 0,
      byKeys = false;
    const paint = () => {
      const g = draw(canvas, i);
      if (!byKeys) return;
      g.beginPath();
      g.moveTo(x - 10, y);
      g.lineTo(x + 10, y);
      g.moveTo(x, y - 10);
      g.lineTo(x, y + 10);
      g.stroke();
    };
    step('film-point', isSample ? { tip: 'Click the ball. The true answer is 64% of its speed kept, then 73%.' } : {});
    $('#fr').max = frames.length - 1;
    $('#frv').value = `1 of ${frames.length}`;
    on('#fr', 'input', (e) => {
      i = +e.target.value;
      $('#frv').value = `${i + 1} of ${frames.length}`;
      paint();
    });
    canvas.addEventListener('click', (e) => {
      const b = canvas.getBoundingClientRect(),
        k = Math.min(b.width / w, b.height / h);
      follow({ f: i, x: (e.clientX - b.left - (b.width - w * k) / 2) / k, y: (e.clientY - b.top - (b.height - h * k) / 2) / k });
    });
    canvas.addEventListener('keydown', (e) => {
      const by = e.shiftKey ? 20 : 4;
      const move = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] }[e.key];
      if (move) {
        e.preventDefault();
        byKeys = true;
        x = clamp(x + move[0], 0, w - 1);
        y = clamp(y + move[1], 0, h - 1);
        paint();
      } else if (e.key === 'Enter') follow({ f: i, x, y });
    });
    paint();
  }

  async function follow(seed) {
    const me = ++job;
    screen.replaceChildren(clone('film-frame')); // a fresh canvas, so it can no longer be clicked
    const canvas = Object.assign($('canvas', screen), { width: clip.w, height: clip.h, tabIndex: -1 });
    draw(canvas, seed.f);
    step('film-busy', { title: 'Following it four ways' });
    const readings = {};
    for (const how of Object.keys(FOLLOWERS)) {
      await pause(30); // let the page breathe between them
      if (me !== job) return;
      const reading = readOne(how, clip, seed);
      if (reading) readings[how] = reading;
    }
    const order = suggest(readings, scene(clip.frames, clip.w, clip.h).busy);
    if (order.length) return pick(canvas, seed, readings, order[0]);
    step('film-nothing');
    on('#re', 'click', point);
  }

  function pick(canvas, seed, readings, how) {
    const me = job;
    step(
      'film-readings',
      readings[how].doubt ? { tip: 'We are not sure about any of these. Only use one if the red circle stays on the object the whole way.' } : {},
    );
    $('.reads', steps).append(
      ...Object.entries(FOLLOWERS).map(([id, { name, best }]) => {
        const reading = readings[id];
        const option = clone('film-reading', { name, ...(reading && { best, doubt: reading.doubt }) });
        Object.assign($('input', option), { value: id, checked: id === how, disabled: !reading });
        if (!reading?.doubt) $('.unsure', option).remove();
        if (!reading) $('svg', option).remove();
        else {
          const { ok, k, r, n } = reading.J;
          const lo = Math.min(...ok.map((q) => q[k]));
          $('path', option).setAttribute('d', line(ok.map((q) => [(q.i / n) * 300, 4 + ((q[k] - lo) / r) * 38])));
        }
        return option;
      }),
    );
    $('#nm').value = clip.name.slice(0, 40);

    let i = 0,
      last = 0;
    const loop = (now) => {
      if (me !== job) return;
      if (now - last > 33) {
        last = now;
        draw(canvas, i, readings[how].p);
        i = (i + 1) % clip.frames.length;
      }
      requestAnimationFrame(loop);
    };
    const still = () => draw(canvas, seed.f, readings[how].p);
    if (calm) still();
    else requestAnimationFrame(loop);
    $$('.reads input').forEach((r) =>
      r.addEventListener('change', () => {
        how = r.value;
        i = 0;
        if (calm) still();
      }),
    );
    on('#re', 'click', () => {
      job++;
      point();
    });
    on('#use', 'click', () => {
      const motion = toMotion(readings[how].J, $('#nm').value.trim() || 'My motion', FPS);
      if (keep({ ...motion, doubt: readings[how].doubt || undefined })) location.hash = motion.id;
      else $('#bad').hidden = false;
    });
  }

  file.addEventListener('change', () => file.files[0] && open(file.files[0]));
  screen.addEventListener('dragover', (e) => {
    e.preventDefault();
    screen.classList.add('over');
  });
  screen.addEventListener('dragleave', () => screen.classList.remove('over'));
  screen.addEventListener('drop', (e) => {
    e.preventDefault();
    screen.classList.remove('over');
    if (e.dataTransfer.files[0]) open(e.dataTransfer.files[0]);
  });
  choose();
  return () => {
    job++;
    URL.revokeObjectURL(url);
  };
}
