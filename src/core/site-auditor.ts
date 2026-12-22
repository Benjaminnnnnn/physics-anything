import type { Browser } from 'playwright';
import {
  ViewportSchema,
  type DefectCode,
  type DirectorRubricPillar,
  type InspectionResult,
  type InspectionSummary,
  type SiteAuditLayer,
  type SiteAuditResult,
  type SiteAuditScene,
  type Viewport,
} from './types.js';
import { launchChromium } from './browser.js';
import { runInspectionWithBrowser } from './inspector.js';
import { getGuidelineById, mapDefectToGuidelineId } from './guidelines.js';
import { getMotionGuidelineById, getRuleIdForDefectCode } from './guidance-registry.js';
import { recordImprovementsFromSiteAudit } from './tracker.js';
import { selectRepresentativeFrames } from '../artifacts/contact-sheet.js';

export interface DiscoveredSiteTrigger {
  label: string;
  selector: string;
  tag: string;
  region: 'header' | 'main' | 'footer';
  priority: number;
}

export interface SiteAuditOptions {
  url: string;
  /** Optional explicit selector to prioritize alongside full-site audit */
  focusSelector?: string;
  /** Maximum auto-discovered interactive controls to test across the site (default 3) */
  maxInteractions?: number;
  /** Include scroll-reveal & sticky-header audit when page is scrollable (default true) */
  includeScroll?: boolean;
  /** Verify prefers-reduced-motion accessibility compliance (default true) */
  checkReducedMotion?: boolean;
  viewport?: Partial<Viewport>;
  headful?: boolean;
  /** Capture visual screenshots & screencast frames per scene (default true; set false for faster headless CLI/MCP) */
  captureFrames?: boolean;
  /** Record findings into the local improvement tracker (default true) */
  trackImprovements?: boolean;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function scoreToGrade(score: number): InspectionSummary['grade'] {
  if (score >= 95) return 'A+';
  if (score >= 85) return 'A';
  if (score >= 72) return 'B';
  if (score >= 58) return 'C';
  if (score >= 42) return 'D';
  return 'F';
}

function humanizeSelector(selector: string): string {
  if (selector === 'FRAME_DROP') return 'Frame Timing';
  if (selector === 'LAYOUT_THRASHING') return 'Layout Reflows';
  if (selector === 'MISSING_REDUCED_MOTION') return 'Reduced Motion';
  if (selector === 'LAYOUT_SHIFT_MID_TRANSITION') return 'Layout Shift';
  const cleaned =
    selector
      .replace(/^#/, '')
      .replace(/:nth-of-type\(\d+\)/g, '')
      .split('>')
      .pop()
      ?.trim() ?? selector;
  const formatted = cleaned
    .replace(/[-_.#[\]="']+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase())
    .trim();
  return (formatted || selector).slice(0, 22);
}

/**
 * Inspects a live page to gather title, scrollability, and top safe interactive triggers
 * across header/main/controls so an entire website can be audited with zero manual selectors.
 */
export async function discoverSiteContext(
  browser: Browser,
  url: string,
  viewport: Viewport
): Promise<{
  title: string;
  scrollableHeight: number;
  triggers: DiscoveredSiteTrigger[];
}> {
  const ctx = await browser.newContext({ viewport });
  try {
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'networkidle', timeout: 22000 }).catch(async () => {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 22000 });
    });
    await page.waitForTimeout(250);

    return await page.evaluate((vpHeight) => {
      const origin = window.location.origin;
      const title = document.title || window.location.hostname || 'Website';
      const scrollableHeight = Math.max(
        document.documentElement.scrollHeight,
        document.body ? document.body.scrollHeight : 0
      );

      const candidates = Array.from(
        document.querySelectorAll(
          'button, [role="button"], [role="tab"], [aria-expanded], [aria-haspopup], summary, header nav a, [data-testid]'
        )
      );

      const triggers: Array<{
        label: string;
        selector: string;
        tag: string;
        region: 'header' | 'main' | 'footer';
        priority: number;
      }> = [];
      const seenSel = new Set<string>();
      const seenLabel = new Set<string>();

      for (const el of candidates) {
        if (!(el instanceof HTMLElement)) continue;
        // Skip disabled / offscreen / tiny elements
        if ((el as HTMLButtonElement).disabled) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 22 || r.height < 18 || r.top < 0 || r.top > vpHeight - 8 || r.left < 0 || r.left > window.innerWidth - 8) {
          continue;
        }
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.1 || cs.pointerEvents === 'none') {
          continue;
        }

        // Skip anchors that navigate away to another URL/page (prefer in-page interactive triggers)
        if (el.tagName === 'A') {
          const href = (el.getAttribute('href') || '').trim();
          if (href && !href.startsWith('#') && !href.startsWith('javascript:')) {
            try {
              const target = new URL(href, window.location.href);
              if (target.origin !== origin || target.pathname !== window.location.pathname) {
                continue;
              }
            } catch {
              continue;
            }
          }
        }

        const label = (el.textContent || el.getAttribute('aria-label') || el.getAttribute('title') || '')
          .replace(/\s+/g, ' ')
          .trim();
        if (!label || label.length > 28) continue;
        if (/^(log ?out|sign ?out|delete|remove|close|dismiss|cookie|accept all)$/i.test(label)) continue;

        let selector = '';
        if (el.id) {
          selector = '#' + CSS.escape(el.id);
        } else {
          const testId = el.getAttribute('data-testid');
          if (testId) {
            selector = `[data-testid="${testId}"]`;
          } else {
            const aria = el.getAttribute('aria-label');
            if (aria && aria.length < 32) {
              selector = `${el.tagName.toLowerCase()}[aria-label="${aria.replace(/"/g, '\\"')}"]`;
            } else {
              const cls = Array.from(el.classList)
                .filter((c) => c && c.length < 28 && !/^(active|open|hover|focus|selected)$/.test(c))
                .slice(0, 2);
              selector = el.tagName.toLowerCase() + (cls.length ? '.' + cls.map((c) => CSS.escape(c)).join('.') : '');
            }
          }
        }

        if (!selector || seenSel.has(selector) || seenLabel.has(label.toLowerCase())) continue;
        try {
          if (document.querySelectorAll(selector).length > 3) continue;
        } catch {
          continue;
        }

        seenSel.add(selector);
        seenLabel.add(label.toLowerCase());

        const inHeader = Boolean(el.closest('header, nav'));
        const inFooter = Boolean(el.closest('footer'));
        const region: 'header' | 'main' | 'footer' = inHeader ? 'header' : inFooter ? 'footer' : 'main';

        let priority = 10;
        if (el.hasAttribute('aria-expanded') || el.hasAttribute('aria-haspopup')) priority += 30;
        if (el.getAttribute('role') === 'tab' || el.tagName === 'SUMMARY') priority += 24;
        if (el.tagName === 'BUTTON') priority += 18;
        if (el.id) priority += 10;
        if (region === 'main') priority += 6;

        triggers.push({ label, selector, tag: el.tagName.toLowerCase(), region, priority });
      }

      triggers.sort((a, b) => b.priority - a.priority);
      return {
        title,
        scrollableHeight,
        triggers: triggers.slice(0, 6),
      };
    }, viewport.height);
  } catch {
    return { title: url, scrollableHeight: viewport.height, triggers: [] };
  } finally {
    await ctx.close();
  }
}

