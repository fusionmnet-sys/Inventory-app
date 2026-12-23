import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UNITS, getUnit, convert, convertFor, unitsFor } from '../js/units.js';
import { near, ing, flour, onion, tomato } from './helpers.mjs';

test('weight: 8 oz is half a pound', () => near(convert(8, 'oz', 'lb'), 0.5)); // 8/16
test('weight: 2.5 lb is 40 oz', () => near(convert(2.5, 'lb', 'oz'), 40)); // 2.5*16
test('weight: 1 kg is 2.20462 lb', () => near(convert(1, 'kg', 'lb'), 2.2046226, 1e-6)); // 1000/453.59237
test('weight: 1 lb is 453.59237 g', () => near(convert(1, 'lb', 'g'), 453.59237));

test('volume: US kitchen ladder', () => {
  near(convert(3, 'tsp', 'tbsp'), 1);
  near(convert(2, 'tbsp', 'floz'), 1);
  near(convert(16, 'tbsp', 'cup'), 1);
  near(convert(8, 'floz', 'cup'), 1);
  near(convert(2, 'cup', 'pt'), 1);
  near(convert(2, 'pt', 'qt'), 1);
  near(convert(4, 'qt', 'gal'), 1);
  near(convert(1, 'gal', 'floz'), 128); // 4 qt * 32
});
test('volume: metric', () => {
  near(convert(1.5, 'l', 'ml'), 1500);
  near(convert(1, 'gal', 'l'), 3.785411784);
});
test('count: 2.5 dozen eggs is 30, 6 eggs is half a dozen', () => {
  near(convert(2.5, 'dozen', 'each'), 30);
  near(convert(6, 'each', 'dozen'), 0.5);
});
test('zero converts to zero', () => assert.equal(convert(0, 'lb', 'oz'), 0));

test('weight ounces and fluid ounces never mix', () => {
  assert.equal(convert(1, 'oz', 'floz'), null);
  assert.equal(convert(1, 'lb', 'cup'), null);
  assert.equal(convert(1, 'each', 'g'), null);
});
test('pack units only convert to themselves', () => {
  const packs = ['case', 'bag', 'box', 'can', 'bottle', 'bunch'];
  for (const a of packs) for (const b of [...packs, 'each']) {
    if (a === b) near(convert(3, a, b), 3); else assert.equal(convert(3, a, b), null, `${a} to ${b}`);
  }
});
test('bad input gives null', () => {
  assert.equal(convert(1, 'lb', 'nope'), null);
  assert.equal(convert(1, 'nope', 'nope'), null);
  assert.equal(convert(1, 'constructor', 'constructor'), null);
  assert.equal(convert(NaN, 'lb', 'oz'), null);
  assert.equal(convert(Infinity, 'lb', 'oz'), null);
  assert.equal(convert(undefined, 'lb', 'oz'), null);
  assert.equal(getUnit('nope'), undefined);
});

test('bridge: 12 oz of onion is 1.5 onions, and back', () => {
  near(convertFor(onion(), 12, 'oz', 'each'), 1.5); // 12/8
  near(convertFor(onion(), 1.5, 'each', 'oz'), 12);
});
test('bridge: works through other units of the same kind', () => {
  near(convertFor(onion(), 1, 'lb', 'each'), 2); // 16 oz / 8
  near(convertFor(onion(), 1, 'dozen', 'lb'), 6); // 12*8 = 96 oz = 6 lb
});
test('bridge: flour 1 lb = 3.6 cups', () => {
  near(convertFor(flour(), 1.8, 'cup', 'lb'), 0.5); // 1.8/3.6
  near(convertFor(flour(), 1.8, 'cup', 'oz'), 8);
  near(convertFor(flour(), 1, 'qt', 'lb'), 4 / 3.6); // 4 cups / 3.6
});
test('bridge: case of 6 cans', () => {
  near(convertFor(tomato(), 2, 'can', 'case'), 1 / 3); // 2/6
  near(convertFor(tomato(), 1.5, 'case', 'can'), 9);
});
test('direct conversion wins over the bridge', () => near(convertFor(flour(), 8, 'oz', 'lb'), 0.5));
test('no bridge or a broken bridge gives null', () => {
  assert.equal(convertFor(ing(), 1, 'cup', 'lb'), null);
  for (const bridgeQty of [0, -1, NaN, null]) assert.equal(convertFor(ing({ bridgeQty, bridgeUnit: 'cup' }), 1, 'cup', 'lb'), null);
  assert.equal(convertFor(onion(), 1, 'cup', 'each'), null); // no volume bridge
  assert.equal(convertFor(undefined, 1, 'cup', 'lb'), null);
});

test('unitsFor lists own family plus bridge family in UNITS order', () => {
  const ids = (i) => unitsFor(i).map((u) => u.id);
  assert.deepEqual(ids(ing()), ['g', 'kg', 'oz', 'lb']);
  assert.deepEqual(ids(onion()), ['g', 'kg', 'oz', 'lb', 'each', 'dozen']);
  assert.deepEqual(ids(tomato()), ['case', 'can']);
  assert.deepEqual(ids(flour()), ['g', 'kg', 'oz', 'lb', 'ml', 'l', 'tsp', 'tbsp', 'floz', 'cup', 'pt', 'qt', 'gal']);
});
test('every unit is complete and unique', () => {
  assert.equal(new Set(UNITS.map((u) => u.id)).size, 21); // 4 weight + 9 volume + 2 count + 6 pack
  for (const u of UNITS) { assert.ok(u.label && u.family && u.toBase > 0); assert.equal(getUnit(u.id), u); }
  assert.equal(getUnit('floz').label, 'fl oz');
});
