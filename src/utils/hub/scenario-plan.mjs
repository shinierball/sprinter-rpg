/**
 * src/utils/hub/scenario-plan.mjs
 * A fight group's count text (10.78e, D9): a number or dice, read as a whole number of at least 1. The plan itself is
 * `planScaledScenario` (`scenario-scale.mjs`).
 */
import { parseDiceSum, rollDiceSum } from '../rng.mjs';

/** Rule: the whole number a count text stands for (`3`, `1d4+1`), at least 1; a blank or unreadable text is 1. */
export function countOf(text, rng) {
  const parsed = parseDiceSum(text);
  if (!parsed) return 1;
  return Math.max(1, Math.floor(rollDiceSum(rng, parsed)));
}