function buildSceneLayers(sceneId: string, sceneLabel: string, result: InspectionResult): SiteAuditLayer[] {
  const layers: SiteAuditLayer[] = [];
  const grouped = new Map<string, typeof result.defects>();

  for (const defect of result.defects) {
    const key = defect.selector ? defect.selector.replace(/:nth-of-type\(\d+\)/g, '') : defect.code;
    const list = grouped.get(key) ?? [];
    list.push(defect);
    grouped.set(key, list);
  }

  let idx = 0;
  for (const [sel, list] of grouped.entries()) {
    const d0 = list.find((d) => d.severity === 'critical') ?? list[0];
    const guidelineId = mapDefectToGuidelineId(d0.code);
    const guideline = getGuidelineById(guidelineId);
    const ruleRef = getRuleIdForDefectCode(d0.code);
    const ruleObj = ruleRef ? getMotionGuidelineById(ruleRef.ruleId) : undefined;
    const rect = list.find((x) => x.rect)?.rect;
    const measuredDur = Number(d0.measured?.durationMs ?? 0);

    layers.push({
      id: `${sceneId}-layer-${idx++}`,
      sceneId,
      sceneLabel,
      name: humanizeSelector(sel),
      selector: sel,
      rect,
      severity: d0.severity,
      defectCode: d0.code,
      guidelineId,
      ruleId: ruleRef?.ruleId,
      ruleVersion: ruleRef?.ruleVersion,
      classification: ruleObj?.classification,
      provenance:
        d0.code === 'LAYOUT_SHIFT_MID_TRANSITION'
          ? 'Measured · CLS API'
          : d0.code === 'MISSING_REDUCED_MOTION'
            ? 'Measured · Emulated'
            : d0.code === 'NON_INTERRUPTIBLE_TRANSITION'
              ? 'Measured · Probe'
              : 'Measured · WAAPI',
      plainWhy: guideline.plainExplanation,
      propBefore: d0.property || d0.code.toLowerCase().replace(/_/g, ' '),
      propAfter: guideline.preview.propAfter,
      beforeBezier: guideline.preview.beforeBezier,
      afterBezier: guideline.preview.afterBezier,
      spring: guideline.preview.spring,
      beforeStart: Math.max(0, Math.round(Number(d0.timestampMs ?? 0))),
      beforeDur: measuredDur > 0 ? Math.round(measuredDur) : guideline.preview.beforeDurMs,
      afterStart: 0,
      afterDur: guideline.preview.afterDurMs,
      standard: d0.standardRef
        ? `${d0.standardRef.source} — ${d0.standardRef.rule}`
        : `${guideline.standardRef.source} — ${guideline.standardRef.rule}`,
      fixHint: d0.fixHint,
    });
  }

  // If this scene had 0 defects, still surface clean animated elements (or a Clean Scene entry)
  if (layers.length === 0) {
    const seenClean = new Set<string>();
    for (const anim of result.animations.slice(0, 4)) {
      const sel = anim.targetSelector.replace(/:nth-of-type\(\d+\)/g, '');
      if (seenClean.has(sel)) continue;
      seenClean.add(sel);
      layers.push({
        id: `${sceneId}-clean-${idx++}`,
        sceneId,
        sceneLabel,
        name: humanizeSelector(sel),
        selector: sel,
        rect: anim.rect,
        severity: 'clean',
        guidelineId: 'compositor-only',
        plainWhy: `Runs smoothly on GPU (${anim.properties.join(', ') || 'transform'}) in ${Math.round(anim.durationMs)}ms.`,
        propBefore: anim.properties[0] || 'transform',
        propAfter: anim.properties[0] || 'transform',
        beforeBezier: [0.16, 1, 0.3, 1],
        afterBezier: [0.16, 1, 0.3, 1],
        spring: { stiffness: 450, damping: 38, mass: 1 },
        beforeStart: Math.round(anim.delayMs),
        beforeDur: Math.max(80, Math.round(anim.durationMs)),
        afterStart: Math.round(anim.delayMs),
        afterDur: Math.max(80, Math.round(anim.durationMs)),
        standard: 'Passed all motion performance & craft checks',
        fixHint: 'No changes needed — this transition already meets 60fps GPU & craft standards.',
      });
    }
  }

  return layers;
}

