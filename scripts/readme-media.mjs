#!/usr/bin/env node
// Records every picture in the README from the real code, one frame at a time, so they never depend on machine speed.
//   npm run build && npm run media              everything
//   npm run media -- hero ball                  only these
// Needs ffmpeg. Output goes to assets/.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchChromium, MATERIALS, getMaterial, materialCss } from '../dist/index.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'assets');
const STEP = 30; // ms per frame. GIF delays are in 10 ms units, so 30 is exact and 33.3 is not.

// materials.html supplies the font, the colours and the drawings of what the camera saw.
// ponytail: uses the page's own cam() and rig(); if the page is split up, import them from there instead.
async function stage(browser, width, height, html, css = '') {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(pathToFileURL(path.join(root, 'materials.html')).href);
  await page.evaluate(({ html, css }) => {
    stopAll();
    document.head.insertAdjacentHTML('beforeend', `<style>html,body{margin:0;height:100%;overflow:hidden;background:var(--table)}.sheet,pre{aspect-ratio:auto!important;height:auto!important;min-height:0!important;max-height:none!important;border-radius:0}${css}</style>`);
    const shading = document.querySelector('body > svg:has(defs)');
    document.body.innerHTML = html;
    document.body.append(shading);
    document.querySelectorAll('.toast:empty').forEach((e) => (e.innerHTML = TOAST()));
    return document.fonts.ready;
  }, { html, css });
  return page;
}

