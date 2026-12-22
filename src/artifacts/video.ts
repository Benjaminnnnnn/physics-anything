import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { Browser } from 'playwright';
import type { CapturedFrameImage, ComparisonResult } from '../core/types.js';

const execFileAsync = promisify(execFile);

export interface VideoExportResult {
  videoPath?: string;
  gifPath?: string;
  skippedReason?: string;
}

export async function isFfmpegAvailable(): Promise<boolean> {
  try {
    await execFileAsync('ffmpeg', ['-version'], { timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

function sampleUniformFrames(frames: CapturedFrameImage[], durationMs: number, fps: number): CapturedFrameImage[] {
  if (frames.length === 0) return [];
  const totalOut = Math.max(10, Math.min(60, Math.round((durationMs / 1000) * fps)));
  const out: CapturedFrameImage[] = [];
  for (let i = 0; i < totalOut; i++) {
    const targetTs = (i / Math.max(1, totalOut - 1)) * durationMs;
    let best = frames[0];
    let bestDist = Math.abs(frames[0].timestampMs - targetTs);
    for (const f of frames) {
      const dist = Math.abs(f.timestampMs - targetTs);
      if (dist < bestDist) {
        best = f;
        bestDist = dist;
      }
    }
    out.push(best);
  }
  // Hold the final settled state briefly (~450ms) so social loops breathe cleanly before restarting
  const holdFrames = Math.max(4, Math.round(fps * 0.45));
  const last = out[out.length - 1];
  for (let i = 0; i < holdFrames; i++) {
    out.push(last);
  }
  return out;
}

async function writeFrameSequence(dir: string, prefix: string, frames: CapturedFrameImage[]): Promise<void> {
  await Promise.all(
    frames.map((f, idx) => {
      const name = `${prefix}_${String(idx + 1).padStart(4, '0')}.jpg`;
      return fs.writeFile(path.join(dir, name), Buffer.from(f.base64, 'base64'));
    })
  );
}

/**
 * Renders a crisp 1280x96 dark-studio HUD header PNG (with Score: X -> Y | 60fps badge
 * and Before / After column strips) via Playwright so ffmpeg can vstack it onto every
 * frame with zero libfreetype/font-path dependency.
 */
async function renderComparisonHudBanner(
  browser: Browser,
  comparison: ComparisonResult,
  outPath: string,
  width = 1280
): Promise<void> {
  const b = comparison.before.summary;
  const a = comparison.after.summary;
  const height = 96;

  const html = `<!doctype html>
  <html><head><meta charset="utf-8" /><style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: ${width}px; height: ${height}px; overflow: hidden;
      background: #09090b; color: #f4f4f5;
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif;
      display: flex; flex-direction: column;
    }
    .top {
      height: 58px; padding: 0 22px;
      display: flex; align-items: center; justify-content: space-between;
      border-bottom: 1px solid rgba(255,255,255,0.09);
      background: linear-gradient(90deg, rgba(244,63,94,0.10), rgba(9,9,11,0.95) 45%, rgba(16,185,129,0.12));
    }
    .brand { display: flex; align-items: center; gap: 10px; font-weight: 650; font-size: 16px; letter-spacing: -0.02em; }
    .dot {
      width: 10px; height: 10px; border-radius: 999px;
      background: linear-gradient(135deg, #34d399, #38bdf8);
      box-shadow: 0 0 12px rgba(52, 211, 153, 0.8);
    }
    .hero-pill {
      display: flex; align-items: center; gap: 12px;
      padding: 6px 16px; border-radius: 999px;
      background: rgba(16, 185, 129, 0.14);
      border: 1px solid rgba(52, 211, 153, 0.45);
      font-family: ui-monospace, "SF Mono", monospace; font-size: 14px; font-weight: 700;
      color: #f4f4f5;
    }
    .hero-pill .good { color: #34d399; }
    .hero-pill .bad { color: #fb7185; }
    .hero-pill .sep { color: rgba(255,255,255,0.28); }
    .cmd {
      font-family: ui-monospace, "SF Mono", monospace; font-size: 12px; color: #a1a1aa;
    }
    .cols {
      height: 38px; display: grid; grid-template-columns: 1fr 1fr;
      background: #101014; border-bottom: 1px solid rgba(255,255,255,0.08);
    }
    .col {
      display: flex; align-items: center; justify-content: space-between;
      padding: 0 20px; font-family: ui-monospace, "SF Mono", monospace; font-size: 12px;
    }
    .col-left { border-right: 1px solid rgba(255,255,255,0.12); }
    .tag-bad { color: #fb7185; font-weight: 700; }
    .tag-good { color: #34d399; font-weight: 700; }
    .meta { color: #a1a1aa; }
  </style></head><body>
    <div class="top">
      <div class="brand"><div class="dot"></div>Physics Anything</div>
      <div class="hero-pill">
        <span>Score: <span class="bad">${b.score}</span> → <span class="good">${a.score}</span></span>
        <span class="sep">|</span>
        <span class="good">${Math.round(a.avgFps)}fps</span>
        <span class="sep">|</span>
        <span>CLS <span class="good">${a.clsMidTransition}</span></span>
      </div>
      <div class="cmd">npx physics-anything</div>
    </div>
    <div class="cols">
      <div class="col col-left">
        <span class="tag-bad">● BEFORE (${comparison.before.meta.label.toUpperCase()})</span>
        <span class="meta">${b.avgFps} fps · ${b.droppedFrames} drops · Perf ${b.performanceScore} · Taste ${b.tasteScore}</span>
      </div>
      <div class="col">
        <span class="tag-good">● AFTER (${comparison.after.meta.label.toUpperCase()})</span>
        <span class="meta">${a.avgFps} fps · ${a.droppedFrames} drops · Perf ${a.performanceScore} · Taste ${a.tasteScore}</span>
      </div>
    </div>
  </body></html>`;

  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  try {
    const page = await ctx.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    await page.screenshot({ path: outPath });
  } finally {
    await ctx.close();
  }
}

export async function exportSingleVideo(params: {
  frames: CapturedFrameImage[];
  durationMs: number;
  outputDir: string;
  baseName?: string;
}): Promise<VideoExportResult> {
  const { frames, durationMs, outputDir, baseName = 'motion' } = params;
  if (frames.length < 2) {
    return { skippedReason: 'Not enough frames captured for video export' };
  }
  if (!(await isFfmpegAvailable())) {
    return { skippedReason: 'ffmpeg not found in PATH (install ffmpeg to enable MP4/GIF export)' };
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aml-video-'));
  try {
    const fps = 15;
    const sampled = sampleUniformFrames(frames, durationMs, fps);
    await writeFrameSequence(tmpDir, 'frame', sampled);

    const inputPattern = path.join(tmpDir, 'frame_%04d.jpg');
    const videoPath = path.join(outputDir, `${baseName}.mp4`);
    const gifPath = path.join(outputDir, `${baseName}.gif`);

    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-framerate', String(fps),
        '-i', inputPattern,
        '-vf', 'scale=960:-2:flags=lanczos,pad=ceil(iw/2)*2:ceil(ih/2)*2',
        '-c:v', 'libx264',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        videoPath,
      ],
      { timeout: 25000 }
    );

    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-framerate', String(fps),
        '-i', inputPattern,
        '-vf', 'scale=720:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer',
        gifPath,
      ],
      { timeout: 25000 }
    );

    return { videoPath, gifPath };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { skippedReason: `ffmpeg export failed cleanly: ${msg.slice(0, 120)}` };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function exportComparisonVideo(params: {
  browser?: Browser;
  comparison?: ComparisonResult;
  beforeFrames: CapturedFrameImage[];
  afterFrames: CapturedFrameImage[];
  durationMs: number;
  outputDir: string;
  baseName?: string;
}): Promise<VideoExportResult> {
  const { browser, comparison, beforeFrames, afterFrames, durationMs, outputDir, baseName = 'comparison' } = params;
  if (beforeFrames.length < 2 || afterFrames.length < 2) {
    return { skippedReason: 'Not enough frames captured for side-by-side video export' };
  }
  if (!(await isFfmpegAvailable())) {
    return { skippedReason: 'ffmpeg not found in PATH (install ffmpeg to enable MP4/GIF export)' };
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aml-cmp-video-'));
  try {
    const fps = 15;
    const sampledBefore = sampleUniformFrames(beforeFrames, durationMs, fps);
    const sampledAfter = sampleUniformFrames(afterFrames, durationMs, fps);
    const count = Math.min(sampledBefore.length, sampledAfter.length);

    await writeFrameSequence(tmpDir, 'before', sampledBefore.slice(0, count));
    await writeFrameSequence(tmpDir, 'after', sampledAfter.slice(0, count));

    const beforePattern = path.join(tmpDir, 'before_%04d.jpg');
    const afterPattern = path.join(tmpDir, 'after_%04d.jpg');
    const videoPath = path.join(outputDir, `${baseName}.mp4`);
    const gifPath = path.join(outputDir, `${baseName}.gif`);

    // Render sleek X-ready HUD header bar (1280x96) when browser & comparison are available
    let hudPath: string | null = null;
    if (browser && comparison) {
      hudPath = path.join(tmpDir, 'hud.png');
      await renderComparisonHudBanner(browser, comparison, hudPath, 1280);
    }

    if (hudPath) {
      // MP4 with live HUD banner stacked cleanly above split-screen Before/After
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-framerate', String(fps),
          '-i', beforePattern,
          '-framerate', String(fps),
          '-i', afterPattern,
          '-loop', '1',
          '-framerate', String(fps),
          '-i', hudPath,
          '-filter_complex',
          '[0:v]scale=640:360:flags=lanczos[left];[1:v]scale=640:360:flags=lanczos[right];[left][right]hstack=inputs=2[split];[2:v][split]vstack=inputs=2:shortest=1,pad=ceil(iw/2)*2:ceil(ih/2)*2[out]',
          '-map', '[out]',
          '-c:v', 'libx264',
          '-pix_fmt', 'yuv420p',
          '-movflags', '+faststart',
          videoPath,
        ],
        { timeout: 30000 }
      );

      // High-palette social GIF (960px wide) with crisp HUD badge
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-framerate', String(fps),
          '-i', beforePattern,
          '-framerate', String(fps),
          '-i', afterPattern,
          '-loop', '1',
          '-framerate', String(fps),
          '-i', hudPath,
          '-filter_complex',
          '[0:v]scale=640:360:flags=lanczos[left];[1:v]scale=640:360:flags=lanczos[right];[left][right]hstack=inputs=2[split];[2:v][split]vstack=inputs=2:shortest=1,scale=960:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer[out]',
          '-map', '[out]',
          gifPath,
        ],
        { timeout: 30000 }
      );
    } else {
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-framerate', String(fps),
          '-i', beforePattern,
          '-framerate', String(fps),
          '-i', afterPattern,
          '-filter_complex',
          '[0:v]scale=640:-2:flags=lanczos[left];[1:v]scale=640:-2:flags=lanczos[right];[left][right]hstack=inputs=2,pad=ceil(iw/2)*2:ceil(ih/2)*2[out]',
          '-map', '[out]',
          '-c:v', 'libx264',
          '-pix_fmt', 'yuv420p',
          '-movflags', '+faststart',
          videoPath,
        ],
        { timeout: 30000 }
      );

      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-framerate', String(fps),
          '-i', beforePattern,
          '-framerate', String(fps),
          '-i', afterPattern,
          '-filter_complex',
          '[0:v]scale=480:-2:flags=lanczos[left];[1:v]scale=480:-2:flags=lanczos[right];[left][right]hstack=inputs=2,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer[out]',
          '-map', '[out]',
          gifPath,
        ],
        { timeout: 30000 }
      );
    }

    return { videoPath, gifPath };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { skippedReason: `ffmpeg side-by-side export failed cleanly: ${msg.slice(0, 120)}` };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
