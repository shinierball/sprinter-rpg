/**
 * Touch delivery: a spell or Skill delivered by touch reaches melee range, 5 ft (core p. 202).
 * Readers ask these two functions and never read `system.delivery` or the tag themselves.
 */
import { collectActorTags, getItemAllTags } from '../../documents/active-tags.mjs';
import { TOUCH_DELIVERY_TAG } from '../../data/tag-vocabulary.mjs';
import { getTagDefinition } from '../../data/tag-definitions.mjs';
import { TOUCH_REACH_FEET } from '../tag/tag-mechanics.mjs';
import { bodyReachFeet, channeledTouchFeet } from './creature-reach.mjs';

/**
 * True when the item is delivered by touch: its full tag set (field-derived or stored) holds `delivery.touch`.
 * @param {object} item
 * @returns {boolean}
 */
export function isTouchDelivery(item) {
  return getItemAllTags(item).has(TOUCH_DELIVERY_TAG);
}

/**
 * How far the actor's touch reaches for this item: the largest of its body reach, a held item tagged Channels Touch
 * (Questions 5251 c, 5268 a) and, for a spell, the largest `touchSpellReachFeet` among its tags (Winged Reach,
 * Question 5253 a). Never a plain weapon's reach (Question 5251 a). TOUCH_REACH_FEET with no actor.
 * @param {object|null} actor
 * @param {object|null} [item]
 * @returns {number} >= 5
 */
function touchReachFeet(actor, item = null) {
  if (!actor) return TOUCH_REACH_FEET;
  let reach = Math.max(bodyReachFeet(actor), channeledTouchFeet(actor));
  if (item?.type === 'spell') {
    for (const tag of collectActorTags(actor)) {
      const feet = Number(getTagDefinition(tag)?.touchSpellReachFeet);
      if (Number.isFinite(feet) && feet > reach) reach = feet;
    }
  }
  return reach;
}

/**
 * The item's base reach in feet before a reached Rank break's bonus: touch is the owner's touch reach (5 ft for an
 * unowned item) and `rangeFeet` is not read (Question 5200 a); otherwise `rangeFeet` floored when finite and above 0;
 * otherwise 0 (no range: no check).
 * @param {object} item
 * @param {object|null} [actor] whose reach a touch item has; the item's owner by default
 * @returns {number} >= 0
 */
export function itemBaseReachFeet(item, actor = item?.actor ?? null) {
  if (isTouchDelivery(item)) return touchReachFeet(actor, item);
  const feet = Math.floor(Number(item?.system?.rangeFeet));
  return Number.isFinite(feet) && feet > 0 ? feet : 0;
}

/** The feet a touch item reaches, for the Range line: 0 when the item is not delivered by touch. */
export function itemTouchFeet(item) {
  return isTouchDelivery(item) ? itemBaseReachFeet(item) : 0;
}
