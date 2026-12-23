import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { toMaterial } from '../dist/film.js';
import { MATERIALS, getMaterial, materialCss, materialPrompt } from '../dist/physics/index.js';

test('every material produces valid, bounded CSS on every component it fits', () => {
  for (const m of MATERIALS) {
    assert.ok(m.source.url.startsWith('https://'), `${m.id} needs a source clip`);
    for (const component of m.fits) {
      const css = materialCss(m.id, { component });
      assert.match(css, /@keyframes/);
      assert.match(css, /prefers-reduced-motion: reduce/);
      assert.doesNotMatch(css, /NaN|undefined|Infinity/);
      assert.ok(css.length < 6000, `${m.id}/${component} is ${css.length} characters`);
      assert.ok(materialPrompt(m.id, { component }).includes(css));
    }
  }
});

test('bad input is refused with a message that says what is allowed', () => {
  assert.throws(() => getMaterial('lava'), /rubber|ball/i);
  assert.throws(() => materialCss('ball', { component: 'tag' }), /card, row, button/);
  assert.throws(() => materialCss('ball', { strength: 'full', durationMs: 20 }), /450.*1600/);
  assert.throws(() => materialCss('ball', { strength: 'full', durationMs: Number.NaN }), /450.*1600/);
  assert.throws(() => materialCss('ball', { strength: 'huge' }), /subtle, clear, full/);
  assert.throws(() => materialCss('book', { format: 'linear' }), /keyframes/);
});

// Strength is how far it falls, not a fudge: a lower drop is shorter and has fewer visible bounces, but each one keeps the measured share.
test('a lower drop keeps the measured bounce', () => {
  const read = (strength) => {
    const css = materialCss('ball', { strength });
    const y = [...css.matchAll(/translate\(0px, (-?[\d.]+)px\)/g)].map((m) => -m[1]);
    const peaks = y.filter((v, i) => i && i < y.length - 1 && v > y[i - 1] && v >= y[i + 1]);
    return { drop: y[0], peaks, ms: +css.match(/animation: ball (\d+)ms/)[1] };
  };
  const [subtle, clear, full] = ['subtle', 'clear', 'full'].map(read);
  assert.deepEqual([subtle, clear, full].map((q) => q.peaks.length), [3, 4, 6]);
  assert.ok(subtle.ms < clear.ms && clear.ms < full.ms && full.ms === 900);
  for (const q of [subtle, clear, full]) assert.ok(Math.abs(Math.sqrt(q.peaks[0] / q.drop) - 0.64) < 0.02, `keeps ${Math.sqrt(q.peaks[0] / q.drop)}`);
  assert.equal(materialCss('ball'), materialCss('ball', { strength: 'subtle' }), 'subtle is the default');
});

test('a simple motion also comes as one linear() curve, from start to home', () => {
  const css = materialCss('ball', { format: 'linear' });
  const stops = css.match(/linear\(([^)]+)\)/)[1].split(', ').map((q) => q.split(' ').map(parseFloat));
  assert.deepEqual([stops[0], stops.at(-1)], [[0, 0], [1, 100]]);
  assert.ok(stops.every((q, i) => !i || q[1] >= stops[i - 1][1]), 'stops are in order');
  assert.match(css, /@starting-style/);
  assert.match(css, /prefers-reduced-motion: reduce/);
});

// materials.html must stay a single file that opens without a build, so it has its own copy of the maths.
// This runs the page's copy and fails if the two ever give different CSS.
test('the package and materials.html give the same CSS', () => {
  const html = fs.readFileSync(new URL('../materials.html', import.meta.url), 'utf8');
  const cut = (a, b) => {
    const i = html.indexOf(a), j = html.indexOf(b, i);
    assert.ok(i >= 0 && j > i, `materials.html changed: cannot find "${a}" ... "${b}"`);
    return html.slice(i, j);
  };
  const page = vm.runInNewContext(
    cut('function simplify', '\n') +
      cut('const TAU=', '/* ---------- page') +
      'const n1=v=>+v.toFixed(1);' +
      cut('const COMP=', 'const tf=') +
      cut('const tf=', 'function mount') +
      cut('function cssFor', 'const promptFor') +
      ';({MATS,fits,cssFor,linearFor,lengths})'
  );
  assert.deepEqual([...page.MATS.map((m) => m.id)].sort(), MATERIALS.map((m) => m.id).sort());
  for (const m of page.MATS)
    for (const component of page.fits(m))
      for (const strength of ['subtle', 'clear', 'full']) {
        const [min, ms, max] = page.lengths(m, strength);
        for (const durationMs of [min, ms, max])
          assert.equal(materialCss(m.id, { component, durationMs, strength }), page.cssFor(m, component, durationMs, strength), `${m.id} on ${component}, ${strength}, ${durationMs} ms`);
        assert.equal(materialCss(m.id, { component, strength }), page.cssFor(m, component, ms, strength), `${m.id}: the usual ${strength} length differs`);
        const linear = (f) => { try { return f(); } catch { return null; } };
        assert.equal(linear(() => materialCss(m.id, { component, strength, format: 'linear' })), page.linearFor(m, component, ms, strength), `${m.id}: linear() differs`);
      }
});

test('a saved motion works like a material, and bad files are refused', () => {
  const saved = { id: 'my-door', name: 'Door', line: 'Closes.', axis: 'x', curve: [1, 0.6, 0.2, 0.05, 0], ms: 500, min: 250, max: 2400, facts: [['Length', '1 s']], read: { clip: 'door.mov' } };
  const css = materialCss(toMaterial(saved), { component: 'card', strength: 'full' });
  assert.match(css, /0% \{ transform: translate\(60px, 0px\)/);
  assert.match(css, /100% \{ transform: translate\(0px, 0px\)/);
  assert.throws(() => toMaterial({ ...saved, id: 'x{}body' }), /not a motion/);
  assert.throws(() => toMaterial({ ...saved, curve: [1, null] }), /not a motion/);
});
