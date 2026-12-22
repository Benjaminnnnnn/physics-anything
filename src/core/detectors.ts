import type {
  AnimationRecord,
  CdpMetrics,
  DefectCode,
  ExitTransitionCheck,
  FrameSample,
  InspectionSummary,
  LayoutShiftEntry,
  LongTaskEntry,
  MotionDefect,
  ReducedMotionCheck,
  StandardReference,
  ThresholdConfig,
} from './types.js';

export const STANDARD_REFERENCES: Record<DefectCode, StandardReference> = {
  NON_COMPOSITED_ANIMATION: {
    source: 'web.dev / Lighthouse',
    rule: 'Avoid non-composited animations (transform & opacity only)',
    url: 'https://web.dev/articles/animations-guide',
  },
  FRAME_DROP: {
    source: 'Chrome DevTools / RAIL',
    rule: '60fps frame budget (<=16.67ms per rendered frame)',
    url: 'https://developer.chrome.com/docs/devtools/performance',
  },
  LAYOUT_SHIFT_MID_TRANSITION: {
    source: 'web.dev Core Web Vitals',
    rule: 'Cumulative Layout Shift (CLS) <= 0.1 (0 during UI transitions)',
    url: 'https://web.dev/articles/cls',
  },
  LAYOUT_THRASHING: {
    source: 'web.dev Rendering Perf',
    rule: 'Avoid forced synchronous layouts (Layout / Reflow)',
    url: 'https://web.dev/articles/avoid-large-complex-layouts-and-layout-thrashing',
  },
  DURATION_MISMATCH: {
    source: 'Material 3 / Apple HIG',
    rule: 'Interactive transitions 200-300ms; micro-feedback 100-150ms',
    url: 'https://m3.material.io/styles/motion/easing-and-duration/tokens-specs',
  },
  EASING_MISMATCH: {
    source: 'Material 3 Motion',
    rule: 'Match semantic easing token curves across state transitions',
    url: 'https://m3.material.io/styles/motion/easing-and-duration/tokens-specs',
  },
  ROBOTIC_DEFAULT_MOTION: {
    source: 'Apple HIG / Material 3',
    rule: 'Purposeful deceleration or spring physics over default ease/linear or 0ms pops',
    url: 'https://developer.apple.com/design/human-interface-guidelines/motion',
  },
  MISSING_EXIT_TRANSITION: {
    source: 'Material 3 / CSS Transitions L2',
    rule: 'Asymmetric faster exit (150-200ms) using allow-discrete / @starting-style',
    url: 'https://m3.material.io/styles/motion/easing-and-duration/applying-easing-and-duration',
  },
  UNCOORDINATED_STAGGER: {
    source: 'Material 3 Motion Craft',
    rule: 'Unified sibling curve & duration with disciplined 30-50ms stagger rhythm',
    url: 'https://m3.material.io/styles/motion/overview',
  },
  MISSING_REDUCED_MOTION: {
    source: 'W3C WCAG 2.2 SC 2.3.3',
    rule: 'Animation from Interactions — honor prefers-reduced-motion: reduce',
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html',
  },
  NON_INTERRUPTIBLE_TRANSITION: {
    source: 'W3C CSS Transitions L1 / Apple HIG',
    rule: 'INT-003: Interactive transitions should be interruptible and converge with application state',
    url: 'https://drafts.csswg.org/css-transitions/#reversing',
  },
};
import type { RawBrowserTelemetry } from './telemetry.js';
import type { InterruptibilityEvidence } from './motion-spec.js';
import { getRuleIdForDefectCode } from './guidance-registry.js';

export const COMPOSITED_PROPERTIES = new Set([
  'transform',
  'translate',
  'scale',
  'rotate',
  'opacity',
  'clip-path',
  'filter',
  'offset-distance',
  'offset-path',
  'visibility',
]);

export const LAYOUT_TRIGGERING_PROPERTIES = new Set([
  'width',
  'height',
  'min-width',
  'max-width',
  'min-height',
  'max-height',
  'top',
  'left',
  'right',
  'bottom',
  'inset',
  'inset-inline',
  'inset-block',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'border-width',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'font-size',
  'line-height',
  'letter-spacing',
  'flex-basis',
  'flex-grow',
  'flex-shrink',
  'gap',
  'row-gap',
  'column-gap',
  'grid-template-rows',
  'grid-template-columns',
]);

export const HIGH_COST_PAINT_PROPERTIES = new Set([
  'box-shadow',
  'background-position',
  'background-size',
  'border-radius',
  'outline-width',
  'text-shadow',
]);

export const SPATIAL_PROPERTIES = new Set([
  'transform',
  'translate',
  'scale',
  'rotate',
  'top',
  'left',
  'right',
  'bottom',
  'width',
  'height',
  'margin-left',
  'margin-right',
  'margin-top',
  'margin-bottom',
  'padding-left',
  'padding-right',
  'padding-top',
  'padding-bottom',
]);

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function normalizeEasing(easing: string): string {
  const clean = easing.trim().toLowerCase().replace(/\s+/g, ' ');
  if (clean === 'cubic-bezier(0, 0, 1, 1)') return 'linear';
  if (clean === 'cubic-bezier(0.25, 0.1, 0.25, 1)') return 'ease';
  if (clean === 'cubic-bezier(0.42, 0, 1, 1)') return 'ease-in';
  if (clean === 'cubic-bezier(0, 0, 0.58, 1)') return 'ease-out';
  if (clean === 'cubic-bezier(0.42, 0, 0.58, 1)') return 'ease-in-out';
  return clean;
}

