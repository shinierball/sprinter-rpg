/**
 * Hunger and thirst (core p. 76; Survival p. 28): the numbers and the Fatigued a missed meal or drink leaves. Pure.
 */
import { UNTIL_FED_UNIT, UNTIL_WATERED_UNIT, timeUnitsFor } from '../../utils/time/timing.mjs';

/** Health Bar slots lost for each day without a drink, or each failed hunger check. */
export const PRIVATION_SLOT_LOSS = 3;
/** The hunger check is a Skill Check ... */
export const HUNGER_CHECK_RULE_SKILL = 'hungerCheck';
/** ... against the Unopposed Difficulty, 10 + 2 x Floor (Survival p. 28). */
export const HUNGER_CHECK_DIFFICULTY = Object.freeze({ mode: 'unopposed' });

/** The two privations: the duration unit of the Fatigued each leaves, and whether a check comes first. */
export const PRIVATIONS = Object.freeze({
  hunger: Object.freeze({ id: 'hunger', unit: UNTIL_FED_UNIT, checked: true }),
  thirst: Object.freeze({ id: 'thirst', unit: UNTIL_WATERED_UNIT, checked: false })
});

/**
 * A copy of the Fatigued data that lasts until the crawler eats or drinks: `system.durationConfig` names the unit and
 * `system.duration` shows the unit's label in place of the stock rest text. Everything else is the stock debuff's.
 * @param {object|null} fatigued the stock Fatigued item data
 * @param {'hunger'|'thirst'} kind
 * @returns {object|null} null for an unknown kind or no data
 */
export function privationFatigueData(fatigued, kind) {
  const privation = PRIVATIONS[kind];
  if (!privation || !fatigued || typeof fatigued !== 'object') return null;
  const data = structuredClone(fatigued);
  const label = timeUnitsFor('duration').find((u) => u.id === privation.unit)?.label ?? '';
  data.system = { ...(data.system ?? {}), durationConfig: { type: privation.unit, value: 0 }, ...(label ? { duration: label } : {}) };
  return data;
}
