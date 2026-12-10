/**
 * Whether a cast or use of a spell or Skill is an aura and nothing else. An aura that also has an area on is cast as both
 * (core p. 84: an aura is an area anchored on the caster); an aura whose area is off is an aura only. Every cast and use path asks here
 * instead of testing `isAuraItem` itself.
 */
import { isAuraItem } from '../tag/tag-mechanics.mjs';

/**
 * True when the item is an aura and its area is off.
 * @param {object} item a spell or Skill document or `{ type, system }` stand-in
 * @returns {boolean}
 */
export function castsAuraOnly(item) {
  return isAuraItem(item) && item?.system?.area?.hasArea !== true;
}
