#!/usr/bin/env node
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Command } from 'commander';
import type {
  ActionStep,
  ComparisonResult,
  ImprovementStatus,
  InspectionResult,
  MotionTokenSpec,
  SiteAuditResult,
} from './core/types.js';
import { compareMotion, inspectMotion } from './core/inspector.js';
import { extractMotion } from './core/extractor.js';
import { auditSite } from './core/site-auditor.js';
import { queryMotionGuidelines } from './core/guidelines.js';
import { FORMATS, MATERIALS, STRENGTHS, materialCss, materialPrompt } from './physics/index.js';
import { READERS, filmMotion, findMaterial, savedMotions } from './film.js';
import { getMotionGuidelineById, searchMotionGuidelines } from './core/guidance-registry.js';
import { getImprovementSummary, markImprovement } from './core/tracker.js';
import { startDemoServer } from './demo/server.js';
import { runMcpServer } from './mcp/server.js';
import { startWebStudioServer } from './web/server.js';

const VERSION: string = createRequire(import.meta.url)('../package.json').version;

const NO_COLOR = Boolean(process.env.NO_COLOR || !process.stdout.isTTY);

const c = {
  bold: (s: string) => (NO_COLOR ? s : `\x1b[1m${s}\x1b[0m`),
  dim: (s: string) => (NO_COLOR ? s : `\x1b[2m${s}\x1b[0m`),
  red: (s: string) => (NO_COLOR ? s : `\x1b[31m${s}\x1b[0m`),
  green: (s: string) => (NO_COLOR ? s : `\x1b[32m${s}\x1b[0m`),
  yellow: (s: string) => (NO_COLOR ? s : `\x1b[33m${s}\x1b[0m`),
  cyan: (s: string) => (NO_COLOR ? s : `\x1b[36m${s}\x1b[0m`),
  magenta: (s: string) => (NO_COLOR ? s : `\x1b[35m${s}\x1b[0m`),
  white: (s: string) => (NO_COLOR ? s : `\x1b[97m${s}\x1b[0m`),
};

function parseViewport(raw?: string): { width: number; height: number } {
  if (!raw) return { width: 1280, height: 720 };
  const m = raw.match(/^(\d+)x(\d+)$/i);
  if (!m) {
    throw new Error(`Invalid viewport "${raw}". Expected WxH (e.g. 1280x720).`);
  }
  return { width: Number(m[1]), height: Number(m[2]) };
}

function parseActions(opts: { click?: string; hover?: string; actions?: string }): ActionStep[] {
  if (opts.actions) {
    const parsed = JSON.parse(opts.actions);
    if (!Array.isArray(parsed)) {
      throw new Error('--actions must be a JSON array of action steps.');
    }
    return parsed as ActionStep[];
  }
  const steps: ActionStep[] = [];
  if (opts.click) steps.push({ type: 'click', selector: opts.click });
  if (opts.hover) steps.push({ type: 'hover', selector: opts.hover });
  return steps;
}

function openInBrowser(filePath: string): void {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', filePath] : [filePath];
  execFile(cmd, args, () => {});
}

function formatScore(score: number, grade?: string): string {
  const text = grade ? `${score}/100 (${grade})` : `${score}/100`;
  if (score >= 90) return c.green(c.bold(text));
  if (score >= 70) return c.yellow(c.bold(text));
  return c.red(c.bold(text));
}

function printInspectionSummary(result: InspectionResult): void {
  const s = result.summary;
  console.log('');
  console.log(`${c.bold(c.cyan('Physics Anything'))} ${c.dim('· Feel & Taste Engine ·')} ${c.white(result.meta.label)} ${c.dim(`(${result.meta.url})`)}`);
  console.log(c.dim('─'.repeat(76)));
  console.log(
    `  Score: ${formatScore(s.score, s.grade)}   ` +
    `Performance: ${formatScore(s.performanceScore)}   ` +
    `Feel & Taste: ${formatScore(s.tasteScore)}`
  );
  console.log(
    `  Avg FPS: ${c.bold(String(s.avgFps))}   ` +
    `Dropped: ${s.droppedFrames > 2 ? c.red(String(s.droppedFrames)) : c.green(String(s.droppedFrames))}   ` +
    `Peak Δ: ${s.maxFrameDeltaMs > 33.34 ? c.red(`${s.maxFrameDeltaMs}ms`) : c.green(`${s.maxFrameDeltaMs}ms`)}   ` +
    `CLS: ${s.clsMidTransition > 0.02 ? c.red(String(s.clsMidTransition)) : c.green(String(s.clsMidTransition))}   ` +
    `Reflows: ${s.layoutCountDelta > 14 ? c.yellow(String(s.layoutCountDelta)) : c.green(String(s.layoutCountDelta))}`
  );

  if (result.defects.length === 0) {
    console.log(`\n  ${c.green(c.bold('✓ 0 motion defects detected'))} — smooth 60fps compositor motion with crafted feel.`);
  } else {
    console.log(`\n  ${c.red(c.bold(`✗ ${result.defects.length} defect(s) detected`))} ${c.dim(`(${s.performanceDefectCount} performance · ${s.tasteDefectCount} feel & taste):`)}`);
    for (const d of result.defects) {
      const sev = d.severity === 'critical' ? c.red('[CRIT]') : c.yellow('[WARN]');
      const cat = d.category === 'taste' ? c.magenta('[TASTE]') : c.cyan('[PERF] ');
      console.log(`    ${sev} ${cat} ${c.bold(d.title)} ${c.dim(`(${d.code})`)}`);
      if (d.selector) console.log(`                  ${c.dim('Target:')} ${c.cyan(d.selector)}`);
      console.log(`                  ${c.dim('Fix:   ')} ${d.fixHint}`);
    }
  }

  if (result.artifacts) {
    console.log(`\n  ${c.bold('Artifacts:')}`);
    if (result.artifacts.htmlReportPath) console.log(`    HTML Report:    ${c.cyan(result.artifacts.htmlReportPath)}`);
    if (result.artifacts.contactSheetPath) console.log(`    Contact Sheet:  ${c.cyan(result.artifacts.contactSheetPath)}`);
    if (result.artifacts.jsonPath) console.log(`    JSON Telemetry: ${c.cyan(result.artifacts.jsonPath)}`);
    if (result.artifacts.videoPath) console.log(`    Video (MP4):    ${c.cyan(result.artifacts.videoPath)}`);
    if (result.artifacts.gifPath) console.log(`    Preview (GIF):  ${c.cyan(result.artifacts.gifPath)}`);
    if (result.artifacts.videoSkippedReason) console.log(`    Video:          ${c.dim(result.artifacts.videoSkippedReason)}`);
  }
  console.log('');
}

