import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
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
  assert.throws(() => materialCss('ball', { durationMs: 20 }), /450.*1600/);
  assert.throws(() => materialCss('ball', { durationMs: Number.NaN }), /450.*1600/);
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
      ';({MATS,fits,cssFor})'
  );
  assert.deepEqual([...page.MATS.map((m) => m.id)].sort(), MATERIALS.map((m) => m.id).sort());
  for (const m of page.MATS)
    for (const component of page.fits(m))
      for (const durationMs of [m.min, m.ms, m.max])
        assert.equal(materialCss(m.id, { component, durationMs }), page.cssFor(m, component, durationMs), `${m.id} on ${component} at ${durationMs} ms`);
});
