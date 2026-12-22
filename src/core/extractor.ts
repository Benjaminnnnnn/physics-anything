import fs from 'node:fs/promises';
import path from 'node:path';
import type { Browser, Page } from 'playwright';
import {
  ActionStepSchema,
  ViewportSchema,
  type ActionStep,
  type AnimationRecord,
  type ExtractedDurationToken,
  type ExtractedEasingToken,
  type ExtractedRecipe,
  type ExtractedSpringToken,
  type ExtractedStaggerToken,
  type MotionTokenSpec,
  type TrajectoryRecord,
  type Viewport,
} from './types.js';
import { launchChromium } from './browser.js';
import { classifyAnimations, normalizeEasing } from './detectors.js';
import { buildMotionSpecFromExtraction, type MotionSpec } from './motion-spec.js';
import { TELEMETRY_BOOTSTRAP_SCRIPT, type RawBrowserTelemetry } from './telemetry.js';
import { startVisualScreencast } from './cdp.js';
import { generateExtractHtmlReport, type ExtractVisuals } from '../artifacts/extract-report.js';

export interface ExtractOptions {
  url: string;
  actions?: ActionStep[];
  viewport?: Partial<Viewport>;
  durationMs?: number;
  settleMs?: number;
  outputDir?: string;
  generateArtifacts?: boolean;
  headful?: boolean;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function slugify(str: string): string {
  return str
    .replace(/^#/, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 32) || 'element';
}

function parseCubicBezier(easing: string): [number, number, number, number] | undefined {
  const norm = normalizeEasing(easing);
  if (norm === 'linear') return [0, 0, 1, 1];
  if (norm === 'ease') return [0.25, 0.1, 0.25, 1];
  if (norm === 'ease-in') return [0.42, 0, 1, 1];
  if (norm === 'ease-out') return [0, 0, 0.58, 1];
  if (norm === 'ease-in-out') return [0.42, 0, 0.58, 1];
  const m = norm.match(/cubic-bezier\(\s*([\d.-]+)\s*,\s*([\d.-]+)\s*,\s*([\d.-]+)\s*,\s*([\d.-]+)\s*\)/);
  if (m) {
    return [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  }
  return undefined;
}

function describeEasingFeel(easing: string, bezier?: [number, number, number, number]): string {
  const norm = normalizeEasing(easing);
  if (norm.startsWith('linear(')) return 'Physics Spring (CSS linear())';
  if (norm.startsWith('steps(')) return 'Stepped / Discrete';
  if (norm === 'linear') return 'Mechanical Linear';
  if (norm === 'ease') return 'Browser Default Ease';
  if (!bezier) return 'Custom Easing';
  const [x1, y1, x2, y2] = bezier;
  if (y1 > 1.02 || y2 > 1.02 || y1 < -0.02 || y2 < -0.02) return 'Spring Overshoot';
  if (x1 <= 0.22 && y1 >= 0.85 && x2 <= 0.35 && y2 >= 0.95) return 'Exponential Ease-Out (Linear/Apple-style)';
  if (x1 <= 0.25 && y2 >= 0.95 && x2 <= 0.5) return 'Snappy Deceleration (Ease-Out)';
  if (x1 >= 0.35 && y1 <= 0.15 && x2 >= 0.85) return 'Purposeful Exit (Ease-In)';
  if (x1 >= 0.35 && x2 <= 0.65 && y1 <= 0.15 && y2 >= 0.85) return 'Symmetric Ease-In-Out';
  return 'Custom Cubic-Bezier';
}

function classifyDurationRole(ms: number): ExtractedDurationToken['role'] {
  if (ms <= 120) return 'micro';
  if (ms <= 200) return 'fast';
  if (ms <= 300) return 'base';
  if (ms <= 450) return 'moderate';
  if (ms <= 700) return 'slow';
  return 'dramatic';
}

function extractDurationTokens(animations: AnimationRecord[]): ExtractedDurationToken[] {
  const counts = new Map<number, number>();
  for (const a of animations) {
    if (a.iterations === 'infinite' || a.durationMs <= 0) continue;
    // Cluster durations to nearest 10ms
    const bucket = Math.max(20, Math.round(a.durationMs / 10) * 10);
    counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
  }

  const sorted = Array.from(counts.entries()).sort((a, b) => a[0] - b[0]);
  const roleUsed = new Map<string, number>();

  return sorted.map(([valueMs, usageCount]) => {
    const role = classifyDurationRole(valueMs);
    const n = (roleUsed.get(role) ?? 0) + 1;
    roleUsed.set(role, n);
    const suffix = n === 1 ? role : `${role}-${n}`;
    return {
      name: `--motion-duration-${suffix}`,
      valueMs,
      usageCount,
      role,
    };
  });
}

function extractEasingTokens(animations: AnimationRecord[]): ExtractedEasingToken[] {
  const counts = new Map<string, { cssValue: string; count: number }>();
  for (const a of animations) {
    if (a.type === 'js-style' || a.durationMs <= 0) continue;
    const norm = normalizeEasing(a.easing);
    const existing = counts.get(norm);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(norm, { cssValue: a.easing.trim(), count: 1 });
    }
  }

  const sorted = Array.from(counts.entries()).sort((a, b) => b[1].count - a[1].count);
  const nameCounts = new Map<string, number>();

  return sorted.map(([norm, info]) => {
    const bezier = parseCubicBezier(norm);
    const kind: ExtractedEasingToken['kind'] = norm.startsWith('linear(')
      ? 'linear-spring'
      : norm.startsWith('steps(')
        ? 'steps'
        : norm.startsWith('cubic-bezier(')
          ? 'cubic-bezier'
          : 'keyword';
    const feel = describeEasingFeel(norm, bezier);

    let baseName = 'custom';
    if (feel.includes('Overshoot') || kind === 'linear-spring') baseName = 'spring';
    else if (feel.includes('Exponential') || feel.includes('Deceleration')) baseName = 'ease-out';
    else if (feel.includes('Exit')) baseName = 'ease-in';
    else if (feel.includes('Symmetric')) baseName = 'ease-in-out';
    else if (norm === 'linear') baseName = 'linear';
    else if (norm === 'ease') baseName = 'ease';

    const idx = (nameCounts.get(baseName) ?? 0) + 1;
    nameCounts.set(baseName, idx);
    const name = idx === 1 ? `--motion-ease-${baseName}` : `--motion-ease-${baseName}-${idx}`;

    return {
      name,
      cssValue: info.cssValue,
      kind,
      cubicBezier: bezier,
      usageCount: info.count,
      feel,
    };
  });
}

function simulateSpringLinearCss(stiffness: number, damping: number, mass: number, durationMs: number): string {
  const steps = 14;
  const omega0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  const durSec = Math.max(0.15, durationMs / 1000);
  const vals: string[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * durSec;
    let y: number;
    if (zeta < 1) {
      const wd = omega0 * Math.sqrt(1 - zeta * zeta);
      y = 1 - Math.exp(-zeta * omega0 * t) * (Math.cos(wd * t) + ((zeta * omega0) / wd) * Math.sin(wd * t));
    } else {
      y = 1 - Math.exp(-omega0 * t) * (1 + omega0 * t);
    }
    if (i === 0) y = 0;
    if (i === steps) y = 1;
    vals.push(String(Math.round(y * 1000) / 1000));
  }
  return `linear(${vals.join(', ')})`;
}

/**
 * Fits second-order damped harmonic oscillator (spring) parameters from either:
 *  1) Recorded per-frame transform/opacity trajectories (Framer Motion / GSAP / Spring JS / CSS), or
 *  2) Overshooting cubic-bezier curves (y2 > 1) / CSS linear(...) spring curves.
 */
function extractSpringTokens(
  animations: AnimationRecord[],
  trajectories: TrajectoryRecord[]
): ExtractedSpringToken[] {
  const springs: ExtractedSpringToken[] = [];
  const seenSelectors = new Set<string>();
  const seenPhysics = new Set<string>();

  const stripNth = (sel: string) => sel.replace(/:nth-of-type\(\d+\)/g, '');

  // 1. Analyze recorded per-frame trajectories for true spring overshoot or JS-driven physics
  for (const traj of trajectories) {
    if (traj.samples.length < 5) continue;
    const canonicalSel = stripNth(traj.selector);
    if (seenSelectors.has(canonicalSel)) continue;
    const channels: Array<{ prop: string; values: number[] }> = [
      { prop: 'translateX', values: traj.samples.map((s) => s.tx) },
      { prop: 'translateY', values: traj.samples.map((s) => s.ty) },
      { prop: 'scale', values: traj.samples.map((s) => s.scaleX) },
    ];

    // Pick channel with largest total travel
    let bestChannel: { prop: string; values: number[]; span: number } | null = null;
    for (const ch of channels) {
      const start = ch.values[0];
      const end = ch.values[ch.values.length - 1];
      const span = Math.abs(end - start);
      const minSpan = ch.prop === 'scale' ? 0.04 : 8;
      if (span >= minSpan && (!bestChannel || span > bestChannel.span)) {
        bestChannel = { ...ch, span };
      }
    }
    if (!bestChannel) continue;

    const startVal = bestChannel.values[0];
    const endVal = bestChannel.values[bestChannel.values.length - 1];
    const delta = endVal - startVal;
    const normalized = bestChannel.values.map((v) => (v - startVal) / delta);

    // Measure first motion start and settling index (within 1.5% of target)
    let firstMoveIdx = 0;
    while (firstMoveIdx < normalized.length - 1 && Math.abs(normalized[firstMoveIdx]) < 0.01) {
      firstMoveIdx++;
    }
    let settleIdx = normalized.length - 1;
    while (settleIdx > firstMoveIdx + 2 && Math.abs(normalized[settleIdx] - 1) < 0.012) {
      settleIdx--;
    }
    settleIdx = Math.min(normalized.length - 1, settleIdx + 1);

    const tStart = traj.samples[firstMoveIdx].tMs;
    const tEnd = traj.samples[settleIdx].tMs;
    const durMs = Math.max(80, Math.round(tEnd - tStart));

    const maxNorm = Math.max(...normalized);
    const overshoot = Math.max(0, maxNorm - 1);
    const overshootPct = round2(overshoot * 100);

    // Check if this trajectory is either springy (overshoot >= 1.5%) OR critically damped responsive motion (js-style / fast transform)
    const matchingAnim = animations.find((a) => a.targetSelector === traj.selector);
    const isJsDriven = matchingAnim?.type === 'js-style';
    const isFastCrafted =
      overshoot >= 0.015 ||
      isJsDriven ||
      (matchingAnim && normalizeEasing(matchingAnim.easing) !== 'linear' && normalizeEasing(matchingAnim.easing) !== 'ease');

    if (!isFastCrafted || seenSelectors.has(canonicalSel)) continue;
    seenSelectors.add(canonicalSel);

    // Estimate damping ratio zeta from overshoot: overshoot = exp(-zeta*pi / sqrt(1-zeta^2))
    let zeta = 0.92;
    if (overshoot > 0.005) {
      const lnOs = Math.log(overshoot);
      zeta = Math.max(0.22, Math.min(0.95, -lnOs / Math.sqrt(Math.PI * Math.PI + lnOs * lnOs)));
    }
    const durSec = Math.max(0.14, durMs / 1000);
    // Settling time ~ 4 / (zeta * omega_n)
    const omegaN = Math.min(48, Math.max(8, 4.2 / (zeta * durSec)));
    const mass = 1;
    const stiffness = Math.round(omegaN * omegaN * mass);
    const damping = Math.round(2 * zeta * omegaN * mass);

    const physKey = `${Math.round(stiffness / 40)}|${Math.round(damping / 5)}|${Math.round(overshootPct)}`;
    if (seenPhysics.has(physKey)) continue;
    seenPhysics.add(physKey);

    springs.push({
      name: `--motion-spring-${slugify(canonicalSel)}`,
      sourceSelector: canonicalSel,
      property: bestChannel.prop,
      durationMs: durMs,
      overshootPct,
      stiffness,
      damping,
      mass,
      dampingRatio: round2(zeta),
      cssLinearEasing: simulateSpringLinearCss(stiffness, damping, mass, durMs),
      framerMotionConfig: {
        type: 'spring',
        stiffness,
        damping,
        mass,
      },
    });
  }

  // 2. Also detect overshooting CSS cubic-bezier(x1, y1, x2, y2 > 1) or linear(...) springs if not yet captured
  for (const anim of animations) {
    if (seenSelectors.has(anim.targetSelector) || anim.durationMs <= 0) continue;
    const bezier = parseCubicBezier(anim.easing);
    const isCssLinearSpring = normalizeEasing(anim.easing).startsWith('linear(');
    const hasBezierOvershoot = bezier && (bezier[3] > 1.02 || bezier[1] > 1.02);
    if (!isCssLinearSpring && !hasBezierOvershoot) continue;

    seenSelectors.add(anim.targetSelector);
    const estOvershoot = hasBezierOvershoot ? Math.max(bezier[3] - 1, bezier[1] - 1, 0.05) : 0.08;
    const lnOs = Math.log(Math.min(0.5, estOvershoot));
    const zeta = Math.max(0.3, Math.min(0.85, -lnOs / Math.sqrt(Math.PI * Math.PI + lnOs * lnOs)));
    const durSec = Math.max(0.16, anim.durationMs / 1000);
    const omegaN = Math.min(45, Math.max(10, 4.2 / (zeta * durSec)));
    const stiffness = Math.round(omegaN * omegaN);
    const damping = Math.round(2 * zeta * omegaN);

    springs.push({
      name: `--motion-spring-${slugify(anim.targetSelector)}`,
      sourceSelector: anim.targetSelector,
      property: anim.properties[0] ?? 'transform',
      durationMs: Math.round(anim.durationMs),
      overshootPct: round2(estOvershoot * 100),
      stiffness,
      damping,
      mass: 1,
      dampingRatio: round2(zeta),
      cssLinearEasing: isCssLinearSpring ? anim.easing : simulateSpringLinearCss(stiffness, damping, 1, anim.durationMs),
      framerMotionConfig: {
        type: 'spring',
        stiffness,
        damping,
        mass: 1,
      },
    });
  }

  return springs.slice(0, 6);
}

function extractStaggerTokens(animations: AnimationRecord[]): ExtractedStaggerToken[] {
  const byParent = new Map<string, Map<string, AnimationRecord>>();

  for (const a of animations) {
    if (!a.parentSelector || a.pseudoElement) continue;
    if (a.iterations === 'infinite' || a.durationMs <= 0) continue;

    let map = byParent.get(a.parentSelector);
    if (!map) {
      map = new Map();
      byParent.set(a.parentSelector, map);
    }
    const existing = map.get(a.targetSelector);
    if (!existing || a.delayMs > existing.delayMs || a.properties.includes('transform')) {
      map.set(a.targetSelector, a);
    }
  }

  const staggers: ExtractedStaggerToken[] = [];
  for (const [parentSel, elemMap] of byParent.entries()) {
    const items = Array.from(elemMap.values());
    if (items.length < 2) continue;

    const sorted = [...items].sort((a, b) => (a.startTimeMs + a.delayMs) - (b.startTimeMs + b.delayMs));
    const starts = sorted.map((s) => round2(s.startTimeMs + s.delayMs));
    const gaps: number[] = [];
    for (let i = 1; i < starts.length; i++) {
      const g = round2(starts[i] - starts[i - 1]);
      if (g >= 8) gaps.push(g);
    }
    if (gaps.length === 0) continue;

    const avgGap = round2(gaps.reduce((a, b) => a + b, 0) / gaps.length);
    const minGap = Math.min(...gaps);
    const maxGap = Math.max(...gaps);
    const spread = maxGap - minGap;
    const uniformityPct = round2(Math.max(0, Math.min(100, 100 - (spread / Math.max(1, avgGap)) * 50)));
    const totalCascadeMs = round2(starts[starts.length - 1] - starts[0] + sorted[sorted.length - 1].durationMs);

    // Dominant duration & easing
    const sharedDurationMs = Math.round(
      sorted.reduce((acc, s) => acc + s.durationMs, 0) / sorted.length
    );
    const sharedEasing = sorted[0].easing;

    staggers.push({
      name: `--motion-stagger-${slugify(parentSel)}`,
      parentSelector: parentSel,
      itemCount: sorted.length,
      stepDelayMs: Math.round(avgGap),
      minGapMs: Math.round(minGap),
      maxGapMs: Math.round(maxGap),
      totalCascadeMs: Math.round(totalCascadeMs),
      uniformityPct,
      sharedDurationMs,
      sharedEasing,
      selectors: sorted.map((s) => s.targetSelector),
    });
  }

  return staggers;
}

function buildRecipes(animations: AnimationRecord[]): ExtractedRecipe[] {
  // Group properties by (targetSelector, pseudoElement, durationMs, easing) so each UI component gets 1 clean recipe
  const grouped = new Map<string, AnimationRecord[]>();
  for (const a of animations) {
    if (a.durationMs <= 0) continue;
    const key = `${a.targetSelector}|${a.pseudoElement ?? ''}|${Math.round(a.durationMs / 10) * 10}|${normalizeEasing(a.easing)}`;
    const list = grouped.get(key) ?? [];
    list.push(a);
    grouped.set(key, list);
  }

  const recipes: ExtractedRecipe[] = [];
  for (const list of grouped.values()) {
    const first = list[0];
    const props = Array.from(new Set(list.flatMap((a) => a.properties)));
    const compositedOnly = list.every(
      (a) => a.layoutProperties.length === 0 && a.paintProperties.length === 0
    );
    const fromValues: Record<string, string> = {};
    const toValues: Record<string, string> = {};
    for (const a of list) {
      if (a.fromValues) Object.assign(fromValues, a.fromValues);
      if (a.toValues) Object.assign(toValues, a.toValues);
    }

    const dur = Math.round(first.durationMs);
    const delay = Math.round(first.delayMs);
    const easing = first.easing;
    const sel = first.targetSelector + (first.pseudoElement ?? '');
    const transitionList = props
      .map((p) => `${p} ${dur}ms ${easing}${delay > 0 ? ` ${delay}ms` : ''}`)
      .join(',\n    ');
    const cssSnippet = `${sel} {\n  transition:\n    ${transitionList};\n}`;

    const bezier = parseCubicBezier(easing);
    const easeExpr = bezier ? `[${bezier.join(', ')}]` : JSON.stringify(easing);
    const framerSnippet = `transition={{ duration: ${round2(dur / 1000)}, ${delay > 0 ? `delay: ${round2(delay / 1000)}, ` : ''}ease: ${easeExpr} }}`;

    recipes.push({
      name: slugify(sel),
      selector: sel,
      type: first.type,
      properties: props,
      compositedOnly,
      durationMs: dur,
      delayMs: delay,
      easing,
      fromValues: Object.keys(fromValues).length ? fromValues : undefined,
      toValues: Object.keys(toValues).length ? toValues : undefined,
      cssSnippet,
      framerSnippet,
    });
  }

  return recipes.slice(0, 16);
}

function generateCssExport(spec: {
  url: string;
  durations: ExtractedDurationToken[];
  easings: ExtractedEasingToken[];
  springs: ExtractedSpringToken[];
  staggers: ExtractedStaggerToken[];
  recipes: ExtractedRecipe[];
}): string {
  const lines: string[] = [
    `/* Extracted by Physics Anything from ${spec.url} */`,
    `:root {`,
  ];

  if (spec.durations.length) {
    lines.push(`  /* Durations */`);
    for (const d of spec.durations) {
      lines.push(`  ${d.name}: ${d.valueMs}ms;`);
    }
  }
  if (spec.easings.length) {
    lines.push(``);
    lines.push(`  /* Easing Curves */`);
    for (const e of spec.easings) {
      lines.push(`  ${e.name}: ${e.cssValue}; /* ${e.feel} */`);
    }
  }
  if (spec.springs.length) {
    lines.push(``);
    lines.push(`  /* Spring Curves (CSS linear() approximation) */`);
    for (const s of spec.springs) {
      lines.push(`  ${s.name}: ${s.cssLinearEasing}; /* stiffness:${s.stiffness} damping:${s.damping} */`);
    }
  }
  if (spec.staggers.length) {
    lines.push(``);
    lines.push(`  /* Stagger Increments */`);
    for (const st of spec.staggers) {
      lines.push(`  ${st.name}: ${st.stepDelayMs}ms; /* ${st.itemCount} items · ${st.uniformityPct}% uniform */`);
    }
  }
  lines.push(`}`);

  if (spec.recipes.length) {
    lines.push(``);
    lines.push(`/* Extracted Component Recipes */`);
    for (const r of spec.recipes.slice(0, 6)) {
      lines.push(r.cssSnippet);
      lines.push(``);
    }
  }
  return lines.join('\n');
}

function generateTsExport(spec: {
  url: string;
  durations: ExtractedDurationToken[];
  easings: ExtractedEasingToken[];
  springs: ExtractedSpringToken[];
  staggers: ExtractedStaggerToken[];
}): string {
  const durationObj: Record<string, number> = {};
  for (const d of spec.durations) {
    const key = d.name.replace('--motion-duration-', '').replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
    durationObj[key] = round2(d.valueMs / 1000);
  }
  const easingObj: Record<string, [number, number, number, number] | string> = {};
  for (const e of spec.easings) {
    const key = e.name.replace('--motion-ease-', '').replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
    easingObj[key] = e.cubicBezier ?? e.cssValue;
  }
  const springObj: Record<string, ExtractedSpringToken['framerMotionConfig']> = {};
  for (const s of spec.springs) {
    const key = s.name.replace('--motion-spring-', '').replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
    springObj[key] = s.framerMotionConfig;
  }
  const staggerObj: Record<string, { staggerChildren: number; duration: number; ease: string }> = {};
  for (const st of spec.staggers) {
    const key = st.name.replace('--motion-stagger-', '').replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
    staggerObj[key] = {
      staggerChildren: round2(st.stepDelayMs / 1000),
      duration: round2(st.sharedDurationMs / 1000),
      ease: st.sharedEasing,
    };
  }

  return [
    `// Extracted by Physics Anything from ${spec.url}`,
    `// Ready for Framer Motion, Motion One, or Tailwind v4`,
    ``,
    `export const motionTokens = ${JSON.stringify(
      {
        durationsSec: durationObj,
        easings: easingObj,
        springs: springObj,
        staggers: staggerObj,
      },
      null,
      2
    )} as const;`,
    ``,
  ].join('\n');
}

function generateAgentPrompt(spec: {
  url: string;
  durations: ExtractedDurationToken[];
  easings: ExtractedEasingToken[];
  springs: ExtractedSpringToken[];
  staggers: ExtractedStaggerToken[];
  recipes: ExtractedRecipe[];
}): string {
  const lines = [
    `Apply the motion design language extracted from ${spec.url} by Physics Anything:`,
    '',
    'Tokens:',
    ...spec.durations.map((d) => `- Duration ${d.name}: ${d.valueMs}ms (${d.role})`),
    ...spec.easings.map((e) => `- Easing ${e.name}: ${e.cssValue} (${e.feel})`),
    ...spec.springs.map(
      (s) =>
        `- Spring ${s.name}: stiffness=${s.stiffness}, damping=${s.damping}, mass=${s.mass} (~${s.durationMs}ms, ${s.overshootPct}% overshoot)`
    ),
    ...spec.staggers.map(
      (st) =>
        `- Stagger ${st.name}: ${st.stepDelayMs}ms step across ${st.itemCount} siblings (${st.sharedDurationMs}ms, ${st.sharedEasing})`
    ),
    '',
    'Rules:',
    '- Animate only GPU-composited properties (transform, opacity, clip-path).',
    '- Respect @media (prefers-reduced-motion: no-preference) / reduce.',
    '- Verify the implementation with `physics-anything inspect` until Score = 100/100 and 0 defects.',
  ];
  return lines.join('\n');
}

async function runExtractActions(page: Page, actions: ActionStep[]): Promise<void> {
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
        if (step.selector) await page.locator(step.selector).first().press(step.key, { timeout: 10000 });
        else await page.keyboard.press(step.key);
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

export async function extractMotionWithBrowser(
  browser: Browser,
  options: ExtractOptions
): Promise<{ spec: MotionTokenSpec; motionSpec: MotionSpec; visuals: ExtractVisuals }> {
  const viewport = ViewportSchema.parse(options.viewport ?? {});
  const durationMs = options.durationMs ?? 1200;
  const settleMs = options.settleMs ?? 300;
  const actions = options.actions ?? [];

  const context = await browser.newContext({
    viewport,
    reducedMotion: 'no-preference',
  });

  let safeRaw: RawBrowserTelemetry;
  let beforeBase64 = '';
  let midBase64 = '';
  let afterBase64 = '';
  let filmstrip: Array<{ timestampMs: number; base64: string; label?: string }> = [];

  try {
    const page = await context.newPage();
    await page.addInitScript(TELEMETRY_BOOTSTRAP_SCRIPT);
    await page.goto(options.url, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(settleMs);

    const beforeBuf = await page.screenshot({ type: 'jpeg', quality: 86 });
    beforeBase64 = beforeBuf.toString('base64');

    await page.evaluate('window.__AML_START__({ trackTrajectories: true })');
    if (actions.length > 0) {
      await runExtractActions(page, actions);
    }
    await page.waitForTimeout(durationMs);

    const raw = (await page.evaluate('window.__AML_STOP__()')) as RawBrowserTelemetry | null;
    const afterBuf = await page.screenshot({ type: 'jpeg', quality: 86 });
    afterBase64 = afterBuf.toString('base64');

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
  } finally {
    await context.close();
  }

  // Dedicated visual pass to capture crisp mid-motion screencast frames when generating visual artifacts
  if (options.generateArtifacts ?? true) {
    const vCtx = await browser.newContext({ viewport, reducedMotion: 'no-preference' });
    try {
      const vPage = await vCtx.newPage();
      await vPage.goto(options.url, { waitUntil: 'networkidle', timeout: 30000 });
      await vPage.waitForTimeout(Math.min(settleMs, 200));
      const sc = await startVisualScreencast(vPage, {
        width: viewport.width,
        height: viewport.height,
        maxFrames: 40,
      });
      if (actions.length > 0) {
        await runExtractActions(vPage, actions);
      }
      await vPage.waitForTimeout(Math.min(durationMs, 900));
      const frames = await sc.stop();
      if (frames.length > 0) {
        const midFrame = frames[Math.floor(frames.length / 2)];
        midBase64 = midFrame.base64;
        // Pick up to 6 evenly spaced mid frames
        const step = Math.max(1, Math.floor(frames.length / 4));
        const picked: typeof filmstrip = [{ timestampMs: 0, base64: beforeBase64, label: 'Before' }];
        for (let i = 0; i < frames.length && picked.length < 5; i += step) {
          picked.push({ timestampMs: frames[i].timestampMs, base64: frames[i].base64 });
        }
        picked.push({ timestampMs: durationMs, base64: afterBase64, label: 'After' });
        filmstrip = picked;
      } else {
        midBase64 = afterBase64;
        filmstrip = [
          { timestampMs: 0, base64: beforeBase64, label: 'Before' },
          { timestampMs: durationMs, base64: afterBase64, label: 'After' },
        ];
      }
    } finally {
      await vCtx.close();
    }
  }

  const animations = classifyAnimations(safeRaw.animations);
  const durations = extractDurationTokens(animations);
  const easings = extractEasingTokens(animations);
  const springs = extractSpringTokens(animations, safeRaw.trajectories);
  const staggers = extractStaggerTokens(animations);
  const recipes = buildRecipes(animations);

  const nonComposited = animations.filter(
    (a) => a.layoutProperties.length > 0 || a.paintProperties.length > 0
  ).length;
  const compositorRatioPct = animations.length > 0
    ? round2(((animations.length - nonComposited) / animations.length) * 100)
    : 100;

  const dominantFeel = easings[0]?.feel ?? (springs[0] ? 'Spring Physics' : 'Static / No active motion');

  const css = generateCssExport({ url: options.url, durations, easings, springs, staggers, recipes });
  const typescript = generateTsExport({ url: options.url, durations, easings, springs, staggers });
  const agentPrompt = generateAgentPrompt({ url: options.url, durations, easings, springs, staggers, recipes });

  const spec: MotionTokenSpec = {
    schemaVersion: '1.0.0',
    source: {
      url: options.url,
      title: safeRaw.pageTitle,
      extractedAt: new Date().toISOString(),
      viewport,
      actions,
      durationMs,
    },
    summary: {
      animationsCaptured: animations.length,
      uniqueDurations: durations.length,
      uniqueEasings: easings.length,
      springsDetected: springs.length,
      staggersDetected: staggers.length,
      compositorRatioPct,
      dominantFeel,
    },
    tokens: {
      durations,
      easings,
      springs,
      staggers,
    },
    recipes,
    exports: {
      css,
      typescript,
      agentPrompt,
    },
  };

  const motionSpec = buildMotionSpecFromExtraction({
    tokenSpec: spec,
    animations,
    trajectories: safeRaw.trajectories,
    opaqueSurfaces: safeRaw.opaqueSurfaces ?? [],
  });

  return {
    spec,
    motionSpec,
    visuals: {
      beforeBase64,
      midBase64: midBase64 || afterBase64,
      afterBase64,
      filmstrip,
    },
  };
}

export async function extractMotion(options: ExtractOptions): Promise<MotionTokenSpec> {
  const browser = await launchChromium({ headful: options.headful });
  try {
    const { spec, visuals } = await extractMotionWithBrowser(browser, options);

    if (options.outputDir && (options.generateArtifacts ?? true)) {
      const outDir = path.resolve(options.outputDir);
      await fs.mkdir(outDir, { recursive: true });

      const tokensJsonPath = path.join(outDir, 'tokens.json');
      const cssPath = path.join(outDir, 'motion-tokens.css');
      const tsPath = path.join(outDir, 'motion-tokens.ts');
      const htmlReportPath = path.join(outDir, 'extract-report.html');

      spec.artifacts = {
        outputDir: outDir,
        tokensJsonPath,
        cssPath,
        tsPath,
        htmlReportPath,
      };

      await Promise.all([
        fs.writeFile(tokensJsonPath, JSON.stringify(spec, null, 2), 'utf8'),
        fs.writeFile(cssPath, spec.exports.css, 'utf8'),
        fs.writeFile(tsPath, spec.exports.typescript, 'utf8'),
        generateExtractHtmlReport({ spec, visuals, outputPath: htmlReportPath }),
      ]);
    }

    return spec;
  } finally {
    await browser.close();
  }
}
