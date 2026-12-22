import fs from 'node:fs/promises';
import type {
  CapturedFrameImage,
  ComparisonResult,
  InspectionResult,
} from '../core/types.js';
import { selectRepresentativeFrames } from './contact-sheet.js';

interface ReportPayload {
  mode: 'single' | 'comparison';
  single?: {
    result: InspectionResult;
    frames: CapturedFrameImage[];
  };
  comparison?: {
    result: ComparisonResult;
    beforeFrames: CapturedFrameImage[];
    afterFrames: CapturedFrameImage[];
  };
}

function safeJsonEmbed(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

function buildReportHtml(payload: ReportPayload): string {
  const title = payload.mode === 'comparison'
    ? `Physics Anything — Before vs. After (${payload.comparison!.result.before.summary.score} → ${payload.comparison!.result.after.summary.score})`
    : `Physics Anything — ${payload.single!.result.meta.label} (${payload.single!.result.summary.score}/100)`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title}</title>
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
    --emerald-bg: rgba(16, 185, 129, 0.15);
    --amber: #fbbf24;
    --amber-bg: rgba(245, 158, 11, 0.16);
    --rose: #fb7185;
    --rose-bg: rgba(244, 63, 94, 0.18);
    --sky: #38bdf8;
    --sky-bg: rgba(56, 189, 248, 0.16);
    --violet: #a78bfa;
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
      radial-gradient(ellipse 75% 45% at 20% -15%, rgba(244, 63, 94, 0.12), transparent 58%),
      radial-gradient(ellipse 75% 45% at 80% -15%, rgba(16, 185, 129, 0.14), transparent 58%);
    min-height: 100vh;
    padding-bottom: 72px;
  }
  .shell { max-width: 1380px; margin: 0 auto; padding: 0 24px; }
  .topbar {
    position: sticky; top: 0; z-index: 30;
    background: rgba(7, 8, 13, 0.88);
    backdrop-filter: blur(12px);
    border-bottom: 1px solid var(--border);
  }
  .topbar-inner { display: flex; align-items: center; justify-content: space-between; height: 60px; gap: 16px; }
  .brand { display: flex; align-items: center; gap: 10px; font-weight: 650; letter-spacing: -0.02em; font-size: 15px; }
  .brand-mark {
    width: 26px; height: 26px; border-radius: 7px;
    background: linear-gradient(135deg, #34d399, #38bdf8);
    display: grid; place-items: center; color: #07080d; font-weight: 800; font-size: 12px; font-family: var(--mono);
  }
  .mode-pill {
    font-family: var(--mono); font-size: 11px; padding: 3px 10px; border-radius: 999px;
    border: 1px solid var(--border-strong); color: var(--muted); background: rgba(255,255,255,0.04);
  }
  .btn {
    appearance: none; border: 1px solid var(--border-strong); background: var(--surface-2);
    color: var(--text); padding: 7px 12px; border-radius: 8px; font-size: 12px; font-weight: 550;
    cursor: pointer; display: inline-flex; align-items: center; gap: 6px; transition: background 140ms ease;
  }
  .btn:hover { background: #22263a; border-color: rgba(255,255,255,0.24); }
  .btn-primary { background: linear-gradient(135deg, #34d399, #38bdf8); color: #07080d; border: none; font-weight: 700; }
  .btn.active { background: var(--sky-bg); border-color: rgba(56,189,248,0.5); color: #7dd3fc; }

  .hero { padding: 24px 0 18px; display: flex; justify-content: space-between; align-items: center; gap: 20px; flex-wrap: wrap; }
  .hero h1 { font-size: 27px; font-weight: 700; letter-spacing: -0.03em; margin-bottom: 5px; }
  .hero-meta { display: flex; flex-wrap: wrap; gap: 14px; font-family: var(--mono); font-size: 12px; color: var(--muted); }

  .score-box {
    display: flex; align-items: center; gap: 16px;
    background: linear-gradient(135deg, rgba(244,63,94,0.09), rgba(17,19,29,0.95) 45%, rgba(16,185,129,0.12));
    border: 1px solid var(--border-strong); border-radius: 15px; padding: 13px 20px;
  }
  .score-num { font-family: var(--mono); font-size: 32px; font-weight: 750; letter-spacing: -0.04em; font-variant-numeric: tabular-nums; line-height: 1; }
  .score-arrow { color: var(--dim); font-size: 20px; }

  .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(195px, 1fr)); gap: 12px; margin-bottom: 22px; }
  .kpi { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px; }
  .kpi-label { font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--dim); margin-bottom: 6px; font-family: var(--mono); }
  .kpi-value { font-family: var(--mono); font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
  .kpi-sub { font-size: 11.5px; color: var(--muted); font-family: var(--mono); margin-top: 4px; }

  .chip { display: inline-flex; align-items: center; gap: 4px; font-family: var(--mono); font-size: 11px; font-weight: 650; padding: 2px 8px; border-radius: 6px; }
  .chip-emerald { background: var(--emerald-bg); color: var(--emerald); }
  .chip-amber { background: var(--amber-bg); color: var(--amber); }
  .chip-rose { background: var(--rose-bg); color: var(--rose); }
  .chip-sky { background: var(--sky-bg); color: var(--sky); }
  .chip-dim { background: rgba(255,255,255,0.07); color: var(--muted); }

  .panel { background: var(--surface); border: 1px solid var(--border); border-radius: 15px; margin-bottom: 22px; overflow: hidden; }
  .panel-header {
    display: flex; justify-content: space-between; align-items: center;
    padding: 14px 18px; border-bottom: 1px solid var(--border); gap: 12px; flex-wrap: wrap;
  }
  .panel-title { font-size: 14.5px; font-weight: 650; letter-spacing: -0.01em; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .panel-body { padding: 18px; }

  /* Visual Stage */
  .stage-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  .stage-grid.single { grid-template-columns: 1fr; max-width: 960px; margin: 0 auto; }
  @media (max-width: 880px) { .stage-grid { grid-template-columns: 1fr; } }
  .frame-stage {
    position: relative; background: #000; border-radius: 12px; overflow: hidden;
    border: 2px solid var(--border-strong); aspect-ratio: 16 / 9;
  }
  .frame-stage.stage-before { border-color: rgba(244, 63, 94, 0.55); box-shadow: 0 0 28px rgba(244, 63, 94, 0.14); }
  .frame-stage.stage-after { border-color: rgba(52, 211, 153, 0.55); box-shadow: 0 0 28px rgba(16, 185, 129, 0.16); }
  .frame-stage img { width: 100%; height: 100%; object-fit: cover; display: block; user-select: none; }
  .stage-hud {
    position: absolute; top: 10px; left: 10px; right: 10px;
    display: flex; justify-content: space-between; align-items: center; gap: 8px; pointer-events: none;
  }
  .stage-bottom-hud {
    position: absolute; bottom: 10px; left: 10px; right: 10px;
    display: flex; justify-content: space-between; align-items: center; pointer-events: none;
  }
  .hud-pill {
    background: rgba(7, 8, 13, 0.88); backdrop-filter: blur(8px);
    border: 1px solid rgba(255,255,255,0.16); padding: 4px 10px; border-radius: 7px;
    font-family: var(--mono); font-size: 11px; font-weight: 700;
  }
  .jank-flash {
    background: rgba(244, 63, 94, 0.9); color: #fff;
    padding: 3px 9px; border-radius: 6px; font-family: var(--mono); font-size: 10.5px; font-weight: 800;
    display: none;
  }
  .jank-flash.active { display: inline-flex; }

  /* Split overlay mode */
  .split-wrap {
    position: relative; max-width: 1000px; margin: 0 auto; aspect-ratio: 16 / 9;
    border-radius: 12px; overflow: hidden; border: 2px solid var(--border-strong);
    background: #000; cursor: ew-resize; user-select: none;
  }
  .split-wrap img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
  .split-after-clip { position: absolute; inset: 0; clip-path: inset(0 0 0 50%); }
  .split-divider { position: absolute; top: 0; bottom: 0; left: 50%; width: 2px; background: #f8fafc; box-shadow: 0 0 14px rgba(56,189,248,0.85); pointer-events: none; }
  .split-handle {
    position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
    width: 34px; height: 34px; border-radius: 999px; background: #f8fafc; color: #07080d;
    display: grid; place-items: center; font-size: 13px; font-weight: 800; box-shadow: 0 4px 16px rgba(0,0,0,0.65);
  }

  .scrubber-controls { display: flex; align-items: center; gap: 10px; margin-top: 16px; flex-wrap: wrap; }
  .scrubber-range { flex: 1; min-width: 220px; accent-color: var(--sky); cursor: pointer; }
  .time-readout { font-family: var(--mono); font-size: 12px; color: var(--muted); min-width: 130px; text-align: right; font-variant-numeric: tabular-nums; }

  /* Visual Before/After Keyframe Strip & Filmstrip */
  .milestone-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }
  @media (max-width: 900px) { .milestone-grid { grid-template-columns: 1fr; } }
  .milestone-card {
    background: #0a0c12; border: 1px solid var(--border-strong); border-radius: 12px; overflow: hidden;
  }
  .milestone-head {
    padding: 8px 12px; border-bottom: 1px solid var(--border);
    display: flex; justify-content: space-between; align-items: center;
    font-family: var(--mono); font-size: 11px; font-weight: 700;
  }
  .milestone-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; background: var(--border); }
  .milestone-half { position: relative; aspect-ratio: 16 / 9; background: #000; overflow: hidden; }
  .milestone-half img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .mini-tag {
    position: absolute; bottom: 6px; left: 6px; font-family: var(--mono); font-size: 9.5px; font-weight: 700;
    padding: 2px 6px; border-radius: 4px; background: rgba(7,8,13,0.88);
  }

  .filmstrip-row { display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; }
  @media (max-width: 1000px) { .filmstrip-row { grid-template-columns: repeat(3, 1fr); } }
  .film-card {
    background: #0b0d14; border: 1px solid var(--border); border-radius: 9px; overflow: hidden;
    cursor: pointer; transition: transform 140ms ease, border-color 140ms ease;
  }
  .film-card:hover { transform: translateY(-2px); border-color: var(--sky); }
  .film-card.film-jank { border-color: rgba(244,63,94,0.6); }
  .film-card img { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; display: block; }
  .film-meta { padding: 5px 8px; display: flex; justify-content: space-between; font-family: var(--mono); font-size: 10px; color: var(--muted); }

  /* Single-run Before / Mid / After Triptych */
  .triptych { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-bottom: 16px; }
  @media (max-width: 900px) { .triptych { grid-template-columns: 1fr; } }
  .trip-card { background: #0a0c12; border: 1px solid var(--border-strong); border-radius: 12px; overflow: hidden; }
  .trip-img { position: relative; aspect-ratio: 16 / 9; background: #000; }
  .trip-img img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .trip-foot { padding: 8px 12px; display: flex; justify-content: space-between; font-family: var(--mono); font-size: 11px; color: var(--muted); }

  /* Chart */
  .chart-wrap { width: 100%; overflow-x: auto; }
  .chart-caption { display: flex; justify-content: space-between; align-items: center; font-family: var(--mono); font-size: 11.5px; color: var(--muted); margin-bottom: 8px; }
  .chart-svg { width: 100%; height: 165px; display: block; background: #0a0c12; border: 1px solid var(--border); border-radius: 10px; }
  .chart-bar { cursor: pointer; transition: opacity 100ms ease; }
  .chart-bar:hover { opacity: 0.78; }

  /* Animations table */
  .anim-list { display: flex; flex-direction: column; gap: 10px; }
  .anim-row {
    display: grid; grid-template-columns: 240px 1fr 160px 64px;
    align-items: center; gap: 14px; padding: 10px 12px;
    background: var(--surface-2); border: 1px solid var(--border); border-radius: 10px;
  }
  @media (max-width: 900px) { .anim-row { grid-template-columns: 1fr; } }
  .anim-sel { font-family: var(--mono); font-size: 12px; color: var(--text); word-break: break-all; }
  .anim-props { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 5px; }
  .track { position: relative; height: 22px; background: rgba(255,255,255,0.03); border-radius: 6px; border: 1px solid rgba(255,255,255,0.06); overflow: hidden; }
  .track-bar { position: absolute; top: 3px; bottom: 3px; border-radius: 4px; display: flex; align-items: center; padding: 0 6px; font-family: var(--mono); font-size: 10px; font-weight: 700; white-space: nowrap; }

  /* Defects */
  .defect-list { display: flex; flex-direction: column; gap: 12px; }
  .defect-card { background: var(--surface-2); border: 1px solid var(--border); border-left-width: 3px; border-radius: 10px; padding: 14px 16px; }
  .defect-card.critical { border-left-color: var(--rose); }
  .defect-card.warning { border-left-color: var(--amber); }
  .defect-card.resolved { border-left-color: var(--emerald); opacity: 0.92; }
  .defect-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; flex-wrap: wrap; margin-bottom: 6px; }
  .defect-title { font-size: 14px; font-weight: 650; }
  .defect-msg { font-size: 13px; color: var(--muted); margin-bottom: 10px; }
  .fix-box { background: #090b11; border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; font-family: var(--mono); font-size: 12px; color: #e2e8f0; }
  .fix-label { color: var(--emerald); font-weight: 700; margin-right: 6px; }
  .empty-pass { padding: 24px; text-align: center; border-radius: 11px; background: rgba(16, 185, 129, 0.08); border: 1px dashed rgba(52, 211, 153, 0.4); color: var(--emerald); font-weight: 650; font-size: 14px; }
  details pre { margin-top: 12px; padding: 14px; background: #090b11; border: 1px solid var(--border); border-radius: 10px; overflow: auto; max-height: 460px; font-family: var(--mono); font-size: 11.5px; color: #e2e8f0; }
  details summary { cursor: pointer; font-family: var(--mono); font-size: 12px; color: var(--muted); }
</style>
</head>
<body>
  <header class="topbar">
    <div class="shell topbar-inner">
      <div class="brand">
        <div class="brand-mark">M</div>
        <span>Physics Anything</span>
        <span class="mode-pill" id="mode-pill">REPORT</span>
      </div>
      <div style="display:flex;gap:8px;align-items:center;">
        <button class="btn" id="copy-prompt-btn">Copy Agent Fix Prompt</button>
        <button class="btn" id="copy-json-btn">Copy JSON</button>
      </div>
    </div>
  </header>

  <main class="shell" id="app"></main>

<script id="report-data" type="application/json">${safeJsonEmbed(payload)}</script>
<script>
(() => {
  const DATA = JSON.parse(document.getElementById('report-data').textContent);
  const app = document.getElementById('app');
  const modePill = document.getElementById('mode-pill');

  const esc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const scoreColor = (n) => n >= 90 ? 'var(--emerald)' : n >= 70 ? 'var(--amber)' : 'var(--rose)';

  function parseBezier(easing) {
    const e = String(easing || 'linear').trim().toLowerCase();
    if (e === 'linear') return [0, 0, 1, 1];
    if (e === 'ease') return [0.25, 0.1, 0.25, 1];
    if (e === 'ease-in') return [0.42, 0, 1, 1];
    if (e === 'ease-out') return [0, 0, 0.58, 1];
    if (e === 'ease-in-out') return [0.42, 0, 0.58, 1];
    const m = e.match(/cubic-bezier\\(\\s*([\\d.-]+)\\s*,\\s*([\\d.-]+)\\s*,\\s*([\\d.-]+)\\s*,\\s*([\\d.-]+)\\s*\\)/);
    if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
    return [0.25, 0.1, 0.25, 1];
  }

  function renderEasingSvg(easing, color) {
    const [x1, y1, x2, y2] = parseBezier(easing);
    const sx = (v) => (6 + Math.max(-0.2, Math.min(1.2, v)) * 44).toFixed(1);
    const sy = (v) => (36 - Math.max(-0.2, Math.min(1.25, v)) * 28).toFixed(1);
    return \`<svg width="56" height="42" viewBox="0 0 56 42" title="\${esc(easing)}">
      <rect x="1" y="1" width="54" height="40" rx="6" fill="#090b11" stroke="rgba(255,255,255,0.09)" />
      <line x1="6" y1="36" x2="50" y2="8" stroke="rgba(255,255,255,0.12)" stroke-dasharray="2,2" />
      <path d="M 6 36 C \${sx(x1)} \${sy(y1)}, \${sx(x2)} \${sy(y2)}, 50 8" fill="none" stroke="\${color}" stroke-width="2.2" stroke-linecap="round" />
    </svg>\`;
  }

  function nearestFrame(frames, ts) {
    if (!frames.length) return null;
    let best = frames[0];
    let bestDist = Math.abs(frames[0].timestampMs - ts);
    for (const f of frames) {
      const dist = Math.abs(f.timestampMs - ts);
      if (dist < bestDist) {
        best = f;
        bestDist = dist;
      }
    }
    return best;
  }

  function renderFrameChart(frames, maxScaleMs, chartId, label) {
    const w = 1200;
    const h = 160;
    const padL = 44;
    const padR = 14;
    const padT = 14;
    const padB = 24;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const scaleY = (ms) => padT + plotH - (Math.min(ms, maxScaleMs) / maxScaleMs) * plotH;
    const y16 = scaleY(16.67);
    const y33 = scaleY(33.34);

    const barCount = Math.max(1, frames.length);
    const slotW = plotW / barCount;
    const barW = Math.max(2, slotW - 2);

    const bars = frames.map((f, i) => {
      const x = padL + i * slotW;
      const y = scaleY(f.deltaMs);
      const bh = Math.max(2, padT + plotH - y);
      const color = f.severe ? '#fb7185' : f.dropped ? '#fbbf24' : '#34d399';
      return \`<rect class="chart-bar" data-ts="\${f.timestampMs}" x="\${x.toFixed(1)}" y="\${y.toFixed(1)}" width="\${barW.toFixed(1)}" height="\${bh.toFixed(1)}" rx="2" fill="\${color}">
        <title>Frame #\${i + 1} · t=+\${f.timestampMs}ms · Δ=\${f.deltaMs}ms · CLS=\${f.clsAtFrame}</title>
      </rect>\`;
    }).join('');

    return \`
      <div class="chart-wrap" style="margin-bottom:14px;">
        <div class="chart-caption">
          <span>\${esc(label)}</span>
          <span>Click any bar to scrub · 16.67ms = 60fps · 33.34ms = 30fps</span>
        </div>
        <svg class="chart-svg" id="\${chartId}" viewBox="0 0 \${w} \${h}" preserveAspectRatio="none">
          <line x1="\${padL}" y1="\${y16.toFixed(1)}" x2="\${w - padR}" y2="\${y16.toFixed(1)}" stroke="rgba(52,211,153,0.45)" stroke-dasharray="4,4" />
          <text x="6" y="\${(y16 + 4).toFixed(1)}" fill="#34d399" font-size="10" font-family="monospace">16.7ms</text>
          <line x1="\${padL}" y1="\${y33.toFixed(1)}" x2="\${w - padR}" y2="\${y33.toFixed(1)}" stroke="rgba(251,113,133,0.45)" stroke-dasharray="4,4" />
          <text x="6" y="\${(y33 + 4).toFixed(1)}" fill="#fb7185" font-size="10" font-family="monospace">33.3ms</text>
          \${bars}
        </svg>
      </div>
    \`;
  }

  function renderAnimations(result) {
    if (!result.animations.length) {
      return '<div class="kpi-sub">No active CSS/WAAPI/JS animations detected in capture window.</div>';
    }
    const maxEnd = Math.max(result.meta.durationMs, ...result.animations.map((a) => a.endTimeMs || 1));
    return '<div class="anim-list">' + result.animations.map((a) => {
      const leftPct = Math.min(96, (a.startTimeMs / maxEnd) * 100);
      const widthPct = Math.max(4, Math.min(100 - leftPct, (a.durationMs / maxEnd) * 100));
      const hasLayout = a.layoutProperties.length > 0;
      const hasPaint = a.paintProperties.length > 0;
      const barBg = hasLayout ? 'rgba(244,63,94,0.28)' : hasPaint ? 'rgba(245,158,11,0.28)' : 'rgba(16,185,129,0.26)';
      const barBorder = hasLayout ? '#fb7185' : hasPaint ? '#fbbf24' : '#34d399';
      const propChips = a.properties.map((p) => {
        const cls = a.layoutProperties.includes(p)
          ? 'chip-rose'
          : a.paintProperties.includes(p)
            ? 'chip-amber'
            : 'chip-emerald';
        const stage = a.layoutProperties.includes(p)
          ? 'LAYOUT'
          : a.paintProperties.includes(p)
            ? 'PAINT'
            : 'GPU';
        return \`<span class="chip \${cls}">\${esc(p)} · \${stage}</span>\`;
      }).join('');
      return \`
        <div class="anim-row">
          <div>
            <div class="anim-sel">\${esc(a.targetSelector)}\${a.pseudoElement ? esc(a.pseudoElement) : ''}</div>
            <div class="anim-props">\${propChips}</div>
          </div>
          <div class="track">
            <div class="track-bar" style="left:\${leftPct.toFixed(1)}%;width:\${widthPct.toFixed(1)}%;background:\${barBg};border:1px solid \${barBorder};color:\${barBorder};">
              \${a.durationMs}ms
            </div>
          </div>
          <div style="font-family:var(--mono);font-size:11px;color:var(--muted);">
            <div>\${esc(a.easing)}</div>
            <div style="color:var(--dim);">\${esc(a.type)}</div>
          </div>
          <div>\${renderEasingSvg(a.easing, barBorder)}</div>
        </div>
      \`;
    }).join('') + '</div>';
  }

  function renderDefectCard(d, resolved) {
    const sevCls = resolved ? 'resolved' : d.severity;
    const badgeCls = resolved ? 'chip-emerald' : (d.severity === 'critical' ? 'chip-rose' : 'chip-amber');
    const badgeText = resolved ? 'RESOLVED' : d.severity.toUpperCase();
    const catCls = d.category === 'taste' ? 'chip-sky' : 'chip-dim';
    const catLabel = d.category === 'taste' ? 'TASTE' : 'PERF';
    const jumpBtn = typeof d.timestampMs === 'number'
      ? \`<button class="btn jump-ts-btn" data-ts="\${Math.round(d.timestampMs)}" style="padding:3px 9px;font-size:11px;">Jump +\${Math.round(d.timestampMs)}ms</button>\`
      : '';
    const stdPill = d.standardRef
      ? \`<a href="\${esc(d.standardRef.url)}" target="_blank" rel="noopener" class="chip chip-dim" style="text-decoration:none;border:1px solid rgba(255,255,255,0.12);" title="\${esc(d.standardRef.rule)}">\${esc(d.standardRef.source)}</a>\`
      : '';
    return \`
      <div class="defect-card \${sevCls}">
        <div class="defect-top">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="chip \${badgeCls}">\${badgeText}</span>
            <span class="chip \${catCls}">\${catLabel}</span>
            <span class="chip chip-dim">\${esc(d.code)}</span>
            \${stdPill}
            <span class="defect-title">\${esc(d.title)}</span>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            \${d.selector ? \`<span class="chip chip-sky">\${esc(d.selector)}</span>\` : ''}
            \${jumpBtn}
          </div>
        </div>
        <div class="defect-msg">\${esc(d.message)}</div>
        <div class="fix-box">
          <div><span class="fix-label">FIX HINT:</span>\${esc(d.fixHint)}</div>
        </div>
      </div>
    \`;
  }

  function buildAgentPrompt() {
    const target = DATA.mode === 'comparison' ? DATA.comparison.result.before : DATA.single.result;
    if (!target.defects.length) {
      return \`Motion inspection passed with \${target.summary.score}/100 (0 defects) for \${target.meta.url}.\`;
    }
    const lines = [
      \`Fix the following \${target.defects.length} UI motion defect(s) detected by Physics Anything on \${target.meta.url} (Score: \${target.summary.score}/100, Avg FPS: \${target.summary.avgFps}, Peak Frame Δ: \${target.summary.maxFrameDeltaMs}ms, CLS: \${target.summary.clsMidTransition}):\`,
      '',
      ...target.defects.map((d, i) => \`\${i + 1}. [\${d.severity.toUpperCase()} \${d.code}] \${d.title}\\n   Target: \${d.selector || 'page'}\\n   Measured: \${JSON.stringify(d.measured)}\\n   Fix: \${d.fixHint}\`),
      '',
      'After applying fixes, re-run physics-anything inspect to verify 0 defects and 60fps compositor-only motion.'
    ];
    return lines.join('\\n');
  }

  document.getElementById('copy-prompt-btn').addEventListener('click', async (e) => {
    await navigator.clipboard.writeText(buildAgentPrompt());
    e.target.textContent = 'Copied Prompt ✓';
    setTimeout(() => (e.target.textContent = 'Copy Agent Fix Prompt'), 1800);
  });

  document.getElementById('copy-json-btn').addEventListener('click', async (e) => {
    const raw = DATA.mode === 'comparison' ? DATA.comparison.result : DATA.single.result;
    await navigator.clipboard.writeText(JSON.stringify(raw, null, 2));
    e.target.textContent = 'Copied JSON ✓';
    setTimeout(() => (e.target.textContent = 'Copy JSON'), 1800);
  });

  if (DATA.mode === 'comparison') {
    modePill.textContent = 'BEFORE → AFTER VISUAL STUDIO';
    const cmp = DATA.comparison.result;
    const bFrames = DATA.comparison.beforeFrames;
    const aFrames = DATA.comparison.afterFrames;
    const b = cmp.before;
    const a = cmp.after;
    const d = cmp.delta;
    const maxScaleMs = Math.max(50, b.summary.maxFrameDeltaMs + 8, a.summary.maxFrameDeltaMs + 8);
    const maxTs = Math.max(
      b.meta.durationMs,
      a.meta.durationMs,
      ...(bFrames.map((f) => f.timestampMs)),
      ...(aFrames.map((f) => f.timestampMs)),
      100
    );

    // Build 3 visual milestone pairs: t=0, t=260ms (peak mid-transition), t=settled
    const midTs = Math.round(Math.min(280, maxTs * 0.28));
    const milestones = [
      { label: '01 · INITIAL FRAME', ts: 0, note: 'Resting baseline' },
      { label: '02 · MID-TRANSITION', ts: midTs, note: 'Broken squashes & lags · Fixed glides' },
      { label: '03 · SETTLED STATE', ts: maxTs, note: 'Final layout & CLS impact' },
    ];
    const milestonesHtml = milestones.map((m) => {
      const fb = nearestFrame(bFrames, m.ts);
      const fa = nearestFrame(aFrames, m.ts);
      return \`
        <div class="milestone-card">
          <div class="milestone-head">
            <span>\${m.label}</span>
            <span style="color:var(--muted)">t = +\${m.ts}ms</span>
          </div>
          <div class="milestone-pair">
            <div class="milestone-half">
              \${fb ? \`<img src="data:\${fb.mimeType};base64,\${fb.base64}" alt="Before" />\` : ''}
              <span class="mini-tag" style="color:var(--rose)">BEFORE · Δ\${fb ? fb.deltaMs.toFixed(1) : '0'}ms</span>
            </div>
            <div class="milestone-half">
              \${fa ? \`<img src="data:\${fa.mimeType};base64,\${fa.base64}" alt="After" />\` : ''}
              <span class="mini-tag" style="color:var(--emerald)">AFTER · Δ\${fa ? fa.deltaMs.toFixed(1) : '0'}ms</span>
            </div>
          </div>
          <div style="padding:7px 12px;font-family:var(--mono);font-size:10.5px;color:var(--muted);">\${m.note}</div>
        </div>
      \`;
    }).join('');

    // Build 6-frame synced filmstrip
    const stripTimes = Array.from({ length: 6 }, (_, i) => Math.round((i / 5) * maxTs));
    const filmBeforeHtml = stripTimes.map((ts) => {
      const f = nearestFrame(bFrames, ts);
      return f ? \`
        <div class="film-card \${f.dropped ? 'film-jank' : ''}" data-ts="\${ts}">
          <img src="data:\${f.mimeType};base64,\${f.base64}" alt="Before frame" />
          <div class="film-meta"><span>+\${ts}ms</span><span style="color:\${f.dropped ? 'var(--rose)' : 'var(--emerald)'}">Δ\${f.deltaMs.toFixed(1)}ms</span></div>
        </div>\` : '';
    }).join('');
    const filmAfterHtml = stripTimes.map((ts) => {
      const f = nearestFrame(aFrames, ts);
      return f ? \`
        <div class="film-card" data-ts="\${ts}">
          <img src="data:\${f.mimeType};base64,\${f.base64}" alt="After frame" />
          <div class="film-meta"><span>+\${ts}ms</span><span style="color:var(--emerald)">Δ\${f.deltaMs.toFixed(1)}ms</span></div>
        </div>\` : '';
    }).join('');

    const kpiCard = (label, beforeVal, afterVal, unit, improved) => \`
      <div class="kpi">
        <div class="kpi-label">\${label}</div>
        <div class="kpi-value">
          <span style="color:var(--muted);font-size:15px;">\${beforeVal}\${unit}</span>
          <span style="color:var(--dim);font-size:14px;">→</span>
          <span style="color:\${improved ? 'var(--emerald)' : 'var(--text)'};">\${afterVal}\${unit}</span>
        </div>
      </div>
    \`;

    app.innerHTML = \`
      <section class="hero">
        <div>
          <h1>Visual Before vs. After Motion Studio</h1>
          <div class="hero-meta">
            <span>Before: \${esc(b.meta.url)}</span>
            <span>After: \${esc(a.meta.url)}</span>
            <span>Viewport: \${b.meta.viewport.width}×\${b.meta.viewport.height}</span>
          </div>
        </div>
        <div class="score-box">
          <div>
            <div class="kpi-label" style="margin-bottom:2px;">BEFORE</div>
            <div class="score-num" style="color:\${scoreColor(b.summary.score)}">\${b.summary.score}</div>
          </div>
          <div class="score-arrow">→</div>
          <div>
            <div class="kpi-label" style="margin-bottom:2px;">AFTER</div>
            <div class="score-num" style="color:\${scoreColor(a.summary.score)}">\${a.summary.score}</div>
          </div>
          <div style="display:flex;flex-direction:column;gap:4px;">
            <span class="chip \${d.score.delta >= 0 ? 'chip-emerald' : 'chip-rose'}">
              Score: \${b.summary.score} → \${a.summary.score} | \${Math.round(a.summary.avgFps)}fps
            </span>
            <span class="chip chip-dim" style="justify-content:center;">
              Perf \${b.summary.performanceScore}→\${a.summary.performanceScore} · Taste \${b.summary.tasteScore}→\${a.summary.tasteScore}
            </span>
          </div>
        </div>
      </section>

      <!-- VISUAL HERO FIRST (ABOVE THE FOLD) -->
      <section class="panel" id="scrubber-panel">
        <div class="panel-header">
          <div class="panel-title">
            <span>Live Before / After Playback</span>
            <span class="chip chip-emerald">Score: \${b.summary.score} → \${a.summary.score} | \${Math.round(a.summary.avgFps)}fps</span>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn active" id="view-side-btn">Side-by-Side Loop</button>
            <button class="btn" id="view-split-btn">Split Curtain</button>
            <button class="btn" id="view-strip-btn">Visual Filmstrip</button>
          </div>
        </div>
        <div class="panel-body">
          <div id="stage-side" class="stage-grid">
            <div class="frame-stage stage-before">
              <img id="img-before" alt="Before frame" />
              <div class="stage-hud">
                <span class="hud-pill" style="color:var(--rose)">● BEFORE · \${esc(b.meta.label.toUpperCase())} (\${b.summary.avgFps}fps)</span>
                <span class="hud-pill" id="hud-before">t=+0ms</span>
              </div>
              <div class="stage-bottom-hud">
                <span class="jank-flash" id="jank-flash">FRAME DROP</span>
                <span class="hud-pill" style="color:var(--rose)">CLS \${b.summary.clsMidTransition} · \${b.summary.defectCount} defects</span>
              </div>
            </div>
            <div class="frame-stage stage-after">
              <img id="img-after" alt="After frame" />
              <div class="stage-hud">
                <span class="hud-pill" style="color:var(--emerald)">AFTER · \${esc(a.meta.label.toUpperCase())} (\${a.summary.avgFps}fps)</span>
                <span class="hud-pill" id="hud-after">t=+0ms</span>
              </div>
              <div class="stage-bottom-hud">
                <span class="hud-pill" style="color:var(--emerald)">60FPS GPU</span>
                <span class="hud-pill" style="color:var(--emerald)">CLS \${a.summary.clsMidTransition} · \${a.summary.defectCount} defects</span>
              </div>
            </div>
          </div>

          <div id="stage-split" class="split-wrap" style="display:none;">
            <img id="split-before" alt="Before frame" />
            <div class="split-after-clip" id="split-clip">
              <img id="split-after" alt="After frame" />
            </div>
            <div class="split-divider" id="split-divider"><div class="split-handle">↔</div></div>
            <div class="stage-hud">
              <span class="hud-pill" style="color:var(--rose)">● BEFORE (\${b.summary.score}/100)</span>
              <span class="hud-pill" style="color:var(--emerald)">● AFTER (\${a.summary.score}/100)</span>
            </div>
          </div>

          <div id="stage-strip" style="display:none;">
            <div class="kpi-label" style="color:var(--rose);margin-bottom:8px;">BEFORE — \${esc(b.meta.label.toUpperCase())} (Click any frame to scrub)</div>
            <div class="filmstrip-row" style="margin-bottom:14px;">\${filmBeforeHtml}</div>
            <div class="kpi-label" style="color:var(--emerald);margin-bottom:8px;">AFTER — \${esc(a.meta.label.toUpperCase())}</div>
            <div class="filmstrip-row">\${filmAfterHtml}</div>
          </div>

          <div class="scrubber-controls">
            <button class="btn btn-primary" id="play-btn">Pause</button>
            <button class="btn speed-btn" data-speed="0.25">0.25×</button>
            <button class="btn speed-btn active" data-speed="0.5">0.5×</button>
            <button class="btn speed-btn" data-speed="1">1×</button>
            <input type="range" class="scrubber-range" id="scrubber" min="0" max="\${Math.round(maxTs)}" value="0" step="10" />
            <div class="time-readout" id="time-readout">t = +0ms / \${Math.round(maxTs)}ms</div>
          </div>
        </div>
      </section>

      <!-- VISUAL KEYFRAME MILESTONES -->
      <section class="panel">
        <div class="panel-header"><div class="panel-title">Key Visual Milestones — Before vs. After Side-by-Side</div></div>
        <div class="panel-body">
          <div class="milestone-grid">\${milestonesHtml}</div>
        </div>
      </section>

      <section class="kpi-grid">
        \${kpiCard('Performance Score', d.performanceScore.before, d.performanceScore.after, '', d.performanceScore.improved)}
        \${kpiCard('Feel & Taste Score', d.tasteScore.before, d.tasteScore.after, '', d.tasteScore.improved)}
        \${kpiCard('Avg FPS', d.avgFps.before, d.avgFps.after, '', d.avgFps.improved)}
        \${kpiCard('Dropped Frames', d.droppedFrames.before, d.droppedFrames.after, '', d.droppedFrames.improved)}
        \${kpiCard('Mid-Transition CLS', d.clsMidTransition.before, d.clsMidTransition.after, '', d.clsMidTransition.improved)}
        \${kpiCard('Defects', d.defectCount.before, d.defectCount.after, '', d.defectCount.improved)}
      </section>

      <section class="panel">
        <div class="panel-header"><div class="panel-title">Frame-Timing Telemetry (Shared Y-Axis: 0 – \${Math.round(maxScaleMs)}ms)</div></div>
        <div class="panel-body">
          \${renderFrameChart(b.frames, maxScaleMs, 'chart-before', 'BEFORE (' + b.meta.label + ') — Peak ' + b.summary.maxFrameDeltaMs + 'ms · ' + b.summary.droppedFrames + ' dropped')}
          \${renderFrameChart(a.frames, maxScaleMs, 'chart-after', 'AFTER (' + a.meta.label + ') — Peak ' + a.summary.maxFrameDeltaMs + 'ms · ' + a.summary.droppedFrames + ' dropped')}
        </div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <div class="panel-title">Defect Resolution Breakdown</div>
          <div style="display:flex;gap:8px;">
            <span class="chip chip-emerald">\${cmp.resolvedDefects.length} Resolved</span>
            <span class="chip \${cmp.remainingDefects.length ? 'chip-rose' : 'chip-dim'}">\${cmp.remainingDefects.length} Remaining</span>
          </div>
        </div>
        <div class="panel-body">
          \${cmp.remainingDefects.length === 0 ? '<div class="empty-pass" style="margin-bottom:16px;">All performance and feel &amp; taste defects resolved — 100/100 score achieved.</div>' : ''}
          <div class="defect-list">
            \${cmp.remainingDefects.map((df) => renderDefectCard(df, false)).join('')}
            \${cmp.newDefects.map((df) => renderDefectCard(df, false)).join('')}
            \${cmp.resolvedDefects.map((df) => renderDefectCard(df, true)).join('')}
          </div>
        </div>
      </section>

      <section class="panel">
        <div class="panel-header"><div class="panel-title">Animations Waterfall — Before vs. After</div></div>
        <div class="panel-body">
          <div class="kpi-label" style="margin-bottom:8px;">BEFORE (\${b.animations.length} tracked · \${b.summary.compositorRatioPct}% GPU-composited)</div>
          \${renderAnimations(b)}
          <div class="kpi-label" style="margin:18px 0 8px;">AFTER (\${a.animations.length} tracked · \${a.summary.compositorRatioPct}% GPU-composited)</div>
          \${renderAnimations(a)}
        </div>
      </section>

      <section class="panel">
        <div class="panel-body">
          <details>
            <summary>Inspect Raw Machine-Readable Comparison JSON</summary>
            <pre>\${esc(JSON.stringify(cmp, null, 2))}</pre>
          </details>
        </div>
      </section>
    \`;

    const scrubber = document.getElementById('scrubber');
    const timeReadout = document.getElementById('time-readout');
    const imgBefore = document.getElementById('img-before');
    const imgAfter = document.getElementById('img-after');
    const splitBefore = document.getElementById('split-before');
    const splitAfter = document.getElementById('split-after');
    const hudBefore = document.getElementById('hud-before');
    const hudAfter = document.getElementById('hud-after');
    const jankFlash = document.getElementById('jank-flash');
    const playBtn = document.getElementById('play-btn');

    let curTs = 0;
    let playing = true;
    let speed = 0.5;
    let lastTick = performance.now();

    function syncTime(ts) {
      curTs = Math.max(0, Math.min(maxTs, ts));
      scrubber.value = String(Math.round(curTs));
      timeReadout.textContent = \`t = +\${Math.round(curTs)}ms / \${Math.round(maxTs)}ms\`;
      const fb = nearestFrame(bFrames, curTs);
      const fa = nearestFrame(aFrames, curTs);
      if (fb) {
        const src = \`data:\${fb.mimeType};base64,\${fb.base64}\`;
        imgBefore.src = src;
        splitBefore.src = src;
        hudBefore.textContent = \`t=+\${Math.round(fb.timestampMs)}ms · Δ\${fb.deltaMs.toFixed(1)}ms\`;
        jankFlash.classList.toggle('active', Boolean(fb.dropped || fb.deltaMs > 20));
      }
      if (fa) {
        const src = \`data:\${fa.mimeType};base64,\${fa.base64}\`;
        imgAfter.src = src;
        splitAfter.src = src;
        hudAfter.textContent = \`t=+\${Math.round(fa.timestampMs)}ms · Δ\${fa.deltaMs.toFixed(1)}ms\`;
      }
    }

    function tick(now) {
      if (!playing) return;
      const dt = (now - lastTick) * speed;
      lastTick = now;
      let next = curTs + dt;
      if (next > maxTs) next = 0;
      syncTime(next);
      requestAnimationFrame(tick);
    }

    syncTime(0);
    requestAnimationFrame(tick);

    scrubber.addEventListener('input', () => {
      playing = false;
      playBtn.textContent = 'Play';
      syncTime(Number(scrubber.value));
    });

    playBtn.addEventListener('click', () => {
      playing = !playing;
      playBtn.textContent = playing ? 'Pause' : 'Play';
      if (playing) {
        lastTick = performance.now();
        requestAnimationFrame(tick);
      }
    });

    document.querySelectorAll('.speed-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        speed = Number(btn.dataset.speed);
        document.querySelectorAll('.speed-btn').forEach((b2) => b2.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    const stageSide = document.getElementById('stage-side');
    const stageSplit = document.getElementById('stage-split');
    const stageStrip = document.getElementById('stage-strip');
    const viewBtns = [
      ['view-side-btn', stageSide, 'grid'],
      ['view-split-btn', stageSplit, 'block'],
      ['view-strip-btn', stageStrip, 'block'],
    ];
    for (const [id, el, disp] of viewBtns) {
      document.getElementById(id).addEventListener('click', () => {
        for (const [otherId, otherEl] of viewBtns) {
          otherEl.style.display = otherId === id ? disp : 'none';
          document.getElementById(otherId).classList.toggle('active', otherId === id);
        }
      });
    }

    // Split curtain dragging
    const splitClip = document.getElementById('split-clip');
    const splitDivider = document.getElementById('split-divider');
    let dragging = false;
    function updateSplit(clientX) {
      const rect = stageSplit.getBoundingClientRect();
      const pct = Math.max(2, Math.min(98, ((clientX - rect.left) / rect.width) * 100));
      splitClip.style.clipPath = \`inset(0 0 0 \${pct.toFixed(1)}%)\`;
      splitDivider.style.left = pct.toFixed(1) + '%';
    }
    stageSplit.addEventListener('pointerdown', (ev) => { dragging = true; updateSplit(ev.clientX); });
    window.addEventListener('pointermove', (ev) => { if (dragging) updateSplit(ev.clientX); });
    window.addEventListener('pointerup', () => { dragging = false; });

    document.querySelectorAll('.chart-bar, .film-card, .jump-ts-btn').forEach((el) => {
      el.addEventListener('click', () => {
        playing = false;
        playBtn.textContent = 'Play';
        syncTime(Number(el.dataset.ts));
        if (el.classList.contains('jump-ts-btn')) {
          document.getElementById('scrubber-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });

    window.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowRight') syncTime(curTs + 30);
      if (ev.key === 'ArrowLeft') syncTime(curTs - 30);
    });
  } else {
    modePill.textContent = 'VISUAL MOTION AUDIT';
    const r = DATA.single.result;
    const frames = DATA.single.frames;
    const s = r.summary;
    const maxScaleMs = Math.max(50, s.maxFrameDeltaMs + 8);
    const maxTs = Math.max(r.meta.durationMs, ...frames.map((f) => f.timestampMs), 100);

    const firstFrame = frames[0] || null;
    const midFrame = frames.reduce((best, cur) => (!best || cur.deltaMs > best.deltaMs ? cur : best), frames[Math.floor(frames.length / 2)] || null);
    const lastFrame = frames[frames.length - 1] || null;

    const stripTimes = Array.from({ length: 6 }, (_, i) => Math.round((i / 5) * maxTs));
    const singleFilmHtml = stripTimes.map((ts) => {
      const f = nearestFrame(frames, ts);
      return f ? \`
        <div class="film-card \${f.dropped ? 'film-jank' : ''}" data-ts="\${ts}">
          <img src="data:\${f.mimeType};base64,\${f.base64}" alt="Frame" />
          <div class="film-meta"><span>+\${ts}ms</span><span style="color:\${f.dropped ? 'var(--rose)' : 'var(--emerald)'}">Δ\${f.deltaMs.toFixed(1)}ms</span></div>
        </div>\` : '';
    }).join('');

    app.innerHTML = \`
      <section class="hero">
        <div>
          <h1>\${esc(r.meta.label)}</h1>
          <div class="hero-meta">
            <span>\${esc(r.meta.url)}</span>
            <span>Viewport: \${r.meta.viewport.width}×\${r.meta.viewport.height}</span>
            <span>Window: \${r.meta.durationMs}ms</span>
          </div>
        </div>
        <div class="score-box">
          <div>
            <div class="kpi-label" style="margin-bottom:2px;">MOTION SCORE</div>
            <div class="score-num" style="color:\${scoreColor(s.score)}">\${s.score}<span style="font-size:16px;color:var(--dim)">/100</span></div>
          </div>
          <div style="display:flex;flex-direction:column;gap:4px;">
            <span class="chip \${s.passed ? 'chip-emerald' : 'chip-rose'}">\${s.grade} · \${s.passed ? 'PASS' : s.defectCount + ' DEFECTS'}</span>
            <span class="chip chip-dim">Perf \${s.performanceScore} · Taste \${s.tasteScore}</span>
          </div>
        </div>
      </section>

      <!-- VISUAL BEFORE -> MID -> AFTER TRIPTYCH + LIVE SCRUBBER -->
      <section class="panel" id="scrubber-panel">
        <div class="panel-header">
          <div class="panel-title">Visual Before → Mid-Motion → After Capture</div>
          <div style="display:flex;gap:6px;">
            <button class="btn active" id="single-triptych-btn">Before / Mid / After</button>
            <button class="btn" id="single-curtain-btn">Before / After Curtain</button>
            <button class="btn" id="single-player-btn">Live Playback</button>
          </div>
        </div>
        <div class="panel-body">
          <div id="single-triptych">
            <div class="triptych">
              <div class="trip-card">
                <div class="trip-img">
                  \${firstFrame ? \`<img src="data:\${firstFrame.mimeType};base64,\${firstFrame.base64}" alt="Before" />\` : ''}
                  <div class="stage-hud"><span class="hud-pill" style="color:var(--muted)">01 · BEFORE (t=0ms)</span></div>
                </div>
                <div class="trip-foot"><span>Initial State</span><span>Δ \${firstFrame ? firstFrame.deltaMs.toFixed(1) : '0'}ms</span></div>
              </div>
              <div class="trip-card" style="border-color:\${midFrame && midFrame.dropped ? 'rgba(244,63,94,0.55)' : 'rgba(56,189,248,0.5)'}">
                <div class="trip-img">
                  \${midFrame ? \`<img src="data:\${midFrame.mimeType};base64,\${midFrame.base64}" alt="Mid" />\` : ''}
                  <div class="stage-hud"><span class="hud-pill" style="color:\${midFrame && midFrame.dropped ? 'var(--rose)' : 'var(--sky)'}">02 · PEAK MOTION (+\${midFrame ? Math.round(midFrame.timestampMs) : 0}ms)</span></div>
                </div>
                <div class="trip-foot"><span>Peak Frame Delta</span><span style="color:\${midFrame && midFrame.dropped ? 'var(--rose)' : 'var(--emerald)'}">Δ \${midFrame ? midFrame.deltaMs.toFixed(1) : '0'}ms</span></div>
              </div>
              <div class="trip-card" style="border-color:rgba(52,211,153,0.45)">
                <div class="trip-img">
                  \${lastFrame ? \`<img src="data:\${lastFrame.mimeType};base64,\${lastFrame.base64}" alt="After" />\` : ''}
                  <div class="stage-hud"><span class="hud-pill" style="color:var(--emerald)">03 · AFTER (Settled)</span></div>
                </div>
                <div class="trip-foot"><span>Final State · CLS \${s.clsMidTransition}</span><span>+\${r.meta.durationMs}ms</span></div>
              </div>
            </div>
            <div class="filmstrip-row">\${singleFilmHtml}</div>
          </div>

          <div id="single-curtain" style="display:none;">
            <div class="split-wrap" id="single-split-wrap">
              \${firstFrame ? \`<img src="data:\${firstFrame.mimeType};base64,\${firstFrame.base64}" alt="Before" />\` : ''}
              <div class="split-after-clip" id="single-split-clip">
                \${lastFrame ? \`<img src="data:\${lastFrame.mimeType};base64,\${lastFrame.base64}" alt="After" />\` : ''}
              </div>
              <div class="split-divider" id="single-split-divider"><div class="split-handle">↔</div></div>
              <div class="stage-hud">
                <span class="hud-pill">BEFORE (t=0ms)</span>
                <span class="hud-pill" style="color:var(--emerald)">AFTER (Settled)</span>
              </div>
            </div>
          </div>

          <div id="single-player" style="display:none;">
            <div class="stage-grid single">
              <div class="frame-stage">
                <img id="img-single" alt="Captured frame" />
                <div class="stage-hud">
                  <span class="hud-pill">\${esc(r.meta.label)}</span>
                  <span class="hud-pill" id="hud-single">t=+0ms</span>
                </div>
              </div>
            </div>
            <div class="scrubber-controls">
              <button class="btn btn-primary" id="play-btn">Pause</button>
              <button class="btn speed-btn" data-speed="0.25">0.25×</button>
              <button class="btn speed-btn active" data-speed="0.5">0.5×</button>
              <button class="btn speed-btn" data-speed="1">1×</button>
              <input type="range" class="scrubber-range" id="scrubber" min="0" max="\${Math.round(maxTs)}" value="0" step="10" />
              <div class="time-readout" id="time-readout">t = +0ms / \${Math.round(maxTs)}ms</div>
            </div>
          </div>
        </div>
      </section>

      <section class="kpi-grid">
        <div class="kpi"><div class="kpi-label">Performance</div><div class="kpi-value" style="color:\${scoreColor(s.performanceScore)}">\${s.performanceScore}/100</div><div class="kpi-sub">\${s.performanceDefectCount} perf defect(s)</div></div>
        <div class="kpi"><div class="kpi-label">Feel &amp; Taste</div><div class="kpi-value" style="color:\${scoreColor(s.tasteScore)}">\${s.tasteScore}/100</div><div class="kpi-sub">\${s.tasteDefectCount} taste defect(s)</div></div>
        <div class="kpi"><div class="kpi-label">Avg FPS</div><div class="kpi-value">\${s.avgFps}</div><div class="kpi-sub">P95 Δ \${s.p95FrameDeltaMs}ms · \${s.droppedFrames} drops</div></div>
        <div class="kpi"><div class="kpi-label">Mid-Transition CLS</div><div class="kpi-value" style="color:\${s.clsMidTransition > 0.02 ? 'var(--rose)' : 'var(--emerald)'}">\${s.clsMidTransition}</div><div class="kpi-sub">Reflows: \${s.layoutCountDelta}</div></div>
        <div class="kpi"><div class="kpi-label">GPU Composited</div><div class="kpi-value">\${s.compositorRatioPct}%</div><div class="kpi-sub">\${s.animationsTracked} animation(s) tracked</div></div>
      </section>

      <section class="panel">
        <div class="panel-header"><div class="panel-title">Frame-Timing Chart</div></div>
        <div class="panel-body">
          \${renderFrameChart(r.frames, maxScaleMs, 'chart-single', 'rAF Frame Deltas — Peak ' + s.maxFrameDeltaMs + 'ms')}
        </div>
      </section>

      <section class="panel">
        <div class="panel-header"><div class="panel-title">Detected Motion Defects (\${r.defects.length})</div></div>
        <div class="panel-body">
          \${r.defects.length === 0
            ? '<div class="empty-pass">0 defects detected — smooth 60fps compositor motion with crafted feel.</div>'
            : '<div class="defect-list">' + r.defects.map((df) => renderDefectCard(df, false)).join('') + '</div>'}
        </div>
      </section>

      <section class="panel">
        <div class="panel-header"><div class="panel-title">Animations Timeline Waterfall</div></div>
        <div class="panel-body">\${renderAnimations(r)}</div>
      </section>

      <section class="panel">
        <div class="panel-body">
          <details>
            <summary>Inspect Raw Machine-Readable Inspection JSON</summary>
            <pre>\${esc(JSON.stringify(r, null, 2))}</pre>
          </details>
        </div>
      </section>
    \`;

    const scrubber = document.getElementById('scrubber');
    const timeReadout = document.getElementById('time-readout');
    const imgSingle = document.getElementById('img-single');
    const hudSingle = document.getElementById('hud-single');
    const playBtn = document.getElementById('play-btn');

    let curTs = 0;
    let playing = true;
    let speed = 0.5;
    let lastTick = performance.now();

    function syncTime(ts) {
      curTs = Math.max(0, Math.min(maxTs, ts));
      scrubber.value = String(Math.round(curTs));
      timeReadout.textContent = \`t = +\${Math.round(curTs)}ms / \${Math.round(maxTs)}ms\`;
      const f = nearestFrame(frames, curTs);
      if (f) {
        imgSingle.src = \`data:\${f.mimeType};base64,\${f.base64}\`;
        hudSingle.textContent = \`t=+\${Math.round(f.timestampMs)}ms · Δ\${f.deltaMs.toFixed(1)}ms\`;
      }
    }

    function tick(now) {
      if (!playing) return;
      const dt = (now - lastTick) * speed;
      lastTick = now;
      let next = curTs + dt;
      if (next > maxTs) next = 0;
      syncTime(next);
      requestAnimationFrame(tick);
    }

    syncTime(0);
    requestAnimationFrame(tick);

    const sViews = [
      ['single-triptych-btn', document.getElementById('single-triptych')],
      ['single-curtain-btn', document.getElementById('single-curtain')],
      ['single-player-btn', document.getElementById('single-player')],
    ];
    function showSingleView(targetId) {
      for (const [id, el] of sViews) {
        el.style.display = id === targetId ? 'block' : 'none';
        document.getElementById(id).classList.toggle('active', id === targetId);
      }
    }
    for (const [id] of sViews) {
      document.getElementById(id).addEventListener('click', () => showSingleView(id));
    }

    const sSplitWrap = document.getElementById('single-split-wrap');
    const sSplitClip = document.getElementById('single-split-clip');
    const sSplitDiv = document.getElementById('single-split-divider');
    let dragging = false;
    function updateSSplit(clientX) {
      const rect = sSplitWrap.getBoundingClientRect();
      const pct = Math.max(2, Math.min(98, ((clientX - rect.left) / rect.width) * 100));
      sSplitClip.style.clipPath = \`inset(0 0 0 \${pct.toFixed(1)}%)\`;
      sSplitDiv.style.left = pct.toFixed(1) + '%';
    }
    sSplitWrap.addEventListener('pointerdown', (ev) => { dragging = true; updateSSplit(ev.clientX); });
    window.addEventListener('pointermove', (ev) => { if (dragging) updateSSplit(ev.clientX); });
    window.addEventListener('pointerup', () => { dragging = false; });

    scrubber.addEventListener('input', () => {
      playing = false;
      playBtn.textContent = 'Play';
      syncTime(Number(scrubber.value));
    });

    playBtn.addEventListener('click', () => {
      playing = !playing;
      playBtn.textContent = playing ? 'Pause' : 'Play';
      if (playing) {
        lastTick = performance.now();
        requestAnimationFrame(tick);
      }
    });

    document.querySelectorAll('.speed-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        speed = Number(btn.dataset.speed);
        document.querySelectorAll('.speed-btn').forEach((b2) => b2.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    document.querySelectorAll('.chart-bar, .film-card, .jump-ts-btn').forEach((el) => {
      el.addEventListener('click', () => {
        showSingleView('single-player-btn');
        playing = false;
        playBtn.textContent = 'Play';
        syncTime(Number(el.dataset.ts));
        if (el.classList.contains('jump-ts-btn')) {
          document.getElementById('scrubber-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });
  }
})();
</script>
</body>
</html>`;
}

export async function generateSingleHtmlReport(params: {
  result: InspectionResult;
  frames: CapturedFrameImage[];
  outputPath: string;
}): Promise<string> {
  const embeddedFrames = selectRepresentativeFrames(params.frames, 36);
  const html = buildReportHtml({
    mode: 'single',
    single: {
      result: params.result,
      frames: embeddedFrames,
    },
  });
  await fs.writeFile(params.outputPath, html, 'utf8');
  return params.outputPath;
}

export async function generateComparisonHtmlReport(params: {
  comparison: ComparisonResult;
  beforeFrames: CapturedFrameImage[];
  afterFrames: CapturedFrameImage[];
  outputPath: string;
}): Promise<string> {
  const html = buildReportHtml({
    mode: 'comparison',
    comparison: {
      result: params.comparison,
      beforeFrames: selectRepresentativeFrames(params.beforeFrames, 32),
      afterFrames: selectRepresentativeFrames(params.afterFrames, 32),
    },
  });
  await fs.writeFile(params.outputPath, html, 'utf8');
  return params.outputPath;
}
