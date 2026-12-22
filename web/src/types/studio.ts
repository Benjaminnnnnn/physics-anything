export type StudioMode = 'live-demo' | 'audit-url' | 'steal-url';
export type InspectorTab = 'curve' | 'spring';
export type CopyFormat = 'prompt' | 'css' | 'framer';
export type ImprovementStatus = 'open' | 'in_progress' | 'fixed' | 'verified' | 'wont_fix';

export interface ElementRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SpringParams {
  stiffness: number;
  damping: number;
  mass: number;
}

export interface MotionLayer {
  id: string;
  sceneId?: string;
  sceneLabel?: string;
  targetKey?: 'drawer' | 'banner' | 'callout' | 'stagger' | 'exit' | 'interrupt' | 'reduce';
  name: string;
  selector: string;
  action?: 'open' | 'exit' | 'interrupt' | 'reduce';
  rect?: ElementRect;
  severity?: 'critical' | 'warning' | 'info' | 'clean';
  defectCode?: string;
  guidelineId?: string;
  ruleId?: string;
  ruleVersion?: string;
  classification?: 'requirement' | 'recommendation' | 'design-judgment' | 'experimental';
  provenance?: string;
  shortDesc?: string;
  plainWhy?: string;
  status?: ImprovementStatus;
  improvementId?: string;
  propBefore: string;
  propAfter: string;
  beforeBezier: [number, number, number, number];
  afterBezier: [number, number, number, number];
  spring: SpringParams;
  beforeStart: number;
  beforeDur: number;
  afterStart: number;
  afterDur: number;
  tip: string;
  standard: string;
  fixHint?: string;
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

export interface SiteAuditScene {
  id: string;
  kind: 'load' | 'scroll' | 'interaction';
  label: string;
  selector?: string;
  score: number;
  grade: string;
  avgFps: number;
  droppedFrames: number;
  clsMidTransition: number;
  layoutCountDelta: number;
  defectCount: number;
  durationMs: number;
  viewport: { width: number; height: number };
  frames: CapturedFrame[];
  layers: Array<{
    id: string;
    sceneId: string;
    sceneLabel: string;
    name: string;
    selector: string;
    rect?: ElementRect;
    severity: 'critical' | 'warning' | 'info' | 'clean';
    defectCode?: string;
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
    spring: SpringParams;
    beforeStart: number;
    beforeDur: number;
    afterStart: number;
    afterDur: number;
    standard: string;
    fixHint: string;
  }>;
}

export interface TrackedImprovement {
  id: string;
  url: string;
  sceneLabel: string;
  layerName: string;
  selector: string;
  defectCode: string;
  severity: 'critical' | 'warning' | 'info';
  guidelineId: string;
  title: string;
  plainWhy: string;
  fixHint: string;
  status: ImprovementStatus;
  note?: string;
}

export interface ApiSiteAuditResponse {
  audit: {
    url: string;
    title: string;
    summary: {
      score: number;
      performanceScore: number;
      tasteScore: number;
      accessibilityScore: number;
      grade: string;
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
    discoveredTriggers: DiscoveredTrigger[];
    scenes: SiteAuditScene[];
    layers: SiteAuditScene['layers'];
    prompts: {
      fullSite: string;
      cssTokens: string;
      framerMotion: string;
    };
  };
  improvements: {
    total: number;
    open: number;
    inProgress: number;
    fixed: number;
    verified: number;
    wontFix: number;
    items: TrackedImprovement[];
  };
}

export interface MotionGuideline {
  id: string;
  title: string;
  shortTag: string;
  category: 'performance' | 'taste' | 'accessibility';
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
    spring: SpringParams;
    propBefore: string;
    propAfter: string;
  };
  standardRef: { source: string; rule: string; url: string };
  aiPrompt: string;
}

export interface MotionComponentPreset {
  component: string;
  enterMs: number;
  exitMs: number;
  enterEasing: string;
  exitEasing: string;
  bezier: [number, number, number, number];
  spring: SpringParams;
  properties: string[];
  notes: string;
  cssSnippet: string;
  framerSnippet: string;
}

export interface VersionedGuidelineRule {
  id: string;
  version: string;
  legacyId?: string;
  title: string;
  category: string;
  classification: 'requirement' | 'recommendation' | 'design-judgment' | 'experimental';
  evaluationMode: 'deterministic' | 'semi-deterministic' | 'contextual-multimodal';
  severity: 'critical' | 'warning' | 'info';
  summary: string;
  rationale: string;
  evidence: Array<{ title: string; source: string; tier: string; url: string; note?: string }>;
  applicability: string;
  exclusions: string[];
  detection: { method: string; failureConditions: string[]; mappedDefectCodes: string[] };
  remediation: { summary: string; steps: string[]; agentGuidance: string };
  examples: {
    bad: { description: string; code: string };
    good: { description: string; code: string };
  };
  browserCompatibility: {
    baseline: string;
    since?: string;
    featureNotes: string;
    fallbackStrategy: string;
  };
  verification: { method: string; regressionChecks: string[] };
}

export interface ApiGuidelinesResponse {
  guidelines: MotionGuideline[];
  presets: MotionComponentPreset[];
  directorChecklist: string[];
  rules?: VersionedGuidelineRule[];
  ruleCount?: number;
}

export interface InterruptibilityEvidence {
  tested: boolean;
  interruptible: boolean | null;
  interruptDelayMs?: number;
  inputIgnoredDuringMotion?: boolean;
  visualJumpPx?: number;
  retargetedFromCurrentState?: boolean;
  finalVisualMatchesAppState?: boolean;
  cancelEventsObserved: number;
  notes?: string;
}

export interface DiscoveredTrigger {
  label: string;
  selector: string;
  tag: string;
}

export interface CapturedFrame {
  timestampMs: number;
  deltaMs: number;
  dropped: boolean;
  severe: boolean;
  mimeType: 'image/jpeg' | 'image/png';
  base64: string;
}

export interface ApiInspectResponse {
  result: {
    meta: { url: string; durationMs: number; viewport: { width: number; height: number } };
    summary: {
      score: number;
      performanceScore: number;
      tasteScore: number;
      avgFps: number;
      droppedFrames: number;
      clsMidTransition: number;
      layoutCountDelta: number;
      defectCount: number;
    };
    defects: Array<{
      id: string;
      code: string;
      title: string;
      selector?: string;
      property?: string;
      timestampMs?: number;
      rect?: ElementRect;
      measured?: Record<string, number | string | boolean>;
      standardRef?: { source: string; rule: string; url: string };
      fixHint: string;
    }>;
  };
  frames: CapturedFrame[];
  discoveredTriggers: DiscoveredTrigger[];
  usedSelector: string | null;
}

export interface ApiCompareResponse {
  comparison: {
    before: { summary: ApiInspectResponse['result']['summary'] };
    after: { summary: ApiInspectResponse['result']['summary'] };
  };
  beforeFrames: CapturedFrame[];
  afterFrames: CapturedFrame[];
}

export interface ApiExtractResponse {
  spec: {
    source: { url: string; durationMs: number };
    summary: {
      animationsCaptured: number;
      uniqueEasings: number;
      springsDetected: number;
      compositorRatioPct: number;
      dominantFeel: string;
    };
    tokens: {
      easings: Array<{ name: string; cssValue: string; cubicBezier?: [number, number, number, number]; feel: string }>;
      springs: Array<{ name: string; stiffness: number; damping: number; mass: number; durationMs: number }>;
    };
    recipes: Array<{
      name: string;
      selector: string;
      properties: string[];
      durationMs: number;
      delayMs: number;
      easing: string;
    }>;
  };
  visuals: {
    beforeBase64: string;
    midBase64: string;
    afterBase64: string;
  };
  discoveredTriggers: DiscoveredTrigger[];
  usedSelector: string | null;
}
