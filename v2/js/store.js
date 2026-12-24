// Saves everything on this phone. Every change is checked first, and a failed save
// never replaces what was there.
import { getUnit, convertFor } from './units.js';
import { unitCost, recipeCost } from './cost.js';
import { usedBy, dayOf, addDays, wasteCost } from './plan.js';

export const KEY = 'kitchen2-data';
export const V1_KEY = 'kitchen-stock-v1';
export const APP = 'kitchen-stock-2';
const FULL = 'Could not save on this phone. Storage may be full or turned off.';
const KEEP_DAYS = 120;

export const emptyState = () => ({
  app: APP, version: 2, savedAt: new Date().toISOString(), settings: { currency: '$', targetPct: 30, place: '' },
  suppliers: [], stores: [], ingredients: [], recipes: [], orders: [], log: [], prep: [],
});

/* ---------- checking ---------- */
class Invalid extends Error {}
const fail = (m) => { throw new Invalid(m); };
const attempt = (fn) => { try { return { ok: true, ...fn() }; } catch (e) { if (!(e instanceof Invalid)) console.error(e); return { ok: false, error: e instanceof Invalid ? e.message : 'This data could not be read.' }; } };
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const date = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);
const day = (v) => (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
const text = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const id = (v) => (typeof v === 'string' && v ? v : fail('An item has no id.'));
const idOrNull = (v) => (typeof v === 'string' && v ? v : null);
const name = (v, what) => { const n = text(v, 1000); if (!n) fail(`Type a name for the ${what}.`); if (n.length > 100) fail(`Keep the ${what} name under 100 letters.`); return n; };
const amount = (v, what) => { if (!Number.isFinite(v)) fail(`${what} must be a number.`); if (v < 0) fail(`${what} can’t be less than zero.`); return v; };
const unit = (v, what) => (getUnit(v) ? v : fail(`${what}: pick a unit from the list.`));

function cleanIngredient(r) {
  const n = name(r.name, 'item'); const u = unit(r.unit, n);
  const yieldPct = r.yieldPct ?? 100;
  if (!Number.isFinite(yieldPct) || yieldPct < 1 || yieldPct > 100) fail(`${n}: usable part must be from 1 to 100 percent.`);
  const bridgeQty = r.bridgeQty ?? null; const bridgeUnit = r.bridgeUnit || null;
  if (bridgeQty !== null || bridgeUnit !== null) {
    if (bridgeQty === null || bridgeUnit === null) fail(`${n}: fill in both the amount and the unit it equals.`);
    if (!(Number.isFinite(bridgeQty) && bridgeQty > 0)) fail(`${n}: the amount it equals must be more than zero.`);
    if (getUnit(unit(bridgeUnit, n)).family === getUnit(u).family) fail(`${n}: the app already converts between these two units. Clear that part.`);
  }
  const onHand = amount(r.onHand, `${n}: amount on hand`);
  const lineFull = r.lineFull == null ? null : amount(r.lineFull, `${n}: full line`);
  const lineQty = lineFull > 0 ? Math.min(onHand, amount(r.lineQty ?? 0, `${n}: on the line`)) : 0; // line food is part of what is on hand
  const codes = [...new Set((Array.isArray(r.codes) ? r.codes : []).map((c) => text(c, 60)).filter(Boolean))].slice(0, 10);
  return {
    lineFull, lineQty, codes, id: id(r.id), name: n, unit: u, packCost: amount(r.packCost, `${n}: cost`), packQty: amount(r.packQty, `${n}: pack size`),
    onHand, low: amount(r.low, `${n}: low level`), bridgeQty, bridgeUnit, yieldPct, countedAt: date(r.countedAt),
    supplierId: idOrNull(r.supplierId), area: text(r.area, 40), perDay: r.perDay == null ? null : amount(r.perDay, `${n}: used per day`),
    useBy: day(r.useBy), shelfDays: r.shelfDays == null ? null : amount(r.shelfDays, `${n}: days it keeps`),
    priceLog: (Array.isArray(r.priceLog) ? r.priceLog : []).filter((p) => isObj(p) && date(p.at) && p.cost >= 0 && Number.isFinite(p.cost)).slice(-12).map((p) => ({ at: p.at, cost: p.cost })),
  };
}
function cleanRecipe(r) {
  const n = name(r.name, 'dish');
  if (!Array.isArray(r.lines)) fail(`${n}: the ingredient list could not be read.`);
  return {
    id: id(r.id), name: n, portions: amount(r.portions, `${n}: portions`), menuPrice: amount(r.menuPrice, `${n}: menu price`),
    lines: r.lines.map((l) => ({ ingredientId: idOrNull(l?.ingredientId) ?? fail(`${n}: pick an ingredient on every line.`), qty: amount(l.qty, `${n}: ingredient amount`), unit: unit(l.unit, n) })),
  };
}
function cleanSupplier(r) {
  const n = name(r.name, 'supplier');
  const days = Array.isArray(r.deliveryDays) ? [...new Set(r.deliveryDays)].filter((d) => Number.isInteger(d) && d >= 0 && d < 7).sort() : [];
  const lead = amount(r.leadDays ?? 1, `${n}: days ahead`);
  if (!Number.isInteger(lead) || lead > 30) fail(`${n}: days ahead must be a whole number, 0 to 30.`);
  return { id: id(r.id), name: n, phone: text(r.phone, 40), email: text(r.email, 100), deliveryDays: days, leadDays: lead, cutoff: /^([01]\d|2[0-3]):[0-5]\d$/.test(r.cutoff) ? r.cutoff : '', minOrder: amount(r.minOrder ?? 0, `${n}: smallest order`), notes: text(r.notes, 300) };
}
const cleanPrep = (r) => ({ id: id(r.id), text: name(r.text, 'prep job'), done: r.done === true });
const cleanStore = (r) => ({ id: id(r.id), name: name(r.name, 'store'), phone: text(r.phone, 40), address: text(r.address, 200), hours: text(r.hours, 100) });
function cleanOrder(r) {
  if (!Array.isArray(r.lines)) fail('An order could not be read.');
  return {
    id: id(r.id), supplierId: idOrNull(r.supplierId), supplierName: text(r.supplierName, 100), status: r.status === 'received' ? 'received' : 'sent',
    sentAt: date(r.sentAt) ?? new Date().toISOString(), arrives: day(r.arrives) ?? fail('Pick the day the order comes.'), receivedAt: date(r.receivedAt),
    lines: r.lines.map((l) => ({ ingredientId: id(l?.ingredientId), name: text(l.name, 100), packs: amount(l.packs, 'Packs'), packQty: amount(l.packQty, 'Pack size'), unit: unit(l.unit, 'Order'), packCost: amount(l.packCost, 'Price') })),
  };
}
function cleanEvent(e) {
  const at = date(e?.at); if (!at) return null;
  const n = (v) => (Number.isFinite(v) && v >= 0 ? v : 0); const base = { id: id(e.id), at, type: e.type };
  if (e.type === 'count') return { ...base, ingredientId: id(e.ingredientId), after: n(e.after), unit: unit(e.unit, 'Count') };
  if (e.type === 'receive') return { ...base, ingredientId: id(e.ingredientId), qty: n(e.qty), unit: unit(e.unit, 'Delivery'), cost: n(e.cost), from: text(e.from, 100) };
  if (e.type === 'waste') return { ...base, ingredientId: id(e.ingredientId), name: text(e.name, 100), qty: n(e.qty), unit: unit(e.unit, 'Waste'), cost: n(e.cost), reason: text(e.reason, 60) };
  if (e.type === 'sale') return { ...base, revenue: n(e.revenue), cost: n(e.cost), partial: Boolean(e.partial), used: Object.fromEntries(Object.entries(isObj(e.used) ? e.used : {}).map(([k, v]) => [k, n(v)])), dishes: (Array.isArray(e.dishes) ? e.dishes : []).map((d) => ({ recipeId: id(d?.recipeId), name: text(d.name, 100), qty: n(d.qty) })) };
  return null;
}
function cleanSettings(r = {}) {
  const currency = text(r.currency ?? '$', 10); const targetPct = r.targetPct ?? 30;
  if (!currency || currency.length > 5) fail('Money sign must be 1 to 5 letters or signs.');
  if (!(targetPct > 0 && targetPct <= 100)) fail('Target food cost must be above 0 and no more than 100 percent.');
  return { currency, targetPct, place: text(r.place, 80) };
}
function list(raw, clean, what) {
  if (!Array.isArray(raw)) fail(`The ${what} list is missing or damaged.`);
  const out = raw.map((r) => (isObj(r) ? clean(r) : fail(`Something in the ${what} list could not be read.`))).filter(Boolean);
  if (new Set(out.map((x) => x.id)).size !== out.length) fail(`Two things in the ${what} list share the same id.`);
  return out;
}

/** Reads a 2.0 backup, or a version 1 backup, and gives back clean 2.0 data. */
export function validateState(o) {
  return attempt(() => {
    const v1 = isObj(o) && o.app === 'kitchen-stock' && o.version === 1;
    if (!v1 && !(isObj(o) && o.app === APP)) fail('This is not a backup from this app.');
    if (!v1 && o.version > 2) fail('This is from a newer version of the app. Close the app, open it again, and retry.');
    const s = v1 ? { ...emptyState(), settings: o.settings, ingredients: o.ingredients, recipes: o.recipes, savedAt: o.savedAt } : o;
    return { v1, state: {
      app: APP, version: 2, savedAt: date(s.savedAt), settings: cleanSettings(s.settings),
      suppliers: list(s.suppliers, cleanSupplier, 'supplier'), stores: list(s.stores, cleanStore, 'store'),
      ingredients: list(s.ingredients, cleanIngredient, 'item'), recipes: list(s.recipes, cleanRecipe, 'dish'),
      prep: list(s.prep ?? [], cleanPrep, 'prep'),
      orders: list(s.orders, cleanOrder, 'order'), log: list(s.log, cleanEvent, 'history'),
    } };
  });
}
export function parseState(raw) {
  let o; try { o = JSON.parse(String(raw).replace(/^\uFEFF/, '')); } catch { return { ok: false, error: 'This file is damaged or is not a backup file.' }; }
  return validateState(o);
}

export const newId = () => globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);

