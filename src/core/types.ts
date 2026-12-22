import { z } from 'zod';

export const ActionStepSchema = z.object({
  type: z.enum(['click', 'hover', 'focus', 'type', 'press', 'scroll', 'wait', 'evaluate']),
  selector: z.string().optional(),
  text: z.string().optional(),
  key: z.string().optional(),
  ms: z.number().nonnegative().optional(),
  x: z.number().optional(),
  y: z.number().optional(),
  script: z.string().optional(),
});

export type ActionStep = z.infer<typeof ActionStepSchema>;

export const ViewportSchema = z.object({
  width: z.number().int().min(320).max(3840).default(1280),
  height: z.number().int().min(240).max(2160).default(720),
});

export type Viewport = z.infer<typeof ViewportSchema>;

export const ThresholdConfigSchema = z.object({
  /** Frame delta (ms) considered a dropped frame */
  frameDropMs: z.number().positive().default(20),
  /** Frame delta (ms) considered severe jank (>2 missed vsyncs; 36ms avoids 33.4ms OS timer flakes) */
  severeJankMs: z.number().positive().default(36),
  /** Maximum tolerated dropped frames before emitting FRAME_DROP */
  maxDroppedFrames: z.number().int().nonnegative().default(2),
  /** Maximum tolerated mid-transition layout shift score */
  maxMidTransitionCls: z.number().nonnegative().default(0.02),
  /** Maximum tolerated layout passes during interaction */
  maxLayoutCount: z.number().int().positive().default(14),
  /** Maximum recommended interactive UI transition duration in ms */
  maxRecommendedDurationMs: z.number().positive().default(550),
  /** Optional explicit expected duration in ms */
  expectedDurationMs: z.number().positive().optional(),
  /** Allowed tolerance around expectedDurationMs */
  durationToleranceMs: z.number().nonnegative().default(50),
  /** Optional explicit expected CSS easing function */
  expectedEasing: z.string().optional(),
});

export type ThresholdConfig = z.infer<typeof ThresholdConfigSchema>;

export interface InspectOptions {
  url: string;
  actions: ActionStep[];
  /** Optional actions to reverse/close the UI state to verify exit transitions */
  closeActions?: ActionStep[];
  label?: string;
  viewport?: Partial<Viewport>;
  /** Duration in ms to capture telemetry after triggering the interaction (default 1100ms) */
  durationMs?: number;
  /** Time in ms to wait for initial page settlement before starting capture (default 300ms) */
  settleMs?: number;
  /** Directory to write JSON, contact sheet, HTML report, and optional video */
  outputDir?: string;
  /** Generate visual artifacts (contact sheet + HTML report) */
  generateArtifacts?: boolean;
  /** Export MP4/GIF if ffmpeg is installed (default true when generateArtifacts is true) */
  exportVideo?: boolean;
  /** Run an additional quick pass under prefers-reduced-motion: reduce */
  checkReducedMotion?: boolean;
  /** Optional interruptibility probe (INT-003) when reversible actions are provided */
  checkInterruptibility?: {
    targetSelector: string;
    reverseActions: ActionStep[];
    triggerSelector?: string;
    interruptAfterMs?: number;
  };
  /** Override detection thresholds */
  thresholds?: Partial<ThresholdConfig>;
  /** Launch browser in non-headless mode for live debugging */
  headful?: boolean;
}

export interface FrameSample {
  index: number;
  timestampMs: number;
  deltaMs: number;
  overBudget: boolean;
  dropped: boolean;
  severe: boolean;
  clsAtFrame: number;
}

export interface CapturedFrameImage {
  timestampMs: number;
  deltaMs: number;
  dropped: boolean;
  severe: boolean;
  mimeType: 'image/jpeg' | 'image/png';
  base64: string;
  label?: string;
}

export interface ElementRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AnimationRecord {
  id: string;
  name: string;
  type: 'css-transition' | 'css-animation' | 'waapi' | 'js-style';
  targetSelector: string;
  parentSelector: string | null;
  pseudoElement: string | null;
  properties: string[];
  layoutProperties: string[];
  paintProperties: string[];
  compositedProperties: string[];
  durationMs: number;
  delayMs: number;
  easing: string;
  startTimeMs: number;
  endTimeMs: number;
  iterations: number | 'infinite';
  fromValues?: Record<string, string>;
  toValues?: Record<string, string>;
  rect?: ElementRect;
  transformOrigin?: string;
  timelineType?: 'document' | 'scroll' | 'view';
  keyframeCount?: number;
}