function printComparisonSummary(cmp: ComparisonResult): void {
  const b = cmp.before.summary;
  const a = cmp.after.summary;
  const d = cmp.delta;

  console.log('');
  console.log(
    `${c.bold(c.cyan('Physics Anything · Before vs. After'))}   ` +
    c.green(c.bold(`[ Score: ${b.score} → ${a.score} | ${Math.round(a.avgFps)}fps ]`))
  );
  console.log(c.dim('─'.repeat(78)));

  const row = (metric: string, beforeVal: string, afterVal: string, deltaStr: string, improved: boolean) => {
    const col1 = metric.padEnd(25);
    const col2 = beforeVal.padEnd(16);
    const col3 = afterVal.padEnd(16);
    const dColored = improved ? c.green(deltaStr) : c.red(deltaStr);
    console.log(`  ${col1}${c.dim(col2)}${c.bold(col3)}${dColored}`);
  };

  console.log(`  ${c.dim('METRIC'.padEnd(25))}${c.dim('BEFORE'.padEnd(16))}${c.dim('AFTER'.padEnd(16))}${c.dim('DELTA')}`);
  console.log(c.dim('  ' + '─'.repeat(74)));
  row('Overall Motion Score', `${b.score}/100 (${b.grade})`, `${a.score}/100 (${a.grade})`, `${d.score.delta >= 0 ? '+' : ''}${d.score.delta} pts`, d.score.improved);
  row('Performance Score', `${b.performanceScore}/100`, `${a.performanceScore}/100`, `${d.performanceScore.delta >= 0 ? '+' : ''}${d.performanceScore.delta} pts`, d.performanceScore.improved);
  row('Feel & Taste Score', `${b.tasteScore}/100`, `${a.tasteScore}/100`, `${d.tasteScore.delta >= 0 ? '+' : ''}${d.tasteScore.delta} pts`, d.tasteScore.improved);
  row('Avg FPS', `${b.avgFps} fps`, `${a.avgFps} fps`, `${d.avgFps.delta >= 0 ? '+' : ''}${d.avgFps.delta} fps`, d.avgFps.improved);
  row('Dropped Frames (>20ms)', `${b.droppedFrames}`, `${a.droppedFrames}`, `${d.droppedFrames.delta}`, d.droppedFrames.improved);
  row('Peak Frame Delta', `${b.maxFrameDeltaMs} ms`, `${a.maxFrameDeltaMs} ms`, `${d.maxFrameDeltaMs.delta} ms`, d.maxFrameDeltaMs.improved);
  row('Mid-Transition CLS', `${b.clsMidTransition}`, `${a.clsMidTransition}`, `${d.clsMidTransition.delta}`, d.clsMidTransition.improved);
  row('CDP Layout Reflows', `${b.layoutCountDelta}`, `${a.layoutCountDelta}`, `${d.layoutCountDelta.delta}`, d.layoutCountDelta.improved);
  row('Non-Composited Anims', `${b.nonCompositedAnimations}`, `${a.nonCompositedAnimations}`, `${d.nonCompositedAnimations.delta}`, d.nonCompositedAnimations.improved);
  row('Total Defects', `${b.defectCount}`, `${a.defectCount}`, `${d.defectCount.delta}`, d.defectCount.improved);

  console.log('');
  if (cmp.resolvedDefects.length > 0) {
    console.log(`  ${c.green(c.bold(`✓ Resolved ${cmp.resolvedDefects.length} defect(s):`))}`);
    for (const df of cmp.resolvedDefects) {
      const cat = df.category === 'taste' ? c.magenta('[TASTE]') : c.cyan('[PERF] ');
      console.log(`    ${c.green('✓')} ${cat} ${df.title} ${c.dim(`(${df.code})`)}`);
    }
  }
  if (cmp.remainingDefects.length > 0 || cmp.newDefects.length > 0) {
    console.log(`  ${c.red(c.bold(`✗ ${cmp.remainingDefects.length + cmp.newDefects.length} defect(s) remain:`))}`);
    for (const df of [...cmp.remainingDefects, ...cmp.newDefects]) {
      console.log(`    ${c.red('✗')} ${df.title} ${c.dim(`(${df.code})`)}`);
    }
  } else {
    console.log(`\n  ${c.green(c.bold('✓ Verification passed:'))} Fixed state hits 100/100 with 0 performance or taste defects.`);
  }

  if (cmp.artifacts) {
    console.log(`\n  ${c.bold('Shareable Visual Artifacts:')}`);
    if (cmp.artifacts.htmlReportPath) console.log(`    Interactive HTML Loop:   ${c.cyan(cmp.artifacts.htmlReportPath)}`);
    if (cmp.artifacts.contactSheetPath) console.log(`    Contact Sheet (PNG):     ${c.cyan(cmp.artifacts.contactSheetPath)}`);
    if (cmp.artifacts.videoPath) console.log(`    Split-Screen Video (X):  ${c.cyan(cmp.artifacts.videoPath)}`);
    if (cmp.artifacts.gifPath) console.log(`    Split-Screen GIF:        ${c.cyan(cmp.artifacts.gifPath)}`);
    if (cmp.artifacts.jsonPath) console.log(`    Comparison JSON:         ${c.cyan(cmp.artifacts.jsonPath)}`);
    if (cmp.artifacts.videoSkippedReason) console.log(`    Video/GIF:               ${c.dim(cmp.artifacts.videoSkippedReason)}`);
  }
  console.log('');
}

