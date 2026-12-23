#!/usr/bin/env node
// Records every picture in the README from the real code, one frame at a time, so they never depend on machine speed.
//   npm run build && npm run media              everything
//   npm run media -- hero ball                  only these
// Needs ffmpeg. Output goes to assets/.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { launchChromium, MATERIALS, materialCss } from '../dist/index.js';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'assets');
const STEP = 30; // ms per frame. GIF delays are in 10 ms units, so 30 is exact and 33.3 is not.

const site = await createServer({ configFile: path.join(root, 'site/vite.config.js'), server: { port: 0, host: '127.0.0.1', hmr: false }, logLevel: 'warn' });
await site.listen();

/** A page with the site's font, colours, drawings and modules, and none of its views. */
async function stage(browser, width, height, html, css = '', prepare) {
  const page = await browser.newPage({ viewport: { width, height } });
  await prepare?.(page);
  await page.goto(`${site.resolvedUrls.local[0]}#use`, { waitUntil: 'networkidle' });
  await page.evaluate(({ html, css }) => {
    document.head.insertAdjacentHTML('beforeend', `<style>html,body{margin:0;height:100%;overflow:hidden;background:var(--table)}.sheet,pre{aspect-ratio:auto!important;height:auto!important;min-height:0!important;max-height:none!important;border-radius:0}${css}</style>`);
    document.querySelector('#app').outerHTML = html;
    document.querySelectorAll('.toast:empty').forEach((e) => e.append(...document.querySelector('#agent-demo-view').content.querySelector('.toast').cloneNode(true).childNodes));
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
const heroHtml = `<div class="trio">
  <section><h2><i>1</i>Film it</h2><div class="sheet" id="clip"></div></section>
  <section><h2><i>2</i>Measure it</h2><div class="sheet"><svg id="curve"></svg></div></section>
  <section><h2><i>3</i>Ship it</h2><div class="sheet"><div class="ui" id="badge"></div></div></section></div>`;
const heroCss = `.trio{display:grid;grid-template:minmax(0,1fr)/repeat(3,1fr);gap:20px;padding:26px;height:100%;box-sizing:border-box;text-align:left}
  .trio section{display:grid;grid-template-rows:auto minmax(0,1fr);gap:14px;min-width:0}.trio h2{margin:0;font-size:25px;letter-spacing:-.02em;display:flex;align-items:center;gap:10px;color:var(--ink)}
  .trio h2 i{font-style:normal;font-size:15px;width:28px;height:28px;border-radius:50%;background:var(--ink);color:#fff;display:grid;place-items:center;letter-spacing:0}
  .trio .sheet{position:relative;overflow:hidden;border:0;background:var(--paper);border-radius:6px;box-shadow:0 1px 2px #1b1f2426,0 8px 22px -10px #1b1f2440}
  .trio .sheet>svg{position:absolute;inset:0;width:100%;height:100%}.trio text{font:500 14px var(--font)}.trio .ui{zoom:1.25}
  #clip:after{content:"Footage: Mário J.R. Matos, CC BY";position:absolute;left:12px;bottom:10px;font-size:11.5px;color:#ffffffc0}`;

// The coin's real frames, its curve and the badge, all on one clock. 1.8 s is close to the speed of the clip.
async function heroStage(browser) {
  const page = await stage(browser, HERO.w, HERO.h, heroHtml, heroCss);
  await page.evaluate(async () => {
    const [{ camera, frameAt }, { curveOf, seenAt }, { FOOTAGE }, { rig, seek }, { find }] = await Promise.all(['motion/camera', 'motion/chart', 'motion/footage', 'motion/rig', 'lib/store'].map((q) => import(`/${q}.js`)));
    const m = find('coin'), D = 1800, c = camera(m), curve = document.querySelector('#curve'), seen = seenAt(m, 1);
    document.querySelector('#clip').append(c.el);
    await Object.assign(new Image(), { src: FOOTAGE.coin.src }).decode();
    const anims = rig(document.querySelector('#badge'), m, 'badge', D, 'full');
    const { width: w, height: h } = curve.getBoundingClientRect(), X = (u) => 24 + u * (w - 48), Y = (v) => h * 0.44 - v * h * 0.3, f = curveOf(m, D, 1);
    curve.setAttribute('viewBox', `0 0 ${w} ${h}`);
    window.draw = (t) => {
      const u = Math.min(1, Math.max(0, t / D)), k = Math.round(u * 300);
      c.draw(frameAt(m, c, Math.max(0, t), D, 1));
      seek(anims, Math.max(0, t));
      curve.innerHTML = `<path d="M${Array.from({ length: k + 1 }, (_, i) => `${X(i / 300)} ${Y(f(i / 300))}`).join('L')}" fill="none" stroke="var(--blue)" stroke-width="2.5" stroke-linejoin="round"/>`
        + seen.filter((q) => q[0] <= u).map((q) => `<circle cx="${X(q[0])}" cy="${Y(q[1])}" r="3.6" fill="var(--red)"/>`).join('')
        + `<text x="${w / 2}" y="${h - 24}" text-anchor="middle" fill="var(--ink2)">It speeds up as it stops</text>`;
    };
  });
  return page;
}

const scenes = {
  async hero(browser) {
    await gif(await heroStage(browser), 'hero.gif', 100, (i) => window.draw((i - 8) * 30));
  },

  async social(browser) {
    const page = await heroStage(browser);
    await page.setViewportSize({ width: 1280, height: 640 });
    await page.evaluate(() => {
      window.draw(848);
      const trio = document.querySelector('.trio');
      trio.style.cssText = 'height:430px;width:1080px;zoom:1.02;margin:auto';
      trio.insertAdjacentHTML('beforebegin', '<div style="padding:44px 115px 0;color:var(--ink)"><div style="font-size:68px;font-weight:700;letter-spacing:-.04em;line-height:1">physics-anything</div><div style="font-size:28px;color:var(--ink2);margin-top:12px">Real-world physics as UI motion, for your coding agent.</div></div>');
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
       .ba .u-card{width:290px;font-size:16px}.ba .plain{animation:plain 540ms ease both}@keyframes plain{from{opacity:0;transform:translate(0,-55px)}}
       ${materialCss('ball', { component: 'card', strength: 'clear' })}`);
    await page.evaluate(() => { const a = document.getAnimations(); a.forEach((q) => q.pause()); window.draw = (i) => a.forEach((q) => (q.currentTime = Math.max(0, i - 6) * 30)); });
    await gif(page, 'before-after.gif', 62, (i) => window.draw(i));
  },

  async agent(browser) {
    const css = materialCss('ball', { component: 'card', strength: 'clear' });
    const page = await stage(browser, 880, 400,
      `<div class="ag"><pre id="term"></pre><div class="sheet"><div class="mock"><i></i><i></i><i></i></div><div class="u-card toast notice"></div></div></div>`,
      `.ag{display:grid;grid-template:minmax(0,1fr)/1.35fr 1fr;height:100%}.ag pre{margin:0;padding:24px;background:#14181d;color:#d5dbe3;font:14px/1.6 var(--mono);white-space:pre-wrap;overflow:hidden}.ag pre b{color:#fff;font-weight:600}.ag pre em{font-style:normal;color:#8fb2ff}.ag pre s{text-decoration:none;color:#8d97a3}
       .ag .sheet{position:relative;background:var(--paper);display:grid;place-items:end center;padding-bottom:70px}.ag .u-card{width:270px;font-size:15px}.mock{position:absolute;inset:24px 24px auto;display:grid;gap:12px}.mock i{height:12px;border-radius:6px;background:var(--line);width:60%}.mock i+i{width:90%}.mock i+i+i{width:75%}
       ${css}`);
    await page.evaluate((css) => {
      const a = document.getAnimations(), term = document.querySelector('#term'), card = document.querySelector('.notice');
      a.forEach((q) => q.pause());
      const ask = 'Make the "finished" notice land like a rubber ball', lines = css.split('\n');
      window.draw = (i) => {
        const typed = ask.slice(0, Math.max(0, i - 6)), called = i > 60, shown = Math.max(0, Math.floor((i - 78) / 2)), play = i - 112;
        term.innerHTML = `<s>&gt;</s> <b>${typed}</b>${called ? '' : i % 20 < 12 ? '▍' : ''}` + (called ? `\n\n<em>get_physics_motion</em>({\n  material: "ball",\n  component: "card",\n  strength: "clear"\n})` : '')
          + (shown ? `\n\n<s>${lines.slice(0, Math.min(shown, 7)).join('\n')}${shown > 7 ? `\n  ... ${lines.length - 7} more lines` : ''}</s>` : '');
        card.style.visibility = play >= 0 ? 'visible' : 'hidden';
        a.forEach((q) => (q.currentTime = Math.max(0, play) * 30));
      };
    }, css);
    await gif(page, 'agent.gif', 175, (i) => window.draw(i));
  },
};

// The first run of two cases from evals/compare, exactly as the agent wrote them.
scenes.compare = async (browser) => {
  const runs = path.join(root, 'evals/compare/runs');
  const page = await stage(browser, 880, 640,
    `<div class="cmp"><h2>Without</h2><h2>With physics-anything</h2>${['ball', 'door'].flatMap((id) => ['without', 'with'].map((side) => `<iframe src="/runs/${id}-${side}-1/index.html"></iframe>`)).join('')}</div>`,
    `.cmp{display:grid;grid-template:auto repeat(2,1fr)/1fr 1fr;gap:12px 20px;padding:20px 22px;height:100%;box-sizing:border-box}.cmp h2{margin:0;font-size:22px;letter-spacing:-.02em}.cmp iframe{width:100%;height:100%;border:0;border-radius:6px}`,
    (page) => page.route('**/runs/**', (r) => r.fulfill({ path: path.join(runs, new URL(r.request().url()).pathname.replace('/runs/', '')), contentType: 'text/html' })));
  await page.waitForFunction(() => [...document.querySelectorAll('iframe')].every((f) => f.contentDocument?.readyState === 'complete' && f.contentDocument.querySelector('#run')));
  await page.evaluate(() => {
    const all = [...document.querySelectorAll('iframe')].map((f) => {
      const d = f.contentDocument, run = d.querySelector('#run');
      run.click();
      run.style.display = 'none';
      return d.getAnimations();
    }).flat();
    all.forEach((a) => a.pause());
    window.draw = (i) => all.forEach((a) => (a.currentTime = Math.max(0, i - 8) * 30));
  });
  await gif(page, 'compare.gif', 125, (i) => window.draw(i));
};

for (const m of MATERIALS)
  scenes[m.id] = async (browser) => {
    const page = await stage(browser, 440, 230, '<div class="tile-1"><div id="cam"></div><div class="ui" id="ui"></div></div>',
      `.tile-1{display:grid;grid-template-columns:1fr 1fr;height:100%;background:#f1f2f4}#cam{min-width:0}#cam>svg{width:100%;height:100%;display:block}.tile-1 .ui{position:relative;inset:auto}.tile-1 .hold{zoom:.7}`);
    const frames = await page.evaluate(async ({ id, src }) => {
      const [{ camera, frameAt, runs }, { FOOTAGE }, { lengthsOf, rig, seek, SHOWN }, { find }, { pushOf }] = await Promise.all(['/motion/camera.js', '/motion/footage.js', '/motion/rig.js', '/lib/store.js', src].map((q) => import(q)));
      await Object.assign(new Image(), { src: FOOTAGE[id].src }).decode();
      const m = find(id), c = camera(m), D = lengthsOf(m, SHOWN).ms, period = D + (m.loop ? 0 : 700);
      document.querySelector('#cam').append(c.el);
      const anims = rig(document.querySelector('#ui'), m, m.fits[0], D, SHOWN);
      const total = Math.max(1, Math.round(runs(m, c, 0, 2600) / period)) * period;
      window.draw = (i) => { const t = i * 30; c.draw(m.loop ? (t / total) * c.count : frameAt(m, c, t, D, pushOf(m, SHOWN), total)); seek(anims, t % period); };
      return Math.round(total / 30);
    }, { id: m.id, src: `/@fs${path.join(root, 'src/physics/css.ts')}` });
    await gif(page, `materials/${m.id}.gif`, frames, (i) => window.draw(i));
  };

const picked = process.argv.slice(2);
for (const n of picked) if (!scenes[n]) throw new Error(`No picture called "${n}". Available: ${Object.keys(scenes).join(', ')}.`);
const browser = await launchChromium();
try {
  await Promise.all((picked.length ? picked : Object.keys(scenes)).map((n) => scenes[n](browser)));
} finally {
  await browser.close();
  await site.close();
}
