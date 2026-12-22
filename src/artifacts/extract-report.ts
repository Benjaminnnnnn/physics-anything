import fs from 'node:fs/promises';
import type { MotionTokenSpec } from '../core/types.js';

export interface ExtractVisuals {
  beforeBase64: string;
  midBase64: string;
  afterBase64: string;
  filmstrip: Array<{ timestampMs: number; base64: string; label?: string }>;
}

function safeJsonEmbed(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

export async function generateExtractHtmlReport(params: {
  spec: MotionTokenSpec;
  visuals?: ExtractVisuals;
  outputPath: string;
}): Promise<string> {
  const { spec, visuals, outputPath } = params;
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Physics Anything — Stolen Motion Design Language</title>
<style>
  :root {
    --bg: #07080d;
    --surface: #11131d;
    --surface-2: #171a28;
    --border: rgba(255, 255, 255, 0.09);
    --border-strong: rgba(255, 255, 255, 0.16);
    --text: #f8fafc;
    --muted: #94a3b8;
    --dim: #64748b;
    --emerald: #34d399;
    --sky: #38bdf8;
    --violet: #a78bfa;
    --rose: #fb7185;
    --mono: ui-monospace, "SF Mono", "JetBrains Mono", Menlo, monospace;
    --sans: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    background: var(--bg);
    color: var(--text);
    font-family: var(--sans);
    -webkit-font-smoothing: antialiased;
    line-height: 1.5;
  }
  body {
    background-image:
      radial-gradient(ellipse 75% 45% at 25% -15%, rgba(167, 139, 250, 0.16), transparent 60%),
      radial-gradient(ellipse 65% 40% at 80% -10%, rgba(56, 189, 248, 0.14), transparent 58%);
    min-height: 100vh;
    padding-bottom: 64px;
  }
  .shell { max-width: 1320px; margin: 0 auto; padding: 0 24px; }
  .topbar {
    position: sticky; top: 0; z-index: 20;
    background: rgba(7, 8, 13, 0.86);
    backdrop-filter: blur(12px);
    border-bottom: 1px solid var(--border);
  }
  .topbar-inner { display: flex; align-items: center; justify-content: space-between; height: 60px; gap: 12px; }
  .brand { display: flex; align-items: center; gap: 10px; font-weight: 650; font-size: 15px; }
  .brand-mark {
    width: 26px; height: 26px; border-radius: 7px;
    background: linear-gradient(135deg, #a78bfa, #38bdf8);
    display: grid; place-items: center; color: #07080d; font-weight: 800; font-family: var(--mono); font-size: 12px;
  }
  .pill {
    font-family: var(--mono); font-size: 11px; padding: 3px 10px; border-radius: 999px;
    border: 1px solid rgba(167,139,250,0.45); color: #c4b5fd; background: rgba(167,139,250,0.14);
  }
  .btn {
    appearance: none; border: 1px solid var(--border-strong); background: var(--surface-2);
    color: var(--text); padding: 7px 13px; border-radius: 8px; font-size: 12px; font-weight: 550;
    cursor: pointer; transition: background 140ms ease;
  }
  .btn:hover { background: #22263a; }
  .btn-primary { background: linear-gradient(135deg, #38bdf8, #a78bfa); color: #07080d; border: none; font-weight: 700; }
  .btn.active { background: rgba(56,189,248,0.18); border-color: rgba(56,189,248,0.5); color: #7dd3fc; }
  .hero { padding: 26px 0 18px; display: flex; justify-content: space-between; align-items: flex-end; flex-wrap: wrap; gap: 16px; }
  .hero h1 { font-size: 28px; font-weight: 700; letter-spacing: -0.03em; margin-bottom: 5px; }
  .hero-sub { font-family: var(--mono); font-size: 12px; color: var(--muted); }
  .panel { background: var(--surface); border: 1px solid var(--border); border-radius: 15px; margin-bottom: 22px; overflow: hidden; }
  .panel-header {
    display: flex; justify-content: space-between; align-items: center; padding: 14px 18px;
    border-bottom: 1px solid var(--border); gap: 12px; flex-wrap: wrap;
  }
  .panel-title { font-size: 14.5px; font-weight: 650; display: flex; align-items: center; gap: 10px; }
  .panel-body { padding: 18px; }

  /* Visual Before / Mid / After Showcase */
  .triptych {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 14px;
    margin-bottom: 18px;
  }
  @media (max-width: 900px) { .triptych { grid-template-columns: 1fr; } }
  .shot-card {
    background: #0a0c12;
    border: 1px solid var(--border-strong);
    border-radius: 12px;
    overflow: hidden;
  }
  .shot-img-wrap { position: relative; aspect-ratio: 16 / 9; background: #000; }
  .shot-img-wrap img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .shot-badge {
    position: absolute; top: 9px; left: 9px;
    font-family: var(--mono); font-size: 11px; font-weight: 700;
    padding: 3px 9px; border-radius: 6px;
    background: rgba(7, 8, 13, 0.86); border: 1px solid rgba(255,255,255,0.16);
  }
  .shot-footer {
    padding: 9px 12px; display: flex; justify-content: space-between;
    font-family: var(--mono); font-size: 11px; color: var(--muted);
  }

  /* Interactive Before/After Curtain */
  .split-wrap {
    position: relative; aspect-ratio: 16 / 9; max-width: 980px; margin: 0 auto;
    border-radius: 12px; overflow: hidden; border: 1px solid var(--border-strong);
    background: #000; cursor: ew-resize; user-select: none;
  }
  .split-wrap img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
  .split-after-clip { position: absolute; inset: 0; clip-path: inset(0 0 0 50%); }
  .split-divider { position: absolute; top: 0; bottom: 0; left: 50%; width: 2px; background: #f8fafc; box-shadow: 0 0 14px rgba(56,189,248,0.8); pointer-events: none; }
  .split-handle {
    position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
    width: 34px; height: 34px; border-radius: 999px; background: #f8fafc; color: #07080d;
    display: grid; place-items: center; font-weight: 800; font-size: 13px; box-shadow: 0 4px 16px rgba(0,0,0,0.6);
  }
  .split-hud {
    position: absolute; top: 12px; left: 12px; right: 12px; display: flex; justify-content: space-between; pointer-events: none;
  }
  .hud-tag {
    background: rgba(7,8,13,0.85); border: 1px solid rgba(255,255,255,0.16);
    padding: 4px 10px; border-radius: 7px; font-family: var(--mono); font-size: 11px; font-weight: 700;
  }

  /* Filmstrip */
  .filmstrip {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 10px; margin-top: 14px;
  }
  .film-cell {
    background: #0b0d14; border: 1px solid var(--border); border-radius: 9px; overflow: hidden;
  }
  .film-cell img { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; display: block; }
  .film-cap { padding: 5px 8px; font-family: var(--mono); font-size: 10.5px; color: var(--muted); display: flex; justify-content: space-between; }

  .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-bottom: 22px; }
  .kpi { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px; }
  .kpi-label { font-family: var(--mono); font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--dim); margin-bottom: 5px; }
  .kpi-val { font-family: var(--mono); font-size: 22px; font-weight: 700; }

  /* Race Cards: Default CSS vs Stolen Motion */
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 16px; }
  .card {
    background: var(--surface-2); border: 1px solid var(--border); border-radius: 13px;
    padding: 16px; display: flex; flex-direction: column; gap: 12px;
  }
  .card-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
  .token-name { font-family: var(--mono); font-size: 13px; color: var(--sky); font-weight: 700; }
  .token-val { font-family: var(--mono); font-size: 11.5px; color: var(--muted); word-break: break-all; }
  .feel-tag {
    font-family: var(--mono); font-size: 10.5px; font-weight: 600; padding: 2px 8px; border-radius: 6px;
    background: rgba(52,211,153,0.16); color: var(--emerald); white-space: nowrap;
  }
  .race-box { display: flex; flex-direction: column; gap: 8px; }
  .race-label { font-family: var(--mono); font-size: 10px; color: var(--dim); display: flex; justify-content: space-between; margin-bottom: 3px; }
  .playground {
    height: 40px; background: #090b11; border: 1px solid var(--border); border-radius: 9px;
    padding: 5px; position: relative; display: flex; align-items: center; overflow: hidden;
  }
  .puck {
    width: 28px; height: 28px; border-radius: 7px;
    background: linear-gradient(135deg, #38bdf8, #a78bfa);
    box-shadow: 0 0 16px rgba(56,189,248,0.45);
    transform: translate3d(0, 0, 0);
  }
  .puck-bad {
    background: linear-gradient(135deg, #f43f5e, #fb923c);
    box-shadow: 0 0 12px rgba(244,63,94,0.35);
    opacity: 0.85;
  }
  .stagger-stage { display: flex; flex-direction: column; gap: 8px; }
  .stagger-bar {
    height: 30px; border-radius: 8px; background: linear-gradient(90deg, rgba(56,189,248,0.22), rgba(167,139,250,0.24));
    border: 1px solid rgba(56,189,248,0.4); padding: 0 12px; display: flex; align-items: center; justify-content: space-between;
    font-family: var(--mono); font-size: 11px; color: var(--text);
  }
  .tabs { display: flex; gap: 8px; flex-wrap: wrap; }
  pre {
    background: #090b11; border: 1px solid var(--border); border-radius: 10px; padding: 16px;
    font-family: var(--mono); font-size: 12px; color: #e2e8f0; overflow-x: auto; max-height: 440px;
  }
</style>
</head>
<body>
  <header class="topbar">
    <div class="shell topbar-inner">
      <div class="brand">
        <div class="brand-mark">E</div>
        <span>Physics Anything</span>
        <span class="pill">STOLEN MOTION SPEC</span>
      </div>
      <div style="display:flex;gap:8px;">
        <button class="btn" id="replay-all-btn">Replay All</button>
        <button class="btn" id="slowmo-btn">Speed: 1×</button>
        <button class="btn btn-primary" id="copy-agent-btn">Copy Agent Prompt</button>
      </div>
    </div>
  </header>

  <main class="shell" id="app"></main>

<script id="extract-data" type="application/json">${safeJsonEmbed({ spec, visuals })}</script>
<script>
(() => {
  const { spec: SPEC, visuals: VIS } = JSON.parse(document.getElementById('extract-data').textContent);
  const app = document.getElementById('app');
  let slowFactor = 1;

  const esc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function renderBezierSvg(bezier, color) {
    const [x1, y1, x2, y2] = bezier || [0.16, 1, 0.3, 1];
    const sx = (v) => (8 + Math.max(-0.2, Math.min(1.2, v)) * 64).toFixed(1);
    const sy = (v) => (52 - Math.max(-0.25, Math.min(1.3, v)) * 38).toFixed(1);
    return \`<svg width="84" height="62" viewBox="0 0 84 62">
      <rect x="1" y="1" width="82" height="60" rx="8" fill="#090b11" stroke="rgba(255,255,255,0.09)" />
      <line x1="8" y1="52" x2="76" y2="14" stroke="rgba(244,63,94,0.35)" stroke-dasharray="3,3" />
      <path d="M 8 52 C \${sx(x1)} \${sy(y1)}, \${sx(x2)} \${sy(y2)}, 76 14" fill="none" stroke="\${color}" stroke-width="2.5" stroke-linecap="round" />
    </svg>\`;
  }

  const s = SPEC.summary;
  const t = SPEC.tokens;

  const visualHero = VIS && VIS.beforeBase64 ? \`
    <section class="panel">
      <div class="panel-header">
        <div class="panel-title">
          <span>Captured Visual Before → Mid-Motion → After</span>
          <span class="pill">\${esc(SPEC.source.viewport.width)}×\${esc(SPEC.source.viewport.height)}</span>
        </div>
        <div class="tabs">
          <button class="btn active" id="vis-triptych-btn">Before / Mid / After</button>
          <button class="btn" id="vis-curtain-btn">Interactive Split Curtain</button>
        </div>
      </div>
      <div class="panel-body">
        <div id="vis-triptych">
          <div class="triptych">
            <div class="shot-card">
              <div class="shot-img-wrap">
                <img src="data:image/jpeg;base64,\${VIS.beforeBase64}" alt="Before state" />
                <span class="shot-badge" style="color:#94a3b8">01 · BEFORE (t=0ms)</span>
              </div>
              <div class="shot-footer"><span>Initial Resting State</span><span>t = 0ms</span></div>
            </div>
            <div class="shot-card" style="border-color:rgba(56,189,248,0.45)">
              <div class="shot-img-wrap">
                <img src="data:image/jpeg;base64,\${VIS.midBase64}" alt="Mid transition" />
                <span class="shot-badge" style="color:#38bdf8">02 · MID-MOTION</span>
              </div>
              <div class="shot-footer"><span>Active Curves &amp; Stagger</span><span>In Flight</span></div>
            </div>
            <div class="shot-card" style="border-color:rgba(52,211,153,0.45)">
              <div class="shot-img-wrap">
                <img src="data:image/jpeg;base64,\${VIS.afterBase64}" alt="After state" />
                <span class="shot-badge" style="color:#34d399">03 · AFTER (Settled)</span>
              </div>
              <div class="shot-footer"><span>Final Target State</span><span>t = \${SPEC.source.durationMs}ms</span></div>
            </div>
          </div>
          \${VIS.filmstrip && VIS.filmstrip.length > 2 ? \`
          <div class="filmstrip">
            \${VIS.filmstrip.map((f, idx) => \`
              <div class="film-cell">
                <img src="data:image/jpeg;base64,\${f.base64}" alt="Frame \${idx + 1}" />
                <div class="film-cap"><span>#\${idx + 1} \${esc(f.label || '')}</span><span>+\${Math.round(f.timestampMs)}ms</span></div>
              </div>
            \`).join('')}
          </div>\` : ''}
        </div>

        <div id="vis-curtain" style="display:none;">
          <div class="split-wrap" id="extract-split">
            <img src="data:image/jpeg;base64,\${VIS.beforeBase64}" alt="Before" />
            <div class="split-after-clip" id="extract-clip">
              <img src="data:image/jpeg;base64,\${VIS.afterBase64}" alt="After" />
            </div>
            <div class="split-divider" id="extract-divider"><div class="split-handle">↔</div></div>
            <div class="split-hud">
              <span class="hud-tag" style="color:#94a3b8">BEFORE (t=0ms)</span>
              <span class="hud-tag" style="color:#34d399">AFTER (Settled)</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  \` : '';

  const easingCards = t.easings.map((e, i) => \`
    <div class="card">
      <div class="card-top">
        <div>
          <div class="token-name">\${esc(e.name)}</div>
          <div class="token-val">\${esc(e.cssValue)}</div>
        </div>
        \${renderBezierSvg(e.cubicBezier, '#38bdf8')}
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span class="feel-tag">\${esc(e.feel)}</span>
        <span style="font-family:var(--mono);font-size:11px;color:var(--dim);">captured \${e.usageCount}×</span>
      </div>
      <div class="race-box">
        <div>
          <div class="race-label"><span style="color:var(--rose)">BEFORE · Generic CSS linear</span><span>Robotic</span></div>
          <div class="playground"><div class="puck puck-bad" id="ease-bad-\${i}"></div></div>
        </div>
        <div>
          <div class="race-label"><span style="color:var(--emerald)">AFTER · Stolen \${esc(e.name)}</span><span>Crafted</span></div>
          <div class="playground"><div class="puck" id="ease-puck-\${i}"></div></div>
        </div>
      </div>
      <button class="btn replay-ease-btn" data-idx="\${i}" data-easing="\${esc(e.cssValue)}">Race Curve</button>
    </div>
  \`).join('');

  const springCards = t.springs.map((sp, i) => \`
    <div class="card">
      <div class="card-top">
        <div>
          <div class="token-name">\${esc(sp.name)}</div>
          <div class="token-val">stiffness: \${sp.stiffness} · damping: \${sp.damping} · mass: \${sp.mass}</div>
        </div>
        <span class="feel-tag">~\${sp.durationMs}ms · \${sp.overshootPct}% bounce</span>
      </div>
      <div class="token-val">Source: \${esc(sp.sourceSelector)} (\${esc(sp.property)})</div>
      <div class="race-box">
        <div>
          <div class="race-label"><span style="color:var(--rose)">BEFORE · Generic CSS ease</span><span>Flat</span></div>
          <div class="playground"><div class="puck puck-bad" id="spring-bad-\${i}"></div></div>
        </div>
        <div>
          <div class="race-label"><span style="color:var(--emerald)">AFTER · Extracted Spring Physics</span><span>Tactile</span></div>
          <div class="playground"><div class="puck" id="spring-puck-\${i}" style="background:linear-gradient(135deg,#34d399,#38bdf8)"></div></div>
        </div>
      </div>
      <button class="btn replay-spring-btn" data-idx="\${i}" data-easing="\${esc(sp.cssLinearEasing)}" data-dur="\${sp.durationMs}">Race Spring</button>
    </div>
  \`).join('');

  const staggerCards = t.staggers.map((st, i) => \`
    <div class="card">
      <div class="card-top">
        <div>
          <div class="token-name">\${esc(st.name)}</div>
          <div class="token-val">\${esc(st.parentSelector)} · \${st.itemCount} siblings</div>
        </div>
        <span class="feel-tag">\${st.stepDelayMs}ms step · \${st.uniformityPct}% uniform</span>
      </div>
      <div class="stagger-stage" id="stagger-stage-\${i}">
        \${st.selectors.slice(0, 5).map((sel, j) => \`
          <div class="stagger-bar" data-delay="\${j * st.stepDelayMs}" data-dur="\${st.sharedDurationMs}" data-ease="\${esc(st.sharedEasing)}">
            <span>#\${j + 1} \${esc(sel.slice(-34))}</span>
            <span>+\${j * st.stepDelayMs}ms</span>
          </div>
        \`).join('')}
      </div>
      <button class="btn replay-stagger-btn" data-idx="\${i}">Replay Cascade</button>
    </div>
  \`).join('');

  app.innerHTML = \`
    <section class="hero">
      <div>
        <h1>Stolen Motion Design Language</h1>
        <div class="hero-sub">Source: \${esc(SPEC.source.url)} · Dominant Feel: \${esc(s.dominantFeel)}</div>
      </div>
    </section>

    \${visualHero}

    <section class="kpi-grid">
      <div class="kpi"><div class="kpi-label">Animations Captured</div><div class="kpi-val">\${s.animationsCaptured}</div></div>
      <div class="kpi"><div class="kpi-label">Duration Tokens</div><div class="kpi-val">\${s.uniqueDurations}</div></div>
      <div class="kpi"><div class="kpi-label">Easing Curves</div><div class="kpi-val">\${s.uniqueEasings}</div></div>
      <div class="kpi"><div class="kpi-label">Springs Estimated</div><div class="kpi-val">\${s.springsDetected}</div></div>
      <div class="kpi"><div class="kpi-label">Stagger Cascades</div><div class="kpi-val">\${s.staggersDetected}</div></div>
      <div class="kpi"><div class="kpi-label">GPU Composited</div><div class="kpi-val" style="color:var(--emerald)">\${s.compositorRatioPct}%</div></div>
    </section>

    <section class="panel">
      <div class="panel-header"><div class="panel-title">Visual Curve Races — Default CSS vs. Stolen Curves</div></div>
      <div class="panel-body">
        \${t.easings.length ? '<div class="cards">' + easingCards + '</div>' : '<div class="token-val">No CSS/WAAPI easing curves captured.</div>'}
      </div>
    </section>

    \${t.springs.length ? \`
    <section class="panel">
      <div class="panel-header"><div class="panel-title">Estimated Spring Physics Races (Framer Motion + CSS linear())</div></div>
      <div class="panel-body"><div class="cards">\${springCards}</div></div>
    </section>\` : ''}

    \${t.staggers.length ? \`
    <section class="panel">
      <div class="panel-header"><div class="panel-title">Extracted Stagger Rhythms</div></div>
      <div class="panel-body"><div class="cards">\${staggerCards}</div></div>
    </section>\` : ''}

    <section class="panel">
      <div class="panel-header">
        <div class="panel-title">Reusable Motion Token Exports</div>
        <div class="tabs">
          <button class="btn active export-tab" data-tab="css">CSS Variables</button>
          <button class="btn export-tab" data-tab="ts">Framer Motion / TS</button>
          <button class="btn export-tab" data-tab="json">tokens.json</button>
          <button class="btn" id="copy-code-btn">Copy Code</button>
        </div>
      </div>
      <div class="panel-body">
        <pre id="export-code">\${esc(SPEC.exports.css)}</pre>
      </div>
    </section>
  \`;

  // Wire Visual Before/After Triptych vs Split Curtain toggle
  const triptychEl = document.getElementById('vis-triptych');
  const curtainEl = document.getElementById('vis-curtain');
  const triptychBtn = document.getElementById('vis-triptych-btn');
  const curtainBtn = document.getElementById('vis-curtain-btn');
  if (triptychBtn && curtainBtn) {
    triptychBtn.addEventListener('click', () => {
      triptychEl.style.display = 'block';
      curtainEl.style.display = 'none';
      triptychBtn.classList.add('active');
      curtainBtn.classList.remove('active');
    });
    curtainBtn.addEventListener('click', () => {
      triptychEl.style.display = 'none';
      curtainEl.style.display = 'block';
      curtainBtn.classList.add('active');
      triptychBtn.classList.remove('active');
    });
    const splitWrap = document.getElementById('extract-split');
    const splitClip = document.getElementById('extract-clip');
    const splitDivider = document.getElementById('extract-divider');
    let dragging = false;
    function updateSplit(clientX) {
      const rect = splitWrap.getBoundingClientRect();
      const pct = Math.max(2, Math.min(98, ((clientX - rect.left) / rect.width) * 100));
      splitClip.style.clipPath = \`inset(0 0 0 \${pct.toFixed(1)}%)\`;
      splitDivider.style.left = pct.toFixed(1) + '%';
    }
    splitWrap.addEventListener('pointerdown', (ev) => { dragging = true; updateSplit(ev.clientX); });
    window.addEventListener('pointermove', (ev) => { if (dragging) updateSplit(ev.clientX); });
    window.addEventListener('pointerup', () => { dragging = false; });
  }

  let activeTab = 'css';
  const codeEl = document.getElementById('export-code');

  document.getElementById('slowmo-btn').addEventListener('click', (e) => {
    slowFactor = slowFactor === 1 ? 3 : 1;
    e.target.textContent = slowFactor === 1 ? 'Speed: 1×' : 'Speed: 0.33× Slow-Mo';
    e.target.classList.toggle('active', slowFactor !== 1);
  });

  document.getElementById('copy-agent-btn').addEventListener('click', async (e) => {
    await navigator.clipboard.writeText(SPEC.exports.agentPrompt);
    e.target.textContent = 'Copied Prompt ✓';
    setTimeout(() => (e.target.textContent = 'Copy Agent Prompt'), 1600);
  });

  document.querySelectorAll('.export-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      document.querySelectorAll('.export-tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      if (activeTab === 'css') codeEl.textContent = SPEC.exports.css;
      else if (activeTab === 'ts') codeEl.textContent = SPEC.exports.typescript;
      else codeEl.textContent = JSON.stringify(SPEC.tokens, null, 2);
    });
  });

  document.getElementById('copy-code-btn').addEventListener('click', async (e) => {
    await navigator.clipboard.writeText(codeEl.textContent);
    e.target.textContent = 'Copied ✓';
    setTimeout(() => (e.target.textContent = 'Copy Code'), 1500);
  });

  function runEaseRace(btn) {
    const idx = btn.dataset.idx;
    const puck = document.getElementById('ease-puck-' + idx);
    const bad = document.getElementById('ease-bad-' + idx);
    const dist = Math.max(120, puck.parentElement.clientWidth - 44);
    const dur = Math.max(280, (SPEC.tokens.durations[0]?.valueMs || 280) * 1.4) * slowFactor;
    [puck, bad].forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
    bad.animate([{ transform: 'translate3d(0,0,0)' }, { transform: \`translate3d(\${dist}px,0,0)\` }], { duration: dur, easing: 'linear', fill: 'forwards' });
    puck.animate([{ transform: 'translate3d(0,0,0)' }, { transform: \`translate3d(\${dist}px,0,0)\` }], { duration: dur, easing: btn.dataset.easing, fill: 'forwards' });
  }

  function runSpringRace(btn) {
    const idx = btn.dataset.idx;
    const puck = document.getElementById('spring-puck-' + idx);
    const bad = document.getElementById('spring-bad-' + idx);
    const dist = Math.max(120, puck.parentElement.clientWidth - 44);
    const dur = Math.max(320, Number(btn.dataset.dur || 320) * 1.3) * slowFactor;
    [puck, bad].forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
    bad.animate([{ transform: 'translate3d(0,0,0)' }, { transform: \`translate3d(\${dist}px,0,0)\` }], { duration: dur, easing: 'ease', fill: 'forwards' });
    puck.animate([{ transform: 'translate3d(0,0,0)' }, { transform: \`translate3d(\${dist}px,0,0)\` }], { duration: dur, easing: btn.dataset.easing, fill: 'forwards' });
  }

  function runStaggerReplay(btn) {
    const stage = document.getElementById('stagger-stage-' + btn.dataset.idx);
    stage.querySelectorAll('.stagger-bar').forEach((bar) => {
      bar.getAnimations().forEach((a) => a.cancel());
      bar.animate(
        [{ opacity: 0, transform: 'translate3d(-22px, 0, 0)' }, { opacity: 1, transform: 'translate3d(0, 0, 0)' }],
        {
          duration: Number(bar.dataset.dur || 240) * slowFactor,
          delay: Number(bar.dataset.delay || 0) * slowFactor,
          easing: bar.dataset.ease || 'cubic-bezier(0.16, 1, 0.3, 1)',
          fill: 'both',
        }
      );
    });
  }

  document.querySelectorAll('.replay-ease-btn').forEach((btn) => btn.addEventListener('click', () => runEaseRace(btn)));
  document.querySelectorAll('.replay-spring-btn').forEach((btn) => btn.addEventListener('click', () => runSpringRace(btn)));
  document.querySelectorAll('.replay-stagger-btn').forEach((btn) => btn.addEventListener('click', () => runStaggerReplay(btn)));

  function replayAll() {
    document.querySelectorAll('.replay-ease-btn').forEach(runEaseRace);
    document.querySelectorAll('.replay-spring-btn').forEach(runSpringRace);
    document.querySelectorAll('.replay-stagger-btn').forEach(runStaggerReplay);
  }
  document.getElementById('replay-all-btn').addEventListener('click', replayAll);
  setTimeout(replayAll, 350);
})();
</script>
</body>
</html>`;

  await fs.writeFile(outputPath, html, 'utf8');
  return outputPath;
}
