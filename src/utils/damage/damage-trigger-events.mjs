/**
 * Which trigger events one damage application may fire on its target (10.99m, D7.4): decided once by the pipeline and written on
 * the undo record (`damageTriggerEvents`), so the GM's relay fires only what the record lists and never re-judges it. Pure.
 */
import { slotsStanding } from './slot-math.mjs';

/**
 * @param {object} p
 * @param {boolean} p.selfHit no attacker other than the target (no attacker, or the target itself)
 * @param {boolean} p.slotMode a slot-loss application (Damage Reflection): a loss, not a hit
 * @param {boolean} p.noTriggers a retaliation's own damage
 * @param {boolean} p.evaded the attack was fully Evaded (`evadeMult === 0`): it did not touch
 * @param {boolean} p.inCombat a combat with the target in it is running (`activeCombatFor`)
 * @param {number} p.beforeHp Health before
 * @param {number} p.afterHp Health after
 * @param {{ hpPerBar: number, hpMax?: number, topSlotAdd?: number }} p.bar the target's slot layout
 * @returns {Array<'hit'|'bars'>} `hit` first, then `bars`
 */
export function damageTriggerEventsOf({ selfHit, slotMode, noTriggers, evaded, inCombat, beforeHp, afterHp, bar }) {
  const out = [];
  if (!selfHit && !slotMode && !noTriggers && !evaded && inCombat) out.push('hit');
  // any loss of standing slots, from any source (a slot-loss application too); which rows cross is each row's own test
  if (slotsStanding(beforeHp, bar) > slotsStanding(afterHp, bar)) out.push('bars');
  return out;
}
