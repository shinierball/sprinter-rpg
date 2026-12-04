/**
 * Trade perks (10.52e): the `tradeModifiers` rows on a trader's gear, buffs, race and class, folded into the percents the
 * merchant quote and the floor change read. Rows of one kind add. Judged by `evaluateRows` like every other row array,
 * against the trader's own `self.*` tags (the `derived` phase builds no action or target tags), so a row with a condition applies only while its holder carries the tag.
 */
import { evaluateRows } from '../../utils/roll/damage-modifiers.mjs';
import { buildRollContext } from '../../utils/roll/roll-context.mjs';
import { getRowKind, applyRowKind, kindOf } from '../../utils/row-kinds.mjs';
import { rowSourceLabel } from '../../utils/effects/row-source-label.mjs';

/**
 * The trade perks of one actor.
 * @param {object} actor a crawler
 * @returns {{ discount: number, saleBonus: number, interest: number, breakdown: string[] }} whole percents; `breakdown` names each row's source
 */
export function tradeRowsFor(actor) {
  const acc = { discount: 0, saleBonus: 0, interest: 0, breakdown: [] };
  if (!actor) return acc;
  const context = buildRollContext({ actor, phase: 'derived' });
  for (const { source, row } of evaluateRows(actor, 'tradeModifiers', context)) {
    const def = getRowKind('tradeModifiers', kindOf('tradeModifiers', row));
    if (!def) continue;
    applyRowKind('tradeModifiers', def, 'trade', acc, row, { actor, source, context, label: rowSourceLabel(row, source) || 'Trade perk' });
  }
  return acc;
}

/**
 * What a crawler's interest rows pay at a new floor: a percent of the gold held, rounded down.
 * @param {object} actor
 * @returns {{ percent: number, gold: number, amount: number }}
 */
export function interestOwed(actor) {
  const { interest } = tradeRowsFor(actor);
  const gold = Math.max(0, Math.trunc(Number(actor?.system?.currency?.gold) || 0));
  return { percent: interest, gold, amount: Math.floor((gold * interest) / 100) };
}
