import { z } from 'zod';
import type {
  ActionStep,
  AnimationRecord,
  CdpMetrics,
  InspectionResult,
  MotionTokenSpec,
  TrajectoryRecord,
  TrajectorySample,
  Viewport,
} from './types.js';

/**
 * Canonical, portable, versioned MotionSpec (v1.0.0)
 *
 * Shared contract across:
 *  - Browser instrumentation (Playwright / CDP / WAAPI / CSSOM / sampling)
 *  - Deterministic & contextual motion auditing
 *  - Authorized motion extraction & independent recreation
 *  - Visual comparison previews (explicitly tagged simulated vs. verified)
 *  - Agent prompts, MCP tools, and automated fidelity evaluation
 *
 * Design invariants:
 *  1. Strictly separates directly `measured` parameters from `inferred` / `estimated` parameters.
 *  2. Never fabricates missing motion data; records explicit `unknownParameters` and `limitations`.
 *  3. Engine-agnostic core with optional implementation adapters (CSS, WAAPI, Framer Motion / Motion).
 *  4. Carries provenance & licensing boundaries so references are recreated cleanly without copying protected assets.
 */

export const MOTION_SPEC_VERSION = '1.0.0' as const;

export const ObservationSourceSchema = z.enum([
  'measured-waapi',
  'measured-cssom',
  'measured-cdp',
  'measured-dom-sampling',
  'measured-event',
  'inferred-curve-fit',
  'inferred-heuristic',
  'unknown',
]);

export type ObservationSource = z.infer<typeof ObservationSourceSchema>;

export const MotionIntentSchema = z.enum([
  'interaction-feedback',
  'state-change',
  'spatial-continuity',
  'attention-guidance',
  'navigation',
  'progressive-disclosure',
  'loading-progress',
  'decorative-editorial',
  'unknown',
]);

export type MotionIntent = z.infer<typeof MotionIntentSchema>;

export const CoordinateSpaceSchema = z.enum([
  'element-local',
  'offset-parent',
  'viewport',
  'scroll-container',
  'document',
  'unknown',
]);

export const MotionTriggerSchema = z.object({
  type: z.enum([
    'click',
    'hover',
    'focus',
    'keyboard',
    'scroll',
    'gesture-drag',
    'page-load',
    'state-change',
    'route-navigation',
    'timer-auto',
    'unknown',
  ]),
  sourceSelector: z.string().optional(),
  eventSequence: z.array(z.string()).default([]),
  reversible: z.boolean().optional(),
});

export type MotionTrigger = z.infer<typeof MotionTriggerSchema>;

export const EasingSpecSchema = z.object({
  kind: z.enum(['cubic-bezier', 'linear', 'linear-stops', 'steps', 'spring', 'keyword', 'unknown']),
  cssValue: z.string(),
  cubicBezier: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional(),
  source: ObservationSourceSchema,
  confidence: z.number().min(0).max(1),
});

export type EasingSpec = z.infer<typeof EasingSpecSchema>;

export const SpringSpecSchema = z.object({
  stiffness: z.number().positive(),
  damping: z.number().positive(),
  mass: z.number().positive().default(1),
  dampingRatio: z.number().positive(),
  estimatedSettlingMs: z.number().nonnegative(),
  overshootPct: z.number().nonnegative(),
  fitRmse: z.number().nonnegative().optional(),
  fitSampleCount: z.number().int().nonnegative().optional(),
  source: ObservationSourceSchema,
  confidence: z.number().min(0).max(1),
});

export type SpringSpec = z.infer<typeof SpringSpecSchema>;

export const KeyframeStopSchema = z.object({
  offset: z.number().min(0).max(1).nullable(),
  properties: z.record(z.string(), z.string()),
  easing: z.string().optional(),
  source: ObservationSourceSchema,
});

export const ScrollGestureDependencySchema = z.object({
  kind: z.enum(['scroll-timeline', 'view-timeline', 'scroll-listener-inferred', 'pointer-gesture']),
  axis: z.enum(['block', 'inline', 'x', 'y', 'unknown']).default('block'),
  timelineName: z.string().optional(),
  rangeStart: z.string().optional(),
  rangeEnd: z.string().optional(),
  source: ObservationSourceSchema,
});

