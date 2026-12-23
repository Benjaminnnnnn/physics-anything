import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  ActionStepSchema,
  type ActionStep,
  type DefectCode,
  type ImprovementStatus,
  type InspectionResult,
  type SiteAuditResult,
} from '../core/types.js';
import {
  buildComparisonResult,
  compareMotion,
  inspectMotion,
} from '../core/inspector.js';
import { extractMotion } from '../core/extractor.js';
import { auditSite } from '../core/site-auditor.js';
import { queryMotionGuidelines } from '../core/guidelines.js';
import {
  getMotionGuidelineById,
  prepareTraceableRemediation,
  searchMotionGuidelines,
} from '../core/guidance-registry.js';
import { buildMotionSpecFromInspection } from '../core/motion-spec.js';
import {
  sanitizeUntrustedWebString,
  validateInspectionUrl,
  validateMcpActions,
  wrapUntrustedTelemetry,
} from '../core/security.js';
import {
  getImprovementSummary,
  listImprovements,
  markImprovement,
  recordImprovementsFromInspection,
} from '../core/tracker.js';
import { startDemoServer } from '../demo/server.js';
import { MATERIALS, materialCss } from '../physics/index.js';
import { READERS, filmMotion, findMaterial, savedMotions } from '../film.js';

const VERSION: string = createRequire(import.meta.url)('../../package.json').version;

function resolveActions(input: {
  click?: string;
  hover?: string;
  actions?: ActionStep[];
}): ActionStep[] {
  if (input.actions && input.actions.length > 0) return input.actions;
  if (input.click) return [{ type: 'click', selector: input.click }];
  if (input.hover) return [{ type: 'hover', selector: input.hover }];
  return [];
}

function compactInspectionForAgent(result: InspectionResult) {
  return {
    schemaVersion: result.schemaVersion,
    meta: result.meta,
    summary: result.summary,
    defects: result.defects,
    animations: result.animations,
    layoutShifts: result.layoutShifts,
    longTasks: result.longTasks,
    cdpMetrics: result.cdpMetrics,
    reducedMotion: result.reducedMotion,
    exitCheck: result.exitCheck,
    artifacts: result.artifacts,
    frameStats: {
      sampleCount: result.frames.length,
      worstFrames: [...result.frames]
        .sort((a, b) => b.deltaMs - a.deltaMs)
        .slice(0, 8),
    },
  };
}

function compactSiteAuditForAgent(audit: SiteAuditResult) {
  return wrapUntrustedTelemetry(
    {
      schemaVersion: audit.schemaVersion,
      url: audit.url,
      title: sanitizeUntrustedWebString(audit.title, 120),
      auditedAt: audit.auditedAt,
      summary: audit.summary,
      rubric: audit.rubric,
      discoveredTriggers: audit.discoveredTriggers.map((t) => ({
        ...t,
        label: sanitizeUntrustedWebString(t.label, 60),
      })),
      scenes: audit.scenes.map((s) => ({
        id: s.id,
        kind: s.kind,
        label: sanitizeUntrustedWebString(s.label, 60),
        selector: s.selector,
        score: s.score,
        grade: s.grade,
        avgFps: s.avgFps,
        droppedFrames: s.droppedFrames,
        clsMidTransition: s.clsMidTransition,
        layoutCountDelta: s.layoutCountDelta,
        defectCount: s.defectCount,
        layerCount: s.layers.length,
      })),
      layers: audit.layers,
      prompts: audit.prompts,
    },
    audit.url
  );
}

