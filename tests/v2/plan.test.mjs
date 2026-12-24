// Dates and amounts worked out by hand. Dec 24 2026 is a Thursday.
import test from 'node:test';
import assert from 'node:assert/strict';
import { usage, nextDelivery, itemPlan, allPlans, emergencies, orderGuide, week, useFirst, priceMoves, usedBy, lastWeek, addDays, daysBetween, dayOf } from '../../v2/js/plan.js';
import { emptyState, createStore, validateState, KEY } from '../../v2/js/store.js';
import { sampleState } from '../../v2/js/sample.js';
import { FakeStorage, near } from '../helpers.mjs';

const now = new Date(2026, 11, 24, 10, 0); // Thursday 10:00
const at = (n, h = 9) => new Date(2026, 11, 24 + n, h).toISOString();
const ing = (o = {}) => ({ id: 'beef', name: 'Ground beef', unit: 'lb', packCost: 50, packQty: 10, onHand: 9, low: 0, bridgeQty: null, bridgeUnit: null, yieldPct: 100, countedAt: null, supplierId: 'sy', area: '', perDay: null, useBy: null, shelfDays: null, priceLog: [], ...o });
const sup = (o = {}) => ({ id: 'sy', name: 'Sysco', phone: '', email: '', deliveryDays: [1, 5], leadDays: 1, cutoff: '15:00', minOrder: 0, notes: '', ...o }); // Mondays and Fridays
const kitchen = (o = {}) => ({ ...emptyState(), suppliers: [sup()], ...o });