async function gif(page, name, frames, draw) {
  const file = path.join(out, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(1000 / STEP), '-i', '-', '-vf', 'split[a][b];[a]palettegen=max_colors=256:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((ok, no) => ff.on('error', no).on('close', (code) => (code ? no(new Error(`ffmpeg failed on ${name}`)) : ok())));
  for (let i = 0; i < frames; i++) {
    await page.evaluate(draw, i);
    const png = await page.screenshot();
    if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end();
  await done;
  await page.close();
  console.log(`${name.padEnd(24)} ${Math.round(fs.statSync(file).size / 1024)} KB`);
}

const HERO = { w: 1080, h: 430 };
const heroHtml = `<div class="hero">
  <section><h2><i>1</i>Film it</h2><div class="sheet"><img id="clip"><svg id="dots" viewBox="0 0 320 300"></svg></div></section>
  <section><h2><i>2</i>Measure it</h2><div class="sheet"><svg id="curve" viewBox="0 0 320 300"></svg></div></section>
  <section><h2><i>3</i>Ship it</h2><div class="sheet"><div class="app-bar"></div><div class="app-line"></div><div class="app-line s"></div><div id="card" class="u-card toast"></div></div></section></div>`;
const heroCss = `.hero{display:grid;grid-template:minmax(0,1fr)/repeat(3,1fr);gap:20px;padding:26px;height:100%;box-sizing:border-box}
  .hero section{display:grid;grid-template-rows:auto minmax(0,1fr);gap:14px;min-width:0}.hero h2{margin:0;font-size:25px;letter-spacing:-.02em;display:flex;align-items:center;gap:10px;color:var(--ink)}
  .hero h2 i{font-style:normal;font-size:15px;width:28px;height:28px;border-radius:50%;background:var(--ink);color:#fff;display:grid;place-items:center;letter-spacing:0}
  .hero .sheet{position:relative;overflow:hidden;background:var(--paper);border-radius:6px;box-shadow:0 1px 2px #1b1f2426,0 8px 22px -10px #1b1f2440}
  .hero .sheet>svg,.hero .sheet>img{position:absolute;inset:0;width:100%;height:100%}.hero img{object-fit:cover;object-position:42% 50%}
  .hero text{font:600 14px var(--font)}#card{position:absolute;left:50%;top:0;width:248px;margin-left:-124px;box-sizing:border-box;font-size:15.5px}
  .app-bar{position:absolute;inset:auto 24px 24px;height:12px;border-radius:6px;background:var(--line)}.app-line{display:none}`;

async function heroStage(browser) {
  const tmp = fs.mkdtempSync(path.join(root, '.physics-anything-clip-'));
  try {
    execFileSync('ffmpeg', ['-loglevel', 'error', '-i', path.join(out, 'source/ball-rendered.webm'), path.join(tmp, '%03d.jpg')]);
    const clip = fs.readdirSync(tmp).sort().map((f) => `data:image/jpeg;base64,${fs.readFileSync(path.join(tmp, f)).toString('base64')}`);
    const { truth, fps } = JSON.parse(fs.readFileSync(path.join(out, 'source/ball-rendered.json'), 'utf8'));
    const page = await stage(browser, HERO.w, HERO.h, heroHtml, heroCss);
    // The clip waits 0.2 s, then falls 2 units at 16 units/s^2, so the whole bounce lasts 0.5 s x (1 + 2 x the speeds kept).
    let s = 0.64, sum = 0;
    for (let k = 1; s * s > 0.02; k++) { sum += s; s *= [0.64, 0.73, 0.78][Math.min(k, 2)]; }
    const D = 500 * (1 + 2 * sum), ball = getMaterial('ball').parts[0].pose;
    const y = truth.map((_, i) => ball((i / fps) * 1000 - 200 < 0 ? 0 : (i / fps) * 1000 - 200, D).y);
    await page.evaluate(async ({ clip, truth, y }) => {
      const imgs = await Promise.all(clip.map(async (src) => { const i = new Image(); i.src = src; await i.decode(); return i; }));
      const n = truth.length, img = document.querySelector('#clip'), box = img.getBoundingClientRect(), k = Math.max(box.width / 640, box.height / 360);
      const ox = (box.width - 640 * k) * 0.42, oy = (box.height - 360 * k) * 0.5;
      const dots = document.querySelector('#dots'), curve = document.querySelector('#curve'), card = document.querySelector('#card');
      for (const svg of [dots, curve]) svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
      const X = (i) => 28 + (i / (n - 1)) * (box.width - 56), top = 40, floor = box.height - 58, Y = (v) => floor - v * (floor - top);
      const ground = box.height - 38 - card.offsetHeight;
      window.draw = (f) => {
        const i = Math.min(f, n - 1);
        img.src = imgs[Math.min(i, imgs.length - 1)].src;
        dots.innerHTML = truth.slice(0, i + 1).map((p, j) => `<circle cx="${ox + p[0] * k + (j - i) * 1.6}" cy="${oy + p[1] * k}" r="${j === i ? 6 : 3}" fill="${j === i ? '#fff' : 'var(--red)'}" stroke="${j === i ? 'var(--red)' : '#fff'}" stroke-width="${j === i ? 3 : 1}"/>`).join('')
          + `<text x="14" y="${box.height - 14}" fill="#fff" style="font-size:12px;paint-order:stroke;stroke:#0008;stroke-width:3px">Rendered clip</text>`;
        const pts = y.slice(0, i + 1).map((v, j) => `${X(j)} ${Y(v)}`), label = (at, text) => (i >= at ? `<text x="${X(at)}" y="${Y(y[at]) - 12}" text-anchor="middle" fill="var(--ink)">${text}</text>` : '');
        const peaks = y.map((v, j) => j).filter((j) => j > 8 && y[j] > 0.04 && y[j] >= y[j - 1] && y[j] > y[j + 1]);
        curve.innerHTML = `<path d="M20 ${floor}H${box.width - 20}" stroke="var(--line2)"/><path d="M${pts.join('L')}" fill="none" stroke="var(--red)" stroke-width="3" stroke-linejoin="round"/><circle cx="${X(i)}" cy="${Y(y[i])}" r="6" fill="var(--red)"/>`
          + ['64%', '73%', '78%'].map((t, q) => (peaks[q] ? label(peaks[q], t) : '')).join('') + `<text x="${box.width / 2}" y="${box.height - 24}" text-anchor="middle" fill="var(--ink2)">speed kept at each bounce</text>`;
        card.style.transform = `translateY(${ground - y[i] * (ground - 34)}px)`;
      };
    }, { clip, truth, y });
    return { page, frames: truth.length };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const scenes = {
  async hero(browser) {
    const { page, frames } = await heroStage(browser);
    await gif(page, 'hero.gif', frames + 16, (i) => window.draw(i));
  },

  async social(browser) {
    const { page } = await heroStage(browser);
    await page.setViewportSize({ width: 1280, height: 640 });
    await page.evaluate(() => {
      window.draw(34);
      const hero = document.querySelector('.hero');
      hero.style.cssText = 'height:430px;width:1080px;zoom:1.02;margin:auto';
      hero.insertAdjacentHTML('beforebegin', '<div style="padding:44px 115px 0;color:var(--ink)"><div style="font-size:68px;font-weight:700;letter-spacing:-.04em;line-height:1">physics-anything</div><div style="font-size:28px;color:var(--ink2);margin-top:12px">Real-world physics as UI motion, for your coding agent.</div></div>');
    });
    await page.screenshot({ path: path.join(out, 'social-preview.png') });
    await page.close();
    console.log('social-preview.png');
  },

  async 'before-after'(browser) {
    const page = await stage(browser, 880, 300,
      `<div class="ba"><section><h2>Default <code>ease</code></h2><div class="sheet"><div class="u-card toast plain"></div></div></section><section><h2>Rubber ball</h2><div class="sheet"><div class="u-card toast notice"></div></div></section></div>`,
      `.ba{display:grid;grid-template:minmax(0,1fr)/1fr 1fr;gap:20px;padding:22px;height:100%;box-sizing:border-box}.ba section{display:grid;grid-template-rows:auto minmax(0,1fr);gap:12px}.ba h2{margin:0;font-size:22px;letter-spacing:-.02em}.ba code{font:600 20px var(--mono)}
       .ba .sheet{position:relative;background:var(--paper);border-radius:6px;display:grid;place-items:end center;padding-bottom:44px;box-shadow:0 1px 2px #1b1f2426,0 8px 22px -10px #1b1f2440}.ba .sheet:after{content:"";position:absolute;inset:auto 15% 43px;border-bottom:1.5px solid var(--line2)}
       .ba .u-card{width:250px;font-size:16px}.ba .plain{animation:plain 900ms ease both}@keyframes plain{from{transform:translate(0,-110px)}}
       ${materialCss('ball', { component: 'card', durationMs: 900 })}`);
    await page.evaluate(() => { const a = document.getAnimations(); a.forEach((q) => q.pause()); window.draw = (i) => a.forEach((q) => (q.currentTime = Math.max(0, i - 6) * 30)); });
    await gif(page, 'before-after.gif', 62, (i) => window.draw(i));
  },

  async agent(browser) {
    const css = materialCss('ball', { component: 'card', durationMs: 900 });
    const page = await stage(browser, 880, 400,
      `<div class="ag"><pre id="term"></pre><div class="sheet"><div class="mock"><i></i><i></i><i></i></div><div class="u-card toast notice"></div></div></div>`,
      `.ag{display:grid;grid-template:minmax(0,1fr)/1.35fr 1fr;height:100%}.ag pre{margin:0;padding:24px;background:#14181d;color:#d5dbe3;font:14px/1.6 var(--mono);white-space:pre-wrap;overflow:hidden}.ag pre b{color:#fff;font-weight:600}.ag pre em{font-style:normal;color:#8fb2ff}.ag pre s{text-decoration:none;color:#8d97a3}
       .ag .sheet{position:relative;background:var(--paper);display:grid;place-items:end center;padding-bottom:70px}.ag .u-card{width:240px;font-size:15px}.mock{position:absolute;inset:24px 24px auto;display:grid;gap:12px}.mock i{height:12px;border-radius:6px;background:var(--line);width:60%}.mock i+i{width:90%}.mock i+i+i{width:75%}
       ${css}`);
    await page.evaluate((css) => {
      const a = document.getAnimations(), term = document.querySelector('#term'), card = document.querySelector('.notice');
      a.forEach((q) => q.pause());
      const ask = 'Make the "saved" notice land like a rubber ball', lines = css.split('\n');
      window.draw = (i) => {
        const typed = ask.slice(0, Math.max(0, i - 6)), called = i > 60, shown = Math.max(0, Math.floor((i - 78) / 2)), play = i - 112;
        term.innerHTML = `<s>&gt;</s> <b>${typed}</b>${called ? '' : i % 20 < 12 ? '▍' : ''}` + (called ? `\n\n<em>get_physics_motion</em>({\n  material: "ball",\n  component: "card",\n  durationMs: 900\n})` : '')
          + (shown ? `\n\n<s>${lines.slice(0, Math.min(shown, 7)).join('\n')}${shown > 7 ? `\n  ... ${lines.length - 7} more lines` : ''}</s>` : '');
        card.style.visibility = play >= 0 ? 'visible' : 'hidden';
        a.forEach((q) => (q.currentTime = Math.max(0, play) * 30));
      };
    }, css);
    await gif(page, 'agent.gif', 175, (i) => window.draw(i));
  },
};

for (const m of MATERIALS)
  scenes[m.id] = async (browser) => {
    const page = await stage(browser, 440, 230, '<div class="tile-1"><div id="cam"></div><div class="ui" id="ui"></div></div>',
      `.tile-1{display:grid;grid-template-columns:1fr 1fr;height:100%;background:var(--paper)}#cam{padding:16px;min-width:0;min-height:0}#cam svg{width:100%;height:198px;display:block;overflow:visible}.tile-1 .ui{position:relative;inset:auto;border-left:1.5px dashed var(--line)}.tile-1 .hold{zoom:.78}`);
    const frames = await page.evaluate((id) => {
      const m = find(id), c = cam(m), rest = m.loop ? 0 : 480, period = m.ms + rest;
      document.querySelector('#cam').innerHTML = c.svg;
      const anims = rig(document.querySelector('#ui'), m, fits(m)[0], m.ms);
      const total = Math.max(1, Math.round(Math.min(2600, (c.n / fps(m)) * 1000) / period)) * period;
      window.draw = (i) => { const t = i * 30; c.at(document, (t / total) * c.n); anims.forEach((a) => (a.currentTime = t % period)); };
      return Math.round(total / 30);
    }, m.id);
    await gif(page, `materials/${m.id}.gif`, frames, (i) => window.draw(i));
  };

const picked = process.argv.slice(2);
for (const n of picked) if (!scenes[n]) throw new Error(`No picture called "${n}". Available: ${Object.keys(scenes).join(', ')}.`);
const browser = await launchChromium();
try {
  await Promise.all((picked.length ? picked : Object.keys(scenes)).map((n) => scenes[n](browser)));
} finally {
  await browser.close();
}
