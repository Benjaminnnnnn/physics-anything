import type { Material, Pose } from './types.js';

export interface SavedMotion {
  id: string;
  name: string;
  line: string;
  axis: 'x' | 'y';
  /** 1 is furthest from home, 0 is home. */
  curve: number[];
  ms: number;
  min: number;
  max: number;
  facts: [string, string][];
  how?: string;
  /** Why the reading may be wrong. Only present when it was saved with `force`. */
  doubt?: string;
  /** What was read, so it can be done again. */
  read: { clip: string; start: number; frame: number; at: [number, number]; follow: string };
}

/** A saved motion as a material, so everything that takes a material takes it too. */
export function toMaterial(m: SavedMotion): Material {
  if (!/^[a-z][a-z0-9-]*$/.test(m?.id) || !Array.isArray(m.curve) || m.curve.length < 2 || !m.curve.every(Number.isFinite) || !['x', 'y'].includes(m.axis))
    throw new Error('This is not a motion saved by "physics-anything film".');
  const last = m.curve.length - 1;
  const pose = (t: number, durationMs: number): Pose => {
    const u = Math.min(1, Math.max(0, t / durationMs));
    const i = Math.floor(u * last);
    const v = m.curve[i] + ((m.curve[i + 1] ?? m.curve[i]) - m.curve[i]) * (u * last - i);
    return { [m.axis]: v * (u > 0.8 ? 1 - ((u - 0.8) / 0.2) ** 2 : 1) }; // always ends at home
  };
  return {
    id: m.id, name: m.name, line: m.line, job: 'Filmed for this project.', fits: ['card', 'row', 'button'],
    ms: m.ms, min: m.min, max: m.max, falls: true, facts: m.facts,
    how: [m.doubt && `The reading may be wrong: ${m.doubt}`, m.how].filter(Boolean).join(' '), doubt: m.doubt,
    source: { url: m.read.clip, by: 'this project', license: 'check the clip' },
    parts: [{ pose }],
  };
}