export const InterruptibilityEvidenceSchema = z.object({
  tested: z.boolean(),
  interruptible: z.boolean().nullable(),
  interruptAtProgress: z.number().min(0).max(1).optional(),
  interruptDelayMs: z.number().nonnegative().optional(),
  inputIgnoredDuringMotion: z.boolean().optional(),
  visualJumpPx: z.number().nonnegative().optional(),
  retargetedFromCurrentState: z.boolean().optional(),
  finalVisualMatchesAppState: z.boolean().optional(),
  cancelEventsObserved: z.number().int().nonnegative().default(0),
  positionBeforeInterrupt: z.object({ x: z.number(), y: z.number(), opacity: z.number() }).optional(),
  positionAfterInterruptTick: z.object({ x: z.number(), y: z.number(), opacity: z.number() }).optional(),
  finalVisualState: z.enum(['open', 'closed', 'intermediate', 'unknown']).optional(),
  finalAppState: z.enum(['open', 'closed', 'unknown']).optional(),
  notes: z.string().optional(),
});

export type InterruptibilityEvidence = z.infer<typeof InterruptibilityEvidenceSchema>;

export const ReducedMotionVariantSchema = z.object({
  tested: z.boolean(),
  honored: z.boolean().nullable(),
  strategy: z.enum(['instant', 'opacity-fade', 'reduced-distance', 'unchanged', 'unknown']),
  activeSpatialAnimations: z.number().int().nonnegative().default(0),
  observedDurationMs: z.number().nonnegative().optional(),
});

export const ResponsiveVariantSchema = z.object({
  viewport: z.object({ width: z.number().int().positive(), height: z.number().int().positive() }),
  mediaQuery: z.string().optional(),
  durationMs: z.number().nonnegative().optional(),
  properties: z.array(z.string()).default([]),
});

export const MotionElementTrackSchema = z.object({
  id: z.string(),
  semanticRole: z.string().optional(),
  intent: MotionIntentSchema.default('unknown'),
  target: z.object({
    selector: z.string(),
    parentSelector: z.string().nullable(),
    pseudoElement: z.string().nullable().default(null),
    tagName: z.string().optional(),
    ariaRole: z.string().optional(),
    relationships: z
      .array(
        z.object({
          kind: z.enum(['trigger', 'sibling-group', 'shared-element', 'backdrop', 'container']),
          selector: z.string(),
        })
      )
      .default([]),
  }),
  trigger: MotionTriggerSchema,
  technology: z.enum([
    'css-transition',
    'css-animation',
    'waapi',
    'view-transition',
    'scroll-driven',
    'js-style',
    'canvas-webgl-opaque',
    'unknown',
  ]),
  properties: z.object({
    all: z.array(z.string()),
    composited: z.array(z.string()),
    layout: z.array(z.string()),
    paint: z.array(z.string()),
  }),
  states: z.object({
    initial: z.record(z.string(), z.string()).optional(),
    intermediate: z.array(KeyframeStopSchema).default([]),
    final: z.record(z.string(), z.string()).optional(),
  }),
  timing: z.object({
    durationMs: z.number().nonnegative().nullable(),
    delayMs: z.number().default(0),
    iterations: z.union([z.number().nonnegative(), z.literal('infinite')]).default(1),
    startOffsetMs: z.number().nonnegative().default(0),
    endOffsetMs: z.number().nonnegative().nullable(),
    source: ObservationSourceSchema,
  }),
  easing: EasingSpecSchema,
  spring: SpringSpecSchema.optional(),
  spatial: z.object({
    transformOrigin: z.string().optional(),
    coordinateSpace: CoordinateSpaceSchema.default('unknown'),
    boundingBoxStart: z
      .object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() })
      .optional(),
    boundingBoxEnd: z
      .object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() })
      .optional(),
  }),
  dependencies: z.array(ScrollGestureDependencySchema).default([]),
  interruptibility: InterruptibilityEvidenceSchema.optional(),
  reducedMotion: ReducedMotionVariantSchema.optional(),
  responsiveVariants: z.array(ResponsiveVariantSchema).default([]),
  trajectory: z
    .object({
      sampleCount: z.number().int().nonnegative(),
      source: ObservationSourceSchema,
      samples: z.array(
        z.object({
          tMs: z.number(),
          tx: z.number(),
          ty: z.number(),
          scaleX: z.number(),
          scaleY: z.number(),
          opacity: z.number(),
        })
      ),
    })
    .optional(),
  extraction: z.object({
    method: ObservationSourceSchema,
    confidence: z.number().min(0).max(1),
    measuredFields: z.array(z.string()),
    inferredFields: z.array(z.string()),
    unknownFields: z.array(z.string()),
  }),
});

export type MotionElementTrack = z.infer<typeof MotionElementTrackSchema>;