function printExtractSummary(spec: MotionTokenSpec): void {
  const s = spec.summary;
  const t = spec.tokens;
  console.log('');
  console.log(`${c.bold(c.magenta('Physics Anything · Extracted Motion Token Spec'))} ${c.dim(`(${spec.source.url})`)}`);
  console.log(c.dim('─'.repeat(78)));
  console.log(
    `  Animations: ${c.bold(String(s.animationsCaptured))}   ` +
    `Durations: ${c.bold(String(s.uniqueDurations))}   ` +
    `Easings: ${c.bold(String(s.uniqueEasings))}   ` +
    `Springs: ${c.bold(String(s.springsDetected))}   ` +
    `Staggers: ${c.bold(String(s.staggersDetected))}   ` +
    `GPU: ${c.green(`${s.compositorRatioPct}%`)}`
  );
  console.log(`  Dominant Feel: ${c.cyan(c.bold(s.dominantFeel))}`);

  if (t.durations.length) {
    console.log(`\n  ${c.bold('Durations:')}`);
    for (const d of t.durations) {
      console.log(`    ${c.cyan(d.name.padEnd(28))} ${c.bold(`${d.valueMs}ms`.padEnd(8))} ${c.dim(`(${d.role} · ${d.usageCount}×)`)}`);
    }
  }
  if (t.easings.length) {
    console.log(`\n  ${c.bold('Easing Curves:')}`);
    for (const e of t.easings) {
      console.log(`    ${c.cyan(e.name.padEnd(28))} ${c.white(e.cssValue)} ${c.dim(`· ${e.feel}`)}`);
    }
  }
  if (t.springs.length) {
    console.log(`\n  ${c.bold('Estimated Spring Physics:')}`);
    for (const sp of t.springs) {
      console.log(
        `    ${c.cyan(sp.name.padEnd(28))} ` +
        `stiffness=${c.bold(String(sp.stiffness))} damping=${c.bold(String(sp.damping))} mass=${sp.mass} ` +
        c.dim(`(~${sp.durationMs}ms · ${sp.overshootPct}% overshoot · ${sp.sourceSelector})`)
      );
    }
  }
  if (t.staggers.length) {
    console.log(`\n  ${c.bold('Stagger Cascades:')}`);
    for (const st of t.staggers) {
      console.log(
        `    ${c.cyan(st.name.padEnd(28))} ${c.bold(`${st.stepDelayMs}ms step`)} across ${st.itemCount} items ` +
        c.dim(`(${st.uniformityPct}% uniform · ${st.sharedDurationMs}ms · ${st.parentSelector})`)
      );
    }
  }

  if (spec.artifacts) {
    console.log(`\n  ${c.bold('Generated Reusable Spec Files:')}`);
    if (spec.artifacts.htmlReportPath) console.log(`    Interactive Replay HTML: ${c.cyan(spec.artifacts.htmlReportPath)}`);
    if (spec.artifacts.cssPath) console.log(`    CSS Custom Properties:   ${c.cyan(spec.artifacts.cssPath)}`);
    if (spec.artifacts.tsPath) console.log(`    Framer Motion / TS:      ${c.cyan(spec.artifacts.tsPath)}`);
    if (spec.artifacts.tokensJsonPath) console.log(`    Token Spec JSON:         ${c.cyan(spec.artifacts.tokensJsonPath)}`);
  }
  console.log('');
}

const program = new Command();

program
  .name('physics-anything')
  .description('Film it. Measure it. Ship it as UI motion. Real-world physics for your coding agent.')
  .version(VERSION);