/* ---------- the store ---------- */
export function createStore(storage, clock = () => new Date()) {
  let state = emptyState(); let before = null; const listeners = new Set();
  const copy = (x) => structuredClone(x);
  const get = (k) => { try { return storage.getItem(k); } catch { return null; } };

  function read() {
    let raw; try { raw = storage.getItem(KEY); } catch { return { ok: false, blocked: true, error: 'This phone is not letting the app save. Private browsing may be on.' }; }
    if (raw == null) return { ok: true, state: null };
    const p = parseState(raw); if (p.ok) return p;
    try { storage.setItem(KEY + '-damaged', raw); } catch { return { ok: false, blocked: true, error: FULL }; }
    return { ok: false, error: 'Your saved data could not be read. A copy was kept. You can bring back a backup file under More.' };
  }
  function write(next) {
    next.savedAt = clock().toISOString();
    const oldest = +clock() - KEEP_DAYS * 864e5;
    next.log = next.log.filter((e) => Date.parse(e.at) >= oldest);
    next.orders = next.orders.filter((o) => o.status === 'sent' || Date.parse(o.receivedAt ?? o.sentAt) >= oldest);
    try { storage.setItem(KEY, JSON.stringify(next)); } catch { fail(FULL); }
    state = next; for (const fn of [...listeners]) { try { fn(); } catch (e) { console.error(e); } }
  }
  function latest(replacing) { const s = read(); if (s.blocked) fail(s.error); if (!s.ok && !replacing) fail(s.error); return s.state ?? copy(state); }
  /** One change. undoable: the screen can offer Undo right after. */
  const mutate = (change, undoable) => attempt(() => {
    const draft = latest(true); const old = copy(draft); const result = change(draft);
    const ok = validateState(draft); if (!ok.ok) fail(ok.error);
    write(ok.state); before = undoable ? { old, at: state.savedAt } : null; return result;
  });
  const log = (d, e) => d.log.push({ id: newId(), at: clock().toISOString(), ...e });
  const find = (l, i, what) => l.find((x) => x.id === i) ?? fail(`That ${what} is gone.`);

  function notePrice(ing) {
    const cost = unitCost(ing); if (cost === null || !(cost > 0)) return;
    const last = ing.priceLog.at(-1);
    if (!last || Math.abs(last.cost - cost) > 1e-9) ing.priceLog.push({ at: clock().toISOString(), cost });
  }
  const upsert = (listName, defaults) => (input) => mutate((d) => {
    const items = d[listName]; const i = items.findIndex((x) => x.id === input.id);
    const item = { ...(i < 0 ? defaults : items[i]), ...input, id: input.id || newId() };
    const key = String(item.name ?? '').trim().toLowerCase();
    if (listName !== 'recipes' && key && items.some((x) => x.id !== item.id && x.name.toLowerCase() === key)) fail(`You already have ${item.name.trim()}.`);
    if (listName === 'ingredients') {
      const old = items[i];
      if (old && old.unit !== item.unit) item.priceLog = []; // a price per lb and a price per case can't be compared
      notePrice(item);
      if (Number.isFinite(item.onHand) && getUnit(item.unit) && (!old || old.onHand !== item.onHand || old.unit !== item.unit)) { item.countedAt = clock().toISOString(); log(d, { type: 'count', ingredientId: item.id, after: item.onHand, unit: item.unit }); }
    }
    if (i < 0) items.push(item); else items[i] = item;
    return { id: item.id };
  });
  const remove = (listName) => (i) => mutate((d) => { d[listName] = d[listName].filter((x) => x.id !== i); }, true);
  const take = (d, ing, qty) => { ing.onHand = Math.max(0, tidy(ing.onHand - qty)); };
  const tidy = (n) => Math.round(n * 1e6) / 1e6;
  function add(ing, qty) {
    const hadNone = ing.onHand <= 0; ing.onHand = tidy(ing.onHand + qty);
    if (ing.shelfDays > 0 && (hadNone || !ing.useBy || ing.useBy < dayOf(clock()))) ing.useBy = addDays(dayOf(clock()), Math.round(ing.shelfDays));
  }

  if (typeof window !== 'undefined') window.addEventListener?.('storage', (e) => { if (e.key !== KEY) return; const s = read(); if (s.state) { state = s.state; before = null; listeners.forEach((f) => f()); } });

  return {
    load() { const s = read(); state = s.state ?? emptyState(); return s.ok ? { ok: true } : { ok: false, error: s.error }; },
    getState: () => copy(state),
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    upsertIngredient: upsert('ingredients', { onHand: 0, low: 0, packCost: 0, packQty: 0, priceLog: [] }),
    upsertRecipe: upsert('recipes', { portions: 1, menuPrice: 0, lines: [] }),
    upsertSupplier: upsert('suppliers', { leadDays: 1, deliveryDays: [], cutoff: '', minOrder: 0 }),
    upsertStore: upsert('stores', {}),
    deleteIngredient: remove('ingredients'), deleteRecipe: remove('recipes'), deleteStore: remove('stores'),
    deleteSupplier: (i) => mutate((d) => { d.suppliers = d.suppliers.filter((x) => x.id !== i); d.ingredients.forEach((g) => { if (g.supplierId === i) g.supplierId = null; }); }, true),
    setLine: (i, patch) => mutate((d) => { Object.assign(find(d.ingredients, i, 'item'), patch); }, true),
    setPrep: (prep) => mutate((d) => { d.prep = prep; }, true),
    /** Food used up: it leaves the line and the total together. */
    useStock: (i, qty) => mutate((d) => {
      const ing = find(d.ingredients, i, 'item'); if (!(qty > 0) || qty > ing.onHand) fail(`${ing.name}: not that much on hand.`);
      ing.onHand = tidy(ing.onHand - qty); ing.lineQty = Math.max(0, tidy((ing.lineQty ?? 0) - qty)); ing.countedAt = clock().toISOString();
      log(d, { type: 'count', ingredientId: i, after: ing.onHand, unit: ing.unit });
    }, true),
    /** A code belongs to one item. null forgets it. */
    linkCode: (code, i) => mutate((d) => {
      for (const g of d.ingredients) g.codes = (g.codes ?? []).filter((c) => c !== code);
      if (i) find(d.ingredients, i, 'item').codes.push(code);
    }, true),
    updateSettings: (p) => mutate((d) => { d.settings = { ...d.settings, ...p }; }),
    setCounts: (counts) => mutate((d) => {
      for (const [i, n] of Object.entries(counts)) {
        const ing = d.ingredients.find((x) => x.id === i); if (!ing) continue;
        ing.onHand = amount(n, `${ing.name}: amount on hand`); ing.countedAt = clock().toISOString(); if (!n) ing.useBy = null;
        log(d, { type: 'count', ingredientId: i, after: n, unit: ing.unit });
      }
    }, true),
    logWaste: ({ ingredientId, qty, unit: u, reason }) => mutate((d) => {
      const ing = find(d.ingredients, ingredientId, 'item'); const inStock = convertFor(ing, qty, u, ing.unit);
      if (!(inStock > 0)) fail('Type how much was thrown out.');
      take(d, ing, inStock); log(d, { type: 'waste', ingredientId, name: ing.name, qty, unit: u, cost: wasteCost(ing, inStock) ?? 0, reason });
    }, true),
    logSales: (sold) => mutate((d) => {
      const e = { type: 'sale', revenue: 0, cost: 0, partial: false, used: {}, dishes: [] };
      for (const [i, qty] of Object.entries(sold)) {
        if (!(qty > 0)) continue; const r = find(d.recipes, i, 'dish'); const c = recipeCost(r, d.ingredients);
        e.revenue += r.menuPrice * qty; e.cost += (c.perPortion ?? 0) * qty; if (!c.complete || !(r.menuPrice > 0)) e.partial = true; e.dishes.push({ recipeId: i, name: r.name, qty });
        for (const [g, q] of Object.entries(usedBy(r, qty, d.ingredients))) e.used[g] = (e.used[g] ?? 0) + q;
      }
      if (!e.dishes.length) fail('Type how many you sold.');
      for (const [g, q] of Object.entries(e.used)) take(d, find(d.ingredients, g, 'item'), q);
      log(d, e);
    }, true),
    placeOrder: ({ supplierId, arrives, lines }) => mutate((d) => {
      const good = lines.filter((l) => l.packs > 0); if (!good.length) fail('Pick at least one thing to order.');
      d.orders.push({ id: newId(), supplierId, supplierName: d.suppliers.find((s) => s.id === supplierId)?.name ?? '', status: 'sent', sentAt: clock().toISOString(), arrives, receivedAt: null,
        lines: good.map((l) => { const g = find(d.ingredients, l.ingredientId, 'item'); return { ingredientId: g.id, name: g.name, packs: l.packs, packQty: g.packQty > 0 ? g.packQty : 1, unit: g.unit, packCost: g.packCost }; }) });
    }, true),
    moveOrder: (i, arrives) => mutate((d) => { find(d.orders, i, 'order').arrives = arrives; }),
    cancelOrder: (i) => mutate((d) => { d.orders = d.orders.filter((o) => o.id !== i); }, true),
    /** got: [{ packs, packCost }] in the same order as the lines. */
    receiveOrder: (i, got) => mutate((d) => {
      const o = find(d.orders, i, 'order'); if (o.status === 'received') fail('This order was already put away.');
      o.lines.forEach((l, n) => {
        l.packs = amount(got[n].packs, `${l.name}: packs`); l.packCost = amount(got[n].packCost, `${l.name}: price`);
        const ing = d.ingredients.find((x) => x.id === l.ingredientId); if (!ing || !(l.packs > 0)) return;
        const qty = convertFor(ing, l.packs * l.packQty, l.unit, ing.unit); if (qty == null) fail(`${ing.name}: its unit changed since you ordered. Do a count instead.`);
        add(ing, qty); if (l.unit === ing.unit) { ing.packCost = l.packCost; ing.packQty = l.packQty; notePrice(ing); }
        log(d, { type: 'receive', ingredientId: ing.id, qty: l.packs * l.packQty, unit: l.unit, cost: l.packs * l.packCost, from: o.supplierName });
      });
      o.status = 'received'; o.receivedAt = clock().toISOString();
    }, true),
    /** A quick buy at a backup store. The regular price stays as it was. */
    boughtAtStore: (items, from) => mutate((d) => {
      const good = items.filter((x) => x.qty > 0); if (!good.length) fail('Type how much you bought.');
      for (const x of good) { const ing = find(d.ingredients, x.ingredientId, 'item'); add(ing, x.qty); log(d, { type: 'receive', ingredientId: ing.id, qty: x.qty, unit: ing.unit, cost: x.cost ?? 0, from }); }
    }, true),
    canUndo: () => before !== null && before.at === state.savedAt,
    undo: () => attempt(() => { const now = latest(); if (!before || before.at !== now.savedAt) fail('Too late to undo. Something changed since.'); const old = before.old; before = null; write(old); }),
    replaceAll: (next) => attempt(() => { const c = validateState(next); if (!c.ok) fail(c.error); latest(true); write(c.state); before = null; }),
    exportJSON() { const s = read(); if (s.ok && s.state) state = s.state; return JSON.stringify(state, null, 2); },
    importJSON: (raw) => attempt(() => { const p = parseState(raw); if (!p.ok) fail(p.error); const now = latest(true); try { storage.setItem(KEY + '-before-import', JSON.stringify(now)); } catch { fail(FULL); } write(p.state); before = null; }),
    canUndoImport: () => get(KEY + '-before-import') !== null,
    undoImport: () => attempt(() => { const raw = get(KEY + '-before-import'); if (!raw) fail('There is no import to undo.'); const p = parseState(raw); if (!p.ok) fail(p.error); write(p.state); before = null; try { storage.removeItem(KEY + '-before-import'); } catch { /* the undo worked */ } }),
    /** Data from version 1 on this same phone, if there is any. */
    readV1() { const raw = get(V1_KEY); if (!raw) return null; const p = parseState(raw); return p.ok && p.v1 && (p.state.ingredients.length || p.state.recipes.length) ? p.state : null; },
  };
}