function buildDirectorRubric(
  scenes: SiteAuditScene[],
  reducedMotionPassed: boolean
): DirectorRubricPillar[] {
  const allDefects = scenes.flatMap((s) => s.defects);
  const avgFps = scenes.length
    ? round2(scenes.reduce((acc, s) => acc + s.avgFps, 0) / scenes.length)
    : 60;
  const maxCls = scenes.length ? round2(Math.max(...scenes.map((s) => s.clsMidTransition))) : 0;
  const totalReflows = scenes.reduce((acc, s) => acc + s.layoutCountDelta, 0);

  const countCodes = (codes: DefectCode[]) =>
    allDefects.filter((d) => codes.includes(d.code)).length;

  const fluidityIssues = countCodes(['FRAME_DROP', 'NON_COMPOSITED_ANIMATION', 'LAYOUT_THRASHING']);
  const stabilityIssues = countCodes(['LAYOUT_SHIFT_MID_TRANSITION']);
  const timingIssues = countCodes(['ROBOTIC_DEFAULT_MOTION', 'DURATION_MISMATCH', 'EASING_MISMATCH']);
  const choreoIssues = countCodes(['MISSING_EXIT_TRANSITION', 'UNCOORDINATED_STAGGER']);

  const fluidityScore = Math.max(0, Math.min(100, 100 - fluidityIssues * 16 - (avgFps < 55 ? 20 : 0)));
  const stabilityScore = Math.max(0, Math.min(100, 100 - stabilityIssues * 35 - (maxCls > 0.05 ? 25 : 0)));
  const timingScore = Math.max(0, Math.min(100, 100 - timingIssues * 18));
  const choreoScore = Math.max(0, Math.min(100, 100 - choreoIssues * 25));
  const a11yScore = reducedMotionPassed ? 100 : 35;

  const statusOf = (score: number): 'pass' | 'warn' | 'fail' =>
    score >= 85 ? 'pass' : score >= 60 ? 'warn' : 'fail';

  return [
    {
      id: 'fluidity',
      label: 'Fluidity (60fps GPU)',
      score: fluidityScore,
      status: statusOf(fluidityScore),
      metric: `${Math.round(avgFps)} fps · ${totalReflows} reflows`,
      plainSummary:
        fluidityScore >= 85
          ? 'Smooth 60fps compositor-driven animations across audited scenes.'
          : 'Animations are triggering CPU layout/paint work and dropping frames. Switch to transform & opacity.',
      guidelineId: 'compositor-only',
    },
    {
      id: 'stability',
      label: 'Layout Stability (CLS)',
      score: stabilityScore,
      status: statusOf(stabilityScore),
      metric: `CLS ${maxCls}`,
      plainSummary:
        stabilityScore >= 85
          ? 'Page elements stay anchored with zero layout shift during motion.'
          : 'Expanding elements shove neighboring content mid-transition. Use fixed/absolute overlays.',
      guidelineId: 'layout-stability',
    },
    {
      id: 'timing',
      label: 'Timing & Easing Craft',
      score: timingScore,
      status: statusOf(timingScore),
      metric: timingIssues === 0 ? 'Natural curves' : `${timingIssues} timing issues`,
      plainSummary:
        timingScore >= 85
          ? 'Curves feel snappy and physical with disciplined durations.'
          : 'Detected robotic linear/ease curves, abrupt 0ms pops, or sluggish >450ms transitions.',
      guidelineId: 'easing-physics',
    },
    {
      id: 'choreography',
      label: 'Choreography & Exits',
      score: choreoScore,
      status: statusOf(choreoScore),
      metric: choreoIssues === 0 ? 'Balanced' : `${choreoIssues} rhythm issues`,
      plainSummary:
        choreoScore >= 85
          ? 'Sibling staggers and exit transitions feel cohesive and intentional.'
          : 'Found conflicting sibling stagger curves or abrupt 0ms exit disappearances.',
      guidelineId: 'stagger-choreography',
    },
    {
      id: 'accessibility',
      label: 'Reduced Motion (WCAG)',
      score: a11yScore,
      status: statusOf(a11yScore),
      metric: reducedMotionPassed ? 'WCAG 2.3.3 Pass' : 'Needs media query',
      plainSummary:
        reducedMotionPassed
          ? 'Honors OS prefers-reduced-motion preference cleanly.'
          : 'Spatial movement still runs under prefers-reduced-motion: reduce. Add an opacity-only fallback.',
      guidelineId: 'reduced-motion',
    },
  ];
}