program
  .command('extract [url]')
  .description('Steal motion from any URL: extract easing curves, durations, spring physics, and stagger delays as reusable tokens')
  .option('--click <selector>', 'CSS selector to click to trigger motion')
  .option('--hover <selector>', 'CSS selector to hover to trigger motion')
  .option('--actions <json>', 'JSON array of Playwright ActionSteps')
  .option('-d, --duration <ms>', 'Capture window in ms', '1200')
  .option('--viewport <WxH>', 'Browser viewport size', '1280x720')
  .option('-o, --out <dir>', 'Output directory for tokens.json, motion-tokens.css, motion-tokens.ts, and HTML preview', '.physics-anything/extract')
  .option('--demo', 'Extract motion tokens from the bundled polished demo workspace (no external URL required)')
  .option('--format <fmt>', 'Print specific export format directly to stdout: css | ts | json | prompt')
  .option('--json', 'Output strict MotionTokenSpec JSON to stdout')
  .option('--no-artifacts', 'Skip writing files to disk')
  .option('--open', 'Open the interactive replay HTML preview in your browser')
  .option('--headful', 'Show browser window while extracting')
  .action(async (urlArg: string | undefined, opts) => {
    let targetUrl = urlArg;
    let actions = parseActions(opts);
    let demoHandle: Awaited<ReturnType<typeof startDemoServer>> | null = null;

    if (opts.demo || !targetUrl) {
      if (!opts.demo && !targetUrl) {
        throw new Error('Provide a target <url> (e.g. https://linear.app) or pass --demo to test on the bundled showcase.');
      }
      demoHandle = await startDemoServer(0);
      targetUrl = demoHandle.fixedUrl;
      if (actions.length === 0) {
        actions = [{ type: 'click', selector: '#open-drawer-btn' }];
      }
    }

    try {
      const viewport = parseViewport(opts.viewport);
      const outDir = opts.artifacts === false ? undefined : path.resolve(opts.out);
      const spec = await extractMotion({
        url: targetUrl,
        actions,
        viewport,
        durationMs: Number(opts.duration),
        outputDir: outDir,
        generateArtifacts: opts.artifacts !== false,
        headful: Boolean(opts.headful),
      });

      if (opts.json || opts.format === 'json') {
        console.log(JSON.stringify(spec, null, 2));
      } else if (opts.format === 'css') {
        console.log(spec.exports.css);
      } else if (opts.format === 'ts') {
        console.log(spec.exports.typescript);
      } else if (opts.format === 'prompt') {
        console.log(spec.exports.agentPrompt);
      } else {
        printExtractSummary(spec);
      }

      if (opts.open && spec.artifacts?.htmlReportPath) {
        openInBrowser(spec.artifacts.htmlReportPath);
      }
    } finally {
      if (demoHandle) await demoHandle.close();
    }
  });

program
  .command('demo')
  .description('Compare the bundled demo app before and after fixing, and write the report and pictures')
  .option('-o, --out <dir>', 'Output directory for reports and artifacts', '.physics-anything/demo')
  .option('--json', 'Output machine-readable JSON to stdout')
  .option('--no-video', 'Skip optional ffmpeg split-screen HUD MP4/GIF export')
  .option('--open', 'Open the interactive HTML report in your default browser')
  .option('--headful', 'Show the browser window while capturing')
  .action(async (opts) => {
    if (!opts.json) {
      console.log(`\n${c.bold(c.cyan('Physics Anything'))} ${c.dim('— launching bundled Pulse workspace demo...')}`);
    }
    const demoServer = await startDemoServer(0);
    try {
      if (!opts.json) {
        console.log(c.dim(`  Demo server listening at ${demoServer.baseUrl}`));
        console.log(c.dim('  1/2 Inspecting BROKEN state (layout thrash, CLS, robotic linear, 0ms pop, uneven stagger, missing exit)...'));
        console.log(c.dim('  2/2 Inspecting FIXED state (60fps GPU transform, 40ms stagger, spring badge, 180ms exit, reduced-motion)...'));
      }
      const comparison = await compareMotion({
        before: {
          url: demoServer.brokenUrl,
          actions: [{ type: 'click', selector: '#open-drawer-btn' }],
          closeActions: [{ type: 'click', selector: '#close-drawer-btn' }],
          label: 'broken',
          durationMs: 1050,
          checkReducedMotion: true,
        },
        after: {
          url: demoServer.fixedUrl,
          actions: [{ type: 'click', selector: '#open-drawer-btn' }],
          closeActions: [{ type: 'click', selector: '#close-drawer-btn' }],
          label: 'fixed',
          durationMs: 1050,
          checkReducedMotion: true,
        },
        outputDir: path.resolve(opts.out),
        generateArtifacts: true,
        exportVideo: opts.video !== false,
        headful: Boolean(opts.headful),
      });

      if (opts.json) {
        console.log(JSON.stringify(comparison, null, 2));
      } else {
        printComparisonSummary(comparison);
      }

      if (opts.open && comparison.artifacts?.htmlReportPath) {
        openInBrowser(comparison.artifacts.htmlReportPath);
      }
    } finally {
      await demoServer.close();
    }
  });

