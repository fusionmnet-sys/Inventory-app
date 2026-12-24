// Quick stock count. What is typed is kept as a draft until it is saved, even if the page reloads.
import { parseNum } from './cost.js';
import { store, nav, h, fill, numberInput, title, go, ask, toast, emptyNote, getExtra, setExtra, byName, amount, unitLabel, plural, dateWords } from './ui-core.js';

const DRAFT = 'count-draft';
let search = '';

// The draft: { startedAt, items: { id: { text, unit } } }
function readDraft(ingredients) {
  const raw = getExtra(DRAFT, null);
  const draft = { startedAt: raw?.startedAt ?? null, items: {} };
  for (const ing of ingredients) {
    const item = raw?.items?.[ing.id];
    // If the unit was changed since, the number means something else now. Drop it.
    if (item && typeof item.text === 'string' && item.unit === ing.unit) draft.items[ing.id] = item;
  }
  return draft;
}
const writeDraft = (d) => setExtra(DRAFT, Object.keys(d.items).length ? d : null);
export const clearDraft = () => setExtra(DRAFT, null);

const tidy = (n) => Math.round(n * 1e6) / 1e6; // so 0.1 + 0.2 does not show as 0.30000000000000004

export function countScreen() {
  const { ingredients } = store.getState();
  if (!ingredients.length) {
    return [title('Count'), emptyNote('Nothing to count yet', 'Add your items under Stock first.',
      h('button', { type: 'button', class: 'btn primary', onclick: () => go('#stock/new') }, 'Add an item'))];
  }
  ingredients.sort(byName);
  const draft = readDraft(ingredients);
  const rows = new Map();
  let warned = false;

  const progress = h('p', { class: 'progress', role: 'status' });
  const meter = h('progress', { max: ingredients.length, value: 0, 'aria-hidden': 'true' });
  const saveBtn = h('button', { type: 'button', class: 'btn primary wide', testid: 'count-save', onclick: save }, 'Save count');
  const restart = h('button', { type: 'button', class: 'link', onclick: startOver }, 'Start over');

  function update() {
    const typed = Object.keys(draft.items).length;
    const n = Object.values(draft.items).filter((i) => parseNum(i.text) != null).length;
    const day = dateWords(draft.startedAt);
    fill(progress, `${n} of ${ingredients.length} counted`, typed > 0 && day && day !== dateWords(new Date().toISOString()) && ` · started ${day}`);
    meter.value = n;
    restart.hidden = typed === 0;
  }

  function put(ing, text) {
    if (text.trim()) {
      draft.items[ing.id] = { text, unit: ing.unit };
      draft.startedAt ??= new Date().toISOString();
    } else delete draft.items[ing.id];
    if (!Object.keys(draft.items).length) draft.startedAt = null;
    // Another open tab may be counting too. Change only this item in the saved draft.
    const shared = readDraft(ingredients);
    if (draft.items[ing.id]) shared.items[ing.id] = draft.items[ing.id]; else delete shared.items[ing.id];
    shared.startedAt ??= draft.startedAt;
    if (!writeDraft(shared) && !warned) {
      warned = true;
      toast('Phone storage is full. Tap Save count before you leave.');
    }
    paint(ing);
    update();
  }

  function paint(ing) {
    const { li, input, err } = rows.get(ing.id);
    const text = input.value;
    const bad = Boolean(text.trim()) && parseNum(text) == null;
    li.classList.toggle('done', Boolean(text.trim()) && !bad);
    err.hidden = !bad;
    if (bad) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }

  function step(ing, by) {
    const { input } = rows.get(ing.id);
    const typed = input.value.trim() ? parseNum(input.value) : ing.onHand;
    if (typed == null) return input.focus(); // not a number: let them fix it
    input.value = String(Math.max(0, tidy(typed + by)));
    put(ing, input.value);
  }

  const list = h('ul', { class: 'list' }, ingredients.map((ing) => {
    const unit = unitLabel(ing.unit);
    const errId = 'ce-' + ing.id;
    const input = numberInput('count-input', draft.items[ing.id]?.text ?? '', {
      'aria-label': `${ing.name}, count in ${unit}`, 'aria-describedby': errId,
      oninput: (e) => put(ing, e.target.value),
      onkeydown: (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const boxes = [...list.querySelectorAll('li:not([hidden]) input')];
        const next = boxes[boxes.indexOf(e.target) + 1];
        if (next) next.focus();
        else { e.target.blur(); saveBtn.focus(); }
      },
    });
    const err = h('span', { class: 'row-error', id: errId, hidden: true }, 'Type a number');
    const li = h('li', { class: 'count', testid: 'count-row' },
      h('div', { class: 'row-main' }, h('strong', null, ing.name), h('span', { class: 'sub' }, `Was ${amount(ing.onHand, ing.unit)}`), err),
      h('div', { class: 'stepper' },
        h('button', { type: 'button', testid: 'count-minus', 'aria-label': `${ing.name}, one less`, onclick: () => step(ing, -1) }, '−'),
        input,
        h('button', { type: 'button', testid: 'count-plus', 'aria-label': `${ing.name}, one more`, onclick: () => step(ing, 1) }, '+')));
    rows.set(ing.id, { li, input, err });
    paint(ing);
    return li;
  }));

  const none = h('p', { class: 'none', hidden: true }, 'Nothing by that name.');
  function filter() {
    const words = search.trim().toLowerCase();
    let shown = 0;
    for (const ing of ingredients) {
      const hide = !ing.name.toLowerCase().includes(words);
      rows.get(ing.id).li.hidden = hide;
      if (!hide) shown++;
    }
    none.hidden = shown > 0;
  }
  const box = h('input', {
    type: 'search', class: 'search', placeholder: 'Find an item', 'aria-label': 'Find an item', autocomplete: 'off', value: search,
    oninput: (e) => { search = e.target.value; filter(); },
  });

  function save() {
    const counts = {};
    for (const ing of ingredients) {
      const item = draft.items[ing.id];
      if (!item) continue;
      const n = parseNum(item.text);
      if (n == null) {
        search = box.value = '';
        filter();
        toast(`${ing.name}: type a number.`);
        return rows.get(ing.id).input.focus();
      }
      counts[ing.id] = n;
    }
    const n = Object.keys(counts).length;
    if (!n) return toast('Nothing counted yet.');
    const shared = readDraft(ingredients);
    for (const id of Object.keys(counts)) delete shared.items[id];
    const before = getExtra(DRAFT, null);
    writeDraft(shared); // first, because saving redraws this screen
    const res = store.setCounts(counts);
    if (!res.ok) { setExtra(DRAFT, before); return toast(res.error); }
    search = '';
    toast(`Saved. ${plural(n, 'item')} counted.`);
    nav.redraw();
    window.scrollTo(0, 0);
  }

  async function startOver() {
    if (!(await ask({ title: 'Start over?', text: 'This clears the numbers you typed. Your saved stock stays the same.', yes: 'Clear them', danger: true }))) return;
    clearDraft();
    nav.redraw();
  }

  filter();
  update();
  return [title('Count', restart),
    h('p', { class: 'hint' }, 'Type what you see on the shelf. Skipped items stay as they were.'),
    box, list, none, h('div', { class: 'bar' }, h('div', { class: 'bar-top' }, progress, meter), saveBtn)];
}
