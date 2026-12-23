// A small made-up kitchen, so a new user can see how the app works.
import { emptyState } from './store.js';

const ingredient = (id, name, unit, packCost, packQty, onHand, low, more = {}) => ({
  id: `sample-${id}`, name, unit, packCost, packQty, onHand, low,
  bridgeQty: null, bridgeUnit: null, yieldPct: 100, countedAt: null, ...more,
});

const line = (id, qty, unit) => ({ ingredientId: `sample-${id}`, qty, unit });

export function sampleState() {
  return {
    ...emptyState(),
    ingredients: [
      ingredient('beef', 'Ground beef', 'lb', 52, 10, 8, 10),
      ingredient('bun', 'Burger buns', 'each', 19.2, 48, 60, 24),
      ingredient('cheddar', 'Cheddar', 'lb', 24, 5, 6, 2),
      ingredient('onion', 'Yellow onions', 'each', 30, 50, 35, 15, { bridgeQty: 8, bridgeUnit: 'oz', yieldPct: 90 }),
      ingredient('potato', 'Potatoes', 'lb', 25, 50, 40, 25, { yieldPct: 80 }),
      ingredient('romaine', 'Romaine', 'case', 36, 1, 0.5, 1, { bridgeQty: 24, bridgeUnit: 'each', yieldPct: 75 }),
      ingredient('tomato', 'Canned tomatoes', 'can', 33, 6, 9, 4, { bridgeQty: 12, bridgeUnit: 'cup' }),
      ingredient('pasta', 'Penne pasta', 'lb', 28, 20, 24, 10),
      ingredient('cream', 'Heavy cream', 'qt', 66, 12, 5, 6),
      ingredient('oil', 'Olive oil', 'l', 36, 3, 4, 2),
      ingredient('parmesan', 'Parmesan, grated', 'lb', 45, 5, 3, 2, { bridgeQty: 4.5, bridgeUnit: 'cup' }),
      ingredient('egg', 'Eggs', 'dozen', 45, 15, 11, 5),
    ],
    recipes: [
      {
        id: 'sample-burger', name: 'Cheeseburger and fries', portions: 1, menuPrice: 15,
        lines: [
          line('beef', 6, 'oz'), line('bun', 1, 'each'), line('cheddar', 1, 'oz'),
          line('onion', 1, 'oz'), line('potato', 8, 'oz'),
        ],
      },
      {
        id: 'sample-pasta', name: 'Creamy tomato penne', portions: 8, menuPrice: 16,
        lines: [
          line('pasta', 2, 'lb'), line('tomato', 6, 'cup'), line('cream', 2, 'cup'),
          line('onion', 1, 'each'), line('oil', 4, 'tbsp'), line('parmesan', 1, 'cup'),
        ],
      },
      {
        id: 'sample-salad', name: 'Caesar salad', portions: 4, menuPrice: 9,
        lines: [
          line('romaine', 2, 'each'), line('oil', 0.5, 'cup'), line('egg', 2, 'each'),
          line('parmesan', 4, 'oz'),
        ],
      },
    ],
  };
}
