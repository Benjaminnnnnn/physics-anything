#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {
  launchChromium,
  runInspectionWithBrowser,
  extractMotionWithBrowser,
  loadAllMotionGuidelines,
  searchMotionGuidelines,
  getMotionGuidelineById,
  prepareTraceableRemediation,
  computeApplicabilityAwareScore,
  buildMotionSpecFromInspection,
  evaluateTrackReconstructionFidelity,
  MotionSpecSchema,
  validateInspectionUrl,
  validateMcpActions,
} from '../dist/index.js';
import { buildCleanRoomRecreationHtml, startFixtureServer } from './fixtures.mjs';

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

async function runSuite1FoundationChecks() {
  const rules = loadAllMotionGuidelines(true);
  assert.ok(rules.length >= 12, `Expected >= 12 validated rules, got ${rules.length}`);

  // Two-step compact search -> retrieve test
  const intMatches = searchMotionGuidelines({ query: 'interruptible drawer', interaction: 'drawer' });
  assert.equal(intMatches[0]?.id, 'INT-003', `Expected INT-003 as top match, got ${intMatches[0]?.id}`);
  const intRule = getMotionGuidelineById('INT-003');
  assert.ok(intRule && intRule.version === '1.0.0');

  const a11yMatches = searchMotionGuidelines({ query: 'prefers reduced motion vestibular' });
  assert.equal(a11yMatches[0]?.id, 'A11Y-001');

  // Applicability-aware scoring test: N/A rules must be excluded, advisory must not penalize
  const score = computeApplicabilityAwareScore([
    { ruleId: 'PERF-001', ruleVersion: '1.0.0', classification: 'requirement', status: 'pass', evidenceSummary: 'GPU only' },
    { ruleId: 'A11Y-001', ruleVersion: '1.0.0', classification: 'requirement', status: 'pass', evidenceSummary: 'Reduced motion ok' },
    { ruleId: 'INT-003', ruleVersion: '1.0.0', classification: 'recommendation', status: 'not-applicable', evidenceSummary: 'Non-reversible' },
    { ruleId: 'TEMP-002', ruleVersion: '1.0.0', classification: 'design-judgment', status: 'advisory', evidenceSummary: 'Advisory curve' },
  ]);
  assert.equal(score.overallScore, 100);
  assert.equal(score.excludedCount, 1);
  assert.equal(score.advisoryCount, 1);

  // Security validation checks
  assert.throws(() => validateInspectionUrl('file:///etc/passwd'), /SECURITY_DISALLOWED_SCHEME/);
  assert.throws(() => validateInspectionUrl('http://169.254.169.254/latest/meta-data'), /SECURITY_BLOCKED_HOST/);
  assert.throws(() => validateInspectionUrl('http://192.168.1.10/admin'), /SECURITY_PRIVATE_NETWORK_BLOCKED/);
  assert.doesNotThrow(() => validateInspectionUrl('http://127.0.0.1:3000/app'));
  assert.throws(() => validateMcpActions([{ type: 'evaluate', script: 'alert(1)' }]), /SECURITY_EVALUATE_BLOCKED/);

  return {
    passed: true,
    validatedRules: rules.length,
    topSearchInt003: intMatches[0].id,
    topSearchA11y001: a11yMatches[0].id,
    securityChecksPassed: 5,
  };
}

