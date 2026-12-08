/** Damage Resistance multiplied by `drScale` rows (Iron Skin Potion: "your DR is doubled"). */

/**
 * @param {number} dr the DR before the multiplier
 * @param {number} factor the product of the `drScale` factors in force (1 = none)
 * @returns {number} the DR after it, a whole number; unchanged when there is no factor
 */
export function scaledDr(dr, factor) {
  const f = Number(factor);
  return Number.isFinite(f) && f !== 1 ? Math.floor(dr * f) : dr;
}
