/**
 * Weapon poison, the pure half (core p. 227): a whole poison potion coats one Piercing or Slashing weapon for an entire
 * day, and an Amazing Success with it lands the poison's debuff carrying the potion's bonus level. The writes and the
 * prompts live in `documents/item/weapon-coat.mjs`. This file takes the Poisoned identifier from `outcome-defaults.mjs`,
 * which must never import it back (it would pull the time units into the largest import cycle).
 */
import { POISONED_IDENTIFIER } from '../loot/outcome-defaults.mjs';
import { expiryStamp } from '../time/durations.mjs';
import { damageTypeToElement } from '../../data/tag-vocabulary.mjs';

/** How long a coat lasts: "an entire day" is one dungeon day (`DAY_HOURS` hours). */
const COAT_LASTS = Object.freeze({ type: 'day', value: 1 });

/** The damage types a coat can go on: a weapon that deals Piercing or Slashing damage. */
const COAT_DAMAGE_ELEMENTS = Object.freeze(['Piercing', 'Slashing'].map(damageTypeToElement));

/** The reasons a coat asks a Rule Break, in prompt order. */
export const COAT_PROBLEMS = Object.freeze({ noPotion: 'noPotion', notEdged: 'notEdged', secondAs: 'secondAs', partDose: 'partDose' });

/**
 * The world time a coat made at `now` ends.
 * @param {number} now world time in seconds
 * @returns {number}
 */
export function coatExpiresAt(now) {
  return expiryStamp(COAT_LASTS, now);
}

/**
 * The enchantment template of a coat: one Amazing Success trigger row that lands the debuff with the bonus level.
 * @param {{ label?: string, bonusLevel?: number, identifier?: string }} params
 * @returns {object} a template for `buildEnchantmentWrite`
 */
export function coatTemplate({ label = '', bonusLevel = 1, identifier = '' } = {}) {
  const bonus = Math.max(0, Math.floor(Number(bonusLevel)) || 0);
  return {
    label,
    property: '',
    category: 'other',
    bonusLevel: bonus,
    rows: { asTriggers: [{ type: 'debuff', identifier: identifier || POISONED_IDENTIFIER, label, roundDamageBonus: bonus }] }
  };
}

/**
 * Every reason this coat is outside the book, in {@link COAT_PROBLEMS} order.
 * @param {{ hasPotion: boolean, damageType?: string, hasAs: boolean, partDose?: boolean }} params
 *   `damageType` is the weapon's attack-profile damage type (an unset one reads Physical, which is not edged); `hasAs` is
 *   whether the weapon already carries an Amazing Success trigger (core p. 224 allows one); `partDose` is a multi-dose
 *   potion that is not whole (the coat takes "the whole thing")
 * @returns {string[]}
 */
export function coatProblems({ hasPotion, damageType, hasAs, partDose = false }) {
  const problems = [];
  if (!hasPotion) problems.push(COAT_PROBLEMS.noPotion);
  if (!COAT_DAMAGE_ELEMENTS.includes(damageTypeToElement(damageType))) problems.push(COAT_PROBLEMS.notEdged);
  if (hasAs) problems.push(COAT_PROBLEMS.secondAs);
  if (partDose) problems.push(COAT_PROBLEMS.partDose);
  return problems;
}