program
  .command('inspect <url>')
  .description('Inspect UI motion for Performance (FPS, CLS, compositing) + Feel & Taste (robotic defaults, exits, staggers)')
  .option('--click <selector>', 'CSS selector to click to trigger motion')
  .option('--hover <selector>', 'CSS selector to hover to trigger motion')
  .option('--close-click <selector>', 'Optional CSS selector to close/dismiss UI and verify exit transitions')
  .option('--actions <json>', 'JSON array of Playwright ActionSteps')
  .option('-d, --duration <ms>', 'Telemetry capture window in ms', '1100')
  .option('--viewport <WxH>', 'Browser viewport size', '1280x720')
  .option('-l, --label <name>', 'Label for this inspection run', 'inspection')
  .option('-o, --out <dir>', 'Directory to write JSON, contact sheet, and HTML report')
  .option('--expected-duration <ms>', 'Assert transition duration matches this value (ms)')
  .option('--expected-easing <css>', 'Assert transition easing matches this CSS timing function')
  .option('--check-reduced-motion', 'Verify prefers-reduced-motion: reduce suppresses spatial animations')
  .option('--no-artifacts', 'Skip writing HTML/PNG artifact files')
  .option('--no-video', 'Skip optional ffmpeg MP4/GIF export')
  .option('--json', 'Output strict JSON to stdout')
  .option('--fail-on-defects', 'Exit with status code 1 if any critical or warning defect is detected')
  .option('--open', 'Open the generated HTML report in your browser')
  .option('--headful', 'Show browser window while capturing')
  .action(async (url: string, opts) => {
    const actions = parseActions(opts);
    const closeActions = opts.closeClick ? [{ type: 'click' as const, selector: opts.closeClick }] : undefined;
    const viewport = parseViewport(opts.viewport);
    const outDir = opts.artifacts === false
      ? undefined
      : path.resolve(opts.out ?? `.physics-anything/inspect-${Date.now()}`);

    const result = await inspectMotion({
      url,
      actions,
      closeActions,
      label: opts.label,
      viewport,
      durationMs: Number(opts.duration),
      outputDir: outDir,
      generateArtifacts: opts.artifacts !== false,
      exportVideo: opts.video !== false,
      checkReducedMotion: Boolean(opts.checkReducedMotion),
      headful: Boolean(opts.headful),
      thresholds: {
        expectedDurationMs: opts.expectedDuration ? Number(opts.expectedDuration) : undefined,
        expectedEasing: opts.expectedEasing,
      },
    });

    if (opts.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      printInspectionSummary(result);
    }

    if (opts.open && result.artifacts?.htmlReportPath) {
      openInBrowser(result.artifacts.htmlReportPath);
    }

    if (opts.failOnDefects && !result.summary.passed) {
      process.exitCode = 1;
    }
  });

program
  .command('compare <beforeUrl> <afterUrl>')
  .description('Compare two URLs and generate a shareable split-screen Before/After HUD video, GIF, contact sheet, and HTML loop')
  .option('--click <selector>', 'CSS selector to click')
  .option('--hover <selector>', 'CSS selector to hover')
  .option('--close-click <selector>', 'Optional close selector to verify exit transitions')
  .option('--actions <json>', 'JSON array of ActionSteps')
  .option('-d, --duration <ms>', 'Telemetry capture window in ms', '1100')
  .option('--viewport <WxH>', 'Browser viewport size', '1280x720')
  .option('-o, --out <dir>', 'Output directory', '.physics-anything/compare')
  .option('--check-reduced-motion', 'Verify prefers-reduced-motion: reduce on both URLs')
  .option('--no-video', 'Skip optional ffmpeg split-screen HUD MP4/GIF export')
  .option('--json', 'Output strict JSON to stdout')
  .option('--open', 'Open the interactive HTML report')
  .option('--headful', 'Show browser window while capturing')
  .action(async (beforeUrl: string, afterUrl: string, opts) => {
    const actions = parseActions(opts);
    const closeActions = opts.closeClick ? [{ type: 'click' as const, selector: opts.closeClick }] : undefined;
    const viewport = parseViewport(opts.viewport);

    const comparison = await compareMotion({
      before: {
        url: beforeUrl,
        actions,
        closeActions,
        label: 'before',
        viewport,
        durationMs: Number(opts.duration),
        checkReducedMotion: Boolean(opts.checkReducedMotion),
      },
      after: {
        url: afterUrl,
        actions,
        closeActions,
        label: 'after',
        viewport,
        durationMs: Number(opts.duration),
        checkReducedMotion: Boolean(opts.checkReducedMotion),
      },
      outputDir: path.resolve(opts.out),
      generateArtifacts: true,
      exportVideo: opts.video !== false,
      headful: Boolean(opts.headful),
    });

    if (opts.json) {
      console.log(JSON.stringify(comparison, null, 2));
    } else {
      printComparisonSummary(comparison);
    }

    if (opts.open && comparison.artifacts?.htmlReportPath) {
      openInBrowser(comparison.artifacts.htmlReportPath);
    }
  });

