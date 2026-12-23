/** The daily game. It is also the test of whether people can tell materials apart. */
import { $, $$, clone, copy, show } from '../lib/dom.js';
import { find, load, save } from '../lib/store.js';
import { clamp } from '../../src/physics/motion.ts';
import { rig } from '../motion/rig.js';

const EASE = { id: 'plain', parts: [{ pose: (t, ms) => ({ y: (1 - clamp(t / ms)) ** 3 }) }] };
const NAMES = { ball: 'Rubber ball', book: 'Dropped book', jelly: 'Jelly', balloon: 'Balloon', spring: 'Steel spring', plain: 'Ordinary easing' };
const IDS = Object.keys(NAMES);
const LENGTH = 700; // the same for every move, so length gives nothing away

const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function yesterday() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return day(d);
}

/** Five materials, none more than twice. The same seed gives everyone the same five. */
function deal(seed) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const random = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
  const five = [];
  while (five.length < 5) {
    const id = IDS[(random() * IDS.length) | 0];
    if (five.filter((q) => q === id).length < 2) five.push(id);
  }
  return five;
}

const isRight = ([id, said]) => id === said;
/** Today's answers, with every answer ever given in `all`. */
export function today() {
  const s = load('guess') ?? { all: {}, streak: 0 };
  if (s.day !== day()) Object.assign(s, { day: day(), got: [] });
  return { ...s, right: s.got.filter(isRight).length, done: s.got.length >= 5 };
}

export function guess() {
  const s = today();
  let practice = false,
    got = s.got,
    five = deal(s.day),
    first;

  function answer(id, said) {
    got.push([id, said]);
    const seen = (s.all[id] ??= {});
    seen[said] = (seen[said] ?? 0) + 1;
    if (!practice && got.length === 5) {
      s.streak = s.last === yesterday() ? (s.streak ?? 0) + 1 : 1;
      s.last = s.day;
    }
    save('guess', { day: s.day, got: s.got, all: s.all, streak: s.streak, last: s.last });
  }

  function progress(root) {
    $('.bar5', root).replaceChildren(
      ...five.map((_, i) => {
        const li = document.createElement('li');
        if (got[i]) li.className = isRight(got[i]) ? 'y' : 'n';
        else if (i === got.length) li.className = 'c';
        return li;
      }),
    );
  }

  function ask() {
    clearTimeout(first);
    const k = got.length;
    if (k >= 5) return over();
    const id = five[k];
    const view = show('view-guess');
    progress(view);
    $('.bar5', view).setAttribute('aria-label', `Move ${k + 1} of 5`);
    const play = () => rig($('#ui'), id === 'plain' ? EASE : find(id), 'row', LENGTH, 'full', { fade: false, piece: clone('piece-tools') }).forEach((a) => a.play());
    $('#again').addEventListener('click', play);
    first = setTimeout(play, 350);
    if (!practice || k > 0) $('#again').focus({ preventScroll: true });

    const buttons = IDS.map((option) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: NAMES[option] });
      b.addEventListener('click', () => {
        answer(id, option);
        buttons.forEach((q, i) => {
          q.disabled = true;
          if (IDS[i] === id) q.classList.add('yes');
          else if (q === b) q.classList.add('no');
        });
        const name = NAMES[id].toLowerCase();
        $('#fb').replaceChildren(
          clone('answer', { said: option === id ? `Yes, ${name}.` : `That was ${name}.`, next: got.length < 5 ? 'Next' : 'See your score' }),
        );
        $('#next').addEventListener('click', ask);
        $('#next').focus();
      });
      return b;
    });
    $('.picks', view).append(...buttons);
  }

  function over() {
    const right = got.filter(isRight).length;
    const streak = s.streak > 1 ? `${s.streak} days in a row. ` : '';
    const view = show('view-score', {
      score: `${right} of 5`,
      note: `${practice ? 'Practice set.' : `Today's set. ${streak}A new one comes tomorrow.`} Guessing blind gets about 1.`,
    });
    progress(view);
    const known = IDS.flatMap((id) => {
      const seen = Object.entries(s.all[id] ?? {});
      const n = seen.reduce((a, [, count]) => a + count, 0);
      const [mixed] = seen.filter(([said]) => said !== id).sort((a, b) => b[1] - a[1])[0] ?? [];
      return n ? [clone('known-row', { name: NAMES[id], right: `${s.all[id][id] ?? 0} of ${n}`, mixed: NAMES[mixed] ?? '-' })] : [];
    });
    $('#known').append(...known);
    const score = `physics-anything, guess the material: ${right} of 5 ${practice ? '(practice)' : s.day}\nhttps://benjaminnnnnn.github.io/physics-anything/#guess`;
    $('#more').addEventListener('click', () => {
      [practice, got, five] = [true, [], deal(String(Math.random()))];
      ask();
    });
    $('#share').addEventListener('click', (e) => copy(e.currentTarget, score));
    $('#raw').addEventListener('click', (e) => copy(e.currentTarget, JSON.stringify(s.all)));
  }
  ask();
  return () => clearTimeout(first);
}
