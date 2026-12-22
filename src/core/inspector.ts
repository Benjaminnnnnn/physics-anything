import fs from 'node:fs/promises';
import path from 'node:path';
import type { Browser, Page } from 'playwright';
import {
  ActionStepSchema,
  ThresholdConfigSchema,
  ViewportSchema,
  type ActionStep,
  type ArtifactPaths,
  type CapturedFrameImage,
  type ComparisonResult,
  type ExitTransitionCheck,
  type FrameSample,
  type InspectOptions,
  type InspectionResult,
  type InternalInspectionRun,
  type MetricDelta,
  type ReducedMotionCheck,
  type ThresholdConfig,
} from './types.js';
import { launchChromium } from './browser.js';
import { startCdpMetricsSession, startVisualScreencast } from './cdp.js';
import { analyzeMotion, classifyAnimations, SPATIAL_PROPERTIES } from './detectors.js';
import { probeInterruptibility } from './interruptibility.js';
import type { InterruptibilityEvidence } from './motion-spec.js';
import { TELEMETRY_BOOTSTRAP_SCRIPT, type RawBrowserTelemetry } from './telemetry.js';
import { generateComparisonContactSheet, generateContactSheet } from '../artifacts/contact-sheet.js';
import { generateComparisonHtmlReport, generateSingleHtmlReport } from '../artifacts/html-report.js';
import { exportComparisonVideo, exportSingleVideo } from '../artifacts/video.js';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

async function executeActions(page: Page, actions: ActionStep[]): Promise<void> {
  for (const rawStep of actions) {
    const step = ActionStepSchema.parse(rawStep);
    switch (step.type) {
      case 'click':
        if (!step.selector) throw new Error('click action requires selector');
        await page.locator(step.selector).first().click({ timeout: 10000 });
        break;
      case 'hover':
        if (!step.selector) throw new Error('hover action requires selector');
        await page.locator(step.selector).first().hover({ timeout: 10000 });
        break;
      case 'focus':
        if (!step.selector) throw new Error('focus action requires selector');
        await page.locator(step.selector).first().focus({ timeout: 10000 });
        break;
      case 'type':
        if (!step.selector) throw new Error('type action requires selector');
        await page.locator(step.selector).first().fill(step.text ?? '', { timeout: 10000 });
        break;
      case 'press':
        if (!step.key) throw new Error('press action requires key');
        if (step.selector) {
          await page.locator(step.selector).first().press(step.key, { timeout: 10000 });
        } else {
          await page.keyboard.press(step.key);
        }
        break;
      case 'scroll':
        await page.mouse.wheel(step.x ?? 0, step.y ?? 400);
        break;
      case 'wait':
        await page.waitForTimeout(step.ms ?? 250);
        break;
      case 'evaluate':
        if (!step.script) throw new Error('evaluate action requires script');
        await page.evaluate(step.script);
        break;
    }
  }
}

function alignScreencastDeltasWithRaf(
  screencastFrames: CapturedFrameImage[],
  rafSamples: FrameSample[],
  thresholds: ThresholdConfig
): CapturedFrameImage[] {
  if (rafSamples.length === 0) return screencastFrames;
  return screencastFrames.map((sf) => {
    let matchedDelta = sf.deltaMs;
    let found = false;
    for (const r of rafSamples) {
      if (Math.abs(r.timestampMs - sf.timestampMs) <= 35) {
        if (!found || r.deltaMs > matchedDelta) {
          matchedDelta = r.deltaMs;
          found = true;
        }
      }
    }
    if (!found) {
      let nearest = rafSamples[0];
      let bestDist = Math.abs(rafSamples[0].timestampMs - sf.timestampMs);
      for (const r of rafSamples) {
        const d = Math.abs(r.timestampMs - sf.timestampMs);
        if (d < bestDist) {
          nearest = r;
          bestDist = d;
        }
      }
      matchedDelta = nearest.deltaMs;
    }
    return {
      ...sf,
      deltaMs: round2(matchedDelta),
      dropped: matchedDelta > thresholds.frameDropMs,
      severe: matchedDelta > thresholds.severeJankMs,
    };
  });
}

