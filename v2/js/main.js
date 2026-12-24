// Start-up and moving between screens.
import { store, storageWorks, nav, h, fill, icon, whenBack, sheetOpen, btn, setExtra } from './ui.js';
import { todayScreen } from './today.js';
import { stockScreen, countScreen } from './stock.js';
import { ordersScreen, backupScreen } from './orders.js';
import { menuScreen } from './menu.js';
import { moreScreen } from './more.js';
import { scanScreen } from './scan.js';
import { lineScreen } from './line.js';

const screens = { today: todayScreen, stock: stockScreen, count: countScreen, orders: ordersScreen, backup: backupScreen, menu: menuScreen, more: moreScreen, scan: scanScreen, line: lineScreen };
const tabs = [['today', 'Today'], ['stock', 'Stock'], ['line', 'Line'], ['orders', 'Orders'], ['menu', 'Menu'], ['more', 'More']]; const parent = { scan: 'stock', count: 'stock', backup: 'orders' };
const main = document.getElementById('main'); const where = () => { const k = location.hash.slice(1); return screens[k] ? k : 'today'; }; let shown = null;
fill(document.getElementById('tabs'), tabs.map(([k, l]) => h('a', { href: '#' + k, 'data-tab': k, testid: 'tab-' + k }, icon(k), h('span', null, l))));
nav.draw = (keep) => {
  if (sheetOpen()) return; const k = where(); const y = scrollY; fill(main, screens[k]()); document.title = `${(tabs.find((t) => t[0] === (parent[k] ?? k)))[1]} · Kitchen 2`;
  for (const a of document.querySelectorAll('[data-tab]')) { if (a.dataset.tab === (parent[k] ?? k)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  if (keep && shown === k) scrollTo(0, y); else { scrollTo(0, 0); if (shown) main.querySelector('h1')?.focus({ preventScroll: true }); } shown = k;
};
nav.go = (k) => { if (where() !== k) history.pushState(null, '', '#' + k); nav.draw(); };
addEventListener('popstate', () => { if (!whenBack()) nav.draw(); });
document.getElementById('tabs').addEventListener('click', (e) => { const a = e.target.closest('a'); if (a) { e.preventDefault(); nav.go(a.dataset.tab); } });
store.subscribe(() => { document.getElementById('banner').hidden = storageWorks; const f = document.activeElement; if (!(main.contains(f) && f.matches('input,select'))) nav.draw(true); });

history.scrollRestoration = 'manual'; if (history.state?.sheet) history.replaceState(null, '', location.href);
const loaded = store.load(); const banner = document.getElementById('banner');
if (!storageWorks || !loaded.ok) { fill(banner, h('p', null, storageWorks ? loaded.error : 'This browser will not let the app save. Turn off private mode, or use a normal tab.'), storageWorks && btn('Go to Backup', () => nav.go('more'))); banner.hidden = false; }
nav.draw(); setExtra('seen', 1);
// Dates move on while the app sits open: refresh when it comes back.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !main.contains(document.activeElement)) nav.draw(true); });
addEventListener('beforeunload', (e) => { if (sheetOpen() && document.querySelector('#sheet form')) e.preventDefault(); });
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').then((r) => { if (!r.waiting) return; navigator.serviceWorker.addEventListener('controllerchange', () => { if (!sheetOpen()) location.reload(); }, { once: true }); r.waiting.postMessage('switch'); }).catch(() => {});
navigator.storage?.persist?.().catch(() => {});
