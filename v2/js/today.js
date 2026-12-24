// Today: what needs you right now, and the next seven days.
import { emergencies, orderGuide, allPlans, week, useFirst, priceMoves, lastWeek, dayOf, daysBetween, toDate } from './plan.js';
import { pct } from './cost.js';
import { sampleState } from './sample.js';
import { store, h, top, section, empty, btn, icon, now, money, plural, dayWord, deadline, cap, DAYS, amount, nav, toast, did, num } from './ui.js';
import { receiveSheet } from './orders.js';
import { needsRefill } from './line.js';
import { wasteSheet } from './stock.js';
import { salesSheet } from './menu.js';

export function starters() {
  const old = store.readV1();
  return [old && btn(`Bring my ${plural(old.ingredients.length, 'item')} from version 1`, () => { const r = store.replaceAll(old); did(r, 'Your version 1 stock is here now.'); nav.go('today'); }, 'primary', 'bring-v1'),
    btn('Add my first item', () => nav.go('stock'), old ? '' : 'primary'), btn('Try a sample kitchen', () => { const s = store.getState(); if (s.ingredients.length || s.recipes.length) return toast('You already have data here.'); did(store.replaceAll({ ...sampleState(now()), settings: s.settings }), 'Sample kitchen added'); }, '', 'load-sample')];
}
const todo = (ic, cls, title, text, label, act, testid) => h('li', null, h('button', { type: 'button', class: 'todo ' + cls, onclick: act, testid }, h('span', { class: 'todo-ic' }, icon(ic)), h('span', { class: 'row-main' }, h('strong', null, title), h('span', { class: 'sub' }, text)), h('span', { class: 'go' }, label)));
const names = (list) => { const n = list.map((p) => p.ing.name); return n.length > 2 ? `${n.slice(0, 2).join(', ')} and ${n.length - 2} more` : n.join(' and '); };