function getPropertyFixHint(prop: string, selector: string): string {
  if (prop === 'left' || prop === 'right' || prop === 'top' || prop === 'bottom' || prop.startsWith('margin')) {
    return `Replace '${prop}' animation on '${selector}' with GPU-composited 'transform: translate3d(X, Y, 0)' (or CSS 'translate') to eliminate per-frame Layout passes.`;
  }
  if (prop === 'width' || prop === 'height' || prop.startsWith('min-') || prop.startsWith('max-') || prop.startsWith('padding')) {
    return `Avoid animating '${prop}' on '${selector}' (forces Layout + sibling reflow every frame). Isolate the panel with 'position: fixed/absolute' and slide with 'transform: translate3d(...)', or animate 'transform: scaleX()/scaleY()' / 'clip-path: inset(...)'.`;
  }
  if (prop === 'box-shadow') {
    return `Avoid animating 'box-shadow' directly on '${selector}' (triggers full repaint every frame). Place the elevated shadow on a '::after' pseudo-element and animate its 'opacity' from 0 to 1.`;
  }
  if (prop === 'border-radius' || prop === 'background-position' || prop === 'background-size') {
    return `Animating '${prop}' on '${selector}' triggers per-frame Paint on the main thread. Prefer 'transform' + 'opacity' or 'clip-path' on a promoted layer.`;
  }
  return `Move '${prop}' animation on '${selector}' to GPU-composited properties ('transform' / 'opacity') to avoid main-thread Layout/Paint work.`;
}

export function classifyAnimations(raw: RawBrowserTelemetry['animations']): AnimationRecord[] {
  return raw.map((anim) => {
    const layoutProperties: string[] = [];
    const paintProperties: string[] = [];
    const compositedProperties: string[] = [];

    for (const prop of anim.properties) {
      const p = prop.toLowerCase();
      if (LAYOUT_TRIGGERING_PROPERTIES.has(p)) {
        layoutProperties.push(p);
      } else if (HIGH_COST_PAINT_PROPERTIES.has(p)) {
        paintProperties.push(p);
      } else if (COMPOSITED_PROPERTIES.has(p)) {
        compositedProperties.push(p);
      }
    }

    return {
      ...anim,
      layoutProperties,
      paintProperties,
      compositedProperties,
    };
  });
}

export function buildFrameSamples(
  raw: RawBrowserTelemetry,
  thresholds: ThresholdConfig
): FrameSample[] {
  const ts = raw.frameTimestamps;
  if (ts.length < 2) return [];

  const samples: FrameSample[] = [];
  for (let i = 1; i < ts.length; i++) {
    const deltaMs = round2(ts[i] - ts[i - 1]);
    const timestampMs = round2(Math.max(0, ts[i] - raw.originMs));

    let clsAtFrame = 0;
    for (const ls of raw.layoutShifts) {
      if (ls.timestampMs <= timestampMs) {
        clsAtFrame += ls.value;
      }
    }

    samples.push({
      index: i - 1,
      timestampMs,
      deltaMs,
      overBudget: deltaMs > 16.67,
      dropped: deltaMs > thresholds.frameDropMs,
      severe: deltaMs > thresholds.severeJankMs,
      clsAtFrame: round4(clsAtFrame),
    });
  }

  return samples;
}

function computePercentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)));
  return sorted[idx];
}

function gradeForScore(score: number): InspectionSummary['grade'] {
  if (score >= 97) return 'A+';
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 68) return 'C';
  if (score >= 50) return 'D';
  return 'F';
}

/**
 * Analyzes sibling animation groups for uncoordinated staggers:
 *  - Conflicting durations (>1.5x spread) or mixed easing curves among siblings
 *  - Erratic/uneven stagger delay intervals among >= 3 siblings
 */
