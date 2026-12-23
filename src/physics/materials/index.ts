import type { Material } from '../types.js';
import { ball } from './ball/motion.js';
import { balloon } from './balloon/motion.js';
import { book } from './book/motion.js';
import { coin } from './coin/motion.js';
import { cradle } from './cradle/motion.js';
import { door } from './door/motion.js';
import { jelly } from './jelly/motion.js';
import { metronome } from './metro/motion.js';
import { spring } from './spring/motion.js';
import { stack } from './stack/motion.js';

/** Every measured material. Add yours here. */
export const MATERIALS: Material[] = [coin, balloon, cradle, metronome, spring, book, door, jelly, ball, stack];
