// Saves everything on this device. Every change is checked first, and a failed
// save never replaces what was there.
import { getUnit } from './units.js';

export const KEY = 'kitchen-stock-v1';
const CORRUPT_KEY = `${KEY}-corrupt`;
const UNDO_KEY = `${KEY}-before-import`;
const OLDER_KEY = `${KEY}-before-import-2`; // so two imports in a row can both be undone
const APP = 'kitchen-stock';
const VERSION = 1;
const MAX_NAME = 100;

const SAVE_FAILED = 'Could not save on this device. Storage may be full or turned off.';

export function emptyState() {
  return {
    app: APP,
    version: VERSION,
    savedAt: new Date().toISOString(),
    settings: { currency: '$', targetPct: 30 },
    ingredients: [],
    recipes: [],
  };
}

// ---------- Checking data ----------

/** An error whose message is safe to show to the user. */
class Invalid extends Error {}
const fail = (message) => { throw new Invalid(message); };

/** Run a check. Gives { ok:true, ...result } or { ok:false, error }. */
function attempt(fn) {
  try {
    return { ok: true, ...fn() };
  } catch (err) {
    return { ok: false, error: err instanceof Invalid ? err.message : 'This data could not be read.' };
  }
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const dateOrNull = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);

function cleanId(v) {
  return typeof v === 'string' && v.trim() ? v : fail('An item has no id.');
}

function cleanName(v, what) {
  const name = typeof v === 'string' ? v.trim() : '';
  if (!name) fail(`Each ${what} needs a name.`);
  if (name.length > MAX_NAME) fail(`Keep the ${what} name under ${MAX_NAME} letters.`);
  return name;
}

function cleanAmount(v, what) {
  if (!Number.isFinite(v)) fail(`${what} must be a number.`);
  if (v < 0) fail(`${what} can't be less than zero.`);
  return v;
}

function cleanUnit(v, what) {
  return getUnit(v) ? v : fail(`${what}: pick a unit from the list.`);
}

function cleanIngredient(raw) {
  if (!isObject(raw)) fail('An ingredient could not be read.');
  const id = cleanId(raw.id);
  const name = cleanName(raw.name, 'ingredient');
  const unit = cleanUnit(raw.unit, name);

  const yieldPct = raw.yieldPct ?? 100;
  if (!Number.isFinite(yieldPct) || yieldPct < 1 || yieldPct > 100) {
    fail(`${name}: usable part must be from 1 to 100 percent.`);
  }

  const bridgeQty = raw.bridgeQty ?? null;
  const bridgeUnit = raw.bridgeUnit || null;
  if (bridgeQty !== null || bridgeUnit !== null) {
    if (bridgeQty === null || bridgeUnit === null) fail(`${name}: fill in both the amount and the unit it equals.`);
    if (!Number.isFinite(bridgeQty) || bridgeQty <= 0) fail(`${name}: the amount it equals must be more than zero.`);
    cleanUnit(bridgeUnit, name);
    if (getUnit(bridgeUnit).family === getUnit(unit).family) {
      fail(`${name}: the app already converts between these two units. Clear that part, or pick another unit.`);
    }
  }

  return {
    id,
    name,
    unit,
    packCost: cleanAmount(raw.packCost, `${name}: cost`),
    packQty: cleanAmount(raw.packQty, `${name}: pack size`),
    onHand: cleanAmount(raw.onHand, `${name}: amount on hand`),
    low: cleanAmount(raw.low, `${name}: low level`),
    bridgeQty,
    bridgeUnit,
    yieldPct,
    countedAt: dateOrNull(raw.countedAt),
  };
}

function cleanRecipe(raw) {
  if (!isObject(raw)) fail('A recipe could not be read.');
  const id = cleanId(raw.id);
  const name = cleanName(raw.name, 'recipe');
  if (!Array.isArray(raw.lines)) fail(`${name}: the ingredient list could not be read.`);
  return {
    id,
    name,
    portions: cleanAmount(raw.portions, `${name}: portions`),
    menuPrice: cleanAmount(raw.menuPrice, `${name}: menu price`),
    // A line may point at a deleted ingredient. The recipe screen flags it.
    lines: raw.lines.map((line) => {
      if (!isObject(line)) fail(`${name}: an ingredient line could not be read.`);
      if (typeof line.ingredientId !== 'string' || !line.ingredientId) fail(`${name}: pick an ingredient on every line.`);
      return {
        ingredientId: line.ingredientId,
        qty: cleanAmount(line.qty, `${name}: ingredient amount`),
        unit: cleanUnit(line.unit, name),
      };
    }),
  };
}

