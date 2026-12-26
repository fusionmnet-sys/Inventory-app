import test from 'node:test';
import assert from 'node:assert/strict';
import { near } from '../helpers.mjs';
import { emptyState, ingest, act, look, tasks, STALE_MS } from '../../dashboard/js/model.js';
import { createDemo } from '../../dashboard/js/demo.js';

const T = 1_800_000_000_000; const MIN = 60_000;
const item = (over = {}) => ({ name: 'Romaine', unit: 'kg', front: { sensor: 'f', full: 5, low: 1, tare: 1000 }, back: { sensor: 'b', full: 20, low: 5, tare: 0 }, ...over });
const must = (r) => { assert.ok(r.ok, r.error); return r.state; };
const setup = (over) => must(act(emptyState(), { type: 'save', item: item(over) }, T));
const read = (s, f, b, at = T) => must(ingest(s, [{ sensor: 'f', grams: f }, { sensor: 'b', grams: b }], at));
const front = (s, at = T) => look(s, s.items[0], 'front', at);
const kinds = (s, at = T) => tasks(s, at).map((t) => t.kind);

test('takes the container off the weight', () => { const v = front(read(setup(), 3500, 20000)); near(v.qty, 2.5); near(v.pct, 50); assert.equal(v.status, 'ok'); });
test('counts pieces by the weight of one', () => {
  const s = read(setup({ unit: 'each', eachG: 250, front: { sensor: 'f', full: 12, low: 3, tare: 1000 } }), 3000, 20000); near(front(s).qty, 8);
});
test('low line asks for a refill, low storage asks for an order, neither asks for nothing', () => {
  assert.deepEqual(kinds(read(setup(), 5000, 20000)), []);
  assert.deepEqual(kinds(read(setup(), 1800, 20000)), ['refill']);
  assert.deepEqual(kinds(read(setup(), 5000, 4000)), ['order']);
  assert.deepEqual(kinds(read(setup(), 1000, 0)), ['gone', 'order']);
});
test('an empty pan is still a refill job when storage has no scale', () => {
  let s = setup({ back: { sensor: null, full: 20, low: 5, tare: 0 } }); s = must(ingest(s, [{ sensor: 'f', grams: 1000 }], T)); assert.deepEqual(kinds(s), ['refill']);
});
test('a lifted pan is not food being eaten', () => {
  let s = read(setup(), 4000, 20000); s = read(s, 0, 20000, T + MIN); const v = front(s, T + MIN);
  assert.equal(v.status, 'off'); near(v.qty, 3); assert.deepEqual(kinds(s, T + MIN), []); assert.equal(s.events.length, 0);
  s = read(s, 6000, 20000, T + 2 * MIN); assert.equal(s.events.length, 1); near(s.events[0].grams, 2000);
});
test('a slow pour is one refill, and wobble is none', () => {
  let s = read(setup(), 2000, 20000); s = read(s, 2030, 20000, T + 1000); assert.equal(s.events.length, 0);
  for (let i = 1; i <= 6; i++) s = read(s, 2000 + i * 500, 20000, T + i * 5000);
  assert.equal(s.events.length, 1); near(s.events[0].grams, 3000);
});
test('works out the time left, and keeps the speed through a refill', () => {
  let s = setup(); for (let m = 0; m <= 30; m++) s = read(s, 6000 - m * 50, 20000, T + m * MIN); // 3 kg an hour, 3.5 left
  near(front(s, T + 30 * MIN).minsLeft, 70, 0.5); near(front(s, T + 30 * MIN).perHour, 3);
  s = read(s, 6000, 20000, T + 31 * MIN); near(front(s, T + 31 * MIN).minsLeft, 5000 / 50, 3);
});
test('a silent scale says so instead of looking fine', () => {
  const s = read(setup(), 5000, 20000); assert.equal(front(s, T + STALE_MS + 1).status, 'stale'); assert.deepEqual(kinds(s, T + STALE_MS + 1), ['signal', 'signal']);
});
test('running out is written down once', () => {
  let s = read(setup(), 1500, 20000); for (let i = 1; i < 4; i++) s = read(s, 1000, 20000, T + i * MIN); assert.deepEqual(s.events.map((e) => e.type), ['empty']);
});
test('bad readings change nothing', () => {
  const s = setup();
  for (const bad of [[], [{ sensor: 'f' }], [{ sensor: 'f', grams: 1 }, { sensor: 'a b', grams: 1 }], [{ sensor: 'f', grams: Infinity }], [{ sensor: 'constructor', grams: 1 }], [{ sensor: '__proto__', grams: 1 }], 'x', [null]]) assert.equal(ingest(s, bad, T).ok, false);
  assert.deepEqual(s.sensors, {});
});
test('bad items are turned away with a reason', () => {
  const s = setup(); const save = (over) => act(s, { type: 'save', item: item(over) }, T);
  assert.match(save({}).error, /already have/); assert.match(save({ name: 'Kale' }).error, /already used for Romaine/); assert.match(save({ name: ' ' }).error, /name/);
  assert.match(save({ name: 'Kale', unit: 'each' }).error, /grams/); assert.match(save({ name: 'Kale', front: { sensor: 'x', full: 2, low: 2, tare: 0 } }).error, /less than full/);
  assert.match(save({ id: 'nope' }).error, /gone/); assert.equal(act(s, null, T).ok, false);
});
test('a scale given a new job does not report a false refill', () => {
  let s = must(ingest(emptyState(), [{ sensor: 'f', grams: 100 }], T)); s = must(ingest(s, [{ sensor: 'f', grams: 5000 }], T)); s = must(act(s, { type: 'save', item: item() }, T)); s = read(s, 5000, 20000, T); assert.equal(s.events.length, 0);
});
test('the demo opens with work to do, and a refill clears it', async () => {
  const t = T; const demo = createDemo(() => t); const { state, now } = await demo.read(); const list = tasks(state, now);
  assert.ok(['refill', 'gone', 'order'].every((k) => list.some((x) => x.kind === k)));
  const job = list.find((x) => x.kind === 'refill'); await demo.refill(job.id); const after = await demo.read();
  assert.ok(!tasks(after.state, after.now).some((x) => x.kind === 'refill' && x.id === job.id));
});
