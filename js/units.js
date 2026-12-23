// Kitchen units (US measures) and how to convert between them.
// toBase: how many grams / millilitres / pieces are in one of this unit.
const u = (id, family, toBase, label = id) => Object.freeze({ id, label, family, toBase });

export const UNITS = Object.freeze([
  u('g', 'weight', 1),
  u('kg', 'weight', 1000),
  u('oz', 'weight', 28.349523125),
  u('lb', 'weight', 453.59237),
  u('ml', 'volume', 1),
  u('l', 'volume', 1000, 'L'),
  u('tsp', 'volume', 4.92892159375),
  u('tbsp', 'volume', 14.78676478125),
  u('floz', 'volume', 29.5735295625, 'fl oz'),
  u('cup', 'volume', 236.5882365),
  u('pt', 'volume', 473.176473),
  u('qt', 'volume', 946.352946),
  u('gal', 'volume', 3785.411784),
  u('each', 'count', 1),
  u('dozen', 'count', 12),
  // Packs hold different amounts for every item, so each is its own family.
  ...['case', 'bag', 'box', 'can', 'bottle', 'bunch'].map((id) => u(id, id, 1)),
]);

const byId = new Map(UNITS.map((unit) => [unit.id, unit]));

export function getUnit(id) {
  return byId.get(id);
}

/** Convert inside one family. null when it can't be done. */
export function convert(qty, from, to) {
  const a = getUnit(from);
  const b = getUnit(to);
  if (!Number.isFinite(qty) || !a || !b || a.family !== b.family) return null;
  if (a === b) return qty;
  const result = (qty * a.toBase) / b.toBase;
  return Number.isFinite(result) ? result : null;
}

/** Convert for one ingredient, using its "1 unit = bridgeQty bridgeUnit" link if needed. */
export function convertFor(ingredient, qty, from, to) {
  const direct = convert(qty, from, to);
  if (direct !== null) return direct;
  if (!hasBridge(ingredient)) return null;
  const { unit, bridgeQty, bridgeUnit } = ingredient;

  const inStockUnit = convert(qty, from, unit);
  if (inStockUnit !== null) return convert(inStockUnit * bridgeQty, bridgeUnit, to);

  const inBridgeUnit = convert(qty, from, bridgeUnit);
  if (inBridgeUnit !== null) return convert(inBridgeUnit / bridgeQty, unit, to);

  return null;
}

/** Units a recipe can use for this ingredient. */
export function unitsFor(ingredient) {
  const families = [getUnit(ingredient?.unit)?.family];
  if (hasBridge(ingredient)) families.push(getUnit(ingredient.bridgeUnit).family);
  return UNITS.filter((unit) => families.includes(unit.family));
}

function hasBridge(ingredient) {
  return Boolean(
    getUnit(ingredient?.unit) && getUnit(ingredient.bridgeUnit) &&
    Number.isFinite(ingredient.bridgeQty) && ingredient.bridgeQty > 0,
  );
}
