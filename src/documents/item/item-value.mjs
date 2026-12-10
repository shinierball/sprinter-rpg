/**
 * What an item is worth, for every place a value is shown or traded.
 * The GM's price wins when one was set (`isValueSet`); otherwise the item is worth what `appraiseItem` works out from its
 * effects. `itemWorth` is the one reader the sheets, the inventory, the item manager and the merchant quote call; it asks `itemGoldValue`.
 */
import { appraiseItem, isValueSet } from '../../utils/value/appraise.mjs';
import { proposedPrices } from '../../data/rules/value-rules.mjs';
import { SYSTEM_ID } from '../../constants.mjs';
import { findCatalogEntry, findConditionEntry, findWorldBuff } from '../../content/catalog-lookup.mjs';
import { spaceRules } from '../../data/rules/space-rank-rules.mjs';

/** The world setting holding the GM's overrides of the proposed prices (`{ [key of PROPOSED_PRICE_DEFAULTS]: number }`), edited in the Item Prices form. */
export const ITEM_PRICES_SETTING = 'itemPrices';

/** The GM's stored price overrides ({} when the setting is not registered or unreadable). */
function storedPrices() {
  try {
    return globalThis.game?.settings?.get?.(SYSTEM_ID, ITEM_PRICES_SETTING) ?? {};
  } catch {
    return {};
  }
}

/** The check type of a catalog Skill or Spell by identifier ('' when the catalog does not know it). */
const checkTypeOf = (kind) => (identifier) => String(findCatalogEntry(kind, identifier)?.system?.checkType ?? '');

/**
 * The mean of a roll formula such as `1d10*100`: each dice term is replaced by its mean, then the rest is evaluated.
 * @param {string} formula
 * @returns {number|null} null when it cannot be read
 */
function formulaAverage(formula) {
  try {
    const { terms } = new globalThis.Roll(String(formula));
    const expression = terms.map((term) => (Number.isFinite(term.faces) ? `(${Number(term.number) * (term.faces + 1) / 2})` : String(term.formula ?? term.expression ?? term))).join('');
    const total = new globalThis.Roll(expression).evaluateSync({ strict: false }).total;
    return Number.isFinite(total) ? total : null;
  } catch {
    return null;
  }
}

/**
 * A roll table's results as `{ weight, data }`: each result's weight and the plain item data it points at. A result that names
 * no item the world holds in full (a text result, a compendium entry that is only an index line) carries `data: null`, which
 * leaves the whole table unpriced. Null when the reference is blank or names no table.
 * @param {string} ref a RollTable uuid or id
 * @returns {Array<{ weight: number, data: object|null }>|null}
 */
function tableResults(ref) {
  const key = String(ref ?? '').trim();
  if (!key) return null;
  try {
    const table = globalThis.fromUuidSync?.(key) ?? globalThis.game?.tables?.get?.(key) ?? null;
    const results = Array.isArray(table?.results) ? table.results : [...(table?.results ?? [])];
    if (!results.length) return null;
    return results.map((result) => {
      const doc = result?.documentUuid ? globalThis.fromUuidSync?.(result.documentUuid) : null;
      const data = typeof doc?.toObject === 'function' ? doc.toObject() : doc;
      return { weight: Number(result?.weight) || 1, data: data?.system ? data : null };
    });
  } catch {
    return null;
  }
}

/** The resolvers `appraiseItem` reads: Skill and Spell check types and Skills from the catalogs, buffs and debuffs, roll tables, the space prices, dice means. */
function itemValueContext() {
  return {
    skillCheckType: checkTypeOf('skills'),
    spellCheckType: checkTypeOf('spells'),
    skillOf: (ref) => findCatalogEntry('skills', ref),
    formulaAverage,
    conditionOf: (kind, ref) => findConditionEntry(kind, ref) ?? (kind === 'buffs' ? findWorldBuff(ref) : null),
    tableResults,
    spaceRules: spaceRules(),
    prices: proposedPrices(storedPrices())
  };
}

/**
 * What the item is worth in gold: the price set by hand, else the suggestion.
 * @param {{ type: string, system: object }} item a document, a plain draft or a pack index entry
 * @returns {number}
 */
export function itemGoldValue(item) {
  const system = item?.system;
  if (isValueSet(system)) return Math.max(0, Math.trunc(Number(system?.value)) || 0);
  return appraiseItem(item, itemValueContext()).gold;
}

/**
 * The breakdown behind a worth: the engine's parts and unpriced effects, with whether the price was set by hand.
 * @param {{ type: string, system: object }} item
 */
export function itemValueBreakdown(item) {
  const appraisal = appraiseItem(item, itemValueContext());
  return { ...appraisal, set: isValueSet(item?.system), setValue: Math.max(0, Math.trunc(Number(item?.system?.value)) || 0) };
}

/**
 * The reader every place that shows or trades a value calls: the item's worth.
 * @param {{ type: string, system: object }} item
 * @returns {number}
 */
export function itemWorth(item) {
  return itemGoldValue(item);
}
