// The screen. Cards are made once and then updated in place, so focus and motion survive each refresh.
import { look, tasks, toUnits, UNITS, PLACES } from './model.js';
import { pickSource } from './source.js';

const $ = (id) => document.getElementById(id);
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k in el && k !== 'list') el[k] = v; else el.setAttribute(k, v); }
  el.append(...kids.filter((x) => x != null && x !== false)); return el;
}
let source; let state = null; let now = 0; let heard = 0;

/* ---------- words ---------- */
const amount = (item, qty) => {
  if (item.unit === 'each') return `${Math.round(qty)}`;
  const n = qty < 10 ? Math.round(qty * 10) / 10 : Math.round(qty); return `${n} ${item.unit}`;
};
const span = (mins) => { const m = Math.max(1, Math.round(mins)); return m < 60 ? `${m} min` : m < 600 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${Math.round(m / 60)} hr`; };
const ago = (at) => (now - at < 60_000 ? 'Just now' : now - at < 2880 * 60_000 ? `${span((now - at) / 60_000)} ago` : new Date(at).toLocaleDateString());
function word(v, front) {
  switch (v.status) {
    case 'none': return ['No scale set', '']; case 'wait': return ['Waiting for scale', '']; case 'stale': return ['No signal', 'bad']; case 'off': return ['Container is off', 'warn'];
    case 'empty': return ['Empty', 'bad'];
    case 'low': return [front && v.minsLeft != null ? `Low, about ${span(v.minsLeft)} left` : 'Low', 'warn'];
    default: return [front && v.minsLeft != null ? `About ${span(v.minsLeft)} left` : '', ''];
  }
}

/* ---------- drawing ---------- */
const cards = new Map();
function card(id) {
  const c = { name: h('h3'), pan: h('div'), fill: h('i'), qty: h('strong'), say: h('span'), bar: h('i'), store: h('strong'), storeSay: h('span') };
  c.edit = h('button', { type: 'button', onclick: () => openForm(id) }, 'Edit'); c.pan.append(c.fill); c.pan.className = 'fill';
  c.el = h('article', { className: 'item' }, h('div', { className: 'top' }, c.name, c.edit), h('div', { className: 'pan', 'aria-hidden': 'true' }, c.pan), h('div', { className: 'nums' }, c.qty, c.say),
    h('div', { className: 'store' }, h('div', { className: 'nums' }, c.store, c.storeSay), h('div', { className: 'bar', 'aria-hidden': 'true' }, c.bar)));
  return c;
}
const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };
function drawCard(item) {
  if (!cards.has(item.id)) cards.set(item.id, card(item.id));
  const c = cards.get(item.id); const f = look(state, item, 'front', now); const b = look(state, item, 'back', now);
  put(c.name, item.name); c.edit.setAttribute('aria-label', `Edit ${item.name}`); c.el.style.setProperty('--food', item.color);
  const show = (v, front, qty, say, bar) => {
    put(qty, v.qty == null ? '–' : front ? amount(item, v.qty) : `${amount(item, v.qty)} in storage`);
    if (!front && v.qty == null) put(qty, 'Storage');
    const [t, cls] = word(v, front); put(say, t); say.className = cls;
    bar.style.setProperty('--p', `${v.pct}%`); bar.classList.toggle('dim', ['stale', 'off'].includes(v.status));
  };
  show(f, true, c.qty, c.say, c.fill); show(b, false, c.store, c.storeSay, c.bar);
  return c.el;
}
/** Swap children only when they changed, so nothing loses focus for no reason. */
function sync(parent, els) { if (els.length !== parent.children.length || els.some((e, i) => parent.children[i] !== e)) parent.replaceChildren(...els); }

const rows = new Map();
function drawTasks() {
  const list = tasks(state, now); const live = new Set();
  const els = list.map((t) => {
    const key = `${t.kind} ${t.id} ${t.title}`; live.add(key); const item = state.items.find((i) => i.id === t.id);
    if (!rows.has(key)) {
      const say = h('span'); const demoFill = source.demo && t.kind === 'refill' && h('button', { type: 'button', className: 'btn small', onclick: async () => { await source.refill(t.id); await refresh(); } }, 'Refill');
      rows.set(key, { say, el: h('li', {}, h('div', {}, h('b', {}, t.title), say), demoFill) });
    }
    const r = rows.get(key); r.el.className = t.rank < 2 ? 'hot' : t.kind === 'signal' ? 'calm' : '';
    put(r.say, { refill: t.qty == null ? 'Storage amount not known' : `${amount(item, t.qty)} in storage`, gone: 'None in storage. Swap in something else.', order: t.qty > 0 && t.rank === 4 ? `${amount(item, t.qty)} left in storage` : 'None left in storage', signal: 'It stopped reporting. Check power and Wi-Fi.' }[t.kind]);
    return r.el;
  });
  for (const k of rows.keys()) if (!live.has(k)) rows.delete(k);
  sync($('tasks'), els.length ? els : [$('tasks').querySelector('.none') ?? h('li', { className: 'calm none' }, state.items.length ? 'Nothing to do. Everything is stocked.' : 'Jobs show up here once items are added.')]);
  document.title = `${list.length ? `(${list.length}) ` : ''}Line dashboard`;
}
let logKey = '';
function drawLog() {
  const recent = state.events.slice(-8).reverse(); const key = JSON.stringify([recent, recent.map((e) => ago(e.at))]); if (key === logKey) return; logKey = key;
  $('log').replaceChildren(...(recent.length ? recent.map((e) => {
    const item = state.items.find((i) => i.id === e.itemId); const much = item ? `${amount(item, toUnits(item, e.grams))} ` : '';
    const what = e.type === 'empty' ? `${e.name} ran out ${e.where === 'front' ? 'on the line' : 'in storage'}` : `${e.name}: ${much}added ${e.where === 'front' ? 'to the line' : 'to storage'}`;
    return h('li', {}, h('span', {}, what), h('time', { dateTime: new Date(e.at).toISOString() }, ago(e.at)));
  }) : [h('li', { className: 'none' }, 'Refills and items that run out will show here.')]));
}
function draw() {
  const all = state.items.flatMap((i) => PLACES.map((w) => look(state, i, w, now).status)).filter((s) => s !== 'none');
  const on = all.filter((s) => s !== 'stale' && s !== 'wait').length;
  put($('signal'), source.demo ? 'Sample data, running 20 times faster than real life' : all.length ? `${on} of ${all.length} scales reporting` : 'Connected. No scales set up yet.');
  for (const id of cards.keys()) if (!state.items.some((i) => i.id === id)) cards.delete(id);
  sync($('line'), state.items.map(drawCard)); $('blank').hidden = state.items.length > 0;
  drawTasks(); drawLog();
}
async function refresh() {
  try { ({ state, now } = await source.read()); heard = Date.now(); $('notice').hidden = true; $('add').disabled = false; }
  catch (e) {
    console.error(e); $('notice').hidden = false;
    put($('notice'), state ? `Can’t reach the hub. These numbers are from ${new Date(heard).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. Trying again…` : 'Can’t reach the hub. Check that it is running. Trying again…');
    put($('signal'), 'Not connected'); return;
  }
  draw(); if ($('sheet').open) drawScales();
}

/* ---------- the form ---------- */
let editing = null; const field = (w, k) => $(`f-${w}-${k}`);
const num = (el) => { const v = el.value.trim().replace(',', '.'); return v === '' ? NaN : Number(v); };
$('f-unit').append(...UNITS.map((u) => h('option', { value: u }, u)));
for (const w of PLACES) {
  const input = (k, label, more = {}) => h('label', {}, label, h('input', { id: `f-${w}-${k}`, inputMode: 'decimal', autocomplete: 'off', ...more }));
  $(w).append(input('sensor', 'Scale name', { inputMode: 'text', list: 'free', placeholder: w === 'front' ? 'line-1' : 'store-1', spellcheck: false, autocapitalize: 'none' }), input('tare', 'Empty container (grams)'), input('full', 'Holds when full'), input('low', 'Alert me at'),
    h('div', { className: 'scale' }, h('span', { id: `f-${w}-now` }), h('button', { id: `f-${w}-zero`, type: 'button', className: 'btn quiet small', onclick: () => zero(w) }, 'It’s empty now')));
}
const unitChanged = () => { $('each-row').hidden = $('f-unit').value !== 'each'; }; $('f-unit').addEventListener('change', unitChanged);
const reading = (w) => { const id = field(w, 'sensor').value.trim(); return id && Object.hasOwn(state.sensors, id) ? state.sensors[id] : null; };
function drawScales() {
  for (const w of PLACES) {
    const s = reading(w); const fresh = s && now - s.at <= 120_000;
    put(field(w, 'now'), s ? `Reads ${Math.round(s.g)} g, ${ago(s.at).toLowerCase()}` : field(w, 'sensor').value.trim() ? 'Nothing from this scale yet' : 'No scale picked'); field(w, 'zero').disabled = !fresh;
  }
  const used = new Set(state.items.flatMap((i) => PLACES.map((w) => i[w].sensor))); const free = Object.keys(state.sensors).filter((s) => !used.has(s)).sort();
  if ($('free').children.length !== free.length || free.some((f, i) => $('free').children[i].value !== f)) $('free').replaceChildren(...free.map((value) => h('option', { value })));
}
// Fills in the empty weight. Nothing changes until Save.
function zero(w) { const s = reading(w); if (s) field(w, 'tare').value = Math.max(0, Math.round(s.g)); }
for (const w of PLACES) field(w, 'sensor').addEventListener('input', drawScales);
function openForm(id) {
  if (!state) return; editing = id ?? null; const item = state.items.find((i) => i.id === id);
  put($('sheet-h'), item ? `Edit ${item.name}` : 'Add item'); $('f-name').value = item?.name ?? ''; $('f-unit').value = item?.unit ?? 'lb'; $('f-each').value = item?.eachG ?? ''; $('f-color').value = item?.color ?? '#6fa83a';
  for (const w of PLACES) for (const k of ['sensor', 'tare', 'full', 'low']) field(w, k).value = item?.[w][k] ?? (k === 'tare' ? 0 : '');
  $('remove').hidden = !item; put($('remove'), 'Remove'); put($('form-error'), ''); unitChanged(); drawScales(); $('sheet').showModal(); if (!item) $('f-name').focus();
}
async function send(action) {
  $('save').disabled = $('remove').disabled = true; put($('form-error'), '');
  const r = await source.act(action); $('save').disabled = $('remove').disabled = false;
  if (!r.ok) { put($('form-error'), r.error); return; } $('sheet').close(); await refresh();
}
$('form').addEventListener('submit', (e) => {
  e.preventDefault(); const spot = (w) => ({ sensor: field(w, 'sensor').value.trim() || null, tare: num(field(w, 'tare')), full: num(field(w, 'full')), low: num(field(w, 'low')) });
  send({ type: 'save', item: { id: editing, name: $('f-name').value, unit: $('f-unit').value, eachG: num($('f-each')), color: $('f-color').value, front: spot('front'), back: spot('back') } });
});
$('remove').addEventListener('click', () => { if ($('remove').textContent === 'Remove') put($('remove'), 'Tap again to remove'); else send({ type: 'remove', id: editing }); });
$('cancel').addEventListener('click', () => $('sheet').close()); $('add').addEventListener('click', () => openForm());

$('add').disabled = true; source = await pickSource();
for (;;) { await refresh(); await new Promise((r) => setTimeout(r, 2000)); }
