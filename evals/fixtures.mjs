import http from 'node:http';
import { materialCss } from '../dist/index.js';

/**
 * Deterministic benchmark fixtures for Physics Anything evaluation,
 * grader calibration, thin end-to-end vertical slice (INT-003),
 * and authorized motion extraction & reconstruction validation.
 */

export const FIXTURES = {
  'known-good-measured-bounce': `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Fixture: Our Own Measured Bounce</title>
<style>
  body { font-family: system-ui, sans-serif; padding: 160px 24px; }
  .slot:empty { height: 54px; }
  .notice { width: 240px; padding: 16px; border: 1px solid #ccc; border-radius: 8px; }
  ${materialCss('ball', { component: 'card', durationMs: 540 })}
</style>
</head>
<body>
  <button id="save" onclick="document.querySelector('.slot').innerHTML = '<div class=notice>Changes saved</div>'">Save</button>
  <div class="slot"></div>
</body>
</html>`,

  'known-good-drawer': `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Fixture: Known-Good Interruptible Drawer</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: system-ui, sans-serif; padding: 24px; background: #f8fafc; color: #0f172a; }
  #toggle-btn { padding: 10px 16px; border-radius: 8px; border: none; background: #0f172a; color: #fff; cursor: pointer; font-weight: 600; }
  #main-card { margin-top: 20px; padding: 20px; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; width: 480px; }
  #drawer {
    position: fixed; top: 0; right: 0; bottom: 0; width: 320px; background: #fff;
    border-left: 1px solid #e2e8f0; padding: 24px;
    opacity: 0; pointer-events: none;
    transform: translate3d(100%, 0, 0);
    will-change: transform, opacity;
  }
  @media (prefers-reduced-motion: no-preference) {
    #drawer {
      transition: transform 180ms cubic-bezier(0.4, 0, 1, 1), opacity 160ms ease-in;
    }
    #drawer.open {
      transition: transform 240ms cubic-bezier(0.16, 1, 0.3, 1), opacity 220ms ease-out;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    #drawer { transform: none; transition: opacity 80ms ease-out; }
  }
  #drawer.open { transform: translate3d(0, 0, 0); opacity: 1; pointer-events: auto; }
</style>
</head>
<body>
  <button id="toggle-btn" type="button" aria-expanded="false" aria-controls="drawer">Toggle Drawer</button>
  <div id="main-card">Stable workspace content that never shifts.</div>
  <aside id="drawer" inert data-state="closed">
    <h2>Inspector</h2>
    <p>Smooth, interruptible, GPU-composited drawer.</p>
  </aside>
  <script>
    const btn = document.getElementById('toggle-btn');
    const drawer = document.getElementById('drawer');
    let isOpen = false;
    btn.addEventListener('click', () => {
      isOpen = !isOpen;
      drawer.classList.toggle('open', isOpen);
      drawer.inert = !isOpen;
      drawer.setAttribute('data-state', isOpen ? 'open' : 'closed');
      btn.setAttribute('aria-expanded', String(isOpen));
    });
  </script>
</body>
</html>`,

  'flawed-interruptibility-drawer': `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Fixture: Flawed Non-Interruptible Drawer (INT-003)</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: system-ui, sans-serif; padding: 24px; background: #f8fafc; color: #0f172a; }
  #toggle-btn { padding: 10px 16px; border-radius: 8px; border: none; background: #0f172a; color: #fff; cursor: pointer; font-weight: 600; }
  #main-card { margin-top: 20px; padding: 20px; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; width: 480px; }
  @keyframes slideInDrawer {
    from { transform: translate3d(100%, 0, 0); opacity: 0; }
    to { transform: translate3d(0, 0, 0); opacity: 1; }
  }
  #drawer {
    position: fixed; top: 0; right: 0; bottom: 0; width: 320px; background: #fff;
    border-left: 1px solid #e2e8f0; padding: 24px;
    transform: translate3d(100%, 0, 0); opacity: 0; pointer-events: none;
  }
  #drawer.open {
    transform: translate3d(0, 0, 0); opacity: 1; pointer-events: auto;
    animation: slideInDrawer 420ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
  }
  @media (prefers-reduced-motion: reduce) {
    #drawer.open { animation: none; }
  }
</style>
</head>
<body>
  <button id="toggle-btn" type="button" aria-expanded="false" aria-controls="drawer">Toggle Drawer</button>
  <div id="main-card">Workspace content</div>
  <aside id="drawer" data-state="closed">
    <h2>Non-Interruptible Inspector</h2>
    <p>Ignores reverse click while animation is running.</p>
  </aside>
  <script>
    const btn = document.getElementById('toggle-btn');
    const drawer = document.getElementById('drawer');
    let isOpen = false;
    let isAnimating = false;
    btn.addEventListener('click', () => {
      // INT-003 defect: ignores opposite interaction mid-flight!
      if (isAnimating) return;
      isAnimating = true;
      isOpen = !isOpen;
      drawer.classList.toggle('open', isOpen);
      drawer.setAttribute('data-state', isOpen ? 'open' : 'closed');
      btn.setAttribute('aria-expanded', String(isOpen));
      setTimeout(() => { isAnimating = false; }, 440);
    });
  </script>
</body>
</html>`,

  'flawed-reduced-motion': `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Fixture: Flawed Reduced Motion (A11Y-001)</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: system-ui, sans-serif; padding: 24px; background: #f8fafc; }
  #open-panel { padding: 10px 16px; border-radius: 8px; border: none; background: #0f172a; color: #fff; cursor: pointer; }
  #hero-panel {
    position: fixed; top: 80px; right: 24px; width: 320px; padding: 24px;
    background: #fff; border: 1px solid #cbd5e1; border-radius: 12px;
    transform: translate3d(340px, 0, 0) scale(0.92); opacity: 0;
    /* A11Y-001 defect: no prefers-reduced-motion media query */
    transition: transform 320ms cubic-bezier(0.16, 1, 0.3, 1), opacity 280ms ease-out;
  }
  #hero-panel.open { transform: translate3d(0, 0, 0) scale(1); opacity: 1; }
</style>
</head>
<body>
  <button id="open-panel" type="button">Show Panel</button>
  <section id="hero-panel">Spatial motion without reduced-motion query.</section>
  <script>
    document.getElementById('open-panel').addEventListener('click', () => {
      document.getElementById('hero-panel').classList.toggle('open');
    });
  </script>
</body>
</html>`,

  'flawed-layout-cls': `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Fixture: Flawed Layout Animation & CLS (PERF-001 + PERF-002)</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: system-ui, sans-serif; padding: 24px; background: #f8fafc; }
  #trigger-cls { padding: 10px 16px; border-radius: 8px; border: none; background: #0f172a; color: #fff; cursor: pointer; }
  #alert-banner {
    height: 0; overflow: hidden; margin-top: 0; background: #fee2e2; color: #991b1b;
    border-radius: 8px; padding: 0 16px;
    transition: height 360ms cubic-bezier(0.16, 1, 0.3, 1), margin-top 360ms ease-out;
  }
  #alert-banner.open { height: 112px; margin-top: 16px; padding-top: 24px; }
  #main-content {
    margin-top: 18px; padding: 28px; background: #fff; border: 1px solid #cbd5e1;
    border-radius: 12px; width: 100%; height: 520px;
  }
</style>
</head>
<body>
  <button id="trigger-cls" type="button">Show Banner</button>
  <div id="alert-banner">Delayed inline banner causing CLS!</div>
  <main id="main-content">Primary reading area shifted downward unexpectedly.</main>
  <script>
    document.getElementById('trigger-cls').addEventListener('click', () => {
      setTimeout(() => document.getElementById('alert-banner').classList.add('open'), 120);
    });
  </script>
</body>
</html>`,

  'reference-authorized-motion': `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Fixture: Authorized Reference Motion (Ground Truth)</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: system-ui, sans-serif; padding: 24px; background: #f8fafc; }
  #run-ref { padding: 10px 16px; border-radius: 8px; border: none; background: #0d99ff; color: #fff; cursor: pointer; font-weight: 600; }
  #ref-sheet {
    position: fixed; top: 80px; right: 24px; width: 300px; height: 180px;
    background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 20px;
    transform: translate3d(240px, 0, 0); opacity: 0;
    transition: transform 280ms cubic-bezier(0.16, 1, 0.3, 1), opacity 280ms cubic-bezier(0.16, 1, 0.3, 1);
    will-change: transform, opacity;
  }
  #ref-sheet.open { transform: translate3d(0, 0, 0); opacity: 1; }
  #ref-spring-badge {
    position: fixed; bottom: 40px; left: 40px; padding: 10px 16px; border-radius: 999px;
    background: #0f172a; color: #fff; font-size: 13px; font-weight: 600;
    transform: translate3d(0, 120px, 0);
  }
</style>
</head>
<body>
  <button id="run-ref" type="button">Trigger Reference</button>
  <section id="ref-sheet">Ground-truth CSS cubic-bezier(0.16, 1, 0.3, 1) · 280ms</section>
  <div id="ref-spring-badge">Ground-truth JS spring (k=320, d=22, m=1)</div>
  <script>
    const sheet = document.getElementById('ref-sheet');
    const badge = document.getElementById('ref-spring-badge');
    document.getElementById('run-ref').addEventListener('click', () => {
      sheet.classList.add('open');
      // Analytical damped harmonic oscillator: stiffness=320, damping=22, mass=1
      const k = 320, d = 22, m = 1;
      const w0 = Math.sqrt(k / m);
      const zeta = d / (2 * Math.sqrt(k * m));
      const wd = w0 * Math.sqrt(1 - zeta * zeta);
      const startTs = performance.now();
      function step(now) {
        const t = (now - startTs) / 1000;
        const progress = 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t));
        const ty = 120 * (1 - progress);
        badge.style.transform = 'translate3d(0, ' + ty.toFixed(2) + 'px, 0)';
        if (t < 0.72) requestAnimationFrame(step);
        else badge.style.transform = 'translate3d(0, 0px, 0)';
      }
      requestAnimationFrame(step);
    });
  </script>
</body>
</html>`,

  'opaque-canvas-motion': `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Fixture: Opaque Canvas Animation Surface</title>
<style>
  body { font-family: system-ui, sans-serif; padding: 24px; background: #0f172a; color: #f8fafc; }
  canvas { border: 1px solid #334155; border-radius: 12px; display: block; margin-top: 16px; }
  #start-canvas { padding: 10px 16px; border-radius: 8px; border: none; background: #38bdf8; color: #0f172a; font-weight: 600; cursor: pointer; }
</style>
</head>
<body>
  <button id="start-canvas" type="button">Pulse Canvas</button>
  <canvas id="hero-canvas" width="480" height="220"></canvas>
  <script>
    const canvas = document.getElementById('hero-canvas');
    const ctx = canvas.getContext('2d');
    let phase = 0;
    function draw() {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 480, 220);
      ctx.fillStyle = '#38bdf8';
      const x = 40 + (Math.sin(phase) * 0.5 + 0.5) * 340;
      ctx.fillRect(x, 80, 60, 60);
      phase += 0.08;
      if (phase < 6) requestAnimationFrame(draw);
    }
    document.getElementById('start-canvas').addEventListener('click', () => { phase = 0; draw(); });
  </script>
</body>
</html>`,
};

