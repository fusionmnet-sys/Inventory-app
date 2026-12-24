// The planning brain: how fast things are used, when they run out, when trucks come.
// Pure functions. "now" is always passed in, so every date can be tested.
import { convertFor } from './units.js';
import { unitCost, recipeCost } from './cost.js';

const two = (n) => String(n).padStart(2, '0');
/** Local calendar day, like 2026-12-24. */
export const dayOf = (d) => { const x = new Date(d); return `${x.getFullYear()}-${two(x.getMonth() + 1)}-${two(x.getDate())}`; };
export const toDate = (day, time = '00:00') => { const [y, m, d] = day.split('-').map(Number); const [h, i] = time.split(':').map(Number); return new Date(y, m - 1, d, h, i); };
export const addDays = (day, n) => { const x = toDate(day); x.setDate(x.getDate() + n); return dayOf(x); };
export const daysBetween = (a, b) => Math.round((toDate(b, '12:00') - toDate(a, '12:00')) / 864e5);

const WINDOW = 28; // days of history used to learn the pace

/** How much is used per day: { perDay, from: 'you'|'counts'|'sales'|null }. */
export function usage(ing, log, now) {
  if (ing.perDay > 0) return { perDay: ing.perDay, from: 'you' };
  const start = +now - WINDOW * 864e5;
  const events = log.filter((e) => Date.parse(e.at) >= start).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const counts = events.filter((e) => e.type === 'count' && e.ingredientId === ing.id && e.unit === ing.unit);
  if (counts.length > 1) {
    const a = counts[0]; const b = counts.at(-1);
    const days = (Date.parse(b.at) - Date.parse(a.at)) / 864e5;
    if (days >= 0.9) {
      const came = events.filter((e) => e.type === 'receive' && e.ingredientId === ing.id && Date.parse(e.at) > Date.parse(a.at) && Date.parse(e.at) <= Date.parse(b.at))
        .reduce((sum, e) => sum + (convertFor(ing, e.qty, e.unit, ing.unit) ?? 0), 0);
      return { perDay: Math.max(0, (a.after + came - b.after) / days), from: 'counts' };
    }
  }
  const sales = events.filter((e) => e.type === 'sale');
  if (new Set(sales.map((e) => dayOf(e.at))).size > 1) {
    const days = daysBetween(dayOf(sales[0].at), dayOf(sales.at(-1).at)) + 1;
    const used = sales.reduce((sum, e) => sum + (e.used?.[ing.id] ?? 0), 0);
    if (used > 0) return { perDay: used / days, from: 'sales' };
  }
  return { perDay: 0, from: null };
}

/** Next truck you can still make: { arrives, orderBy, following }. null without a supplier. */
export function nextDelivery(supplier, now) {
  if (!supplier) return null;
  const today = dayOf(now);
  const cutoff = supplier.cutoff || '23:59';
  const lead = supplier.leadDays;
  if (!supplier.deliveryDays.length) {
    const day = now <= toDate(today, cutoff) ? today : addDays(today, 1);
    const arrives = addDays(day, lead);
    return { arrives, orderBy: toDate(day, cutoff), following: addDays(arrives, 7) };
  }
  const comes = (day) => supplier.deliveryDays.includes(toDate(day).getDay());
  for (let n = 0; n < 60; n += 1) {
    const arrives = addDays(today, n);
    if (!comes(arrives)) continue;
    const orderBy = toDate(addDays(arrives, -lead), cutoff);
    if (now > orderBy) continue;
    let following = addDays(arrives, 1);
    while (!comes(following)) following = addDays(following, 1);
    return { arrives, orderBy, following };
  }
  return null;
}

const roundUp = (n) => (n >= 10 ? Math.ceil(n - 1e-9) : Math.ceil(n * 2 - 1e-9) / 2);

