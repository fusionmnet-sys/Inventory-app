// Dishes, what they cost, and what sold.
import { unitsFor } from './units.js';
import { recipeCost, lineCost, pct, parseNum } from './cost.js';
import { menuAdvice } from './plan.js';
import { store, h, fill, top, section, empty, btn, chip, now, money, unitLabel, plural, field, textIn, numIn, pick, read, stop, sheet, closeSheet, ask, did, toast, nav, stepper, num } from './ui.js';

export function verdict(c, target) {
  if (!c.complete || c.perPortion === null) return ['Fix', 'amber']; if (c.foodCostPct === null) return ['No price', 'blue'];
  return Math.round(c.foodCostPct * 10) / 10 <= target ? ['Good', 'green'] : ['High', 'red'];
}
export function menuScreen() {
  const s = store.getState(); const side = btn('Add', () => dishSheet(), 'primary', 'add-recipe', 'plus');
  if (!s.recipes.length) return [top('Menu', side), empty('No dishes yet', s.ingredients.length ? 'Add a dish to see what it costs and what it earns.' : 'Add your items under Stock first, then build dishes from them.', s.ingredients.length ? btn('Add a dish', () => dishSheet(), 'primary') : btn('Go to Stock', () => nav.go('stock'), 'primary'))];
  const tips = menuAdvice(s, now()); const rows = s.recipes.map((r) => ({ r, c: recipeCost(r, s.ingredients) })).sort((a, b) => (b.c.foodCostPct ?? 1e9) - (a.c.foodCostPct ?? 1e9) || a.r.name.localeCompare(b.r.name));
  return [top('Menu', side, `Target: ${num(s.settings.targetPct)}% food cost`), btn('Log what sold', () => salesSheet(), 'wide', 'log-sales', 'sales'),
    section('Dishes', null, h('ul', { class: 'list' }, rows.map(({ r, c }) => { const [w, cls] = verdict(c, s.settings.targetPct); const tip = tips.get(r.id); const keep = c.profit;
      return h('li', null, h('button', { type: 'button', class: 'row dish', testid: 'recipe-row', onclick: () => dishSheet(r) }, h('span', { class: 'row-main' }, h('strong', null, r.name), h('span', { class: 'sub' }, `${c.complete ? '' : 'at least '}${money(c.perPortion)} a plate${r.menuPrice ? `, sells for ${money(r.menuPrice)}` : ''}`), keep !== null && h('span', { class: 'plate', 'aria-hidden': 'true' }, h('i', { class: cls, style: `width:${Math.min(100, c.foodCostPct)}%` })), tip && h('span', { class: 'tip' }, `${plural(tip.sold, 'sold', 'sold')}. ${tip.tip}`)),
        h('span', { class: 'row-side' }, h('b', { class: 'big' }, pct(c.foodCostPct)), chip(w, cls)))); })))];
}
export function dishSheet(r = null) {
  const s = store.getState(); if (!s.ingredients.length) return toast('Add your items under Stock first.');
  const items = s.ingredients.sort((a, b) => a.name.localeCompare(b.name)); const find = (i) => items.find((x) => x.id === i); const name = textIn('rec-name', r?.name, { maxlength: 100 }); const por = textIn('rec-portions', String(r?.portions ?? 1), { inputmode: 'decimal' }); const price = numIn('rec-price', r?.menuPrice);
  const lines = []; const box = h('div', { class: 'recipe-lines' }); const out = h('dl', { class: 'stats dark' }); const hint = h('p', { class: 'note', hidden: true });
  const val = (l) => ({ ingredientId: l.item.value, qty: parseNum(l.qty.value), unit: l.unit.value });
  function addLine(d) {
    const item = pick('line-ingredient', [['', 'Pick an item'], ...items.map((i) => [i.id, i.name]), ...(d && !find(d.ingredientId) ? [[d.ingredientId, 'Deleted item']] : [])], d?.ingredientId, { 'aria-label': 'Ingredient' }); const qty = textIn('line-qty', d ? String(d.qty) : '', { inputmode: 'decimal', 'aria-label': 'How much', placeholder: 'Amount' }); const unit = pick('line-unit', [['', 'Unit']], '', { 'aria-label': 'Unit' }); const cost = h('span', { class: 'line-cost', testid: 'line-cost' }); const why = h('p', { class: 'row-error', hidden: true });
    const l = { item, qty, unit, cost, why }; const units = (want) => { const i = find(item.value); const us = i ? unitsFor(i) : []; const opts = us.map((u) => [u.id, u.label]); if (want && !us.some((u) => u.id === want)) opts.push([want, unitLabel(want)]); fill(unit, (opts.length ? opts : [['', 'Unit']]).map(([v, t]) => h('option', { value: v }, t))); unit.value = want ?? i?.unit ?? ''; };
    units(d?.unit); item.addEventListener('change', () => { units(); live(); }); qty.addEventListener('input', live); unit.addEventListener('change', live);
    l.el = h('div', { class: 'recipe-line', testid: 'rec-line' }, item, h('div', { class: 'line-2' }, qty, unit, cost, h('button', { type: 'button', class: 'round', testid: 'line-remove', 'aria-label': 'Remove this line', onclick: () => { lines.splice(lines.indexOf(l), 1); l.el.remove(); live(); } }, '×')), why); lines.push(l); box.append(l.el); return l;
  }
  const blank = (l) => !l.item.value && !l.qty.value.trim();
  function live() {
    for (const l of lines) { const i = find(l.item.value); const v = val(l); const c = i && lineCost(i, v); l.cost.textContent = c == null ? '–' : money(c); const why = !l.item.value ? '' : !i ? 'This item was deleted. Pick another.' : !l.qty.value.trim() ? '' : v.qty === null ? 'Type a number, like 2.5.' : v.qty === 0 ? 'Type an amount above 0.' : !unitsFor(i).some((u) => u.id === v.unit) ? `${i.name} can’t be turned into ${unitLabel(v.unit)}. Pick another unit.` : !(i.packQty > 0) ? `${i.name} has no cost yet. Add it under Stock.` : ''; l.why.textContent = why; l.why.hidden = !why; }
    const used = lines.filter((l) => !blank(l)).map(val); const c = recipeCost({ portions: parseNum(por.value) ?? 0, menuPrice: parseNum(price.value) ?? 0, lines: used }, items); const show = used.length > 0;
    fill(out, [['One plate costs', show ? money(c.perPortion) : '–', 'rec-perportion'], ['Food cost', pct(c.foodCostPct), 'rec-pct'], ['You keep', money(c.profit), 'rec-profit'], [`Price to hit ${num(s.settings.targetPct)}%`, money(c.suggestedPrice(s.settings.targetPct)), 'rec-suggested']].map(([k, v, id]) => h('div', null, h('dt', null, k), h('dd', { testid: id }, v))));
    hint.hidden = !show || c.complete; hint.textContent = 'Not finished: some lines have no cost, so the real cost is higher.';
  }
  (r?.lines ?? [null]).forEach((d) => addLine(d)); por.addEventListener('input', live); price.addEventListener('input', live); live();
  sheet({ title: r ? r.name : 'Add a dish', body: [out, hint, field('Dish name', name), h('div', { class: 'pair' }, field('Makes how many plates', por), field('Menu price', price, 'For one, before tax')), h('h3', null, 'What goes in'), box, btn('Add ingredient', () => { addLine().item.focus(); live(); }, 'wide', 'add-line', 'plus')], saveText: 'Save dish',
    extra: r && btn('Delete dish', async () => { if (await ask(`Delete ${r.name}?`, 'You can undo it right after.', 'Delete')) { await closeSheet(); did(store.deleteRecipe(r.id), 'Deleted', true); } }, 'danger quiet wide'),
    save() {
      if (!name.value.trim()) stop('Type a name for the dish.', name); const makes = read(por, 'Plates'); if (!(makes > 0)) stop('Type how many plates it makes.', por); const p = read(price, 'Menu price', { blank: 0 });
      const good = lines.filter((l) => !blank(l)).map((l) => { if (!l.item.value) stop('Pick an item, or remove that line.', l.item); const q = read(l.qty, find(l.item.value)?.name ?? 'Amount'); if (!q) stop(`${find(l.item.value)?.name ?? 'Deleted item'}: type an amount above 0.`, l.qty); return val(l); }); if (!good.length) stop('Add at least one ingredient.', lines[0]?.item);
      const x = store.upsertRecipe({ ...(r && { id: r.id }), name: name.value, portions: makes, menuPrice: p, lines: good }); if (!x.ok) stop(x.error); toast('Saved');
    } });
}
export function salesSheet() {
  const s = store.getState(); if (!s.recipes.length) return toast('Add a dish under Menu first.'); const sold = {}; const sum = h('b', { testid: 'sales-total' }, money(0));
  sheet({ title: 'What sold?', body: [h('p', { class: 'hint' }, 'Type how many plates. The app takes the food off your stock for you.'), h('ul', { class: 'lines' }, s.recipes.sort((a, b) => a.name.localeCompare(b.name)).map((r) => h('li', null, h('span', { class: 'row-main' }, h('strong', null, r.name), h('span', { class: 'sub' }, r.menuPrice ? money(r.menuPrice) : 'No price')), stepper(0, (n) => { sold[r.id] = n; sum.textContent = money(s.recipes.reduce((a, x) => a + (sold[x.id] ?? 0) * x.menuPrice, 0)); }, r.name, 'sold-qty')))), h('p', { class: 'sum' }, 'Sales', sum)],
    saveText: 'Save sales', save() { if (Object.values(sold).includes(null)) stop('One amount is not a number.'); const x = store.logSales(sold); if (!x.ok) stop(x.error); toast('Saved. Stock is updated.', true); } });
}
