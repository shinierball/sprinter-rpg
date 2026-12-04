import { durationSpec } from '../../utils/time/durations.mjs';
import { debuffInForce } from '../../utils/effects/debuff-force.mjs';

/**
 * End the debuffs in force whose duration unit is `unit` ("until healed", "until the crawler eats"). Imports the two
 * duration readers only.
 * @param {Actor} actor
 * @param {string} unit a time unit id
 * @returns {Promise<Item[]>} the debuffs ended
 */
export async function endDebuffsWithUnit(actor, unit) {
  const ended = [];
  for (const item of Array.from(actor?.items ?? [])) {
    if (item.type !== 'debuff' || !debuffInForce(item) || durationSpec(item.system?.durationConfig).unit !== unit) continue;
    await item.delete();
    ended.push(item);
  }
  return ended;
}
