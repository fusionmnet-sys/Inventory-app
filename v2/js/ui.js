// Shared screen helpers. All text goes in as text, never as HTML.
import { createStore } from './store.js';
import { getUnit } from './units.js';
import { money as cash, parseNum } from './cost.js';
import { dayOf, daysBetween, toDate } from './plan.js';

export let storageWorks = true;
export const storage = (() => {
  try { window.localStorage.getItem('x'); return window.localStorage; } catch {
    storageWorks = false; const m = new Map();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
  }
})();
export const store = createStore(storage);
export const now = () => new Date();
export const getExtra = (k, d) => { try { return JSON.parse(storage.getItem('kitchen2-' + k)) ?? d; } catch { return d; } };
export const setExtra = (k, v) => { try { if (v == null) storage.removeItem('kitchen2-' + k); else storage.setItem('kitchen2-' + k, JSON.stringify(v)); return true; } catch { return false; } };

/* ---------- building ---------- */
const add = (el, kids) => { for (const k of kids.flat(Infinity)) if (k != null && k !== false && k !== '') el.append(k instanceof Node ? k : String(k)); return el; };
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v; else if (k === 'testid') el.dataset.testid = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v; else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  return add(el, kids);
}
export const fill = (el, ...kids) => { el.replaceChildren(); return add(el, kids); };
const PATHS = {
  line: 'M3 9h18l-2 6H5zM7 15v5M17 15v5M8 9V5M16 9V5',
  today: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', stock: 'M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9', orders: 'M2 6h12v11H2zM14 10h4l4 4v3h-8zM6.500 19.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17.500 19.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  menu: 'M6 3v7a3 3 0 0 0 6 0V3M9 3v18M18 3c-2 1-3 4-3 7s1 4 3 4v7', more: 'M4 7h16M4 12h16M4 17h16', count: 'M9 4H5v17h14V4h-4M9 2.500h6V6H9zM8.500 13.500l2.500 2.500 4.500-5',
  waste: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5', sales: 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6', alert: 'M12 3l10 18H2zM12 10v5M12 17.500v.5', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  up: 'M4 17l6-6 4 4 6-8M15 7h5v5', leaf: 'M5 19C4 9 10 4 20 4c0 10-5 16-15 15zM5 19c3-5 6-8 10-10', phone: 'M6 3h4l2 5-3 2c1 3 3 5 5 6l2-3 5 2v4c0 1-1 2-2 2C10 20 3 13 4 5c0-1 1-2 2-2z', pin: 'M12 21s7-6 7-12a7 7 0 1 0-14 0c0 6 7 12 7 12zM12 11.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z', check: 'M5 12.500l5 5L19 7', next: 'M9 5l7 7-7 7', store: 'M4 10v10h16V10M3 10l2-6h14l2 6zM10 20v-6h4v6', close: 'M6 6l12 12M18 6L6 18', plus: 'M12 5v14M5 12h14',
};
export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'ic');
  const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', PATHS[name]); s.append(p); return s;
}
export const btn = (label, onclick, cls = '', testid, ic) => h('button', { type: 'button', class: 'btn ' + cls, onclick, testid }, ic && icon(ic), label);
export const top = (title, side, sub) => h('header', { class: 'top' }, h('div', null, h('h1', { tabindex: '-1' }, title), sub && h('p', { class: 'sub' }, sub)), side);
export const section = (title, side, ...kids) => h('section', { class: 'block' }, h('div', { class: 'block-top' }, h('h2', null, title), side), kids);
export const empty = (title, text, ...b) => h('div', { class: 'card empty' }, h('h2', null, title), h('p', null, text), h('div', { class: 'btns' }, b));
export const chip = (text, cls) => h('span', { class: 'chip ' + cls }, text);
export function row({ title, sub, right, note, chipEl, onclick, testid, meter }) {
  return h('li', null, h(onclick ? 'button' : 'div', { class: 'row', type: onclick && 'button', onclick, testid },
    h('span', { class: 'row-main' }, h('strong', null, title), sub && h('span', { class: 'sub' }, sub), meter), h('span', { class: 'row-side' }, right && h('b', null, right), note && h('span', { class: 'sub' }, note), chipEl)));
}

