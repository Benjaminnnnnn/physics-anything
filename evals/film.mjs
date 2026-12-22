// Uses `film` the way an agent would: look at the sheet, point at the ball, reuse the motion. Run: node evals/film.mjs (needs Chromium, or Google Chrome)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { filmMotion, findMaterial, materialCss } from '../dist/index.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'film-test-'));
const clip = path.join(dir, 'clip.mp4'), motions = path.join(dir, 'motions');
// The sample clip the website carries. It is rendered, so the answer is known: 64%, then 73%.
fs.writeFileSync(clip, Buffer.from(fs.readFileSync(new URL('../materials.html', import.meta.url), 'utf8').match(/const SAMPLE='([^']+)'/)[1], 'base64'));
try {
  const [first, ball, doubtful] = await Promise.all([
    filmMotion(clip, { dir: motions }),
    filmMotion(clip, { dir: motions, at: [151, 35], name: 'My Ball!' }),
    filmMotion(clip, { dir: motions, at: [20, 60], follow: 'edge', name: 'wall' }),
  ]);
  assert.equal(first.status, 'choose');
  assert.equal(first.sheet.subarray(0, 2).toString('hex'), 'ffd8', 'the sheet is a JPEG');

  assert.equal(ball.status, 'saved', ball.message);
  const kept = ball.motion.facts.filter(([k]) => /bounce/i.test(k)).slice(-2).map(([, v]) => parseFloat(v));
  assert.ok(Math.abs(kept[0] - 64) <= 3 && Math.abs(kept[1] - 73) <= 3, `read ${kept.join('% and ')}%, expected 64% and 73%`);
  // At 30 frames a second the clip never shows the moment of contact, but the motion must have it.
  const { curve } = ball.motion, up = curve.findIndex((v, i) => i && v > curve[i - 1]);
  assert.deepEqual([curve[0], curve[up - 1], curve.at(-1)], [1, 0, 0], 'starts at the top, touches the floor on the first hit, ends at rest');
  const css = materialCss(findMaterial('my-ball', motions), { component: 'button', durationMs: 700 });
  assert.match(css, /@keyframes my-ball[\s\S]*100% \{ transform: translate\(0px, 0px\)[\s\S]*prefers-reduced-motion/);

  // A blank wall: some systems read a doubtful wobble in it, others nothing at all.
  assert.ok(['unsure', 'nothing'].includes(doubtful.status), `a doubtful reading was ${doubtful.status}`);
  assert.deepEqual(fs.readdirSync(motions), ['my-ball.json']);
  await assert.rejects(filmMotion(path.join(dir, 'none.mp4')), /no file/);
  await assert.rejects(filmMotion(clip, { name: 'ball' }), /built-in/);
  await assert.rejects(filmMotion(clip, { start: 60 }), /half a second/);
  console.log('pass  a clip becomes a motion you can use again, and a doubtful reading is not saved');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
