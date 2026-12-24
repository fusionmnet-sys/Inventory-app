// A made-up salad bar with pretend scales, so the dashboard can be tried before any hardware exists.
// It feeds the same code the real scales do. Time runs 20 times faster than normal.
import { emptyState, ingest, act } from './model.js';

const LB = 453.59237; const SPEED = 20; const PAN = 900; const BIN = 1500;
// name, colour, unit, grams each, [line full, alert, now], [storage full, alert, now], used per hour
const ROWS = [
  ['Romaine', '#7fb83e', 'lb', null, [6, 1.5, 4.1], [40, 12, 27], 2.6],
  ['Spring mix', '#3f7d3a', 'lb', null, [4, 1, 0.8], [20, 6, 13], 1.9],
  ['Cherry tomatoes', '#d8402f', 'lb', null, [5, 1.2, 3.4], [25, 8, 6.5], 1.5],
  ['Cucumber', '#a9cf7a', 'lb', null, [5, 1.2, 2.2], [20, 5, 11], 1.7],
  ['Grilled chicken', '#d59a4a', 'lb', null, [6, 1.5, 5.2], [30, 10, 22], 3.1],
  ['Feta', '#efe6cf', 'lb', null, [3, 0.7, 0.5], [10, 3, 0], 0.8],
  ['Croutons', '#b87a35', 'oz', null, [32, 8, 21], [160, 40, 118], 9],
  ['Caesar salad bowls', '#5f9e57', 'each', 340, [16, 4, 10], [48, 12, 31], 6],
];

export function createDemo(realNow = () => Date.now()) {
  const began = realNow(); let state = emptyState();
  const scale = {}; let last = began - 75 * 60_000;
  const flow = ROWS.map(([name, color, unit, eachG, f, b, perHour], i) => {
    const per = unit === 'each' ? eachG : unit === 'oz' ? LB / 16 : LB; const ids = [`line-${i + 1}`, `store-${i + 1}`];
    const spot = (sensor, [full, low], tare) => ({ sensor, full, low, tare });
    state = act(state, { type: 'save', item: { name, color, unit, eachG, front: spot(ids[0], f, PAN), back: spot(ids[1], b, BIN) } }, began).state;
    scale[ids[0]] = PAN + (f[2] + perHour * 1.25) * per; scale[ids[1]] = BIN + b[2] * per;
    return { ids, perHour: perHour * per, full: f[0] * per };
  });
  const send = (at) => { state = ingest(state, Object.entries(scale).map(([sensor, grams]) => ({ sensor, grams })), at).state; };
  const eat = (to) => { for (const f of flow) scale[f.ids[0]] = Math.max(PAN, scale[f.ids[0]] - f.perHour * ((to - last) / 3.6e6)); last = to; };
  const refill = (i) => { const [line, bin] = flow[i].ids; const moved = Math.max(0, Math.min(PAN + flow[i].full - scale[line], scale[bin] - BIN)); scale[line] += moved; scale[bin] -= moved; };
  // The lunch rush so far: 75 minutes, with one refill along the way.
  scale['line-5'] -= 3 * LB; scale['store-5'] += 3 * LB; send(last);
  for (let t = last + 60_000; t <= began; t += 60_000) {
    eat(t); if (t === began - 22 * 60_000) { scale['line-5'] += 3 * LB; scale['store-5'] -= 3 * LB; } send(t);
  }
  const now = () => began + (realNow() - began) * SPEED;
  return {
    demo: true,
    async read() { while (last < now()) { eat(Math.min(last + 60_000, now())); send(last); } return { state, now: last }; },
    async act(action) { const r = act(state, action, last); if (r.ok) state = r.state; return r; },
    async refill(id) { const sensor = state.items.find((i) => i.id === id)?.front.sensor; const i = flow.findIndex((f) => f.ids[0] === sensor); if (i >= 0) { refill(i); send(last); } },
  };
}
