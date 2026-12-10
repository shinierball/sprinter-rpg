/**
 * src/apps/workbench/kinds/outcome-cards.mjs
 * The outcome card of the loot and gear windows (`cards` of the glue, 10.57a4): the sheet's own outcome row (`outcome-row.hbs`) under the
 * sentence of each `system.outcomes` row. One builder for both kinds, so the card and its x are written once.
 */
import { SYSTEM_PATH } from '../../../constants.mjs';
import { balanceWeights } from '../../../utils/loot/outcome-weights.mjs';

const OUTCOME_CARD = `${SYSTEM_PATH}/templates/items/parts/workbench-outcome-card.hbs`;

/** The path of the item's outcome rows; a sentence at `<prefix><index>` is one row's card. */
const OUTCOMES_PREFIX = 'system.outcomes.';

/**
 * The outcome card (Question 3964 (a)). The context's outcomes are the sheet's decorated copy (`buildOutcomesContext`), so the card reads
 * the options the sheet's row reads.
 * @param {{ rebalance: boolean }} options `rebalance`: whether the x shares the weights again (loot's outcomes are a weighted table; gear's
 *   weights are left alone, as its use parts leave them)
 * @returns {object[]} the glue's `cards`
 */
export function outcomeCards({ rebalance }) {
  return Object.freeze([{
    prefix: OUTCOMES_PREFIX,
    partial: OUTCOME_CARD,
    entries: (context) => (Array.isArray(context.system?.outcomes) ? context.system.outcomes : []).map((out, idx) => ({
      key: idx, idx, out, ticket: Boolean(context.isScratchTicket), random: String(context.system?.executionMode ?? '').toLowerCase().trim() === 'random'
    })),
    /** The x of the sentence: the row goes (and on loot the rest share the weights again, as the sheet's delete does). */
    remove(system, path) {
      const at = Number(String(path).slice(OUTCOMES_PREFIX.length));
      const rows = (Array.isArray(system?.outcomes) ? system.outcomes : []).filter((out, index) => index !== at).map((out) => ({ ...out }));
      return { 'system.outcomes': rebalance ? balanceWeights(rows) : rows };
    }
  }]);
}