function cleanSettings(raw = {}) {
  if (!isObject(raw)) fail('The settings could not be read.');
  const { currency = '$', targetPct = 30 } = raw;
  if (typeof currency !== 'string' || !currency.trim() || currency.trim().length > 5) {
    fail('Money sign must be 1 to 5 letters or signs.');
  }
  if (!Number.isFinite(targetPct) || targetPct <= 0 || targetPct > 100) {
    fail('Target food cost must be above 0 and no more than 100 percent.');
  }
  return { currency: currency.trim(), targetPct };
}

function cleanList(raw, cleanItem, what) {
  if (!Array.isArray(raw)) fail(`The ${what} list is missing or damaged.`);
  const items = raw.map(cleanItem);
  if (new Set(items.map((item) => item.id)).size !== items.length) fail(`Two ${what}s share the same id.`);
  return items;
}

const isNewer = (obj) => isObject(obj) && obj.app === APP && Number.isFinite(obj.version) && obj.version > VERSION;

/** Checks a whole state and returns a clean copy with only the fields we know. */
export function validateState(obj) {
  return attempt(() => {
    if (!isObject(obj) || obj.app !== APP) fail('This is not a backup from this app.');
    if (isNewer(obj)) fail('This data is from a newer version of the app. Close the app, open it again, and retry.');
    if (obj.version !== VERSION) fail('This data has a version the app does not know.');
    return {
      state: {
        app: APP,
        version: VERSION,
        savedAt: dateOrNull(obj.savedAt),
        settings: cleanSettings(obj.settings),
        ingredients: cleanList(obj.ingredients, cleanIngredient, 'ingredient'),
        recipes: cleanList(obj.recipes, cleanRecipe, 'recipe'),
      },
    };
  });
}

function parseState(text) {
  let obj;
  try {
    obj = JSON.parse(String(text).replace(/^\uFEFF/, ''));
  } catch {
    return { ok: false, error: 'This file is damaged or is not a backup file.' };
  }
  return { ...validateState(obj), newer: isNewer(obj) };
}

function newId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

// ---------- The store ----------

// Used only for fields a new item leaves out. Cost and pack size must be given.
const NEW_INGREDIENT = { onHand: 0, low: 0 };
const NEW_RECIPE = { portions: 1, menuPrice: 0, lines: [] };