function printSiteAuditSummary(audit: SiteAuditResult): void {
  const s = audit.summary;
  console.log('');
  console.log(`${c.bold(c.cyan('Physics Anything · Director of Motion Design Audit'))} ${c.dim(`(${audit.url})`)}`);
  console.log(c.dim('─'.repeat(78)));
  console.log(
    `  Site Score: ${formatScore(s.score, s.grade)}   ` +
    `Performance: ${formatScore(s.performanceScore)}   ` +
    `Taste: ${formatScore(s.tasteScore)}   ` +
    `WCAG A11y: ${formatScore(s.accessibilityScore)}`
  );
  console.log(`  ${c.dim('Verdict:')} ${c.white(s.directorVerdict)}`);

  console.log(`\n  ${c.bold('5-Pillar Director Rubric:')}`);
  for (const pillar of audit.rubric) {
    const badge =
      pillar.status === 'pass'
        ? c.green('[PASS]')
        : pillar.status === 'warn'
          ? c.yellow('[WARN]')
          : c.red('[FAIL]');
    console.log(
      `    ${badge} ${pillar.label.padEnd(24)} ${formatScore(pillar.score).padEnd(18)} ${c.dim(pillar.metric)}`
    );
  }

  console.log(`\n  ${c.bold(`Scenes Audited (${audit.scenes.length}):`)}`);
  for (const sc of audit.scenes) {
    const issueTag = sc.defectCount === 0 ? c.green('0 issues') : c.red(`${sc.defectCount} issues`);
    console.log(
      `    ${c.cyan('•')} ${c.bold(sc.label.padEnd(20))} ${formatScore(sc.score, sc.grade)}  ${c.dim(`${Math.round(sc.avgFps)} fps · CLS ${sc.clsMidTransition}`)}  ${issueTag}`
    );
  }

  const issues = audit.layers.filter((l) => l.severity !== 'clean');
  if (issues.length === 0) {
    console.log(`\n  ${c.green(c.bold('✓ 0 motion defects across the entire site!'))}`);
  } else {
    console.log(`\n  ${c.red(c.bold(`✗ ${issues.length} actionable layer improvement(s):`))}`);
    for (const l of issues.slice(0, 12)) {
      const sev = l.severity === 'critical' ? c.red('[CRIT]') : c.yellow('[WARN]');
      console.log(`    ${sev} ${c.bold(l.sceneLabel)} → ${c.white(l.name)} ${c.cyan(`(${l.selector})`)}`);
      console.log(`           ${c.dim('Change:')} ${c.red(l.propBefore)} → ${c.green(l.propAfter)} (${l.afterDur}ms)`);
      console.log(`           ${c.dim('Why:   ')} ${l.plainWhy}`);
    }
  }
  console.log(`\n  ${c.dim('Tip: Run with --prompt to print a ready-to-paste AI fix prompt, or launch `physics-anything web` for side-by-side visuals.')}\n`);
}

program
  .command('audit <url>')
  .description('Run a full-site Director of Motion Design audit by default (no selectors needed)')
  .option('--focus <selector>', 'Optional CSS selector to prioritize alongside full-site discovery')
  .option('--max-interactions <n>', 'Max auto-discovered interactive controls to test', '3')
  .option('--no-scroll', 'Skip scroll-reveal audit pass')
  .option('--no-reduced-motion', 'Skip prefers-reduced-motion check')
  .option('--viewport <WxH>', 'Browser viewport size', '1280x720')
  .option('--prompt', 'Output only the ready-to-paste full-site AI fix prompt')
  .option('--json', 'Output strict JSON to stdout (without base64 frames)')
  .option('--fail-on-defects', 'Exit with status code 1 if critical defects are found')
  .option('--headful', 'Show browser window while auditing')
  .action(async (url: string, opts) => {
    const normalizedUrl = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    const audit = await auditSite({
      url: normalizedUrl,
      focusSelector: opts.focus,
      maxInteractions: Number(opts.maxInteractions),
      includeScroll: opts.scroll !== false,
      checkReducedMotion: opts.reducedMotion !== false,
      viewport: parseViewport(opts.viewport),
      headful: Boolean(opts.headful),
      captureFrames: false,
      trackImprovements: true,
    });

    if (opts.prompt) {
      console.log(audit.prompts.fullSite);
    } else if (opts.json) {
      const compact = {
        ...audit,
        scenes: audit.scenes.map(({ frames: _frames, ...rest }) => rest),
      };
      console.log(JSON.stringify(compact, null, 2));
    } else {
      printSiteAuditSummary(audit);
    }

    if (opts.failOnDefects && audit.summary.criticalCount > 0) {
      process.exit(1);
    }
  });

