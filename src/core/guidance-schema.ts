import { z } from 'zod';
import type { DefectCode } from './types.js';

/**
 * Physics Anything Guidance Standard Schema (v1.0.0)
 *
 * Every guideline is an independently versioned, testable unit with:
 *  - Explicit evidence hierarchy separating normative standards, browser constraints,
 *    empirical research, design-system conventions, and proposed heuristics.
 *  - Deterministic vs. contextual/multimodal evaluation boundary.
 *  - Applicability, exclusions, known false positives, and verification methods.
 *  - Browser compatibility (Web Platform Baseline) and fallback policies.
 */

export const GUIDANCE_SCHEMA_VERSION = '1.0.0' as const;

export const EvidenceTierSchema = z.enum([
  'normative-standard', // W3C specs, WCAG 2.2 Level A/AA/AAA
  'browser-constraint', // Rendering pipeline, compositor/layout/paint architecture, CDP/WAAPI
  'empirical-research', // Peer-reviewed perception, latency, vestibular/motion-sickness studies
  'design-system',      // Apple HIG, Material Design 3, IBM Carbon
  'proposed-heuristic', // Calibrated heuristic when no universal numerical threshold exists
]);

export type EvidenceTier = z.infer<typeof EvidenceTierSchema>;

export const GuidelineTaxonomyCategorySchema = z.enum([
  'motion-intent',
  'temporal-behavior',
  'spatial-behavior',
  'interaction-quality',
  'accessibility',
  'performance-reliability',
  'implementation-guidance',
]);

export type GuidelineTaxonomyCategory = z.infer<typeof GuidelineTaxonomyCategorySchema>;

export const GuidelineClassificationSchema = z.enum([
  'requirement',     // Normative a11y / hard browser correctness or safety rule
  'recommendation',  // Strong engineering or UX practice with clear verification
  'design-judgment', // Contextual craft guideline — avoid rigid universal pass/fail
  'experimental',    // Emerging API or heuristic undergoing benchmark calibration
]);

export type GuidelineClassification = z.infer<typeof GuidelineClassificationSchema>;

export const EvaluationModeSchema = z.enum([
  'deterministic',           // Fully testable via DOM/WAAPI/CDP/rAF assertions
  'semi-deterministic',      // Deterministic signal + applicability/context filter
  'contextual-multimodal',   // Requires visual/semantic/brand intent review
]);

export type EvaluationMode = z.infer<typeof EvaluationModeSchema>;

export const EvidenceCitationSchema = z.object({
  title: z.string(),
  source: z.string(),
  tier: EvidenceTierSchema,
  url: z.string().url(),
  note: z.string().optional(),
});

export const BrowserCompatibilitySchema = z.object({
  baseline: z.enum(['widely-available', 'newly-available', 'limited', 'not-applicable']),
  since: z.string().optional(),
  featureNotes: z.string(),
  fallbackStrategy: z.string(),
});

export const MotionGuidelineRuleSchema = z.object({
  schemaVersion: z.literal(GUIDANCE_SCHEMA_VERSION),
  id: z.string().regex(/^[A-Z0-9]+-\d{3}$/, 'Rule ID must match PREFIX-NNN (e.g., INT-003)'),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, 'Rule version must be semver'),
  legacyId: z.string().optional(),
  title: z.string(),
  category: GuidelineTaxonomyCategorySchema,
  classification: GuidelineClassificationSchema,
  evaluationMode: EvaluationModeSchema,
  severity: z.enum(['critical', 'warning', 'info']),
  confidence: z.enum(['high', 'medium', 'low']),
  summary: z.string(),
  rationale: z.string(),
  evidence: z.array(EvidenceCitationSchema).min(1),
  calibrationNote: z.string().optional(),
  applicableInteractions: z.array(z.string()).min(1),
  applicability: z.string(),
  exclusions: z.array(z.string()),
  knownFalsePositives: z.array(z.string()),
  requiredObservations: z.array(z.string()).min(1),
  detection: z.object({
    method: z.string(),
    failureConditions: z.array(z.string()).min(1),
    mappedDefectCodes: z.array(z.string()).default([]),
  }),
  remediation: z.object({
    summary: z.string(),
    steps: z.array(z.string()).min(1),
    agentGuidance: z.string(),
  }),
  examples: z.object({
    bad: z.object({
      description: z.string(),
      code: z.string(),
    }),
    good: z.object({
      description: z.string(),
      code: z.string(),
    }),
  }),
  browserCompatibility: BrowserCompatibilitySchema,
  verification: z.object({
    method: z.string(),
    regressionChecks: z.array(z.string()).min(1),
  }),
  keywords: z.array(z.string()).default([]),
});

