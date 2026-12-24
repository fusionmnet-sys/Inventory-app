// Stock list and the add / change ingredient form.
import { UNITS, getUnit } from './units.js';
import { unitCost, isLow, stockValue, money, parseNum } from './cost.js';
import { sampleState } from './sample.js';
import {
  store, nav, h, fill, field, numberInput, title, go, leaveForm, okToLeave, ask, toast, showError, emptyNote,
  byName, amount, unitLabel, perUnit, smallMoney, plural, dateWords,
} from './ui-core.js';

let search = '';

export function sampleButton() {
  return h('button', {
    type: 'button', class: 'btn', testid: 'load-sample',
    onclick: () => {
      const now = store.getState();
      if (now.ingredients.length || now.recipes.length) return toast('You already have data here, so the sample was not added.');
      const res = store.replaceAll({ ...sampleState(), settings: now.settings });
      if (!res.ok) return toast(res.error);
      toast('Sample kitchen added');
      nav.redraw();
    },
  }, 'Try a sample kitchen');
}

export function stockScreen() {
  const { ingredients, recipes, settings } = store.getState();
  const addBtn = h('button', { type: 'button', class: 'btn primary', testid: 'add-ingredient', onclick: () => go('#stock/new') }, '+ Add');
  if (!ingredients.length) {
    search = '';
    return [title('Stock', addBtn),
      recipes.length
        ? emptyNote('Nothing here yet', 'Add what you buy: flour, oil, eggs.')
        : emptyNote('Nothing here yet', 'Add what you buy: flour, oil, eggs. Or look around with a sample kitchen first.', sampleButton()),
      homeScreenTip()];
  }
  ingredients.sort(byName);
  const lowCount = ingredients.filter(isLow).length;
  const list = h('ul', { class: 'list' });
  const show = () => {
    const words = search.trim().toLowerCase();
    const found = ingredients.filter((i) => i.name.toLowerCase().includes(words));
    fill(list, found.length ? found.map((i) => row(i, settings.currency)) : h('li', { class: 'none' }, 'Nothing by that name.'));
  };
  const box = h('input', {
    type: 'search', class: 'search', testid: 'stock-search', placeholder: 'Find an item', 'aria-label': 'Find an item',
    autocomplete: 'off', value: search, oninput: (e) => { search = e.target.value; show(); },
  });
  show();
  return [title('Stock', addBtn),
    h('p', { class: 'facts' }, h('span', null, plural(ingredients.length, 'item')),
      h('span', { class: lowCount ? 'bad' : '' }, `${lowCount} low`),
      h('span', null, `${money(stockValue(ingredients), settings.currency)} on the shelf`)),
    box, list];
}

function row(ing, currency) {
  const cost = unitCost(ing);
  const low = isLow(ing);
  return h('li', null, h('button', {
    type: 'button', class: 'row' + (low ? ' low' : ''), testid: 'ingredient-row',
    onclick: () => go('#stock/edit/' + encodeURIComponent(ing.id)),
  },
  h('span', { class: 'row-main' }, h('strong', null, ing.name),
    h('span', { class: 'sub' }, cost == null ? 'No cost yet' : `${smallMoney(cost, currency)} ${perUnit(ing.unit)}`)),
  h('span', { class: 'row-side' }, h('b', { class: 'big' }, amount(ing.onHand, ing.unit)),
    low && h('span', { class: 'tag bad' }, 'Low'))));
}

// On iPhone, the Home Screen app and Safari keep separate data, so say this before typing starts.
function homeScreenTip() {
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!iphone || navigator.standalone) return null;
  return h('p', { class: 'note' }, h('strong', null, 'On iPhone, do this first: '),
    'tap Share, then “Add to Home Screen”. Open the app from there and type your stock in that one. Safari keeps its own separate list.');
}

