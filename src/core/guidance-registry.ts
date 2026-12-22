import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MotionGuidelineRuleSchema,
  type GuidelineClassification,
  type GuidelineTaxonomyCategory,
  type MotionGuidelineRule,
} from './guidance-schema.js';
import type { DefectCode, MotionDefect } from './types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveGuidanceRulesDir(): string {
  const candidates = [
    path.resolve(__dirname, '../../guidance/rules'),
    path.resolve(process.cwd(), 'guidance/rules'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return candidates[0];
}

let cachedRules: MotionGuidelineRule[] | null = null;

export function loadAllMotionGuidelines(forceReload = false): MotionGuidelineRule[] {
  if (cachedRules && !forceReload) return cachedRules;
  const dir = resolveGuidanceRulesDir();
  if (!fs.existsSync(dir)) {
    cachedRules = [];
    return cachedRules;
  }

  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort();

  const rules: MotionGuidelineRule[] = [];
  for (const file of files) {
    const raw = fs.readFileSync(path.join(dir, file), 'utf8');
    const parsed = MotionGuidelineRuleSchema.parse(JSON.parse(raw));
    rules.push(parsed);
  }
  cachedRules = rules;
  return rules;
}

export interface CompactGuidelineMatch {
  id: string;
  version: string;
  title: string;
  category: GuidelineTaxonomyCategory;
  classification: GuidelineClassification;
  evaluationMode: MotionGuidelineRule['evaluationMode'];
  severity: MotionGuidelineRule['severity'];
  summary: string;
  score: number;
}

/**
 * Compact step-1 retrieval interface (inspired by GoogleChrome/modern-web-guidance).
 * Returns lightweight rule summaries so agents only fetch full rule bodies for relevant IDs.
 */
export function searchMotionGuidelines(params: {
  query?: string;
  category?: GuidelineTaxonomyCategory;
  classification?: GuidelineClassification;
  interaction?: string;
  defectCode?: string;
  limit?: number;
}): CompactGuidelineMatch[] {
  const rules = loadAllMotionGuidelines();
  const limit = Math.max(1, Math.min(20, params.limit ?? 6));
  const tokens = (params.query ?? '')
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter((t) => t.length >= 2);
  const interactionQ = params.interaction?.toLowerCase().trim();

  const scored: Array<{ rule: MotionGuidelineRule; score: number }> = [];

  for (const rule of rules) {
    if (params.category && rule.category !== params.category) continue;
    if (params.classification && rule.classification !== params.classification) continue;
    if (params.defectCode && !rule.detection.mappedDefectCodes.includes(params.defectCode)) continue;

    let score = 0;

    if (interactionQ) {
      if (rule.applicableInteractions.some((i) => i.toLowerCase().includes(interactionQ))) {
        score += 6;
      }
    }

    if (tokens.length === 0) {
      score += 1;
    } else {
      const idLow = rule.id.toLowerCase();
      const titleLow = rule.title.toLowerCase();
      const summaryLow = rule.summary.toLowerCase();
      const keywordsLow = rule.keywords.join(' ').toLowerCase();
      const interactionsLow = rule.applicableInteractions.join(' ').toLowerCase();
      const legacyLow = (rule.legacyId ?? '').toLowerCase();

      for (const tok of tokens) {
        if (idLow === tok || legacyLow === tok) score += 12;
        else if (idLow.includes(tok) || legacyLow.includes(tok)) score += 8;
        if (titleLow.includes(tok)) score += 5;
        if (keywordsLow.includes(tok)) score += 4;
        if (interactionsLow.includes(tok)) score += 3;
        if (summaryLow.includes(tok)) score += 2;
      }
    }

    if (score > 0) {
      scored.push({ rule, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.rule.id.localeCompare(b.rule.id));

  return scored.slice(0, limit).map(({ rule, score }) => ({
    id: rule.id,
    version: rule.version,
    title: rule.title,
    category: rule.category,
    classification: rule.classification,
    evaluationMode: rule.evaluationMode,
    severity: rule.severity,
    summary: rule.summary,
    score,
  }));
}

export function getMotionGuidelineById(idOrLegacy: string): MotionGuidelineRule | undefined {
  const q = idOrLegacy.trim().toLowerCase();
  return loadAllMotionGuidelines().find(
    (r) => r.id.toLowerCase() === q || (r.legacyId && r.legacyId.toLowerCase() === q)
  );
}

export function getRuleIdForDefectCode(code: DefectCode): { ruleId: string; ruleVersion: string } | undefined {
  const found = loadAllMotionGuidelines().find((r) => r.detection.mappedDefectCodes.includes(code));
  if (!found) return undefined;
  return { ruleId: found.id, ruleVersion: found.version };
}

export interface TraceableRemediationPlan {
  traceId: string;
  createdAt: string;
  finding: {
    defectId: string;
    code: DefectCode;
    selector?: string;
    title: string;
    observedEvidence: Record<string, number | string | boolean>;
  };
  guideline: {
    id: string;
    version: string;
    title: string;
    classification: GuidelineClassification;
    evaluationMode: MotionGuidelineRule['evaluationMode'];
    citations: Array<{ title: string; source: string; tier: string; url: string }>;
  };
  remediation: {
    summary: string;
    steps: string[];
    agentGuidance: string;
    goodExample: string;
    browserCompatibility: MotionGuidelineRule['browserCompatibility'];
  };
  verification: {
    method: string;
    regressionChecks: string[];
  };
  copyablePrompt: string;
}

/**
 * Builds a traceable, self-contained remediation package that works both standalone
 * (copyable prompt without MCP) and inside MCP agent loops.
 */
export function prepareTraceableRemediation(params: {
  defect: MotionDefect;
  sourceUrl?: string;
}): TraceableRemediationPlan {
  const { defect, sourceUrl } = params;
  const rules = loadAllMotionGuidelines();
  const rule =
    (defect.ruleId ? getMotionGuidelineById(defect.ruleId) : undefined) ??
    rules.find((r) => r.detection.mappedDefectCodes.includes(defect.code)) ??
    rules[0];

  const evidenceLines = Object.entries(defect.measured)
    .map(([k, v]) => `- ${k}: ${String(v)}`)
    .join('\n');

  const promptLines = [
    `Fix verified motion finding [${rule.id} v${rule.version}] — ${rule.title}`,
    sourceUrl ? `Inspected target: ${sourceUrl}` : '',
    defect.selector ? `Affected selector: ${defect.selector}` : '',
    `Finding: ${defect.message}`,
    '',
    'Observed runtime evidence:',
    evidenceLines || '- (see attached telemetry)',
    '',
    `Remediation (${rule.classification}, ${rule.evaluationMode}):`,
    ...rule.remediation.steps.map((s, i) => `${i + 1}. ${s}`),
    '',
    `Agent guidance: ${rule.remediation.agentGuidance}`,
    `Browser compatibility (${rule.browserCompatibility.baseline}): ${rule.browserCompatibility.fallbackStrategy}`,
    '',
    'Reference pattern:',
    '```css',
    rule.examples.good.code,
    '```',
    '',
    'Verification:',
    ...rule.verification.regressionChecks.map((c) => `- ${c}`),
  ].filter(Boolean);

  return {
    traceId: `rem-${rule.id}-${Date.now()}`,
    createdAt: new Date().toISOString(),
    finding: {
      defectId: defect.id,
      code: defect.code,
      selector: defect.selector,
      title: defect.title,
      observedEvidence: defect.measured,
    },
    guideline: {
      id: rule.id,
      version: rule.version,
      title: rule.title,
      classification: rule.classification,
      evaluationMode: rule.evaluationMode,
      citations: rule.evidence.map((e) => ({
        title: e.title,
        source: e.source,
        tier: e.tier,
        url: e.url,
      })),
    },
    remediation: {
      summary: rule.remediation.summary,
      steps: rule.remediation.steps,
      agentGuidance: rule.remediation.agentGuidance,
      goodExample: rule.examples.good.code,
      browserCompatibility: rule.browserCompatibility,
    },
    verification: rule.verification,
    copyablePrompt: promptLines.join('\n'),
  };
}
