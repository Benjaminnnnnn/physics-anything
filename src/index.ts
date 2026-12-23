export {
  MATERIALS,
  getMaterial,
  materialCss,
  materialPrompt,
  STRENGTHS,
  FORMATS,
  type ComponentKind,
  type Material,
  type MaterialOptions,
  type Pose,
  type Strength,
} from './physics/index.js';
export {
  inspectMotion,
  compareMotion,
  buildComparisonResult,
  runInspectionWithBrowser,
} from './core/inspector.js';
export {
  extractMotion,
  extractMotionWithBrowser,
  type ExtractOptions,
} from './core/extractor.js';
export { analyzeMotion, classifyAnimations } from './core/detectors.js';
export { probeInterruptibility, type InterruptibilityProbeOptions } from './core/interruptibility.js';
export {
  MOTION_SPEC_VERSION,
  MotionSpecSchema,
  buildMotionSpecFromInspection,
  buildMotionSpecFromExtraction,
  evaluateTrackReconstructionFidelity,
  type MotionSpec,
  type MotionElementTrack,
  type InterruptibilityEvidence,
  type OpaqueSurface,
  type MotionReconstructionFidelity,
} from './core/motion-spec.js';
export {
  GUIDANCE_SCHEMA_VERSION,
  MotionGuidelineRuleSchema,
  computeApplicabilityAwareScore,
  type MotionGuidelineRule,
  type RuleEvaluationOutcome,
  type ApplicabilityAwareScore,
} from './core/guidance-schema.js';
export {
  loadAllMotionGuidelines,
  searchMotionGuidelines,
  getMotionGuidelineById,
  prepareTraceableRemediation,
  type CompactGuidelineMatch,
  type TraceableRemediationPlan,
} from './core/guidance-registry.js';
export {
  validateInspectionUrl,
  validateMcpActions,
  sanitizeUntrustedWebString,
  wrapUntrustedTelemetry,
} from './core/security.js';
export { filmMotion, findMaterial, savedMotions, type FilmOptions, type FilmResult, type SavedMotion } from './film.js';
export { launchChromium } from './core/browser.js';
export { startDemoServer, type DemoServerHandle } from './demo/server.js';
export { startWebStudioServer, type WebStudioHandle } from './web/server.js';
export { runMcpServer } from './mcp/server.js';
export * from './core/types.js';
