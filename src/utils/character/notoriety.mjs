import { firstScalar } from '../first-scalar.mjs';

/**
 * A crawler's or NPC's Notoriety, a house-rule number the GM sets on the Story tab (`details.notoriety`): a whole
 * number, never below 0, and 0 for an actor without the field. It has no automatic effect.
 * @param {object|null} actor
 * @returns {number}
 */
export function notorietyOf(actor) {
  const n = Math.trunc(Number(firstScalar(actor?.system?.details?.notoriety, 0)));
  return Number.isFinite(n) && n > 0 ? n : 0;
}
