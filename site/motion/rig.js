/** Puts a piece of interface in a box and gives it a motion. It plays the same keyframes the page exports. */
import { $$, clone } from '../lib/dom.js';
import { fades, lengths, pushOf, tracks, transform } from '../../src/physics/css.ts';

/** The gallery plays this strength: easy to see, not a circus. */
export const SHOWN = 'clear';
export const lengthsOf = (m, strength) => lengths(m, pushOf(m, strength));

export function pieceOf(m, kind) {
  const own = `piece-${kind}-${m.id}`;
  return clone(document.getElementById(own) ? own : `piece-${kind}`);
}

/** Paused animations, one for each moving part. Set `currentTime`, or play them. */
export function rig(box, m, kind, durationMs, strength = 'full', { fade = true, piece = pieceOf(m, kind) } = {}) {
  const hold = document.createElement('div');
  hold.className = 'hold';
  hold.append(piece);
  box.replaceChildren(hold);
  const { each, lag, parts } = tracks(m, kind, durationMs, pushOf(m, strength));
  return parts.flatMap(({ selector, frames }) => {
    const moving = $$(selector, hold);
    const fading = fade && fades(frames);
    const keys = frames.map((k) => ({ offset: k.u, transform: transform(k), ...(fading && { opacity: k.o / 20 }) }));
    return moving.map((el, i) => {
      if (m.hangs) el.style.transformOrigin = '50% -18px';
      const a = el.animate(keys, { duration: each, delay: lag ? (lag * i) / (moving.length - 1) : 0, fill: 'both', iterations: m.loop ? Infinity : 1 });
      a.pause();
      a.currentTime = 0;
      return a;
    });
  });
}
/** Moves every part to time t. A loop goes round, anything else waits at its end. */
export const seek = (animations, t) => animations.forEach((a) => (a.currentTime = t));
