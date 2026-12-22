import { MATERIALS } from './materials/index.js';
import type { ComponentKind, Material, Pose } from './types.js';

/** What moves, and how far in px ([sideways, up and down]). */
const COMPONENTS: Record<ComponentKind, { name: string; selector: string; travel: [number, number] }> = {
  card: { name: 'notice', selector: '.notice', travel: [60, 110] },
  button: { name: 'button', selector: '.button', travel: [60, 60] },
  row: { name: 'row', selector: '.row', travel: [60, 90] },
  list: { name: 'list', selector: '.list', travel: [60, 80] },
  tag: { name: 'tag', selector: '.tag', travel: [0, 0] },
  wait: { name: 'loader', selector: '.loader', travel: [34, 0] },
  like: { name: 'like button', selector: '.like', travel: [0, 56] },
};

export interface MaterialOptions {
  component?: string;
  durationMs?: number;
}

type Key = Required<Pose> & { u: number };
const PROPS = ['x', 'y', 'r', 'o'] as const;
const n1 = (v: number): number => +v.toFixed(1);

/** Keep the fewest points that stay within eps of the curve (Ramer-Douglas-Peucker). */
function simplify(points: Key[], eps: number): Key[] {
  const keep = new Set([0, points.length - 1]);
  const visit = (a: number, b: number): void => {
    let worst = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const k = (points[i].u - points[a].u) / (points[b].u - points[a].u);
      const err = Math.max(...PROPS.map((q) => Math.abs(points[i][q] - (points[a][q] + (points[b][q] - points[a][q]) * k))));
      if (err > worst) [worst, at] = [err, i];
    }
    if (worst > eps) {
      keep.add(at);
      visit(a, at);
      visit(at, b);
    }
  };
  visit(0, points.length - 1);
  return [...keep].sort((a, b) => a - b).map((i) => points[i]);
}

function keyframes(pose: Material['parts'][number]['pose'], durationMs: number, [tx, ty]: [number, number]): Key[] {
  const steps = Math.max(60, Math.ceil(durationMs / 2));
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const p = { x: 0, y: 0, r: 0, o: 1, ...pose((i / steps) * durationMs, durationMs) };
    return { u: i / steps, x: p.x * tx, y: -p.y * ty, r: p.r, o: p.o * 20 }; // opacity x20 so eps treats a fade like a few px
  });
  return simplify(points, 0.35);
}

function transform(k: Key): string {
  const out: string[] = [];
  if (k.x || k.y || !k.r) out.push(`translate(${n1(k.x)}px, ${n1(k.y)}px)`);
  if (k.r) out.push(`rotate(${n1(k.r)}deg)`);
  return out.join(' ');
}

export function getMaterial(id: string): Material {
  const m = MATERIALS.find((q) => q.id === id);
  if (!m) throw new Error(`No material called "${id}". Available: ${MATERIALS.map((q) => q.id).join(', ')}.`);
  return m;
}

function resolve(material: string | Material, options: MaterialOptions) {
  const m = typeof material === 'string' ? getMaterial(material) : material;
  const kind = (options.component ?? m.fits[0]) as ComponentKind;
  if (!m.fits.includes(kind)) throw new Error(`${m.name} does not suit "${kind}". Use one of: ${m.fits.join(', ')}.`);
  const durationMs = options.durationMs ?? m.ms;
  if (!(durationMs >= m.min && durationMs <= m.max)) throw new Error(`${m.name} needs a length from ${m.min} to ${m.max} ms.`);
  return { m, component: COMPONENTS[kind], durationMs };
}

/** CSS keyframes for a material on a component. Timing is linear because the curve is already in the numbers. */
export function materialCss(material: string | Material, options: MaterialOptions = {}): string {
  const { m, component, durationMs } = resolve(material, options);
  const lag = durationMs * (m.stagger ?? 0);
  const each = durationMs * (1 - (m.stagger ?? 0));
  const selectors = m.parts.map((p) => p.selector ?? component.selector);
  const rules = m.parts.map((part, i) => {
    const frames = keyframes(part.pose, each, component.travel);
    const name = m.id + (i ? '-base' : '');
    const fades = frames.some((k) => k.o < 20);
    const lines = frames.map((k) => `  ${n1(k.u * 100)}% { transform: ${transform(k)};${fades ? ` opacity: ${n1(k.o / 20)};` : ''} }`);
    const body = [`  animation: ${name} ${Math.round(each)}ms linear ${m.loop ? 'infinite' : 'both'};`];
    if (frames.some((k) => k.r)) body.push('  transform-origin: 50% -18px;');
    if (lag)
      body.push(
        '  /* set --i to 0, 1, 2... and --count on each item */',
        `  animation-delay: calc(var(--i) / (var(--count) - 1) * ${Math.round(lag)}ms);`
      );
    return `@keyframes ${name} {\n${lines.join('\n')}\n}\n${selectors[i]} {\n${body.join('\n')}\n}\n`;
  });
  return `${rules.join('')}@media (prefers-reduced-motion: reduce) {\n  ${selectors.join(', ')} { animation: none; }\n}`;
}

/** The same motion as a prompt to paste into a coding agent. */
export function materialPrompt(material: string | Material, options: MaterialOptions = {}): string {
  const { m, component, durationMs } = resolve(material, options);
  return `Make my ${component.name} move like ${/^[aeiou]/i.test(m.name) ? 'an' : 'a'} ${m.name.toLowerCase()}.

${m.line}
Measured: ${m.facts.map(([label, value]) => `${label.toLowerCase()} ${value}`).join('; ')}.
Length: ${durationMs} ms${m.loop ? ', looping' : ''}.

Use these keyframes as they are, with linear timing between them (the curve is already in the numbers). Only animate transform and opacity. Turn it off for people who ask for reduced motion.

${materialCss(material, options)}`;
}