export function ingredientForm(id) {
  const state = store.getState();
  const { currency } = state.settings;
  const old = id ? state.ingredients.find((i) => i.id === id) : null;
  if (id && !old) return null;
  const hasCost = old && old.packQty > 0;

  const options = (list) => list.map((u) => h('option', { value: u.id }, u.label));
  const name = h('input', { type: 'text', testid: 'ing-name', autocomplete: 'off', autocapitalize: 'sentences', maxlength: '100', value: old?.name ?? '' });
  const unit = h('select', { testid: 'ing-unit' }, options(UNITS));
  unit.value = old?.unit ?? 'lb';
  const packCost = numberInput('ing-packcost', hasCost ? old.packCost : '');
  const packQty = numberInput('ing-packqty', hasCost ? old.packQty : '');
  const onHand = numberInput('ing-onhand', old?.onHand, { placeholder: '0' });
  const low = numberInput('ing-low', old?.low || '');
  const bridgeQty = numberInput('ing-bridgeqty', old?.bridgeQty);
  const bridgeUnit = h('select', { testid: 'ing-bridgeunit' }, h('option', { value: '' }, 'Pick'));
  const yieldPct = numberInput('ing-yield', old?.yieldPct ?? 100);

  const paidField = field(`You paid (${currency})`, packCost);
  const qtyField = field('For how many', packQty);
  const handField = field('On hand', onHand);
  const lowField = field('Low at', low);
  const bridgeField = field('Is the same as', bridgeQty);
  const live = h('p', { class: 'live', testid: 'ing-unitcost', 'aria-live': 'polite' });
  const unitNote = h('p', { class: 'note', hidden: true, role: 'status' });
  const error = h('p', { class: 'error', role: 'alert', testid: 'form-error', hidden: true });

  function fillBridge() {
    const keep = bridgeUnit.value;
    const family = getUnit(unit.value)?.family;
    const fits = UNITS.filter((u) => u.family !== family);
    fill(bridgeUnit, h('option', { value: '' }, 'Pick'), options(fits));
    bridgeUnit.value = fits.some((u) => u.id === keep) ? keep : '';
  }
  function labels() {
    const u = unitLabel(unit.value);
    qtyField.querySelector('label').textContent = `For how many (${u})`;
    handField.querySelector('label').textContent = `On hand (${u})`;
    lowField.querySelector('label').textContent = `Low at (${u})`;
    bridgeField.querySelector('label').textContent = `1 ${u} is the same as`;
    const changed = old && unit.value !== old.unit;
    unitNote.hidden = !changed;
    if (changed) unitNote.textContent = `This was in ${unitLabel(old.unit)}. Now every number below means ${u}. Please check each one.`;
  }
  function showCost() {
    const cost = unitCost({ packCost: parseNum(packCost.value), packQty: parseNum(packQty.value) });
    live.textContent = cost == null ? 'Fill in both to see the cost.' : `That is ${smallMoney(cost, currency)} ${perUnit(unit.value)}.`;
    live.classList.toggle('waiting', cost == null);
  }
  fillBridge();
  bridgeUnit.value = old?.bridgeUnit ?? '';
  labels();
  showCost();
  unit.addEventListener('change', () => { fillBridge(); labels(); showCost(); });
  packCost.addEventListener('input', showCost);
  packQty.addEventListener('input', showCost);

  const inputs = [name, unit, packCost, packQty, onHand, low, bridgeQty, bridgeUnit, yieldPct];
  const snap = () => JSON.stringify(inputs.map((i) => i.value));
  const start = snap();
  let saved = false;
  nav.form = { dirty: () => !saved && snap() !== start };

  // Reads one box. Returns undefined, with the error shown, if it is not a number.
  function read(input, label, blank) {
    if (!input.value.trim()) return blank;
    const n = parseNum(input.value);
    if (n == null) { showError(error, `${label}: type a number, like 2.5.`, input); return undefined; }
    return n;
  }

  function save(e) {
    e.preventDefault();
    if (saved) return;
    showError(error, '');
    if (!name.value.trim()) return showError(error, 'Type a name.', name);
    const v = {};
    if ((v.packCost = read(packCost, 'You paid', null)) === undefined) return;
    if ((v.packQty = read(packQty, 'For how many', null)) === undefined) return;
    if (v.packCost != null && !(v.packQty > 0)) return showError(error, `Type how many ${unitLabel(unit.value)} you got for that price.`, packQty);
    if (v.packCost == null && v.packQty != null) return showError(error, 'Type what you paid. Or clear both boxes if you do not know yet.', packCost);
    if (v.packCost == null) v.packCost = v.packQty = 0; // no cost yet: recipes that use it say "Fix"
    if ((v.onHand = read(onHand, 'On hand', 0)) === undefined) return;
    if ((v.low = read(low, 'Low at', 0)) === undefined) return;
    if ((v.bridgeQty = read(bridgeQty, '1 ' + unitLabel(unit.value), null)) === undefined) return;
    if ((v.yieldPct = read(yieldPct, 'Part you can use', 100)) === undefined) return;
    v.bridgeUnit = bridgeUnit.value || null;
    if (v.bridgeQty != null && !(v.bridgeQty > 0)) return showError(error, 'This must be more than 0.', bridgeQty);
    if (v.bridgeQty != null && !v.bridgeUnit) return showError(error, 'Pick the unit it is the same as.', bridgeUnit);
    if (v.bridgeQty == null && v.bridgeUnit) return showError(error, 'Type how many it is the same as.', bridgeQty);
    if (v.yieldPct < 1 || v.yieldPct > 100) return showError(error, 'Part you can use must be from 1 to 100.', yieldPct);

    const item = { ...v, name: name.value.trim(), unit: unit.value };
    if (old) {
      item.id = old.id;
      // If another tab counted this while the form was open, keep that count unless this box was changed.
      if (onHand.value === String(old.onHand) && item.unit === old.unit) delete item.onHand;
    }
    saved = true;
    const res = store.upsertIngredient(item);
    if (!res.ok) { saved = false; return showError(error, res.error); }
    toast('Saved');
    leaveForm('#stock');
  }

  async function remove() {
    const used = store.getState().recipes.filter((r) => r.lines.some((l) => l.ingredientId === old.id)).map((r) => r.name);
    const yes = await ask({
      title: `Delete ${old.name}?`,
      text: used.length ? `It is used in ${used.join(', ')}. You will need to fix ${used.length === 1 ? 'that recipe' : 'those recipes'}.` : 'This can’t be undone.',
      yes: 'Delete', no: 'Keep it', danger: true,
    });
    if (!yes) return;
    saved = true;
    const res = store.deleteIngredient(old.id);
    if (!res.ok) { saved = false; return showError(error, res.error); }
    toast('Deleted');
    leaveForm('#stock');
  }

  const more = h('details', { testid: 'ing-more', open: Boolean(old && (old.bridgeQty || old.yieldPct !== 100)) },
    h('summary', null, 'More options'),
    h('fieldset', null, h('legend', null, 'Use another unit in recipes'),
      h('p', { class: 'hint' }, 'Example: 1 case is the same as 6 each. Or 1 lb of flour is the same as 3.6 cup.'),
      h('div', { class: 'pair end' }, bridgeField, field('Unit', bridgeUnit))),
    field('Part you can use (%)', yieldPct, 'After peeling and trimming. 100 means no waste. Recipe amounts are after trimming.'));

  return h('form', { class: 'form', onsubmit: save, novalidate: true, autocomplete: 'off' },
    title(old ? 'Change item' : 'Add item'),
    field('Name', name),
    field('Counted in', unit, 'The unit you count on the shelf.'),
    unitNote,
    h('div', { class: 'pair end' }, paidField, qtyField), live,
    h('div', { class: 'pair end' }, handField, lowField),
    h('p', { class: 'hint' }, 'At or under “Low at”, it goes on your shopping list. Leave it blank for no alert.',
      old?.countedAt && ` Last counted ${dateWords(old.countedAt)}.`),
    more,
    old && h('button', { type: 'button', class: 'btn danger quiet', testid: 'ing-delete', onclick: remove }, 'Delete this item'),
    actionBar(error, 'ing', '#stock'));
}

export function actionBar(error, prefix, listHash) {
  return h('div', { class: 'bar' }, error, h('div', { class: 'bar-buttons' },
    h('button', { type: 'button', class: 'btn', testid: prefix + '-cancel', onclick: async () => { if (await okToLeave()) leaveForm(listHash); } }, 'Cancel'),
    h('button', { type: 'submit', class: 'btn primary', testid: prefix + '-save' }, 'Save')));
}