export type MotionGuidelineRule = z.infer<typeof MotionGuidelineRuleSchema>;

/* ============================================================================
 * APPLICABILITY-AWARE SCORING (Inspired by is-agentic.com)
 *
 * Rules that are not applicable to a captured interaction or page are EXCLUDED
 * from the denominator rather than artificially inflating or deflating scores.
 * Pools:
 *   - Essential / Requirement pool: 70 points (when applicable)
 *   - Recommended pool:             30 points (when applicable)
 *   - Design Judgment / Experimental: reported as advisory findings (0 penalty
 *     unless explicitly enabled by project policy)
 * ========================================================================== */

export interface RuleEvaluationOutcome {
  ruleId: string;
  ruleVersion: string;
  classification: GuidelineClassification;
  status: 'pass' | 'fail' | 'partial' | 'not-applicable' | 'advisory';
  scoreRatio?: number; // 0..1 for partial credit
  evidenceSummary: string;
  defectCodes?: DefectCode[];
}

export interface ApplicabilityAwareScore {
  overallScore: number | null; // null if zero applicable scored rules
  essentialScore: number | null;
  recommendedScore: number | null;
  applicableCount: number;
  excludedCount: number;
  advisoryCount: number;
  outcomes: RuleEvaluationOutcome[];
}

export function computeApplicabilityAwareScore(
  outcomes: RuleEvaluationOutcome[]
): ApplicabilityAwareScore {
  const essential = outcomes.filter(
    (o) => o.classification === 'requirement' && o.status !== 'not-applicable' && o.status !== 'advisory'
  );
  const recommended = outcomes.filter(
    (o) => o.classification === 'recommendation' && o.status !== 'not-applicable' && o.status !== 'advisory'
  );
  const excludedCount = outcomes.filter((o) => o.status === 'not-applicable').length;
  const advisoryCount = outcomes.filter(
    (o) => o.status === 'advisory' || o.classification === 'design-judgment' || o.classification === 'experimental'
  ).length;

  const creditOf = (o: RuleEvaluationOutcome): number => {
    if (o.status === 'pass') return 1;
    if (o.status === 'partial') return Math.max(0, Math.min(1, o.scoreRatio ?? 0.5));
    return 0;
  };

  const essentialRatio =
    essential.length > 0
      ? essential.reduce((acc, o) => acc + creditOf(o), 0) / essential.length
      : null;
  const recommendedRatio =
    recommended.length > 0
      ? recommended.reduce((acc, o) => acc + creditOf(o), 0) / recommended.length
      : null;

  let overallScore: number | null = null;
  if (essentialRatio !== null && recommendedRatio !== null) {
    overallScore = Math.round((essentialRatio * 70 + recommendedRatio * 30) * 10) / 10;
  } else if (essentialRatio !== null) {
    overallScore = Math.round(essentialRatio * 1000) / 10;
  } else if (recommendedRatio !== null) {
    overallScore = Math.round(recommendedRatio * 1000) / 10;
  }

  return {
    overallScore,
    essentialScore: essentialRatio !== null ? Math.round(essentialRatio * 1000) / 10 : null,
    recommendedScore: recommendedRatio !== null ? Math.round(recommendedRatio * 1000) / 10 : null,
    applicableCount: essential.length + recommended.length,
    excludedCount,
    advisoryCount,
    outcomes,
  };
}
