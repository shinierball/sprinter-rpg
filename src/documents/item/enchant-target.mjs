import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { matchesTagQuery } from '../../utils/tag/tag-query.mjs';
import { getTagsOf } from '../../utils/tag/tag-mechanics.mjs';
import { queryText } from '../../utils/item-describer/blocks-crafting.mjs';
import { pickOwnedItem } from './item-pick.mjs';

const TEXT = Object.freeze({
  'COG.EnchantTarget.Note': '(Rule Break)',
  'COG.EnchantTarget.GateTitle': 'Not Meant For This Item',
  'COG.EnchantTarget.GateMessage': '{item} is not {query}. Enchant it anyway as a Rule Break?'
});
const enchantText = langText(TEXT);

/** The first non-empty tag query an `enchant_item` row names for the gear it fits, or null. */
function firstQuery(rows) {
  for (const row of Array.isArray(rows) ? rows : []) {
    const q = row?.targetItemQuery;
    if (q && typeof q === 'object' && ['all', 'any', 'none'].some((k) => Array.isArray(q[k]) && q[k].length > 0)) return q;
  }
  return null;
}

/**
 * The gear query of a Use's `enchant_item` rows (12.43i), or null when the row names none.
 * @param {object[]} rows the enchant_item outcome rows
 */
export function enchantTargetQuery(rows) {
  return firstQuery(rows);
}

/**
 * Pick the item an `enchant_item` row enchants when the row names a query: the fitting equipped gear is listed first, the
 * rest after it with a Rule Break note (none fitting: all of them with the note). A pick outside the query asks a Rule Break
 * (Directive 2); declined, nothing is picked.
 * @param {Actor} actor
 * @param {Item[]} equipped the equipped gear
 * @param {object} query a tag query
 * @param {{ itemName: string, options?: object }} context
 * @returns {Promise<{ item: Item|null, ruleBreak: boolean }>}
 */
export async function pickEnchantTarget(actor, equipped, query, { itemName, options = {} }) {
  const fits = (item) => matchesTagQuery(getTagsOf(item), query);
  const fitting = equipped.filter(fits);
  const others = equipped.filter((i) => !fits(i));
  const item = await pickOwnedItem(actor, {
    candidates: [...fitting.map((i) => ({ item: i })), ...others.map((i) => ({ item: i, note: enchantText('COG.EnchantTarget.Note') }))],
    title: itemName,
    label: 'Item to enchant',
    okLabel: 'Enchant'
  });
  if (!item) return { item: null, ruleBreak: false };
  if (fits(item)) return { item, ruleBreak: false };
  const verdict = await confirmRuleBreak({
    title: enchantText('COG.EnchantTarget.GateTitle'),
    message: enchantText('COG.EnchantTarget.GateMessage', { item: item.name || '', query: queryText(query) }),
    options
  });
  return verdict.confirmed ? { item, ruleBreak: true } : { item: null, ruleBreak: false, declined: true };
}
