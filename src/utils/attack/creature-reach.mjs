/**
 * Creature reach: how far a creature's own body reaches, how far a weapon reaches in its
 * hands and how far its melee reaches. The body's reach is the largest `reachFeet` among its actor tags
 * (`perk.cog.reach` 10 ft like a Reach weapon, and the longer tiers); the book has no size-to-reach rule, so size is
 * never read (Directive 1).
 */
import { collectActorTags, getItemAllTags } from '../../documents/active-tags.mjs';
import { collectItemSources } from '../tag/tag-behaviour.mjs';
import { getTagDefinition } from '../../data/tag-definitions.mjs';
import {
  MELEE_REACH_FEET, REACH_WEAPON_FEET, REACH_INCREMENT_FEET, WEAPON_PROP_REACH, WEAPON_GROUP_REACH, WEAPON_PROP_CHANNELS_TOUCH
} from '../../data/rules/attack-situation-rules.mjs';

const tagsOf = (item) => (item.allTags instanceof Set ? item.allTags : getItemAllTags(item));

/**
 * The creature's own (body) reach in feet: the largest `reachFeet` among its actor tags, never below MELEE_REACH_FEET.
 * MELEE_REACH_FEET with no actor.
 * @param {object|null} actor
 * @returns {number} >= 5
 */
export function bodyReachFeet(actor) {
  if (!actor) return MELEE_REACH_FEET;
  let reach = MELEE_REACH_FEET;
  for (const tag of collectActorTags(actor)) {
    const feet = Number(getTagDefinition(tag)?.reachFeet);
    if (Number.isFinite(feet) && feet > reach) reach = feet;
  }
  return reach;
}

/**
 * One item's own reach from its tags: 10 ft in the Reach group, else 5 ft, and one more 5 ft increment with the Reach property.
 * @param {object} item
 * @returns {number} >= 5
 */
function weaponReachFeet(item) {
  const tags = tagsOf(item);
  return (tags.has(WEAPON_GROUP_REACH) ? REACH_WEAPON_FEET : MELEE_REACH_FEET) + (tags.has(WEAPON_PROP_REACH) ? REACH_INCREMENT_FEET : 0);
}

/**
 * An item's reach in this actor's hands (Question 5252 b): the weapon's own reach plus the body's extra over 5 ft.
 * @param {object} item
 * @param {object|null} actor
 * @returns {number} >= 5
 */
export function heldReachFeet(item, actor) {
  return weaponReachFeet(item) + bodyReachFeet(actor) - MELEE_REACH_FEET;
}

/** The items an actor holds: its carried, working gear and its attack items (one meaning for the threat zone and for touch). */
function heldItemsOf(actor) {
  const carried = collectItemSources(actor).filter((item) => item.type === 'gear');
  const attacks = Array.from(actor?.items ?? []).filter((item) => item?.type === 'attack');
  return [...carried, ...attacks];
}

/**
 * How far the actor's melee reaches: its body reach, or the longest reach of an item it holds in its hands.
 * @param {object|null} actor
 * @returns {number} >= 5
 */
export function meleeReachOf(actor) {
  let reach = bodyReachFeet(actor);
  for (const item of heldItemsOf(actor)) reach = Math.max(reach, heldReachFeet(item, actor));
  return reach;
}

/**
 * The longest reach in hand among the items the actor holds that carry Channels Touch (Questions 5251 c, 5268 a); 0 when none.
 * @param {object|null} actor
 * @returns {number} >= 0
 */
export function channeledTouchFeet(actor) {
  let reach = 0;
  for (const item of heldItemsOf(actor)) {
    if (tagsOf(item).has(WEAPON_PROP_CHANNELS_TOUCH)) reach = Math.max(reach, heldReachFeet(item, actor));
  }
  return reach;
}