program
  .command('materials [id]')
  .description('List measured real-world materials, or print one as CSS (e.g. materials ball --on card)')
  .option('--on <component>', 'Component to move (card, button, row, list, tag, wait, like, badge, panel)')
  .option('--strength <how>', `How hard it lands: ${STRENGTHS.join(', ')}. Default: subtle`)
  .option('--as <format>', `${FORMATS.join(' or ')}. linear is one easing curve for a transition. Default: keyframes`)
  .option('--ms <ms>', 'Length in milliseconds. Default: what suits the strength', Number)
  .option('--prompt', 'Print a prompt for a coding agent instead of plain CSS')
  .option('--json', 'Output strict JSON to stdout')
  .action((id: string | undefined, opts) => {
    if (!id) {
      if (opts.json) {
        console.log(JSON.stringify([...MATERIALS, ...savedMotions()], null, 2));
        return;
      }
      console.log(`\n${c.bold(c.cyan('Physics Anything · Materials'))} ${c.dim('measured from real footage')}`);
      console.log(c.dim('─'.repeat(78)));
      for (const m of [...MATERIALS, ...savedMotions()]) {
        console.log(`  ${c.bold(c.cyan(m.id.padEnd(9)))} ${c.white(m.name.padEnd(16))} ${m.job}`);
        console.log(`  ${' '.repeat(26)} ${c.dim(`${m.facts[0][0]}: ${m.facts[0][1]} · fits ${m.fits.join(', ')}`)}`);
      }
      console.log(`\n  ${c.dim('Next: physics-anything materials ball --on card --strength subtle')}\n`);
      return;
    }
    const options = { component: opts.on, durationMs: opts.ms, strength: opts.strength, format: opts.as };
    const material = findMaterial(id);
    const css = materialCss(material, options);
    if (opts.json) console.log(JSON.stringify({ ...material, css }, null, 2));
    else console.log(opts.prompt ? materialPrompt(material, options) : css);
  });

program
  .command('film <clip>')
  .description('Turn a video of a real thing into a motion saved in motions/. Run it once to get a sheet of frames, then again with --at')
  .option('--at <x,y>', 'The thing to follow, in the pixels shown on the sheet')
  .option('--frame <n>', 'Frame that --at refers to', Number, 0)
  .option('--start <seconds>', 'Where to start reading. Five seconds are read', Number, 0)
  .option('--follow <what>', `Force one way of following: ${READERS.join(', ')}`)
  .option('--name <name>', 'Name to save it under. Default: the file name')
  .option('--force', 'Save it even when the reading may be wrong')
  .option('--json', 'Output strict JSON to stdout')
  .action(async (clip: string, opts) => {
    const { sheet, ...result } = await filmMotion(clip, { ...opts, at: opts.at?.split(',').map(Number) });
    const file = path.join('.physics-anything', 'film', `${path.parse(clip).name}${opts.at ? '-followed' : ''}.jpg`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, sheet!);
    if (opts.json) console.log(JSON.stringify({ ...result, sheet: file }, null, 2));
    else {
      console.log(`\n${result.message}\n\n  Sheet: ${file} (${result.frames} frames, each ${result.width} x ${result.height})`);
      if (result.motion) console.log(`  ${result.motion.line}\n${result.motion.facts.map(([k, v]) => `  ${k}: ${v}`).join('\n')}`);
      if (result.status === 'saved') console.log(`\n  Next: physics-anything materials ${result.motion!.id} --on card`);
      console.log('');
    }
    if (result.status === 'unsure' || result.status === 'nothing') process.exitCode = 2;
  });

program
  .command('guidelines [topic]')
  .description('Search or retrieve versioned Physics Anything guidelines (PERF, A11Y, INT, TEMP, CHOR, IMPL) and component recipes')
  .option('--search <query>', 'Compact search returning matching rule IDs and summaries (2-step retrieval)')
  .option('--rule <id>', 'Retrieve a single versioned guideline by stable rule ID (e.g. INT-003, PERF-001)')
  .option('--component <type>', 'Filter component recipe (drawer, modal, dropdown, toast, tabs, scroll-reveal, button)')
  .option('--json', 'Output strict JSON to stdout')
  .action((topic: string | undefined, opts) => {
    if (opts.rule) {
      const rule = getMotionGuidelineById(opts.rule);
      if (!rule) {
        console.error(c.red(`No versioned guideline found for ID "${opts.rule}".`));
        process.exit(1);
      }
      if (opts.json) {
        console.log(JSON.stringify(rule, null, 2));
        return;
      }
      console.log(`\n${c.bold(c.cyan(`${rule.id} v${rule.version}`))} ${c.bold(c.white(rule.title))}`);
      console.log(c.dim(`  [${rule.category} · ${rule.classification} · ${rule.evaluationMode} · Baseline: ${rule.browserCompatibility.baseline}]`));
      console.log(`  ${c.cyan('Summary:')} ${rule.summary}`);
      console.log(`  ${c.cyan('Applicability:')} ${rule.applicability}`);
      console.log(`  ${c.cyan('Detection:')} ${rule.detection.method}`);
      console.log(`  ${c.green('Remediation:')} ${rule.remediation.summary}\n`);
      return;
    }

    if (opts.search) {
      const matches = searchMotionGuidelines({ query: opts.search });
      if (opts.json) {
        console.log(JSON.stringify({ count: matches.length, matches }, null, 2));
        return;
      }
      console.log(`\n${c.bold(c.cyan('Physics Anything · Guideline Search'))} ${c.dim(`("${opts.search}")`)}`);
      console.log(c.dim('─'.repeat(78)));
      for (const m of matches) {
        console.log(`  ${c.bold(c.cyan(m.id))} ${c.dim(`v${m.version} [${m.classification}]`)} ${c.white(m.title)}`);
        console.log(`    ${c.dim(m.summary)}`);
      }
      console.log('');
      return;
    }

    const data = queryMotionGuidelines({ topic, componentType: opts.component });
    if (opts.json) {
      console.log(JSON.stringify(data, null, 2));
      return;
    }
    console.log(`\n${c.bold(c.cyan('Physics Anything · Director of Motion Design Guidelines'))}`);
    console.log(c.dim('─'.repeat(78)));
    for (const g of data.guidelines) {
      console.log(`  ${c.bold(c.white(g.title))} ${c.dim(`[${g.category} · ${g.standardRef.source}]`)}`);
      console.log(`    ${c.cyan('Rule:')} ${g.shortRule}`);
      console.log(`    ${c.dim('Why: ')} ${g.plainExplanation}`);
      console.log(`    ${c.green('Do:  ')} ${g.doExample}\n`);
    }
    if (opts.component || !topic) {
      console.log(`  ${c.bold('Component Presets:')}`);
      for (const p of data.presets) {
        console.log(
          `    ${c.cyan(p.component.padEnd(15))} enter ${c.bold(`${p.enterMs}ms`)} / exit ${c.bold(`${p.exitMs}ms`)}  ${c.dim(p.enterEasing)}`
        );
      }
      console.log('');
    }
  });

