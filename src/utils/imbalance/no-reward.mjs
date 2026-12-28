/**
 * The reward gate of the Mob Stream (house rule): a defeated mob carrying the `no-reward` rule flag (the tag `mob.stream`) adds
 * nothing to a fight's experience and leaves no body for its loot card. The two readers (the experience pool and the loot
 * snapshot) ask here, so the flag is spelled once.
 */
import { hasRuleFlag, RULE_FLAGS } from '../tag/tag-behaviour.mjs';

/**
 * Whether a mob's own tags carry the `no-reward` flag.
 * @param {object|Iterable<string>} subject an Actor, or a tag list
 */
export function carriesNoReward(subject) {
  return hasRuleFlag(subject, RULE_FLAGS.noReward);
}

/**
 * Whether a defeated mob pays nothing.
 * @param {{ noReward?: boolean, actor?: object, tags?: Iterable<string> }} subject a live combatant (its actor), an archived row
 *   (`noReward`, written when the combat ended; a record saved before has none and pays) or a loot row (`tags`)
 * @returns {boolean}
 */
export function rewardWithheld(subject) {
  if (!subject) return false;
  if (subject.noReward === true) return true;
  const carrier = subject.actor ?? subject.tags;
  return carrier ? carriesNoReward(carrier) : false;
}