export interface VisibilityTransitionRecord {
  selector: string;
  parentSelector: string | null;
  direction: 'appear' | 'disappear';
  width: number;
  height: number;
  rect?: ElementRect;
  hadAnimation: boolean;
}

export interface LayoutShiftSourceRecord {
  selector: string;
  prevRect: { x: number; y: number; width: number; height: number };
  currRect: { x: number; y: number; width: number; height: number };
  deltaX: number;
  deltaY: number;
}

export interface LayoutShiftEntry {
  timestampMs: number;
  value: number;
  hadRecentInput: boolean;
  sources: LayoutShiftSourceRecord[];
}

export interface LongTaskEntry {
  timestampMs: number;
  durationMs: number;
  name: string;
}

export interface CdpMetrics {
  layoutCountDelta: number;
  recalcStyleCountDelta: number;
  layoutDurationMs: number;
  recalcStyleDurationMs: number;
  scriptDurationMs: number;
  taskDurationMs: number;
  screencastFramesCaptured: number;
}

export interface ReducedMotionCheck {
  checked: boolean;
  passed: boolean;
  activeSpatialAnimations: Array<{
    targetSelector: string;
    name: string;
    properties: string[];
    durationMs: number;
  }>;
}

export interface ExitTransitionCheck {
  checked: boolean;
  passed: boolean;
  animatedExits: number;
  abruptDisappearances: Array<{
    selector: string;
    enteredWithDurationMs: number;
    width: number;
    height: number;
  }>;
}

export type DefectCategory = 'performance' | 'taste' | 'accessibility' | 'interaction';

export type DefectCode =
  | 'FRAME_DROP'
  | 'NON_COMPOSITED_ANIMATION'
  | 'LAYOUT_SHIFT_MID_TRANSITION'
  | 'LAYOUT_THRASHING'
  | 'DURATION_MISMATCH'
  | 'EASING_MISMATCH'
  | 'ROBOTIC_DEFAULT_MOTION'
  | 'MISSING_EXIT_TRANSITION'
  | 'UNCOORDINATED_STAGGER'
  | 'MISSING_REDUCED_MOTION'
  | 'NON_INTERRUPTIBLE_TRANSITION';

export type DefectSeverity = 'critical' | 'warning' | 'info';

export interface StandardReference {
  source: string;
  rule: string;
  url: string;
}

export interface MotionDefect {
  id: string;
  code: DefectCode;
  ruleId?: string;
  ruleVersion?: string;
  category: DefectCategory;
  severity: DefectSeverity;
  title: string;
  message: string;
  selector?: string;
  property?: string;
  measured: Record<string, number | string | boolean>;
  expected?: Record<string, number | string | boolean>;
  timestampMs?: number;
  rect?: ElementRect;
  standardRef?: StandardReference;
  fixHint: string;
}

export interface InspectionSummary {
  score: number;
  performanceScore: number;
  tasteScore: number;
  grade: 'A+' | 'A' | 'B' | 'C' | 'D' | 'F';
  passed: boolean;
  totalFrames: number;
  overBudgetFrames: number;
  droppedFrames: number;
  severeJankFrames: number;
  avgFps: number;
  avgFrameDeltaMs: number;
  p95FrameDeltaMs: number;
  maxFrameDeltaMs: number;
  clsTotal: number;
  clsMidTransition: number;
  layoutCountDelta: number;
  recalcStyleCountDelta: number;
  animationsTracked: number;
  nonCompositedAnimations: number;
  compositorRatioPct: number;
  defectCount: number;
  performanceDefectCount: number;
  tasteDefectCount: number;
  criticalCount: number;
  warningCount: number;
}

export interface ArtifactPaths {
  outputDir: string;
  jsonPath?: string;
  contactSheetPath?: string;
  htmlReportPath?: string;
  videoPath?: string;
  gifPath?: string;
  videoSkippedReason?: string;
}