export const ChoreographyGroupSchema = z.object({
  id: z.string(),
  parentSelector: z.string(),
  memberTrackIds: z.array(z.string()),
  pattern: z.enum(['stagger', 'sequence', 'parallel', 'orchestrated', 'uncoordinated']),
  stepDelayMs: z.number().nonnegative().nullable(),
  minGapMs: z.number().nonnegative().optional(),
  maxGapMs: z.number().nonnegative().optional(),
  totalCascadeMs: z.number().nonnegative().optional(),
  uniformityPct: z.number().min(0).max(100).optional(),
  source: ObservationSourceSchema,
});

export const OpaqueSurfaceSchema = z.object({
  selector: z.string(),
  kind: z.enum(['canvas-2d', 'webgl', 'webgpu', 'svg-smil', 'video', 'lottie-inferred', 'cross-origin-iframe']),
  width: z.number().nonnegative(),
  height: z.number().nonnegative(),
  limitation: z.string(),
});

export type OpaqueSurface = z.infer<typeof OpaqueSurfaceSchema>;

export const MotionSpecSchema = z.object({
  schemaVersion: z.literal(MOTION_SPEC_VERSION),
  specId: z.string(),
  createdAt: z.string(),
  verificationState: z.enum(['observed-live', 'simulated-preview', 'verified-implementation']),
  provenance: z.object({
    sourceUrl: z.string(),
    pageTitle: z.string().default(''),
    captureMode: z.enum(['audit', 'extract', 'compare', 'benchmark']),
    authorizedReference: z.boolean().default(true),
    licensingNote: z
      .string()
      .default(
        'Parameters describe observable timing and kinematic behavior for independent clean-room implementation. Do not copy proprietary assets, source code, or brand layouts.'
      ),
    viewport: z.object({ width: z.number().int().positive(), height: z.number().int().positive() }),
    actionsExecuted: z.array(z.unknown()).default([]),
    captureWindowMs: z.number().positive(),
    browserEngine: z.string().default('chromium-playwright'),
  }),
  tracks: z.array(MotionElementTrackSchema),
  choreography: z.array(ChoreographyGroupSchema).default([]),
  runtimeEvidence: z.object({
    avgFps: z.number().nonnegative().optional(),
    droppedFrames: z.number().int().nonnegative().optional(),
    maxFrameDeltaMs: z.number().nonnegative().optional(),
    clsMidTransition: z.number().nonnegative().optional(),
    layoutCountDelta: z.number().int().nonnegative().optional(),
    longTaskCount: z.number().int().nonnegative().optional(),
    reducedMotionChecked: z.boolean().default(false),
    reducedMotionPassed: z.boolean().nullable().default(null),
    exitChecked: z.boolean().default(false),
    exitPassed: z.boolean().nullable().default(null),
    interruptibilityChecked: z.boolean().default(false),
    interruptibilityPassed: z.boolean().nullable().default(null),
  }),
  extractionSummary: z.object({
    overallConfidence: z.number().min(0).max(1),
    observableTrackCount: z.number().int().nonnegative(),
    opaqueSurfaces: z.array(OpaqueSurfaceSchema).default([]),
    unknownParameters: z.array(z.string()).default([]),
    limitations: z.array(z.string()).default([]),
  }),
});

export type MotionSpec = z.infer<typeof MotionSpecSchema>;

/* ============================================================================
 * ADAPTERS: Convert existing Inspection / Extraction telemetry -> MotionSpec
 * ========================================================================== */

function parseBezier(easing: string): [number, number, number, number] | undefined {
  const clean = easing.trim().toLowerCase().replace(/\s+/g, ' ');
  if (clean === 'linear') return [0, 0, 1, 1];
  if (clean === 'ease') return [0.25, 0.1, 0.25, 1];
  if (clean === 'ease-in') return [0.42, 0, 1, 1];
  if (clean === 'ease-out') return [0, 0, 0.58, 1];
  if (clean === 'ease-in-out') return [0.42, 0, 0.58, 1];
  const m = clean.match(/cubic-bezier\(\s*([\d.-]+)\s*,\s*([\d.-]+)\s*,\s*([\d.-]+)\s*,\s*([\d.-]+)\s*\)/);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  return undefined;
}

function classifyEasingKind(easing: string): EasingSpec['kind'] {
  const clean = easing.trim().toLowerCase();
  if (clean === 'linear') return 'linear';
  if (clean.startsWith('linear(')) return 'linear-stops';
  if (clean.startsWith('cubic-bezier(')) return 'cubic-bezier';
  if (clean.startsWith('steps(')) return 'steps';
  if (clean === 'js-driven') return 'unknown';
  if (['ease', 'ease-in', 'ease-out', 'ease-in-out'].includes(clean)) return 'keyword';
  return 'unknown';
}