async function runReducedMotionPass(
  browser: Browser,
  options: {
    url: string;
    actions: ActionStep[];
    viewport: { width: number; height: number };
    settleMs: number;
  }
): Promise<ReducedMotionCheck> {
  const context = await browser.newContext({
    viewport: options.viewport,
    reducedMotion: 'reduce',
  });
  try {
    const page = await context.newPage();
    await page.addInitScript(TELEMETRY_BOOTSTRAP_SCRIPT);
    await page.goto(options.url, { waitUntil: 'networkidle', timeout: 20000 });
    await page.waitForTimeout(options.settleMs);
    await page.evaluate('window.__AML_START__()');
    await executeActions(page, options.actions);
    await page.waitForTimeout(380);
    const raw = (await page.evaluate('window.__AML_STOP__()')) as RawBrowserTelemetry | null;
    const animations = raw ? classifyAnimations(raw.animations) : [];
    const activeSpatialAnimations = animations
      .filter(
        (a) =>
          a.durationMs > 50 &&
          a.properties.some((p) => SPATIAL_PROPERTIES.has(p.toLowerCase()))
      )
      .map((a) => ({
        targetSelector: a.targetSelector,
        name: a.name,
        properties: a.properties,
        durationMs: a.durationMs,
      }));
    return {
      checked: true,
      passed: activeSpatialAnimations.length === 0,
      activeSpatialAnimations,
    };
  } finally {
    await context.close();
  }
}

async function captureVisualPass(
  browser: Browser,
  options: {
    url: string;
    actions: ActionStep[];
    viewport: { width: number; height: number };
    durationMs: number;
    settleMs: number;
  }
): Promise<{
  initialBuf: Buffer;
  finalBuf: Buffer;
  screencastFrames: CapturedFrameImage[];
}> {
  const context = await browser.newContext({
    viewport: options.viewport,
    reducedMotion: 'no-preference',
  });
  try {
    const page = await context.newPage();
    await page.goto(options.url, { waitUntil: 'networkidle', timeout: 25000 });
    await page.waitForTimeout(Math.min(options.settleMs, 200));

    const initialBuf = await page.screenshot({ type: 'jpeg', quality: 88 });
    const sc = await startVisualScreencast(page, {
      width: options.viewport.width,
      height: options.viewport.height,
      maxFrames: 75,
    });

    await executeActions(page, options.actions);
    await page.waitForTimeout(options.durationMs);

    const screencastFrames = await sc.stop();
    const finalBuf = await page.screenshot({ type: 'jpeg', quality: 88 });

    return { initialBuf, finalBuf, screencastFrames };
  } finally {
    await context.close();
  }
}

