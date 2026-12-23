/** Shows the view the address asks for: #all, #ball (any material), #shared&m=..., #guess, #film, #use. */
import { $, $$, show } from './lib/dom.js';
import { find } from './lib/store.js';
import { unpack } from './share/link.js';
import { detail, prefer } from './views/detail.js';
import { film } from './views/film.js';
import { guess } from './views/guess.js';
import { home } from './views/home.js';
import { use } from './views/use.js';

const PAGES = {
  all: { title: 'Materials', open: home },
  guess: { title: 'Guess the material', open: guess },
  film: { title: 'Film your own', open: film },
  use: { title: 'Use it', open: use },
  shared: { title: 'Materials', open: () => void show('view-lost') }, // only when the link cannot be read
};

/** Every view gives back what stops it. */
let stop;
function route() {
  stop?.();
  const [name = 'all', ...rest] = (location.hash.slice(1) || 'all').split('&');
  const query = new URLSearchParams(rest.join('&'));
  const material = name === 'shared' ? unpack(query) : find(name);
  const page = Object.hasOwn(PAGES, name) ? PAGES[name] : PAGES.all;

  for (const a of $$('.nav a')) {
    const here = a.hash.slice(1);
    if (here === name || (here === 'all' && material)) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  $('#app').classList.toggle('wide', !material);
  document.title = `${material?.name ?? page.title} - physics-anything`;
  if (material) {
    prefer(material, query);
    stop = detail(material);
  } else {
    stop = page.open();
    scrollTo(0, 0);
  }
}
addEventListener('hashchange', route);
route();
