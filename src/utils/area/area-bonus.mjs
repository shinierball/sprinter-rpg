/**
 * What the owner's equipped gear adds to an area attack: the `areaBonus` rows of `attackModifiers` whose condition matches
 * the attack's tags (the shield that widens every non-spell line attack by a Splash). The rows are judged the way every
 * attack row is (`evaluateRows`: equipped gear only, owner-wide with `scope: 'owner'`), then summed under the rank-break
 * names `resolveAreaGeometry` already reads, so geometry takes the result as its `extra`.
 */
import { buildRollContext } from '../roll/roll-context.mjs';
import { evaluateRows } from '../roll/damage-modifiers.mjs';
import { getRowKind, kindOf, applyRowKind } from '../row-kinds.mjs';
import { rowSourceLabel } from '../effects/row-source-label.mjs';

const ARRAY = 'attackModifiers';

/** @returns {{ radiusBonus: number, lineLengthBonus: number, lineWidthBonus: number, splashBonus: number, evadeAdvantage: string[], lines: string[] }} */
const emptyAreaBonus = () => ({ radiusBonus: 0, lineLengthBonus: 0, lineWidthBonus: 0, splashBonus: 0, evadeAdvantage: [], lines: [] });

/**
 * The feet the owner's rows add to an item's area, the labels of the rows that grant the Evade Advantage in the added area
 * (`evadeAdvantage`) and one plain line per matched row (`lines`, for a card where no area can be drawn).
 * @param {object|null} actor the attacker
 * @param {object|null} item the attack (a skill, spell, attack item or weapon gear)
 * @returns {ReturnType<typeof emptyAreaBonus>} all zeros and empty lists when nothing matches
 */
export function collectAreaBonus(actor, item) {
  const acc = emptyAreaBonus();
  if (!actor || !item) return acc;
  const context = buildRollContext({ actor, phase: 'toHit', item, other: null });
  for (const { source, row, scale } of evaluateRows(actor, ARRAY, context)) {
    const def = getRowKind(ARRAY, kindOf(ARRAY, row));
    if (!def) continue;
    applyRowKind(ARRAY, def, 'area', acc, row, { actor, source, scale, context, label: rowSourceLabel(row, source) || 'Modifier' });
  }
  return acc;
}