function detectUncoordinatedStaggers(animations: AnimationRecord[]): MotionDefect[] {
  const defects: MotionDefect[] = [];
  const byParent = new Map<string, Map<string, AnimationRecord>>();

  for (const a of animations) {
    if (!a.parentSelector || a.pseudoElement) continue;
    if (a.iterations === 'infinite' || a.durationMs <= 0) continue;
    if (a.type === 'js-style') continue;

    let elemMap = byParent.get(a.parentSelector);
    if (!elemMap) {
      elemMap = new Map();
      byParent.set(a.parentSelector, elemMap);
    }
    // Keep one representative spatial/opacity animation per sibling element
    const existing = elemMap.get(a.targetSelector);
    if (!existing || a.properties.some((p) => SPATIAL_PROPERTIES.has(p))) {
      elemMap.set(a.targetSelector, a);
    }
  }

  for (const [parentSel, elemMap] of byParent.entries()) {
    const siblings = Array.from(elemMap.values());
    if (siblings.length < 2) continue;

    // Only treat siblings as a stagger group if there are >= 3 siblings OR they share a common selector pattern
    // (avoids false positives on 2 unrelated top-level landmarks like #drawer + #callout inside .workspace)
    const stripNth = (sel: string) => sel.replace(/:nth-of-type\(\d+\)/g, '');
    const familyCounts = new Map<string, number>();
    for (const s of siblings) {
      const fam = stripNth(s.targetSelector);
      familyCounts.set(fam, (familyCounts.get(fam) ?? 0) + 1);
    }
    const maxSameFamily = Math.max(...familyCounts.values());
    if (siblings.length < 3 && maxSameFamily < 2) continue;

    const durations = siblings.map((s) => s.durationMs);
    const minDur = Math.min(...durations);
    const maxDur = Math.max(...durations);
    const uniqueEasings = Array.from(new Set(siblings.map((s) => normalizeEasing(s.easing))));

    // Effective start offset (startTime + delay) for stagger spacing analysis
    const effectiveStarts = siblings
      .map((s) => round2(s.startTimeMs + s.delayMs))
      .sort((a, b) => a - b);
    const gaps: number[] = [];
    for (let i = 1; i < effectiveStarts.length; i++) {
      gaps.push(round2(effectiveStarts[i] - effectiveStarts[i - 1]));
    }
    const positiveGaps = gaps.filter((g) => g >= 8);
    let unevenStagger = false;
    let minGap = 0;
    let maxGap = 0;
    if (positiveGaps.length >= 2) {
      minGap = Math.min(...positiveGaps);
      maxGap = Math.max(...positiveGaps);
      if (maxGap - minGap > 45 && maxGap / Math.max(1, minGap) >= 2.1) {
        unevenStagger = true;
      }
    }

    const durationConflict = minDur > 0 && maxDur / minDur >= 1.5 && maxDur - minDur >= 80;
    const easingConflict = uniqueEasings.length >= 2;

    if (durationConflict || easingConflict || unevenStagger) {
      const reasons: string[] = [];
      if (durationConflict) reasons.push(`conflicting durations (${minDur}ms–${maxDur}ms)`);
      if (easingConflict) reasons.push(`mixed curves (${uniqueEasings.join(' vs ')})`);
      if (unevenStagger) reasons.push(`erratic stagger gaps (${minGap}ms–${maxGap}ms)`);

      defects.push({
        id: `uncoordinated-stagger:${parentSel}`,
        code: 'UNCOORDINATED_STAGGER',
        category: 'taste',
        severity: 'warning',
        title: `Uncoordinated sibling motion inside '${parentSel}'`,
        message: `${siblings.length} sibling elements inside '${parentSel}' animate together with ${reasons.join(', ')}, breaking visual rhythm.`,
        selector: parentSel,
        measured: {
          siblingCount: siblings.length,
          minDurationMs: minDur,
          maxDurationMs: maxDur,
          easings: uniqueEasings.join(', '),
          ...(unevenStagger ? { minStaggerGapMs: minGap, maxStaggerGapMs: maxGap } : {}),
        },
        expected: {
          sharedDurationMs: 240,
          sharedEasing: 'cubic-bezier(0.16, 1, 0.3, 1)',
          uniformStaggerMs: 40,
        },
        timestampMs: effectiveStarts[0],
        fixHint:
          `Unify sibling elements under '${parentSel}' onto one duration (e.g. 240ms), one curve ('cubic-bezier(0.16, 1, 0.3, 1)'), and a disciplined stagger increment ('transition-delay: calc(var(--index) * 40ms)').`,
      });
    }
  }

  return defects;
}

