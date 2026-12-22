import type { Browser, Page } from 'playwright';
import type { ActionStep, Viewport } from './types.js';
import type { InterruptibilityEvidence } from './motion-spec.js';

export interface InterruptibilityProbeOptions {
  url: string;
  openActions: ActionStep[];
  reverseActions: ActionStep[];
  targetSelector: string;
  /** Optional trigger selector to inspect aria-expanded / disabled state */
  triggerSelector?: string;
  /** Expected forward duration in ms so we interrupt mid-flight (~35–45%) */
  expectedDurationMs?: number;
  /** Explicit override for when to fire reverseActions after openActions */
  interruptAfterMs?: number;
  viewport?: Viewport;
  settleMs?: number;
}

interface ElementVisualSnapshot {
  exists: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
  display: string;
  visibility: string;
  pointerEvents: string;
  transform: string;
  ariaExpanded: string | null;
  dataState: string | null;
  hasOpenClass: boolean;
  triggerDisabled: boolean;
  triggerPointerEvents: string | null;
}

async function runSimpleActions(page: Page, actions: ActionStep[]): Promise<void> {
  for (const step of actions) {
    if (step.type === 'click' && step.selector) {
      await page.locator(step.selector).first().click({ timeout: 5000, force: false });
    } else if (step.type === 'press' && step.key) {
      await page.keyboard.press(step.key);
    } else if (step.type === 'hover' && step.selector) {
      await page.locator(step.selector).first().hover({ timeout: 5000 });
    } else if (step.type === 'wait') {
      await page.waitForTimeout(step.ms ?? 100);
    }
  }
}

async function snapshotElement(
  page: Page,
  targetSelector: string,
  triggerSelector?: string
): Promise<ElementVisualSnapshot> {
  return page.evaluate(
    ({ sel, trigSel }) => {
      const el = document.querySelector(sel) as HTMLElement | null;
      const trig = trigSel ? (document.querySelector(trigSel) as HTMLElement | null) : null;
      const trigCs = trig ? getComputedStyle(trig) : null;
      if (!el) {
        return {
          exists: false,
          x: 0,
          y: 0,
          width: 0,
          height: 0,
          opacity: 0,
          display: 'none',
          visibility: 'hidden',
          pointerEvents: 'none',
          transform: 'none',
          ariaExpanded: trig?.getAttribute('aria-expanded') ?? null,
          dataState: null,
          hasOpenClass: false,
          triggerDisabled: Boolean((trig as HTMLButtonElement | null)?.disabled),
          triggerPointerEvents: trigCs?.pointerEvents ?? null,
        };
      }
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        exists: true,
        x: Math.round(r.x * 100) / 100,
        y: Math.round(r.y * 100) / 100,
        width: Math.round(r.width * 100) / 100,
        height: Math.round(r.height * 100) / 100,
        opacity: Math.round(Number(cs.opacity || 0) * 1000) / 1000,
        display: cs.display,
        visibility: cs.visibility,
        pointerEvents: cs.pointerEvents,
        transform: cs.transform,
        ariaExpanded: trig?.getAttribute('aria-expanded') ?? el.getAttribute('aria-expanded'),
        dataState: el.getAttribute('data-state'),
        hasOpenClass: el.classList.contains('open') || el.hasAttribute('open'),
        triggerDisabled: Boolean((trig as HTMLButtonElement | null)?.disabled),
        triggerPointerEvents: trigCs?.pointerEvents ?? null,
      };
    },
    { sel: targetSelector, trigSel: triggerSelector ?? null }
  );
}

function isVisuallyClosed(snap: ElementVisualSnapshot, initial: ElementVisualSnapshot, vw: number): boolean {
  if (!snap.exists) return true;
  if (snap.display === 'none' || snap.visibility === 'hidden' || snap.opacity <= 0.05) return true;
  if (snap.width <= 2 || snap.height <= 2) return true;
  // Off-screen or returned to initial position within 6px
  const distToInitial = Math.hypot(snap.x - initial.x, snap.y - initial.y) + Math.abs(snap.width - initial.width);
  if (distToInitial <= 8 && Math.abs(snap.opacity - initial.opacity) <= 0.1) return true;
  if (snap.x >= vw - 2 || snap.x + snap.width <= 2) return true;
  return false;
}

/**
 * Deterministic runtime probe for Guideline INT-003 (Interactive transitions should be interruptible).
 *
 * Procedure:
 *  1. Capture baseline closed state (initial).
 *  2. Trigger openActions.
 *  3. Wait until mid-flight (~38% of expected duration, bounded to 80–260ms).
 *  4. Snapshot mid-flight position/transform & check whether trigger is locked.
 *  5. Trigger reverseActions mid-flight.
 *  6. Immediately snapshot after 1 animation frame (~24ms) to detect abrupt jump/snap back to start or end.
 *  7. Wait for settlement and verify final visual state converges with closed/application state.
 */