function inferIntent(anim: AnimationRecord): MotionIntent {
  const sel = anim.targetSelector.toLowerCase();
  if (anim.iterations === 'infinite') return 'loading-progress';
  if (/drawer|modal|dialog|sheet|popover|dropdown|menu|accordion|panel/.test(sel)) {
    return 'progressive-disclosure';
  }
  if (/toast|banner|alert|badge|callout|tooltip|notification/.test(sel)) {
    return 'attention-guidance';
  }
  if (/btn|button|switch|toggle|checkbox|tab/.test(sel)) {
    return 'interaction-feedback';
  }
  if (/nav|route|page|view/.test(sel)) {
    return 'navigation';
  }
  return 'state-change';
}

function triggerTypeFromActions(actions: ActionStep[]): MotionTrigger['type'] {
  const first = actions[0];
  if (!first) return 'page-load';
  if (first.type === 'click') return 'click';
  if (first.type === 'hover') return 'hover';
  if (first.type === 'focus') return 'focus';
  if (first.type === 'press') return 'keyboard';
  if (first.type === 'scroll') return 'scroll';
  return 'state-change';
}

export function buildMotionSpecFromInspection(params: {
  inspection: InspectionResult;
  trajectories?: TrajectoryRecord[];
  opaqueSurfaces?: OpaqueSurface[];
  interruptibilityBySelector?: Map<string, InterruptibilityEvidence>;
  transformOriginBySelector?: Map<string, string>;
  verificationState?: MotionSpec['verificationState'];
}): MotionSpec {
  const {
    inspection,
    trajectories = [],
    opaqueSurfaces = [],
    interruptibilityBySelector,
    transformOriginBySelector,
    verificationState = 'observed-live',
  } = params;

  const trajBySel = new Map(trajectories.map((t) => [t.selector, t]));
  const triggerType = triggerTypeFromActions(inspection.meta.actions);
  const triggerSel = inspection.meta.actions[0]?.selector;

  const tracks: MotionElementTrack[] = inspection.animations.map((anim) => {
    const isNative = anim.type !== 'js-style';
    const method: ObservationSource = isNative ? 'measured-waapi' : 'measured-dom-sampling';
    const bezier = parseBezier(anim.easing);
    const easingKind = classifyEasingKind(anim.easing);
    const traj = trajBySel.get(anim.targetSelector);
    const interruptibility = interruptibilityBySelector?.get(anim.targetSelector);
    const transformOrigin = transformOriginBySelector?.get(anim.targetSelector);

    const measuredFields = ['properties', 'startOffsetMs', 'endOffsetMs'];
    const inferredFields: string[] = ['intent'];
    const unknownFields: string[] = [];

    if (isNative) {
      measuredFields.push('timing.durationMs', 'timing.delayMs', 'easing.cssValue');
    } else {
      inferredFields.push('timing.durationMs');
      unknownFields.push('easing.exactFormula');
    }
    if (transformOrigin) measuredFields.push('spatial.transformOrigin');
    else unknownFields.push('spatial.transformOrigin');

    if (traj && traj.samples.length >= 4) {
      measuredFields.push('trajectory.samples');
    }
    if (!interruptibility?.tested) {
      unknownFields.push('interruptibility');
    }

    const confidence = isNative ? (traj ? 0.96 : 0.9) : traj && traj.samples.length >= 8 ? 0.68 : 0.45;

    return {
      id: anim.id,
      intent: inferIntent(anim),
      target: {
        selector: anim.targetSelector,
        parentSelector: anim.parentSelector,
        pseudoElement: anim.pseudoElement,
        relationships: triggerSel
          ? [{ kind: 'trigger', selector: triggerSel }]
          : [],
      },
      trigger: {
        type: triggerType,
        sourceSelector: triggerSel,
        eventSequence: inspection.meta.actions.map((a) => `${a.type}:${a.selector ?? a.key ?? ''}`),
        reversible: Boolean(inspection.meta.closeActions?.length),
      },
      technology: anim.type,
      properties: {
        all: anim.properties,
        composited: anim.compositedProperties,
        layout: anim.layoutProperties,
        paint: anim.paintProperties,
      },
      states: {
        initial: anim.fromValues,
        intermediate: [],
        final: anim.toValues,
      },
      timing: {
        durationMs: anim.durationMs,
        delayMs: anim.delayMs,
        iterations: anim.iterations,
        startOffsetMs: anim.startTimeMs,
        endOffsetMs: anim.endTimeMs,
        source: method,
      },
      easing: {
        kind: easingKind,
        cssValue: anim.easing,
        cubicBezier: bezier,
        source: isNative ? 'measured-waapi' : 'unknown',
        confidence: isNative ? 0.98 : 0.2,
      },
      spatial: {
        transformOrigin,
        coordinateSpace: 'viewport',
        boundingBoxEnd: anim.rect,
      },
      dependencies: [],
      interruptibility,
      reducedMotion: inspection.reducedMotion?.checked
        ? {
            tested: true,
            honored: !inspection.reducedMotion.activeSpatialAnimations.some(
              (a) => a.targetSelector === anim.targetSelector
            ),
            strategy: inspection.reducedMotion.activeSpatialAnimations.some(
              (a) => a.targetSelector === anim.targetSelector
            )
              ? 'unchanged'
              : 'opacity-fade',
            activeSpatialAnimations: inspection.reducedMotion.activeSpatialAnimations.filter(
              (a) => a.targetSelector === anim.targetSelector
            ).length,
          }
        : undefined,
      responsiveVariants: [],
      trajectory: traj
        ? {
            sampleCount: traj.samples.length,
            source: 'measured-dom-sampling',
            samples: traj.samples,
          }
        : undefined,
      extraction: {
        method,
        confidence,
        measuredFields,
        inferredFields,
        unknownFields,
      },
    };
  });

  const limitations: string[] = [];
  const unknownParameters: string[] = [];

  if (opaqueSurfaces.length > 0) {
    limitations.push(
      `Detected ${opaqueSurfaces.length} opaque rendering surface(s) (${opaqueSurfaces.map((o) => o.kind).join(', ')}) whose internal motion parameters cannot be inspected via DOM/WAAPI.`
    );
    unknownParameters.push('opaque-surface-internal-keyframes');
  }
  if (!inspection.reducedMotion?.checked) {
    unknownParameters.push('reduced-motion-variant');
  }
  if (!interruptibilityBySelector || interruptibilityBySelector.size === 0) {
    unknownParameters.push('interruptibility-behavior');
  }
  if (tracks.some((t) => t.technology === 'js-style')) {
    limitations.push(
      'One or more animations are JS-driven inline style updates; easing/spring parameters require trajectory sampling and curve fitting and carry estimation uncertainty.'
    );
  }

  const avgTrackConf =
    tracks.length > 0
      ? tracks.reduce((acc, t) => acc + t.extraction.confidence, 0) / tracks.length
      : opaqueSurfaces.length > 0
        ? 0.15
        : 0.5;

  const overallConfidence = Math.round(
    Math.max(0.05, Math.min(1, opaqueSurfaces.length > 0 && tracks.length === 0 ? 0.15 : avgTrackConf)) * 100
  ) / 100;

  const interruptValues = interruptibilityBySelector
    ? Array.from(interruptibilityBySelector.values()).filter((v) => v.tested)
    : [];

  return MotionSpecSchema.parse({
    schemaVersion: MOTION_SPEC_VERSION,
    specId: `mspec-${Date.now()}`,
    createdAt: inspection.meta.timestamp,
    verificationState,
    provenance: {
      sourceUrl: inspection.meta.url,
      pageTitle: inspection.meta.label,
      captureMode: 'audit',
      authorizedReference: true,
      viewport: inspection.meta.viewport,
      actionsExecuted: inspection.meta.actions,
      captureWindowMs: inspection.meta.durationMs,
      browserEngine: 'chromium-playwright',
    },
    tracks,
    choreography: [],
    runtimeEvidence: {
      avgFps: inspection.summary.avgFps,
      droppedFrames: inspection.summary.droppedFrames,
      maxFrameDeltaMs: inspection.summary.maxFrameDeltaMs,
      clsMidTransition: inspection.summary.clsMidTransition,
      layoutCountDelta: inspection.summary.layoutCountDelta,
      longTaskCount: inspection.longTasks.length,
      reducedMotionChecked: Boolean(inspection.reducedMotion?.checked),
      reducedMotionPassed: inspection.reducedMotion?.checked ? inspection.reducedMotion.passed : null,
      exitChecked: Boolean(inspection.exitCheck?.checked),
      exitPassed: inspection.exitCheck?.checked ? inspection.exitCheck.passed : null,
      interruptibilityChecked: interruptValues.length > 0,
      interruptibilityPassed:
        interruptValues.length > 0 ? interruptValues.every((v) => v.interruptible === true) : null,
    },
    extractionSummary: {
      overallConfidence,
      observableTrackCount: tracks.length,
      opaqueSurfaces,
      unknownParameters,
      limitations,
    },
  });
}

