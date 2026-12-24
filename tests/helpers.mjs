import assert from 'node:assert/strict';

/** Equal apart from floating point dust. */
export function near(actual, expected, tol = 1e-6) {
  assert.equal(typeof actual, 'number', `wanted about ${expected}, got ${actual}`);
  assert.ok(Math.abs(actual - expected) <= tol, `wanted about ${expected}, got ${actual}`);
}

export function ing(over = {}) {
  return {
    id: 'x', name: 'Thing', unit: 'lb', packCost: 1, packQty: 1, onHand: 0, low: 0,
    bridgeQty: null, bridgeUnit: null, yieldPct: 100, countedAt: null, ...over,
  };
}

// $40 / 50 lb = $0.80 per lb. 1 lb = 3.6 cups.
export const flour = () => ing({ id: 'flour', name: 'Flour', packCost: 40, packQty: 50, onHand: 12, low: 20, bridgeQty: 3.6, bridgeUnit: 'cup' });
// $15 / 50 onions = $0.30 each. 1 onion = 8 oz. 80% left after peeling.
export const onion = () => ing({ id: 'onion', name: 'Onions', unit: 'each', packCost: 15, packQty: 50, onHand: 50, low: 50, bridgeQty: 8, bridgeUnit: 'oz', yieldPct: 80 });
// $36 for 1 case. 1 case = 6 #10 cans.
export const tomato = () => ing({ id: 'tomato', name: 'Canned tomatoes', unit: 'case', packCost: 36, packQty: 1, onHand: 0.5, low: 2, bridgeQty: 6, bridgeUnit: 'can' });
// $4.80 per gallon.
export const milk = () => ing({ id: 'milk', name: 'Milk', unit: 'gal', packCost: 4.8, packQty: 1, onHand: 6, low: 2 });

export class FakeStorage {
  constructor(seed = {}) { this.map = new Map(Object.entries(seed)); this.failWrites = false; this.failReads = false; }
  getItem(k) { if (this.failReads) throw new Error('SecurityError'); return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) {
    if (this.failWrites) { const e = new Error('full'); e.name = 'QuotaExceededError'; throw e; }
    this.map.set(k, String(v));
  }
  removeItem(k) { this.map.delete(k); }
}
