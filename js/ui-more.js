// Backup, settings and clean-up.
import { validateState, emptyState, KEY } from './store.js';
import { parseNum } from './cost.js';
import { sampleButton } from './ui-stock.js';
import { clearDraft } from './ui-count.js';
import {
  store, storage, nav, h, fill, field, numberInput, title, ask, toast, showError, download, getExtra, setExtra, plural, dateWords, today,
} from './ui-core.js';

const UNDO_KEY = KEY + '-before-import';
const CORRUPT_KEY = KEY + '-corrupt';
const peek = (key) => { try { return storage.getItem(key); } catch { return null; } };
const canUndo = () => peek(UNDO_KEY) != null;
const counts = (s) => `${plural(s.ingredients.length, 'item')} and ${plural(s.recipes.length, 'recipe')}`;
const isEmpty = (s) => !s.ingredients.length && !s.recipes.length;

export function moreScreen() {
  const state = store.getState();

  /* ----- backup ----- */
  const last = getExtra('last-backup', null);
  const lastEl = h('p', { class: 'sub' });
  function showLast(iso) {
    const days = iso ? (Date.now() - Date.parse(iso)) / 864e5 : Infinity;
    lastEl.textContent = iso ? `Last backup: ${dateWords(iso)}` : 'No backup yet.';
    lastEl.classList.toggle('bad', !isEmpty(state) && days > 7);
  }
  showLast(last);

  async function backup() {
    if (isEmpty(store.getState())) return toast('There is nothing to back up yet.');
    const text = store.exportJSON();
    const name = `kitchen-backup-${today()}.json`;
    const done = (say) => {
      const now = new Date().toISOString();
      setExtra('last-backup', now);
      showLast(now);
      toast(say);
    };
    if (window.matchMedia('(pointer: coarse)').matches && navigator.canShare) {
      const file = new File([text], name, { type: 'application/json' });
      if (navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file] }); return done('Backup sent.'); }
        catch (err) { if (err.name === 'AbortError') return; } // closed the share sheet. Other errors: download it.
      }
    }
    download(name, text);
    done('Backup made. Look in your downloads.');
  }

  /* ----- bring back ----- */
  const error = h('p', { class: 'error', role: 'alert', testid: 'form-error', hidden: true });
  const confirmBox = h('div', { class: 'confirm', hidden: true });
  const file = h('input', { type: 'file', class: 'offscreen', testid: 'import-file', accept: '.json,application/json,text/plain', onchange: picked });

  async function picked() {
    const chosen = file.files[0];
    if (!chosen) return;
    showError(error, '');
    confirmBox.hidden = true;
    let text;
    try { text = await chosen.text(); } catch { return showError(error, 'Could not open that file.'); }
    file.value = ''; // so the same file can be picked again
    let parsed;
    try { parsed = validateState(JSON.parse(text.replace(/^\uFEFF/, ''))); }
    catch { parsed = { ok: false, error: 'This is not a backup file.' }; }
    if (!parsed.ok) return showError(error, parsed.error);
    const now = store.getState();
    fill(confirmBox,
      h('p', null, h('strong', null, 'In the file: '), counts(parsed.state), parsed.state.savedAt && `, saved ${dateWords(parsed.state.savedAt)}`),
      h('p', null, h('strong', null, 'On this phone now: '), counts(now)),
      h('p', null, 'The file will replace what is on this phone. You can undo it.'),
      getExtra('count-draft', null) && h('p', null, 'You have a count that is not saved. It will be put aside. Undo brings it back.'),
      h('div', { class: 'bar-buttons' },
        h('button', { type: 'button', class: 'btn', onclick: () => { confirmBox.hidden = true; } }, 'Cancel'),
        h('button', { type: 'button', class: 'btn primary', testid: 'import-confirm', onclick: () => bring(text) }, 'Replace')));
    confirmBox.hidden = false;
    confirmBox.scrollIntoView({ block: 'nearest' });
  }

  function bring(text) {
    const changed = getExtra('import-mark', null) !== store.getState().savedAt;
    const res = store.importJSON(text);
    if (!res.ok) return showError(error, res.error);
    // Keep an unsaved count so Undo can bring it back too.
    const draft = getExtra('count-draft', null);
    if (draft || changed) setExtra('import-draft', draft);
    clearDraft();
    setExtra('import-mark', store.getState().savedAt);
    toast('Backup is back on this phone.');
    nav.redraw();
  }

  async function undo() {
    const changed = getExtra('import-mark', null) !== store.getState().savedAt;
    if (changed && !(await ask({ title: 'Undo the import?', text: 'You made changes after it. Those changes will be lost.', yes: 'Undo it', danger: true }))) return;
    const res = store.undoImport();
    if (!res.ok) return showError(error, res.error);
    clearDraft();
    if (canUndo()) setExtra('import-mark', store.getState().savedAt); // one more step back is possible
    else {
      setExtra('count-draft', getExtra('import-draft', null));
      setExtra('import-draft', null);
    }
    toast('Your old data is back.');
    nav.redraw();
  }

  /* ----- settings ----- */
  const setError = h('p', { class: 'error', role: 'alert', hidden: true });
  const target = numberInput('set-target', state.settings.targetPct, { onchange: () => {
    const n = parseNum(target.value);
    if (!(n > 0 && n <= 100)) return bad('Type a number from 1 to 100.', target);
    set({ targetPct: n }, target);
  } });
  const currency = h('input', { type: 'text', testid: 'set-currency', maxlength: '5', autocomplete: 'off', value: state.settings.currency,
    onchange: () => {
      if (!currency.value.trim()) return bad('Type a money sign, like $.', currency);
      set({ currency: currency.value.trim() }, currency);
    } });
  function bad(text, input) {
    setError.textContent = text;
    setError.hidden = false;
    input.setAttribute('aria-invalid', 'true');
  }
  function set(patch, input) {
    nav.quiet = true; // a redraw here would swallow the tap that came next
    const res = store.updateSettings(patch);
    nav.quiet = false;
    if (!res.ok) return bad(res.error, input);
    setError.hidden = true;
    input.removeAttribute('aria-invalid');
    toast('Saved');
  }

  /* ----- clear ----- */
  async function clearAll() {
    if (!(await ask({
      title: 'Erase everything?', text: `This removes ${counts(store.getState())} from this phone. It can’t be undone. Make a backup first.`,
      yes: 'Erase it all', no: 'Keep my data', danger: true,
    }))) return;
    const res = store.replaceAll(emptyState());
    if (!res.ok) return toast(res.error);
    clearDraft();
    for (const key of [UNDO_KEY, UNDO_KEY + '-2', CORRUPT_KEY]) { try { storage.removeItem(key); } catch { /* already gone */ } }
    for (const extra of ['import-mark', 'import-draft', 'last-backup', 'shop-ticks']) setExtra(extra, null);
    toast('Everything is erased.');
    nav.redraw();
  }

  const step = (...kids) => h('li', null, kids);
  return [title('More'),
    h('section', { class: 'card' }, h('h2', null, 'Backup'),
      h('p', null, 'Your data lives only on this phone. If the phone is lost, so is your data. Make a backup once a week and keep it somewhere else, like your email.'),
      lastEl,
      h('button', { type: 'button', class: 'btn primary wide', testid: 'export-backup', onclick: backup }, 'Make a backup'),
      h('label', { class: 'btn wide file' }, file, 'Bring back a backup'),
      error, confirmBox,
      canUndo() && h('button', { type: 'button', class: 'btn wide', testid: 'import-undo', onclick: undo }, 'Undo last import'),
      peek(CORRUPT_KEY) != null && h('button', {
        type: 'button', class: 'btn wide', onclick: () => download(`kitchen-damaged-${today()}.json`, peek(CORRUPT_KEY)),
      }, 'Save the damaged copy')),
    h('section', { class: 'card' }, h('h2', null, 'Settings'),
      h('div', { class: 'pair end' }, field('Target food cost (%)', target), field('Money sign', currency)), setError,
      h('p', { class: 'hint' }, 'Dishes over the target show as High. Many kitchens aim for about 30.')),
    h('section', { class: 'card' }, h('h2', null, 'Put it on your Home Screen'),
      h('ul', { class: 'steps' },
        step(h('strong', null, 'iPhone: '), 'tap Share, then “Add to Home Screen”.'),
        step(h('strong', null, 'Android: '), 'tap the ⋮ menu, then “Add to Home screen” or “Install”.')),
      h('p', { class: 'hint' }, 'It then opens like an app and works with no signal. On iPhone, the Home Screen app keeps its own data. If you already typed stock in Safari, make a backup there and bring it back here.')),
    h('section', { class: 'card' }, h('h2', null, 'Version 2'), h('p', null, 'Truck days, run-out dates, orders and backup stores. It can copy your stock over. This version stays as it is.'),
      h('a', { class: 'btn wide', href: 'v2/' }, 'Open version 2')),
    isEmpty(state)
      ? h('section', { class: 'card' }, h('h2', null, 'Look around'), h('p', null, 'Fill the app with a made-up kitchen to see how it works.'), sampleButton())
      : h('section', { class: 'card' }, h('h2', null, 'Start fresh'),
        h('button', { type: 'button', class: 'btn danger quiet wide', testid: 'clear-all', onclick: clearAll }, 'Erase everything'))];
}