export function todayScreen() {
  const s = store.getState(); const t = now(); const today = dayOf(t); const hour = t.getHours();
  const head = top(hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening', null, [t.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }), s.settings.place && ` · ${s.settings.place}`]);
  if (!s.ingredients.length) return [head, empty('Let’s set up your kitchen', 'Add what you buy and who brings it. The app then tells you what runs out, what to order, and by when.', starters())];

  const plans = allPlans(s, t); const guide = orderGuide(s, plans, t); const bad = emergencies(plans); const days = week(s, plans, guide, t);
  const due = guide.filter((g) => g.next && dayOf(g.next.orderBy) === today); const trucks = s.orders.filter((o) => o.status === 'sent' && o.arrives <= today); const first = useFirst(s.ingredients, t); const moves = priceMoves(s, t).filter((m) => m.change > 0);
  const refill = needsRefill(s); const prep = s.prep.filter((p) => !p.done);
  const list = [
    refill.length && todo('up', 'amber', `Refill the line: ${refill.length}`, refill.map((i) => i.name).slice(0, 3).join(', '), 'Line', () => nav.go('line'), 'todo-refill'),
    prep.length && todo('check', '', `Prep: ${plural(prep.length, 'job')}`, prep.map((p) => p.text).slice(0, 2).join(', '), 'Line', () => nav.go('line'), 'todo-prep'),
    ...bad.map((p) => todo('alert', 'red', p.status === 'out' ? `${p.ing.name} is out` : `${p.ing.name} runs out ${dayWord(p.runsOut)}`, `${p.arrival ? `Next truck: ${dayWord(p.arrival)}. ` : 'No truck set. '}Get about ${amount(p.bridge, p.ing.unit)} to cover it.`, 'Backup', () => nav.go('backup'), 'todo-gap')),
    ...trucks.map((o) => todo('orders', o.arrives < today ? 'red' : 'lime', o.arrives < today ? `${o.supplierName || 'Your order'} is late` : `${o.supplierName || 'Your order'} comes today`, o.arrives < today ? `It was due ${dayWord(o.arrives)}.` : `${plural(o.lines.length, 'thing')} to check in.`, 'Check in', () => receiveSheet(o), 'todo-truck')),
    ...due.map((g) => todo('clock', 'amber', `Order from ${g.supplier.name}`, `${cap(deadline(g.next.orderBy))}. Comes ${dayWord(g.next.arrives)}. ${names(g.items)}.`, 'Order', () => nav.go('orders'), 'todo-order')),
    first.length && todo('leaf', 'amber', `Use first: ${names(first)}`, first.map((f) => `${f.ing.name}: ${f.days < 0 ? 'past its date' : dayWord(f.ing.useBy)}`).slice(0, 3).join(' · '), 'See', () => nav.go('stock')),
    ...moves.slice(0, 2).map((m) => todo('up', '', `${m.ing.name} went up ${num(Math.round(m.change))}%`, m.dishes.length ? `It is in ${plural(m.dishes.length, 'dish', 'dishes')}. Check your prices.` : `Now ${money(m.is)} per ${m.ing.unit}.`, 'Menu', () => nav.go('menu'))),
  ].filter(Boolean);
  const urgent = bad.length + trucks.length + due.length;
  const strip = h('ol', { class: 'week', 'aria-label': 'Next 7 days' }, days.map((d, i) => {
    const words = [d.trucks.length && `${plural(d.trucks.length, 'truck')} coming`, d.deadlines.length && `order from ${d.deadlines.map((g) => g.supplier.name).join(', ')}`, d.runsOut.length && `${names(d.runsOut)} runs out`].filter(Boolean).join('; ');
    return h('li', { class: i === 0 ? 'now' : '', 'aria-label': `${dayWord(d.day)}: ${words || 'nothing due'}` }, h('span', null, DAYS[toDate(d.day).getDay()]), h('b', null, Number(d.day.slice(8))),
      h('span', { class: 'marks' }, d.trucks.length > 0 && h('i', { class: 'm-truck' }, icon('orders')), d.deadlines.length > 0 && h('i', { class: 'm-clock' }, icon('clock')), d.runsOut.length > 0 && h('i', { class: 'm-out' }, icon('alert'))));
  }));
  const wk = lastWeek(s, t);
  const nextTruck = s.orders.filter((o) => o.status === 'sent' && o.arrives >= today).sort((a, b) => (a.arrives < b.arrives ? -1 : 1))[0];
  return [head,
    h('section', { class: 'hero' }, h('h2', { testid: 'headline' }, urgent ? `${plural(urgent, 'thing')} to sort out` : 'You’re covered'), h('p', null, nextTruck ? `Next truck: ${nextTruck.supplierName || 'your order'}, ${dayWord(nextTruck.arrives)}.` : 'No truck on the way.'), strip,
      h('p', { class: 'key' }, h('span', null, icon('orders'), 'Truck'), h('span', null, icon('clock'), 'Order by'), h('span', null, icon('alert'), 'Runs out'))),
    h('div', { class: 'quick' }, [['scan', 'Scan', () => nav.go('scan')], ['count', 'Count', () => nav.go('count')], ['waste', 'Waste', () => wasteSheet()], ['sales', 'Sales', () => salesSheet()], ['store', 'Backup', () => nav.go('backup')]].map(([i, l, f]) => h('button', { type: 'button', onclick: f, testid: 'quick-' + i }, icon(i === 'scan' ? 'plus' : i), l))),
    list.length > 0 && section('To do', null, h('ul', { class: 'list' }, list)),
    section('Last 7 days', null, h('dl', { class: 'stats' }, [['Sales', money(wk.sales), wk.sales ? null : 'Log sales to see this'], ['Food cost', pct(wk.pct), wk.partial ? 'Some dishes need a price or cost' : `Target ${num(s.settings.targetPct)}%`], ['Thrown out', money(wk.waste)], ['Bought', money(wk.bought)]].map(([k, v, n], i) => h('div', { class: i === 1 && wk.pct > s.settings.targetPct ? 'bad' : '' }, h('dt', null, k), h('dd', null, v), n && h('span', { class: 'sub' }, n)))))];
}
