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

/** What a Fatigued waiting on both a meal and a drink shows (each unit's own label names one end). */
const BOTH_PRIVATIONS_LABEL = 'Until the crawler eats and drinks';

/**
 * The duration text of a privation Fatigued from the ends it still waits on: one end shows its unit's label, both show
 * that it waits on a meal and a drink.
 * @param {string[]} kinds privation ids ('hunger', 'thirst')
 * @returns {string} '' for no known end
 */
export function privationEndsLabel(kinds) {
  const ends = [...new Set((Array.isArray(kinds) ? kinds : []).filter((k) => PRIVATIONS[k]))];
  if (ends.length > 1) return BOTH_PRIVATIONS_LABEL;
  if (!ends.length) return '';
  return timeUnitsFor('duration').find((u) => u.id === PRIVATIONS[ends[0]].unit)?.label ?? '';
}
