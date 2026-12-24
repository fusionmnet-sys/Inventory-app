import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KEY, emptyState, validateState, createStore } from '../js/store.js';
import { sampleState } from '../js/sample.js';
import { recipeCost, isLow, unitCost } from '../js/cost.js';
import { convertFor } from '../js/units.js';
import { FakeStorage, flour, onion, tomato, milk } from './helpers.mjs';

const clone = (x) => JSON.parse(JSON.stringify(x));
const dough = () => ({ id: 'dough', name: 'Dough', portions: 10, menuPrice: 3, lines: [{ ingredientId: 'flour', qty: 5, unit: 'lb' }] });
const kitchen = () => ({ ...emptyState(), savedAt: '2026-01-05T10:00:00.000Z', ingredients: [flour(), onion(), tomato(), milk()], recipes: [dough()] });
const data = (s) => { const { savedAt, ...rest } = clone(s); return rest; };
function setup(seed) {
  const storage = new FakeStorage(seed ? { [KEY]: JSON.stringify(seed) } : {});
  const store = createStore(storage);
  return { storage, store, loaded: store.load() };
}
const bad = (r) => { assert.equal(r.ok, false); assert.equal(typeof r.error, 'string'); assert.ok(r.error.length > 3); };
const good = (r) => assert.equal(r.ok, true, r.error);
const { id: _f, ...newFlour } = flour();

test('key and empty state match the plan', () => {
  assert.equal(KEY, 'kitchen-stock-v1');
  const e = emptyState();
  assert.equal(e.app, 'kitchen-stock'); assert.equal(e.version, 1);
  assert.deepEqual(e.settings, { currency: '$', targetPct: 30 });
  assert.deepEqual([e.ingredients, e.recipes], [[], []]);
});
test('first run loads clean', () => { const { loaded, store } = setup(); good(loaded); assert.equal(store.getState().ingredients.length, 0); });

test('add, edit, delete and reload an ingredient', () => {
  const { storage, store } = setup();
  const r = store.upsertIngredient(newFlour); good(r); assert.ok(r.id);
  good(store.upsertIngredient({ ...newFlour, id: r.id, packCost: 45 }));
  const again = createStore(storage); good(again.load());
  assert.equal(again.getState().ingredients.length, 1); assert.equal(again.getState().ingredients[0].packCost, 45);
  good(again.deleteIngredient(r.id)); assert.equal(again.getState().ingredients.length, 0);
});
test('duplicate names refused, saving under own name allowed', () => {
  const { store } = setup(kitchen());
  bad(store.upsertIngredient({ ...newFlour, name: '  fLOUR ' }));
  bad(store.upsertIngredient({ ...onion(), name: 'flour' }));
  good(store.upsertIngredient(flour()));
  assert.equal(store.getState().ingredients.length, 4);
});
test('bad ingredients are refused and nothing changes', () => {
  const { store } = setup(kitchen()); const before = data(store.getState());
  for (const over of [{ name: '' }, { name: '  ' }, { packCost: -1 }, { onHand: -1 }, { low: NaN }, { packCost: '40' }, { unit: 'blob' }, { yieldPct: 0 }, { yieldPct: 101 }, { bridgeQty: -2 }, { bridgeUnit: 'blob' }]) {
    const r = store.upsertIngredient({ ...newFlour, name: 'New thing', ...over });
    assert.equal(r.ok, false, `accepted ${JSON.stringify(over)}`);
  }
  assert.deepEqual(data(store.getState()), before);
});
test('recipes: add, edit, refuse bad, delete', () => {
  const { store } = setup(kitchen());
  const { id, ...fresh } = dough();
  const r = store.upsertRecipe({ ...fresh, name: 'Pizza' }); good(r); assert.ok(r.id);
  good(store.upsertRecipe({ ...fresh, id: r.id, name: 'Pizza', menuPrice: 9 }));
  assert.equal(store.getState().recipes.find((x) => x.id === r.id).menuPrice, 9);
  bad(store.upsertRecipe({ ...fresh, name: '' }));
  bad(store.upsertRecipe({ ...fresh, name: 'Z', menuPrice: -1 }));
  bad(store.upsertRecipe({ ...fresh, name: 'Z', lines: [{ ingredientId: 'flour', qty: -1, unit: 'lb' }] }));
  good(store.deleteRecipe(r.id)); assert.equal(store.getState().recipes.length, 1);
});
test('deleting an ingredient never silently rewrites a recipe', () => {
  const { storage, store } = setup(kitchen()); good(store.deleteIngredient('flour'));
  const again = createStore(storage); good(again.load());
  assert.equal(again.getState().recipes[0].lines.length, 1);
  const c = recipeCost(again.getState().recipes[0], again.getState().ingredients);
  assert.equal(c.problems[0].reason, 'missing'); assert.equal(c.foodCostPct, null);
});
test('counts change only the items counted, and 0 is a real count', () => {
  const { store } = setup(kitchen()); good(store.setCounts({ flour: 0, milk: 2.5 }));
  const get = (id) => store.getState().ingredients.find((i) => i.id === id);
  assert.equal(get('flour').onHand, 0); assert.ok(!Number.isNaN(Date.parse(get('flour').countedAt)));
  assert.equal(get('milk').onHand, 2.5); assert.equal(get('onion').onHand, 50); assert.equal(get('onion').countedAt, null);
});
test('one bad count saves none', () => {
  const { store } = setup(kitchen()); const before = data(store.getState());
  bad(store.setCounts({ milk: 1, flour: -1 })); bad(store.setCounts({ milk: 1, flour: NaN }));
  assert.deepEqual(data(store.getState()), before);
});
test('settings save and bad ones are refused', () => {
  const { store } = setup(kitchen()); good(store.updateSettings({ targetPct: 28 }));
  assert.deepEqual(store.getState().settings, { currency: '$', targetPct: 28 });
  bad(store.updateSettings({ targetPct: -1 })); assert.equal(store.getState().settings.targetPct, 28);
});
test('getState is a copy', () => {
  const { store } = setup(kitchen()); store.getState().ingredients[0].name = 'Hacked';
  assert.equal(store.getState().ingredients[0].name, 'Flour');
});
test('subscribe and unsubscribe', () => {
  const { store } = setup(); let n = 0; const off = store.subscribe(() => { n += 1; });
  good(store.upsertIngredient(newFlour)); assert.ok(n >= 1); const seen = n;
  off(); good(store.upsertIngredient({ ...newFlour, name: 'Rye' })); assert.equal(n, seen);
});
test('two open tabs do not wipe each other', () => {
  const { storage, store: a } = setup(); const b = createStore(storage); b.load();
  good(a.upsertIngredient({ ...newFlour, name: 'Salt' })); good(b.upsertIngredient({ ...newFlour, name: 'Pepper' }));
  const c = createStore(storage); c.load();
  assert.deepEqual(c.getState().ingredients.map((i) => i.name).sort(), ['Pepper', 'Salt']);
});

