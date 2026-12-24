// Shopping list: everything at or under its low level.
import { shoppingList, money } from './cost.js';
import { store, h, title, go, toast, emptyNote, getExtra, setExtra, amount, num, unitLabel, plural, dateWords } from './ui-core.js';

const TICKS = 'shop-ticks';
const TICK_HOURS = 36;
// Ticks: { ingredientId: { stock, at } }
const readTicks = () => { const t = getExtra(TICKS, {}); return Array.isArray(t) ? {} : t; };
const saveTicks = (t) => setExtra(TICKS, Object.keys(t).length ? t : null);
const stockMark = (ing) => `${ing.onHand}|${ing.countedAt ?? ''}`;

// A tick is for this shopping trip only. Forget it once the item is counted again,
// is no longer low, or a day and a half has gone by. Otherwise the next order would miss it.
export function tidyTicks(list) {
  const ticks = readTicks();
  const keep = {};
  for (const { ingredient: ing } of list) {
    const t = ticks[ing.id];
    if (t && t.stock === stockMark(ing) && Date.now() - t.at < TICK_HOURS * 36e5) keep[ing.id] = t;
  }
  if (Object.keys(keep).length !== Object.keys(ticks).length) saveTicks(keep);
}

// "2 × 50 lb", "1 case", or "38 lb" when the pack size is not known
function buyText({ ingredient, need, packs }) {
  if (packs == null) return amount(need, ingredient.unit);
  if (ingredient.packQty === 1) return amount(packs, ingredient.unit);
  return `${num(packs)} × ${amount(ingredient.packQty, ingredient.unit)}`;
}

export function shopScreen() {
  const { ingredients, settings } = store.getState();
  const list = shoppingList(ingredients);
  if (!list.length) {
    return [title('Shop'), ingredients.length
      ? emptyNote('Nothing is low', 'Items show up here when they reach their “Low at” number. Do a count to keep this right.',
        h('button', { type: 'button', class: 'btn primary', onclick: () => go('#count') }, 'Do a count'))
      : emptyNote('No list yet', 'Add your items under Stock and set a “Low at” number for each.',
        h('button', { type: 'button', class: 'btn primary', onclick: () => go('#stock/new') }, 'Add an item'))];
  }
  tidyTicks(list);
  const ticks = readTicks();
  const noCost = list.filter((x) => x.estCost == null).length;
  const total = list.reduce((sum, x) => sum + (x.estCost ?? 0), 0);

  const rows = list.map((x) => {
    const { ingredient: ing } = x;
    const li = h('li', null);
    const box = h('input', {
      type: 'checkbox',
      onchange: () => {
        const now = readTicks();
        if (box.checked) now[ing.id] = { stock: stockMark(ing), at: Date.now() }; else delete now[ing.id];
        saveTicks(now);
        li.classList.toggle('ticked', box.checked);
      },
    });
    box.checked = Boolean(ticks[ing.id]);
    li.classList.toggle('ticked', box.checked);
    li.append(h('label', { class: 'row shop', testid: 'shop-row' }, box,
      h('span', { class: 'row-main' }, h('strong', null, ing.name),
        h('span', { class: 'sub' }, `Need ${amount(x.need, ing.unit)} · `, h('span', { class: 'nb' }, `have ${num(ing.onHand)}`))),
      h('span', { class: 'row-side' }, h('b', { class: 'big' }, buyText(x)),
        h('span', { class: 'sub' }, x.estCost == null ? 'No cost yet' : `about ${money(x.estCost, settings.currency)}`))));
    return li;
  });

  async function share() {
    const now = readTicks();
    const left = list.filter((x) => !now[x.ingredient.id]);
    if (!left.length) return toast('Everything is ticked off.');
    const text = [`Shopping list, ${dateWords(new Date().toISOString())}`,
      ...left.map((x) => `- ${x.ingredient.name}: ${buyText(x)}`)].join('\n');
    if (navigator.share) {
      try { await navigator.share({ title: 'Shopping list', text }); return; }
      catch (err) { if (err.name === 'AbortError') return; }
    }
    toast((await copy(text)) ? 'List copied. Paste it in a message.' : 'Could not share the list on this phone.');
  }

  return [title('Shop', h('button', { type: 'button', class: 'btn primary', testid: 'shop-share', onclick: share }, 'Send list')),
    h('p', { class: 'hint' }, 'Enough to get back to twice your “Low at” number, in full packs.'),
    h('ul', { class: 'list' }, rows),
    h('div', { class: 'total', testid: 'shop-total' }, h('span', null, 'About'), h('b', null, money(total, settings.currency)),
      noCost > 0 && h('span', { class: 'sub' }, `plus ${plural(noCost, 'item')} with no cost`)),
    h('p', { class: 'hint' }, 'Bought it? Do a count when you put it away, and it drops off this list.')];
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* try the old way */ }
  const area = h('textarea', { readonly: true, class: 'offscreen', value: text });
  document.body.append(area);
  area.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* not allowed */ }
  area.remove();
  return ok;
}
