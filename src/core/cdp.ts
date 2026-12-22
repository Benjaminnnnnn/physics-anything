import type { CDPSession, Page } from 'playwright';
import type { CapturedFrameImage, CdpMetrics } from './types.js';

interface MetricMap {
  [name: string]: number;
}

async function readPerformanceMetrics(cdp: CDPSession): Promise<MetricMap> {
  const res = (await cdp.send('Performance.getMetrics')) as {
    metrics: Array<{ name: string; value: number }>;
  };
  const map: MetricMap = {};
  for (const m of res.metrics) {
    map[m.name] = m.value;
  }
  return map;
}

export interface CdpMetricsHandle {
  stop: () => Promise<CdpMetrics>;
}

/**
 * Pure zero-overhead CDP Performance metrics session.
 * Does NOT enable screencast so frame timing telemetry has zero observer effect.
 */
export async function startCdpMetricsSession(page: Page): Promise<CdpMetricsHandle> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const beforeMetrics = await readPerformanceMetrics(cdp);

  return {
    stop: async () => {
      const afterMetrics = await readPerformanceMetrics(cdp);
      try {
        await cdp.detach();
      } catch {
        // Ignore if already closed
      }

      const layoutCountDelta = Math.max(
        0,
        Math.round((afterMetrics.LayoutCount ?? 0) - (beforeMetrics.LayoutCount ?? 0))
      );
      const recalcStyleCountDelta = Math.max(
        0,
        Math.round((afterMetrics.RecalcStyleCount ?? 0) - (beforeMetrics.RecalcStyleCount ?? 0))
      );
      const layoutDurationMs = Math.max(
        0,
        ((afterMetrics.LayoutDuration ?? 0) - (beforeMetrics.LayoutDuration ?? 0)) * 1000
      );
      const recalcStyleDurationMs = Math.max(
        0,
        ((afterMetrics.RecalcStyleDuration ?? 0) - (beforeMetrics.RecalcStyleDuration ?? 0)) * 1000
      );
      const scriptDurationMs = Math.max(
        0,
        ((afterMetrics.ScriptDuration ?? 0) - (beforeMetrics.ScriptDuration ?? 0)) * 1000
      );
      const taskDurationMs = Math.max(
        0,
        ((afterMetrics.TaskDuration ?? 0) - (beforeMetrics.TaskDuration ?? 0)) * 1000
      );

      return {
        layoutCountDelta,
        recalcStyleCountDelta,
        layoutDurationMs: Math.round(layoutDurationMs * 100) / 100,
        recalcStyleDurationMs: Math.round(recalcStyleDurationMs * 100) / 100,
        scriptDurationMs: Math.round(scriptDurationMs * 100) / 100,
        taskDurationMs: Math.round(taskDurationMs * 100) / 100,
        screencastFramesCaptured: 0,
      };
    },
  };
}

export interface VisualScreencastHandle {
  stop: () => Promise<CapturedFrameImage[]>;
}

/**
 * Dedicated visual capture pass via CDP Page.startScreencast.
 * Run separately from timing telemetry so Viz readback never perturbs rAF deltas.
 */
export async function startVisualScreencast(
  page: Page,
  options: { width: number; height: number; maxFrames?: number }
): Promise<VisualScreencastHandle> {
  const cdp = await page.context().newCDPSession(page);
  const rawFrames: Array<{ wallMs: number; data: string }> = [];
  const maxFrames = options.maxFrames ?? 75;
  let stopped = false;
  const startWallMs = performance.now();

  // Match viewport dimensions so screencast frames align pixel-for-pixel with initial/settled screenshots for ffmpeg
  const targetWidth = options.width;
  const targetHeight = options.height;

  const onScreencastFrame = (event: {
    data: string;
    sessionId: number;
    metadata?: { timestamp?: number };
  }) => {
    cdp.send('Page.screencastFrameAck', { sessionId: event.sessionId }).catch(() => {});
    if (stopped) return;
    if (rawFrames.length < maxFrames) {
      rawFrames.push({
        wallMs: Math.max(0, Math.round(performance.now() - startWallMs)),
        data: event.data,
      });
    }
  };

  cdp.on('Page.screencastFrame', onScreencastFrame);

  await cdp.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 82,
    maxWidth: targetWidth,
    maxHeight: targetHeight,
    everyNthFrame: 1,
  });

  return {
    stop: async () => {
      stopped = true;
      try {
        await cdp.send('Page.stopScreencast');
      } catch {
        // Ignore
      }
      cdp.off('Page.screencastFrame', onScreencastFrame);
      try {
        await cdp.detach();
      } catch {
        // Ignore
      }

      // Deduplicate frames that arrive within 18ms (ACK burst artifacts) or have identical payload
      const deduped: CapturedFrameImage[] = [];
      let lastTs = -100;
      let lastData = '';
      for (const f of rawFrames) {
        if (f.data === lastData) continue;
        if (f.wallMs - lastTs < 18 && deduped.length > 0) continue;
        lastTs = f.wallMs;
        lastData = f.data;
        deduped.push({
          timestampMs: f.wallMs,
          deltaMs: 16.67,
          dropped: false,
          severe: false,
          mimeType: 'image/jpeg',
          base64: f.data,
        });
      }
      return deduped;
    },
  };
}