export async function runInspectionWithBrowser(
  browser: Browser,
  options: InspectOptions
): Promise<InternalInspectionRun> {
  const viewport = ViewportSchema.parse(options.viewport ?? {});
  const thresholds = ThresholdConfigSchema.parse(options.thresholds ?? {});
  const durationMs = options.durationMs ?? 1100;
  const settleMs = options.settleMs ?? 300;
  const label = options.label ?? 'inspection';
  const needVisuals = options.generateArtifacts ?? true;

  // PASS 1: Zero-overhead telemetry pass (NO screencast readback -> zero observer effect on rAF)
  const context = await browser.newContext({
    viewport,
    reducedMotion: 'no-preference',
  });

  let safeRaw: RawBrowserTelemetry;
  let cdpMetrics: Awaited<ReturnType<Awaited<ReturnType<typeof startCdpMetricsSession>>['stop']>>;
  let exitCheck: ExitTransitionCheck | undefined;

  try {
    const page = await context.newPage();
    await page.addInitScript(TELEMETRY_BOOTSTRAP_SCRIPT);
    await page.goto(options.url, { waitUntil: 'networkidle', timeout: 25000 });
    await page.waitForTimeout(settleMs);

    const cdpHandle = await startCdpMetricsSession(page);

    await page.evaluate('window.__AML_START__()');
    await executeActions(page, options.actions);
    await page.waitForTimeout(durationMs);

    const raw = (await page.evaluate('window.__AML_STOP__()')) as RawBrowserTelemetry | null;
    cdpMetrics = await cdpHandle.stop();

    safeRaw = raw ?? {
      originMs: 0,
      endMs: durationMs,
      pageTitle: '',
      frameTimestamps: [],
      animations: [],
      visibilityTransitions: [],
      trajectories: [],
      opaqueSurfaces: [],
      layoutShifts: [],
      longTasks: [],
    };

    // Optional EXIT transition check on the live open state when closeActions are provided
    if (options.closeActions && options.closeActions.length > 0) {
      const enteredBySelector = new Map<string, number>();
      for (const a of safeRaw.animations) {
        if (a.durationMs >= 60) {
          const prev = enteredBySelector.get(a.targetSelector) ?? 0;
          if (a.durationMs > prev) enteredBySelector.set(a.targetSelector, a.durationMs);
        }
      }

      await page.evaluate('window.__AML_START__()');
      await executeActions(page, options.closeActions);
      await page.waitForTimeout(420);
      const exitRaw = (await page.evaluate('window.__AML_STOP__()')) as RawBrowserTelemetry | null;

      const abruptDisappearances: ExitTransitionCheck['abruptDisappearances'] = [];
      let animatedExits = 0;

      if (exitRaw) {
        animatedExits = exitRaw.animations.filter((a) => a.durationMs >= 40).length;
        for (const vis of exitRaw.visibilityTransitions ?? []) {
          if (vis.direction !== 'disappear') continue;
          const enterDur = enteredBySelector.get(vis.selector);
          if (enterDur && !vis.hadAnimation) {
            abruptDisappearances.push({
              selector: vis.selector,
              enteredWithDurationMs: enterDur,
              width: vis.width,
              height: vis.height,
            });
          }
        }
      }

      exitCheck = {
        checked: true,
        passed: abruptDisappearances.length === 0,
        animatedExits,
        abruptDisappearances,
      };
    }
  } finally {
    await context.close();
  }

  // PASS 2 (optional): Visual capture pass for contact sheet, interactive scrubber, and MP4/GIF
  let capturedFrames: CapturedFrameImage[] = [];
  let initialBuf: Buffer | null = null;
  let finalBuf: Buffer | null = null;
  let rawVisualFrames: CapturedFrameImage[] = [];

  if (needVisuals) {
    const visual = await captureVisualPass(browser, {
      url: options.url,
      actions: options.actions,
      viewport,
      durationMs,
      settleMs,
    });
    initialBuf = visual.initialBuf;
    finalBuf = visual.finalBuf;
    rawVisualFrames = visual.screencastFrames;
    cdpMetrics.screencastFramesCaptured = rawVisualFrames.length;
  }

  // PASS 3 (optional): Reduced-motion verification pass
  let reducedMotion: ReducedMotionCheck | undefined;
  if (options.checkReducedMotion) {
    reducedMotion = await runReducedMotionPass(browser, {
      url: options.url,
      actions: options.actions,
      viewport,
      settleMs: Math.min(settleMs, 200),
    });
  }

  // PASS 4 (optional): Mid-flight interruptibility probe (Guideline INT-003)
  let interruptibility: InterruptibilityEvidence | undefined;
  if (options.checkInterruptibility) {
    const matchingAnim = safeRaw.animations.find(
      (a) => a.targetSelector === options.checkInterruptibility!.targetSelector && a.durationMs > 0
    );
    interruptibility = await probeInterruptibility(browser, {
      url: options.url,
      openActions: options.actions,
      reverseActions: options.checkInterruptibility.reverseActions,
      targetSelector: options.checkInterruptibility.targetSelector,
      triggerSelector: options.checkInterruptibility.triggerSelector ?? options.actions[0]?.selector,
      expectedDurationMs: matchingAnim?.durationMs ?? 300,
      interruptAfterMs: options.checkInterruptibility.interruptAfterMs,
      viewport,
      settleMs: Math.min(settleMs, 200),
    });
  }

  const analysis = analyzeMotion({
    raw: safeRaw,
    cdpMetrics,
    thresholds,
    reducedMotion,
    exitCheck,
    interruptibility,
    interruptibilityTargetSelector: options.checkInterruptibility?.targetSelector,
  });

  if (needVisuals && initialBuf && finalBuf) {
    const alignedScreencast = alignScreencastDeltasWithRaf(
      rawVisualFrames,
      analysis.frames,
      thresholds
    );

    const initialFrame: CapturedFrameImage = {
      timestampMs: 0,
      deltaMs: analysis.frames[0]?.deltaMs ?? 16.67,
      dropped: false,
      severe: false,
      mimeType: 'image/jpeg',
      base64: initialBuf.toString('base64'),
      label: 'Initial',
    };

    const finalDelta = analysis.frames.length > 0
      ? analysis.frames[analysis.frames.length - 1].deltaMs
      : 16.67;
    const finalFrame: CapturedFrameImage = {
      timestampMs: durationMs,
      deltaMs: finalDelta,
      dropped: finalDelta > thresholds.frameDropMs,
      severe: finalDelta > thresholds.severeJankMs,
      mimeType: 'image/jpeg',
      base64: finalBuf.toString('base64'),
      label: 'Settled',
    };

    const middleFrames = alignedScreencast.filter(
      (f) => f.timestampMs > 15 && f.timestampMs < durationMs - 15
    );
    capturedFrames = [initialFrame, ...middleFrames, finalFrame];
  }

  const result: InspectionResult = {
    schemaVersion: '1.1.0',
    meta: {
      url: options.url,
      label,
      timestamp: new Date().toISOString(),
      viewport,
      durationMs,
      actions: options.actions,
      closeActions: options.closeActions,
    },
    summary: analysis.summary,
    defects: analysis.defects,
    animations: analysis.animations,
    layoutShifts: analysis.layoutShifts,
    longTasks: analysis.longTasks,
    cdpMetrics,
    reducedMotion,
    exitCheck,
    interruptibility,
    opaqueSurfaces: safeRaw.opaqueSurfaces,
    trajectories: safeRaw.trajectories,
    frames: analysis.frames,
  };

  return { result, capturedFrames };
}