/**
 * Generates an independent clean-room target-project HTML implementation
 * strictly from a canonical MotionSpec track (no copied markup or assets).
 */
export function buildCleanRoomRecreationHtml(track) {
  const dur = Math.round(track.timing.durationMs ?? 240);
  const easing = track.easing.cssValue || 'cubic-bezier(0.16, 1, 0.3, 1)';
  const fromTransform = track.states.initial?.transform ?? 'translate3d(240px, 0, 0)';
  const toTransform = track.states.final?.transform ?? 'translate3d(0, 0, 0)';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Clean-Room Recreation from MotionSpec</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: system-ui, sans-serif; padding: 24px; background: #ffffff; }
  #run-recreated { padding: 10px 16px; border-radius: 8px; border: 1px solid #0f172a; background: #fff; cursor: pointer; }
  #recreated-card {
    position: fixed; top: 80px; right: 24px; width: 300px; height: 180px;
    background: #f1f5f9; border-radius: 10px; padding: 20px;
    transform: ${fromTransform}; opacity: 0;
    transition: transform ${dur}ms ${easing}, opacity ${dur}ms ${easing};
    will-change: transform, opacity;
  }
  #recreated-card.active { transform: ${toTransform}; opacity: 1; }
  @media (prefers-reduced-motion: reduce) {
    #recreated-card { transform: none; transition: opacity 80ms ease-out; }
  }
</style>
</head>
<body>
  <button id="run-recreated" type="button">Open Local Component</button>
  <article id="recreated-card">Independent user project component driven by MotionSpec.</article>
  <script>
    document.getElementById('run-recreated').addEventListener('click', () => {
      document.getElementById('recreated-card').classList.add('active');
    });
  </script>
</body>
</html>`;
}

export async function startFixtureServer(extraRoutes = {}) {
  const routes = { ...FIXTURES, ...extraRoutes };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const key = url.pathname.replace(/^\/+/, '');
    const html = routes[key];
    if (!html) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end(`Unknown fixture: ${key}`);
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(html);
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    urlFor: (name) => `${baseUrl}/${name}`,
    setRoute: (name, html) => {
      routes[name] = html;
    },
    close: () =>
      new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
