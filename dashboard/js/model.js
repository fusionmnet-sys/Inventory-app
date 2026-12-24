// What the scales say, turned into what the kitchen should do.
// Pure logic, used by the hub (server/hub.mjs) and by the demo in the browser.
// "front" is the pan on the line. "back" is the bin in storage. Scales always report grams.
import { convert } from '../../v2/js/units.js';

const MIN = 60_000;
export const STALE_MS = 10 * MIN; // no word from a scale for this long = no signal
const WINDOW_MS = 60 * MIN; // how far back the speed of use looks
const MERGE_MS = 2 * MIN; // scoops this close together are one refill
const MAX_SENSORS = 500;
const MAX_ITEMS = 200;
export const UNITS = ['lb', 'oz', 'kg', 'g', 'each'];
export const PLACES = ['front', 'back'];

export const emptyState = () => ({ app: 'kitchen-line', version: 1, items: [], sensors: {}, events: [] });

class Invalid extends Error {}
const fail = (m) => { throw new Invalid(m); };
const attempt = (fn) => { try { return { ok: true, ...fn() }; } catch (e) { if (!(e instanceof Invalid)) throw e; return { ok: false, error: e.message }; } };
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const sensorId = (v) => (typeof v === 'string' && /^[A-Za-z0-9._-]{1,40}$/.test(v) && !(v in Object.prototype) ? v : null);

/* ---------- amounts ---------- */
const gramsPer = (item) => (item.unit === 'each' ? item.eachG : convert(1, item.unit, 'g'));
export const toUnits = (item, grams) => grams / gramsPer(item);
const net = (item, where, grams) => Math.max(0, grams - item[where].tare);
const fullG = (item, where) => item[where].full * gramsPer(item);
const spotOf = (state, sensor) => {
  for (const item of state.items) for (const where of PLACES) if (item[where].sensor === sensor) return { item, where };
  return null;
};

/* ---------- readings ---------- */
function useRate(s, now) { // grams an hour, or null while it is too soon to tell
  const first = s.samples.find(([t]) => now - t <= WINDOW_MS);
  if (!first || s.goodAt - first[0] < 10 * MIN) return null;
  return Math.max(0, first[1] - s.good) / ((s.goodAt - first[0]) / (60 * MIN));
}
function note(state, item, where, type, grams, now) {
  const last = state.events.findLast((e) => e.itemId === item.id && e.where === where);
  if (type === 'refill' && last?.type === 'refill' && now - last.at <= MERGE_MS) { last.grams += grams; last.at = now; return; }
  state.events.push({ at: now, type, itemId: item.id, name: item.name, where, grams });
  if (state.events.length > 200) state.events.splice(0, state.events.length - 200);
}
function readOne(state, id, g, now) {
  const known = Object.hasOwn(state.sensors, id);
  if (!known && Object.keys(state.sensors).length >= MAX_SENSORS) fail('Too many scales.');
  const s = known ? state.sensors[id] : (state.sensors[id] = { good: g, goodAt: now, base: g, samples: [], off: false, empty: false, rate: null });
  s.g = g; s.at = now;
  const spot = spotOf(state, id);
  // Someone lifted the pan off. That is not food being eaten, so keep the last real weight.
  s.off = Boolean(spot && spot.item[spot.where].tare >= 100 && g < spot.item[spot.where].tare / 2);
  if (s.off) return;
  s.base = Math.min(s.base, g);
  if (spot) {
    const { item, where } = spot;
    const rise = g - s.base;
    if (rise >= Math.max(50, fullG(item, where) * 0.08)) {
      s.rate = useRate(s, now) ?? s.rate; // speed before the refill still holds until there is a new one
      s.base = g; s.samples = []; note(state, item, where, 'refill', rise, now);
    }
    const empty = net(item, where, g) <= fullG(item, where) * 0.02;
    if (empty && !s.empty) note(state, item, where, 'empty', 0, now);
    s.empty = empty;
  }
  s.good = g; s.goodAt = now;
  if (!s.samples.length || now - s.samples.at(-1)[0] >= MIN) s.samples.push([now, g]);
  s.samples = s.samples.filter(([t]) => now - t <= WINDOW_MS + MIN);
}
/** readings: [{ sensor, grams }]. All are taken, or none are. Gives back a new state. */
export function ingest(state, readings, now) {
  return attempt(() => {
    if (!Array.isArray(readings) || !readings.length || readings.length > 200) fail('Send 1 to 200 readings.');
    for (const r of readings) {
      if (!sensorId(r?.sensor)) fail('Each reading needs a sensor name: letters, numbers, dots and dashes, up to 40.');
      if (!Number.isFinite(r.grams) || r.grams < -5000 || r.grams > 1e6) fail(`${r.sensor}: grams must be a number from -5000 to 1000000.`);
    }
    const next = structuredClone(state);
    for (const r of readings) readOne(next, r.sensor, r.grams, now);
    return { state: next };
  });
}