export async function inspectMotion(options: InspectOptions): Promise<InspectionResult> {
  const browser = await launchChromium({ headful: options.headful });
  try {
    const run = await runInspectionWithBrowser(browser, options);

    if (options.outputDir && (options.generateArtifacts ?? true)) {
      const outDir = path.resolve(options.outputDir);
      await fs.mkdir(outDir, { recursive: true });

      const jsonPath = path.join(outDir, 'report.json');
      const contactSheetPath = path.join(outDir, 'contact-sheet.png');
      const htmlReportPath = path.join(outDir, 'report.html');

      await generateContactSheet({
        browser,
        result: run.result,
        frames: run.capturedFrames,
        outputPath: contactSheetPath,
      });

      const artifacts: ArtifactPaths = {
        outputDir: outDir,
        jsonPath,
        contactSheetPath,
        htmlReportPath,
      };

      if (options.exportVideo ?? true) {
        const videoRes = await exportSingleVideo({
          frames: run.capturedFrames,
          durationMs: run.result.meta.durationMs,
          outputDir: outDir,
        });
        if (videoRes.videoPath) artifacts.videoPath = videoRes.videoPath;
        if (videoRes.gifPath) artifacts.gifPath = videoRes.gifPath;
        if (videoRes.skippedReason) artifacts.videoSkippedReason = videoRes.skippedReason;
      }

      run.result.artifacts = artifacts;
      await generateSingleHtmlReport({
        result: run.result,
        frames: run.capturedFrames,
        outputPath: htmlReportPath,
      });
      await fs.writeFile(jsonPath, JSON.stringify(run.result, null, 2), 'utf8');
    }

    return run.result;
  } finally {
    await browser.close();
  }
}

function makeDelta(before: number, after: number, higherIsBetter: boolean): MetricDelta {
  const delta = round2(after - before);
  const improved = higherIsBetter ? after >= before : after <= before;
  return { before, after, delta, improved };
}

