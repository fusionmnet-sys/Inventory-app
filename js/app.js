// Start-up, tabs and moving between screens.
import { shoppingList } from './cost.js';
import { store, storageWorks, nav, go, fill, h, okToLeave, dismissAsk } from './ui-core.js';
import { stockScreen, ingredientForm } from './ui-stock.js';
import { countScreen } from './ui-count.js';
import { shopScreen, tidyTicks } from './ui-shop.js';
import { recipesScreen, recipeForm } from './ui-recipes.js';
import { moreScreen } from './ui-more.js';

const main = document.getElementById('main');
const lists = { stock: stockScreen, count: countScreen, shop: shopScreen, recipes: recipesScreen, more: moreScreen };
const forms = { stock: ingredientForm, recipes: recipeForm };
const names = { stock: 'Stock', count: 'Count', shop: 'Shop', recipes: 'Recipes', more: 'More' };
const scrolls = {};
let current = null; // the hash now on screen

// #stock, #stock/new, #stock/edit/<id>
function readHash() {
  const [tab, action, ...rest] = location.hash.slice(1).split('/');
  if (!lists[tab]) return { tab: 'stock', hash: '#stock' };
  let id = rest.join('/');
  try { id = decodeURIComponent(id); } catch { /* use as typed */ }
  if (forms[tab] && action === 'new') return { tab, form: true, id: null, hash: location.hash };
  if (forms[tab] && action === 'edit' && id) return { tab, form: true, id, hash: location.hash };
  return { tab, hash: '#' + tab };
}

function draw(route, { keepPlace = false } = {}) {
  nav.form = null;
  let screen = route.form ? forms[route.tab](route.id) : lists[route.tab]();
  if (!screen) { // that item is gone
    history.replaceState(null, '', '#' + route.tab);
    route = { tab: route.tab, hash: '#' + route.tab };
    screen = lists[route.tab]();
  }
  const y = window.scrollY;
  current = route.hash;
  fill(main, screen);
  document.title = names[route.tab] + ' · Kitchen Stock';
  for (const a of document.querySelectorAll('[data-tab]')) {
    if (a.dataset.tab === route.tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (keepPlace) window.scrollTo(0, y);
  else {
    main.querySelector('h1')?.focus({ preventScroll: true });
    window.scrollTo(0, scrolls[current] || 0);
  }
}

nav.show = () => draw(readHash());
nav.redraw = () => draw(readHash(), { keepPlace: true });

let restoring = false;
window.addEventListener('hashchange', async () => {
  dismissAsk();
  const route = readHash();
  if (route.hash === current) return;
  if (nav.form?.dirty()) {
    // Back button with unsaved edits: put the form's address back, then ask.
    if (restoring) { history.pushState(null, '', current); return; } // Back again while asking: stay on the form
    restoring = true;
    history.pushState(null, '', current);
    const leave = await okToLeave();
    restoring = false;
    if (leave) { nav.form = null; history.back(); }
    return;
  }
  if (!route.form) nav.openedInApp = false;
  draw(route);
});

document.querySelector('.tabs').addEventListener('click', async (e) => {
  const link = e.target.closest('a');
  if (!link) return;
  e.preventDefault();
  if (link.hash === current) { window.scrollTo(0, 0); return; }
  if (!(await okToLeave())) return;
  go(link.hash);
});

window.addEventListener('scroll', () => { if (!current?.includes('/')) scrolls[current] = window.scrollY; }, { passive: true });
window.addEventListener('beforeunload', (e) => { if (nav.form?.dirty()) { e.preventDefault(); e.returnValue = ''; } });

function badge() {
  const list = shoppingList(store.getState().ingredients);
  tidyTicks(list);
  const el = document.getElementById('shop-badge');
  el.textContent = list.length > 99 ? '99+' : String(list.length);
  el.hidden = list.length === 0;
  el.setAttribute('aria-label', list.length + ' low');
}

function showBanner(...kids) {
  const el = document.getElementById('banner');
  fill(el, kids);
  el.hidden = false;
}

history.scrollRestoration = 'manual'; // draw() puts the page where it belongs
const loaded = store.load();
if (!storageWorks) {
  showBanner(h('p', null, 'This browser will not let the app save. Turn off private mode, or use a normal tab.'));
} else if (!loaded.ok) {
  showBanner(
    h('p', null, loaded.error),
    h('button', { type: 'button', class: 'btn', onclick: () => go('#more') }, 'Go to Backup'),
  );
}

store.subscribe(() => {
  if (storageWorks) document.getElementById('banner').hidden = true; // saving works again
  badge();
  // Changes can come from another tab. Never redraw over someone's typing.
  const typing = main.contains(document.activeElement) && document.activeElement.matches('input, select');
  if (!nav.form && !typing && !nav.quiet) draw(readHash(), { keepPlace: true });
});

if (readHash().hash !== location.hash) history.replaceState(null, '', readHash().hash);
draw(readHash());
badge();

if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').then((reg) => {
    // A new version is ready from last time. Switch to it now, while the app is only just opening.
    if (!reg.waiting || nav.form) return;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!nav.form) location.reload(); }, { once: true });
    reg.waiting.postMessage('switch');
  }).catch(() => { /* the app still works online */ });
}
// Coming back to a page the phone had frozen: read the newest saved data.
window.addEventListener('pageshow', (e) => { if (e.persisted && !nav.form) location.reload(); });
// Ask the phone not to clear the data when it runs low on space.
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