export function buildMotionSpecFromExtraction(params: {
  tokenSpec: MotionTokenSpec;
  animations: AnimationRecord[];
  trajectories: TrajectoryRecord[];
  opaqueSurfaces?: OpaqueSurface[];
  cdpMetrics?: CdpMetrics;
}): MotionSpec {
  const { tokenSpec, animations, trajectories, opaqueSurfaces = [] } = params;
  const trajBySel = new Map(trajectories.map((t) => [t.selector, t]));
  const springBySel = new Map(tokenSpec.tokens.springs.map((s) => [s.sourceSelector, s]));
  const triggerType = triggerTypeFromActions(tokenSpec.source.actions);
  const triggerSel = tokenSpec.source.actions[0]?.selector;

  const tracks: MotionElementTrack[] = animations.map((anim) => {
    const isNative = anim.type !== 'js-style';
    const bezier = parseBezier(anim.easing);
    const traj = trajBySel.get(anim.targetSelector);
    const springMatch = springBySel.get(anim.targetSelector.replace(/:nth-of-type\(\d+\)/g, ''));

    const measuredFields = ['properties', 'startOffsetMs', 'endOffsetMs'];
    const inferredFields: string[] = ['intent'];
    const unknownFields: string[] = ['interruptibility', 'reducedMotion'];

    if (isNative) {
      measuredFields.push('timing.durationMs', 'timing.delayMs', 'easing.cssValue');
    } else {
      inferredFields.push('timing.durationMs');
      unknownFields.push('easing.exactFormula');
    }
    if (springMatch) {
      inferredFields.push('spring.stiffness', 'spring.damping', 'spring.dampingRatio');
    }

    const fitConfidence = springMatch ? (traj && traj.samples.length >= 10 ? 0.78 : 0.62) : isNative ? 0.94 : 0.5;

    return {
      id: anim.id,
      intent: inferIntent(anim),
      target: {
        selector: anim.targetSelector,
        parentSelector: anim.parentSelector,
        pseudoElement: anim.pseudoElement,
        relationships: triggerSel ? [{ kind: 'trigger', selector: triggerSel }] : [],
      },
      trigger: {
        type: triggerType,
        sourceSelector: triggerSel,
        eventSequence: tokenSpec.source.actions.map((a) => `${a.type}:${a.selector ?? a.key ?? ''}`),
      },
      technology: anim.type,
      properties: {
        all: anim.properties,
        composited: anim.compositedProperties,
        layout: anim.layoutProperties,
        paint: anim.paintProperties,
      },
      states: {
        initial: anim.fromValues,
        intermediate: [],
        final: anim.toValues,
      },
      timing: {
        durationMs: anim.durationMs,
        delayMs: anim.delayMs,
        iterations: anim.iterations,
        startOffsetMs: anim.startTimeMs,
        endOffsetMs: anim.endTimeMs,
        source: isNative ? 'measured-waapi' : 'measured-dom-sampling',
      },
      easing: {
        kind: classifyEasingKind(anim.easing),
        cssValue: anim.easing,
        cubicBezier: bezier,
        source: isNative ? 'measured-waapi' : 'inferred-curve-fit',
        confidence: isNative ? 0.98 : 0.45,
      },
      spring: springMatch
        ? {
            stiffness: springMatch.stiffness,
            damping: springMatch.damping,
            mass: springMatch.mass,
            dampingRatio: springMatch.dampingRatio,
            estimatedSettlingMs: springMatch.durationMs,
            overshootPct: springMatch.overshootPct,
            fitSampleCount: traj?.samples.length,
            source: 'inferred-curve-fit',
            confidence: traj && traj.samples.length >= 10 ? 0.76 : 0.55,
          }
        : undefined,
      spatial: {
        coordinateSpace: 'viewport',
        boundingBoxEnd: anim.rect,
      },
      dependencies: [],
      responsiveVariants: [],
      trajectory: traj
        ? {
            sampleCount: traj.samples.length,
            source: 'measured-dom-sampling',
            samples: traj.samples,
          }
        : undefined,
      extraction: {
        method: isNative ? 'measured-waapi' : 'inferred-curve-fit',
        confidence: fitConfidence,
        measuredFields,
        inferredFields,
        unknownFields,
      },
    };
  });

  const choreography = tokenSpec.tokens.staggers.map((st, idx) => ({
    id: `choreo-${idx + 1}`,
    parentSelector: st.parentSelector,
    memberTrackIds: tracks
      .filter((t) => st.selectors.includes(t.target.selector))
      .map((t) => t.id),
    pattern: (st.uniformityPct >= 80 ? 'stagger' : 'uncoordinated') as 'stagger' | 'uncoordinated',
    stepDelayMs: st.stepDelayMs,
    minGapMs: st.minGapMs,
    maxGapMs: st.maxGapMs,
    totalCascadeMs: st.totalCascadeMs,
    uniformityPct: st.uniformityPct,
    source: 'measured-waapi' as const,
  }));

  const limitations: string[] = [];
  const unknownParameters: string[] = ['interruptibility-behavior', 'reduced-motion-variant'];

  if (opaqueSurfaces.length > 0) {
    limitations.push(
      `Opaque surface(s) detected (${opaqueSurfaces.map((o) => `${o.kind}:${o.selector}`).join(', ')}): internal motion cannot be deterministically extracted from DOM/WAAPI.`
    );
    unknownParameters.push('opaque-surface-motion');
  }
  if (tracks.length === 0) {
    limitations.push(
      'No DOM/WAAPI/CSS animations were observed during the capture window. Motion may be triggered by another interaction or rendered inside an opaque surface.'
    );
  }
  if (tokenSpec.tokens.springs.length > 0) {
    limitations.push(
      'Spring stiffness/damping values are curve-fitted estimates from sampled trajectories or bezier overshoot, not directly exported source parameters.'
    );
  }

  const avgConf =
    tracks.length > 0
      ? tracks.reduce((a, t) => a + t.extraction.confidence, 0) / tracks.length
      : opaqueSurfaces.length > 0
        ? 0.1
        : 0.0;

  return MotionSpecSchema.parse({
    schemaVersion: MOTION_SPEC_VERSION,
    specId: `mspec-ext-${Date.now()}`,
    createdAt: tokenSpec.source.extractedAt,
    verificationState: 'observed-live',
    provenance: {
      sourceUrl: tokenSpec.source.url,
      pageTitle: tokenSpec.source.title,
      captureMode: 'extract',
      authorizedReference: true,
      viewport: tokenSpec.source.viewport,
      actionsExecuted: tokenSpec.source.actions,
      captureWindowMs: tokenSpec.source.durationMs,
      browserEngine: 'chromium-playwright',
    },
    tracks,
    choreography,
    runtimeEvidence: {
      reducedMotionChecked: false,
      reducedMotionPassed: null,
      exitChecked: false,
      exitPassed: null,
      interruptibilityChecked: false,
      interruptibilityPassed: null,
    },
    extractionSummary: {
      overallConfidence: Math.round(avgConf * 100) / 100,
      observableTrackCount: tracks.length,
      opaqueSurfaces,
      unknownParameters,
      limitations,
    },
  });
}

