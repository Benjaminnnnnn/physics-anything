import type { Browser } from 'playwright';
import type { CapturedFrameImage, ComparisonResult, InspectionResult } from '../core/types.js';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Selects up to `count` visually informative frames across the capture timeline,
 * always keeping the first frame, final frame, and peak-jank frames.
 */
export function selectRepresentativeFrames(
  frames: CapturedFrameImage[],
  count: number
): CapturedFrameImage[] {
  if (frames.length <= count) return frames;
  if (count <= 2) return [frames[0], frames[frames.length - 1]];

  const picked = new Set<number>([0, frames.length - 1]);

  // Always include top 2 worst-delta frames if any dropped frames exist
  const droppedIndices = frames
    .map((f, idx) => ({ idx, delta: f.deltaMs }))
    .filter((x) => x.delta > 20 && x.idx > 0 && x.idx < frames.length - 1)
    .sort((a, b) => b.delta - a.delta)
    .slice(0, Math.min(2, count - 2));

  for (const d of droppedIndices) {
    picked.add(d.idx);
  }

  // Fill remaining slots evenly across timeline
  const step = (frames.length - 1) / (count - 1);
  for (let i = 0; i < count && picked.size < count; i++) {
    const targetIdx = Math.round(i * step);
    picked.add(Math.min(frames.length - 1, Math.max(0, targetIdx)));
  }

  // If still short due to collisions with droppedIndices, fill gaps
  for (let idx = 1; idx < frames.length - 1 && picked.size < count; idx++) {
    picked.add(idx);
  }

  return Array.from(picked)
    .sort((a, b) => a - b)
    .slice(0, count)
    .map((idx) => frames[idx]);
}

function deltaBadgeClass(deltaMs: number): string {
  if (deltaMs > 33.34) return 'badge-red';
  if (deltaMs > 20) return 'badge-amber';
  return 'badge-green';
}

function scoreColor(score: number): string {
  if (score >= 90) return '#34d399';
  if (score >= 70) return '#fbbf24';
  return '#fb7185';
}

function renderSingleStripHtml(result: InspectionResult, frames: CapturedFrameImage[], count: number): string {
  const selected = selectRepresentativeFrames(frames, count);
  const s = result.summary;

  const cards = selected
    .map((f, idx) => {
      const badgeCls = deltaBadgeClass(f.deltaMs);
      const tag = f.label ? `<span class="tag">${escapeHtml(f.label)}</span>` : '';
      return `
        <div class="frame-card ${f.severe ? 'frame-severe' : f.dropped ? 'frame-dropped' : ''}">
          <div class="thumb-wrap">
            <img src="data:${f.mimeType};base64,${f.base64}" alt="Frame ${idx + 1}" />
            <div class="frame-index">#${String(idx + 1).padStart(2, '0')}</div>
            ${tag}
          </div>
          <div class="frame-meta">
            <span class="ts">+${Math.round(f.timestampMs)}ms</span>
            <span class="delta ${badgeCls}">Δ ${f.deltaMs.toFixed(1)}ms</span>
          </div>
        </div>
      `;
    })
    .join('');

  return `
    <div class="section">
      <div class="section-header">
        <div class="title-group">
          <span class="pill" style="border-color:${scoreColor(s.score)};color:${scoreColor(s.score)}">
            ${escapeHtml(result.meta.label.toUpperCase())} · ${s.score}/100 (${s.grade})
          </span>
          <span class="url">${escapeHtml(result.meta.url)}</span>
        </div>
        <div class="metrics-inline">
          <span><b>${s.avgFps}</b> FPS</span>
          <span><b>${s.droppedFrames}</b> dropped</span>
          <span>Peak <b>${s.maxFrameDeltaMs}ms</b></span>
          <span>CLS <b>${s.clsMidTransition}</b></span>
          <span>Reflows <b>${s.layoutCountDelta}</b></span>
          <span>Defects <b style="color:${s.defectCount > 0 ? '#fb7185' : '#34d399'}">${s.defectCount}</b></span>
        </div>
      </div>
      <div class="grid cols-${Math.min(4, Math.max(1, selected.length))}">
        ${cards}
      </div>
    </div>
  `;
}

