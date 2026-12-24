// Stock list, item form, count, and waste.
import { UNITS, unitsFor } from './units.js';
import { unitCost, stockValue, parseNum } from './cost.js';
import { allPlans, dayOf, daysBetween } from './plan.js';
import { store, h, fill, top, section, empty, btn, chip, row, now, money, amount, unitLabel, plural, dayWord, cap, field, textIn, numIn, pick, read, stop, sheet, closeSheet, ask, did, toast, nav, getExtra, setExtra, num } from './ui.js';

export const STATUS = { out: ['Out', 'red'], gap: ['Runs out early', 'red'], order: ['Order', 'amber'], coming: ['On the way', 'blue'], ok: ['Good', 'green'] };
let search = ''; let only = '';
const perUnit = (u) => (u === 'each' ? 'each' : 'per ' + unitLabel(u));

export function stockScreen() {
  const s = store.getState(); const t = now();
  const addBtn = btn('Add', () => itemSheet(), 'primary', 'add-ingredient', 'plus');
  if (!s.ingredients.length) return [top('Stock', addBtn), empty('Nothing here yet', 'Add what you buy: flour, oil, eggs.', btn('Add an item', () => itemSheet(), 'primary'))];
  const plans = allPlans(s, t); const list = h('div', null);
  const show = () => {
    const w = search.trim().toLowerCase(); const found = plans.filter((p) => p.ing.name.toLowerCase().includes(w) && (!only || (only === 'red' ? p.status === 'out' || p.status === 'gap' : p.status === only)));
    const areas = [...new Set(found.map((p) => p.ing.area))].sort((a, b) => (a === '') - (b === '') || a.localeCompare(b));
    fill(list, found.length ? areas.map((a) => section(a || (areas.length > 1 ? 'No place set' : 'All items'), null, h('ul', { class: 'list' }, found.filter((p) => p.ing.area === a).map((p) => itemRow(p, s))))) : h('p', { class: 'none' }, 'Nothing here.'));
  };
  const n = (f) => plans.filter(f).length; const tabs = [['', `All ${plans.length}`], ['red', `Runs out ${n((p) => p.status === 'out' || p.status === 'gap')}`], ['order', `To order ${n((p) => p.status === 'order')}`]];
  const bar = h('div', { class: 'seg', role: 'group', 'aria-label': 'Show' }, tabs.map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(only === k), onclick: (e) => { only = k; bar.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.target))); show(); } }, l)));
  show();
  return [top('Stock', addBtn, `${money(stockValue(s.ingredients))} on the shelf`), h('div', { class: 'tools' }, h('input', { type: 'search', testid: 'stock-search', placeholder: 'Find an item', 'aria-label': 'Find an item', value: search, oninput: (e) => { search = e.target.value; show(); } }), btn('Scan', () => nav.go('scan'), '', 'go-scan'), btn('Count', () => nav.go('count'), '', 'go-count', 'count')), bar, list];
}
function itemRow(p, s) {
  const { ing } = p; const [word, cls] = STATUS[p.status]; const sup = s.suppliers.find((x) => x.id === ing.supplierId); const c = unitCost(ing);
  const left = p.daysLeft === null ? null : p.daysLeft < 1 ? 'under a day left' : `${plural(Math.floor(p.daysLeft), 'day')} left`;
  const old = ing.useBy && ing.onHand > 0 && daysBetween(dayOf(now()), ing.useBy) <= 3;
  return row({ testid: 'ingredient-row', title: ing.name, onclick: () => itemSheet(ing), right: ing.unit === 'each' ? num(ing.onHand) : amount(ing.onHand, ing.unit), chipEl: chip(word, cls),
    sub: [left, p.coming ? `truck ${dayWord(p.coming)}` : p.next && `next truck ${dayWord(p.next.arrives)}`, old && `use by ${dayWord(ing.useBy)}`].filter(Boolean).join(' · ') || [c ? `${money(c)} ${perUnit(ing.unit)}` : 'No cost yet', sup?.name].filter(Boolean).join(' · '),
    meter: p.daysLeft !== null && h('span', { class: 'meter ' + cls, 'aria-hidden': 'true' }, h('i', { style: `width:${Math.max(3, Math.min(100, (p.daysLeft / 14) * 100))}%` })) });
}

