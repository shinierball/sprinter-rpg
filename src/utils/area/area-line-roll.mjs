/**
 * A rolled line length: an area's `lineLengthFormula` is a dice string rolled once when the
 * area is placed, and the rolled feet stand in for `lineLength` (`resolveAreaGeometry`'s `rolledLength`).
 */

/**
 * The item's line-length formula, trimmed. '' when the area has none, or it is not a valid dice formula
 * (the stored `lineLength` is then read as before).
 * @param {object} area `system.area`
 * @returns {string}
 */
export function lineLengthFormulaOf(area) {
  const raw = area?.lineLengthFormula;
  const formula = typeof raw === 'string' ? raw.trim() : '';
  if (!formula) return '';
  return globalThis.Roll?.validate?.(formula) === false ? '' : formula;
}

/**
 * Roll an item's line-length formula.
 * @param {object} item an item document or its data
 * @returns {Promise<{ formula: string, feet: number }|null>} null when the item has no formula; `feet` is the whole-foot total, at least 0
 */
export async function rollLineLength(item) {
  const formula = lineLengthFormulaOf((item?.system || item || {}).area);
  if (!formula) return null;
  const roll = await new globalThis.Roll(formula).evaluate();
  return { formula, feet: Math.max(0, Math.floor(Number(roll.total) || 0)) };
}
