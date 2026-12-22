import type { CopyFormat, InspectorTab, MotionLayer } from '../types/studio';

export function evalCubicBezier(u: number, p1: number, p2: number): number {
  const t = Math.max(0, Math.min(1, u));
  const inv = 1 - t;
  return 3 * inv * inv * t * p1 + 3 * inv * t * t * p2 + t * t * t;
}

/** Solve x(t) = progress on a cubic-bezier(x1,y1,x2,y2) via Newton/bisection and return y(t). */
export function solveCubicBezierY(progress: number, bezier: [number, number, number, number]): number {
  const xTarget = Math.max(0, Math.min(1, progress));
  if (xTarget <= 0) return 0;
  if (xTarget >= 1) return 1;
  const [x1, y1, x2, y2] = bezier;
  let lo = 0;
  let hi = 1;
  let t = xTarget;
  for (let i = 0; i < 12; i++) {
    const x = evalCubicBezier(t, x1, x2);
    if (Math.abs(x - xTarget) < 1e-4) break;
    if (x < xTarget) lo = t;
    else hi = t;
    t = (lo + hi) / 2;
  }
  return evalCubicBezier(t, y1, y2);
}

export function evalMotionProgress(layer: MotionLayer, tab: InspectorTab, currentMs: number): number {
  const dur = Math.max(40, layer.afterDur);
  const start = Math.max(0, layer.afterStart);
  const raw = (currentMs - start) / dur;
  if (raw <= 0) return 0;
  if (raw >= 1) return 1;
  if (tab === 'spring') {
    const { stiffness, damping, mass } = layer.spring;
    const w0 = Math.sqrt(stiffness / mass);
    const zeta = damping / (2 * Math.sqrt(stiffness * mass));
    const sec = Math.max(0.16, dur / 1000) * raw;
    if (zeta < 1) {
      const wd = w0 * Math.sqrt(1 - zeta * zeta);
      return 1 - Math.exp(-zeta * w0 * sec) * (Math.cos(wd * sec) + ((zeta * w0) / wd) * Math.sin(wd * sec));
    }
    return 1 - Math.exp(-w0 * sec) * (1 + w0 * sec);
  }
  return solveCubicBezierY(raw, layer.afterBezier);
}

export function springToCssLinear(stiffness: number, damping: number, mass: number, durMs: number): string {
  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  const sec = Math.max(0.16, durMs / 1000);
  const vals: string[] = [];

  for (let i = 0; i <= 14; i++) {
    const t = (i / 14) * sec;
    let y: number;
    if (zeta < 1) {
      const wd = w0 * Math.sqrt(1 - zeta * zeta);
      y = 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t));
    } else {
      y = 1 - Math.exp(-w0 * t) * (1 + w0 * t);
    }
    if (i === 0) y = 0;
    if (i === 14) y = 1;
    vals.push(String(Math.round(y * 1000) / 1000));
  }
  return `linear(${vals.join(', ')})`;
}

export function sampleSpringCurve(stiffness: number, damping: number, mass: number, steps = 40): Array<[number, number]> {
  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const t = u * 0.65;
    let y: number;
    if (zeta < 1) {
      const wd = w0 * Math.sqrt(1 - zeta * zeta);
      y = 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t));
    } else {
      y = 1 - Math.exp(-w0 * t) * (1 + w0 * t);
    }
    pts.push([u, Math.max(-0.12, Math.min(1.22, y))]);
  }
  return pts;
}

export function getActiveEasingCss(layer: MotionLayer, tab: InspectorTab): string {
  if (tab === 'spring') {
    return springToCssLinear(layer.spring.stiffness, layer.spring.damping, layer.spring.mass, layer.afterDur);
  }
  const [x1, y1, x2, y2] = layer.afterBezier;
  return `cubic-bezier(${x1}, ${y1}, ${x2}, ${y2})`;
}

export function buildFixOutput(layers: MotionLayer[], fmt: CopyFormat, tab: InspectorTab): string {
  if (fmt === 'css') {
    return layers
      .map((el) => {
        const ease = getActiveEasingCss(el, tab);
        return `${el.selector} {\n  transition: transform ${el.afterDur}ms ${ease}, opacity ${el.afterDur}ms ${ease};\n  will-change: transform, opacity;\n}`;
      })
      .join('\n\n');
  }

  if (fmt === 'framer') {
    return layers
      .map((el) => {
        if (tab === 'spring') {
          return `// ${el.name} (${el.selector})\ntransition={{ type: "spring", stiffness: ${el.spring.stiffness}, damping: ${el.spring.damping}, mass: ${el.spring.mass} }}`;
        }
        return `// ${el.name} (${el.selector})\ntransition={{ duration: ${Math.round(el.afterDur / 10) / 100}, ease: [${el.afterBezier.join(', ')}] }}`;
      })
      .join('\n\n');
  }

  return [
    'Fix UI motion to achieve 60fps compositor-only rendering, 0 CLS, and crafted curves:',
    '',
    ...layers.map(
      (el, i) =>
        `${i + 1}. ${el.name} (${el.selector}): change ${el.propBefore} (${el.beforeDur}ms) → ${el.propAfter} (${el.afterDur}ms, ${getActiveEasingCss(el, tab)}). [${el.standard}]`
    ),
    '',
    'Honor @media (prefers-reduced-motion: reduce) (WCAG 2.3.3) and re-verify with: npx physics-anything inspect <url> --check-reduced-motion --fail-on-defects',
  ].join('\n');
}

export function humanizeLayerName(selector: string): string {
  if (selector === 'FRAME_DROP') return 'Frame Timing';
  if (selector === 'LAYOUT_THRASHING') return 'Layout Reflows';
  const cleaned = selector
    .replace(/^#/, '')
    .replace(/:nth-of-type\(\d+\)/g, '')
    .split('>')
    .pop()
    ?.trim() ?? selector;
  const formatted = cleaned
    .replace(/[-_.]+/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase())
    .trim();
  return (formatted || selector).slice(0, 18);
}
