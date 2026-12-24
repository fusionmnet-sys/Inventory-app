// Cost math. Pure functions: bad data gives null, never an error, NaN or Infinity.
import { convertFor } from './units.js';

const isAmount = (n) => Number.isFinite(n) && n >= 0;
const isPositive = (n) => Number.isFinite(n) && n > 0;
const finiteOrNull = (n) => (Number.isFinite(n) ? n : null);
const list = (value) => (Array.isArray(value) ? value : []);

/** Cost of one stock unit, before trim loss. */
export function unitCost(ing) {
  if (!ing || !isPositive(ing.packQty) || !isAmount(ing.packCost)) return null;
  return finiteOrNull(ing.packCost / ing.packQty);
}

/** Works out one recipe line: { cost } or { reason }. */
function priceLine(ing, line) {
  if (!ing) return { reason: 'missing' };
  if (!isAmount(line?.qty)) return { reason: 'unit' };
  const qty = convertFor(ing, line.qty, line.unit, ing.unit);
  if (qty === null) return { reason: 'unit' };
  const each = unitCost(ing);
  const yieldPct = ing.yieldPct ?? 100;
  if (each === null || !isPositive(yieldPct) || yieldPct > 100) return { reason: 'cost' };
  const cost = finiteOrNull((qty * each) / (yieldPct / 100));
  return cost === null ? { reason: 'cost' } : { cost };
}

export function lineCost(ing, line) {
  return priceLine(ing, line).cost ?? null;
}

export function recipeCost(recipe, ingredients) {
  const byId = new Map(list(ingredients).filter(Boolean).map((ing) => [ing.id, ing]));
  const lines = list(recipe?.lines);
  const problems = [];
  let total = 0;

  lines.forEach((line, index) => {
    const { cost, reason } = priceLine(byId.get(line?.ingredientId), line);
    if (reason) problems.push({ index, reason });
    else if (!(line.qty > 0)) problems.push({ index, reason: 'unit' }); // 0 means not filled in yet
    else if (!Number.isFinite(total + cost)) problems.push({ index, reason: 'cost' });
    else total += cost;
  });

  const complete = lines.length > 0 && problems.length === 0;
  const perPortion = isPositive(recipe?.portions) ? finiteOrNull(total / recipe.portions) : null;
  const known = complete && perPortion !== null; // only then are the derived numbers honest
  const priced = known && isPositive(recipe.menuPrice);

  return {
    total,
    perPortion,
    foodCostPct: priced ? finiteOrNull((perPortion / recipe.menuPrice) * 100) : null,
    profit: priced ? recipe.menuPrice - perPortion : null,
    suggestedPrice: (targetPct) =>
      known && isPositive(targetPct) ? finiteOrNull(perPortion / (targetPct / 100)) : null,
    problems,
    complete,
  };
}

export function isLow(ing) {
  return isPositive(ing?.low) && Number.isFinite(ing.onHand) && ing.onHand <= ing.low;
}

/** Low items, with enough to buy to get back to twice the low level. */
export function shoppingList(ingredients) {
  return list(ingredients)
    .filter(isLow)
    .sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { sensitivity: 'base' }))
    .map((ingredient) => {
      const { low, onHand, packQty, packCost } = ingredient;
      const need = finiteOrNull(2 * low - onHand);
      // The tiny allowance stops 3.0000000001 packs from becoming 4.
      const packs = need !== null && isPositive(packQty)
        ? finiteOrNull(Math.max(1, Math.ceil(need / packQty - 1e-9)))
        : null;
      const estCost = packs !== null && isAmount(packCost) ? finiteOrNull(packs * packCost) : null;
      return { ingredient, need, packs, estCost };
    });
}

export function stockValue(ingredients) {
  return list(ingredients).reduce((sum, ing) => {
    const next = sum + ing?.onHand * unitCost(ing);
    return unitCost(ing) !== null && isAmount(ing.onHand) && Number.isFinite(next) ? next : sum;
  }, 0);
}

export function money(n, currency = '$') {
  if (!Number.isFinite(n)) return '–';
  // The tiny nudge makes 1.005 show as 1.01, as a person would round it.
  const text = (Math.abs(n) * (1 + Number.EPSILON) + 1e-9).toFixed(2);
  const [whole, cents] = text.split('.');
  const sign = n < 0 && Number(text) !== 0 ? '-' : '';
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ',');
  return `${sign}${currency}${grouped}.${cents ?? '00'}`;
}

export function pct(n) {
  if (!Number.isFinite(n)) return '–';
  const text = n.toFixed(1);
  return `${text === '-0.0' ? '0.0' : text}%`;
}

/** Read a typed number: 1,234.5  1/2  1 1/2  .5  1,5. null if it isn't a plain amount. */
export function parseNum(str) {
  if (typeof str !== 'string' && typeof str !== 'number') return null;
  // ½ typed on a phone becomes " 1/2".
  const text = String(str)
    .replace(/[¼-¾⅐-⅞]/g, (c) => ` ${c.normalize('NFKC')}`)
    .replace(/⁄/g, '/')
    .trim();

  const fraction = text.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/);
  if (fraction) {
    const [, whole = 0, top, bottom] = fraction;
    return finiteOrNull(Number(whole) + Number(top) / Number(bottom));
  }

  let plain = text;
  if (/^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(text)) plain = text.replaceAll(',', '');
  else if (/^\d*,\d+$/.test(text)) plain = text.replace(',', '.');
  if (!/^(\d+\.?\d*|\.\d+)$/.test(plain)) return null;
  return finiteOrNull(Number(plain));
}
