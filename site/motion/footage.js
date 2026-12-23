/** The real frames of every material, and where the thing was in each. Read from src/physics/materials, so a new material needs nothing here. */
const measured = import.meta.glob('../../src/physics/materials/*/measured.json', { eager: true, import: 'default' });
const strips = import.meta.glob('../../src/physics/materials/*/footage.avif', { eager: true, import: 'default' });
const byFolder = (files) => Object.fromEntries(Object.entries(files).map(([file, value]) => [file.split('/').at(-2), value]));

/** Every measured spot in a frame as [x, y] pairs. An edge was read along one line, so its other number is where that line is. */
function spots({ read: { follow } }, p) {
  if (!p) return null;
  if (p.length === 5) return p; // the rim of the coin: middle, turn and size
  const flat = follow?.some((f) => f.how === 'edge') ? p.flatMap((v, i) => (follow[i].axis === 'x' ? [v, follow[i].at[1]] : [follow[i].at[0], v])) : p;
  return flat.flatMap((v, i) => (i % 2 ? [] : [[v, flat[i + 1]]]));
}

const src = byFolder(strips);
export const FOOTAGE = Object.fromEntries(
  Object.entries(byFolder(measured)).map(([id, m]) => {
    const { box, size, cols, count, from, every } = m.footage;
    return [
      id,
      {
        measured: m,
        src: src[id],
        box,
        size,
        cols,
        count,
        fps: m.read.fps / every,
        trace: Array.from({ length: count }, (_, i) => spots(m, m.points[from + i * every])),
      },
    ];
  }),
);
export const isReal = (m) => m.id in FOOTAGE;
export const credit = (m) => `${m.source.by}, ${m.source.license}, cropped and color corrected`;