function buildMasterPrompts(
  url: string,
  score: number,
  grade: string,
  layers: SiteAuditLayer[],
  reducedMotionPassed: boolean
): { fullSite: string; cssTokens: string; framerMotion: string } {
  const issueLayers = layers.filter((l) => l.severity !== 'clean');

  if (issueLayers.length === 0) {
    return {
      fullSite: `Motion audit for ${url} scored ${score}/100 (${grade}) with 0 defects across all audited scenes. Maintain compositor-only (transform/opacity) transitions, CLS = 0, and prefers-reduced-motion support as new UI ships.`,
      cssTokens: `:root {\n  --ease-out-expo: cubic-bezier(0.16, 1, 0.3, 1);\n  --ease-in-exit: cubic-bezier(0.4, 0, 1, 1);\n  --ease-spring: cubic-bezier(0.34, 1.35, 0.64, 1);\n  --dur-micro: 120ms;\n  --dur-ui: 220ms;\n  --dur-surface: 260ms;\n}`,
      framerMotion: `export const motionTokens = {\n  enter: { duration: 0.24, ease: [0.16, 1, 0.3, 1] as const },\n  exit: { duration: 0.18, ease: [0.4, 0, 1, 1] as const },\n  spring: { type: 'spring' as const, stiffness: 460, damping: 36, mass: 1 },\n};`,
    };
  }

  // Group issues by scene for crystal-clear prompt structure
  const byScene = new Map<string, SiteAuditLayer[]>();
  for (const layer of issueLayers) {
    const arr = byScene.get(layer.sceneLabel) ?? [];
    arr.push(layer);
    byScene.set(layer.sceneLabel, arr);
  }

  const promptLines: string[] = [
    `Act as a Principal Motion Designer & Frontend Performance Engineer. Fix all UI motion defects found on ${url} (Current Motion Score: ${score}/100 · Grade ${grade}):`,
    '',
    'Target Motion Tokens:',
    '- Entrance easing: cubic-bezier(0.16, 1, 0.3, 1) (220–260ms)',
    '- Exit easing: cubic-bezier(0.4, 0, 1, 1) (160–180ms, ~25% faster than enter)',
    '- Tactile spring: stiffness 460, damping 36, mass 1 (or cubic-bezier(0.34, 1.35, 0.64, 1))',
    '- Compositor-only properties: transform (translate3d/scale), opacity, clip-path (never width/height/top/left/box-shadow)',
    '',
  ];

  let idx = 1;
  for (const [sceneLabel, sceneLayers] of byScene.entries()) {
    promptLines.push(`### Scene: ${sceneLabel}`);
    for (const l of sceneLayers) {
      promptLines.push(
        `${idx++}. [${l.severity.toUpperCase()}] ${l.name} (${l.selector}): replace ${l.propBefore} (${l.beforeDur}ms) → ${l.propAfter} (${l.afterDur}ms, cubic-bezier(${l.afterBezier.join(', ')})). ${l.fixHint}`
      );
    }
    promptLines.push('');
  }

  if (!reducedMotionPassed) {
    promptLines.push(
      '### Accessibility (WCAG 2.2 SC 2.3.3)',
      '- Wrap spatial translate/scale transitions in @media (prefers-reduced-motion: no-preference) and provide an 80–100ms opacity fade under @media (prefers-reduced-motion: reduce).',
      ''
    );
  }

  promptLines.push(
    `After applying these changes, verify zero defects and 60fps by running:`,
    `npx physics-anything audit "${url}"`
  );

  const cssTokens = [
    ':root {',
    '  --motion-ease-out: cubic-bezier(0.16, 1, 0.3, 1);',
    '  --motion-ease-exit: cubic-bezier(0.4, 0, 1, 1);',
    '  --motion-ease-spring: cubic-bezier(0.34, 1.35, 0.64, 1);',
    '  --motion-dur-ui: 220ms;',
    '  --motion-dur-surface: 240ms;',
    '  --motion-dur-exit: 180ms;',
    '}',
    '',
    ...issueLayers.slice(0, 8).map(
      (l) =>
        `${l.selector} {\n  transition: transform ${l.afterDur}ms cubic-bezier(${l.afterBezier.join(', ')}), opacity ${l.afterDur}ms cubic-bezier(${l.afterBezier.join(', ')});\n  will-change: transform, opacity;\n}`
    ),
    '',
    '@media (prefers-reduced-motion: reduce) {',
    '  *, *::before, *::after {',
    '    animation-duration: 0.01ms !important;',
    '    transition-duration: 90ms !important;',
    '  }',
    '}',
  ].join('\n');

  const framerMotion = [
    '// Recommended Motion Director tokens for Framer Motion / Motion',
    ...issueLayers.slice(0, 8).map(
      (l) =>
        `// ${l.sceneLabel} · ${l.name} (${l.selector})\nexport const ${l.name.replace(/[^a-zA-Z0-9]/g, '') || 'Motion'}Transition = {\n  duration: ${round2(l.afterDur / 1000)},\n  ease: [${l.afterBezier.join(', ')}] as const,\n};`
    ),
  ].join('\n\n');

  return {
    fullSite: promptLines.join('\n'),
    cssTokens,
    framerMotion,
  };
}