export async function runMcpServer(): Promise<void> {
  const server = new McpServer({
    name: 'physics-anything',
    version: VERSION,
  });

  // Real-world physics: list the measured materials, or get one as ready-to-paste CSS
  server.tool(
    'get_physics_motion',
    'Turn real-world physics into UI motion. Call with no arguments to list materials measured from real footage (rubber ball, spinning coin, soft-close door, Newton\'s cradle, jelly, balloon...) with when to use each, including AI app moments such as thinking, agent hand-off, task finished, refused action and document panel. Call with a material to get CSS keyframes that use only transform and opacity and respect prefers-reduced-motion.',
    {
      material: z.string().optional().describe('Material id from the list, e.g. "ball"'),
      component: z.string().optional().describe('Component to move: card, button, row, list, tag, wait, like, badge or panel. Must be one the material fits'),
      strength: z.enum(['subtle', 'clear', 'full']).optional().describe('How hard it lands. subtle (default) for everyday interface, clear for a moment that matters, full only for play or celebration'),
      format: z.enum(['keyframes', 'linear']).optional().describe('linear gives one easing curve for a CSS transition, for motions with a single moving value. Default keyframes'),
      durationMs: z.number().optional().describe('Length in ms. Leave it out: a lower drop is already shorter'),
    },
    async ({ material, component, durationMs, strength, format }) => {
      const reply = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] });
      if (!material) {
        return reply([...MATERIALS, ...savedMotions()].map(({ id, name, line, job, fits, ms, min, max }) => ({ id, name, line, job, fits, ms, min, max })));
      }
      try {
        const m = findMaterial(material);
        return reply({ name: m.name, line: m.line, measured: m.facts, how: m.how, source: m.source, css: materialCss(m, { component, durationMs, strength, format }) });
      } catch (err) {
        return { isError: true, ...reply({ error: err instanceof Error ? err.message : String(err) }) };
      }
    }
  );

  server.tool(
    'film_motion',
    'Turn a video of a real thing (a ball bouncing, a door closing) into a reusable motion saved in motions/. Two steps: call with only a clip to see a sheet of frames with pixel rulers, then call again with "at" and "frame" pointing at the moving thing. The second sheet shows a red circle on what was followed: check it stays on the thing in every frame. Readings that may be wrong are not saved. Then use get_physics_motion with the saved id.',
    {
      clip: z.string().describe('Path of a video on this computer'),
      at: z.tuple([z.number(), z.number()]).optional().describe('[x, y] of the thing to follow, in the pixels shown on the sheet'),
      frame: z.number().optional().describe('Frame number that "at" refers to'),
      start: z.number().optional().describe('Seconds into the clip to start. Five seconds are read'),
      follow: z.enum(READERS).optional().describe('Force one way of following it, when the suggested one drifts'),
      name: z.string().optional().describe('Name to save it under'),
      force: z.boolean().optional().describe('Save despite a warning. Only after checking the circle on the sheet'),
    },
    async ({ clip, ...options }) => {
      try {
        const { sheet, motion, ...result } = await filmMotion(clip, options);
        const { curve: _curve, ...shown } = motion ?? {};
        return {
          content: [
            { type: 'text' as const, text: JSON.stringify({ ...result, motion: motion && shown }, null, 2) },
            { type: 'image' as const, data: sheet!.toString('base64'), mimeType: 'image/jpeg' },
          ],
        };
      } catch (err) {
        return { isError: true, content: [{ type: 'text' as const, text: err instanceof Error ? err.message : String(err) }] };
      }
    }
  );

  // Compact Retrieval Tool A: search_motion_guidelines (Step 1 of 2-step retrieval)
  server.tool(
    'search_motion_guidelines',
    'Compactly search versioned Physics Anything guidelines by motion intent, problem description, category, interaction type, or defectCode. Returns lightweight rule summaries ({id, version, title, classification, summary}) to preserve agent context — follow up with get_motion_guideline(id) for full details.',
    {
      query: z.string().optional().describe('2-5 word motion query (e.g. "interruptible drawer", "reduced motion", "layout shift", "scroll driven")'),
      category: z
        .enum([
          'motion-intent',
          'temporal-behavior',
          'spatial-behavior',
          'interaction-quality',
          'accessibility',
          'performance-reliability',
          'implementation-guidance',
        ])
        .optional(),
      classification: z.enum(['requirement', 'recommendation', 'design-judgment', 'experimental']).optional(),
      interaction: z.string().optional().describe('Interaction type (e.g. drawer, modal, menu, accordion, scroll-reveal, toggle)'),
      defectCode: z.string().optional().describe('Defect code returned by inspect/audit tools'),
      limit: z.number().int().min(1).max(12).default(5),
    },
    async (args) => {
      const matches = searchMotionGuidelines(args);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ count: matches.length, matches }, null, 2),
          },
        ],
      };
    }
  );

  // Compact Retrieval Tool B: get_motion_guideline (Step 2 of 2-step retrieval)
  server.tool(
    'get_motion_guideline',
    'Retrieve the full versioned specification, evidence hierarchy citations, applicability/exclusions, false positives, good/bad examples, Baseline browser compatibility, and verification checks for a specific stable rule ID (e.g. "INT-003", "PERF-001", "A11Y-001").',
    {
      id: z.string().describe('Stable rule ID (e.g. INT-003, PERF-001, A11Y-001) or legacy guideline ID'),
    },
    async (args) => {
      const rule = getMotionGuidelineById(args.id);
      if (!rule) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                error: 'GUIDELINE_NOT_FOUND',
                message: `No motion guideline found for ID "${args.id}". Call search_motion_guidelines first.`,
              }),
            },
          ],
        };
      }
      return {
        content: [{ type: 'text', text: JSON.stringify(rule, null, 2) }],
      };
    }
  );

  // Canonical MotionSpec Inspection Tool: inspect_motion_spec
  server.tool(
    'inspect_motion_spec',
    'Capture live browser motion and return a validated canonical MotionSpec (v1.0.0) distinguishing measured vs. inferred parameters, opaque surfaces, unknown parameters, and limitations, alongside deterministic audit findings (including optional INT-003 interruptibility and A11Y-001 reduced-motion checks).',
    {
      url: z.string().url().describe('Target http/https URL (localhost permitted for local dev; metadata/private LAN blocked)'),
      click: z.string().optional().describe('CSS selector to click to trigger motion'),
      hover: z.string().optional().describe('CSS selector to hover to trigger motion'),
      closeClick: z.string().optional().describe('Optional close/reverse selector to verify exit and interruptibility'),
      targetSelector: z.string().optional().describe('Primary animated element selector for INT-003 interruptibility probe'),
      actions: z.array(ActionStepSchema).optional(),
      durationMs: z.number().int().min(150).max(10000).default(1000),
      checkReducedMotion: z.boolean().default(true),
      checkInterruptibility: z.boolean().default(false).describe('Probe mid-flight reversal (INT-003); requires targetSelector and closeClick or toggle click'),
      interruptAfterMs: z.number().int().min(40).max(1500).optional(),
    },
    async (args) => {
      validateInspectionUrl(args.url);
      const actions = validateMcpActions(resolveActions(args));
      const closeActions = args.closeClick
        ? validateMcpActions([{ type: 'click', selector: args.closeClick }])
        : undefined;

      const result = await inspectMotion({
        url: args.url,
        actions,
        closeActions,
        durationMs: args.durationMs,
        generateArtifacts: false,
        checkReducedMotion: args.checkReducedMotion,
        checkInterruptibility:
          args.checkInterruptibility && args.targetSelector
            ? {
                targetSelector: args.targetSelector,
                reverseActions: closeActions ?? actions,
                triggerSelector: args.click,
                interruptAfterMs: args.interruptAfterMs,
              }
            : undefined,
      });

      const interruptMap =
        result.interruptibility && args.targetSelector
          ? new Map([[args.targetSelector, result.interruptibility]])
          : undefined;
      const transformOriginMap = new Map(
        result.animations
          .filter((a) => a.transformOrigin)
          .map((a) => [a.targetSelector, a.transformOrigin!])
      );

      const motionSpec = buildMotionSpecFromInspection({
        inspection: result,
        trajectories: result.trajectories ?? [],
        opaqueSurfaces: result.opaqueSurfaces ?? [],
        interruptibilityBySelector: interruptMap,
        transformOriginBySelector: transformOriginMap,
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              wrapUntrustedTelemetry(
                {
                  motionSpec,
                  summary: result.summary,
                  defects: result.defects,
                },
                args.url
              ),
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Remediation Tool: prepare_remediation
  server.tool(
    'prepare_remediation',
    'Generate a traceable remediation plan linking a specific defect finding to its authoritative versioned guideline, observed runtime evidence, targeted code guidance, Baseline fallback notes, verification checks, and a standalone copyable prompt.',
    {
      defectCode: z.enum([
        'FRAME_DROP',
        'NON_COMPOSITED_ANIMATION',
        'LAYOUT_SHIFT_MID_TRANSITION',
        'LAYOUT_THRASHING',
        'DURATION_MISMATCH',
        'EASING_MISMATCH',
        'ROBOTIC_DEFAULT_MOTION',
        'MISSING_EXIT_TRANSITION',
        'UNCOORDINATED_STAGGER',
        'MISSING_REDUCED_MOTION',
        'NON_INTERRUPTIBLE_TRANSITION',
      ]),
      selector: z.string().optional(),
      title: z.string().optional(),
      message: z.string().optional(),
      sourceUrl: z.string().optional(),
      measured: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])).default({}),
    },
    async (args) => {
      const plan = prepareTraceableRemediation({
        sourceUrl: args.sourceUrl,
        defect: {
          id: `finding:${args.defectCode.toLowerCase()}:${args.selector ?? 'target'}`,
          code: args.defectCode as DefectCode,
          category: 'interaction',
          severity: 'warning',
          title: args.title ?? args.defectCode,
          message: args.message ?? `Observed ${args.defectCode} on ${args.selector ?? 'target'}.`,
          selector: args.selector,
          measured: args.measured,
          fixHint: '',
        },
      });
      return {
        content: [{ type: 'text', text: JSON.stringify(plan, null, 2) }],
      };
    }
  );

  // Verification Tool: verify_motion_fix
  server.tool(
    'verify_motion_fix',
    'Verify whether a local code fix resolved one or more motion findings by re-capturing the updated localhost URL, running performance + accessibility + optional INT-003 interruptibility checks, and returning a structured pass/fail verdict with residual defects.',
    {
      url: z.string().url().describe('Updated local/staging URL after applying the fix'),
      expectedResolvedCodes: z.array(z.string()).default([]).describe('Defect codes expected to be resolved (e.g. ["NON_INTERRUPTIBLE_TRANSITION", "MISSING_REDUCED_MOTION"])'),
      click: z.string().optional(),
      closeClick: z.string().optional(),
      targetSelector: z.string().optional(),
      checkReducedMotion: z.boolean().default(true),
      checkInterruptibility: z.boolean().default(false),
      interruptAfterMs: z.number().int().min(40).max(1500).optional(),
      durationMs: z.number().int().min(150).max(10000).default(1000),
    },
    async (args) => {
      validateInspectionUrl(args.url);
      const actions = validateMcpActions(resolveActions(args));
      const closeActions = args.closeClick
        ? validateMcpActions([{ type: 'click', selector: args.closeClick }])
        : undefined;

      const after = await inspectMotion({
        url: args.url,
        actions,
        closeActions,
        durationMs: args.durationMs,
        generateArtifacts: false,
        checkReducedMotion: args.checkReducedMotion,
        checkInterruptibility:
          args.checkInterruptibility && args.targetSelector
            ? {
                targetSelector: args.targetSelector,
                reverseActions: closeActions ?? actions,
                triggerSelector: args.click,
                interruptAfterMs: args.interruptAfterMs,
              }
            : undefined,
      });

      const remainingCodes = new Set(after.defects.map((d) => d.code));
      const stillPresent = args.expectedResolvedCodes.filter((c) => remainingCodes.has(c as DefectCode));
      const verified = stillPresent.length === 0 && after.summary.criticalCount === 0;

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              wrapUntrustedTelemetry(
                {
                  verified,
                  verificationState: verified ? 'verified-implementation' : 'observed-live',
                  expectedResolvedCodes: args.expectedResolvedCodes,
                  unresolvedExpectedCodes: stillPresent,
                  summary: after.summary,
                  interruptibility: after.interruptibility,
                  reducedMotion: after.reducedMotion,
                  remainingDefects: after.defects,
                },
                args.url
              ),
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Tool 1: audit_site (Full-site Director of Motion Design audit — zero selectors required)
  server.tool(
    'audit_site',
    'Act as a Director of Motion Design and objectively audit an ENTIRE website by default (no CSS selectors required): auto-discovers interactive controls across the page, tests Page Load + Scroll Reveals + Interactive Controls + WCAG prefers-reduced-motion, returns an overall Motion Score, 5-pillar Director Rubric, navigable scene/layer tree, prioritized improvements, and ready-to-paste fix prompts. Also records open findings in the improvement tracker.',
    {
      url: z.string().url().describe('Target website URL to audit across the entire page'),
      focusSelector: z.string().optional().describe('Optional CSS selector to prioritize in addition to full-site discovery'),
      maxInteractions: z.number().int().min(0).max(5).default(3).describe('Max auto-discovered interactive triggers to audit (default 3)'),
      includeScroll: z.boolean().default(true).describe('Audit scroll reveals & sticky headers on scrollable pages'),
      checkReducedMotion: z.boolean().default(true).describe('Verify WCAG 2.2 SC 2.3.3 prefers-reduced-motion compliance'),
      viewportWidth: z.number().int().min(320).max(3840).default(1280),
      viewportHeight: z.number().int().min(240).max(2160).default(720),
    },
    async (args) => {
      validateInspectionUrl(args.url);
      const audit = await auditSite({
        url: args.url,
        focusSelector: args.focusSelector,
        maxInteractions: args.maxInteractions,
        includeScroll: args.includeScroll,
        checkReducedMotion: args.checkReducedMotion,
        viewport: { width: args.viewportWidth, height: args.viewportHeight },
        captureFrames: false,
        trackImprovements: true,
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(compactSiteAuditForAgent(audit), null, 2),
          },
        ],
      };
    }
  );

  // Tool 2: get_motion_guidelines (Authoritative Motion Director Playbook & Component Presets)
  server.tool(
    'get_motion_guidelines',
    'Get objective Director of Motion Design guidelines, W3C/web.dev/Material 3/Apple HIG/WCAG 2.2 rules, duration & easing token scales, spring physics presets, and copy-paste CSS/Framer Motion component recipes. Filter optionally by topic, defectCode, or componentType.',
    {
      topic: z.string().optional().describe('Optional topic filter (e.g. compositor, cls, easing, duration, exit, stagger, interruptibility, reduced-motion)'),
      defectCode: z
        .enum([
          'FRAME_DROP',
          'NON_COMPOSITED_ANIMATION',
          'LAYOUT_SHIFT_MID_TRANSITION',
          'LAYOUT_THRASHING',
          'DURATION_MISMATCH',
          'EASING_MISMATCH',
          'ROBOTIC_DEFAULT_MOTION',
          'MISSING_EXIT_TRANSITION',
          'UNCOORDINATED_STAGGER',
          'MISSING_REDUCED_MOTION',
        ])
        .optional()
        .describe('Optional defect code returned by audit_site or inspect_motion'),
      componentType: z
        .string()
        .optional()
        .describe('Optional component recipe filter (drawer, modal, dropdown, toast, tabs, scroll-reveal, button)'),
    },
    async (args) => {
      const result = queryMotionGuidelines({
        topic: args.topic,
        defectCode: args.defectCode as DefectCode | undefined,
        componentType: args.componentType,
      });
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(result, null, 2),
          },
        ],
      };
    }
  );

  // Tool 3: manage_improvements (Track, mark, and verify motion fixes across sessions)
  server.tool(
    'manage_improvements',
    'Track and update motion design improvements across a project: list open/fixed/verified items from .physics-anything/improvements.json, mark specific improvements as in_progress/fixed/verified/wont_fix with notes, or view an overall progress summary.',
    {
      action: z.enum(['summary', 'list', 'mark']).default('summary').describe('Action to perform on tracked motion improvements'),
      id: z.string().optional().describe('Improvement ID or CSS selector (required when action="mark")'),
      status: z
        .enum(['open', 'in_progress', 'fixed', 'verified', 'wont_fix'])
        .optional()
        .describe('Filter status (for list) or target status (for mark)'),
      url: z.string().optional().describe('Optional URL filter'),
      note: z.string().optional().describe('Optional developer/agent note when marking an improvement'),
    },
    async (args) => {
      if (args.action === 'mark') {
        if (!args.id || !args.status) {
          throw new Error('action="mark" requires both id and status.');
        }
        const updated = await markImprovement(args.id, args.status as ImprovementStatus, args.note);
        if (!updated) {
          throw new Error(`No tracked improvement matched id/selector "${args.id}". Run audit_site or action="list" first.`);
        }
        return {
          content: [{ type: 'text', text: JSON.stringify(updated, null, 2) }],
        };
      }
      if (args.action === 'list') {
        const items = await listImprovements({
          url: args.url,
          status: args.status as ImprovementStatus | undefined,
        });
        return {
          content: [{ type: 'text', text: JSON.stringify({ count: items.length, items }, null, 2) }],
        };
      }
      const summary = await getImprovementSummary(args.url);
      return {
        content: [{ type: 'text', text: JSON.stringify(summary, null, 2) }],
      };
    }
  );

  // Tool 4: extract_motion (Steal motion tokens, springs & staggers from any URL)
  server.tool(
    'extract_motion',
    'Steal motion from any URL (e.g. linear.app, stripe.com, vercel.com): captures live browser easing curves, durations, spring physics (stiffness/damping/mass), and stagger rhythms during an interaction, returning a reusable Motion Token Spec (JSON + CSS custom properties + Framer Motion TypeScript config + interactive replay HTML).',
    {
      url: z.string().url().describe('Target URL to extract motion tokens from'),
      click: z.string().optional().describe('CSS selector to click to trigger the motion'),
      hover: z.string().optional().describe('CSS selector to hover to trigger the motion'),
      actions: z.array(ActionStepSchema).optional().describe('Optional multi-step Playwright action sequence'),
      durationMs: z.number().int().min(200).max(10000).default(1200).describe('Capture window in ms'),
      viewportWidth: z.number().int().min(320).max(3840).default(1280),
      viewportHeight: z.number().int().min(240).max(2160).default(720),
      outputDir: z.string().optional().describe('Directory to save tokens.json, motion-tokens.css, motion-tokens.ts, and extract-report.html'),
    },
    async (args) => {
      validateInspectionUrl(args.url);
      const actions = validateMcpActions(resolveActions(args));
      const outDir = args.outputDir ?? path.join(process.cwd(), '.physics-anything', `mcp-extract-${Date.now()}`);

      const spec = await extractMotion({
        url: args.url,
        actions,
        durationMs: args.durationMs,
        viewport: { width: args.viewportWidth, height: args.viewportHeight },
        outputDir: outDir,
        generateArtifacts: true,
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(spec, null, 2),
          },
        ],
      };
    }
  );

  // Tool 2: inspect_motion (Performance + Feel & Taste Engine)
  server.tool(
    'inspect_motion',
    'Inspect UI motion for BOTH performance (60fps frame drops, layout thrashing, non-composited animations, mid-transition CLS) AND feel/taste (robotic default ease/linear/0ms pops, missing exit transitions, uncoordinated sibling staggers, prefers-reduced-motion). Returns machine-readable JSON defects with actionable fix hints plus an inline contact-sheet image.',
    {
      url: z.string().url().describe('Target page URL (e.g. http://localhost:3000)'),
      click: z.string().optional().describe('CSS selector to click to trigger the entrance transition'),
      hover: z.string().optional().describe('CSS selector to hover to trigger the transition'),
      closeClick: z.string().optional().describe('Optional CSS selector to close/dismiss the element to check for missing exit transitions'),
      actions: z.array(ActionStepSchema).optional().describe('Optional multi-step Playwright action sequence'),
      closeActions: z.array(ActionStepSchema).optional().describe('Optional multi-step close sequence for exit transition verification'),
      durationMs: z.number().int().min(150).max(10000).default(1100).describe('Telemetry capture window in ms after interaction'),
      viewportWidth: z.number().int().min(320).max(3840).default(1280),
      viewportHeight: z.number().int().min(240).max(2160).default(720),
      outputDir: z.string().optional().describe('Directory to save report.json, contact-sheet.png, and report.html'),
      expectedDurationMs: z.number().positive().optional().describe('Optional expected animation duration in ms'),
      expectedEasing: z.string().optional().describe('Optional expected CSS easing function (e.g. cubic-bezier(0.16, 1, 0.3, 1))'),
      checkReducedMotion: z.boolean().default(false).describe('Verify prefers-reduced-motion: reduce disables spatial travel'),
      includeContactSheetImage: z.boolean().default(true).describe('Include contact-sheet.png as an inline MCP image block'),
      exportVideo: z.boolean().default(false).describe('Export MP4/GIF if ffmpeg is available'),
    },
    async (args) => {
      validateInspectionUrl(args.url);
      const actions = validateMcpActions(resolveActions(args));
      const closeActions = args.closeActions?.length
        ? validateMcpActions(args.closeActions)
        : args.closeClick
          ? [{ type: 'click' as const, selector: args.closeClick }]
          : undefined;
      const outDir = args.outputDir ?? path.join(process.cwd(), '.physics-anything', `mcp-inspect-${Date.now()}`);

      const result = await inspectMotion({
        url: args.url,
        actions,
        closeActions,
        durationMs: args.durationMs,
        viewport: { width: args.viewportWidth, height: args.viewportHeight },
        outputDir: outDir,
        generateArtifacts: true,
        exportVideo: args.exportVideo,
        checkReducedMotion: args.checkReducedMotion,
        thresholds: {
          expectedDurationMs: args.expectedDurationMs,
          expectedEasing: args.expectedEasing,
        },
      });

      await recordImprovementsFromInspection(result);

      const content: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; data: string; mimeType: string }
      > = [
        {
          type: 'text',
          text: JSON.stringify(compactInspectionForAgent(result), null, 2),
        },
      ];

      if (args.includeContactSheetImage && result.artifacts?.contactSheetPath) {
        try {
          const imgBuf = await fs.readFile(result.artifacts.contactSheetPath);
          content.push({
            type: 'image',
            data: imgBuf.toString('base64'),
            mimeType: 'image/png',
          });
        } catch {
          // Non-fatal
        }
      }

      return { content };
    }
  );

  // Tool 3: compare_motion
  server.tool(
    'compare_motion',
    'Compare UI motion telemetry before and after a code fix and generate a shareable split-screen Before/After HTML report + HUD video/GIF. Provide either two URLs (beforeUrl + afterUrl) OR a saved baselineJsonPath plus afterUrl.',
    {
      beforeUrl: z.string().url().optional().describe('Baseline URL before fixes'),
      baselineJsonPath: z.string().optional().describe('Path to a prior report.json to compare against afterUrl'),
      afterUrl: z.string().url().describe('Updated URL after fixes'),
      click: z.string().optional().describe('CSS selector to click'),
      hover: z.string().optional().describe('CSS selector to hover'),
      closeClick: z.string().optional().describe('Optional close selector for exit transition verification'),
      actions: z.array(ActionStepSchema).optional().describe('Optional multi-step action sequence'),
      durationMs: z.number().int().min(150).max(10000).default(1100),
      outputDir: z.string().optional().describe('Output directory for comparison report, contact sheet, and video'),
      checkReducedMotion: z.boolean().default(false),
      exportVideo: z.boolean().default(true).describe('Export shareable split-screen HUD MP4/GIF if ffmpeg is installed'),
      includeContactSheetImage: z.boolean().default(true),
    },
    async (args) => {
      validateInspectionUrl(args.afterUrl);
      if (args.beforeUrl) validateInspectionUrl(args.beforeUrl);
      const actions = validateMcpActions(resolveActions(args));
      const closeActions = args.closeClick
        ? [{ type: 'click' as const, selector: args.closeClick }]
        : undefined;
      const outDir = args.outputDir ?? path.join(process.cwd(), '.physics-anything', `mcp-compare-${Date.now()}`);

      if (args.baselineJsonPath && !args.beforeUrl) {
        const baselineRaw = await fs.readFile(args.baselineJsonPath, 'utf8');
        const before = JSON.parse(baselineRaw) as InspectionResult;
        const after = await inspectMotion({
          url: args.afterUrl,
          actions,
          closeActions,
          label: 'after',
          durationMs: args.durationMs,
          outputDir: outDir,
          generateArtifacts: true,
          exportVideo: false,
          checkReducedMotion: args.checkReducedMotion,
        });
        const comparison = buildComparisonResult(before, after);
        comparison.artifacts = after.artifacts;
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  delta: comparison.delta,
                  resolvedDefects: comparison.resolvedDefects,
                  remainingDefects: comparison.remainingDefects,
                  newDefects: comparison.newDefects,
                  afterSummary: after.summary,
                  artifacts: comparison.artifacts,
                },
                null,
                2
              ),
            },
          ],
        };
      }

      if (!args.beforeUrl) {
        throw new Error('Provide either beforeUrl or baselineJsonPath along with afterUrl.');
      }

      const comparison = await compareMotion({
        before: {
          url: args.beforeUrl,
          actions,
          closeActions,
          label: 'before',
          durationMs: args.durationMs,
          checkReducedMotion: args.checkReducedMotion,
        },
        after: {
          url: args.afterUrl,
          actions,
          closeActions,
          label: 'after',
          durationMs: args.durationMs,
          checkReducedMotion: args.checkReducedMotion,
        },
        outputDir: outDir,
        generateArtifacts: true,
        exportVideo: args.exportVideo,
      });

      const content: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; data: string; mimeType: string }
      > = [
        {
          type: 'text',
          text: JSON.stringify(
            {
              delta: comparison.delta,
              resolvedDefects: comparison.resolvedDefects,
              remainingDefects: comparison.remainingDefects,
              newDefects: comparison.newDefects,
              beforeSummary: comparison.before.summary,
              afterSummary: comparison.after.summary,
              artifacts: comparison.artifacts,
            },
            null,
            2
          ),
        },
      ];

      if (args.includeContactSheetImage && comparison.artifacts?.contactSheetPath) {
        try {
          const imgBuf = await fs.readFile(comparison.artifacts.contactSheetPath);
          content.push({
            type: 'image',
            data: imgBuf.toString('base64'),
            mimeType: 'image/png',
          });
        } catch {
          // Non-fatal
        }
      }

      return { content };
    }
  );

  // Tool 4: run_motion_demo
  server.tool(
    'run_motion_demo',
    'Spin up the bundled broken-vs-fixed demo workspace, run Performance + Feel & Taste inspection on both states (including exit transition and reduced-motion verification), and generate the shareable Before/After HTML report, contact sheet, and HUD video/GIF.',
    {
      outputDir: z.string().optional().describe('Output directory for demo artifacts'),
      exportVideo: z.boolean().default(true),
    },
    async (args) => {
      const serverHandle = await startDemoServer(0);
      try {
        const outDir = args.outputDir ?? path.join(process.cwd(), '.physics-anything', 'demo');
        const comparison = await compareMotion({
          before: {
            url: serverHandle.brokenUrl,
            actions: [{ type: 'click', selector: '#open-drawer-btn' }],
            closeActions: [{ type: 'click', selector: '#close-drawer-btn' }],
            label: 'broken',
            durationMs: 1050,
            checkReducedMotion: true,
          },
          after: {
            url: serverHandle.fixedUrl,
            actions: [{ type: 'click', selector: '#open-drawer-btn' }],
            closeActions: [{ type: 'click', selector: '#close-drawer-btn' }],
            label: 'fixed',
            durationMs: 1050,
            checkReducedMotion: true,
          },
          outputDir: outDir,
          generateArtifacts: true,
          exportVideo: args.exportVideo,
        });

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  delta: comparison.delta,
                  beforeSummary: comparison.before.summary,
                  afterSummary: comparison.after.summary,
                  resolvedDefects: comparison.resolvedDefects,
                  remainingDefects: comparison.remainingDefects,
                  artifacts: comparison.artifacts,
                },
                null,
                2
              ),
            },
          ],
        };
      } finally {
        await serverHandle.close();
      }
    }
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
}
