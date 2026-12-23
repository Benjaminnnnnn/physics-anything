/** A filmed motion as numbers in a link. No sentences travel in it: whoever opens it may paste the prompt into an agent, so a link must not be able to write there. */
import { fromFilm } from '../lib/store.js';
import { boxAround } from '../../src/reader/motion.ts';

const VERSION = 1;
/** Every fact the reader can state, and its unit. A link holds the place in this list, so only add at the end. */
const FACTS = [
  ['Bounces seen', ''],
  ['Speed kept, first bounce', '%'],
  ['Second bounce', '%'],
  ['Swings per second', ''],
  ['Swing kept each time', '%'],
  ['Match to a pure swing', '%'],
  ['Length in the clip', ' s'],
  ['Frames read', '%'],
  ['Floor hits timed', ''],
  ['Speed kept, bounce by bounce', '%'],
];
const pairs = (flat, k) => flat.flatMap((v, i) => (i % 2 ? [] : [[v / k, flat[i + 1] / k]]));

function pack({ axis, ms, fps, doubt, curve, trace, dots, facts }) {
  const whole = (list, k) => list.flat().map((v) => Math.round(v * k));
  const said = facts.flatMap(([label, value]) => {
    const i = FACTS.findIndex(([known]) => known === label);
    return i < 0 ? [] : (String(value).match(/[\d.]+/g) ?? []).flatMap((q) => [i, Math.round(q * 10)]);
  });
  const lists = [whole(curve, 1000), whole(trace, 10), whole(dots, 1000), said];
  const numbers = Int16Array.from([VERSION, axis === 'x' ? 1 : 0, ms, Math.round(fps * 10), doubt ? 1 : 0, ...lists.map((l) => l.length), ...lists.flat()]);
  return btoa(String.fromCharCode(...new Uint8Array(numbers.buffer)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** The material in a link, or null when the link is damaged. Everything in it came from a stranger. */
export function unpack(query) {
  try {
    const bytes = Uint8Array.from(atob((query.get('m') ?? '').replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const [version, sideways, ms, fps, doubt, ...rest] = new Int16Array(bytes.buffer);
    const sizes = rest.splice(0, 4);
    const [curveSize, traceSize] = sizes;
    if (version !== VERSION || sizes.some((n) => !(n >= 0 && n <= 1200)) || curveSize < 2 || traceSize < 2 || sizes.slice(1).some((n) => n % 2)) return null;
    if (sizes.reduce((a, c) => a + c) !== rest.length || !(fps >= 10) || !(ms >= 250 && ms <= 2400)) return null;
    const [curve, path, dots, said] = sizes.map((n) => rest.splice(0, n));
    const trace = pairs(path, 10);
    const facts = new Map();
    for (const [i, n] of pairs(said, 1)) if (FACTS[i]) facts.set(FACTS[i][0], [...(facts.get(FACTS[i][0]) ?? []), n / 10 + FACTS[i][1]]);
    return {
      ...fromFilm({
        id: 'shared',
        name:
          (query.get('name') ?? '')
            .replace(/[^\p{L}\p{N} '-]/gu, '')
            .trim()
            .slice(0, 40) || 'Shared motion',
        line: 'Someone filmed this and sent you the motion.',
        how: 'These are the numbers in the link. We have not seen the video.',
        doubt: doubt ? 'The person who filmed it was told this reading may be wrong.' : undefined,
        axis: sideways ? 'x' : 'y',
        ms,
        min: 250,
        max: 2400,
        fps: fps / 10,
        curve: curve.map((v) => v / 1000),
        trace,
        box: boxAround(trace),
        dots: pairs(dots, 1000),
        facts: [...facts].map(([label, values]) => [label, values.join(', ')]),
      }),
      shared: true,
      called: 'something real that was filmed', // never the name in the link
    };
  } catch {
    return null;
  }
}

export function linkTo(m, kind, durationMs, strength) {
  const query = new URLSearchParams({ on: kind, how: strength, ms: durationMs });
  if (m.filmed) {
    query.set('name', m.name);
    query.set('m', pack(m.filmed));
  }
  return `${location.href.split('#')[0]}#${m.filmed ? 'shared' : m.id}&${query}`;
}