test('backup round trip gives back the same kitchen', () => {
  const { store } = setup(kitchen()); const text = store.exportJSON();
  assert.equal(typeof text, 'string'); assert.equal(JSON.parse(text).app, 'kitchen-stock');
  const fresh = setup(); good(fresh.store.importJSON(text));
  assert.deepEqual(data(fresh.store.getState()), data(kitchen()));
  const again = createStore(fresh.storage); good(again.load());
  assert.deepEqual(data(again.getState()), data(kitchen()));
});
test('import can be undone', () => {
  const { storage, store } = setup(kitchen()); const other = { ...emptyState(), ingredients: [milk()] };
  good(store.importJSON(JSON.stringify(other)));
  assert.equal(store.getState().ingredients.length, 1);
  assert.deepEqual(data(JSON.parse(storage.getItem(`${KEY}-before-import`))), data(kitchen()));
  good(store.undoImport()); assert.deepEqual(data(store.getState()), data(kitchen()));
});
test('undo with nothing to undo is an error, not a wipe', () => {
  const { store } = setup(kitchen()); bad(store.undoImport()); assert.equal(store.getState().ingredients.length, 4);
});

const mutate = (fn) => { const s = clone(kitchen()); fn(s); return s; };
const badStates = {
  'other app': (s) => { s.app = 'todo'; }, 'newer version': (s) => { s.version = 2; },
  'ingredients not a list': (s) => { s.ingredients = {}; }, 'recipes missing': (s) => { delete s.recipes; },
  'blank name': (s) => { s.ingredients[0].name = ' '; }, 'number as name': (s) => { s.ingredients[0].name = 7; },
  'duplicate id': (s) => { s.ingredients[1].id = 'flour'; }, 'negative stock': (s) => { s.ingredients[0].onHand = -3; },
  'text as cost': (s) => { s.ingredients[0].packCost = 'forty'; }, 'null cost': (s) => { s.ingredients[0].packCost = null; },
  'unknown unit': (s) => { s.ingredients[0].unit = 'scoop'; }, 'null ingredient': (s) => { s.ingredients[0] = null; },
  'recipe lines not a list': (s) => { s.recipes[0].lines = 'x'; }, 'recipe line unit': (s) => { s.recipes[0].lines[0].unit = 'scoop'; },
  'negative line': (s) => { s.recipes[0].lines[0].qty = -1; },
};
for (const [name, fn] of Object.entries(badStates)) {
  test(`bad backup refused, data kept: ${name}`, () => {
    bad(validateState(mutate(fn)));
    const { store } = setup(kitchen()); bad(store.importJSON(JSON.stringify(mutate(fn))));
    assert.deepEqual(data(store.getState()), data(kitchen()));
  });
}
test('files that are not backups are refused', () => {
  const { store } = setup(kitchen());
  for (const t of ['', '{oops', 'null', '[]', '5', '"hi"', '{}', store.exportJSON().slice(0, -20)]) bad(store.importJSON(t));
  assert.deepEqual(data(store.getState()), data(kitchen()));
});
test('unknown fields are dropped, missing-ingredient lines are allowed', () => {
  const r = validateState(mutate((s) => { s.evil = 1; s.ingredients[0].evil = 1; s.recipes[0].lines[0].ingredientId = 'gone'; }));
  good(r); assert.equal('evil' in r.state, false); assert.equal('evil' in r.state.ingredients[0], false);
  assert.equal(r.state.recipes[0].lines[0].ingredientId, 'gone');
});

