/** Small helpers. Markup lives in <template> elements; code clones them and fills in text, so nothing from a link or a file is ever read as HTML. */
export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const n1 = (v) => +v.toFixed(1);

/** A copy of <template id>, with the text of every data-text="name" element set from `text`. */
export function clone(id, text = {}) {
  const copy = document.getElementById(id).content.cloneNode(true);
  for (const [name, value] of Object.entries(text)) for (const el of $$(`[data-text="${name}"]`, copy)) el.textContent = value;
  return copy;
}

/** Shows a view, and moves focus to its heading when it replaces another, so a screen reader starts there. */
export function show(id, text) {
  const view = $('#view');
  const moved = view.hasChildNodes();
  view.replaceChildren(clone(id, text));
  const title = $('h1', view);
  title.tabIndex = -1;
  if (moved) title.focus({ preventScroll: true });
  return view;
}

export function svg(name, attributes) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
  return el;
}
/** An SVG path through points. */
export const line = (points) => `M${points.map(([x, y]) => `${n1(x)} ${n1(y)}`).join('L')}`;
/** An SVG path that is only dots. Needs a round line cap. */
export const dots = (points) => points.map(([x, y]) => `M${n1(x)} ${n1(y)}h.01`).join('');

/** Changes a button's words for a moment. */
export function say(button, text) {
  button.dataset.usual ??= button.textContent;
  button.textContent = text;
  setTimeout(() => (button.textContent = button.dataset.usual), 1600);
}
/** Copies text and says so on the button. `refused` is for browsers that block it. */
export async function copy(button, text, refused = () => 'Copying is blocked here') {
  try {
    await navigator.clipboard.writeText(text);
    say(button, 'Copied');
  } catch {
    say(button, refused());
  }
}
export const select = (el) => getSelection().selectAllChildren(el);
/** Marks one button of a group as the chosen one. */
export const press = (buttons, name, value) => buttons.forEach((b) => b.setAttribute('aria-pressed', b.dataset[name] === value));