/** Everything we know about one item. */
export function itemPlan(ing, state, now) {
  const today = dayOf(now);
  const { perDay, from } = usage(ing, state.log, now);
  const next = nextDelivery(state.suppliers.find((s) => s.id === ing.supplierId), now);

  let onOrder = 0; let coming = null; let late = false;
  for (const o of state.orders) {
    if (o.status !== 'sent') continue;
    for (const l of o.lines) {
      if (l.ingredientId !== ing.id) continue;
      onOrder += convertFor(ing, l.packs * l.packQty, l.unit, ing.unit) ?? 0;
      if (o.arrives < today) late = true;
      const day = o.arrives < today ? addDays(today, 1) : o.arrives; // a late truck could still take until tomorrow
      if (!coming || day < coming) coming = day;
    }
  }

  const tracked = ing.low > 0 || perDay > 0;
  const daysLeft = perDay > 0 ? ing.onHand / perDay : null;
  const runsOut = tracked && ing.onHand <= 0 ? today : daysLeft === null || daysLeft > 365 ? null : addDays(today, Math.floor(daysLeft + 1e-9));
  const arrival = coming ?? next?.arrives ?? null;

  const cover = next ? daysBetween(today, next.following) : 7;
  const have = ing.onHand + onOrder;
  const shouldOrder = perDay > 0 ? have - perDay * cover < ing.low - 1e-9 : ing.low > 0 && have <= ing.low;
  const need = shouldOrder ? Math.max(0, (perDay > 0 ? perDay * cover + ing.low : 2 * ing.low) - have) : 0;
  const packs = need > 0 ? (ing.packQty > 0 ? Math.max(1, Math.ceil(need / ing.packQty - 1e-9)) : null) : 0;

  const out = tracked && ing.onHand <= 0;
  const gap = out || (runsOut !== null && (arrival ? runsOut < arrival : daysLeft <= 1));
  const wait = arrival ? Math.max(1, daysBetween(today, arrival)) : 2;
  const bridge = gap ? roundUp(perDay > 0 ? Math.max(perDay * wait - ing.onHand, perDay * 0.5) : ing.low || 1) : 0;

  return {
    ing, perDay, from, next, onOrder, coming, late, daysLeft, runsOut, arrival, cover, need, packs, bridge,
    status: out ? 'out' : gap ? 'gap' : need > 0 ? 'order' : onOrder > 0 ? 'coming' : 'ok',
  };
}

const byName = (a, b) => a.ing.name.localeCompare(b.ing.name, undefined, { sensitivity: 'base' });
export const allPlans = (state, now) => state.ingredients.map((i) => itemPlan(i, state, now)).sort(byName);

/** Items that run out before the truck: worst first. */
export const emergencies = (plans) => plans.filter((p) => p.status === 'out' || p.status === 'gap')
  .sort((a, b) => (a.runsOut ?? '') < (b.runsOut ?? '') ? -1 : a.runsOut === b.runsOut ? byName(a, b) : 1);

/** What to order, grouped by supplier, soonest deadline first. */
export function orderGuide(state, plans, now) {
  const groups = new Map();
  for (const p of plans) {
    if (!(p.need > 0)) continue;
    const supplier = state.suppliers.find((s) => s.id === p.ing.supplierId) ?? null;
    const key = supplier?.id ?? '';
    if (!groups.has(key)) groups.set(key, { key, supplier, next: nextDelivery(supplier, now), items: [] });
    groups.get(key).items.push(p);
  }
  return [...groups.values()].sort((a, b) => (a.next ? +a.next.orderBy : Infinity) - (b.next ? +b.next.orderBy : Infinity));
}

/** The next 7 days: trucks coming, order deadlines, things running out. */
export function week(state, plans, guide, now) {
  const today = dayOf(now);
  return Array.from({ length: 7 }, (_, n) => {
    const day = addDays(today, n);
    return {
      day,
      trucks: state.orders.filter((o) => o.status === 'sent' && (o.arrives === day || (n === 0 && o.arrives < today))),
      deadlines: guide.filter((g) => g.next && dayOf(g.next.orderBy) === day),
      runsOut: plans.filter((p) => (p.status === 'out' || p.status === 'gap') && p.runsOut === day),
    };
  });
}