export function itemSheet(ing = null, preset = {}) {
  const s = store.getState(); const v = { unit: 'lb', yieldPct: 100, area: '', ...preset, ...ing };
  const plan = ing && allPlans(s, now()).find((p) => p.ing.id === ing.id);
  const name = textIn('ing-name', v.name, { maxlength: 100 }); const unit = pick('ing-unit', UNITS.map((u) => [u.id, u.label]), v.unit);
  const cost = numIn('ing-packcost', v.packCost); const qty = numIn('ing-packqty', v.packQty); const hand = textIn('ing-onhand', ing ? String(ing.onHand) : '', { inputmode: 'decimal' }); const low = numIn('ing-low', v.low);
  const sup = pick('ing-supplier', [['', 'Not set'], ...s.suppliers.map((x) => [x.id, x.name])], v.supplierId); const areaId = 'areas'; const area = textIn('ing-area', v.area, { list: areaId, maxlength: 40, placeholder: 'Walk-in, freezer, dry store' });
  const pace = numIn('ing-perday', v.perDay, { placeholder: plan?.perDay && plan.from !== 'you' ? `${num(plan.perDay)} (learned)` : '' }); const keep = numIn('ing-shelf', v.shelfDays); const by = h('input', { type: 'date', testid: 'ing-useby', value: v.useBy ?? '' });
  const bq = numIn('ing-bridgeqty', v.bridgeQty); const bu = pick('ing-bridgeunit', [['', 'Pick a unit'], ...UNITS.map((u) => [u.id, u.label])], v.bridgeUnit); const yp = numIn('ing-yield', v.yieldPct);
  const each = h('p', { class: 'hint strong', testid: 'ing-unitcost' }); const warn = h('p', { class: 'note', hidden: true }, 'The unit changed. Check every number: they now mean the new unit.');
  const live = () => { const c = unitCost({ packCost: parseNum(cost.value), packQty: parseNum(qty.value) }); each.textContent = c === null || !(c > 0) ? '' : `That is ${money(c)} ${perUnit(unit.value)}.`; warn.hidden = !ing || unit.value === ing.unit; };
  for (const i of [cost, qty, unit]) i.addEventListener('input', live); live();
  sheet({
    title: ing ? ing.name : 'Add an item',
    body: [plan && plan.daysLeft !== null && h('p', { class: 'note' }, `Uses about ${amount(Math.round(plan.perDay * 100) / 100, ing.unit)} a day${plan.from === 'counts' ? ', from your counts' : plan.from === 'sales' ? ', from your sales' : ''}. Runs out ${plan.runsOut ? dayWord(plan.runsOut) : 'a long time from now'}.`),
      field('Name', name), h('div', { class: 'pair' }, field('Counted in', unit), field('On hand', hand)), warn, h('div', { class: 'pair' }, field('You pay', cost), field('For how many', qty)), each,
      h('div', { class: 'pair' }, field('Low at', low, 'Your safety amount'), field('Used per day', pace, 'Blank: the app learns it')),
      h('div', { class: 'pair' }, field('Supplier', sup), field('Where it lives', area)), h('datalist', { id: areaId }, [...new Set(s.ingredients.map((i) => i.area).filter(Boolean))].map((a) => h('option', { value: a }))),
      h('details', null, h('summary', null, 'More options'), h('div', { class: 'pair' }, field('Keeps for (days)', keep, 'Sets a use-by date on delivery'), field('Use by', by)),
        h('div', { class: 'pair' }, field('1 of these equals', bq, 'Like 1 onion = 8 oz'), field('Unit', bu)), field('Usable part after trim (%)', yp))],
    saveText: 'Save item',
    extra: ing && btn('Delete item', async () => { if (await ask(`Delete ${ing.name}?`, 'Dishes that use it will show Fix.', 'Delete')) { await closeSheet(); did(store.deleteIngredient(ing.id), 'Deleted', true); } }, 'danger quiet wide', 'ing-delete'),
    save() {
      if (!name.value.trim()) stop('Type a name.', name);
      const c = read(cost, 'You pay'); const q = read(qty, 'For how many');
      if ((c === null) !== (q === null) || q === 0) stop('Fill in both what you pay and for how many.', c === null ? cost : qty);
      const b = read(bq, 'Equals'); if ((b === null) !== !bu.value) stop('Fill in both the amount and the unit it equals.', b === null ? bq : bu);
      const r = store.upsertIngredient({ ...(ing && { id: ing.id }), name: name.value.trim(), unit: unit.value, packCost: c ?? 0, packQty: q ?? 0, onHand: read(hand, 'On hand', { blank: 0 }), low: read(low, 'Low at', { blank: 0 }), perDay: read(pace, 'Used per day') || null, supplierId: sup.value || null, area: area.value.trim(), shelfDays: read(keep, 'Keeps for') || null, useBy: by.value || null, bridgeQty: b, bridgeUnit: bu.value || null, yieldPct: read(yp, 'Usable part', { blank: 100 }) });
      if (!r.ok) stop(r.error); toast('Saved');
    },
  });
}