test('calendar days survive month ends and clock changes', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02'); assert.equal(daysBetween('2026-03-07', '2026-03-09'), 2); assert.equal(daysBetween('2026-10-31', '2026-11-02'), 2); assert.equal(dayOf(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});
test('next truck: before the cutoff you make tomorrow, after it you wait', () => {
  // Friday truck closes Thursday 15:00.
  let n = nextDelivery(sup(), now); assert.equal(n.arrives, '2026-12-25'); assert.equal(n.following, '2026-12-28'); assert.equal(+n.orderBy, +new Date(2026, 11, 24, 15));
  n = nextDelivery(sup(), new Date(2026, 11, 24, 15, 1)); assert.equal(n.arrives, '2026-12-28'); assert.equal(n.following, '2027-01-01'); assert.equal(+n.orderBy, +new Date(2026, 11, 27, 15));
});
test('next truck: no fixed days means lead time from today', () => {
  assert.equal(nextDelivery(sup({ deliveryDays: [], leadDays: 3 }), now).arrives, '2026-12-27'); // Thu + 3
  assert.equal(nextDelivery(sup({ deliveryDays: [], leadDays: 3, cutoff: '09:00' }), now).arrives, '2026-12-28'); // missed today
  assert.equal(nextDelivery(null, now), null);
});
test('pace from two counts and a delivery: (20 + 30 - 15) / 5 days = 7 a day', () => {
  const log = [{ type: 'count', ingredientId: 'beef', after: 20, unit: 'lb', at: at(-6) }, { type: 'receive', ingredientId: 'beef', qty: 30, unit: 'lb', at: at(-4) }, { type: 'count', ingredientId: 'beef', after: 15, unit: 'lb', at: at(-1) }];
  const u = usage(ing(), log, now); near(u.perDay, 7); assert.equal(u.from, 'counts');
  assert.equal(usage(ing({ perDay: 4 }), log, now).perDay, 4); assert.equal(usage(ing({ unit: 'kg' }), log, now).from, null);
});
test('pace from sales when there are no counts: 12 lb over 3 days = 4 a day', () => {
  const s = (n, q) => ({ type: 'sale', at: at(n), used: { beef: q }, dishes: [] });
  const u = usage(ing(), [s(-3, 5), s(-1, 7)], now); near(u.perDay, 4); assert.equal(u.from, 'sales');
  assert.equal(usage(ing(), [s(-1, 7)], now).from, null); // one day is not a pattern
});
test('runs out before the truck: 9 lb at 7 a day is gone Friday, truck Monday', () => {
  const late = new Date(2026, 11, 24, 16); // cutoff missed, next truck Monday the 28th
  const p = itemPlan(ing({ perDay: 7 }), kitchen(), late);
  assert.equal(p.runsOut, '2026-12-25'); assert.equal(p.arrival, '2026-12-28'); assert.equal(p.status, 'gap');
  assert.equal(p.bridge, 19); // 4 days x 7 = 28, less 9 on hand
  // following truck is Friday Jan 1, 8 days out: 56 - 9 = 47 lb = 5 packs of 10
  near(p.need, 47); assert.equal(p.packs, 5);
});
test('an order on the way closes the gap', () => {
  const o = { id: 'o', status: 'sent', arrives: '2026-12-25', lines: [{ ingredientId: 'beef', packs: 5, packQty: 10, unit: 'lb' }] };
  const p = itemPlan(ing({ perDay: 7 }), kitchen({ orders: [o] }), new Date(2026, 11, 24, 16));
  assert.equal(p.onOrder, 50); assert.equal(p.status, 'coming'); assert.equal(p.need, 0); // 59 - 56 = 3 left
  const lateTruck = itemPlan(ing({ perDay: 7, onHand: 3 }), kitchen({ orders: [{ ...o, arrives: '2026-12-23' }] }), now);
  assert.equal(lateTruck.late, true); assert.equal(lateTruck.status, 'gap'); // gone today, truck tomorrow at best
});
test('with no pace known it falls back to the low number', () => {
  const p = itemPlan(ing({ onHand: 8, low: 10 }), kitchen(), now); assert.equal(p.status, 'order'); assert.equal(p.need, 12); assert.equal(p.packs, 2); assert.equal(p.runsOut, null);
  assert.equal(itemPlan(ing({ onHand: 11, low: 10 }), kitchen(), now).status, 'ok');
  assert.equal(itemPlan(ing({ onHand: 0, low: 10 }), kitchen(), now).bridge, 10);
  assert.equal(itemPlan(ing({ onHand: 0 }), kitchen(), now).status, 'ok'); // not tracked, no nagging
  assert.equal(itemPlan(ing({ onHand: 2, perDay: 3, supplierId: null }), kitchen(), now).status, 'gap');
});
test('guide, week and use-first', () => {
  const s = kitchen({ suppliers: [sup(), sup({ id: 'us', name: 'US Foods', deliveryDays: [2], cutoff: '12:00' })], ingredients: [ing({ perDay: 7, onHand: 5 }), ing({ id: 'egg', name: 'Eggs', onHand: 1, low: 4, supplierId: 'us', useBy: '2026-12-26' })] });
  const plans = allPlans(s, now); const guide = orderGuide(s, plans, now);
  assert.deepEqual(guide.map((g) => g.supplier.name), ['Sysco', 'US Foods']); // today 15:00 comes before Monday noon
  const w = week(s, plans, guide, now); assert.equal(w.length, 7); assert.equal(w[0].deadlines.length, 1); assert.equal(w[4].deadlines[0].supplier.name, 'US Foods');
  assert.deepEqual(emergencies(plans).map((p) => p.ing.name), ['Ground beef']); // 5 lb at 7 a day is gone today, truck tomorrow
  assert.deepEqual(useFirst(s.ingredients, now).map((x) => x.days), [2]);
});
test('price jump: $5.00 to $5.60 is 12%', () => {
  const s = kitchen({ ingredients: [ing({ priceLog: [{ at: at(-20), cost: 5 }, { at: at(-2), cost: 5.6 }] })], recipes: [{ id: 'r', name: 'Burger', portions: 1, menuPrice: 1, lines: [{ ingredientId: 'beef', qty: 1, unit: 'lb' }] }] });
  const [m] = priceMoves(s, now); near(m.change, 12); assert.equal(m.dishes.length, 1);
});
test('selling takes stock with trim: 10 burgers x 8 oz at 80% = 6.25 lb', () => {
  near(usedBy({ portions: 1, lines: [{ ingredientId: 'beef', qty: 8, unit: 'oz' }] }, 10, [ing({ yieldPct: 80 })]).beef, 6.25);
});

/* ---------- saving ---------- */
const fresh = () => { let t = +now; const storage = new FakeStorage(); const store = createStore(storage, () => new Date(t += 1000)); return { storage, store, skip: (h) => { t += h * 36e5; } }; };
test('order, receive with a new price, waste, sales, undo', () => {
  const { store } = fresh(); const ok = (r) => { assert.ok(r.ok, r.error); return r; };
  const sid = ok(store.upsertSupplier({ name: 'Sysco', deliveryDays: [5], leadDays: 1 })).id;
  const id = ok(store.upsertIngredient({ name: 'Beef', unit: 'lb', packCost: 50, packQty: 10, onHand: 5, low: 10, supplierId: sid, shelfDays: 4 })).id;
  ok(store.placeOrder({ supplierId: sid, arrives: '2026-12-25', lines: [{ ingredientId: id, packs: 3 }] }));
  const o = store.getState().orders[0]; ok(store.receiveOrder(o.id, [{ packs: 2, packCost: 56 }])); // one pack short, price up
  let g = store.getState().ingredients[0]; assert.equal(g.onHand, 25); assert.equal(g.packCost, 56); assert.deepEqual(g.priceLog.map((p) => p.cost), [5, 5.6]); assert.equal(g.useBy, '2026-12-28');
  assert.equal(store.receiveOrder(o.id, [{ packs: 2, packCost: 56 }]).ok, false); // not twice
  ok(store.logWaste({ ingredientId: id, qty: 16, unit: 'oz', reason: 'Dropped' })); g = store.getState(); assert.equal(g.ingredients[0].onHand, 24); near(g.log.at(-1).cost, 5.6);
  const r = ok(store.upsertRecipe({ name: 'Burger', portions: 1, menuPrice: 14, lines: [{ ingredientId: id, qty: 8, unit: 'oz' }] })).id;
  ok(store.logSales({ [r]: 10 })); g = store.getState(); assert.equal(g.ingredients[0].onHand, 19); near(g.log.at(-1).revenue, 140); near(g.log.at(-1).cost, 28); // 5 lb x 5.60
  near(lastWeek(g, new Date(+now + 36e5)).pct, 20); assert.equal(lastWeek(g, new Date(+now + 36e5)).bought, 112);
  assert.ok(store.canUndo()); ok(store.undo()); assert.equal(store.getState().ingredients[0].onHand, 24); assert.equal(store.canUndo(), false);
  ok(store.boughtAtStore([{ ingredientId: id, qty: 6, cost: 40 }], 'Gordon')); g = store.getState().ingredients[0]; assert.equal(g.onHand, 30); assert.equal(g.packCost, 56); // regular price kept
});
test('bad input is refused and nothing changes', () => {
  const { store, storage } = fresh(); store.upsertIngredient({ name: 'Beef', unit: 'lb', packCost: 1, packQty: 1, onHand: 5, low: 1 }); const raw = storage.getItem(KEY); const id = store.getState().ingredients[0].id;
  for (const r of [store.upsertIngredient({ name: 'beef ', unit: 'lb' }), store.upsertIngredient({ name: 'X', unit: 'nope' }), store.setCounts({ [id]: -1 }), store.logWaste({ ingredientId: id, qty: 1, unit: 'cup' }), store.logSales({}), store.placeOrder({ supplierId: null, arrives: 'soon', lines: [{ ingredientId: id, packs: 1 }] }), store.importJSON('{"a":1}'), store.importJSON('nope')]) { assert.equal(r.ok, false); assert.ok(r.error.length > 5); }
  assert.equal(storage.getItem(KEY), raw);
  storage.failWrites = true; assert.equal(store.setCounts({ [id]: 1 }).ok, false); assert.equal(store.getState().ingredients[0].onHand, 5);
});
test('version 1 data comes over and version 1 is left alone', async () => {
  const { sampleState: old } = await import('../../js/sample.js'); const { storage, store } = fresh(); const raw = JSON.stringify(old()); storage.setItem('kitchen-stock-v1', raw);
  const s = store.readV1(); assert.equal(s.ingredients.length, 12); assert.ok(store.importJSON(raw).ok); assert.equal(store.getState().recipes.length, 3); assert.equal(storage.getItem('kitchen-stock-v1'), raw);
  assert.ok(store.undoImport().ok); assert.equal(store.getState().ingredients.length, 0);
});
test('backup round trip, damaged data kept, sample is valid on every weekday', () => {
  const { store, storage } = fresh(); assert.ok(store.replaceAll(sampleState(now)).ok); const a = store.getState(); const text = store.exportJSON();
  assert.ok(store.replaceAll(emptyState()).ok); assert.ok(store.importJSON(text).ok); const b = store.getState(); delete a.savedAt; delete b.savedAt; assert.deepEqual(a, b);
  storage.setItem(KEY, '{bad'); assert.equal(store.load().ok, false); assert.equal(storage.getItem(KEY + '-damaged'), '{bad');
  for (let n = 0; n < 7; n += 1) for (const h of [0, 12, 23]) { const t = new Date(2026, 11, 20 + n, h); const s = validateState(sampleState(t)); assert.ok(s.ok, s.error); const p = allPlans(s.state, t); assert.ok(emergencies(p).length >= 1, `day ${n} hour ${h}`); }
});
