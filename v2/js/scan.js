// Scan or tap a food to change its stock. Codes are remembered on this phone.
import { parseNum } from './cost.js';
import { store, h, top, section, empty, btn, row, amount, did, toast, nav, getExtra, setExtra } from './ui.js';

const MODES = [['in', 'Delivery'], ['used', 'Used'], ['count', 'Count']];
let mode = 'in'; let qty = '1'; let pending = ''; let find = '';
const codes = () => getExtra('codes', {});
const redraw = (focus) => { document.activeElement?.blur(); nav.draw(true); if (focus) document.querySelector('[data-testid=scan-code]')?.focus({ preventScroll: true }); };

function apply(id, focus) {
  const ing = store.getState().ingredients.find((i) => i.id === id); if (!ing) return;
  const n = parseNum(qty);
  if (n === null || n < 0 || (mode !== 'count' && n === 0)) return toast('Amount: type a number, like 2.5.');
  if (mode === 'used' && n > ing.onHand) return toast(`Only ${amount(ing.onHand, ing.unit)} of ${ing.name} on hand.`);
  const next = mode === 'in' ? ing.onHand + n : mode === 'used' ? ing.onHand - n : n;
  const result = mode === 'in'
    ? store.boughtAtStore([{ ingredientId: id, qty: n, cost: ing.packQty > 0 ? (ing.packCost / ing.packQty) * n : 0 }], 'Scan')
    : store.setCounts({ [id]: Math.round(next * 1e6) / 1e6 });
  let linked = '';
  if (result.ok && pending) { if (setExtra('codes', { ...codes(), [pending]: id })) linked = ' Code saved.'; pending = ''; }
  if (result.ok) qty = '1';
  redraw(focus);
  did(result, `${ing.name}: now ${amount(Math.round(next * 100) / 100, ing.unit) || '0'}.${linked}`, true);
}

export function scanScreen() {
  const s = store.getState();
  const head = top('Scan', btn('Stock', () => nav.go('stock')), 'Scans change your stock right away');
  if (!s.ingredients.length) return [head, empty('Nothing to scan yet', 'Add your items first.', btn('Go to Stock', () => nav.go('stock'), 'primary'))];
  const known = codes(); const byId = new Map(s.ingredients.map((i) => [i.id, i]));
  const code = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'off', enterkeyhint: 'go', testid: 'scan-code', 'aria-label': 'Code', placeholder: 'Scan or type a code' });
  const list = h('ul', { class: 'list' });
  const show = () => {
    const w = find.trim().toLowerCase();
    list.replaceChildren(...s.ingredients.filter((i) => i.name.toLowerCase().includes(w)).map((i) => row({ title: i.name, right: amount(i.onHand, i.unit) || '0', onclick: () => apply(i.id, false), testid: 'scan-item' })));
  };
  show();
  const linked = Object.entries(known).filter(([, id]) => byId.has(id));
  return [head,
    h('div', { class: 'btns' }, MODES.map(([k, l]) => h('button', { type: 'button', class: 'btn ' + (mode === k ? 'primary' : ''), 'aria-pressed': String(mode === k), testid: 'scan-' + k, onclick: () => { mode = k; redraw(); } }, l))),
    h('form', { class: 'card', onsubmit: (e) => {
      e.preventDefault(); const c = code.value.trim(); if (!c) return toast('Scan or type a code first.');
      const id = Object.hasOwn(codes(), c) ? codes()[c] : null;
      if (byId.has(id)) { pending = ''; return apply(id, true); }
      pending = c; redraw();
    } },
      h('div', { class: 'field' }, h('label', { for: 'scan-qty' }, mode === 'count' ? 'How many are there' : 'How many'), h('input', { id: 'scan-qty', type: 'text', inputmode: 'decimal', value: qty, testid: 'scan-qty', oninput: (e) => { qty = e.target.value; } })),
      h('div', { class: 'field' }, code), h('button', { type: 'submit', class: 'btn primary wide', testid: 'scan-go' }, 'Update stock'),
      h('p', { class: 'hint' }, 'A scanner that types like a keyboard works here. You can also tap an item below.')),
    pending && h('div', { class: 'card', testid: 'scan-new' }, h('h2', null, 'New code'), h('p', null, `Tap the item below that ${pending} belongs to.`), h('div', { class: 'btns' }, btn('Cancel', () => { pending = ''; redraw(); }))),
    section('Items', null, h('input', { type: 'search', testid: 'scan-find', placeholder: 'Find an item', 'aria-label': 'Find an item', value: find, oninput: (e) => { find = e.target.value; show(); } }), list),
    linked.length > 0 && section('Saved codes', null, h('ul', { class: 'list' }, linked.map(([c, id]) => row({ title: byId.get(id).name, sub: c, right: 'Forget', onclick: () => { const next = codes(); delete next[c]; setExtra('codes', next); redraw(); }, testid: 'scan-forget' })))),
  ];
}
