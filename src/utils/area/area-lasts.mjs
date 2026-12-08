/**
 * How long an item's placed area lasts (its `area.lasts` timing): the seconds the clock sweep removes it after, and the words
 * the "Area placed" card says it clears in (12.43c, 12.44 Question 4930 a).
 */
import { amountSeconds, formatTiming, normalizeTiming, timingAmount } from '../time/timing.mjs';

/**
 * @param {Item} item the item whose `system.area` is placed
 * @param {Actor|null} holder the holder (a `lasts` that scales reads the holder)
 * @returns {{ seconds: number|null, text: string }} `seconds` is null when `lasts` has no length (the GM deletes the area);
 *   `text` is the length as words ("3 minutes"), '' then
 */
export function areaLasts(item, holder) {
  const lasts = item?.system?.area?.lasts;
  const unit = normalizeTiming(lasts).unit;
  const hasLength = Number(lasts?.value) > 0;
  const amount = unit && hasLength ? timingAmount(lasts, { actor: holder, source: item }) : null;
  const seconds = amount === null ? null : amountSeconds(unit, amount);
  return { seconds, text: seconds > 0 ? formatTiming(lasts, { amount, use: 'duration' }) : '' };
}
