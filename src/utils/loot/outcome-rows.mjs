/**
 * src/utils/loot/outcome-rows.mjs
 * The outcome rows an item's use is made of, as the Workbench's "When used" parts and the sheet's drop of a buff or debuff on a
 * consumable write them: the row of one use, and the update that appends a row to `system.outcomes`. One definition, so the bench and
 * the sheet cannot disagree about what a dropped buff means (Question 5035 (a)). Pure.
 */
import { balanceWeights } from './outcome-weights.mjs';

/** Who a new row acts on: a buff the drinker takes lands on themself, a debuff on the creature aimed at. */
const SELF = 'self';
const TARGET = 'target';

/**
 * The row that grants a buff when the item is used.
 * @param {string} identifier the buff's identifier
 * @returns {object}
 */
export function buffUseRow(identifier) {
  return { name: '', weight: 0, type: 'buff', buffIdentifier: String(identifier ?? ''), targetType: SELF };
}

/**
 * The row that inflicts a debuff when the item is used.
 * @param {string} identifier the debuff's identifier
 * @returns {object}
 */
export function debuffUseRow(identifier) {
  return { name: '', weight: 0, type: 'debuff', debuffIdentifier: String(identifier ?? ''), targetType: TARGET };
}

/**
 * The update that appends one row to the draft's `system.outcomes`. On loot the weights are spread again so the table sums to 100, as
 * the sheet's "add outcome" does; gear leaves its weights alone (the sheet's gear action does).
 * @param {object} system the draft's `system`
 * @param {object} row
 * @param {{ rebalance?: boolean }} [options]
 * @returns {{ 'system.outcomes': object[] }}
 */
export function appendOutcome(system, row, { rebalance = true } = {}) {
  const rows = [...(Array.isArray(system?.outcomes) ? system.outcomes : []).map((outcome) => ({ ...outcome })), { ...row }];
  return { 'system.outcomes': rebalance ? balanceWeights(rows) : rows };
}