export interface InspectionResult {
  schemaVersion: '1.1.0';
  meta: {
    url: string;
    label: string;
    timestamp: string;
    viewport: Viewport;
    durationMs: number;
    actions: ActionStep[];
    closeActions?: ActionStep[];
  };
  summary: InspectionSummary;
  defects: MotionDefect[];
  animations: AnimationRecord[];
  layoutShifts: LayoutShiftEntry[];
  longTasks: LongTaskEntry[];
  cdpMetrics: CdpMetrics;
  reducedMotion?: ReducedMotionCheck;
  exitCheck?: ExitTransitionCheck;
  interruptibility?: {
    tested: boolean;
    interruptible: boolean | null;
    interruptAtProgress?: number;
    interruptDelayMs?: number;
    inputIgnoredDuringMotion?: boolean;
    visualJumpPx?: number;
    retargetedFromCurrentState?: boolean;
    finalVisualMatchesAppState?: boolean;
    cancelEventsObserved: number;
    positionBeforeInterrupt?: { x: number; y: number; opacity: number };
    positionAfterInterruptTick?: { x: number; y: number; opacity: number };
    finalVisualState?: 'open' | 'closed' | 'intermediate' | 'unknown';
    finalAppState?: 'open' | 'closed' | 'unknown';
    notes?: string;
  };
  opaqueSurfaces?: Array<{
    selector: string;
    kind: 'canvas-2d' | 'webgl' | 'webgpu' | 'svg-smil' | 'video' | 'lottie-inferred' | 'cross-origin-iframe';
    width: number;
    height: number;
    limitation: string;
  }>;
  trajectories?: TrajectoryRecord[];
  frames: FrameSample[];
  artifacts?: ArtifactPaths;
}

export interface InternalInspectionRun {
  result: InspectionResult;
  capturedFrames: CapturedFrameImage[];
}

export interface MetricDelta {
  before: number;
  after: number;
  delta: number;
  improved: boolean;
}

export interface ComparisonResult {
  schemaVersion: '1.1.0';
  timestamp: string;
  before: InspectionResult;
  after: InspectionResult;
  delta: {
    score: MetricDelta;
    performanceScore: MetricDelta;
    tasteScore: MetricDelta;
    avgFps: MetricDelta;
    droppedFrames: MetricDelta;
    maxFrameDeltaMs: MetricDelta;
    p95FrameDeltaMs: MetricDelta;
    clsMidTransition: MetricDelta;
    layoutCountDelta: MetricDelta;
    nonCompositedAnimations: MetricDelta;
    defectCount: MetricDelta;
  };
  resolvedDefects: MotionDefect[];
  remainingDefects: MotionDefect[];
  newDefects: MotionDefect[];
  artifacts?: ArtifactPaths;
}

/* ============================================================================
 * EXTRACT (Motion Token Spec) TYPES
 * ========================================================================== */

export interface TrajectorySample {
  tMs: number;
  tx: number;
  ty: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
}

export interface TrajectoryRecord {
  selector: string;
  parentSelector: string | null;
  samples: TrajectorySample[];
}

export interface ExtractedDurationToken {
  name: string;
  valueMs: number;
  usageCount: number;
  role: 'micro' | 'fast' | 'base' | 'moderate' | 'slow' | 'dramatic';
}

export interface ExtractedEasingToken {
  name: string;
  cssValue: string;
  kind: 'cubic-bezier' | 'linear-spring' | 'keyword' | 'steps';
  cubicBezier?: [number, number, number, number];
  usageCount: number;
  feel: string;
}

export interface ExtractedSpringToken {
  name: string;
  sourceSelector: string;
  property: string;
  durationMs: number;
  overshootPct: number;
  stiffness: number;
  damping: number;
  mass: number;
  dampingRatio: number;
  cssLinearEasing: string;
  framerMotionConfig: {
    type: 'spring';
    stiffness: number;
    damping: number;
    mass: number;
  };
}

export interface ExtractedStaggerToken {
  name: string;
  parentSelector: string;
  itemCount: number;
  stepDelayMs: number;
  minGapMs: number;
  maxGapMs: number;
  totalCascadeMs: number;
  uniformityPct: number;
  sharedDurationMs: number;
  sharedEasing: string;
  selectors: string[];
}

export interface ExtractedRecipe {
  name: string;
  selector: string;
  type: AnimationRecord['type'];
  properties: string[];
  compositedOnly: boolean;
  durationMs: number;
  delayMs: number;
  easing: string;
  fromValues?: Record<string, string>;
  toValues?: Record<string, string>;
  cssSnippet: string;
  framerSnippet: string;
}

export interface MotionTokenSpec {
  schemaVersion: '1.0.0';
  source: {
    url: string;
    title: string;
    extractedAt: string;
    viewport: Viewport;
    actions: ActionStep[];
    durationMs: number;
  };
  summary: {
    animationsCaptured: number;
    uniqueDurations: number;
    uniqueEasings: number;
    springsDetected: number;
    staggersDetected: number;
    compositorRatioPct: number;
    dominantFeel: string;
  };
  tokens: {
    durations: ExtractedDurationToken[];
    easings: ExtractedEasingToken[];
    springs: ExtractedSpringToken[];
    staggers: ExtractedStaggerToken[];
  };
  recipes: ExtractedRecipe[];
  exports: {
    css: string;
    typescript: string;
    agentPrompt: string;
  };
  artifacts?: {
    outputDir: string;
    tokensJsonPath?: string;
    cssPath?: string;
    tsPath?: string;
    htmlReportPath?: string;
  };
}