/* ============================================================================
 * FIDELITY EVALUATION: Compare recreated MotionSpec against reference MotionSpec
 * ========================================================================== */

export interface TrajectoryFidelityMetrics {
  channel: 'tx' | 'ty' | 'scaleX' | 'opacity';
  normalizedRmse: number;
  maxNormalizedError: number;
  samplePointsCompared: number;
}

export interface MotionReconstructionFidelity {
  matched: boolean;
  durationErrorMs: number | null;
  delayErrorMs: number | null;
  bezierMaxCoordError: number | null;
  propertiesMatch: boolean;
  trajectoryFidelity?: TrajectoryFidelityMetrics;
  overallFidelityScore: number; // 0..100
  limitations: string[];
}

function interpolateTrajectoryValue(samples: TrajectorySample[], tNorm: number, channel: 'tx' | 'ty' | 'scaleX' | 'opacity'): number {
  if (samples.length === 0) return 0;
  if (samples.length === 1) return samples[0][channel];
  const t0 = samples[0].tMs;
  const t1 = samples[samples.length - 1].tMs;
  const span = Math.max(1, t1 - t0);
  const targetT = t0 + tNorm * span;

  for (let i = 1; i < samples.length; i++) {
    if (samples[i].tMs >= targetT) {
      const a = samples[i - 1];
      const b = samples[i];
      const dt = Math.max(0.001, b.tMs - a.tMs);
      const frac = Math.max(0, Math.min(1, (targetT - a.tMs) / dt));
      return a[channel] + (b[channel] - a[channel]) * frac;
    }
  }
  return samples[samples.length - 1][channel];
}