export async function probeInterruptibility(
  browser: Browser,
  options: InterruptibilityProbeOptions
): Promise<InterruptibilityEvidence> {
  const viewport = options.viewport ?? { width: 1280, height: 720 };
  const settleMs = options.settleMs ?? 200;
  const durationGuess = options.expectedDurationMs ?? 300;
  const interruptDelayMs =
    options.interruptAfterMs ?? Math.max(80, Math.min(260, Math.round(durationGuess * 0.38)));

  const ctx = await browser.newContext({ viewport, reducedMotion: 'no-preference' });
  try {
    const page = await ctx.newPage();
    await page.goto(options.url, { waitUntil: 'networkidle', timeout: 20000 }).catch(async () => {
      await page.goto(options.url, { waitUntil: 'domcontentloaded', timeout: 20000 });
    });
    await page.waitForTimeout(settleMs);

    // Track transitioncancel / animationcancel events
    await page.evaluate(() => {
      (window as unknown as { __AML_CANCEL_COUNT__: number }).__AML_CANCEL_COUNT__ = 0;
      const bump = () => {
        (window as unknown as { __AML_CANCEL_COUNT__: number }).__AML_CANCEL_COUNT__ += 1;
      };
      document.addEventListener('transitioncancel', bump, true);
      document.addEventListener('animationcancel', bump, true);
    });

    const initial = await snapshotElement(page, options.targetSelector, options.triggerSelector);

    // Step 1: Trigger open
    await runSimpleActions(page, options.openActions);

    // Step 2: Wait until mid-flight
    await page.waitForTimeout(interruptDelayMs);
    const midFlight = await snapshotElement(page, options.targetSelector, options.triggerSelector);

    // Step 3: Trigger opposite interaction mid-flight
    let clickBlockedError = false;
    try {
      await runSimpleActions(page, options.reverseActions);
    } catch {
      clickBlockedError = true;
    }

    // Step 4: Sample one frame after reverse trigger to detect abrupt visual jump
    await page.waitForTimeout(24);
    const postInterruptTick = await snapshotElement(page, options.targetSelector, options.triggerSelector);

    // Step 5: Wait for transition + potential stale timers to finish
    await page.waitForTimeout(Math.max(550, durationGuess + 260));
    const settled = await snapshotElement(page, options.targetSelector, options.triggerSelector);

    const cancelEventsObserved = await page.evaluate(
      () => (window as unknown as { __AML_CANCEL_COUNT__?: number }).__AML_CANCEL_COUNT__ ?? 0
    );

    const visualJumpPx =
      Math.round(
        Math.max(
          Math.hypot(postInterruptTick.x - midFlight.x, postInterruptTick.y - midFlight.y),
          Math.abs(postInterruptTick.width - midFlight.width)
        ) * 100
      ) / 100;

    // Also measure if the element snapped abruptly to display:none or opacity 0 in 1 tick while mid-flight
    const snappedInvisibleInOneTick =
      midFlight.opacity > 0.25 &&
      (postInterruptTick.display === 'none' || postInterruptTick.opacity === 0);

    const finalVisClosed = isVisuallyClosed(settled, initial, viewport.width);
    const finalAppClosed =
      settled.ariaExpanded === 'false' ||
      settled.dataState === 'closed' ||
      (!settled.hasOpenClass && settled.ariaExpanded !== 'true');

    // If the reverse click was ignored mid-flight, the panel finished opening instead of closing!
    const inputIgnoredDuringMotion =
      clickBlockedError ||
      midFlight.triggerDisabled ||
      midFlight.triggerPointerEvents === 'none' ||
      (!finalVisClosed && settled.hasOpenClass) ||
      settled.ariaExpanded === 'true';

    const finalVisualMatchesAppState = finalVisClosed === finalAppClosed;
    const convergedToClosed = finalVisClosed && finalAppClosed;
    const retargetedFromCurrentState =
      !inputIgnoredDuringMotion && visualJumpPx <= 32 && !snappedInvisibleInOneTick;

    const interruptible =
      !inputIgnoredDuringMotion &&
      retargetedFromCurrentState &&
      finalVisualMatchesAppState &&
      convergedToClosed;

    const failureReasons: string[] = [];
    if (inputIgnoredDuringMotion) {
      failureReasons.push('Opposite interaction was ignored or locked while transition was in flight.');
    }
    if (visualJumpPx > 32 || snappedInvisibleInOneTick) {
      failureReasons.push(
        `Element jumped discontinuously on interruption (Δ=${visualJumpPx}px${snappedInvisibleInOneTick ? ', snapped invisible in 1 frame' : ''}).`
      );
    }
    if (!finalVisualMatchesAppState) {
      failureReasons.push(
        `Final visual state (${finalVisClosed ? 'closed' : 'open'}) contradicted application state (${finalAppClosed ? 'closed' : 'open'}).`
      );
    } else if (!convergedToClosed) {
      failureReasons.push(
        'Element remained open after mid-flight close interruption instead of converging to closed state.'
      );
    }

    return {
      tested: true,
      interruptible,
      interruptAtProgress: Math.round(Math.min(0.95, interruptDelayMs / Math.max(1, durationGuess)) * 100) / 100,
      interruptDelayMs,
      inputIgnoredDuringMotion,
      visualJumpPx,
      retargetedFromCurrentState,
      finalVisualMatchesAppState,
      cancelEventsObserved,
      positionBeforeInterrupt: { x: midFlight.x, y: midFlight.y, opacity: midFlight.opacity },
      positionAfterInterruptTick: {
        x: postInterruptTick.x,
        y: postInterruptTick.y,
        opacity: postInterruptTick.opacity,
      },
      finalVisualState: finalVisClosed ? 'closed' : 'open',
      finalAppState: finalAppClosed ? 'closed' : 'open',
      notes:
        failureReasons.length > 0
          ? failureReasons.join(' ')
          : `Smoothly reversed mid-flight at ${interruptDelayMs}ms (jump=${visualJumpPx}px, cancelEvents=${cancelEventsObserved}) and converged to closed state.`,
    };
  } finally {
    await ctx.close();
  }
}
