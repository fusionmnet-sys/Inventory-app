// Scan or tap a food to change its stock. Codes are remembered on this phone.
import { parseNum } from './cost.js';
import { store, h, top, section, empty, btn, row, amount, did, toast, nav, sheetOpen } from './ui.js';

const MODES = [['in', 'Delivery'], ['used', 'Used'], ['count', 'Count']];
let mode = 'in'; let qty = '1'; let pending = ''; let find = '';
const codes = () => Object.fromEntries(store.getState().ingredients.flatMap((i) => (i.codes ?? []).map((c) => [c, i.id])));
let camera = null; // the running camera, if any
const canSee = () => 'BarcodeDetector' in window && Boolean(navigator.mediaDevices?.getUserMedia);
function stopCamera() { camera?.getTracks().forEach((t) => t.stop()); camera = null; }
/** A code from the box, a scanner or the camera. */
function take(c) {
  const id = Object.hasOwn(codes(), c) ? codes()[c] : null;
  if (id) { pending = ''; return apply(id, true); }
  pending = c; redraw();
}
async function watch(video, frame) {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    stopCamera(); camera = stream; frame.hidden = false; video.srcObject = stream; await video.play();
    const eye = new window.BarcodeDetector();
    while (camera === stream && video.isConnected && !sheetOpen()) {
      const [seen] = await eye.detect(video).catch(() => []);
      if (seen?.rawValue && camera === stream) { stopCamera(); return take(seen.rawValue.trim().slice(0, 60)); }
      await new Promise((r) => setTimeout(r, 250));
    }
    if (camera === stream) stopCamera();
  } catch { stopCamera(); frame.hidden = true; toast('The camera did not open. Type the code, or use a scanner.'); }
}
const redraw = (focus) => { document.activeElement?.blur(); nav.draw(true); if (focus) document.querySelector('[data-testid=scan-code]')?.focus({ preventScroll: true }); };

function apply(id, focus) {
  const ing = store.getState().ingredients.find((i) => i.id === id); if (!ing) return;
  const n = parseNum(qty);
  if (n === null || n < 0 || (mode !== 'count' && n === 0)) return toast('Amount: type a number, like 2.5.');
  if (mode === 'used' && !(n <= ing.onHand)) return toast(`Only ${amount(ing.onHand, ing.unit)} of ${ing.name} on hand.`);
  const next = mode === 'in' ? ing.onHand + n : mode === 'used' ? ing.onHand - n : n;
  let linked = '';
  if (pending) { if (store.linkCode(pending, id).ok) linked = ' Code saved.'; pending = ''; }
  const result = mode === 'in'
    ? store.boughtAtStore([{ ingredientId: id, qty: n, cost: ing.packQty > 0 ? (ing.packCost / ing.packQty) * n : 0 }], 'Scan')
    : mode === 'used' ? store.useStock(id, n) : store.setCounts({ [id]: Math.round(next * 1e6) / 1e6 });
  if (result.ok) qty = '1';
  redraw(focus);
  did(result, `${ing.name}: now ${amount(Math.round(next * 100) / 100, ing.unit) || '0'}.${linked}`, true);
}

export function scanScreen() {
  const s = store.getState();
  const head = top('Scan', btn('Stock', () => nav.go('stock')), 'Scans change your stock right away');
  if (!s.ingredients.length) return [head, empty('Nothing to scan yet', 'Add your items first.', btn('Go to Stock', () => nav.go('stock'), 'primary'))];
  stopCamera(); const known = codes(); const byId = new Map(s.ingredients.map((i) => [i.id, i]));
  const code = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'off', enterkeyhint: 'go', testid: 'scan-code', 'aria-label': 'Code', placeholder: 'Scan or type a code' });
  const list = h('ul', { class: 'list' });
  const show = () => {
    const w = find.trim().toLowerCase();
    list.replaceChildren(...s.ingredients.filter((i) => i.name.toLowerCase().includes(w)).map((i) => row({ title: i.name, right: amount(i.onHand, i.unit) || '0', onclick: () => apply(i.id, false), testid: 'scan-item' })));
  };
  show();
  const linked = Object.entries(known).filter(([, id]) => byId.has(id));
  const video = h('video', { playsinline: true, muted: true, testid: 'scan-video' });
  const frame = h('div', { class: 'card', hidden: true }, video, h('div', { class: 'btns' }, btn('Stop camera', () => { stopCamera(); frame.hidden = true; })));
  return [head,
    h('div', { class: 'btns' }, MODES.map(([k, l]) => h('button', { type: 'button', class: 'btn ' + (mode === k ? 'primary' : ''), 'aria-pressed': String(mode === k), testid: 'scan-' + k, onclick: () => { mode = k; redraw(); } }, l))),
    h('form', { class: 'card', onsubmit: (e) => {
      e.preventDefault(); const c = code.value.trim(); if (!c) return toast('Scan or type a code first.');
      take(c);
    } },
      h('div', { class: 'field' }, h('label', { for: 'scan-qty' }, mode === 'count' ? 'How many are there' : 'How many'), h('input', { id: 'scan-qty', type: 'text', inputmode: 'decimal', value: qty, testid: 'scan-qty', oninput: (e) => { qty = e.target.value; } })),
      h('div', { class: 'field' }, code), h('button', { type: 'submit', class: 'btn primary wide', testid: 'scan-go' }, 'Update stock'),
      h('p', { class: 'hint' }, 'A scanner that types like a keyboard works here. You can also tap an item below.')),
    canSee() && btn('Use the camera', () => watch(video, frame), 'wide', 'scan-camera'), frame,
    pending && h('div', { class: 'card', testid: 'scan-new' }, h('h2', null, 'New code'), h('p', null, `Tap the item below that ${pending} belongs to.`), h('div', { class: 'btns' }, btn('Cancel', () => { pending = ''; redraw(); }))),
    section('Items', null, h('input', { type: 'search', testid: 'scan-find', placeholder: 'Find an item', 'aria-label': 'Find an item', value: find, oninput: (e) => { find = e.target.value; show(); } }), list),
    linked.length > 0 && section('Saved codes', null, h('ul', { class: 'list' }, linked.map(([c, id]) => row({ title: byId.get(id).name, sub: c, right: 'Forget', onclick: () => { document.activeElement?.blur(); did(store.linkCode(c, null), 'Code forgotten', true); }, testid: 'scan-forget' })))),
  ];
}
