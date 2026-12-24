// Orders, suppliers, deliveries, and the backup run.
import { allPlans, orderGuide, emergencies, nextDelivery, dayOf, addDays, toDate } from './plan.js';
import { store, h, fill, top, section, empty, btn, chip, row, now, money, amount, plural, dayWord, deadline, cap, packText, field, textIn, numIn, pick, read, stop, sheet, closeSheet, ask, did, toast, nav, stepper, icon, share, copy, telLink, mapLink, linkBtn, DAYS, getExtra, setExtra } from './ui.js';

const edits = {}; // packs changed by hand, kept until the order is marked
export function ordersScreen() {
  const s = store.getState(); const t = now(); const guide = orderGuide(s, allPlans(s, t), t); const today = dayOf(t);
  const sent = s.orders.filter((o) => o.status === 'sent').sort((a, b) => (a.arrives < b.arrives ? -1 : 1)); const past = s.orders.filter((o) => o.status === 'received').sort((a, b) => (a.receivedAt < b.receivedAt ? 1 : -1)).slice(0, 5);
  return [top('Orders', btn('Backup run', () => nav.go('backup'), '', 'go-backup', 'store')),
    s.ingredients.length > 0 && !s.suppliers.length && empty('Who brings your food?', 'Add a supplier with their truck days. The app then works out when to order and what runs out first.', btn('Add a supplier', () => supplierSheet(), 'primary')),
    sent.length > 0 && section('On the way', null, h('ul', { class: 'list' }, sent.map((o) => row({ testid: 'sent-order', title: o.supplierName || 'Order', sub: `${plural(o.lines.length, 'thing')} · ${money(o.lines.reduce((a, l) => a + l.packs * l.packCost, 0))}`, chipEl: o.arrives < today ? chip('Late', 'red') : chip(cap(dayWord(o.arrives)), o.arrives === today ? 'lime' : 'blue'), onclick: () => receiveSheet(o) })))),
    section('Time to order', null, guide.length ? guide.map((g) => orderCard(g, s)) : h('p', { class: 'none' }, s.ingredients.length ? 'Nothing needs ordering now.' : 'Add items under Stock first.')),
    section('Suppliers', btn('Add', () => supplierSheet(), 'small', 'add-supplier', 'plus'), h('ul', { class: 'list' }, s.suppliers.map((x) => { const n = nextDelivery(x, t); return row({ testid: 'supplier-row', title: x.name, sub: n ? `Order ${deadline(n.orderBy)}, comes ${dayWord(n.arrives)}` : '', right: x.deliveryDays.length ? x.deliveryDays.map((d) => DAYS[d]).join(' ') : `${plural(x.leadDays, 'day')}`, onclick: () => supplierSheet(x) }); }))),
    past.length > 0 && section('Put away', null, h('ul', { class: 'list' }, past.map((o) => row({ title: o.supplierName || 'Order', sub: `Came ${dayWord(dayOf(o.receivedAt))}`, right: money(o.lines.reduce((a, l) => a + l.packs * l.packCost, 0)) }))))];
}
function orderCard(g, s) {
  const key = g.key || 'none'; const mine = (edits[key] ??= {}); const total = h('b', { testid: 'order-total' }); const under = h('p', { class: 'note', hidden: true });
  const packs = (p) => (p.ing.id in mine ? mine[p.ing.id] : p.packs ?? Math.ceil(p.need));
  const update = () => { const sum = g.items.reduce((a, p) => a + (packs(p) ?? 0) * p.ing.packCost, 0); total.textContent = money(sum); const min = g.supplier?.minOrder ?? 0; under.hidden = !(min > sum); under.textContent = `${money(min - sum)} under their ${money(min)} smallest order.`; };
  const el = h('div', { class: 'card order', testid: 'order-card' }, h('div', { class: 'order-top' }, h('div', null, h('h3', null, g.supplier?.name ?? 'No supplier set'), h('p', { class: 'sub' }, g.next ? `Order ${deadline(g.next.orderBy)}. Comes ${dayWord(g.next.arrives)}.` : 'Open each item to set who brings it.')), total),
    h('ul', { class: 'lines' }, g.items.map((p) => h('li', null, h('span', { class: 'row-main' }, h('strong', null, p.ing.name), h('span', { class: 'sub' }, `${p.ing.packQty > 0 && p.ing.packQty !== 1 ? `Packs of ${amount(p.ing.packQty, p.ing.unit)}` : 'Singles'} · have ${amount(p.ing.onHand, p.ing.unit)}`)), stepper(packs(p), (n) => { mine[p.ing.id] = n; update(); }, `${p.ing.name}, packs`, 'order-packs')))), under,
    btn('Send order', () => { if (g.items.some((p) => packs(p) === null)) return toast('One amount is not a number.'); sendSheet(g, g.items.map((p) => ({ ingredientId: p.ing.id, name: p.ing.name, packs: packs(p), packQty: p.ing.packQty > 0 ? p.ing.packQty : 1, unit: p.ing.unit })).filter((l) => l.packs > 0), key, s); }, 'primary wide', 'send-order'));
  update(); return el;
}
function sendSheet(g, lines, key, s) {
  if (!lines.length) return toast('Every amount is 0. Pick something to order.');
  const sup = g.supplier; const day = g.next?.arrives ?? addDays(dayOf(now()), 1);
  const text = [`Hi${sup ? ' ' + sup.name : ''}, please send${s.settings.place ? ' to ' + s.settings.place : ''}:`, ...lines.map((l) => `- ${l.name}: ${packText(l.packs, l)}`), g.next ? `For delivery ${toDate(day).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}.` : '', 'Thank you!'].filter(Boolean).join('\n');
  const msg = h('textarea', { testid: 'order-text', rows: Math.min(12, lines.length + 4), 'data-free': true }); msg.value = text; msg.id = 'order-msg';
  const when = h('input', { type: 'date', testid: 'order-arrives', value: day }); const go = (f) => () => { location.href = f(encodeURIComponent(msg.value)); };
  sheet({ title: sup ? `Order from ${sup.name}` : 'Send order', body: [h('p', { class: 'hint' }, '1. Send it. Your own texting or email app opens with this message in it.'), field('Message', msg),
    h('div', { class: 'btns' }, sup?.phone && btn('Text', go((b) => `sms:${telLink(sup.phone).slice(4)}?&body=${b}`), '', null, 'phone'), sup?.email && btn('Email', go((b) => `mailto:${encodeURIComponent(sup.email)}?subject=${encodeURIComponent('Order' + (s.settings.place ? ' for ' + s.settings.place : ''))}&body=${b}`)), sup?.phone && linkBtn('Call', telLink(sup.phone), 'phone'), btn('Share', () => share('Order', msg.value)), btn('Copy', async () => toast((await copy(msg.value)) ? 'Copied' : 'Could not copy'))),
    h('p', { class: 'hint' }, '2. Then tell the app it is ordered, so it can watch for the truck.'), field('Truck comes', when)],
  saveText: 'Mark as ordered', save() { if (!when.value) stop('Pick the day it comes.', when); const r = store.placeOrder({ supplierId: sup?.id ?? null, arrives: when.value, lines }); if (!r.ok) stop(r.error); delete edits[key]; toast('Ordered. It’s on your calendar.', true); } });
}
export function receiveSheet(o) {
  const c = store.getState().settings.currency;
  const rows = o.lines.map((l) => ({ l, packs: textIn('got-packs', String(l.packs), { inputmode: 'decimal', 'aria-label': `${l.name}, packs that came` }), cost: textIn('got-cost', String(l.packCost), { inputmode: 'decimal', 'aria-label': `${l.name}, price per pack` }) }));
  const when = h('input', { type: 'date', testid: 'move-date', value: o.arrives, 'data-free': true });
  sheet({ title: `Check in ${o.supplierName || 'order'}`, body: [h('p', { class: 'hint' }, 'Fix anything that came short or changed price. Stock and dish costs update by themselves.'),
    h('ul', { class: 'lines got' }, rows.map(({ l, packs, cost }) => h('li', null, h('span', { class: 'row-main' }, h('strong', null, l.name), h('span', { class: 'sub' }, l.packQty === 1 ? 'Each one' : `Packs of ${amount(l.packQty, l.unit)}`)), h('label', null, 'Came', packs), h('label', null, `${c} each`, cost))))],
  saveText: 'Put it away', save() { const got = rows.map(({ l, packs, cost }) => ({ packs: read(packs, l.name, { blank: 0 }), packCost: read(cost, `${l.name} price`, { blank: 0 }) })); const r = store.receiveOrder(o.id, got); if (!r.ok) stop(r.error); toast('Put away. Stock is up to date.', true); },
  extra: h('div', { class: 'later' }, h('h3', null, 'Not here yet?'), h('div', { class: 'pair' }, field('New day', when), btn('It’s late', async () => { if (!when.value) return; await closeSheet(); did(store.moveOrder(o.id, when.value), 'Moved. Check Today for anything that runs out first.'); }, '', 'order-late')), btn('Cancel this order', async () => { if (await ask('Cancel this order?', 'This only takes it off the app. Call your supplier too.', 'Cancel order')) { await closeSheet(); did(store.cancelOrder(o.id), 'Order removed', true); } }, 'danger quiet wide')) });
}
export function supplierSheet(x = null) {
  const v = { deliveryDays: [], leadDays: 1, ...x }; const name = textIn('sup-name', v.name, { maxlength: 100, placeholder: 'Sysco, US Foods, a local farm' }); const phone = textIn('sup-phone', v.phone, { type: 'tel', inputmode: 'tel' }); const email = textIn('sup-email', v.email, { type: 'email', inputmode: 'email', autocapitalize: 'off' });
  const days = DAYS.map((d, i) => { const c = h('input', { type: 'checkbox', testid: 'sup-day' }); c.checked = v.deliveryDays.includes(i); return { c, el: h('label', { class: 'day' }, c, h('span', null, d)) }; });
  const lead = textIn('sup-lead', String(v.leadDays), { inputmode: 'numeric' }); const cut = h('input', { type: 'time', testid: 'sup-cutoff', value: v.cutoff || '' }); const min = numIn('sup-min', v.minOrder); const notes = textIn('sup-notes', v.notes, { maxlength: 300 });
  sheet({ title: x ? x.name : 'Add a supplier', body: [field('Name', name), h('fieldset', null, h('legend', null, 'Truck days'), h('div', { class: 'days' }, days.map((d) => d.el)), h('p', { class: 'hint' }, 'Leave them all off if they come any day.')),
    h('div', { class: 'pair' }, field('Order how many days ahead', lead, '1 means the day before'), field('Order by what time', cut, 'Blank: any time')), h('div', { class: 'pair' }, field('Phone', phone), field('Email', email)), h('div', { class: 'pair' }, field('Smallest order', min), field('Notes', notes)), x && h('div', { class: 'btns' }, x.phone && linkBtn('Call', telLink(x.phone), 'phone'))],
  saveText: 'Save supplier', extra: x && btn('Delete supplier', async () => { if (await ask(`Delete ${x.name}?`, 'Your items stay. They will have no supplier.', 'Delete')) { await closeSheet(); did(store.deleteSupplier(x.id), 'Deleted', true); } }, 'danger quiet wide'),
  save() { const l = read(lead, 'Days ahead', { blank: 0 }); if (!Number.isInteger(l) || l > 30) stop('Days ahead: a whole number, 0 to 30.', lead); const r = store.upsertSupplier({ ...(x && { id: x.id }), name: name.value, phone: phone.value, email: email.value, deliveryDays: days.flatMap((d, i) => (d.c.checked ? [i] : [])), leadDays: l, cutoff: cut.value, minOrder: read(min, 'Smallest order', { blank: 0 }), notes: notes.value }); if (!r.ok) stop(r.error, name); toast('Saved'); } });
}