export function createStore(storage) {
  let state = emptyState();
  const listeners = new Set();

  /** Read what is saved now. Unreadable data is copied aside before anything can replace it. */
  function readSaved() {
    let raw;
    try {
      raw = storage.getItem(KEY);
    } catch {
      return { ok: false, blocked: true, error: 'This device is not letting the app save data. Private browsing may be on.' };
    }
    if (raw === null || raw === undefined) return { ok: true, state: null };
    const parsed = parseState(raw);
    if (parsed.ok) return parsed;
    try {
      storage.setItem(CORRUPT_KEY, raw);
    } catch {
      return { ok: false, blocked: true, error: `Your saved data could not be read. ${SAVE_FAILED}` };
    }
    return {
      ok: false,
      newer: parsed.newer,
      error: parsed.newer
        ? 'Your saved data is from a newer version of the app. Close the app and open it again.'
        : 'Your saved data could not be read. A copy was kept. You can load a backup file.',
    };
  }

  function write(next) {
    next.savedAt = new Date().toISOString();
    try {
      storage.setItem(KEY, JSON.stringify(next));
    } catch {
      fail(SAVE_FAILED);
    }
    state = next;
    notify();
  }

  function notify() {
    for (const fn of [...listeners]) {
      try {
        fn(getState());
      } catch (err) {
        console.error(err); // a screen bug must not make a good save look failed
      }
    }
  }

  /** The newest saved data to build on (another tab may have saved since). */
  function latest({ replacing = false } = {}) {
    const saved = readSaved();
    if (saved.blocked || (saved.newer && !replacing)) fail(saved.error);
    return saved.state ?? getState();
  }

  /** Make one change. `change` edits the draft; what it returns goes to the caller. */
  function mutate(change) {
    return attempt(() => {
      const draft = latest();
      const result = change(draft);
      write(draft);
      return result;
    });
  }

  function check(obj) {
    const checked = validateState(obj);
    return checked.ok ? checked.state : fail(checked.error);
  }

  function upsert(listName, defaults, cleanItem, input, extraCheck) {
    return mutate((draft) => {
      if (!isObject(input)) fail('Nothing to save.');
      const items = draft[listName];
      const id = input.id || newId();
      const index = items.findIndex((item) => item.id === id);
      const item = cleanItem({ ...(items[index] ?? defaults), ...input, id });
      extraCheck?.(item, items);
      if (index === -1) items.push(item);
      else items[index] = item;
      return { id: item.id };
    });
  }

  function remove(listName, id) {
    return mutate((draft) => {
      draft[listName] = draft[listName].filter((item) => item.id !== id);
    });
  }

  function getState() {
    return structuredClone(state);
  }

  function load() {
    const saved = readSaved();
    state = saved.state ?? emptyState();
    return saved.ok ? { ok: true } : { ok: false, error: saved.error };
  }

  function replaceAll(next) {
    return attempt(() => {
      const checked = check(next);
      latest({ replacing: true }); // keeps a copy if the saved data is unreadable
      write(checked);
    });
  }

  function importJSON(text) {
    const parsed = parseState(text);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    return attempt(() => {
      const current = latest({ replacing: true });
      let olderUndo;
      try {
        olderUndo = storage.getItem(UNDO_KEY);
        storage.setItem(UNDO_KEY, JSON.stringify(current));
      } catch {
        fail(SAVE_FAILED);
      }
      try {
        write(parsed.state);
        try { if (olderUndo) storage.setItem(OLDER_KEY, olderUndo); } catch { /* one step of undo still works */ }
      } catch (err) {
        // Nothing was replaced, so put the older undo copy back.
        try {
          if (olderUndo) storage.setItem(UNDO_KEY, olderUndo);
          else storage.removeItem(UNDO_KEY);
        } catch { /* the main data is untouched */ }
        throw err;
      }
    });
  }

  function readUndo() {
    try {
      return storage.getItem(UNDO_KEY) ?? null;
    } catch {
      return null;
    }
  }

  function undoImport() {
    return attempt(() => {
      const raw = readUndo();
      if (raw === null) fail('There is no import to undo.');
      const before = parseState(raw);
      if (!before.ok) fail(before.error);
      latest({ replacing: true });
      write(before.state);
      try {
        const older = storage.getItem(OLDER_KEY);
        if (older) { storage.setItem(UNDO_KEY, older); storage.removeItem(OLDER_KEY); } else storage.removeItem(UNDO_KEY);
      } catch { /* the undo itself worked */ }
    });
  }

  /** Save a stock count: { ingredientId: amount }. Items deleted meanwhile are skipped. */
  function setCounts(counts) {
    return mutate((draft) => {
      if (!isObject(counts)) fail('Nothing to save.');
      const byId = new Map(draft.ingredients.map((ing) => [ing.id, ing]));
      const countedAt = new Date().toISOString();
      let skipped = 0;
      for (const [id, amount] of Object.entries(counts)) {
        const ing = byId.get(id);
        if (!ing) {
          skipped += 1;
          continue;
        }
        ing.onHand = cleanAmount(amount, `${ing.name}: amount on hand`);
        ing.countedAt = countedAt;
      }
      return { skipped };
    });
  }

  function noSameName(item, items) {
    const key = item.name.toLowerCase();
    if (items.some((other) => other.id !== item.id && other.name.toLowerCase() === key)) {
      fail(`You already have an ingredient called ${item.name}.`);
    }
  }

  // When another tab saves, show its data here too.
  if (typeof window !== 'undefined') {
    window.addEventListener?.('storage', (event) => {
      if (event.key !== KEY) return;
      const saved = readSaved();
      if (!saved.state) return;
      state = saved.state;
      notify();
    });
  }

  return {
    load,
    getState,
    save: replaceAll,
    replaceAll,
    upsertIngredient: (input) => upsert('ingredients', NEW_INGREDIENT, cleanIngredient, input, noSameName),
    deleteIngredient: (id) => remove('ingredients', id),
    upsertRecipe: (input) => upsert('recipes', NEW_RECIPE, cleanRecipe, input),
    deleteRecipe: (id) => remove('recipes', id),
    setCounts,
    updateSettings: (changes) => mutate((draft) => {
      if (!isObject(changes)) fail('Nothing to save.');
      draft.settings = cleanSettings({ ...draft.settings, ...changes });
    }),
    exportJSON: () => {
      const saved = readSaved(); // another tab may have saved since
      if (saved.ok && saved.state) state = saved.state;
      return JSON.stringify(state, null, 2);
    },
    importJSON,
    canUndoImport: () => readUndo() !== null,
    undoImport,
    subscribe(fn) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
  };
}
