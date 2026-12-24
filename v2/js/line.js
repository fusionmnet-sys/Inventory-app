// The line: what is out front, what to refill, and today's prep list.
// Line food is part of the stock on hand, so moving it out front does not change the total.
import { store, h, top, section, empty, btn, chip, amount, field, numIn, pick, read, stop, sheet, ask, did, toast, nav } from './ui.js';

export const lineItems = (s) => s.ingredients.filter((i) => i.lineFull > 0);
export const needsRefill = (s) => lineItems(s).filter((i) => i.lineQty <= i.lineFull / 2 && Math.min(i.lineFull, i.onHand) > i.lineQty);
const show = (n, u) => amount(Math.round(n * 100) / 100, u) || '0';
const redraw = () => { document.activeElement?.blur(); nav.draw(true); };

function setupSheet(ing) {
  const s = store.getState();
  const which = !ing && pick('line-item', s.ingredients.filter((i) => !(i.lineFull > 0)).map((i) => [i.id, i.name]));
  const full = numIn('line-full', ing?.lineFull); const at = numIn('line-qty', ing?.lineQty);
  sheet({
    title: ing ? ing.name : 'Add to the line',
    body: [which && field('Item', which), field('The line is full at', full, 'In the same unit as your stock.'), field('On the line now', at)],
    save: () => {
      const id = ing?.id ?? which.value; const f = read(full, 'Full at'); if (!(f > 0)) stop('Full at: type a number above 0.', full);
      const q = read(at, 'On the line now', { blank: 0 }); const have = store.getState().ingredients.find((i) => i.id === id).onHand;
      if (q > have) stop(`You only have ${show(have, ing?.unit ?? '')} on hand.`, at);
      return did(store.setLine(id, { lineFull: f, lineQty: q }), 'Line saved');
    },
    extra: ing && btn('Take off the line', async () => { if (await ask('Take off the line?', `${ing.name} stays in your stock.`, 'Take off')) { document.querySelector('[data-testid=sheet-close]').click(); did(store.setLine(ing.id, { lineFull: null, lineQty: 0 }), 'Taken off', true); } }, 'danger', 'line-remove'),
  });
}
function card(i) {
  const storage = Math.max(0, i.onHand - i.lineQty); const low = i.lineQty <= i.lineFull / 2;
  return h('li', { class: 'card line-card', testid: 'line-card' },
    h('div', { class: 'block-top' }, h('h2', null, i.name), chip(i.lineQty <= 0 ? 'Empty' : low ? 'Low' : 'Good', i.lineQty <= 0 ? 'red' : low ? 'amber' : 'green')),
    h('p', null, `${show(i.lineQty, i.unit)} of ${show(i.lineFull, i.unit)} out front · ${show(storage, i.unit)} in storage`),
    h('progress', { max: i.lineFull, value: Math.min(i.lineQty, i.lineFull), 'aria-label': `${i.name} on the line` }),
    h('div', { class: 'btns' },
      btn('Refill', () => { const to = Math.min(i.lineFull, i.onHand); if (to <= i.lineQty) return toast(`No more ${i.name} in storage.`); did(store.setLine(i.id, { lineQty: to }), `${i.name} refilled`, true); }, 'primary', 'line-refill'),
      btn('Used 1', () => { const n = Math.min(1, i.lineQty); if (!(n > 0)) return toast(`${i.name}: the line is empty.`); did(store.useStock(i.id, n), `${i.name}: used ${show(n, i.unit)}`, true); }, '', 'line-used'),
      btn('Edit', () => setupSheet(i), '', 'line-edit')));
}

export function lineScreen() {
  const s = store.getState(); const items = lineItems(s).sort((a, b) => a.lineQty / a.lineFull - b.lineQty / b.lineFull);
  const can = s.ingredients.some((i) => !(i.lineFull > 0));
  const head = top('Line', can && btn('Add', () => setupSheet(), 'primary', 'line-add', 'plus'), `${needsRefill(s).length} to refill · ${s.prep.filter((p) => !p.done).length} to prep`);
  const task = h('input', { type: 'text', autocomplete: 'off', maxlength: '80', testid: 'prep-text', 'aria-label': 'New prep job', placeholder: 'New prep job' });
  return [head,
    items.length ? h('ul', { class: 'list' }, items.map(card)) : s.ingredients.length ? empty('Nothing on the line yet', 'Tap Add, pick an item and say how much a full line holds.') : empty('No items yet', 'Add your items first.', btn('Go to Stock', () => nav.go('stock'), 'primary')),
    section('Prep list', s.prep.some((p) => p.done) && btn('Clear done', () => did(store.setPrep(store.getState().prep.filter((p) => !p.done)), 'Cleared', true), '', 'prep-clear'),
      h('form', { class: 'tools', onsubmit: (e) => { e.preventDefault(); const text = task.value.trim(); if (!text) return toast('Type the prep job first.'); document.activeElement?.blur(); did(store.setPrep([...store.getState().prep, { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text, done: false }]), 'Added'); redraw(); } }, task, h('button', { type: 'submit', class: 'btn primary', testid: 'prep-add' }, 'Add')),
      h('ul', { class: 'list' }, s.prep.map((p) => h('li', null, h('label', { class: 'row prep' + (p.done ? ' done' : '') }, h('input', { type: 'checkbox', testid: 'prep-check', checked: p.done, onchange: () => { document.activeElement?.blur(); did(store.setPrep(store.getState().prep.map((x) => (x.id === p.id ? { ...x, done: !x.done } : x))), p.done ? 'Back on the list' : 'Done'); } }), h('span', null, p.text)))))),
  ];
}
