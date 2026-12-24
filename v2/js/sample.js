// A made-up kitchen with a week of history, so every screen has something to show.
import { emptyState } from './store.js';
import { dayOf, addDays, toDate } from './plan.js';

export function sampleState(now = new Date()) {
  const today = dayOf(now); const wd = now.getDay(); const at = (n, h = 9) => { const d = toDate(addDays(today, n), `${String(h).padStart(2, '0')}:00`); return (d > now ? now : d).toISOString(); };
  const g = (id, name, unit, packCost, packQty, onHand, low, supplierId, area, more = {}) => ({ id: 's-' + id, name, unit, packCost, packQty, onHand, low, supplierId: 's-' + supplierId, area, bridgeQty: null, bridgeUnit: null, yieldPct: 100, countedAt: at(-1, 21), perDay: null, useBy: null, shelfDays: null, priceLog: [{ at: at(-20), cost: packCost / packQty }], ...more });
  const l = (id, qty, unit) => ({ ingredientId: 's-' + id, qty, unit });
  const s = emptyState();
  s.suppliers = [
    { id: 's-main', name: 'Main Street Foods', phone: '555-0142', email: 'orders@example.com', deliveryDays: [(wd + 2) % 7, (wd + 5) % 7], leadDays: 1, cutoff: '17:00', minOrder: 250, notes: 'Back door. Ring the bell.' },
    { id: 's-farm', name: 'Green Acre Produce', phone: '555-0177', email: '', deliveryDays: [(wd + 1) % 7, (wd + 3) % 7, (wd + 6) % 7], leadDays: 1, cutoff: '20:00', minOrder: 0, notes: '' },
  ];
  s.stores = [];
  s.ingredients = [
    g('beef', 'Ground beef', 'lb', 56, 10, 9, 10, 'main', 'Walk-in', { perDay: 7, shelfDays: 4, priceLog: [{ at: at(-20), cost: 5.2 }, { at: at(-3), cost: 5.6 }] }),
    g('cream', 'Heavy cream', 'qt', 66, 12, 5, 3, 'main', 'Walk-in', { perDay: 1.5, useBy: addDays(today, 2) }),
    g('cheddar', 'Cheddar', 'lb', 24, 5, 6, 2, 'main', 'Walk-in', { perDay: 0.8 }),
    g('parm', 'Parmesan, grated', 'lb', 45, 5, 4, 1, 'main', 'Walk-in', { perDay: 0.4, bridgeQty: 4.5, bridgeUnit: 'cup' }),
    g('egg', 'Eggs', 'dozen', 45, 15, 11, 4, 'main', 'Walk-in', { perDay: 1 }),
    g('romaine', 'Romaine', 'case', 36, 1, 1.2, 0.5, 'farm', 'Walk-in', { perDay: 0.4, bridgeQty: 24, bridgeUnit: 'each', yieldPct: 75, useBy: addDays(today, 3) }),
    g('onion', 'Yellow onions', 'each', 30, 50, 70, 15, 'farm', 'Dry store', { perDay: 8, bridgeQty: 8, bridgeUnit: 'oz', yieldPct: 90 }),
    g('potato', 'Potatoes', 'lb', 25, 50, 95, 25, 'farm', 'Dry store', { perDay: 14, yieldPct: 80 }),
    g('bun', 'Burger buns', 'each', 19.2, 48, 150, 24, 'main', 'Dry store', { perDay: 18 }),
    g('pasta', 'Penne pasta', 'lb', 28, 20, 24, 8, 'main', 'Dry store', { perDay: 2 }),
    g('tomato', 'Canned tomatoes', 'can', 33, 6, 9, 3, 'main', 'Dry store', { perDay: 0.7, bridgeQty: 12, bridgeUnit: 'cup' }),
    g('oil', 'Olive oil', 'l', 36, 3, 4, 1, 'main', 'Dry store', { perDay: 0.3 }),
  ];
  s.recipes = [
    { id: 's-burger', name: 'Cheeseburger and fries', portions: 1, menuPrice: 15, lines: [l('beef', 6, 'oz'), l('bun', 1, 'each'), l('cheddar', 1, 'oz'), l('onion', 1, 'oz'), l('potato', 8, 'oz')] },
    { id: 's-penne', name: 'Creamy tomato penne', portions: 8, menuPrice: 16, lines: [l('pasta', 2, 'lb'), l('tomato', 6, 'cup'), l('cream', 2, 'cup'), l('onion', 1, 'each'), l('oil', 4, 'tbsp'), l('parm', 1, 'cup')] },
    { id: 's-salad', name: 'Caesar salad', portions: 4, menuPrice: 9, lines: [l('romaine', 2, 'each'), l('oil', 0.5, 'cup'), l('egg', 2, 'each'), l('parm', 4, 'oz')] },
  ];
  s.orders = [{ id: 's-o1', supplierId: 's-farm', supplierName: 'Green Acre Produce', status: 'sent', sentAt: at(-1, 18), arrives: addDays(today, 1), receivedAt: null, lines: [{ ingredientId: 's-potato', name: 'Potatoes', packs: 2, packQty: 50, unit: 'lb', packCost: 25 }, { ingredientId: 's-onion', name: 'Yellow onions', packs: 1, packQty: 50, unit: 'each', packCost: 30 }] }];
  const sale = (n, b, p, c) => ({ id: 's-e' + n, at: at(-n, 22), type: 'sale', revenue: b * 15 + p * 16 + c * 9, cost: b * 3.2 + p * 1.46 + c * 2.04, partial: false, used: {}, dishes: [['burger', 'Cheeseburger and fries', b], ['penne', 'Creamy tomato penne', p], ['salad', 'Caesar salad', c]].map(([i, name, qty]) => ({ recipeId: 's-' + i, name, qty })) });
  s.log = [sale(3, 19, 7, 11), sale(2, 17, 9, 8), sale(1, 22, 8, 12),
    { id: 's-w1', at: at(-2, 21), type: 'waste', ingredientId: 's-romaine', name: 'Romaine', qty: 4, unit: 'each', cost: 6, reason: 'Went bad' },
    { id: 's-r1', at: at(-3, 10), type: 'receive', ingredientId: 's-beef', qty: 30, unit: 'lb', cost: 168, from: 'Main Street Foods' }];
  return s;
}
