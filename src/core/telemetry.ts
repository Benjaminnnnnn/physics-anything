import type { TrajectoryRecord, VisibilityTransitionRecord } from './types.js';

/**
 * Browser-side telemetry instrumentation injected into the inspected page.
 * Captures:
 *  - High-resolution requestAnimationFrame deltas
 *  - Web Animations API + CSS transitions/animations (preferring event.animation)
 *    including parentSelector, keyframe from/to values, easing, and stagger timing
 *  - JS-driven inline style mutations (MutationObserver fallback for manual/Framer/GSAP loops)
 *  - Visibility snapshots (detecting abrupt 0ms pop-ins and missing exit transitions)
 *  - Optional per-frame transform/opacity trajectories for spring physics extraction
 *  - PerformanceObserver('layout-shift') and PerformanceObserver('longtask')
 */

export interface RawBrowserTelemetry {
  originMs: number;
  endMs: number;
  pageTitle: string;
  frameTimestamps: number[];
  animations: Array<{
    id: string;
    name: string;
    type: 'css-transition' | 'css-animation' | 'waapi' | 'js-style';
    targetSelector: string;
    parentSelector: string | null;
    pseudoElement: string | null;
    properties: string[];
    durationMs: number;
    delayMs: number;
    easing: string;
    startTimeMs: number;
    endTimeMs: number;
    iterations: number | 'infinite';
    fromValues?: Record<string, string>;
    toValues?: Record<string, string>;
    rect?: { x: number; y: number; width: number; height: number };
    transformOrigin?: string;
    timelineType?: 'document' | 'scroll' | 'view';
  }>;
  visibilityTransitions: VisibilityTransitionRecord[];
  trajectories: TrajectoryRecord[];
  opaqueSurfaces: Array<{
    selector: string;
    kind: 'canvas-2d' | 'webgl' | 'webgpu' | 'svg-smil' | 'video' | 'lottie-inferred' | 'cross-origin-iframe';
    width: number;
    height: number;
    limitation: string;
  }>;
  layoutShifts: Array<{
    timestampMs: number;
    value: number;
    hadRecentInput: boolean;
    sources: Array<{
      selector: string;
      prevRect: { x: number; y: number; width: number; height: number };
      currRect: { x: number; y: number; width: number; height: number };
      deltaX: number;
      deltaY: number;
    }>;
  }>;
  longTasks: Array<{
    timestampMs: number;
    durationMs: number;
    name: string;
  }>;
}