async function runSuite2GraderCalibration(browser, server) {
  const cases = [
    {
      name: 'known-good-drawer',
      url: server.urlFor('known-good-drawer'),
      actions: [{ type: 'click', selector: '#toggle-btn' }],
      closeActions: [{ type: 'click', selector: '#toggle-btn' }],
      checkReducedMotion: true,
      checkInterruptibility: {
        targetSelector: '#drawer',
        reverseActions: [{ type: 'click', selector: '#toggle-btn' }],
        triggerSelector: '#toggle-btn',
        interruptAfterMs: 95,
      },
      expectedDefectCodes: [],
    },
    {
      name: 'known-good-measured-bounce',
      url: server.urlFor('known-good-measured-bounce'),
      actions: [{ type: 'click', selector: '#save' }],
      checkReducedMotion: true,
      expectedDefectCodes: [],
    },
    {
      name: 'flawed-interruptibility-drawer',
      url: server.urlFor('flawed-interruptibility-drawer'),
      actions: [{ type: 'click', selector: '#toggle-btn' }],
      checkReducedMotion: true,
      checkInterruptibility: {
        targetSelector: '#drawer',
        reverseActions: [{ type: 'click', selector: '#toggle-btn' }],
        triggerSelector: '#toggle-btn',
        interruptAfterMs: 140,
      },
      expectedDefectCodes: ['NON_INTERRUPTIBLE_TRANSITION'],
    },
    {
      name: 'flawed-reduced-motion',
      url: server.urlFor('flawed-reduced-motion'),
      actions: [{ type: 'click', selector: '#open-panel' }],
      checkReducedMotion: true,
      expectedDefectCodes: ['MISSING_REDUCED_MOTION'],
    },
    {
      name: 'flawed-layout-cls',
      url: server.urlFor('flawed-layout-cls'),
      actions: [{ type: 'click', selector: '#trigger-cls' }],
      checkReducedMotion: false,
      expectedDefectCodes: [
        'NON_COMPOSITED_ANIMATION',
        'LAYOUT_SHIFT_MID_TRANSITION',
        'LAYOUT_THRASHING',
      ],
    },
    {
      name: 'opaque-canvas-motion',
      url: server.urlFor('opaque-canvas-motion'),
      actions: [{ type: 'click', selector: '#start-canvas' }],
      checkReducedMotion: false,
      expectedDefectCodes: [],
      expectOpaqueCanvas: true,
    },
  ];

  let tp = 0;
  let fp = 0;
  let fn = 0;
  const caseResults = [];

  for (const tc of cases) {
    const run = await runInspectionWithBrowser(browser, {
      url: tc.url,
      label: tc.name,
      actions: tc.actions,
      closeActions: tc.closeActions,
      durationMs: 750,
      settleMs: 150,
      generateArtifacts: false,
      checkReducedMotion: tc.checkReducedMotion,
      checkInterruptibility: tc.checkInterruptibility,
    });

    const detectedCodes = Array.from(new Set(run.result.defects.map((d) => d.code)));
    const expectedSet = new Set(tc.expectedDefectCodes);

    for (const exp of expectedSet) {
      if (detectedCodes.includes(exp)) tp += 1;
      else fn += 1;
    }
    for (const det of detectedCodes) {
      if (!expectedSet.has(det)) fp += 1;
    }

    const spec = buildMotionSpecFromInspection({
      inspection: run.result,
      trajectories: run.result.trajectories ?? [],
      opaqueSurfaces: run.result.opaqueSurfaces ?? [],
      interruptibilityBySelector:
        run.result.interruptibility && tc.checkInterruptibility
          ? new Map([[tc.checkInterruptibility.targetSelector, run.result.interruptibility]])
          : undefined,
    });
    MotionSpecSchema.parse(spec);

    let opaqueCheckPassed = true;
    if (tc.expectOpaqueCanvas) {
      opaqueCheckPassed =
        spec.extractionSummary.opaqueSurfaces.length >= 1 &&
        spec.extractionSummary.opaqueSurfaces[0].kind === 'canvas-2d' &&
        spec.extractionSummary.observableTrackCount === 0 &&
        spec.extractionSummary.overallConfidence <= 0.2 &&
        spec.extractionSummary.limitations.length >= 1;
    }

    caseResults.push({
      name: tc.name,
      expectedDefectCodes: tc.expectedDefectCodes,
      detectedDefectCodes: detectedCodes,
      matched:
        tc.expectedDefectCodes.every((c) => detectedCodes.includes(c)) &&
        detectedCodes.every((c) => expectedSet.has(c)) &&
        opaqueCheckPassed,
      opaqueSurfaces: spec.extractionSummary.opaqueSurfaces.length,
      overallConfidence: spec.extractionSummary.overallConfidence,
      interruptibility: run.result.interruptibility
        ? {
            interruptible: run.result.interruptibility.interruptible,
            inputIgnoredDuringMotion: run.result.interruptibility.inputIgnoredDuringMotion,
            visualJumpPx: run.result.interruptibility.visualJumpPx,
            finalVisualMatchesAppState: run.result.interruptibility.finalVisualMatchesAppState,
          }
        : undefined,
    });
  }

  const precision = tp + fp > 0 ? round3(tp / (tp + fp)) : 1;
  const recall = tp + fn > 0 ? round3(tp / (tp + fn)) : 1;
  const falsePositiveRate = fp / Math.max(1, cases.length);

  return {
    passed: caseResults.every((c) => c.matched),
    truePositives: tp,
    falsePositives: fp,
    falseNegatives: fn,
    precision,
    recall,
    falsePositiveRate: round3(falsePositiveRate),
    cases: caseResults,
  };
}