function extractActiveSegment(samples: TrajectorySample[], channel: 'tx' | 'ty' | 'scaleX' | 'opacity'): TrajectorySample[] {
  if (samples.length < 4) return samples;
  const startVal = samples[0][channel];
  const endVal = samples[samples.length - 1][channel];
  const span = Math.abs(endVal - startVal);
  if (span < 1e-4) return samples;

  let firstIdx = 0;
  while (firstIdx < samples.length - 2 && Math.abs(samples[firstIdx][channel] - startVal) / span < 0.015) {
    firstIdx++;
  }
  firstIdx = Math.max(0, firstIdx - 1);

  let lastIdx = samples.length - 1;
  while (lastIdx > firstIdx + 2 && Math.abs(samples[lastIdx][channel] - endVal) / span < 0.015) {
    lastIdx--;
  }
  lastIdx = Math.min(samples.length - 1, lastIdx + 1);

  return samples.slice(firstIdx, lastIdx + 1);
}

export function evaluateTrackReconstructionFidelity(
  reference: MotionElementTrack,
  recreated: MotionElementTrack
): MotionReconstructionFidelity {
  const limitations: string[] = [];

  const durationErrorMs =
    reference.timing.durationMs !== null && recreated.timing.durationMs !== null
      ? Math.round(Math.abs(reference.timing.durationMs - recreated.timing.durationMs) * 100) / 100
      : null;

  const delayErrorMs = Math.round(Math.abs(reference.timing.delayMs - recreated.timing.delayMs) * 100) / 100;

  let bezierMaxCoordError: number | null = null;
  if (reference.easing.cubicBezier && recreated.easing.cubicBezier) {
    bezierMaxCoordError = Math.round(
      Math.max(
        ...reference.easing.cubicBezier.map((v, i) => Math.abs(v - recreated.easing.cubicBezier![i]))
      ) * 1000
    ) / 1000;
  }

  const refProps = new Set(reference.properties.all);
  const recProps = new Set(recreated.properties.all);
  const propertiesMatch =
    refProps.size > 0 && Array.from(refProps).every((p) => recProps.has(p));

  let trajectoryFidelity: TrajectoryFidelityMetrics | undefined;
  const refSamples = reference.trajectory?.samples ?? [];
  const recSamples = recreated.trajectory?.samples ?? [];

  if (refSamples.length >= 5 && recSamples.length >= 5) {
    // Select channel with largest span in reference
    const channels: Array<'tx' | 'ty' | 'scaleX' | 'opacity'> = ['tx', 'ty', 'scaleX', 'opacity'];
    let bestChannel: 'tx' | 'ty' | 'scaleX' | 'opacity' = 'tx';
    let bestSpan = 0;
    for (const ch of channels) {
      const span = Math.abs(refSamples[refSamples.length - 1][ch] - refSamples[0][ch]);
      const weighted = ch === 'scaleX' || ch === 'opacity' ? span * 100 : span;
      if (weighted > bestSpan) {
        bestSpan = weighted;
        bestChannel = ch;
      }
    }

    const refActive = extractActiveSegment(refSamples, bestChannel);
    const recActive = extractActiveSegment(recSamples, bestChannel);

    const refStart = refActive[0][bestChannel];
    const refEnd = refActive[refActive.length - 1][bestChannel];
    const refSpan = refEnd - refStart;

    const recStart = recActive[0][bestChannel];
    const recEnd = recActive[recActive.length - 1][bestChannel];
    const recSpan = recEnd - recStart;

    if (Math.abs(refSpan) > 1e-4 && Math.abs(recSpan) > 1e-4) {
      const N = 25;
      let sumSq = 0;
      let maxErr = 0;
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const rv = (interpolateTrajectoryValue(refActive, u, bestChannel) - refStart) / refSpan;
        const cv = (interpolateTrajectoryValue(recActive, u, bestChannel) - recStart) / recSpan;
        const err = Math.abs(rv - cv);
        sumSq += err * err;
        if (err > maxErr) maxErr = err;
      }
      trajectoryFidelity = {
        channel: bestChannel,
        normalizedRmse: Math.round(Math.sqrt(sumSq / (N + 1)) * 10000) / 10000,
        maxNormalizedError: Math.round(maxErr * 10000) / 10000,
        samplePointsCompared: N + 1,
      };
    } else {
      limitations.push('Reference or recreated trajectory had negligible spatial/opacity delta for RMSE comparison.');
    }
  } else {
    limitations.push('Insufficient trajectory samples (<5) for waveform RMSE comparison; fidelity scored from declarative timing/easing.');
  }

  // Score components cleanly (0..100)
  let score = 100;
  if (durationErrorMs !== null) {
    const refDur = Math.max(50, reference.timing.durationMs ?? 200);
    score -= Math.min(35, (durationErrorMs / refDur) * 100);
  }
  if (bezierMaxCoordError !== null) {
    score -= Math.min(30, bezierMaxCoordError * 120);
  }
  if (!propertiesMatch) {
    score -= 15;
  }
  if (trajectoryFidelity) {
    score -= Math.min(40, trajectoryFidelity.normalizedRmse * 150);
  }

  const overallFidelityScore = Math.max(0, Math.min(100, Math.round(score * 10) / 10));

  return {
    matched: overallFidelityScore >= 85 && propertiesMatch,
    durationErrorMs,
    delayErrorMs,
    bezierMaxCoordError,
    propertiesMatch,
    trajectoryFidelity,
    overallFidelityScore,
    limitations,
  };
}