/* ---------- words and numbers ---------- */
export const cur = () => store.getState().settings.currency;
export const money = (n) => cash(n, cur());
export const unitLabel = (id) => getUnit(id)?.label ?? id;
export const num = (n) => (Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: n && Math.abs(n) < 0.1 ? 4 : n >= 100 ? 0 : 2 }) : '–');
const MANY = { case: 'cases', bag: 'bags', box: 'boxes', can: 'cans', bottle: 'bottles', bunch: 'bunches' };
export const amount = (n, u) => `${num(n)} ${(n > 1 && MANY[u]) || (u === 'each' ? '' : unitLabel(u))}`.trim();
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const packText = (packs, l) => (l.packQty === 1 || !(l.packQty > 0) ? amount(packs, l.unit) : `${num(packs)} × ${amount(l.packQty, l.unit)}`);
export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const time = (d) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
/** today, tomorrow, Friday, or Jan 5 */
export function dayWord(day) {
  const n = daysBetween(dayOf(now()), day);
  if (n === 0) return 'today'; if (n === 1) return 'tomorrow'; if (n === -1) return 'yesterday';
  return toDate(day).toLocaleDateString('en-US', n > 1 && n < 7 ? { weekday: 'long' } : { month: 'short', day: 'numeric' });
}
export const cap = (s) => s[0].toUpperCase() + s.slice(1);
export const deadline = (d) => `${dayWord(dayOf(d))}${d.getHours() === 23 && d.getMinutes() === 59 ? '' : ' by ' + time(d)}`;

/* ---------- inputs ---------- */
let no = 0;
export function field(label, input, hint) {
  input.id ||= 'f' + (++no);
  return h('div', { class: 'field' }, h('label', { for: input.id }, label), input, hint && h('p', { class: 'hint' }, hint));
}
export const textIn = (testid, value, more) => h('input', { type: 'text', autocomplete: 'off', testid, value: value ?? '', ...more });
export const numIn = (testid, value, more) => textIn(testid, value === 0 || value == null ? '' : String(value), { inputmode: 'decimal', ...more });
export function pick(testid, options, value, more) { const s = h('select', { testid, ...more }, options.map(([v, l]) => h('option', { value: v }, l))); s.value = value ?? ''; if (s.selectedIndex < 0) s.selectedIndex = 0; return s; }
/** Reads a number box. Shows a plain error instead of guessing. */
export function read(input, what, { blank = null, min = 0 } = {}) {
  if (!input.value.trim()) return blank;
  const n = parseNum(input.value); if (n === null || n < min) { const e = new Error(`${what}: type a number, like 2.5.`); e.input = input; throw e; }
  return n;
}
export const stop = (text, input) => { const e = new Error(text); e.input = input; throw e; };
export function stepper(value, onchange, label, testid) {
  const input = h('input', { type: 'text', inputmode: 'decimal', value: String(value), 'aria-label': label, testid, oninput: () => onchange(parseNum(input.value)) });
  const go = (d) => { input.value = String(Math.max(0, Math.round(((parseNum(input.value) ?? 0) + d) * 100) / 100)); onchange(parseNum(input.value)); };
  return h('span', { class: 'stepper' }, h('button', { type: 'button', 'aria-label': `${label}, one less`, onclick: () => go(-1) }, '−'), input, h('button', { type: 'button', 'aria-label': `${label}, one more`, onclick: () => go(1) }, '+'));
}

/* ---------- toast with Undo ---------- */
let timer;
export function toast(text, undo) {
  const el = document.getElementById('toast');
  fill(el, h('span', null, text), undo && store.canUndo() && h('button', { type: 'button', testid: 'undo', onclick: () => { const r = store.undo(); toast(r.ok ? 'Undone' : r.error); } }, 'Undo'));
  el.classList.add('show'); clearTimeout(timer); timer = setTimeout(() => el.classList.remove('show'), undo ? 7000 : 3500);
}
/** Runs a change and tells the person how it went. */
export function did(result, text, undo) { toast(result.ok ? text : result.error, result.ok && undo); return result.ok; }

