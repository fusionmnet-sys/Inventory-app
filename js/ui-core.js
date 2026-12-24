// Shared screen helpers. All text goes in as text nodes, never as HTML.
import { createStore } from './store.js';
import { getUnit } from './units.js';
import { money } from './cost.js';

/* ---------- saved data ---------- */
export let storageWorks = true;
function pickStorage() {
  try {
    const s = window.localStorage;
    s.setItem('kitchen-stock-test', '1');
    s.removeItem('kitchen-stock-test');
    return s;
  } catch {
    // A full phone can still be read, so only give up if reading fails too.
    try { window.localStorage.getItem('x'); return window.localStorage; } catch { /* blocked */ }
    storageWorks = false;
    const m = new Map();
    return {
      getItem: (k) => (m.has(k) ? m.get(k) : null),
      setItem: (k, v) => { m.set(k, String(v)); },
      removeItem: (k) => { m.delete(k); },
    };
  }
}
export const storage = pickStorage();
export const store = createStore(storage);

// Small extras kept next to the main data (count in progress, ticks, last backup date).
export function getExtra(name, fallback) {
  try {
    const v = JSON.parse(storage.getItem('kitchen-stock-' + name));
    return v ?? fallback;
  } catch { return fallback; }
}
export function setExtra(name, value) {
  try {
    if (value == null) storage.removeItem('kitchen-stock-' + name);
    else storage.setItem('kitchen-stock-' + name, JSON.stringify(value));
    return true;
  } catch { return false; }
}

/* ---------- building the page ---------- */
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'testid') el.dataset.testid = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  add(el, kids);
  return el;
}
function add(el, kids) {
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
}
export function fill(el, ...kids) {
  el.replaceChildren();
  add(el, kids);
  return el;
}

let fieldNo = 0;
export function field(label, input, hint) {
  const id = 'f' + (++fieldNo);
  input.id = id;
  const hintEl = hint ? h('p', { class: 'hint', id: id + 'h' }, hint) : null;
  if (hintEl) input.setAttribute('aria-describedby', id + 'h');
  return h('div', { class: 'field' }, h('label', { for: id }, label), input, hintEl);
}
export function numberInput(testid, value, more) {
  return h('input', {
    type: 'text', inputmode: 'decimal', autocomplete: 'off', enterkeyhint: 'next', testid, value: value ?? '', ...more,
  });
}
export function title(text, side) {
  return h('header', { class: 'top' }, h('h1', { tabindex: '-1' }, text), side);
}

/* ---------- words and numbers ---------- */
export const cur = () => store.getState().settings.currency;
export const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
export const unitLabel = (id) => getUnit(id)?.label ?? String(id ?? '');
export function num(n) {
  if (n == null || !Number.isFinite(n)) return '–';
  const digits = n !== 0 && Math.abs(n) < 0.1 ? 4 : 2;
  return n.toLocaleString('en-US', { maximumFractionDigits: digits });
}
// "9 cans", but "9 lb"
const MANY = { case: 'cases', bag: 'bags', box: 'boxes', can: 'cans', bottle: 'bottles', bunch: 'bunches' };
export const amount = (n, unit) => `${num(n)} ${(n > 1 && MANY[unit]) || unitLabel(unit)}`;
export const perUnit = (unit) => (unit === 'each' ? 'each' : 'per ' + unitLabel(unit));
// Cost of one gram or one teaspoon can be less than a cent. Do not show that as $0.00.
export function smallMoney(n, currency) {
  if (n > 0 && n < 0.0001) return 'under ' + currency + '0.0001';
  if (n > 0 && n < 0.1) {
    let t = n.toFixed(4).replace(/0+$/, '');
    while (t.split('.')[1].length < 2) t += '0';
    return currency + t;
  }
  return money(n, currency);
}
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export function dateWords(iso) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
export function today() {
  const d = new Date();
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/* ---------- messages ---------- */
let toastTimer;
export function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
}

let closeAsk = null;
export function dismissAsk() { closeAsk?.(false); }
export function ask({ title: head, text, yes = 'Yes', no = 'Cancel', danger = false }) {
  dismissAsk();
  const box = document.getElementById('ask');
  const yesBtn = document.getElementById('ask-yes');
  const noBtn = document.getElementById('ask-no');
  document.getElementById('ask-title').textContent = head;
  document.getElementById('ask-text').textContent = text || '';
  yesBtn.textContent = yes;
  noBtn.textContent = no;
  yesBtn.classList.toggle('danger', danger);
  return new Promise((resolve) => {
    const done = (answer) => {
      closeAsk = null;
      yesBtn.onclick = noBtn.onclick = box.oncancel = null;
      if (box.open) box.close();
      resolve(answer);
    };
    closeAsk = done;
    yesBtn.onclick = () => done(true);
    noBtn.onclick = () => done(false);
    box.oncancel = (e) => { e.preventDefault(); done(false); };
    box.showModal();
    noBtn.focus();
  });
}

/* ---------- files ---------- */
export function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = h('a', { href: url, download: name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/* ---------- moving around ---------- */
// A form sets this so the app can warn before edits are lost: { dirty(): boolean }
// app.js fills in redraw and show.
export const nav = { form: null, openedInApp: false, quiet: false, leaving: null, redraw() {}, show() {} };
export async function go(hash) {
  await nav.leaving; // a form that is still closing must finish first
  nav.openedInApp = hash.includes('/');
  history.pushState(null, '', hash);
  nav.show();
}
export function leaveForm(listHash) {
  nav.form = null;
  if (nav.openedInApp) {
    nav.leaving = new Promise((done) => {
      window.addEventListener('hashchange', done, { once: true });
      setTimeout(done, 500);
    });
    history.back();
  } else location.replace(listHash);
}
export async function okToLeave() {
  if (!nav.form?.dirty()) return true;
  return ask({
    title: 'Leave without saving?', text: 'Your changes here will be lost.',
    yes: 'Leave', no: 'Keep editing', danger: true,
  });
}

/* ---------- form errors ---------- */
export function showError(errorEl, text, input) {
  errorEl.textContent = text;
  errorEl.hidden = !text;
  errorEl.closest('form')?.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  if (input) {
    const hiddenIn = input.closest('details');
    if (hiddenIn) hiddenIn.open = true;
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  }
}

export function emptyNote(head, text, ...buttons) {
  return h('section', { class: 'empty' }, h('h2', null, head), h('p', null, text), buttons);
}
