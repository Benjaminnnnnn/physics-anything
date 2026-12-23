import { $, $$, copy, select, show } from '../lib/dom.js';

export function use() {
  for (const box of $$('.code', show('view-use'))) {
    const code = $('code', box);
    $('button', box).addEventListener('click', (e) =>
      copy(e.currentTarget, code.textContent, () => {
        select(code);
        return 'Selected';
      }),
    );
  }
}