program
  .command('improvements [action] [id]')
  .description('List or mark tracked motion improvements (list | mark <id> --status fixed)')
  .option('--status <status>', 'Status filter or target status (open, in_progress, fixed, verified, wont_fix)')
  .option('--note <text>', 'Optional note when marking an improvement')
  .option('--url <url>', 'Optional URL filter')
  .option('--json', 'Output strict JSON to stdout')
  .action(async (action = 'list', id: string | undefined, opts) => {
    if (action === 'mark') {
      if (!id || !opts.status) {
        console.error(c.red('Usage: physics-anything improvements mark <id-or-selector> --status fixed [--note "..."]'));
        process.exit(1);
      }
      const updated = await markImprovement(id, opts.status as ImprovementStatus, opts.note);
      if (!updated) {
        console.error(c.red(`No tracked improvement found matching "${id}".`));
        process.exit(1);
      }
      if (opts.json) console.log(JSON.stringify(updated, null, 2));
      else console.log(`${c.green('✓')} Marked ${c.bold(updated.layerName)} (${updated.selector}) as ${c.cyan(updated.status)}`);
      return;
    }

    const summary = await getImprovementSummary(opts.url);
    if (opts.json) {
      console.log(JSON.stringify(summary, null, 2));
      return;
    }
    console.log(`\n${c.bold(c.cyan('Physics Anything · Tracked Improvements'))}`);
    console.log(c.dim('─'.repeat(78)));
    console.log(
      `  Total: ${c.bold(String(summary.total))}  Open: ${c.red(String(summary.open))}  In Progress: ${c.yellow(String(summary.inProgress))}  Fixed: ${c.cyan(String(summary.fixed))}  Verified: ${c.green(String(summary.verified))}\n`
    );
    for (const item of summary.items) {
      const st =
        item.status === 'verified'
          ? c.green('[VERIFIED]')
          : item.status === 'fixed'
            ? c.cyan('[FIXED]   ')
            : item.status === 'in_progress'
              ? c.yellow('[WIP]     ')
              : c.red('[OPEN]    ');
      console.log(`  ${st} ${c.bold(item.layerName)} ${c.dim(`(${item.selector})`)} — ${item.sceneLabel}`);
      console.log(`             ${c.dim(`ID: ${item.id}`)}`);
    }
    console.log('');
  });

program
  .command('web')
  .description('Open the web studio: audit a page and extract its motion in your browser')
  .option('-p, --port <port>', 'Port to listen on', '4190')
  .option('--open', 'Open the web studio in your default browser')
  .action(async (opts) => {
    const handle = await startWebStudioServer(Number(opts.port));
    console.log(`\n${c.bold(c.cyan('Physics Anything · Interactive Web Studio'))}`);
    console.log(`  Web Grader & Extractor: ${c.green(c.bold(handle.url))}`);
    console.log(`  Live Demo (Broken):     ${c.red(`${handle.url}/demo?mode=broken`)}`);
    console.log(`  Live Demo (Fixed):      ${c.green(`${handle.url}/demo?mode=fixed`)}`);
    console.log(c.dim('  Press Ctrl+C to stop.\n'));
    if (opts.open) {
      openInBrowser(handle.url);
    }
    await new Promise<void>((resolve) => {
      process.on('SIGINT', async () => {
        await handle.close();
        resolve();
      });
    });
  });

program
  .command('serve-demo')
  .description('Serve the bundled broken/fixed demo workspace locally for manual exploration')
  .option('-p, --port <port>', 'Port to listen on', '4173')
  .action(async (opts) => {
    const handle = await startDemoServer(Number(opts.port));
    console.log(`\n${c.bold(c.cyan('Physics Anything Demo Server'))}`);
    console.log(`  Broken state: ${c.red(handle.brokenUrl)}`);
    console.log(`  Fixed state:  ${c.green(handle.fixedUrl)}`);
    console.log(c.dim('  Press Ctrl+C to stop.\n'));
    await new Promise<void>((resolve) => {
      process.on('SIGINT', async () => {
        await handle.close();
        resolve();
      });
    });
  });

program
  .command('mcp')
  .description('Start the Physics Anything MCP server over stdio')
  .action(async () => {
    await runMcpServer();
  });

program.parseAsync(process.argv).catch((err) => {
  console.error(c.red(`Error: ${err instanceof Error ? err.message : String(err)}`));
  process.exit(1);
});
