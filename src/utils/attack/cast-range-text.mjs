import { langText } from '../lang-text.mjs';

export const castText = langText({ 'COG.CastRange.Touch': 'Touch ({feet} feet)' });

/**
 * The Range line of a spell card: the aura's Self, else the range (feet or text) with the reached rank breaks' bonus.
 * @param {object} sys the spell's system data
 * @param {{ rangeBonus: number }} breaks from `resolveReachedRankBreaks`
 * @param {boolean} [isAura]
 * @param {number} [touchFeet] the item's touch reach (`itemTouchFeet`), 0 when it is not delivered by touch
 * A spell with no range written has no Range line: the result is '' and the printers omit the line (no stand-in range).
 * @returns {string} '' when there is no range to show
 */
export function castRangeText(sys, breaks, isAura = false, touchFeet = 0) {
  if (isAura) return 'Self';
  const bonus = breaks.rangeBonus > 0 ? breaks.rangeBonus : 0;
  if (touchFeet > 0) return castText('COG.CastRange.Touch', { feet: touchFeet + bonus });
  if (sys.rangeFeet) return `${sys.rangeFeet + bonus} feet`;
  const written = String(sys.range ?? '').trim();
  if (!written) return '';
  return bonus ? `${written} (+${bonus}ft)` : written;
}
