/**
 * Dice for the simulator, on an injected RNG (`{ die(sides) }`): damage parts through the same two halves the live roller
 * uses (`damagePartResult`), the d20 with Advantage or Disadvantage, and the exact spread of a damage roll.
 */
import { parseDiceSum, rollDiceSum } from '../rng.mjs';
import { damagePartResult } from '../damage/damage-part-total.mjs';
import { multiplierFor } from '../roll/damage-modifiers.mjs';

/** The d20's modes. */
const D20_MODES = Object.freeze({ normal: 'normal', advantage: 'advantage', disadvantage: 'disadvantage' });

/**
 * One d20: with Advantage two dice and the higher is kept, with Disadvantage the lower (p. 60).
 * @param {{ die: (sides: number) => number }} rng
 * @param {'normal'|'advantage'|'disadvantage'} [mode]
 * @returns {number} the face kept
 */
export function d20(rng, mode = D20_MODES.normal) {
  const first = rng.die(20);
  if (mode === D20_MODES.advantage) return Math.max(first, rng.die(20));
  if (mode === D20_MODES.disadvantage) return Math.min(first, rng.die(20));
  return first;
}

/** The Advantage mode for a net count of Advantage steps (positive: Advantage, negative: Disadvantage). */
export const d20ModeOf = (net) => (net > 0 ? D20_MODES.advantage : net < 0 ? D20_MODES.disadvantage : D20_MODES.normal);

/** The roll of one part's dice; a formula `parseDiceSum` cannot read rolls nothing (F4 a: the part is dropped and listed by the snapshot). */
function diceTotal(rng, part) {
  const parsed = parseDiceSum(part.dice);
  return parsed ? rollDiceSum(rng, parsed) : 0;
}

/**
 * Roll damage parts: every part's dice, then the live `damagePartResult` (Stat Mod and value added, a result multiplier on
 * the dice only, the damage multiplier of the part's type, floored at 0).
 * @param {{ die: (sides: number) => number }} rng
 * @param {object[]} parts
 * @param {{ all?: *, byType?: object }} [multipliers] `dmod.multipliers`
 * @returns {object[]} the evaluated parts (`finalDamage`, `baseTotal`, `multiplier`, `formula`)
 */
export function rollParts(rng, parts, multipliers = null) {
  return parts.map((part) => damagePartResult(part, diceTotal(rng, part), multiplierFor(multipliers, part.type), { diceOnly: true }));
}

/** The spread of `count` dice of `sides` sides, as `Map(total -> probability)`. */
function diceSpread(spread, count, sides) {
  let out = spread;
  for (let i = 0; i < count; i += 1) {
    const next = new Map();
    for (const [total, p] of out) for (let face = 1; face <= sides; face += 1) next.set(total + face, (next.get(total + face) ?? 0) + p / sides);
    out = next;
  }
  return out;
}

/** The spread of a part's dice (a part with no readable dice is its flat figure alone). */
function partSpread(part) {
  const parsed = parseDiceSum(part.dice);
  let spread = new Map([[0, 1]]);
  for (const term of parsed?.terms ?? []) {
    if ('n' in term) spread = new Map([...spread].map(([total, p]) => [total + term.n, p]));
    else spread = diceSpread(spread, term.count, term.sides);
  }
  return spread;
}

/**
 * The exact distribution of a damage roll's total: the sum over parts of each part's dice spread, run through
 * `damagePartResult` for one dice total at a time (so the result multiplier, Stat Mod and floor are the live ones).
 * @param {object[]} parts
 * @param {{ all?: *, byType?: object }} [multipliers]
 * @returns {Array<{ total: number, p: number }>} ascending by total, probabilities summing to 1
 */
export function partsDistribution(parts, multipliers = null) {
  let total = new Map([[0, 1]]);
  for (const part of parts) {
    const mult = multiplierFor(multipliers, part.type);
    const next = new Map();
    for (const [dice, pDice] of partSpread(part)) {
      const amount = damagePartResult(part, dice, mult, { diceOnly: true }).finalDamage;
      for (const [sum, p] of total) next.set(sum + amount, (next.get(sum + amount) ?? 0) + p * pDice);
    }
    total = next;
  }
  return [...total].map(([t, p]) => ({ total: t, p })).sort((a, b) => a.total - b.total);
}