async function runSuite3VerticalSliceInt003(browser, server) {
  // Step 1: Capture broken interaction + mid-flight reversal
  const beforeRun = await runInspectionWithBrowser(browser, {
    url: server.urlFor('flawed-interruptibility-drawer'),
    label: 'vertical-slice-before',
    actions: [{ type: 'click', selector: '#toggle-btn' }],
    durationMs: 700,
    settleMs: 150,
    generateArtifacts: false,
    checkReducedMotion: true,
    checkInterruptibility: {
      targetSelector: '#drawer',
      reverseActions: [{ type: 'click', selector: '#toggle-btn' }],
      triggerSelector: '#toggle-btn',
      interruptAfterMs: 140,
    },
  });

  const finding = beforeRun.result.defects.find((d) => d.code === 'NON_INTERRUPTIBLE_TRANSITION');
  assert.ok(finding, 'Vertical slice failed to detect NON_INTERRUPTIBLE_TRANSITION on broken fixture');
  assert.equal(finding.ruleId, 'INT-003');

  // Step 2: Retrieve relevant guideline via compact search -> retrieve
  const searchHits = searchMotionGuidelines({ defectCode: finding.code });
  assert.equal(searchHits[0]?.id, 'INT-003');
  const guideline = getMotionGuidelineById(searchHits[0].id);
  assert.ok(guideline);

  // Step 3: Generate traceable remediation plan
  const remediation = prepareTraceableRemediation({
    defect: finding,
    sourceUrl: beforeRun.result.meta.url,
  });
  assert.equal(remediation.guideline.id, 'INT-003');
  assert.ok(remediation.copyablePrompt.includes('INT-003'));

  // Step 4: Verify remediated implementation (reversing mid-flight smoothly)
  const afterRun = await runInspectionWithBrowser(browser, {
    url: server.urlFor('known-good-drawer'),
    label: 'vertical-slice-after',
    actions: [{ type: 'click', selector: '#toggle-btn' }],
    closeActions: [{ type: 'click', selector: '#toggle-btn' }],
    durationMs: 700,
    settleMs: 150,
    generateArtifacts: false,
    checkReducedMotion: true,
    checkInterruptibility: {
      targetSelector: '#drawer',
      reverseActions: [{ type: 'click', selector: '#toggle-btn' }],
      triggerSelector: '#toggle-btn',
      interruptAfterMs: 95,
    },
  });

  const beforeSpec = buildMotionSpecFromInspection({
    inspection: beforeRun.result,
    interruptibilityBySelector: new Map([['#drawer', beforeRun.result.interruptibility]]),
    verificationState: 'observed-live',
  });
  const afterSpec = buildMotionSpecFromInspection({
    inspection: afterRun.result,
    interruptibilityBySelector: new Map([['#drawer', afterRun.result.interruptibility]]),
    verificationState: 'verified-implementation',
  });

  const resolved = afterRun.result.defects.every((d) => d.code !== 'NON_INTERRUPTIBLE_TRANSITION') &&
    afterRun.result.interruptibility?.interruptible === true;

  assert.ok(resolved, 'Vertical slice verification failed after remediation');

  return {
    passed: true,
    findingRuleId: `${finding.ruleId}@${finding.ruleVersion}`,
    beforeInterruptibility: beforeRun.result.interruptibility,
    remediationTraceId: remediation.traceId,
    afterInterruptibility: afterRun.result.interruptibility,
    beforeVerificationState: beforeSpec.verificationState,
    afterVerificationState: afterSpec.verificationState,
    afterDefectCount: afterRun.result.defects.length,
  };
}

async function runSuite4ExtractionAndReconstruction(browser, server) {
  // Step 1: Extract authorized reference motion into canonical MotionSpec
  const { spec: tokenSpec, motionSpec: refSpec } = await extractMotionWithBrowser(browser, {
    url: server.urlFor('reference-authorized-motion'),
    actions: [{ type: 'click', selector: '#run-ref' }],
    durationMs: 900,
    settleMs: 150,
    generateArtifacts: false,
  });

  MotionSpecSchema.parse(refSpec);

  const refCssTrack = refSpec.tracks.find(
    (t) => t.target.selector === '#ref-sheet' && t.properties.all.includes('transform')
  );
  assert.ok(refCssTrack, 'Failed to extract ground-truth #ref-sheet CSS track');

  const refSpringTrack = refSpec.tracks.find((t) => t.target.selector === '#ref-spring-badge');

  // Step 2: Independently recreate #ref-sheet strictly from MotionSpec into clean-room markup
  const cleanRoomHtml = buildCleanRoomRecreationHtml(refCssTrack);
  server.setRoute('recreated-sheet', cleanRoomHtml);

  const { motionSpec: recSpec } = await extractMotionWithBrowser(browser, {
    url: server.urlFor('recreated-sheet'),
    actions: [{ type: 'click', selector: '#run-recreated' }],
    durationMs: 900,
    settleMs: 150,
    generateArtifacts: false,
  });

  const recCssTrack = recSpec.tracks.find(
    (t) => t.target.selector === '#recreated-card' && t.properties.all.includes('transform')
  );
  assert.ok(recCssTrack, 'Failed to capture recreated clean-room track');

  // Step 3: Evaluate quantitative fidelity against reference MotionSpec
  const fidelity = evaluateTrackReconstructionFidelity(refCssTrack, recCssTrack);
  assert.ok(fidelity.matched, `Reconstruction fidelity too low: ${JSON.stringify(fidelity)}`);

  return {
    passed: true,
    groundTruthCss: {
      expectedDurationMs: 280,
      measuredDurationMs: refCssTrack.timing.durationMs,
      expectedBezier: [0.16, 1, 0.3, 1],
      measuredBezier: refCssTrack.easing.cubicBezier,
      extractionSource: refCssTrack.extraction.method,
      confidence: refCssTrack.extraction.confidence,
    },
    groundTruthSpring: refSpringTrack
      ? {
          expected: { stiffness: 320, damping: 22, mass: 1 },
          inferred: refSpringTrack.spring
            ? {
                stiffness: refSpringTrack.spring.stiffness,
                damping: refSpringTrack.spring.damping,
                mass: refSpringTrack.spring.mass,
                overshootPct: refSpringTrack.spring.overshootPct,
                source: refSpringTrack.spring.source,
                confidence: refSpringTrack.spring.confidence,
              }
            : null,
          trajectorySamples: refSpringTrack.trajectory?.sampleCount ?? 0,
        }
      : { note: 'Spring badge track not captured' },
    reconstructionFidelity: fidelity,
    extractedTokensSummary: tokenSpec.summary,
  };
}

