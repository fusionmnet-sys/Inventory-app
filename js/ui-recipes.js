// Recipe list and the recipe form with live food cost.
import { getUnit, unitsFor } from './units.js';
import { recipeCost, lineCost, money, pct, parseNum } from './cost.js';
import { actionBar } from './ui-stock.js';
import { store, nav, h, fill, field, numberInput, title, go, leaveForm, ask, toast, showError, emptyNote, byName, unitLabel, num } from './ui-core.js';

// Good / High / No price / Fix, in words as well as colour
function verdict(cost, targetPct) {
  if (!cost.complete || cost.perPortion == null) return { word: 'Fix', cls: 'warn' };
  if (cost.foodCostPct == null) return { word: 'No price', cls: '' };
  const shown = Math.round(cost.foodCostPct * 10) / 10; // judge the number people see
  return shown <= targetPct ? { word: 'Good', cls: 'good' } : { word: 'High', cls: 'bad' };
}
const lineMoney = (n, currency) => (n > 0 && n < 0.005 ? `under ${currency}0.01` : money(n, currency));

export function recipesScreen() {
  const { ingredients, recipes, settings } = store.getState();
  const addBtn = h('button', { type: 'button', class: 'btn primary', testid: 'add-recipe', onclick: () => go('#recipes/new') }, '+ Add');
  if (!recipes.length) {
    return [title('Recipes', addBtn), emptyNote('No recipes yet',
      ingredients.length ? 'Add a dish to see what it costs you to make.' : 'Add your items under Stock first. Then build a dish and see what it costs.')];
  }
  recipes.sort(byName);
  return [title('Recipes', addBtn),
    h('p', { class: 'facts' }, h('span', null, `Your target: ${num(settings.targetPct)}% food cost`)),
    h('ul', { class: 'list' }, recipes.map((r) => {
      const cost = recipeCost(r, ingredients);
      const v = verdict(cost, settings.targetPct);
      return h('li', null, h('button', {
        type: 'button', class: 'row', testid: 'recipe-row', onclick: () => go('#recipes/edit/' + encodeURIComponent(r.id)),
      },
      h('span', { class: 'row-main' }, h('strong', null, r.name),
        h('span', { class: 'sub' }, cost.complete && cost.perPortion != null ? `${lineMoney(cost.perPortion, settings.currency)} a dish` : 'Some costs are missing',
          r.menuPrice > 0 && [' · ', h('span', { class: 'nb' }, `sells for ${money(r.menuPrice, settings.currency)}`)])),
      h('span', { class: 'row-side' }, cost.foodCostPct != null && h('b', { class: 'big' }, pct(cost.foodCostPct)),
        h('span', { class: 'tag ' + v.cls }, v.word))));
    }))];
}