const SHEET_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: #09090b;
    color: #f4f4f5;
    font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif;
    padding: 28px;
    width: 1440px;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding-bottom: 18px;
    margin-bottom: 22px;
    border-bottom: 1px solid rgba(255,255,255,0.09);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .brand-dot {
    width: 10px;
    height: 10px;
    border-radius: 999px;
    background: linear-gradient(135deg, #34d399, #38bdf8);
    box-shadow: 0 0 12px rgba(52, 211, 153, 0.7);
  }
  .brand h1 {
    font-size: 16px;
    font-weight: 600;
    letter-spacing: -0.02em;
  }
  .brand span {
    font-size: 12px;
    color: #a1a1aa;
    margin-left: 6px;
  }
  .subtitle {
    font-size: 12px;
    font-family: ui-monospace, "SF Mono", "JetBrains Mono", monospace;
    color: #a1a1aa;
  }
  .section {
    margin-bottom: 24px;
  }
  .section:last-child {
    margin-bottom: 0;
  }
  .section-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 12px;
    gap: 16px;
  }
  .title-group {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .pill {
    font-family: ui-monospace, "SF Mono", monospace;
    font-size: 11px;
    font-weight: 600;
    padding: 4px 10px;
    border-radius: 999px;
    border: 1px solid rgba(255,255,255,0.16);
    background: rgba(255,255,255,0.04);
    white-space: nowrap;
  }
  .url {
    font-size: 12px;
    color: #71717a;
    font-family: ui-monospace, "SF Mono", monospace;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .metrics-inline {
    display: flex;
    gap: 14px;
    font-size: 12px;
    color: #a1a1aa;
    font-family: ui-monospace, "SF Mono", monospace;
    white-space: nowrap;
  }
  .metrics-inline b {
    color: #f4f4f5;
    font-weight: 600;
  }
  .grid {
    display: grid;
    gap: 12px;
  }
  .cols-4 { grid-template-columns: repeat(4, 1fr); }
  .cols-3 { grid-template-columns: repeat(3, 1fr); }
  .cols-2 { grid-template-columns: repeat(2, 1fr); }
  .cols-1 { grid-template-columns: 1fr; }
  .frame-card {
    background: #111114;
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 10px;
    overflow: hidden;
  }
  .frame-dropped {
    border-color: rgba(251, 191, 36, 0.45);
  }
  .frame-severe {
    border-color: rgba(251, 113, 133, 0.65);
    box-shadow: 0 0 0 1px rgba(251, 113, 133, 0.2);
  }
  .thumb-wrap {
    position: relative;
    aspect-ratio: 16 / 9;
    background: #000;
    overflow: hidden;
  }
  .thumb-wrap img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .frame-index {
    position: absolute;
    top: 7px;
    left: 7px;
    font-size: 10px;
    font-family: ui-monospace, "SF Mono", monospace;
    background: rgba(9, 9, 11, 0.8);
    color: #e4e4e7;
    padding: 2px 6px;
    border-radius: 5px;
    border: 1px solid rgba(255,255,255,0.12);
  }
  .tag {
    position: absolute;
    top: 7px;
    right: 7px;
    font-size: 10px;
    font-weight: 600;
    background: rgba(56, 189, 248, 0.22);
    color: #7dd3fc;
    padding: 2px 6px;
    border-radius: 5px;
    border: 1px solid rgba(56, 189, 248, 0.4);
  }
  .frame-meta {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 7px 10px;
    font-family: ui-monospace, "SF Mono", monospace;
    font-size: 11px;
  }
  .ts { color: #a1a1aa; }
  .delta {
    padding: 2px 6px;
    border-radius: 5px;
    font-weight: 600;
    font-size: 10.5px;
  }
  .badge-green { background: rgba(16, 185, 129, 0.14); color: #34d399; }
  .badge-amber { background: rgba(245, 158, 11, 0.16); color: #fbbf24; }
  .badge-red { background: rgba(244, 63, 94, 0.18); color: #fb7185; }
  .delta-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 16px;
    border-radius: 10px;
    background: linear-gradient(90deg, rgba(244,63,94,0.12), rgba(16,185,129,0.14));
    border: 1px solid rgba(255,255,255,0.09);
    margin-bottom: 22px;
    font-family: ui-monospace, "SF Mono", monospace;
    font-size: 12px;
  }
  .delta-banner b { color: #34d399; }
`;

async function renderHtmlToPng(browser: Browser, html: string, outPath: string): Promise<void> {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  try {
    const page = await context.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    const height = await page.evaluate(() => Math.ceil(document.body.scrollHeight));
    await page.setViewportSize({ width: 1440, height: Math.max(400, height) });
    await page.screenshot({ path: outPath, fullPage: true });
  } finally {
    await context.close();
  }
}

export async function generateContactSheet(params: {
  browser: Browser;
  result: InspectionResult;
  frames: CapturedFrameImage[];
  outputPath: string;
  frameCount?: number;
}): Promise<string> {
  const { browser, result, frames, outputPath, frameCount = 12 } = params;
  const html = `<!doctype html>
  <html lang="en">
    <head><meta charset="utf-8" /><style>${SHEET_CSS}</style></head>
    <body>
      <div class="header">
        <div class="brand">
          <div class="brand-dot"></div>
          <h1>Physics Anything <span>Frame Contact Sheet</span></h1>
        </div>
        <div class="subtitle">${escapeHtml(result.meta.viewport.width + '×' + result.meta.viewport.height)} · ${result.meta.durationMs}ms window · ${escapeHtml(result.meta.timestamp)}</div>
      </div>
      ${renderSingleStripHtml(result, frames, frameCount)}
    </body>
  </html>`;

  await renderHtmlToPng(browser, html, outputPath);
  return outputPath;
}

export async function generateComparisonContactSheet(params: {
  browser: Browser;
  comparison: ComparisonResult;
  beforeFrames: CapturedFrameImage[];
  afterFrames: CapturedFrameImage[];
  outputPath: string;
}): Promise<string> {
  const { browser, comparison, beforeFrames, afterFrames, outputPath } = params;
  const d = comparison.delta;
  const html = `<!doctype html>
  <html lang="en">
    <head><meta charset="utf-8" /><style>${SHEET_CSS}</style></head>
    <body>
      <div class="header">
        <div class="brand">
          <div class="brand-dot"></div>
          <h1>Physics Anything <span>Before vs. After Contact Sheet</span></h1>
        </div>
        <div class="subtitle">Score ${d.score.before} → ${d.score.after} (${d.score.delta >= 0 ? '+' : ''}${d.score.delta}) · Resolved ${comparison.resolvedDefects.length} defect(s)</div>
      </div>
      <div class="delta-banner">
        <span>BEFORE → AFTER DELTA</span>
        <span>Score <b>${d.score.before} → ${d.score.after}</b></span>
        <span>Dropped Frames <b>${d.droppedFrames.before} → ${d.droppedFrames.after}</b></span>
        <span>Peak Δt <b>${d.maxFrameDeltaMs.before}ms → ${d.maxFrameDeltaMs.after}ms</b></span>
        <span>CLS <b>${d.clsMidTransition.before} → ${d.clsMidTransition.after}</b></span>
        <span>Reflows <b>${d.layoutCountDelta.before} → ${d.layoutCountDelta.after}</b></span>
      </div>
      ${renderSingleStripHtml(comparison.before, beforeFrames, 8)}
      ${renderSingleStripHtml(comparison.after, afterFrames, 8)}
    </body>
  </html>`;

  await renderHtmlToPng(browser, html, outputPath);
  return outputPath;
}