export function useFirst(ingredients, now, within = 3) {
  const today = dayOf(now);
  return ingredients.filter((i) => i.useBy && i.onHand > 0 && daysBetween(today, i.useBy) <= within)
    .map((ing) => ({ ing, days: daysBetween(today, ing.useBy) })).sort((a, b) => a.days - b.days);
}

/** Price jumps of 5% or more in the last 30 days, with the dishes they touch. */
export function priceMoves(state, now) {
  return state.ingredients.flatMap((ing) => {
    const [b, a] = [ing.priceLog.at(-1), ing.priceLog.at(-2)];
    if (!a || !(a.cost > 0) || +now - Date.parse(b.at) > 30 * 864e5) return [];
    const change = (b.cost / a.cost - 1) * 100;
    if (Math.abs(change) < 5) return [];
    return [{ ing, was: a.cost, is: b.cost, change, dishes: state.recipes.filter((r) => r.lines.some((l) => l.ingredientId === ing.id)) }];
  }).sort((a, b) => b.change - a.change);
}

/** What one sale takes off the shelf, in stock units: { ingredientId: qty }. */
export function usedBy(recipe, sold, ingredients) {
  const used = {};
  if (!(recipe.portions > 0)) return used;
  for (const l of recipe.lines) {
    const ing = ingredients.find((i) => i.id === l.ingredientId);
    const qty = ing && convertFor(ing, l.qty, l.unit, ing.unit);
    if (qty == null) continue;
    used[ing.id] = (used[ing.id] ?? 0) + (qty / (ing.yieldPct / 100) / recipe.portions) * sold;
  }
  return used;
}

/** Money for the last 7 days. */
export function lastWeek(state, now) {
  const from = +now - 7 * 864e5;
  const recent = state.log.filter((e) => Date.parse(e.at) >= from && Date.parse(e.at) <= +now);
  const sum = (type, field) => recent.filter((e) => e.type === type).reduce((s, e) => s + (e[field] ?? 0), 0);
  const sales = sum('sale', 'revenue'); const cost = sum('sale', 'cost');
  return { sales, cost, pct: sales > 0 ? (cost / sales) * 100 : null, waste: sum('waste', 'cost'), bought: sum('receive', 'cost'), partial: recent.some((e) => e.type === 'sale' && e.partial) };
}

/** Star, plow horse and so on, in plain words. Needs sales. */
export function menuAdvice(state, now) {
  const from = +now - 28 * 864e5; const sold = {};
  for (const e of state.log) if (e.type === 'sale' && Date.parse(e.at) >= from) for (const d of e.dishes) sold[d.recipeId] = (sold[d.recipeId] ?? 0) + d.qty;
  const rows = state.recipes.map((r) => ({ recipe: r, cost: recipeCost(r, state.ingredients), sold: sold[r.id] ?? 0 }));
  const good = rows.filter((r) => r.cost.profit !== null && r.sold > 0);
  if (good.length < 3) return new Map();
  const mean = (f) => good.reduce((s, r) => s + f(r), 0) / good.length;
  const avgSold = mean((r) => r.sold); const avgProfit = mean((r) => r.cost.profit);
  return new Map(good.map((r) => {
    const pop = r.sold >= avgSold; const rich = r.cost.profit >= avgProfit;
    return [r.recipe.id, { sold: r.sold, tip: pop && rich ? 'Star. Keep it.' : pop ? 'Sells well, earns little. Try a small price rise.' : rich ? 'Earns well, sells slow. Push it.' : 'Sells slow, earns little. Fix it or drop it.' }];
  }));
}

export const wasteCost = (ing, qty) => { const c = unitCost(ing); return c === null ? null : c * qty; };