export const TELEMETRY_BOOTSTRAP_SCRIPT = `(() => {
  if (window.__AML_BOOTSTRAPPED__) return;
  window.__AML_BOOTSTRAPPED__ = true;

  function buildSelector(el) {
    if (!el || el.nodeType !== 1) return 'unknown';
    if (el.id) return '#' + CSS.escape(el.id);
    const parts = [];
    let node = el;
    let depth = 0;
    while (node && node.nodeType === 1 && depth < 3) {
      let part = node.tagName.toLowerCase();
      if (node.id) {
        parts.unshift('#' + CSS.escape(node.id));
        break;
      }
      const cls = Array.from(node.classList || [])
        .filter((c) => c && !c.startsWith('aml-'))
        .slice(0, 2);
      if (cls.length) {
        part += '.' + cls.map((c) => CSS.escape(c)).join('.');
      }
      if (node.parentElement) {
        const siblings = Array.from(node.parentElement.children).filter(
          (s) => s.tagName === node.tagName
        );
        if (siblings.length > 1 && depth === 0) {
          part += ':nth-of-type(' + (siblings.indexOf(node) + 1) + ')';
        }
      }
      parts.unshift(part);
      node = node.parentElement;
      depth++;
    }
    return parts.join(' > ');
  }

  function toKebab(prop) {
    if (!prop || prop.includes('-')) return prop;
    return prop.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
  }

  function extractKeyframeData(anim) {
    const props = new Set();
    const fromValues = {};
    const toValues = {};
    try {
      if (anim.transitionProperty && typeof anim.transitionProperty === 'string') {
        props.add(toKebab(anim.transitionProperty));
      }
      const effect = anim.effect;
      if (effect && typeof effect.getKeyframes === 'function') {
        const kfs = effect.getKeyframes();
        for (let i = 0; i < kfs.length; i++) {
          const kf = kfs[i];
          for (const key of Object.keys(kf)) {
            if (
              key === 'offset' ||
              key === 'computedOffset' ||
              key === 'easing' ||
              key === 'composite'
            ) {
              continue;
            }
            const kebab = toKebab(key);
            props.add(kebab);
            const rawVal = kf[key];
            if (rawVal !== null && rawVal !== undefined && String(rawVal) !== '') {
              if (i === 0 && fromValues[kebab] === undefined) {
                fromValues[kebab] = String(rawVal);
              }
              if (i === kfs.length - 1) {
                toValues[kebab] = String(rawVal);
              }
            }
          }
        }
      }
    } catch (_) {}
    return {
      properties: Array.from(props),
      fromValues: Object.keys(fromValues).length ? fromValues : undefined,
      toValues: Object.keys(toValues).length ? toValues : undefined,
    };
  }

  function extractEasing(anim) {
    try {
      const effect = anim.effect;
      if (effect) {
        if (typeof effect.getTiming === 'function') {
          const timing = effect.getTiming();
          if (timing && timing.easing && timing.easing !== 'linear') {
            return String(timing.easing);
          }
        }
        if (typeof effect.getKeyframes === 'function') {
          const kfs = effect.getKeyframes();
          for (const kf of kfs) {
            if (kf.easing && kf.easing !== 'linear') {
              return String(kf.easing);
            }
          }
        }
        if (typeof effect.getTiming === 'function') {
          const timing = effect.getTiming();
          if (timing && timing.easing) return String(timing.easing);
        }
      }
    } catch (_) {}
    return 'linear';
  }

  function parseTransformMatrix(t) {
    if (!t || t === 'none') return { tx: 0, ty: 0, scaleX: 1, scaleY: 1 };
    if (t.startsWith('matrix3d(')) {
      const nums = t.slice(9, -1).split(',').map(Number);
      if (nums.length === 16) {
        return { tx: nums[12] || 0, ty: nums[13] || 0, scaleX: nums[0] || 1, scaleY: nums[5] || 1 };
      }
    }
    if (t.startsWith('matrix(')) {
      const nums = t.slice(7, -1).split(',').map(Number);
      if (nums.length === 6) {
        return { tx: nums[4] || 0, ty: nums[5] || 0, scaleX: Math.hypot(nums[0], nums[1]) || 1, scaleY: Math.hypot(nums[2], nums[3]) || 1 };
      }
    }
    return { tx: 0, ty: 0, scaleX: 1, scaleY: 1 };
  }

  function readRect(el) {
    if (!el || !el.isConnected) return undefined;
    try {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 && r.height <= 0) return undefined;
      return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
    } catch (_) {
      return undefined;
    }
  }

  function isElementVisiblyShown(el) {
    if (!el || !el.isConnected) return { visible: false, width: 0, height: 0, rect: undefined };
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) {
      return { visible: false, width: 0, height: 0, rect: undefined };
    }
    const r = el.getBoundingClientRect();
    const visible = r.width >= 40 && r.height >= 20 && r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth;
    return {
      visible,
      width: Math.round(r.width),
      height: Math.round(r.height),
      rect: { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) },
    };
  }

  function collectWatchElements() {
    const query = 'dialog, aside, nav, [role="dialog"], [role="menu"], [role="listbox"], [role="tooltip"], [role="alert"], [role="status"], [popover], [id]';
    const els = Array.from(document.querySelectorAll(query));
    return els.filter((el) => {
      const tag = el.tagName;
      return tag !== 'SCRIPT' && tag !== 'STYLE' && tag !== 'HEAD' && tag !== 'HTML' && tag !== 'BODY';
    }).slice(0, 120);
  }

  let state = null;

  function recordAnimation(anim, originMs) {
    if (!anim || !state) return;
    const effect = anim.effect;
    const target = effect && effect.target ? effect.target : null;
    const targetSelector = buildSelector(target);
    const parentSelector = target && target.parentElement ? buildSelector(target.parentElement) : null;
    const pseudoElement = effect && effect.pseudoElement ? String(effect.pseudoElement) : null;
    const { properties: props, fromValues, toValues } = extractKeyframeData(anim);

    if (target) {
      state.animatedElements.add(target);
      if (state.trackTrajectories && !state.trackedTrajectoryEls.has(target) && state.trackedTrajectoryEls.size < 20) {
        state.trackedTrajectoryEls.set(target, {
          selector: targetSelector,
          parentSelector,
          samples: [],
        });
      }
    }

    let type = 'waapi';
    let name = anim.id || 'waapi-animation';
    if (typeof CSSTransition !== 'undefined' && anim instanceof CSSTransition) {
      type = 'css-transition';
      name = 'transition:' + (anim.transitionProperty || props[0] || 'unknown');
    } else if (typeof CSSAnimation !== 'undefined' && anim instanceof CSSAnimation) {
      type = 'css-animation';
      name = anim.animationName || 'css-animation';
    }

    let durationMs = 0;
    let delayMs = 0;
    let iterations = 1;
    try {
      const timing = effect && typeof effect.getComputedTiming === 'function'
        ? effect.getComputedTiming()
        : null;
      if (timing) {
        durationMs = typeof timing.duration === 'number' ? timing.duration : 0;
        delayMs = typeof timing.delay === 'number' ? timing.delay : 0;
        iterations = timing.iterations === Infinity ? 'infinite' : Number(timing.iterations || 1);
      }
    } catch (_) {}

    const easing = extractEasing(anim);
    const rawStart = typeof anim.startTime === 'number' ? anim.startTime : performance.now();
    const relStart = Math.max(0, rawStart - originMs);
    const relEnd = relStart + delayMs + (iterations === 'infinite' ? durationMs : durationMs * iterations);

    const key = type + '|' + targetSelector + '|' + (pseudoElement || '') + '|' + name + '|' + props.sort().join(',');
    const existing = state.animationMap.get(key);
    const curRect = readRect(target);
    let transformOrigin;
    try {
      if (target && target.isConnected) {
        transformOrigin = getComputedStyle(target).transformOrigin || undefined;
      }
    } catch (_) {}
    let timelineType = 'document';
    try {
      const tl = anim.timeline;
      if (tl) {
        const ctor = tl.constructor && tl.constructor.name ? String(tl.constructor.name) : '';
        if (ctor === 'ViewTimeline') timelineType = 'view';
        else if (ctor === 'ScrollTimeline') timelineType = 'scroll';
      }
    } catch (_) {}
    let keyframeCount;
    try { keyframeCount = effect.getKeyframes().length; } catch (_) {}
    if (!existing) {
      state.animationMap.set(key, {
        id: 'anim-' + (state.animationMap.size + 1),
        name,
        type,
        targetSelector,
        parentSelector,
        pseudoElement,
        properties: props,
        durationMs: Math.round(durationMs * 100) / 100,
        delayMs: Math.round(delayMs * 100) / 100,
        easing,
        startTimeMs: Math.round(relStart * 100) / 100,
        endTimeMs: Math.round(relEnd * 100) / 100,
        iterations,
        fromValues,
        toValues,
        rect: curRect,
        transformOrigin,
        timelineType,
        keyframeCount,
      });
    } else {
      for (const p of props) {
        if (!existing.properties.includes(p)) existing.properties.push(p);
      }
      if (curRect && curRect.width > 0 && curRect.height > 0) {
        existing.rect = curRect;
      }
      if (durationMs > existing.durationMs) {
        existing.durationMs = Math.round(durationMs * 100) / 100;
      }
      if (relEnd > existing.endTimeMs) {
        existing.endTimeMs = Math.round(relEnd * 100) / 100;
      }
    }
  }

  window.__AML_START__ = function (opts) {
    const options = opts || {};
    const originMs = performance.now();
    const initialVis = new Map();
    for (const el of collectWatchElements()) {
      initialVis.set(el, isElementVisiblyShown(el));
    }

    state = {
      active: true,
      originMs,
      trackTrajectories: Boolean(options.trackTrajectories),
      frameTimestamps: [],
      animationMap: new Map(),
      jsStyleMutations: new Map(),
      animatedElements: new Set(),
      trackedTrajectoryEls: new Map(),
      initialVis,
      addedElements: new Set(),
      layoutShifts: [],
      longTasks: [],
      rafId: 0,
      observers: [],
      listeners: [],
    };

    // 1. rAF frame delta sampler + WAAPI snapshot + optional trajectory sampling
    const onRaf = (ts) => {
      if (!state || !state.active) return;
      state.frameTimestamps.push(ts);
      try {
        const anims = document.getAnimations({ subtree: true });
        for (const a of anims) {
          recordAnimation(a, originMs);
        }
      } catch (_) {}

      if (state.trackTrajectories && state.trackedTrajectoryEls.size > 0) {
        const tMs = Math.round((ts - originMs) * 100) / 100;
        for (const [el, rec] of state.trackedTrajectoryEls.entries()) {
          if (!el.isConnected || rec.samples.length >= 90) continue;
          const cs = getComputedStyle(el);
          const m = parseTransformMatrix(cs.transform);
          rec.samples.push({
            tMs,
            tx: Math.round(m.tx * 100) / 100,
            ty: Math.round(m.ty * 100) / 100,
            scaleX: Math.round(m.scaleX * 1000) / 1000,
            scaleY: Math.round(m.scaleY * 1000) / 1000,
            opacity: Math.round(Number(cs.opacity || 1) * 1000) / 1000,
          });
        }
      }
      state.rafId = requestAnimationFrame(onRaf);
    };
    state.rafId = requestAnimationFrame(onRaf);

    // 2. Transition & Animation events (prefer event.animation per modern web spec)
    const onAnimEvent = (ev) => {
      if (!state || !state.active) return;
      if ('animation' in ev && ev.animation) {
        recordAnimation(ev.animation, originMs);
        return;
      }
      if (ev.target && typeof ev.target.getAnimations === 'function') {
        for (const a of ev.target.getAnimations()) {
          recordAnimation(a, originMs);
        }
      }
    };
    for (const evName of ['transitionrun', 'transitionstart', 'animationstart']) {
      document.addEventListener(evName, onAnimEvent, true);
      state.listeners.push([evName, onAnimEvent]);
    }

    // 3. MutationObserver for JS-driven inline style animations + DOM node insertions
    const trackedJsProps = [
      'left', 'top', 'right', 'bottom', 'width', 'height',
      'margin-left', 'margin-top', 'margin-right', 'margin-bottom',
      'padding-left', 'padding-top', 'box-shadow', 'transform', 'opacity',
    ];
    const mo = new MutationObserver((mutations) => {
      if (!state || !state.active) return;
      const now = performance.now() - originMs;
      for (const m of mutations) {
        if (m.type === 'childList') {
          for (const node of m.addedNodes) {
            if (node && node.nodeType === 1) {
              state.addedElements.add(node);
            }
          }
          continue;
        }
        if (m.type !== 'attributes' || m.attributeName !== 'style') continue;
        const el = m.target;
        if (!el || el.nodeType !== 1 || !el.style) continue;
        const selector = buildSelector(el);
        const parentSelector = el.parentElement ? buildSelector(el.parentElement) : null;
        if (state.trackTrajectories && !state.trackedTrajectoryEls.has(el) && state.trackedTrajectoryEls.size < 20) {
          state.trackedTrajectoryEls.set(el, { selector, parentSelector, samples: [] });
        }
        for (const prop of trackedJsProps) {
          const val = el.style.getPropertyValue(prop);
          if (!val) continue;
          const key = selector + '|' + prop;
          let rec = state.jsStyleMutations.get(key);
          if (!rec) {
            rec = { el, selector, parentSelector, prop, firstVal: val, lastVal: val, changes: 1, firstMs: now, lastMs: now };
            state.jsStyleMutations.set(key, rec);
          } else if (rec.lastVal !== val) {
            rec.lastVal = val;
            rec.changes += 1;
            rec.lastMs = now;
          }
        }
      }
    });
    mo.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['style'],
    });
    state.observers.push(mo);

    // 4. PerformanceObserver for layout-shift
    try {
      const lsObserver = new PerformanceObserver((list) => {
        if (!state || !state.active) return;
        for (const entry of list.getEntries()) {
          if (entry.startTime < originMs - 16) continue;
          const sources = [];
          if (Array.isArray(entry.sources)) {
            for (const src of entry.sources) {
              const p = src.previousRect || { x: 0, y: 0, width: 0, height: 0 };
              const c = src.currentRect || { x: 0, y: 0, width: 0, height: 0 };
              sources.push({
                selector: buildSelector(src.node),
                prevRect: { x: Math.round(p.x), y: Math.round(p.y), width: Math.round(p.width), height: Math.round(p.height) },
                currRect: { x: Math.round(c.x), y: Math.round(c.y), width: Math.round(c.width), height: Math.round(c.height) },
                deltaX: Math.round(c.x - p.x),
                deltaY: Math.round(c.y - p.y),
              });
            }
          }
          state.layoutShifts.push({
            timestampMs: Math.round(Math.max(0, entry.startTime - originMs) * 100) / 100,
            value: Math.round(entry.value * 100000) / 100000,
            hadRecentInput: Boolean(entry.hadRecentInput),
            sources,
          });
        }
      });
      lsObserver.observe({ type: 'layout-shift', buffered: false });
      state.observers.push(lsObserver);
    } catch (_) {}

    // 5. PerformanceObserver for longtask
    try {
      const ltObserver = new PerformanceObserver((list) => {
        if (!state || !state.active) return;
        for (const entry of list.getEntries()) {
          if (entry.startTime < originMs - 16) continue;
          state.longTasks.push({
            timestampMs: Math.round(Math.max(0, entry.startTime - originMs) * 100) / 100,
            durationMs: Math.round(entry.duration * 100) / 100,
            name: entry.name || 'longtask',
          });
        }
      });
      ltObserver.observe({ type: 'longtask', buffered: false });
      state.observers.push(ltObserver);
    } catch (_) {}
  };

  function hasAnimatedSelfOrAncestor(el, animatedSet) {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      if (animatedSet.has(cur)) return true;
      cur = cur.parentElement;
    }
    return false;
  }

  window.__AML_STOP__ = function () {
    if (!state) return null;
    state.active = false;
    cancelAnimationFrame(state.rafId);
    for (const [evName, fn] of state.listeners) {
      document.removeEventListener(evName, fn, true);
    }
    for (const obs of state.observers) {
      try { obs.disconnect(); } catch (_) {}
    }

    // Promote multi-frame JS inline style mutations (>= 3 changes) into AnimationRecords
    for (const rec of state.jsStyleMutations.values()) {
      if (rec.changes >= 3) {
        if (rec.el) state.animatedElements.add(rec.el);
        const key = 'js-style|' + rec.selector + '|' + rec.prop;
        if (!state.animationMap.has(key)) {
          state.animationMap.set(key, {
            id: 'js-' + (state.animationMap.size + 1),
            name: 'js-style:' + rec.prop,
            type: 'js-style',
            targetSelector: rec.selector,
            parentSelector: rec.parentSelector,
            pseudoElement: null,
            properties: [rec.prop],
            durationMs: Math.round(Math.max(16, rec.lastMs - rec.firstMs) * 100) / 100,
            delayMs: 0,
            easing: 'js-driven',
            startTimeMs: Math.round(rec.firstMs * 100) / 100,
            endTimeMs: Math.round(rec.lastMs * 100) / 100,
            iterations: 1,
            fromValues: { [rec.prop]: rec.firstVal },
            toValues: { [rec.prop]: rec.lastVal },
          });
        }
      }
    }

    // Detect abrupt 0ms appearances & disappearances
    const visibilityTransitions = [];
    const seenVis = new Set();

    for (const [el, before] of state.initialVis.entries()) {
      const after = isElementVisiblyShown(el);
      if (!before.visible && after.visible) {
        const sel = buildSelector(el);
        if (!seenVis.has(sel)) {
          seenVis.add(sel);
          visibilityTransitions.push({
            selector: sel,
            parentSelector: el.parentElement ? buildSelector(el.parentElement) : null,
            direction: 'appear',
            width: after.width,
            height: after.height,
            rect: after.rect,
            hadAnimation: hasAnimatedSelfOrAncestor(el, state.animatedElements),
          });
        }
      } else if (before.visible && !after.visible) {
        const sel = buildSelector(el);
        if (!seenVis.has(sel)) {
          seenVis.add(sel);
          visibilityTransitions.push({
            selector: sel,
            parentSelector: el.parentElement ? buildSelector(el.parentElement) : null,
            direction: 'disappear',
            width: before.width,
            height: before.height,
            rect: before.rect,
            hadAnimation: hasAnimatedSelfOrAncestor(el, state.animatedElements),
          });
        }
      }
    }

    // Check newly mounted significant UI containers (modals, menus, tooltips, popovers)
    for (const el of state.addedElements) {
      if (!el.isConnected) continue;
      if (state.initialVis.has(el)) continue;
      const after = isElementVisiblyShown(el);
      if (after.visible && after.width >= 80 && after.height >= 28) {
        // Skip if parent was also newly added to avoid double-counting inner children
        if (el.parentElement && state.addedElements.has(el.parentElement)) continue;
        const sel = buildSelector(el);
        if (!seenVis.has(sel)) {
          seenVis.add(sel);
          visibilityTransitions.push({
            selector: sel,
            parentSelector: el.parentElement ? buildSelector(el.parentElement) : null,
            direction: 'appear',
            width: after.width,
            height: after.height,
            hadAnimation: hasAnimatedSelfOrAncestor(el, state.animatedElements),
          });
        }
      }
    }

    const trajectories = [];
    for (const rec of state.trackedTrajectoryEls.values()) {
      if (rec.samples.length >= 4) {
        trajectories.push(rec);
      }
    }

    // Detect opaque animation surfaces (Canvas, WebGL, SVG SMIL, Video) so limitations are reported honestly
    const opaqueSurfaces = [];
    try {
      for (const canvas of Array.from(document.querySelectorAll('canvas')).slice(0, 12)) {
        const r = canvas.getBoundingClientRect();
        if (r.width < 16 || r.height < 16) continue;
        let kind = 'canvas-2d';
        try {
          // Avoid creating a new context if one exists; inspect attribute hints or try non-destructive check
          const attrHint = (canvas.getAttribute('data-engine') || canvas.className || canvas.id || '').toLowerCase();
          if (attrHint.includes('webgl') || attrHint.includes('three') || attrHint.includes('gl')) {
            kind = 'webgl';
          }
        } catch (_) {}
        opaqueSurfaces.push({
          selector: buildSelector(canvas),
          kind,
          width: Math.round(r.width),
          height: Math.round(r.height),
          limitation: 'Canvas/WebGL pixel draw calls are opaque to DOM/WAAPI inspection; internal curves and keyframes cannot be deterministically extracted.',
        });
      }
      for (const smil of Array.from(document.querySelectorAll('svg animate, svg animateTransform, svg animateMotion')).slice(0, 8)) {
        const svg = smil.closest('svg');
        const r = svg ? svg.getBoundingClientRect() : { width: 0, height: 0 };
        opaqueSurfaces.push({
          selector: buildSelector(svg || smil),
          kind: 'svg-smil',
          width: Math.round(r.width),
          height: Math.round(r.height),
          limitation: 'SVG SMIL animations are declarative XML timelines outside WAAPI getAnimations().',
        });
      }
      for (const vid of Array.from(document.querySelectorAll('video')).slice(0, 6)) {
        const r = vid.getBoundingClientRect();
        if (r.width < 24 || r.height < 24) continue;
        opaqueSurfaces.push({
          selector: buildSelector(vid),
          kind: 'video',
          width: Math.round(r.width),
          height: Math.round(r.height),
          limitation: 'Pre-rendered video motion cannot be decomposed into CSS/WAAPI keyframes.',
        });
      }
    } catch (_) {}

    const out = {
      originMs: state.originMs,
      endMs: performance.now(),
      pageTitle: document.title || '',
      frameTimestamps: state.frameTimestamps,
      animations: Array.from(state.animationMap.values()),
      visibilityTransitions,
      trajectories,
      opaqueSurfaces,
      layoutShifts: state.layoutShifts,
      longTasks: state.longTasks,
    };
    state = null;
    return out;
  };
})();`;
