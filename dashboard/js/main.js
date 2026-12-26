// The screen. Rows are made once and then updated in place, so focus and motion survive each refresh.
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
/** One word for the whole item: [text, look, how pressing it is]. */
function status(f, b) {
  const needs = f.status === 'empty' || f.status === 'low';
  if (f.status === 'empty') return [b.status === 'empty' ? 'Sold out' : 'Line empty', 'bad', 0];
  if (needs && b.status === 'empty') return ['Running out', 'bad', 1];
  if (f.status === 'stale' || b.status === 'stale') return ['No signal', 'bad', 2];
  if (needs) return ['Refill', 'warn', 3];
  if (b.status === 'empty' || b.status === 'low') return ['Order', 'warn', 4];
  if (f.status === 'off' || b.status === 'off') return ['Container off', 'warn', 5];
  if (f.status === 'none' || f.status === 'wait') return ['No reading', 'idle', 6];
  return ['In stock', '', 7];
}

/* ---------- drawing ---------- */
const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };
/** Swap children only when they changed, and keep the focus where it was. */
function sync(parent, els) {
  if (els.length === parent.children.length && els.every((e, i) => parent.children[i] === e)) return;
  const focus = document.activeElement; parent.replaceChildren(...els); if (focus !== document.activeElement && parent.contains(focus)) focus.focus({ preventScroll: true });
}
const level = () => { const l = { qty: h('b'), of: h('span'), bar: h('div', { className: 'lv', 'aria-hidden': 'true' }, h('i')) }; l.els = [h('div', { className: 'qty' }, l.qty, l.of), l.bar]; return l; };
const lines = new Map();
function makeRow(id) {
  const c = { name: h('td', { className: 'name' }), st: h('span'), front: level(), back: level(), left: h('td', { className: 'n', 'data-l': 'Time left' }), rate: h('td', { className: 'n', 'data-l': 'Use per hour' }) };
  c.edit = h('button', { type: 'button', onclick: () => openForm(id) }, 'Edit');
  c.el = h('tr', {}, c.name, h('td', {}, c.st), h('td', { 'data-l': 'On the line' }, ...c.front.els), c.left, c.rate, h('td', { 'data-l': 'In storage' }, ...c.back.els), h('td', {}, c.edit)); return c;
}
function drawRow({ item, f, b, st }) {
  if (!lines.has(item.id)) lines.set(item.id, makeRow(item.id));
  const c = lines.get(item.id); put(c.name, item.name); c.edit.setAttribute('aria-label', `Edit ${item.name}`); put(c.st, st[0]); c.st.className = `st ${st[1]}`;
  for (const [l, v, spot] of [[c.front, f, item.front], [c.back, b, item.back]]) {
    put(l.qty, v.qty == null ? (v.status === 'wait' ? 'Waiting' : 'No scale') : amount(item, v.qty)); put(l.of, `of ${amount(item, spot.full)}`);
    l.bar.style.setProperty('--p', `${v.pct}%`); l.bar.style.setProperty('--t', `${(spot.low / spot.full) * 100}%`);
    l.bar.className = `lv ${{ low: 'warn', empty: 'bad', stale: 'dim', off: 'dim' }[v.status] ?? ''}`;
  }
  put(c.left, f.minsLeft == null ? '–' : span(f.minsLeft)); put(c.rate, f.perHour > 0 ? amount(item, f.perHour) : '–');
  return c.el;
}
let sort = { key: null, down: false }; let onlyAlerts = false;
const sorters = { name: (r) => r.item.name.toLowerCase(), status: (r) => r.st[2], front: (r) => r.f.pct, left: (r) => r.f.minsLeft ?? Infinity, rate: (r) => (r.f.perHour ?? 0) / toUnits(r.item, 1), back: (r) => r.b.pct };
function drawTable(all) {
  const find = $('find').value.trim().toLowerCase();
  const list = all.filter((r) => (!onlyAlerts || r.st[1] !== '') && r.item.name.toLowerCase().includes(find));
  if (sort.key) { const by = sorters[sort.key]; list.sort((x, y) => { const p = by(x); const q = by(y); return (p < q ? -1 : p > q ? 1 : 0) * (sort.down ? -1 : 1); }); }
  sync($('rows'), list.map(drawRow)); $('none').hidden = list.length > 0 || !all.length;
  $('blank').hidden = all.length > 0; $('table').hidden = !list.length; for (const el of document.querySelectorAll('.seg, #find')) el.hidden = !all.length;
}
function big(el, text) { // 1 hr 5 min: big numbers, small words
  if (el.dataset.t === text) return; el.dataset.t = text; el.replaceChildren(...text.split(/(hr|min)/).map((t) => (/^(hr|min)$/.test(t) ? h('small', {}, t) : t.trim())));
}
const names = (list) => (list.length > 2 ? `${list[0]}, ${list[1]} and ${list.length - 2} more` : list.join(' and '));
function drawFigures(all, jobs) {
  for (const [id, kinds, none] of [['k-refill', ['refill'], 'Nothing to refill'], ['k-order', ['order'], 'Nothing to order']]) {
    const mine = jobs.filter((t) => kinds.includes(t.kind)).map((t) => state.items.find((i) => i.id === t.id).name); put($(id), `${mine.length}`); put($(`${id}-note`), mine.length ? names(mine) : all.length ? none : '');
  }
  const next = all.filter((r) => r.f.minsLeft != null).sort((x, y) => x.f.minsLeft - y.f.minsLeft)[0];
  big($('k-next'), next ? span(next.f.minsLeft) : '–'); put($('k-next-note'), next ? next.item.name : 'Needs about 10 minutes of use');
  const scales = all.flatMap((r) => [r.f, r.b]).filter((v) => v.status !== 'none'); const on = scales.filter((v) => v.status !== 'stale' && v.status !== 'wait').length;
  put($('k-scales'), `${on} of ${scales.length}`); put($('k-scales-note'), !scales.length ? 'None set up' : on === scales.length ? 'All online' : `${scales.length - on} not reporting`);
}
const rows = new Map();
function drawTasks(list) {
  const live = new Set();
  const els = list.map((t) => {
    const key = `${t.kind} ${t.id} ${t.title}`; live.add(key); const item = state.items.find((i) => i.id === t.id);
    if (!rows.has(key)) {
      const say = h('span'); const demoFill = source.demo && t.kind === 'refill' && h('button', { type: 'button', className: 'btn quiet small', 'aria-label': t.title, onclick: async () => { await source.refill(t.id); await refresh(); } }, 'Refill');
      rows.set(key, { say, el: h('li', {}, h('div', {}, h('b', {}, t.title), say), demoFill) });
    }
    const r = rows.get(key); r.el.className = t.rank < 2 ? 'hot' : '';
    put(r.say, { refill: t.qty == null ? 'Storage amount not known' : `${amount(item, t.qty)} in storage`, gone: 'None in storage. Offer a substitute.', order: t.qty > 0 && t.rank === 4 ? `${amount(item, t.qty)} left in storage` : 'None left in storage', signal: 'Not reporting. Check power and Wi-Fi.' }[t.kind]);
    return r.el;
  });
  for (const k of rows.keys()) if (!live.has(k)) rows.delete(k);
  if (els.length) sync($('tasks'), els);
  else { const text = state.items.length ? 'No action needed. Everything is stocked.' : 'Actions appear here once items are added.'; if ($('tasks').textContent !== text) $('tasks').replaceChildren(h('li', { className: 'none' }, text)); }
  document.title = `${list.length ? `(${list.length}) ` : ''}Line dashboard`;
}
let logKey = '';
function drawLog() {
  const recent = state.events.slice(-8).reverse(); const key = JSON.stringify([recent, recent.map((e) => ago(e.at))]); if (key === logKey) return; logKey = key;
  $('log').replaceChildren(...(recent.length ? recent.map((e) => {
    const item = state.items.find((i) => i.id === e.itemId); const much = item ? `${amount(item, toUnits(item, e.grams))} ` : '';
    const what = e.type === 'empty' ? `${e.name} ran out ${e.where === 'front' ? 'on the line' : 'in storage'}` : `${e.name}: ${much}added ${e.where === 'front' ? 'to the line' : 'to storage'}`;
    return h('li', {}, h('span', {}, what), h('time', { dateTime: new Date(e.at).toISOString() }, ago(e.at)));
  }) : [h('li', { className: 'none' }, 'Refills and stock-outs are recorded here.')]));
}
function signal(text, look) { put($('signal'), text); $('signal').className = look; }
function draw() {
  signal(source.demo ? 'Sample data at 20× speed' : 'Live', source.demo ? 'sample' : '');
  for (const id of lines.keys()) if (!state.items.some((i) => i.id === id)) lines.delete(id);
  const all = state.items.map((item) => { const f = look(state, item, 'front', now); const b = look(state, item, 'back', now); return { item, f, b, st: status(f, b) }; });
  const jobs = tasks(state, now); drawFigures(all, jobs); drawTasks(jobs); drawTable(all); drawLog();
}
for (const th of document.querySelectorAll('th[data-sort]')) {
  const label = th.textContent; th.replaceChildren(h('button', { type: 'button', onclick: () => {
    const key = th.dataset.sort; sort = sort.key !== key ? { key, down: false } : sort.down ? { key: null, down: false } : { key, down: true }; // up, down, then back to line order
    for (const x of document.querySelectorAll('th[data-sort]')) { if (x.dataset.sort === sort.key) x.setAttribute('aria-sort', sort.down ? 'descending' : 'ascending'); else x.removeAttribute('aria-sort'); } if (state) draw();
  } }, label));
}
for (const [id, v] of [['show-all', false], ['show-alert', true]]) $(id).addEventListener('click', () => { onlyAlerts = v; $('show-all').setAttribute('aria-pressed', !v); $('show-alert').setAttribute('aria-pressed', v); if (state) draw(); });
$('find').addEventListener('input', () => state && draw());
async function refresh() {
  try { ({ state, now } = await source.read()); heard = Date.now(); $('notice').hidden = true; $('add').disabled = false; }
  catch (e) {
    console.error(e); $('notice').hidden = false;
    put($('notice'), state ? `Can’t reach the hub. These numbers are from ${new Date(heard).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. Trying again…` : 'Can’t reach the hub. Check that it is running. Trying again…');
    signal('Not connected', 'down'); return;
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
    h('div', { className: 'scale' }, h('span', { id: `f-${w}-now` }), h('button', { id: `f-${w}-zero`, type: 'button', className: 'btn quiet small', onclick: () => zero(w) }, 'Set as empty')));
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
  put($('sheet-h'), item ? `Edit ${item.name}` : 'Add item'); $('f-name').value = item?.name ?? ''; $('f-unit').value = item?.unit ?? 'lb'; $('f-each').value = item?.eachG ?? '';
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
  send({ type: 'save', item: { id: editing, name: $('f-name').value, unit: $('f-unit').value, eachG: num($('f-each')), front: spot('front'), back: spot('back') } });
});
$('remove').addEventListener('click', () => { if ($('remove').textContent === 'Remove') put($('remove'), 'Confirm remove'); else send({ type: 'remove', id: editing }); });
$('cancel').addEventListener('click', () => $('sheet').close()); $('add').addEventListener('click', () => openForm());

$('add').disabled = true; source = await pickSource();
for (;;) { await refresh(); await new Promise((r) => setTimeout(r, 2000)); }