/* ---------- backup run ---------- */
const NEAR = [['Gordon Food Service Store', 'No membership. Built for restaurants.'], ['Restaurant Depot', 'Members only. Ask about a day pass.'], ['Costco Business Center', 'Members only.'], ['Sam’s Club', 'Members only.'], ['Walmart Supercenter', 'Open late in most towns.'], ['Restaurant supply store', 'Any brand near you.']];
export function backupScreen() {
  const s = store.getState(); const bad = emergencies(allPlans(s, now())); const near = getExtra('town', '');
  const town = textIn('town', near, { 'aria-label': 'Your town or ZIP', placeholder: 'Your town or ZIP (or leave blank)' }); const links = h('ul', { class: 'list' });
  const paint = () => fill(links, NEAR.map(([n, note]) => h('li', null, h('a', { class: 'row', href: mapLink(`${n} ${town.value.trim() ? 'near ' + town.value.trim() : 'near me'}`), target: '_blank', rel: 'noopener', testid: 'near-link' }, h('span', { class: 'row-main' }, h('strong', null, n), h('span', { class: 'sub' }, note)), h('span', { class: 'go' }, icon('pin'), 'Map')))));
  town.addEventListener('input', () => { setExtra('town', town.value.trim() || null); paint(); }); paint();
  const list = bad.map((p) => `- ${p.ing.name}: ${amount(p.bridge, p.ing.unit)}`).join('\n');
  return [top('Backup run', bad.length > 0 && btn('Send list', () => share('Backup run', `We need today:\n${list}`), '', 'send-backup'), 'What to grab when the truck won’t make it in time.'),
    bad.length ? section('Get today', null, h('ul', { class: 'list' }, bad.map((p) => row({ testid: 'gap-row', title: p.ing.name, sub: `${p.status === 'out' ? 'Out now' : `Runs out ${dayWord(p.runsOut)}`}${p.arrival ? `, truck ${dayWord(p.arrival)}` : ', no truck set'}`, right: amount(p.bridge, p.ing.unit) }))), btn('I bought these', () => boughtSheet(bad, s), 'primary wide', 'bought')) : h('p', { class: 'card empty' }, 'Nothing runs out before your next truck.'),
    section('Your stores', btn('Add', () => storeSheet(), 'small', 'add-store', 'plus'), s.stores.length ? s.stores.map((x) => h('div', { class: 'card shop', testid: 'store-card' }, h('button', { type: 'button', class: 'shop-name', onclick: () => storeSheet(x) }, h('strong', null, x.name), h('span', { class: 'sub' }, [x.hours, x.address].filter(Boolean).join(' · ') || 'Tap to add details')), h('div', { class: 'btns' }, x.phone && linkBtn('Call', telLink(x.phone), 'phone'), linkBtn('Directions', mapLink(`${x.name} ${x.address || 'near me'}`), 'pin')))) : h('p', { class: 'none' }, 'Save the store you run to most, with its phone and hours.')),
    section('Find one near you', null, town, links, h('p', { class: 'hint' }, 'This opens your map app. The app can’t see what a store has on the shelf, so call before you drive.'))];
}
function storeSheet(x = null) {
  const v = x ?? {}; const [name, phone, address, hours] = [textIn('store-name', v.name, { maxlength: 100, placeholder: 'Gordon Food Service Store' }), textIn('store-phone', v.phone, { type: 'tel', inputmode: 'tel' }), textIn('store-address', v.address), textIn('store-hours', v.hours, { placeholder: 'Mon to Sat, 6 to 8' })];
  sheet({ title: x ? x.name : 'Add a backup store', body: [field('Name', name), field('Phone', phone), field('Address', address), field('Hours', hours)], saveText: 'Save store', extra: x && btn('Delete store', async () => { await closeSheet(); did(store.deleteStore(x.id), 'Deleted', true); }, 'danger quiet wide'), save() { const r = store.upsertStore({ ...(x && { id: x.id }), name: name.value, phone: phone.value, address: address.value, hours: hours.value }); if (!r.ok) stop(r.error, name); toast('Saved'); } });
}
function boughtSheet(bad, s) {
  const where = pick('bought-where', [...s.stores.map((x) => [x.name, x.name]), ...NEAR.slice(0, 5).map(([n]) => [n, n]).filter(([n]) => !s.stores.some((x) => x.name === n)), ['Other store', 'Other store']]);
  const rows = bad.map((p) => ({ p, qty: textIn('bought-qty', String(p.bridge), { inputmode: 'decimal', 'aria-label': `${p.ing.name}, how much` }), cost: numIn('bought-cost', null, { 'aria-label': `${p.ing.name}, total paid` }) }));
  sheet({ title: 'What did you buy?', body: [field('Where', where), h('ul', { class: 'lines got' }, rows.map(({ p, qty, cost }) => h('li', null, h('span', { class: 'row-main' }, h('strong', null, p.ing.name), h('span', { class: 'sub' }, `in ${p.ing.unit === 'each' ? 'pieces' : p.ing.unit}`)), h('label', null, 'Amount', qty), h('label', null, `Paid ${s.settings.currency}`, cost)))), h('p', { class: 'hint' }, 'Set an amount to 0 if you skipped it. Your regular price stays the same.')], saveText: 'Add to stock',
    save() { const r = store.boughtAtStore(rows.map(({ p, qty, cost }) => ({ ingredientId: p.ing.id, qty: read(qty, p.ing.name, { blank: 0 }), cost: read(cost, `${p.ing.name}, paid`, { blank: 0 }) })), where.value); if (!r.ok) stop(r.error); toast('Added to stock', true); } });
}