/* ---------- changes made on the dashboard ---------- */
function cleanItem(raw, old) {
  const name = text(raw.name, 60); if (!name) fail('Type a name.');
  if (!UNITS.includes(raw.unit)) fail('Pick a unit from the list.');
  const eachG = raw.unit === 'each' ? raw.eachG : null;
  if (raw.unit === 'each' && !(Number.isFinite(eachG) && eachG > 0)) fail('Type how many grams one weighs.');
  const spot = (where, label) => {
    const r = raw[where] ?? {};
    const sensor = r.sensor ? sensorId(r.sensor) ?? fail(`${label}: the scale name can use letters, numbers, dots and dashes only.`) : null;
    if (!(Number.isFinite(r.full) && r.full > 0)) fail(`${label}: type how much it holds when full.`);
    if (!(Number.isFinite(r.low) && r.low >= 0 && r.low < r.full)) fail(`${label}: the alert level must be less than full.`);
    if (!(Number.isFinite(r.tare) && r.tare >= 0)) fail(`${label}: the empty container weight must be 0 or more.`);
    return { sensor, full: r.full, low: r.low, tare: r.tare };
  };
  return { id: old?.id ?? crypto.randomUUID?.() ?? `i${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`, name, unit: raw.unit, eachG,
    color: /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : '#6fa83a', front: spot('front', 'Line'), back: spot('back', 'Storage') };
}
// A scale moved to a new job starts fresh, so its old weight is not read as a refill.
function restart(s) { if (s) Object.assign(s, { good: s.g, base: s.g, samples: [], off: false, empty: false, rate: null }); }

/** action: { type: 'save', item } | { type: 'remove', id } */
export function act(state, action, now) {
  return attempt(() => {
    const next = structuredClone(state);
    const find = () => next.items.find((i) => i.id === action.id) ?? fail('That item is gone.');
    if (action?.type === 'save') {
      const raw = action.item ?? {};
      const i = raw.id ? next.items.findIndex((x) => x.id === raw.id) : -1;
      if (raw.id && i < 0) fail('That item is gone.');
      if (i < 0 && next.items.length >= MAX_ITEMS) fail('That is as many items as one line can hold.');
      const old = next.items[i]; const item = cleanItem(raw, old);
      if (next.items.some((x) => x.id !== item.id && x.name.toLowerCase() === item.name.toLowerCase())) fail(`You already have ${item.name}.`);
      if (item.front.sensor && item.front.sensor === item.back.sensor) fail('The line and storage need their own scales.');
      for (const where of PLACES) {
        const id = item[where].sensor; const spot = id && spotOf(next, id);
        if (spot && spot.item.id !== item.id) fail(`${id} is already used for ${spot.item.name}.`);
        if (id && Object.hasOwn(next.sensors, id) && old?.[where].sensor !== id) restart(next.sensors[id]);
      }
      if (i < 0) next.items.push(item); else next.items[i] = item;
      return { state: next, id: item.id };
    }
    if (action?.type === 'remove') { const { id } = find(); next.items = next.items.filter((i) => i.id !== id); return { state: next }; }
    return fail('Unknown action.');
  });
}

/* ---------- what to show ---------- */
/** status: none (no scale) | wait (never heard from) | stale | off (pan lifted) | empty | low | ok */
export function look(state, item, where, now) {
  const spot = item[where]; const s = spot.sensor && Object.hasOwn(state.sensors, spot.sensor) ? state.sensors[spot.sensor] : null;
  if (!s) return { status: spot.sensor ? 'wait' : 'none', qty: null, pct: 0, minsLeft: null };
  const grams = net(item, where, s.good); const qty = toUnits(item, grams); const pct = Math.min(100, (qty / spot.full) * 100);
  const status = now - s.at > STALE_MS ? 'stale' : s.off ? 'off' : pct <= 2 ? 'empty' : qty <= spot.low ? 'low' : 'ok';
  const rate = useRate(s, now) ?? s.rate;
  const minsLeft = ['ok', 'low'].includes(status) && rate > fullG(item, where) * 0.02 ? (grams / rate) * 60 : null;
  return { status, qty, pct, minsLeft, at: s.at };
}
/** Jobs for the staff, most pressing first. */
export function tasks(state, now) {
  const out = []; const add = (rank, kind, item, title, qty = null) => out.push({ rank, kind, id: item.id, title, qty });
  for (const item of state.items) {
    const f = look(state, item, 'front', now); const b = look(state, item, 'back', now);
    const needs = f.status === 'empty' || f.status === 'low';
    if (needs && b.status === 'empty') add(f.status === 'empty' ? 0 : 1, 'gone', item, f.status === 'empty' ? `${item.name} is sold out` : `Last of the ${item.name}`);
    else if (needs) add(f.status === 'empty' ? 0 : 2, 'refill', item, `Refill ${item.name}`, b.qty);
    if (b.status === 'empty' || b.status === 'low') add(b.status === 'empty' ? 3 : 4, 'order', item, `Order ${item.name}`, b.qty);
    for (const [where, v] of [['line', f], ['storage', b]]) if (v.status === 'stale') add(5, 'signal', item, `Check the ${item.name} ${where} scale`);
  }
  return out.sort((a, b) => a.rank - b.rank);
}
