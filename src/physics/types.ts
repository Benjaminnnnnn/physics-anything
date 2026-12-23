/** Where the thing is at one moment. x and y are shares of its travel (y: 1 = start, 0 = home), r is degrees, o is opacity. */
export interface Pose {
  x?: number;
  y?: number;
  r?: number;
  o?: number;
}

export type ComponentKind = 'card' | 'button' | 'row' | 'list' | 'tag' | 'wait' | 'like' | 'badge' | 'panel';

/** How hard it is dropped, pushed or hit. Never changes what was measured. */
export type Strength = 'subtle' | 'clear' | 'full';

export interface Material {
  id: string;
  name: string;
  /** What a prompt calls it, when the name came from a stranger. Default: "a" and the name. */
  called?: string;
  /** Why the reading may be wrong. */
  doubt?: string;
  /** What makes it feel like itself, in one sentence. */
  line: string;
  /** When to reach for it. */
  job: string;
  /** Components it suits. The first is the default. */
  fits: ComponentKind[];
  /** Default, shortest and longest length in ms, at full strength. */
  ms: number;
  min: number;
  max: number;
  loop?: boolean;
  /** Turns about a point above it, not about its middle. */
  hangs?: boolean;
  /** A lower drop takes less time. A gentler push does not: a swing keeps its rhythm. */
  falls?: boolean;
  /** Share of the motion still worth showing when it starts at `push` (0 to 1) of full strength. The rest is too small to see. */
  keeps?: (push: number) => number;
  /** Only makes sense at full strength. */
  fixed?: boolean;
  /** Share of the length spent passing the motion from the first item to the last. */
  stagger?: number;
  /** The clip the numbers were measured from. */
  source: { title?: string; url: string; by: string; license: string };
  /** What was measured, as [label, value]. */
  facts: [string, string][];
  /** How it was measured, and what we left out. */
  how: string;
  /** Moving parts. Leave out `selector` to use the component's own. */
  parts: { selector?: string; pose: (t: number, durationMs: number, push: number) => Pose }[];
}