/* ============================================================================
 * MOTION DIRECTOR GUIDELINES, FULL-SITE AUDIT & IMPROVEMENT TRACKER TYPES
 * ========================================================================== */

export type GuidelineCategory = 'performance' | 'taste' | 'accessibility';

export interface MotionGuideline {
  id: string;
  title: string;
  shortTag: string;
  category: GuidelineCategory;
  shortRule: string;
  plainExplanation: string;
  directorSpec: string;
  dontExample: string;
  doExample: string;
  preview: {
    beforeBezier: [number, number, number, number];
    afterBezier: [number, number, number, number];
    beforeDurMs: number;
    afterDurMs: number;
    spring: { stiffness: number; damping: number; mass: number };
    propBefore: string;
    propAfter: string;
  };
  relatedDefects: DefectCode[];
  standardRef: StandardReference;
  aiPrompt: string;
}

export interface MotionComponentPreset {
  component: string;
  enterMs: number;
  exitMs: number;
  enterEasing: string;
  exitEasing: string;
  bezier: [number, number, number, number];
  spring: { stiffness: number; damping: number; mass: number };
  properties: string[];
  notes: string;
  cssSnippet: string;
  framerSnippet: string;
}

export interface DirectorRubricPillar {
  id: 'fluidity' | 'stability' | 'timing' | 'choreography' | 'accessibility';
  label: string;
  score: number;
  status: 'pass' | 'warn' | 'fail';
  plainSummary: string;
  metric: string;
  guidelineId: string;
}

export interface SiteAuditLayer {
  id: string;
  sceneId: string;
  sceneLabel: string;
  name: string;
  selector: string;
  rect?: ElementRect;
  severity: DefectSeverity | 'clean';
  defectCode?: DefectCode;
  guidelineId: string;
  ruleId?: string;
  ruleVersion?: string;
  classification?: 'requirement' | 'recommendation' | 'design-judgment' | 'experimental';
  provenance?: string;
  plainWhy: string;
  propBefore: string;
  propAfter: string;
  beforeBezier: [number, number, number, number];
  afterBezier: [number, number, number, number];
  spring: { stiffness: number; damping: number; mass: number };
  beforeStart: number;
  beforeDur: number;
  afterStart: number;
  afterDur: number;
  standard: string;
  fixHint: string;
}

export interface SiteAuditScene {
  id: string;
  kind: 'load' | 'scroll' | 'interaction';
  label: string;
  selector?: string;
  score: number;
  grade: InspectionSummary['grade'];
  avgFps: number;
  droppedFrames: number;
  clsMidTransition: number;
  layoutCountDelta: number;
  defectCount: number;
  durationMs: number;
  viewport: Viewport;
  frames: CapturedFrameImage[];
  defects: MotionDefect[];
  layers: SiteAuditLayer[];
}

export interface SiteAuditResult {
  schemaVersion: '1.0.0';
  url: string;
  title: string;
  auditedAt: string;
  summary: {
    score: number;
    performanceScore: number;
    tasteScore: number;
    accessibilityScore: number;
    grade: InspectionSummary['grade'];
    passed: boolean;
    scenesAudited: number;
    totalDefects: number;
    criticalCount: number;
    warningCount: number;
    avgFps: number;
    maxCls: number;
    totalReflows: number;
    reducedMotionPassed: boolean;
    directorVerdict: string;
  };
  rubric: DirectorRubricPillar[];
  discoveredTriggers: Array<{ label: string; selector: string; tag: string; region?: string }>;
  scenes: SiteAuditScene[];
  layers: SiteAuditLayer[];
  prompts: {
    fullSite: string;
    cssTokens: string;
    framerMotion: string;
  };
}

export type ImprovementStatus = 'open' | 'in_progress' | 'fixed' | 'verified' | 'wont_fix';

export interface TrackedImprovement {
  id: string;
  url: string;
  sceneLabel: string;
  layerName: string;
  selector: string;
  defectCode: DefectCode;
  severity: DefectSeverity;
  guidelineId: string;
  title: string;
  plainWhy: string;
  fixHint: string;
  status: ImprovementStatus;
  note?: string;
  createdAt: string;
  updatedAt: string;
  verifiedAt?: string;
}