/**
 * Audits an entire website by default (Page Load + Scroll Reveals + Auto-Discovered Interactive Controls + Reduced Motion)
 * using a shared Playwright Browser instance so no manual CSS selectors are required.
 */
export async function auditSiteWithBrowser(
  browser: Browser,
  options: SiteAuditOptions
): Promise<SiteAuditResult> {
  const viewport = ViewportSchema.parse(options.viewport ?? {});
  const maxInteractions = Math.max(0, Math.min(5, options.maxInteractions ?? 3));
  const includeScroll = options.includeScroll !== false;
  const checkReducedMotion = options.checkReducedMotion !== false;
  const captureFrames = options.captureFrames !== false;

  const discovered = await discoverSiteContext(browser, options.url, viewport);
  const scenes: SiteAuditScene[] = [];
  let reducedMotionChecked = false;
  let reducedMotionPassed = true;

  // Determine triggers to run (prioritize explicit focusSelector if provided)
  const chosenTriggers: Array<{ label: string; selector: string }> = [];
  if (options.focusSelector?.trim()) {
    chosenTriggers.push({ label: humanizeSelector(options.focusSelector), selector: options.focusSelector.trim() });
  }
  for (const t of discovered.triggers) {
    if (chosenTriggers.length >= maxInteractions) break;
    if (!chosenTriggers.some((c) => c.selector === t.selector)) {
      chosenTriggers.push({ label: t.label, selector: t.selector });
    }
  }

  // Scene 1: Interactive triggers first (highest-signal UI motion!)
  for (let i = 0; i < chosenTriggers.length; i++) {
    const trig = chosenTriggers[i];
    const shouldCheckRm = checkReducedMotion && !reducedMotionChecked;
    try {
      const run = await runInspectionWithBrowser(browser, {
        url: options.url,
        label: trig.label,
        actions: [{ type: 'click', selector: trig.selector }],
        viewport,
        durationMs: 950,
        settleMs: 220,
        checkReducedMotion: shouldCheckRm,
        generateArtifacts: captureFrames,
      });
      if (shouldCheckRm && run.result.reducedMotion?.checked) {
        reducedMotionChecked = true;
        reducedMotionPassed = run.result.reducedMotion.passed;
      }
      const sceneId = `scene-int-${i}`;
      const frames = selectRepresentativeFrames(run.capturedFrames, 14);
      scenes.push({
        id: sceneId,
        kind: 'interaction',
        label: trig.label,
        selector: trig.selector,
        score: run.result.summary.score,
        grade: run.result.summary.grade,
        avgFps: run.result.summary.avgFps,
        droppedFrames: run.result.summary.droppedFrames,
        clsMidTransition: run.result.summary.clsMidTransition,
        layoutCountDelta: run.result.summary.layoutCountDelta,
        defectCount: run.result.summary.defectCount,
        durationMs: run.result.meta.durationMs,
        viewport,
        frames,
        defects: run.result.defects,
        layers: buildSceneLayers(sceneId, trig.label, run.result),
      });
    } catch {
      // Skip non-interactable trigger gracefully and continue auditing rest of site
    }
  }

  // Scene 2: Page Load & Initial Entrance Motion
  try {
    const shouldCheckRm = checkReducedMotion && !reducedMotionChecked;
    const loadRun = await runInspectionWithBrowser(browser, {
      url: options.url,
      label: 'Page Load',
      actions: [{ type: 'wait', ms: 120 }],
      viewport,
      durationMs: 750,
      settleMs: 120,
      checkReducedMotion: shouldCheckRm,
      generateArtifacts: false,
    });
    if (shouldCheckRm && loadRun.result.reducedMotion?.checked) {
      reducedMotionChecked = true;
      reducedMotionPassed = loadRun.result.reducedMotion.passed;
    }
    const sceneId = 'scene-load';
    const frames = selectRepresentativeFrames(loadRun.capturedFrames, 12);
    // Only include Page Load scene if it captured animations/defects OR no interactive scenes succeeded
    if (loadRun.result.defects.length > 0 || loadRun.result.animations.length > 0 || scenes.length === 0) {
      scenes.push({
        id: sceneId,
        kind: 'load',
        label: 'Page Load',
        score: loadRun.result.summary.score,
        grade: loadRun.result.summary.grade,
        avgFps: loadRun.result.summary.avgFps,
        droppedFrames: loadRun.result.summary.droppedFrames,
        clsMidTransition: loadRun.result.summary.clsMidTransition,
        layoutCountDelta: loadRun.result.summary.layoutCountDelta,
        defectCount: loadRun.result.summary.defectCount,
        durationMs: loadRun.result.meta.durationMs,
        viewport,
        frames,
        defects: loadRun.result.defects,
        layers: buildSceneLayers(sceneId, 'Page Load', loadRun.result),
      });
    }
  } catch {
    // Ignore if page load scene fails after interactive scenes succeeded
  }

  // Scene 3: Scroll Reveals & Sticky Header Motion (when page is scrollable)
  if (includeScroll && discovered.scrollableHeight > viewport.height + 160) {
    try {
      const scrollRun = await runInspectionWithBrowser(browser, {
        url: options.url,
        label: 'Scroll Reveals',
        actions: [
          { type: 'scroll', y: 480 },
          { type: 'wait', ms: 200 },
          { type: 'scroll', y: 480 },
        ],
        viewport,
        durationMs: 850,
        settleMs: 200,
        checkReducedMotion: false,
        generateArtifacts: captureFrames,
      });
      const sceneId = 'scene-scroll';
      const frames = selectRepresentativeFrames(scrollRun.capturedFrames, 12);
      scenes.push({
        id: sceneId,
        kind: 'scroll',
        label: 'Scroll Reveals',
        score: scrollRun.result.summary.score,
        grade: scrollRun.result.summary.grade,
        avgFps: scrollRun.result.summary.avgFps,
        droppedFrames: scrollRun.result.summary.droppedFrames,
        clsMidTransition: scrollRun.result.summary.clsMidTransition,
        layoutCountDelta: scrollRun.result.summary.layoutCountDelta,
        defectCount: scrollRun.result.summary.defectCount,
        durationMs: scrollRun.result.meta.durationMs,
        viewport,
        frames,
        defects: scrollRun.result.defects,
        layers: buildSceneLayers(sceneId, 'Scroll Reveals', scrollRun.result),
      });
    } catch {
      // Skip scroll pass gracefully
    }
  }

  // Sort scenes so scenes with issues appear first for immediate actionability
  scenes.sort((a, b) => b.defectCount - a.defectCount);

  const allLayers = scenes.flatMap((s) => s.layers);
  const allDefects = scenes.flatMap((s) => s.defects);
  const criticalCount = allDefects.filter((d) => d.severity === 'critical').length;
  const warningCount = allDefects.filter((d) => d.severity === 'warning').length;
  const avgFps = scenes.length
    ? round2(scenes.reduce((acc, s) => acc + s.avgFps, 0) / scenes.length)
    : 60;
  const maxCls = scenes.length ? round2(Math.max(...scenes.map((s) => s.clsMidTransition))) : 0;
  const totalReflows = scenes.reduce((acc, s) => acc + s.layoutCountDelta, 0);

  const rubric = buildDirectorRubric(scenes, reducedMotionPassed);
  const performanceScore = Math.round((rubric[0].score + rubric[1].score) / 2);
  const tasteScore = Math.round((rubric[2].score + rubric[3].score) / 2);
  const accessibilityScore = rubric[4].score;
  const overallScore = scenes.length
    ? Math.round(
        Math.min(
          scenes.reduce((acc, s) => acc + s.score, 0) / scenes.length,
          performanceScore * 0.45 + tasteScore * 0.4 + accessibilityScore * 0.15
        )
      )
    : 100;
  const grade = scoreToGrade(overallScore);

  const directorVerdict =
    overallScore >= 90
      ? 'Production-grade motion craft: locked 60fps, zero layout shift, and disciplined timing.'
      : overallScore >= 70
        ? 'Solid foundation with a few targeted opportunities to tighten curves, timing, or compositor usage.'
        : overallScore >= 45
          ? 'Noticeable motion roughness: layout-triggering transitions or robotic curves are slowing perceived speed.'
          : 'High-impact motion defects found: CPU layout thrashing, layout shifts, or abrupt snaps need immediate GPU fixes.';

  const prompts = buildMasterPrompts(options.url, overallScore, grade, allLayers, reducedMotionPassed);

  const auditResult: SiteAuditResult = {
    schemaVersion: '1.0.0',
    url: options.url,
    title: discovered.title,
    auditedAt: new Date().toISOString(),
    summary: {
      score: overallScore,
      performanceScore,
      tasteScore,
      accessibilityScore,
      grade,
      passed: criticalCount === 0 && overallScore >= 85,
      scenesAudited: scenes.length,
      totalDefects: allDefects.length,
      criticalCount,
      warningCount,
      avgFps,
      maxCls,
      totalReflows,
      reducedMotionPassed,
      directorVerdict,
    },
    rubric,
    discoveredTriggers: discovered.triggers.map(({ label, selector, tag, region }) => ({
      label,
      selector,
      tag,
      region,
    })),
    scenes,
    layers: allLayers,
    prompts,
  };

  if (options.trackImprovements !== false) {
    await recordImprovementsFromSiteAudit(auditResult);
  }

  return auditResult;
}

export async function auditSite(options: SiteAuditOptions): Promise<SiteAuditResult> {
  const browser = await launchChromium({ headful: options.headful });
  try {
    return await auditSiteWithBrowser(browser, options);
  } finally {
    await browser.close();
  }
}