export function analyzeMotion(params: {
  raw: RawBrowserTelemetry;
  cdpMetrics: CdpMetrics;
  thresholds: ThresholdConfig;
  reducedMotion?: ReducedMotionCheck;
  exitCheck?: ExitTransitionCheck;
  interruptibility?: InterruptibilityEvidence;
  interruptibilityTargetSelector?: string;
}): {
  frames: FrameSample[];
  animations: AnimationRecord[];
  layoutShifts: LayoutShiftEntry[];
  longTasks: LongTaskEntry[];
  defects: MotionDefect[];
  summary: InspectionSummary;
} {
  const {
    raw,
    cdpMetrics,
    thresholds,
    reducedMotion,
    exitCheck,
    interruptibility,
    interruptibilityTargetSelector,
  } = params;
  const frames = buildFrameSamples(raw, thresholds);
  const animations = classifyAnimations(raw.animations);
  const layoutShifts = raw.layoutShifts;
  const longTasks = raw.longTasks;
  const defects: MotionDefect[] = [];

  // 1. Frame timing metrics
  const deltas = frames.map((f) => f.deltaMs);
  const sortedDeltas = [...deltas].sort((a, b) => a - b);
  const totalFrames = frames.length;
  const overBudgetFrames = frames.filter((f) => f.overBudget).length;
  const droppedFrames = frames.filter((f) => f.dropped).length;
  const severeJankFrames = frames.filter((f) => f.severe).length;
  const avgFrameDeltaMs = totalFrames > 0
    ? round2(deltas.reduce((a, b) => a + b, 0) / totalFrames)
    : 0;
  const p95FrameDeltaMs = round2(computePercentile(sortedDeltas, 0.95));
  const maxFrameDeltaMs = sortedDeltas.length > 0 ? round2(sortedDeltas[sortedDeltas.length - 1]) : 0;
  const avgFps = avgFrameDeltaMs > 0 ? round2(Math.min(60, 1000 / avgFrameDeltaMs)) : 60;

  // 2. CLS metrics
  const clsTotal = round4(
    layoutShifts
      .filter((ls) => !ls.hadRecentInput)
      .reduce((acc, ls) => acc + ls.value, 0)
  );
  const clsMidTransition = round4(
    layoutShifts.reduce((acc, ls) => acc + ls.value, 0)
  );

  // =========================================================================
  // PERFORMANCE DETECTORS (CDP + rAF + PerformanceObserver)
  // =========================================================================

  // 3. NON_COMPOSITED_ANIMATION
  const seenNonComp = new Set<string>();
  for (const anim of animations) {
    for (const prop of anim.layoutProperties) {
      const key = `${anim.targetSelector}|${prop}`;
      if (seenNonComp.has(key)) continue;
      seenNonComp.add(key);
      defects.push({
        id: `non-composited:layout:${prop}:${anim.targetSelector}`,
        code: 'NON_COMPOSITED_ANIMATION',
        category: 'performance',
        severity: 'critical',
        title: `Layout-triggering animation on '${prop}'`,
        message: `'${anim.targetSelector}' animates '${prop}' (${anim.durationMs}ms, ${anim.type}), forcing full browser Layout & Paint on the main thread every frame.`,
        selector: anim.targetSelector,
        property: prop,
        measured: {
          property: prop,
          pipelineStage: 'layout',
          durationMs: anim.durationMs,
          animationType: anim.type,
        },
        expected: {
          compositedProperties: 'transform, translate, scale, rotate, opacity',
        },
        timestampMs: anim.startTimeMs,
        fixHint: getPropertyFixHint(prop, anim.targetSelector),
      });
    }

    for (const prop of anim.paintProperties) {
      const key = `${anim.targetSelector}|${prop}`;
      if (seenNonComp.has(key)) continue;
      seenNonComp.add(key);
      defects.push({
        id: `non-composited:paint:${prop}:${anim.targetSelector}`,
        code: 'NON_COMPOSITED_ANIMATION',
        category: 'performance',
        severity: 'warning',
        title: `Paint-triggering animation on '${prop}'`,
        message: `'${anim.targetSelector}' animates '${prop}' (${anim.durationMs}ms), triggering main-thread Paint rasterization instead of staying on the GPU compositor.`,
        selector: anim.targetSelector,
        property: prop,
        measured: {
          property: prop,
          pipelineStage: 'paint',
          durationMs: anim.durationMs,
          animationType: anim.type,
        },
        expected: {
          compositedProperties: 'transform, opacity (or ::after pseudo-element opacity)',
        },
        timestampMs: anim.startTimeMs,
        fixHint: getPropertyFixHint(prop, anim.targetSelector),
      });
    }
  }

  // 4. FRAME_DROP
  if (droppedFrames > thresholds.maxDroppedFrames || severeJankFrames >= 1) {
    const worstFrame = frames.reduce<FrameSample | null>(
      (best, cur) => (!best || cur.deltaMs > best.deltaMs ? cur : best),
      null
    );
    const severity = severeJankFrames >= 2 || maxFrameDeltaMs >= 45 || droppedFrames >= 6
      ? 'critical'
      : 'warning';
    const causeParts: string[] = [];
    if (cdpMetrics.layoutCountDelta > thresholds.maxLayoutCount) {
      causeParts.push(`${cdpMetrics.layoutCountDelta} layout passes (${round2(cdpMetrics.layoutDurationMs)}ms)`);
    }
    if (cdpMetrics.scriptDurationMs > 40) {
      causeParts.push(`${round2(cdpMetrics.scriptDurationMs)}ms JS execution`);
    }
    const causeText = causeParts.length > 0 ? ` Correlated with ${causeParts.join(' and ')}.` : '';

    defects.push({
      id: 'frame-drop:budget-exceeded',
      code: 'FRAME_DROP',
      category: 'performance',
      severity,
      title: `Dropped ${droppedFrames} frame${droppedFrames === 1 ? '' : 's'} (peak ${maxFrameDeltaMs}ms)`,
      message: `${droppedFrames} of ${totalFrames} frames exceeded the ${thresholds.frameDropMs}ms budget (${severeJankFrames} severe >${thresholds.severeJankMs}ms; peak ${maxFrameDeltaMs}ms; avg ${avgFps} FPS).${causeText}`,
      measured: {
        droppedFrames,
        severeJankFrames,
        maxFrameDeltaMs,
        p95FrameDeltaMs,
        avgFps,
      },
      expected: {
        maxFrameDeltaMs: 16.67,
        targetFps: 60,
      },
      timestampMs: worstFrame?.timestampMs,
      fixHint:
        `Eliminate main-thread work during the transition: animate only 'transform' and 'opacity', remove synchronous layout reads (offsetHeight/getBoundingClientRect) from rAF loops, and avoid mutating DOM structure mid-animation.`,
    });
  }

  // 5. LAYOUT_SHIFT_MID_TRANSITION
  if (clsMidTransition > thresholds.maxMidTransitionCls) {
    const shiftedSelectors = Array.from(
      new Set(layoutShifts.flatMap((ls) => ls.sources.map((s) => s.selector)))
    ).slice(0, 5);
    const peakShift = layoutShifts.reduce<LayoutShiftEntry | null>(
      (best, cur) => (!best || cur.value > best.value ? cur : best),
      null
    );
    const maxDy = Math.max(
      0,
      ...layoutShifts.flatMap((ls) => ls.sources.map((s) => Math.abs(s.deltaY)))
    );
    const maxDx = Math.max(
      0,
      ...layoutShifts.flatMap((ls) => ls.sources.map((s) => Math.abs(s.deltaX)))
    );

    defects.push({
      id: `cls:mid-transition:${shiftedSelectors[0] ?? 'document'}`,
      code: 'LAYOUT_SHIFT_MID_TRANSITION',
      category: 'performance',
      severity: clsMidTransition >= 0.05 ? 'critical' : 'warning',
      title: `Mid-transition layout shift (CLS ${clsMidTransition})`,
      message: `Interactive transition shifted ${shiftedSelectors.length || 'surrounding'} element(s) (${shiftedSelectors.join(', ') || 'document'}) by up to Δx=${maxDx}px, Δy=${maxDy}px (cumulative shift ${clsMidTransition}).`,
      selector: shiftedSelectors[0],
      measured: {
        clsMidTransition,
        clsStandard: clsTotal,
        shiftEvents: layoutShifts.length,
        maxDeltaX: maxDx,
        maxDeltaY: maxDy,
      },
      expected: {
        clsMidTransition: 0,
      },
      timestampMs: peakShift?.timestampMs,
      fixHint:
        `Reserve space before the transition or move entering UI (${shiftedSelectors[0] ? `pushing '${shiftedSelectors[0]}'` : 'drawers/banners/toasts'}) onto an overlay layer ('position: fixed' or 'position: absolute') animated with 'transform' so sibling elements never reflow.`,
    });
  }

  // 6. LAYOUT_THRASHING
  if (cdpMetrics.layoutCountDelta > thresholds.maxLayoutCount) {
    defects.push({
      id: 'cdp:layout-thrashing',
      code: 'LAYOUT_THRASHING',
      category: 'performance',
      severity: cdpMetrics.layoutCountDelta > thresholds.maxLayoutCount * 2 ? 'critical' : 'warning',
      title: `Excessive layout thrashing (${cdpMetrics.layoutCountDelta} reflows)`,
      message: `Chromium executed ${cdpMetrics.layoutCountDelta} Layout passes (${round2(cdpMetrics.layoutDurationMs)}ms) and ${cdpMetrics.recalcStyleCountDelta} Style Recalculations during this single interaction.`,
      measured: {
        layoutCountDelta: cdpMetrics.layoutCountDelta,
        layoutDurationMs: round2(cdpMetrics.layoutDurationMs),
        recalcStyleCountDelta: cdpMetrics.recalcStyleCountDelta,
      },
      expected: {
        maxLayoutCountDelta: thresholds.maxLayoutCount,
      },
      fixHint:
        `Stop reading layout geometry (offsetWidth, offsetHeight, scrollTop, getBoundingClientRect) interleaved with style writes inside animation ticks, and replace layout-mutating CSS transitions with GPU 'transform' + 'opacity'.`,
    });
  }

  // =========================================================================
  // FEEL & TASTE ENGINE DETECTORS
  // =========================================================================

  // 7. DURATION_MISMATCH (explicit expectation OR sluggish UI pacing)
  const seenDuration = new Set<string>();
  for (const anim of animations) {
    if (anim.iterations === 'infinite') continue;
    if (anim.durationMs <= 0) continue;
    const roundedDur = Math.round(anim.durationMs / 10) * 10;

    if (thresholds.expectedDurationMs !== undefined) {
      const diff = Math.abs(anim.durationMs - thresholds.expectedDurationMs);
      if (diff > thresholds.durationToleranceMs) {
        const key = `${anim.targetSelector}|expected|${roundedDur}`;
        if (seenDuration.has(key)) continue;
        seenDuration.add(key);
        defects.push({
          id: `duration-mismatch:${anim.targetSelector}:${roundedDur}`,
          code: 'DURATION_MISMATCH',
          category: 'taste',
          severity: 'warning',
          title: `Duration mismatch (${anim.durationMs}ms vs expected ${thresholds.expectedDurationMs}ms)`,
          message: `'${anim.targetSelector}' (${anim.name}) ran for ${anim.durationMs}ms, outside the expected ${thresholds.expectedDurationMs}ms ± ${thresholds.durationToleranceMs}ms.`,
          selector: anim.targetSelector,
          property: anim.properties.join(', '),
          measured: { durationMs: anim.durationMs },
          expected: { durationMs: thresholds.expectedDurationMs, toleranceMs: thresholds.durationToleranceMs },
          timestampMs: anim.startTimeMs,
          fixHint: `Set transition/animation duration on '${anim.targetSelector}' to '${thresholds.expectedDurationMs}ms'.`,
        });
      }
    } else if (anim.durationMs > thresholds.maxRecommendedDurationMs) {
      const key = `${anim.targetSelector}|sluggish|${roundedDur}`;
      if (seenDuration.has(key)) continue;
      seenDuration.add(key);
      defects.push({
        id: `duration-sluggish:${anim.targetSelector}:${roundedDur}`,
        code: 'DURATION_MISMATCH',
        category: 'taste',
        severity: 'warning',
        title: `Sluggish UI transition (${anim.durationMs}ms on ${anim.targetSelector})`,
        message: `'${anim.targetSelector}' transitions over ${anim.durationMs}ms, exceeding the ${thresholds.maxRecommendedDurationMs}ms responsiveness ceiling for interactive controls.`,
        selector: anim.targetSelector,
        property: anim.properties.join(', '),
        measured: { durationMs: anim.durationMs },
        expected: { maxRecommendedDurationMs: thresholds.maxRecommendedDurationMs, idealRange: '180ms-320ms' },
        timestampMs: anim.startTimeMs,
        fixHint: `Tighten transition duration on '${anim.targetSelector}' to 200ms–300ms (e.g., 'transition-duration: 240ms') so the interface feels crisp and immediate.`,
      });
    }
  }

  // 8. ROBOTIC_DEFAULT_MOTION & EASING_MISMATCH
  //    Catches: explicit easing mismatch, mechanical `linear`, generic browser-default `ease` on spatial panels, and abrupt 0ms pop-ins
  const seenEasing = new Set<string>();
  for (const anim of animations) {
    if (anim.iterations === 'infinite') continue;
    if (anim.type === 'js-style') continue;
    const norm = normalizeEasing(anim.easing);
    const isSpatial = anim.properties.some((p) => SPATIAL_PROPERTIES.has(p.toLowerCase()));

    if (thresholds.expectedEasing) {
      const exp = normalizeEasing(thresholds.expectedEasing);
      if (norm !== exp) {
        const key = `${anim.targetSelector}|expected-easing`;
        if (seenEasing.has(key)) continue;
        seenEasing.add(key);
        defects.push({
          id: `easing-mismatch:${anim.targetSelector}:${anim.name}`,
          code: 'EASING_MISMATCH',
          category: 'taste',
          severity: 'warning',
          title: `Easing mismatch ('${norm}' vs '${exp}')`,
          message: `'${anim.targetSelector}' used '${anim.easing}', which does not match expected easing '${thresholds.expectedEasing}'.`,
          selector: anim.targetSelector,
          property: anim.properties.join(', '),
          measured: { easing: anim.easing },
          expected: { easing: thresholds.expectedEasing },
          timestampMs: anim.startTimeMs,
          fixHint: `Update transition-timing-function on '${anim.targetSelector}' to '${thresholds.expectedEasing}'.`,
        });
      }
    } else if (
      isSpatial &&
      anim.durationMs >= 150 &&
      anim.timelineType !== 'scroll' &&
      anim.timelineType !== 'view' &&
      // Linear between many keyframes is a curve written out point by point, not constant speed.
      ((norm === 'linear' && (anim.keyframeCount ?? 0) < 8) || norm === 'ease')
    ) {
      const key = `${anim.targetSelector}|robotic-${norm}`;
      if (seenEasing.has(key)) continue;
      seenEasing.add(key);
      defects.push({
        id: `robotic-easing:${norm}:${anim.targetSelector}`,
        code: 'ROBOTIC_DEFAULT_MOTION',
        category: 'taste',
        severity: 'warning',
        title:
          norm === 'linear'
            ? `Robotic 'linear' easing on '${anim.targetSelector}'`
            : `Generic default CSS 'ease' on '${anim.targetSelector}'`,
        message:
          norm === 'linear'
            ? `'${anim.targetSelector}' animates '${anim.properties.join(', ')}' with constant-velocity 'linear' easing over ${anim.durationMs}ms, which feels mechanical.`
            : `'${anim.targetSelector}' uses generic browser-default 'ease' on spatial motion (${anim.durationMs}ms), which lacks intentional deceleration.`,
        selector: anim.targetSelector,
        property: anim.properties.join(', '),
        measured: { easing: norm, durationMs: anim.durationMs },
        expected: { easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
        timestampMs: anim.startTimeMs,
        fixHint:
          `Replace '${norm}' on '${anim.targetSelector}' with a crafted exponential ease-out curve such as 'cubic-bezier(0.16, 1, 0.3, 1)' for entrances and 'cubic-bezier(0.4, 0, 1, 1)' for exits.`,
      });
    }
  }

  // 8b. Abrupt 0ms pop-ins (notable UI surfaces appearing with zero transition)
  for (const vis of raw.visibilityTransitions ?? []) {
    if (vis.direction !== 'appear' || vis.hadAnimation) continue;
    if (vis.width < 80 || vis.height < 28) continue;
    defects.push({
      id: `robotic-pop:0ms:${vis.selector}`,
      code: 'ROBOTIC_DEFAULT_MOTION',
      category: 'taste',
      severity: 'warning',
      title: `Abrupt 0ms pop-in on '${vis.selector}'`,
      message: `'${vis.selector}' (${vis.width}×${vis.height}px) appeared instantaneously in 0ms with no entrance transition or opacity/transform glide.`,
      selector: vis.selector,
      measured: { durationMs: 0, width: vis.width, height: vis.height },
      expected: { durationMs: '160-240ms', properties: 'transform, opacity' },
      fixHint:
        `Give '${vis.selector}' a subtle entrance transition (e.g., 'opacity: 0 → 1' + 'transform: translate3d(0, 6px, 0) → translate3d(0, 0, 0)' over '180ms cubic-bezier(0.16, 1, 0.3, 1)', using '@starting-style' if toggling 'display').`,
    });
  }

  // 9. UNCOORDINATED_STAGGER
  defects.push(...detectUncoordinatedStaggers(animations));

  // 10. MISSING_EXIT_TRANSITION
  if (exitCheck?.checked && !exitCheck.passed && exitCheck.abruptDisappearances.length > 0) {
    for (const item of exitCheck.abruptDisappearances) {
      defects.push({
        id: `missing-exit:${item.selector}`,
        code: 'MISSING_EXIT_TRANSITION',
        category: 'taste',
        severity: 'warning',
        title: `Missing exit transition on '${item.selector}'`,
        message: `'${item.selector}' animated in (${item.enteredWithDurationMs}ms) but vanished abruptly in 0ms on close/dismiss without an exit animation.`,
        selector: item.selector,
        measured: {
          enterDurationMs: item.enteredWithDurationMs,
          exitDurationMs: 0,
        },
        expected: {
          exitDurationMs: '140-200ms',
          exitEasing: 'cubic-bezier(0.4, 0, 1, 1)',
        },
        fixHint:
          `Keep '${item.selector}' mounted during exit (or use CSS 'transition-behavior: allow-discrete' + '@starting-style') and animate out faster than entrance (e.g., '180ms cubic-bezier(0.4, 0, 1, 1)' on 'transform' and 'opacity').`,
      });
    }
  }

  // 11. MISSING_REDUCED_MOTION
  if (reducedMotion?.checked && !reducedMotion.passed && reducedMotion.activeSpatialAnimations.length > 0) {
    const first = reducedMotion.activeSpatialAnimations[0];
    defects.push({
      id: `reduced-motion:${first.targetSelector}`,
      code: 'MISSING_REDUCED_MOTION',
      category: 'taste',
      severity: 'warning',
      title: `Ignores prefers-reduced-motion: reduce`,
      message: `${reducedMotion.activeSpatialAnimations.length} spatial animation(s) (e.g. '${first.targetSelector}' animating '${first.properties.join(', ')}' for ${first.durationMs}ms) still play under 'prefers-reduced-motion: reduce'.`,
      selector: first.targetSelector,
      measured: {
        activeSpatialAnimationsUnderReduce: reducedMotion.activeSpatialAnimations.length,
        sampleDurationMs: first.durationMs,
      },
      expected: {
        activeSpatialAnimationsUnderReduce: 0,
      },
      fixHint:
        `Opt into spatial motion inside '@media (prefers-reduced-motion: no-preference)' or dampen spatial travel inside '@media (prefers-reduced-motion: reduce)' (e.g., short opacity fade only, keeping the final state visible).`,
    });
  }

  // 12. NON_INTERRUPTIBLE_TRANSITION (Guideline INT-003)
  if (interruptibility?.tested && interruptibility.interruptible === false) {
    const sel = interruptibilityTargetSelector ?? animations[0]?.targetSelector ?? 'document';
    defects.push({
      id: `interruptibility:${sel}`,
      code: 'NON_INTERRUPTIBLE_TRANSITION',
      category: 'interaction',
      severity: interruptibility.finalVisualMatchesAppState === false ? 'critical' : 'warning',
      title: `Non-interruptible transition on '${sel}' (INT-003)`,
      message:
        interruptibility.notes ??
        `'${sel}' failed mid-flight interruption at ${interruptibility.interruptDelayMs ?? 0}ms.`,
      selector: sel,
      measured: {
        interruptDelayMs: interruptibility.interruptDelayMs ?? 0,
        inputIgnoredDuringMotion: Boolean(interruptibility.inputIgnoredDuringMotion),
        visualJumpPx: interruptibility.visualJumpPx ?? 0,
        retargetedFromCurrentState: Boolean(interruptibility.retargetedFromCurrentState),
        finalVisualMatchesAppState: Boolean(interruptibility.finalVisualMatchesAppState),
        cancelEventsObserved: interruptibility.cancelEventsObserved,
      },
      expected: {
        inputIgnoredDuringMotion: false,
        maxVisualJumpPx: 32,
        finalVisualMatchesAppState: true,
      },
      fixHint:
        `Remove mid-flight input locks and one-way @keyframes on '${sel}'. Use reversible CSS transitions (transform/opacity) or WAAPI Animation.reverse() so interrupting mid-transition reverses smoothly from the current visual position and converges with application state.`,
    });
  }

  // Attach authoritative documentation reference + versioned ruleId + element bounding rect to every defect
  const rectBySelector = new Map<string, { x: number; y: number; width: number; height: number }>();
  for (const a of animations) {
    if (a.rect && a.rect.width > 0 && a.rect.height > 0) {
      rectBySelector.set(a.targetSelector, a.rect);
    }
  }
  for (const v of raw.visibilityTransitions ?? []) {
    if (v.rect && v.rect.width > 0 && v.rect.height > 0 && !rectBySelector.has(v.selector)) {
      rectBySelector.set(v.selector, v.rect);
    }
  }
  for (const ls of layoutShifts) {
    for (const s of ls.sources) {
      if (s.currRect.width > 0 && s.currRect.height > 0 && !rectBySelector.has(s.selector)) {
        rectBySelector.set(s.selector, s.currRect);
      }
    }
  }

  for (const d of defects) {
    if (!d.standardRef) {
      d.standardRef = STANDARD_REFERENCES[d.code];
    }
    if (!d.ruleId) {
      const mapped = getRuleIdForDefectCode(d.code);
      if (mapped) {
        d.ruleId = mapped.ruleId;
        d.ruleVersion = mapped.ruleVersion;
      }
    }
    if (!d.rect && d.selector) {
      d.rect = rectBySelector.get(d.selector);
    }
  }

  // Sort defects: critical first, then performance before interaction/accessibility/taste within same severity
  const sevRank = { critical: 0, warning: 1, info: 2 };
  const catRank: Record<string, number> = { performance: 0, accessibility: 1, interaction: 2, taste: 3 };
  defects.sort((a, b) => {
    if (sevRank[a.severity] !== sevRank[b.severity]) return sevRank[a.severity] - sevRank[b.severity];
    return (catRank[a.category] ?? 4) - (catRank[b.category] ?? 4);
  });

  // Compute Performance Score, Taste Score, and Overall Score
  const criticalCount = defects.filter((d) => d.severity === 'critical').length;
  const warningCount = defects.filter((d) => d.severity === 'warning').length;
  const performanceDefectCount = defects.filter((d) => d.category === 'performance').length;
  const tasteDefectCount = defects.filter((d) => d.category === 'taste').length;

  let perfPenalty = 0;
  let tastePenalty = 0;

  for (const d of defects) {
    if (d.category === 'performance') {
      if (d.code === 'NON_COMPOSITED_ANIMATION') perfPenalty += d.severity === 'critical' ? 20 : 10;
      else if (d.code === 'FRAME_DROP') perfPenalty += d.severity === 'critical' ? 26 : 14;
      else if (d.code === 'LAYOUT_SHIFT_MID_TRANSITION') perfPenalty += d.severity === 'critical' ? 26 : 14;
      else if (d.code === 'LAYOUT_THRASHING') perfPenalty += d.severity === 'critical' ? 18 : 10;
    } else {
      if (d.code === 'ROBOTIC_DEFAULT_MOTION') tastePenalty += 14;
      else if (d.code === 'MISSING_EXIT_TRANSITION') tastePenalty += 18;
      else if (d.code === 'UNCOORDINATED_STAGGER') tastePenalty += 18;
      else if (d.code === 'DURATION_MISMATCH') tastePenalty += 10;
      else if (d.code === 'EASING_MISMATCH') tastePenalty += 12;
      else if (d.code === 'MISSING_REDUCED_MOTION') tastePenalty += 12;
      else if (d.code === 'NON_INTERRUPTIBLE_TRANSITION') tastePenalty += 18;
    }
  }

  const performanceScore = Math.max(0, Math.min(100, Math.round(100 - perfPenalty)));
  const tasteScore = Math.max(0, Math.min(100, Math.round(100 - tastePenalty)));
  const score = Math.round(performanceScore * 0.55 + tasteScore * 0.45);

  const nonCompositedAnimations = animations.filter(
    (a) => a.layoutProperties.length > 0 || a.paintProperties.length > 0
  ).length;
  const compositorRatioPct = animations.length > 0
    ? round2(((animations.length - nonCompositedAnimations) / animations.length) * 100)
    : 100;

  const summary: InspectionSummary = {
    score,
    performanceScore,
    tasteScore,
    grade: gradeForScore(score),
    passed: criticalCount === 0 && warningCount === 0,
    totalFrames,
    overBudgetFrames,
    droppedFrames,
    severeJankFrames,
    avgFps,
    avgFrameDeltaMs,
    p95FrameDeltaMs,
    maxFrameDeltaMs,
    clsTotal,
    clsMidTransition,
    layoutCountDelta: cdpMetrics.layoutCountDelta,
    recalcStyleCountDelta: cdpMetrics.recalcStyleCountDelta,
    animationsTracked: animations.length,
    nonCompositedAnimations,
    compositorRatioPct,
    defectCount: defects.length,
    performanceDefectCount,
    tasteDefectCount,
    criticalCount,
    warningCount,
  };

  return {
    frames,
    animations,
    layoutShifts,
    longTasks,
    defects,
    summary,
  };
}
