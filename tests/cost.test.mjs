import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unitCost, lineCost, recipeCost, isLow, shoppingList, stockValue, money, pct, parseNum } from '../js/cost.js';
import { near, ing, flour, onion, tomato, milk } from './helpers.mjs';

const line = (ingredientId, qty, unit) => ({ ingredientId, qty, unit });
const recipe = (lines, over = {}) => ({ id: 'r', name: 'Dish', portions: 1, menuPrice: 0, lines, ...over });
const pantry = () => [flour(), onion(), tomato(), milk()];

test('unit cost: $40 for 50 lb is $0.80 a lb', () => near(unitCost(flour()), 0.8));
test('unit cost: free is 0, not missing', () => assert.equal(unitCost(ing({ packCost: 0 })), 0));
test('unit cost: bad pack size or cost is null', () => {
  for (const packQty of [0, -5, NaN, null, undefined]) assert.equal(unitCost(ing({ packQty })), null);
  for (const packCost of [-1, NaN, null, undefined]) assert.equal(unitCost(ing({ packCost })), null);
});

test('8 oz of flour is $0.40', () => near(lineCost(flour(), line('flour', 8, 'oz')), 0.4)); // 0.5 lb * 0.80
test('1.8 cups of flour is $0.40', () => near(lineCost(flour(), line('flour', 1.8, 'cup')), 0.4)); // 1.8/3.6 lb * 0.80
test('1 cup of $4.80 milk is $0.30', () => near(lineCost(milk(), line('milk', 1, 'cup')), 0.3)); // 4.80/16
test('2 cans from a $36 case of 6 is $12', () => near(lineCost(tomato(), line('tomato', 2, 'can')), 12)); // 36*2/6
test('case bridged to ounces: 51 oz from 6 x 102 oz cans is $3', () => {
  // 6*102 = 612 oz a case; 51/612 = 1/12 case; 36/12 = 3
  near(lineCost(tomato2(), line('t', 51, 'oz')), 3);
});
const tomato2 = () => ing({ id: 't', unit: 'case', packCost: 36, packQty: 1, bridgeQty: 612, bridgeUnit: 'oz' });
test('12 oz of peeled onion at 80% yield is $0.5625', () => {
  near(lineCost(onion(), line('onion', 12, 'oz')), 0.5625); // 1.5 onions * 0.30 = 0.45; 0.45/0.8
});
test('6 oz trimmed chicken at 75% yield is $1.125', () => {
  // $90/40 lb = 2.25/lb; 0.375 lb = 0.84375; /0.75 = 1.125
  near(lineCost(ing({ packCost: 90, packQty: 40, yieldPct: 75 }), line('x', 6, 'oz')), 1.125);
});
test('line cost is null when it cannot be known', () => {
  assert.equal(lineCost(undefined, line('x', 1, 'lb')), null);
  assert.equal(lineCost(null, line('x', 1, 'lb')), null);
  assert.equal(lineCost(ing(), null), null);
  assert.equal(lineCost(ing(), line('x', 1, 'cup')), null);
  assert.equal(lineCost(ing({ packQty: 0 }), line('x', 1, 'lb')), null);
  for (const q of [NaN, Infinity, null, 'two']) assert.equal(lineCost(ing(), line('x', q, 'lb')), null);
  for (const yieldPct of [0, -10, NaN]) assert.equal(lineCost(ing({ yieldPct }), line('x', 1, 'lb')), null);
});

test('full recipe: cost, percent, profit and suggested price', () => {
  // flour 5 lb = 4.00; onion 12 oz = 0.5625; milk 2 qt = 0.5 gal = 2.40; total 6.9625
  // /10 = 0.69625 each; /2.785 = 25%; profit 2.785-0.69625 = 2.08875; at 30%: 0.69625/0.3 = 2.3208333
  const c = recipeCost(recipe([line('flour', 5, 'lb'), line('onion', 12, 'oz'), line('milk', 2, 'qt')], { portions: 10, menuPrice: 2.785 }), pantry());
  near(c.total, 6.9625); near(c.perPortion, 0.69625); near(c.foodCostPct, 25); near(c.profit, 2.08875);
  near(c.suggestedPrice(30), 2.3208333333);
  assert.equal(c.complete, true); assert.deepEqual(c.problems, []);
});
test('selling below cost: over 100% and negative profit', () => {
  // 2 cans = $12 on a $10 dish: 120%, -$2
  const c = recipeCost(recipe([line('tomato', 2, 'can')], { menuPrice: 10 }), pantry());
  near(c.foodCostPct, 120); near(c.profit, -2);
});
test('no menu price: cost shown, no percent', () => {
  const c = recipeCost(recipe([line('flour', 1, 'lb')]), pantry());
  near(c.perPortion, 0.8); assert.equal(c.foodCostPct, null); assert.equal(c.profit, null);
  near(c.suggestedPrice(40), 2); // 0.80/0.4
});
test('a broken line hides the percent instead of understating it', () => {
  const list = [...pantry(), ing({ id: 'nocost', packQty: 0 })];
  const c = recipeCost(recipe([line('flour', 1, 'lb'), line('gone', 1, 'lb'), line('milk', 1, 'lb'), line('nocost', 1, 'lb')], { portions: 2, menuPrice: 5 }), list);
  near(c.total, 0.8); near(c.perPortion, 0.4);
  assert.deepEqual(c.problems.map(({ index, reason }) => ({ index, reason })), [{ index: 1, reason: 'missing' }, { index: 2, reason: 'unit' }, { index: 3, reason: 'cost' }]);
  assert.equal(c.complete, false); assert.equal(c.foodCostPct, null); assert.equal(c.profit, null); assert.equal(c.suggestedPrice(30), null);
});
test('empty recipe is not complete', () => {
  const c = recipeCost(recipe([], { menuPrice: 5 }), pantry());
  assert.equal(c.total, 0); assert.equal(c.complete, false); assert.equal(c.foodCostPct, null); assert.equal(c.suggestedPrice(30), null);
});
test('zero portions gives no per-dish numbers', () => {
  for (const portions of [0, -1, NaN, null]) {
    const c = recipeCost(recipe([line('flour', 1, 'lb')], { portions, menuPrice: 5 }), pantry());
    near(c.total, 0.8);
    assert.equal(c.perPortion, null); assert.equal(c.foodCostPct, null); assert.equal(c.profit, null); assert.equal(c.suggestedPrice(30), null);
  }
});
test('silly target percent gives no suggested price', () => {
  const c = recipeCost(recipe([line('flour', 1, 'lb')]), pantry());
  for (const t of [0, -5, NaN, undefined]) assert.equal(c.suggestedPrice(t), null);
});
test('garbage never throws', () => {
  for (const [r, i] of [[null, null], [{}, []], [{ lines: [null] }, [null]], [undefined, undefined]]) {
    const c = recipeCost(r, i); assert.equal(c.complete, false); assert.ok(Number.isFinite(c.total));
  }
  assert.equal(unitCost(null), null); assert.equal(isLow(null), false);
  assert.deepEqual(shoppingList(null), []); assert.equal(stockValue(null), 0);
});

