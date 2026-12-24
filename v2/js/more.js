// Backup, settings, history and clean-up.
import { parseState, emptyState, KEY } from './store.js';
import { dayOf } from './plan.js';
import { store, storage, h, top, section, btn, now, money, amount, plural, dayWord, cap, field, textIn, numIn, read, ask, did, toast, nav, row, download, getExtra, setExtra } from './ui.js';
import { starters } from './today.js';

const counts = (s) => `${plural(s.ingredients.length, 'item')}, ${plural(s.recipes.length, 'dish', 'dishes')} and ${plural(s.suppliers.length, 'supplier')}`;
export function moreScreen() {
  const s = store.getState(); const none = !s.ingredients.length && !s.recipes.length && !s.suppliers.length; const last = getExtra('last-backup', null); const damaged = (() => { try { return storage.getItem(KEY + '-damaged'); } catch { return null; } })();
  async function backup() {
    if (none) return toast('There is nothing to back up yet.'); const text = store.exportJSON(); const name = `kitchen2-backup-${dayOf(now())}.json`; const done = (t) => { setExtra('last-backup', now().toISOString()); toast(t); nav.draw(true); };
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare) { const f = new File([text], name, { type: 'application/json' }); if (navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return done('Backup sent.'); } catch (e) { if (e.name === 'AbortError') return; } } }
    download(name, text); done('Backup made. Look in your downloads.');
  }
  const error = h('p', { class: 'error', role: 'alert', testid: 'form-error', hidden: true });
  const file = h('input', { type: 'file', class: 'off', testid: 'import-file', accept: '.json,application/json,text/plain', onchange: async () => {
    const f = file.files[0]; if (!f) return; error.hidden = true; let raw; try { raw = await f.text(); } catch { raw = ''; } file.value = ''; const p = parseState(raw); if (!p.ok) { error.textContent = p.error; error.hidden = false; return; }
    if (await ask('Replace what’s on this phone?', `The file has ${counts(p.state)}${p.v1 ? ' (from version 1)' : ''}. This phone has ${counts(store.getState())}. You can undo it.`, 'Replace')) { did(store.importJSON(raw), 'Your backup is here.'); nav.draw(); }
  } });
  const place = textIn('set-place', s.settings.place, { maxlength: 80 }); const cur = textIn('set-currency', s.settings.currency, { maxlength: 5 }); const target = numIn('set-target', s.settings.targetPct); const serr = h('p', { class: 'error', role: 'alert', hidden: true });
  const save = () => { serr.hidden = true; try { const r = store.updateSettings({ place: place.value, currency: cur.value, targetPct: read(target, 'Target', { blank: 30 }) }); if (!r.ok) throw new Error(r.error); toast('Saved'); } catch (e) { serr.textContent = e.message; serr.hidden = false; } };
  const hist = s.log.filter((e) => e.type === 'waste' || e.type === 'sale' || e.type === 'receive').slice(-15).reverse();
  const li = (a, b) => h('li', null, h('strong', null, a), b);
  return [top('More'),
    section('Backup', null, h('div', { class: 'card' }, h('p', null, 'Your data lives only on this phone. Make a backup once a week and keep it somewhere else, like your email.'), h('p', { class: 'sub' }, last ? `Last backup: ${dayWord(dayOf(last))}` : 'No backup yet.'), btn('Make a backup', backup, 'primary wide', 'export-backup'), h('label', { class: 'btn wide file' }, file, 'Bring back a backup'), error,
      store.canUndoImport() && btn('Undo last import', async () => { if (await ask('Undo the import?', 'Anything you changed after it will be lost.', 'Undo it')) { did(store.undoImport(), 'Your old data is back.'); nav.draw(); } }, 'wide', 'import-undo'), damaged && btn('Save the damaged copy', () => download('kitchen2-damaged.json', damaged), 'wide'))),
    none && section('Start', null, h('div', { class: 'card btns' }, starters())),
    section('Settings', null, h('div', { class: 'card' }, field('Restaurant name', place, 'Goes on your orders'), h('div', { class: 'pair' }, field('Target food cost (%)', target), field('Money sign', cur)), serr, btn('Save settings', save, 'wide', 'save-settings'))),
    hist.length > 0 && section('What happened lately', null, h('ul', { class: 'list' }, hist.map((e) => { const n = s.ingredients.find((i) => i.id === e.ingredientId)?.name ?? e.name ?? 'Deleted item'; const d = cap(dayWord(dayOf(e.at)));
      return e.type === 'sale' ? row({ title: `Sold ${plural(e.dishes.reduce((a, x) => a + x.qty, 0), 'plate')}`, sub: d, right: money(e.revenue) }) : e.type === 'waste' ? row({ title: `Threw out ${n}`, sub: `${amount(e.qty, e.unit)} · ${e.reason} · ${d}`, right: money(e.cost) }) : row({ title: `Got ${n}`, sub: `${amount(e.qty, e.unit)}${e.from ? ` · ${e.from}` : ''} · ${d}`, right: money(e.cost) }); }))),
    section('Put it on your Home Screen', null, h('div', { class: 'card' }, h('ul', { class: 'steps' }, li('iPhone: ', 'tap Share, then “Add to Home Screen”.'), li('Android: ', 'tap the ⋮ menu, then “Add to Home screen” or “Install”.')), h('p', { class: 'hint' }, 'It works with no signal. On iPhone, the Home Screen app keeps its own data. Add it first, then type your stock in there, or move it over with a backup.'), h('a', { class: 'btn wide', href: '../' }, 'Open version 1'))),
    !none && btn('Erase everything', async () => { if (!(await ask('Erase everything?', `This removes ${counts(s)} from this phone. It can’t be undone. Version 1 is not touched.`, 'Erase it all'))) return; const r = store.replaceAll(emptyState()); if (r.ok) { for (const k of ['-before-import', '-damaged']) { try { storage.removeItem(KEY + k); } catch { /* gone */ } } for (const k of ['count', 'last-backup']) setExtra(k, null); } did(r, 'Everything is erased.'); nav.draw(); }, 'danger quiet wide', 'clear-all')];
}
