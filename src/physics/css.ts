import { MATERIALS } from './materials/index.js';
import type { ComponentKind, Material, Pose, Strength } from './types.js';

/** What moves, and how far in px ([sideways, up and down]). */
export const COMPONENTS: Record<ComponentKind, { name: string; selector: string; travel: [number, number] }> = {
  card: { name: 'notice', selector: '.notice', travel: [60, 110] },
  button: { name: 'button', selector: '.button', travel: [60, 60] },
  row: { name: 'row', selector: '.row', travel: [60, 90] },
  list: { name: 'list', selector: '.list', travel: [60, 80] },
  tag: { name: 'tag', selector: '.tag', travel: [0, 0] },
  wait: { name: 'loader', selector: '.loader', travel: [58, 0] },
  like: { name: 'like button', selector: '.like', travel: [0, 56] },
  badge: { name: 'badge', selector: '.badge', travel: [0, 0] },
  panel: { name: 'panel', selector: '.panel', travel: [280, 0] },
};

/** Share of the full drop, push or hit. */
export const PUSH: Record<Strength, number> = { subtle: 0.25, clear: 0.5, full: 1 };
export const STRENGTHS = Object.keys(PUSH) as Strength[];
export const FORMATS = ['keyframes', 'linear'] as const;

export interface MaterialOptions {
  component?: string;
  /** Leave out to use the length that goes with the strength. */
  durationMs?: number;
  /** How hard it is dropped, pushed or hit. Default: subtle. */
  strength?: string;
  /** `linear` gives one easing curve for a transition. Only for motions with a single moving value. */
  format?: string;
}

/** One keyframe: `u` is the share of the length, x and y are px, r is degrees, o is opacity x20. */
export type Key = Required<Pose> & { u: number };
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

function keyframes(pose: Material['parts'][number]['pose'], durationMs: number, [tx, ty]: [number, number], push: number): Key[] {
  const steps = Math.max(60, Math.ceil(durationMs / 2));
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const p = { x: 0, y: 0, r: 0, o: 1, ...pose((i / steps) * durationMs, durationMs, push) };
    return { u: i / steps, x: p.x * tx * push, y: -p.y * ty * push, r: p.r * push, o: p.o * 20 }; // opacity x20 so eps treats a fade like a few px
  });
  return simplify(points, 0.35);
}