export function buildComparisonResult(
  before: InspectionResult,
  after: InspectionResult
): ComparisonResult {
  const beforeIds = new Set(before.defects.map((d) => d.id));
  const afterIds = new Set(after.defects.map((d) => d.id));

  const resolvedDefects = before.defects.filter((d) => !afterIds.has(d.id));
  const remainingDefects = after.defects.filter((d) => beforeIds.has(d.id));
  const newDefects = after.defects.filter((d) => !beforeIds.has(d.id));

  return {
    schemaVersion: '1.1.0',
    timestamp: new Date().toISOString(),
    before,
    after,
    delta: {
      score: makeDelta(before.summary.score, after.summary.score, true),
      performanceScore: makeDelta(before.summary.performanceScore, after.summary.performanceScore, true),
      tasteScore: makeDelta(before.summary.tasteScore, after.summary.tasteScore, true),
      avgFps: makeDelta(before.summary.avgFps, after.summary.avgFps, true),
      droppedFrames: makeDelta(before.summary.droppedFrames, after.summary.droppedFrames, false),
      maxFrameDeltaMs: makeDelta(before.summary.maxFrameDeltaMs, after.summary.maxFrameDeltaMs, false),
      p95FrameDeltaMs: makeDelta(before.summary.p95FrameDeltaMs, after.summary.p95FrameDeltaMs, false),
      clsMidTransition: {
        before: before.summary.clsMidTransition,
        after: after.summary.clsMidTransition,
        delta: Math.round((after.summary.clsMidTransition - before.summary.clsMidTransition) * 10000) / 10000,
        improved: after.summary.clsMidTransition <= before.summary.clsMidTransition,
      },
      layoutCountDelta: makeDelta(before.summary.layoutCountDelta, after.summary.layoutCountDelta, false),
      nonCompositedAnimations: makeDelta(
        before.summary.nonCompositedAnimations,
        after.summary.nonCompositedAnimations,
        false
      ),
      defectCount: makeDelta(before.summary.defectCount, after.summary.defectCount, false),
    },
    resolvedDefects,
    remainingDefects,
    newDefects,
  };
}

export async function compareMotion(params: {
  before: InspectOptions;
  after: InspectOptions;
  outputDir?: string;
  generateArtifacts?: boolean;
  exportVideo?: boolean;
  headful?: boolean;
}): Promise<ComparisonResult> {
  const browser = await launchChromium({ headful: params.headful });
  try {
    const beforeRun = await runInspectionWithBrowser(browser, {
      ...params.before,
      label: params.before.label ?? 'before',
    });
    const afterRun = await runInspectionWithBrowser(browser, {
      ...params.after,
      label: params.after.label ?? 'after',
    });

    const comparison = buildComparisonResult(beforeRun.result, afterRun.result);

    if (params.outputDir && (params.generateArtifacts ?? true)) {
      const outDir = path.resolve(params.outputDir);
      await fs.mkdir(outDir, { recursive: true });

      const brokenJsonPath = path.join(outDir, 'before.json');
      const fixedJsonPath = path.join(outDir, 'after.json');
      const comparisonJsonPath = path.join(outDir, 'comparison.json');
      const contactSheetPath = path.join(outDir, 'contact-sheet.png');
      const htmlReportPath = path.join(outDir, 'report.html');

      await generateComparisonContactSheet({
        browser,
        comparison,
        beforeFrames: beforeRun.capturedFrames,
        afterFrames: afterRun.capturedFrames,
        outputPath: contactSheetPath,
      });

      const artifacts: ArtifactPaths = {
        outputDir: outDir,
        jsonPath: comparisonJsonPath,
        contactSheetPath,
        htmlReportPath,
      };

      if (params.exportVideo ?? true) {
        const durationMs = Math.max(
          beforeRun.result.meta.durationMs,
          afterRun.result.meta.durationMs
        );
        const videoRes = await exportComparisonVideo({
          browser,
          comparison,
          beforeFrames: beforeRun.capturedFrames,
          afterFrames: afterRun.capturedFrames,
          durationMs,
          outputDir: outDir,
        });
        if (videoRes.videoPath) artifacts.videoPath = videoRes.videoPath;
        if (videoRes.gifPath) artifacts.gifPath = videoRes.gifPath;
        if (videoRes.skippedReason) artifacts.videoSkippedReason = videoRes.skippedReason;
      }

      comparison.artifacts = artifacts;

      await generateComparisonHtmlReport({
        comparison,
        beforeFrames: beforeRun.capturedFrames,
        afterFrames: afterRun.capturedFrames,
        outputPath: htmlReportPath,
      });

      await Promise.all([
        fs.writeFile(brokenJsonPath, JSON.stringify(beforeRun.result, null, 2), 'utf8'),
        fs.writeFile(fixedJsonPath, JSON.stringify(afterRun.result, null, 2), 'utf8'),
        fs.writeFile(comparisonJsonPath, JSON.stringify(comparison, null, 2), 'utf8'),
      ]);
    }

    return comparison;
  } finally {
    await browser.close();
  }
}
