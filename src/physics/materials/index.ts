import type { Material } from '../types.js';
import { ball } from './ball.js';
import { balloon } from './balloon.js';
import { book } from './book.js';
import { jelly } from './jelly.js';
import { metronome } from './metronome.js';
import { spring } from './spring.js';
import { stack } from './stack.js';

/** Every measured material. Add yours here. */
export const MATERIALS: Material[] = [ball, jelly, stack, balloon, book, metronome, spring];
