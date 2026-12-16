/**
 * Neighborhood help numbers (Toolkit p. 12). The tutorial floors suggest a Difficulty for winning an NPC over: 12 on
 * floor 1 and 14 on floor 2; from floor 3 the book gives none. Pure.
 */

/** Toolkit p. 12: the suggested Difficulty on floor 1. */
const FLOOR_ONE_HELP_DIFFICULTY = 12;
/** Toolkit p. 12: the suggested Difficulty on floor 2. */
const FLOOR_TWO_HELP_DIFFICULTY = 14;

/** The floor a hub is on, read one way everywhere (the Mobs and People tabs, the party card): a hub with no floor is on floor 1. */
export const hubFloor = (system) => Number(system?.floor) || 1;

/**
 * The Difficulty the book suggests for helping on a floor.
 * @param {number} floor
 * @returns {number|null} null from floor 3 on (the book gives none)
 */
export function suggestedHelpDifficulty(floor) {
  const n = Math.trunc(Number(floor));
  if (n === 1) return FLOOR_ONE_HELP_DIFFICULTY;
  if (n === 2) return FLOOR_TWO_HELP_DIFFICULTY;
  return null;
}