for (const [name, raw] of [['cut-off JSON', '{"app":"kitchen-st'], ['wrong shape', '{"app":"kitchen-stock","version":1,"ingredients":5}']]) {
  test(`damaged saved data is kept aside: ${name}`, () => {
    const storage = new FakeStorage({ [KEY]: raw }); const store = createStore(storage);
    bad(store.load()); assert.equal(storage.getItem(`${KEY}-corrupt`), raw); assert.equal(store.getState().ingredients.length, 0);
    good(store.upsertIngredient(newFlour)); // app still usable afterwards
    assert.equal(storage.getItem(`${KEY}-corrupt`), raw);
    const again = createStore(storage); good(again.load()); assert.equal(again.getState().ingredients.length, 1);
  });
}
test('damaged data is not lost when it cannot be set aside', () => {
  const storage = new FakeStorage({ [KEY]: '{bad' }); storage.failWrites = true;
  const store = createStore(storage); bad(store.load()); storage.failWrites = false;
  store.upsertIngredient(newFlour);
  assert.ok([...storage.map.values()].includes('{bad'), 'the damaged text was overwritten with no copy kept');
});
test('full storage: every change says so and keeps the old data', () => {
  const { storage, store } = setup(kitchen()); const raw = storage.getItem(KEY); storage.failWrites = true;
  const ops = {
    upsertIngredient: () => store.upsertIngredient({ ...newFlour, name: 'Rye' }), deleteIngredient: () => store.deleteIngredient('flour'),
    upsertRecipe: () => store.upsertRecipe({ ...dough(), menuPrice: 8 }), deleteRecipe: () => store.deleteRecipe('dough'),
    setCounts: () => store.setCounts({ flour: 1 }), updateSettings: () => store.updateSettings({ targetPct: 20 }),
    replaceAll: () => store.replaceAll(emptyState()), importJSON: () => store.importJSON(JSON.stringify(emptyState())),
  };
  for (const [name, op] of Object.entries(ops)) {
    const r = op(); assert.equal(r.ok, false, name); assert.ok(r.error, name);
    assert.deepEqual(data(store.getState()), data(kitchen()), name); assert.equal(storage.getItem(KEY), raw, name);
  }
  storage.failWrites = false; good(store.setCounts({ flour: 1 }));
});
test('blocked storage does not crash the app', () => {
  const storage = new FakeStorage(); storage.failReads = true; storage.failWrites = true;
  const store = createStore(storage); bad(store.load()); bad(store.upsertIngredient(newFlour));
});

test('sample kitchen is valid and costs out', () => {
  const s = sampleState(); good(validateState(s));
  assert.ok(s.ingredients.length >= 10); assert.equal(s.recipes.length, 3); assert.ok(s.ingredients.some(isLow));
  for (const i of s.ingredients) assert.ok(unitCost(i) > 0, i.name);
  for (const r of s.recipes) {
    const c = recipeCost(r, s.ingredients); assert.equal(c.complete, true, `${r.name}: ${JSON.stringify(c.problems)}`);
    // Loose sanity range only. Pasta by hand: 2.80+2.75+2.75+0.67+0.71+2.00 = 11.68, /8 = 1.46, /16 = 9.1%.
    assert.ok(c.foodCostPct > 5 && c.foodCostPct < 60, `${r.name} ${c.foodCostPct}`);
    // Independent sum: usable amount, back to raw, times pack price.
    const sum = r.lines.reduce((t, l) => { const i = s.ingredients.find((x) => x.id === l.ingredientId); return t + convertFor(i, l.qty, l.unit, i.unit) * i.packCost / i.packQty * 100 / i.yieldPct; }, 0);
    assert.ok(Math.abs(sum - c.total) < 1e-9);
  }
});