const SUITES = {
  1: {
    key: 'foundationAndSecurity',
    title: 'Foundation & Security',
    run: runSuite1FoundationChecks,
    line: (r) => `${r.validatedRules} rules validated, ${r.securityChecksPassed} security assertions`,
  },
  2: {
    key: 'graderCalibration',
    title: 'Grader Calibration',
    run: runSuite2GraderCalibration,
    line: (r) => `precision=${r.precision}, recall=${r.recall}, FPR=${r.falsePositiveRate}`,
  },
  3: {
    key: 'verticalSliceInt003',
    title: 'Vertical Slice (INT-003)',
    run: runSuite3VerticalSliceInt003,
    line: (r) => `before interruptible=${r.beforeInterruptibility.interruptible} → after=${r.afterInterruptibility.interruptible}`,
  },
  4: {
    key: 'extractionAndReconstruction',
    title: 'Extraction & Recreation',
    run: runSuite4ExtractionAndReconstruction,
    line: (r) =>
      `fidelity=${r.reconstructionFidelity.overallFidelityScore}/100, durErr=${r.reconstructionFidelity.durationErrorMs}ms, RMSE=${r.reconstructionFidelity.trajectoryFidelity?.normalizedRmse ?? 'n/a'}`,
  },
};

// node evals/run-eval.mjs        every suite
// node evals/run-eval.mjs 2 4    only these
// Run one at a time on a quiet machine. Suites time real frames, so a busy computer shows up as FRAME_DROP and fails suite 2.
async function main() {
  const picked = process.argv.slice(2);
  const unknown = picked.filter((n) => !SUITES[n]);
  if (unknown.length) throw new Error(`Unknown suite ${unknown.join(', ')}. Use ${Object.keys(SUITES).join(', ')}.`);
  const ids = picked.length ? picked : Object.keys(SUITES);

  const startedAt = new Date().toISOString();
  const needsBrowser = ids.some((n) => n !== '1');
  const server = needsBrowser ? await startFixtureServer() : null;
  const browser = needsBrowser ? await launchChromium() : null;
  try {
    const suites = {};
    console.log('\nPhysics Anything — Reproducible Evaluation Report');
    console.log('─'.repeat(74));
    for (const n of ids) {
      const { key, title, run, line } = SUITES[n];
      const result = await run(browser, server);
      suites[key] = result;
      console.log(`  ${n}. ${`${title}:`.padEnd(26)} ${result.passed ? 'PASS' : 'FAIL'} (${line(result)})`);
    }
    const allPassed = Object.values(suites).every((s) => s.passed);

    const outDir = path.resolve('.physics-anything');
    await fs.mkdir(outDir, { recursive: true });
    const outPath = path.join(outDir, `eval-results${picked.length ? `-${ids.join('-')}` : ''}.json`);
    await fs.writeFile(outPath, JSON.stringify({ schemaVersion: '1.0.0', executedAt: startedAt, allPassed, suites }, null, 2), 'utf8');
    console.log(`\n  Saved full results -> ${outPath}\n`);

    if (!allPassed) process.exitCode = 1;
  } finally {
    await browser?.close();
    await server?.close();
  }
}

main().catch((err) => {
  console.error('Eval failed:', err);
  process.exit(1);
});