/* ---------- count ---------- */
export function countScreen() {
  const s = store.getState(); if (!s.ingredients.length) return [top('Count'), empty('Nothing to count yet', 'Add your items first.', btn('Go to Stock', () => nav.go('stock'), 'primary'))];
  const draft = getExtra('count', {}); const boxes = new Map(); const done = h('b', { testid: 'count-progress' }); const bar = h('i'); const valid = (i) => typeof draft[i.id]?.t === 'string' && draft[i.id].u === i.unit;
  const update = () => { const n = s.ingredients.filter((i) => valid(i) && parseNum(draft[i.id].t) !== null).length; done.textContent = `${n} of ${s.ingredients.length} counted`; bar.style.width = `${(n / s.ingredients.length) * 100}%`; };
  const put = (ing, t) => { const d = getExtra('count', {}); if (t.trim()) d[ing.id] = draft[ing.id] = { t, u: ing.unit }; else { delete d[ing.id]; delete draft[ing.id]; } setExtra('count', Object.keys(d).length ? d : null); boxes.get(ing.id).closest('li').classList.toggle('done', parseNum(t) !== null); update(); };
  const areas = [...new Set(s.ingredients.map((i) => i.area))].sort((a, b) => (a === '') - (b === '') || a.localeCompare(b));
  const line = (ing) => {
    const input = h('input', { type: 'text', inputmode: 'decimal', testid: 'count-input', 'aria-label': `${ing.name}, count in ${unitLabel(ing.unit)}`, value: valid(ing) ? draft[ing.id].t : '', placeholder: '–', oninput: () => put(ing, input.value) });
    boxes.set(ing.id, input); const go = (d) => { const n = input.value.trim() ? parseNum(input.value) : ing.onHand; if (n === null) return input.focus(); input.value = String(Math.max(0, Math.round((n + d) * 1e4) / 1e4)); put(ing, input.value); };
    return h('li', { class: valid(ing) ? 'done' : '' }, h('div', { class: 'row', testid: 'count-row' }, h('span', { class: 'row-main' }, h('strong', null, ing.name), h('span', { class: 'sub' }, `Was ${ing.unit === 'each' ? num(ing.onHand) : amount(ing.onHand, ing.unit)}`)), h('span', { class: 'stepper' }, h('button', { type: 'button', 'aria-label': `${ing.name}, one less`, onclick: () => go(-1) }, '−'), input, h('button', { type: 'button', 'aria-label': `${ing.name}, one more`, onclick: () => go(1) }, '+'))));
  };
  const body = areas.map((a) => section(a || (areas.length > 1 ? 'No place set' : 'All items'), null, h('ul', { class: 'list' }, s.ingredients.filter((i) => i.area === a).sort((x, y) => x.name.localeCompare(y.name)).map(line)))); update();
  const save = () => {
    const out = {}; for (const i of s.ingredients) { if (!valid(i)) continue; const n = parseNum(draft[i.id].t); if (n === null) { toast(`${i.name}: type a number.`); return boxes.get(i.id).focus(); } out[i.id] = n; }
    const n = Object.keys(out).length; if (!n) return toast('Nothing counted yet.');
    const before = getExtra('count', {}); const rest = { ...before }; for (const i of Object.keys(out)) delete rest[i]; setExtra('count', Object.keys(rest).length ? rest : null);
    if (did(store.setCounts(out), `Saved. ${plural(n, 'item')} counted.`, true)) nav.go('today'); else setExtra('count', before);
  };
  return [top('Count', Object.keys(draft).length > 0 && btn('Start over', async () => { if (await ask('Start over?', 'This clears the numbers you typed.', 'Clear them')) { setExtra('count', null); nav.draw(); } }, 'quiet'), 'Skip anything you don’t count. Each count teaches the app your pace.'), body,
    h('div', { class: 'dock' }, h('div', { class: 'dock-top' }, done, h('span', { class: 'meter green' }, bar)), btn('Save count', save, 'primary wide', 'count-save'))];
}

/* ---------- waste ---------- */
export function wasteSheet() {
  const s = store.getState(); if (!s.ingredients.length) return toast('Add your items under Stock first.');
  const item = pick('waste-item', [['', 'Pick an item'], ...s.ingredients.sort((a, b) => a.name.localeCompare(b.name)).map((i) => [i.id, i.name])], ''); const qty = numIn('waste-qty'); const unit = pick('waste-unit', [['', 'Unit']], '');
  const why = pick('waste-why', ['Went bad', 'Dropped', 'Overcooked', 'Made too much', 'Sent back', 'Other'].map((x) => [x, x]), 'Went bad');
  item.addEventListener('change', () => { const i = s.ingredients.find((x) => x.id === item.value); fill(unit, i ? unitsFor(i).map((u) => h('option', { value: u.id }, u.label)) : h('option', { value: '' }, 'Unit')); if (i) unit.value = i.unit; });
  sheet({ title: 'Log waste', body: [field('What', item), h('div', { class: 'pair' }, field('How much', qty), field('Unit', unit)), field('Why', why)], saveText: 'Save waste', save() {
    if (!item.value) stop('Pick an item.', item); const q = read(qty, 'How much'); if (!q) stop('Type how much was thrown out.', qty);
    const r = store.logWaste({ ingredientId: item.value, qty: q, unit: unit.value, reason: why.value }); if (!r.ok) stop(r.error, qty); const e = store.getState().log.at(-1); toast(`Logged. That cost ${money(e.cost)}.`, true);
  } });
}