/* ---------- yes / no ---------- */
let answer = null;
export function ask(title, text, yes = 'Yes', danger = true) {
  answer?.(false); const box = document.getElementById('ask');
  return new Promise((resolve) => {
    answer = (v) => { answer = null; box.close(); resolve(v); };
    fill(box, h('h2', null, title), h('p', null, text), h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn', testid: 'confirm-no', onclick: () => answer?.(false) }, 'Cancel'), h('button', { type: 'button', class: 'btn ' + (danger ? 'danger' : 'primary'), testid: 'confirm-yes', onclick: () => answer?.(true) }, yes)));
    box.oncancel = (e) => { e.preventDefault(); answer?.(false); }; box.showModal();
  });
}

/* ---------- sheets: forms that slide up. The phone Back button closes them. ---------- */
let open = null;
export const sheetOpen = () => open !== null;
const snap = (el) => JSON.stringify([...el.querySelectorAll('input:not([type=file]):not([data-free]),select,textarea')].map((i) => (i.type === 'checkbox' ? i.checked : i.value)));
/** save() may throw stop('message', input). Return false to stay open. */
export function sheet({ title, body, save, saveText = 'Save', extra }) {
  const el = document.getElementById('sheet'); const error = h('p', { class: 'error', role: 'alert', testid: 'form-error', hidden: true });
  const form = h('form', { novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); error.hidden = true; form.querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid'));
    try { if ((await save()) !== false) await closeSheet(); } catch (x) { error.textContent = x.message; error.hidden = false; if (x.input) { const d = x.input.closest('details'); if (d) d.open = true; x.input.setAttribute('aria-invalid', 'true'); x.input.focus(); } else error.scrollIntoView({ block: 'nearest' }); }
  } }, h('div', { class: 'sheet-top' }, h('h2', { tabindex: '-1' }, title), h('button', { type: 'button', class: 'round', 'aria-label': 'Close', testid: 'sheet-close', onclick: () => tryClose() }, icon('close'))),
  h('div', { class: 'sheet-body' }, body, error, extra), save && h('div', { class: 'sheet-foot' }, h('button', { type: 'submit', class: 'btn primary wide', testid: 'sheet-save' }, saveText)));
  fill(el, form);
  const swap = open !== null; open = { start: snap(form), form, done: null };
  if (!swap) { history.pushState({ sheet: true }, ''); el.showModal(); }
  el.scrollTop = 0; form.querySelector('h2').focus({ preventScroll: true });
  el.oncancel = (e) => { e.preventDefault(); tryClose(); };
  return form;
}
async function tryClose() { if (!open) return; if (snap(open.form) !== open.start && !(await ask('Leave without saving?', 'Your changes here will be lost.', 'Leave'))) return; closeSheet(); }
/** Takes the sheet off, then waits for the address to settle. */
export function closeSheet() {
  if (!open) return Promise.resolve();
  const wait = new Promise((r) => { open.done = r; setTimeout(r, 400); }); open.ok = true; history.back(); return wait;
}
export function whenBack() { // called on popstate. true = a sheet used it up
  if (!open) return false;
  if (!open.ok && snap(open.form) !== open.start) { history.pushState({ sheet: true }, ''); tryClose(); return true; }
  const d = open.done; open = null; answer?.(false); const el = document.getElementById('sheet'); el.close(); el.replaceChildren(); d?.(); nav.draw(true); return true;
}
export const nav = { draw() {}, go() {} };

/* ---------- sending ---------- */
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* old way */ }
  const a = h('textarea', { class: 'off', value: text }); (document.querySelector('dialog[open]') ?? document.body).append(a); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { /* no */ } a.remove(); return ok;
}
export async function share(title, text) {
  if (navigator.share) { try { await navigator.share({ title, text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  toast((await copy(text)) ? 'Copied. Paste it in a message.' : 'Could not share on this phone.');
}
export function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' })); const a = h('a', { href: url, download: name, class: 'off' });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export const telLink = (phone) => 'tel:' + phone.replace(/[^\d+]/g, '');
export const mapLink = (q) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
export const linkBtn = (label, href, ic, cls = '') => h('a', { class: 'btn ' + cls, href, target: href.startsWith('http') ? '_blank' : null, rel: 'noopener' }, icon(ic), label);