export function recipeForm(id) {
  const state = store.getState();
  const { currency, targetPct } = state.settings;
  const ingredients = state.ingredients.sort(byName);
  const old = id ? state.recipes.find((r) => r.id === id) : null;
  if (id && !old) return null;
  const find = (ingId) => ingredients.find((i) => i.id === ingId);

  const name = h('input', { type: 'text', testid: 'rec-name', autocomplete: 'off', autocapitalize: 'sentences', maxlength: '100', value: old?.name ?? '' });
  const portions = numberInput('rec-portions', old?.portions ?? 1);
  const price = numberInput('rec-price', old?.menuPrice || '');
  const error = h('p', { class: 'error', role: 'alert', testid: 'form-error', hidden: true });
  const linesEl = h('ol', { class: 'lines' });
  const lines = [];

  function addLine(data) {
    const item = h('select', { testid: 'line-ingredient', 'aria-label': 'Ingredient' });
    const known = !data || find(data.ingredientId);
    fill(item, h('option', { value: '' }, 'Pick an ingredient'),
      !known && h('option', { value: data.ingredientId }, 'Deleted item. Pick another.'),
      ingredients.map((i) => h('option', { value: i.id }, i.name)));
    item.value = data?.ingredientId ?? '';
    const qty = numberInput('line-qty', data?.qty, { 'aria-label': 'Amount', placeholder: 'Amount' });
    const unit = h('select', { testid: 'line-unit', 'aria-label': 'Unit' });
    const costEl = h('span', { class: 'line-cost', testid: 'line-cost' });
    const why = h('p', { class: 'row-error', hidden: true });
    const line = { item, qty, unit, costEl, why };

    function fillUnits(want) {
      const ing = find(item.value);
      const fits = ing ? unitsFor(ing) : [];
      const ok = fits.some((u) => u.id === want);
      // Keep a unit that no longer fits, so a saved recipe is never changed behind the cook's back.
      const odd = want && !ok ? getUnit(want) : null;
      fill(unit, !ing && !odd && h('option', { value: '' }, 'Unit'),
        odd && h('option', { value: want }, odd.label),
        fits.map((u) => h('option', { value: u.id }, u.label)));
      unit.value = want && (ok || odd) ? want : ing?.unit ?? '';
      unit.disabled = !ing && !odd;
    }
    fillUnits(data?.unit);
    item.addEventListener('change', () => {
      const ing = find(item.value);
      const keep = ing && unitsFor(ing).some((u) => u.id === unit.value) ? unit.value : ing?.unit;
      fillUnits(keep);
    });
    line.el = h('li', { class: 'line', testid: 'rec-line' },
      h('div', { class: 'line-top' }, item, h('button', {
        type: 'button', class: 'remove', testid: 'line-remove', 'aria-label': 'Remove this ingredient',
        onclick: () => { lines.splice(lines.indexOf(line), 1); line.el.remove(); update(); addBtn.focus(); },
      }, '×')),
      h('div', { class: 'line-bottom' }, qty, unit, costEl), why);
    lines.push(line);
    linesEl.append(line.el);
    return line;
  }

  const total = h('dd', { testid: 'rec-total' });
  const per = h('dd', { testid: 'rec-perportion' });
  const share = h('dd', { testid: 'rec-pct' });
  const profit = h('dd', { testid: 'rec-profit' });
  const suggested = h('dd', { testid: 'rec-suggested' });
  const word = h('span', { class: 'tag' });
  const hint = h('p', { class: 'note', hidden: true });

  const isBlank = (l) => !l.item.value && !l.qty.value.trim();
  const draftLine = (l) => ({ ingredientId: l.item.value, qty: parseNum(l.qty.value), unit: l.unit.value });

  function problem(l) {
    const ing = find(l.item.value);
    if (!l.item.value) return l.qty.value.trim() ? 'Pick an ingredient.' : '';
    if (!ing) return 'This item was deleted. Pick another, or remove it.';
    if (l.qty.value.trim() && parseNum(l.qty.value) == null) return 'Type a number, like 2.5.';
    if (parseNum(l.qty.value) === 0) return 'Type an amount above 0.';
    if (!l.qty.value.trim()) return '';
    if (!unitsFor(ing).some((u) => u.id === l.unit.value)) {
      return `${ing.name} can’t be turned into ${unitLabel(l.unit.value)}. Pick another unit, or open it under Stock and fill in More options.`;
    }
    if (lineCost(ing, draftLine(l)) == null) return `${ing.name} has no cost yet. Add it under Stock.`;
    return '';
  }

  function update() {
    for (const l of lines) {
      const ing = find(l.item.value);
      l.costEl.textContent = lineMoney(ing ? lineCost(ing, draftLine(l)) : null, currency);
      const text = problem(l);
      l.why.textContent = text;
      l.why.hidden = !text;
    }
    const used = lines.filter((l) => !isBlank(l));
    const priceOk = !price.value.trim() || parseNum(price.value) != null;
    const cost = recipeCost({
      id: 'draft', name: name.value, portions: parseNum(portions.value) ?? 0, menuPrice: parseNum(price.value) ?? 0, lines: used.map(draftLine),
    }, ingredients);
    const v = verdict(cost, targetPct);
    total.textContent = used.length ? money(cost.total, currency) : '–';
    per.textContent = used.length ? lineMoney(cost.perPortion, currency) : '–';
    share.textContent = pct(cost.foodCostPct);
    profit.textContent = money(cost.profit, currency);
    suggested.textContent = money(cost.suggestedPrice(targetPct), currency);
    word.textContent = v.word;
    word.className = 'tag ' + v.cls;
    word.hidden = !used.length;
    let say = '';
    if (used.length) {
      if (!priceOk) say = 'Menu price: type a number, like 14.50.';
      else if (cost.perPortion == null) say = 'Type how many portions it makes.';
      else if (!cost.complete) say = 'Not finished: some lines have no cost, so the real cost is higher.';
      else if (cost.foodCostPct == null) say = 'Add a menu price to see your food cost percent.';
    }
    hint.textContent = say;
    hint.hidden = !say;
  }

  const addBtn = h('button', {
    type: 'button', class: 'btn wide', testid: 'add-line',
    onclick: () => { const l = addLine(); update(); l.item.focus(); },
  }, '+ Add ingredient');

  (old?.lines ?? []).forEach((l) => addLine(l));
  if (!old && ingredients.length) addLine();

  const snap = () => JSON.stringify([name.value, portions.value, price.value,
    ...lines.filter((l) => !isBlank(l)).map((l) => [l.item.value, l.qty.value, l.unit.value])]);
  const start = snap();
  let saved = false;
  nav.form = { dirty: () => !saved && snap() !== start };

  function save(e) {
    e.preventDefault();
    if (saved) return;
    showError(error, '');
    if (!name.value.trim()) return showError(error, 'Type a name for the dish.', name);
    const makes = parseNum(portions.value);
    if (!(makes > 0)) return showError(error, 'Type how many portions it makes. It must be more than 0.', portions);
    const sells = price.value.trim() ? parseNum(price.value) : 0;
    if (sells == null) return showError(error, 'Menu price: type a number, like 14.50.', price);
    const out = [];
    for (const l of lines) {
      if (isBlank(l)) continue;
      const d = draftLine(l);
      if (!d.ingredientId) return showError(error, 'Pick an ingredient, or remove that line.', l.item);
      const what = find(d.ingredientId)?.name ?? 'Deleted item';
      if (!l.qty.value.trim()) return showError(error, `${what}: type how much.`, l.qty);
      if (d.qty == null) return showError(error, `${what}: type a number, like 2.5.`, l.qty);
      if (d.qty === 0) return showError(error, `${what}: type an amount above 0.`, l.qty);
      out.push(d);
    }
    if (!out.length) return showError(error, 'Add at least one ingredient.', lines[0]?.item ?? addBtn);
    saved = true;
    const res = store.upsertRecipe({ ...(old && { id: old.id }), name: name.value.trim(), portions: makes, menuPrice: sells, lines: out });
    if (!res.ok) { saved = false; return showError(error, res.error); }
    toast('Saved');
    leaveForm('#recipes');
  }

  async function remove() {
    if (!(await ask({ title: `Delete ${old.name}?`, text: 'This can’t be undone.', yes: 'Delete', no: 'Keep it', danger: true }))) return;
    saved = true;
    const res = store.deleteRecipe(old.id);
    if (!res.ok) { saved = false; return showError(error, res.error); }
    toast('Deleted');
    leaveForm('#recipes');
  }

  update();
  const stat = (label, dd, cls, extra) => h('div', { class: cls }, h('dt', null, label), dd, extra);
  return h('form', { class: 'form', onsubmit: save, oninput: update, onchange: update, novalidate: true, autocomplete: 'off' },
    title(old ? 'Change recipe' : 'Add recipe'),
    field('Dish name', name),
    h('div', { class: 'pair end' }, field('Portions', portions), field(`Menu price (${currency})`, price)),
    h('p', { class: 'hint' }, 'Menu price is for one portion, before tax.'),
    h('h2', null, 'What goes in'),
    h('p', { class: 'hint' }, 'For the whole recipe. Use amounts after peeling and trimming.'),
    !ingredients.length && h('p', { class: 'note' }, 'You have no items yet. Add them under Stock first.'),
    linesEl, addBtn,
    h('section', { class: 'sum', 'aria-label': 'Food cost' },
      h('dl', null,
        stat('Cost per dish', per, 'hero'),
        stat('Food cost', share, 'hero', word),
        stat('Whole recipe', total),
        stat('Left after food', profit),
        stat(`Price to hit ${num(targetPct)}%`, suggested)),
      hint),
    old && h('button', { type: 'button', class: 'btn danger quiet', testid: 'rec-delete', onclick: remove }, 'Delete this recipe'),
    actionBar(error, 'rec', '#recipes'));
}
