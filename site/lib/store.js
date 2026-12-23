/** What this browser remembers: filmed motions and quiz answers. Private windows may refuse, so every call can fail. */
import { MATERIALS } from '../../src/physics/index.ts';
import { toMaterial } from '../../src/physics/saved.ts';

export function load(key) {
  try {
    return JSON.parse(localStorage.getItem(`motionlab-${key}`));
  } catch {
    return null;
  }
}
export function save(key, value) {
  try {
    localStorage.setItem(`motionlab-${key}`, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** A motion read from a clip, as a material the page can show. `filmed` keeps the numbers it was made from. */
export const fromFilm = (filmed) => ({
  ...toMaterial({ ...filmed, read: { clip: '' } }),
  job: '',
  how: filmed.how ?? 'Measured from your own video, in this browser.',
  filmed,
});

/** Motions filmed in this browser. */
export const shelf = () =>
  (load('shelf') ?? []).flatMap((filmed) => {
    try {
      return [fromFilm(filmed)];
    } catch {
      return []; // saved by an older page, or damaged
    }
  });
export const keep = (filmed) => save('shelf', [...(load('shelf') ?? []), filmed]);
export const forget = (id) =>
  save(
    'shelf',
    (load('shelf') ?? []).filter((q) => q.id !== id),
  );

export const find = (id) => MATERIALS.find((m) => m.id === id) ?? shelf().find((m) => m.id === id);