export function transform(k: Key): string {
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

/** Shortest, usual and longest length in ms. A quarter of the drop takes half the time, and a motion that settles sooner is shorter still. */
export function lengths(m: Material, push: number): { min: number; ms: number; max: number } {
  const share = (m.falls ? Math.sqrt(push) : 1) * (m.keeps?.(push) ?? 1);
  const [min, ms, max] = [m.min, m.ms, m.max].map((v) => Math.round((v * share) / 10) * 10);
  return { min, ms, max };
}

export const pushOf = (m: Material, strength: Strength): number => (m.fixed ? 1 : PUSH[strength]);

export interface Tracks {
  /** Length of one part's motion, and how much later the last of a group starts. */
  each: number;
  lag: number;
  parts: { selector: string; frames: Key[] }[];
}
/** The keyframes of every moving part. The website plays these, so it shows exactly what it exports. */
export function tracks(m: Material, kind: ComponentKind, durationMs: number, push: number): Tracks {
  const { selector, travel } = COMPONENTS[kind];
  const stagger = m.stagger ?? 0;
  const each = durationMs * (1 - stagger);
  return { each, lag: durationMs * stagger, parts: m.parts.map((p) => ({ selector: p.selector ?? selector, frames: keyframes(p.pose, each, travel, push) })) };
}
export const fades = (frames: Key[]): boolean => frames.some((k) => k.o < 20);

function resolve(material: string | Material, options: MaterialOptions) {
  const m = typeof material === 'string' ? getMaterial(material) : material;
  const kind = (options.component ?? m.fits[0]) as ComponentKind;
  if (!m.fits.includes(kind)) throw new Error(`${m.name} does not suit "${kind}". Use one of: ${m.fits.join(', ')}.`);
  const strength = (options.strength ?? 'subtle') as Strength;
  if (!STRENGTHS.includes(strength)) throw new Error(`No strength called "${strength}". Use one of: ${STRENGTHS.join(', ')}.`);
  const push = pushOf(m, strength);
  const { min, ms, max } = lengths(m, push);
  const durationMs = options.durationMs ?? ms;
  if (!(durationMs >= min && durationMs <= max)) throw new Error(`${m.name}${m.fixed ? '' : `, ${strength},`} needs a length from ${min} to ${max} ms.`);
  return { m, kind, component: COMPONENTS[kind], durationMs, push, strength };
}

/** The motion as one easing curve, for a transition. It works for any distance, but can only carry one moving value. */
function linearCss(m: Material, component: (typeof COMPONENTS)[ComponentKind], durationMs: number, push: number): string {
  const frames = keyframes(m.parts[0].pose, durationMs, component.travel, push);
  const moving = (['x', 'y', 'r'] as const).filter((q) => frames.some((k) => k[q]));
  const [q] = moving;
  const from = frames[0][q];
  if (m.parts.length > 1 || m.stagger || m.loop || moving.length !== 1 || !from) throw new Error(`${m.name} moves in more than one way, so it only comes as keyframes.`);
  const stops = frames.map((k) => `${+(1 - k[q] / from).toFixed(3)} ${n1(k.u * 100)}%`).join(', ');
  const property = q === 'r' ? 'rotate' : 'translate';
  const start = q === 'r' ? `${n1(from)}deg` : q === 'x' ? `${n1(from)}px 0` : `0 ${n1(from)}px`;
  const arrived = frames.find((k) => k.o >= 20)!.u;
  const fading = frames[0].o < 20;
  return `:root {
  --${m.id}: linear(${stops});
}
${component.selector} {
  transition: ${property} ${durationMs}ms var(--${m.id})${fading ? `, opacity ${Math.round(arrived * durationMs)}ms linear` : ''};${m.hangs ? '\n  transform-origin: 50% -18px;' : ''}
}
/* where it comes from: any distance works */
@starting-style {
  ${component.selector} { ${property}: ${start};${fading ? ' opacity: 0;' : ''} }
}
@media (prefers-reduced-motion: reduce) {
  ${component.selector} { transition: none; }
}`;
}

/** CSS keyframes for a material on a component. Timing is linear because the curve is already in the numbers. */
export function materialCss(material: string | Material, options: MaterialOptions = {}): string {
  const { m, kind, component, durationMs, push } = resolve(material, options);
  const format = options.format ?? 'keyframes';
  if (!(FORMATS as readonly string[]).includes(format)) throw new Error(`No format called "${format}". Use one of: ${FORMATS.join(', ')}.`);
  if (format === 'linear') return linearCss(m, component, durationMs, push);
  const { each, lag, parts } = tracks(m, kind, durationMs, push);
  const rules = parts.map(({ selector, frames }, i) => {
    const name = m.id + (i ? '-base' : '');
    const fading = fades(frames);
    const lines = frames.map((k) => `  ${n1(k.u * 100)}% { transform: ${transform(k)};${fading ? ` opacity: ${n1(k.o / 20)};` : ''} }`);
    const body = [`  animation: ${name} ${Math.round(each)}ms linear ${m.loop ? 'infinite' : 'both'};`];
    if (m.hangs) body.push('  transform-origin: 50% -18px;');
    if (lag)
      body.push(
        '  /* set --i to 0, 1, 2... and --count on each item */',
        `  animation-delay: calc(var(--i) / (var(--count) - 1) * ${Math.round(lag)}ms);`
      );
    return `@keyframes ${name} {\n${lines.join('\n')}\n}\n${selector} {\n${body.join('\n')}\n}\n`;
  });
  return `${rules.join('')}@media (prefers-reduced-motion: reduce) {\n  ${parts.map((p) => p.selector).join(', ')} { animation: none; }\n}`;
}

/** The same motion as a prompt to paste into a coding agent. */
export function materialPrompt(material: string | Material, options: MaterialOptions = {}): string {
  const { m, component, durationMs, strength } = resolve(material, options);
  const like = m.called ?? `${/^[aeiou]/i.test(m.name) ? 'an' : 'a'} ${m.name.toLowerCase()}`;
  return `Make my ${component.name} move like ${like}.

${m.line}
${m.doubt ? 'The reading may be wrong, so treat the numbers as rough. ' : ''}Measured: ${m.facts.map(([label, value]) => `${label.toLowerCase()} ${value}`).join('; ')}.
${m.fixed ? '' : `Strength: ${strength}.\n`}Length: ${durationMs} ms${m.loop ? ', looping' : ''}.

Use ${options.format === 'linear' ? 'this curve as it is' : 'these keyframes as they are, with linear timing between them (the curve is already in the numbers)'}. Only animate transform and opacity. Turn it off for people who ask for reduced motion.

${materialCss(material, options)}`;
}