test('low stock: at or under the level counts, level 0 is off', () => {
  assert.equal(isLow(ing({ low: 5, onHand: 5 })), true);
  assert.equal(isLow(ing({ low: 5, onHand: 5.01 })), false);
  assert.equal(isLow(ing({ low: 0, onHand: 0 })), false);
});
test('shopping list: need, packs and cost', () => {
  const list = shoppingList(pantry());
  assert.deepEqual(list.map((r) => r.ingredient.name), ['Canned tomatoes', 'Flour', 'Onions']); // milk 6 > 2
  const [t, f, o] = list;
  near(t.need, 3.5); assert.equal(t.packs, 4); near(t.estCost, 144); // 2*2-0.5; round up; 4*36
  near(f.need, 28); assert.equal(f.packs, 1); near(f.estCost, 40); // 2*20-12
  near(o.need, 50); assert.equal(o.packs, 1); near(o.estCost, 15); // exactly one 50 pack
});
test('shopping list: float dust does not buy an extra pack', () => {
  // need 0.4-0.1 = 0.30000000000000004, pack 0.1 is 3 packs, not 4
  assert.equal(shoppingList([ing({ low: 0.2, onHand: 0.1, packQty: 0.1 })])[0].packs, 3);
});
test('shopping list: unknown pack shows need without a cost', () => {
  const [r] = shoppingList([ing({ low: 4, onHand: 1, packQty: 0 })]);
  near(r.need, 7); assert.equal(r.packs, null); assert.equal(r.estCost, null);
});
test('shopping list sorts by name whatever the case, and leaves input alone', () => {
  const a = [ing({ name: 'butter', low: 1 }), ing({ name: 'Zucchini', low: 1 }), ing({ name: 'Apples', low: 1 })];
  assert.deepEqual(shoppingList(a).map((r) => r.ingredient.name), ['Apples', 'butter', 'Zucchini']);
  assert.equal(a[0].name, 'butter');
});
test('stock value skips items with no cost', () => {
  // flour 12*0.80=9.60, onions 50*0.30=15, tomatoes 0.5*36=18, milk 6*4.80=28.80: 71.40
  near(stockValue([...pantry(), ing({ packQty: 0, onHand: 9 })]), 71.4);
});

test('money', () => {
  assert.equal(money(1234.5), '$1,234.50'); assert.equal(money(-1), '-$1.00'); assert.equal(money(0), '$0.00');
  assert.equal(money(1234567.891), '$1,234,567.89'); assert.equal(money(2, '€'), '€2.00');
  for (const n of [null, undefined, NaN, Infinity]) assert.equal(money(n), '–');
});
test('pct', () => {
  assert.equal(pct(31.4), '31.4%'); assert.equal(pct(31.44), '31.4%'); assert.equal(pct(25), '25.0%');
  for (const n of [null, undefined, NaN]) assert.equal(pct(n), '–');
});

test('parseNum reads what a cook types', () => {
  const ok = { '3': 3, ' 3 ': 3, '0': 0, '1,234.5': 1234.5, '1,234': 1234, '1,234,567': 1234567, '1/2': 0.5, '1 1/2': 1.5, '.5': 0.5, '1,5': 1.5, '1,25': 1.25, '12.75': 12.75, '3/4': 0.75 };
  for (const [s, n] of Object.entries(ok)) { const v = parseNum(s); assert.equal(v, n, `"${s}" gave ${v}`); }
});
test('parseNum refuses junk instead of guessing', () => {
  for (const s of ['', '   ', '-3', '-1/2', 'abc', '3 lb', '1/0', '1.2.3', '1/', '/2', 'NaN', 'Infinity', '0x10', '.', ',', '$5', null, undefined]) assert.equal(parseNum(s), null, `"${s}"`);
});
